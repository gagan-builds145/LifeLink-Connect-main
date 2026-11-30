import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  getDonorProfile,
  hasAnyRole,
  optionalUser,
  requireUser,
  roleOf,
  STAFF_ROLES,
} from "./lib/helpers";
import { logCommunityActivity } from "./lib/community";
import {
  buildCallTwiml,
  buildDonorCallScript,
  callSuppressionReason,
  describeSuppression,
  DONOR_CALL_SCRIPT_VERSION,
  maskPhone,
  type CallPolicy,
  type SuppressionReason,
} from "../lib/donorCalls";

/**
 * Automated donor phone calls.
 *
 * A call is only ever placed for a donor who has given explicit, separately
 * revocable automated-call consent, inside the quiet-hours window, within the
 * retry and daily limits, and while the invitation is still open. The spoken
 * script names the requesting institution exactly as stored on its verified
 * organization record, and points the donor at the official LifeLink website.
 *
 * No keypad response is collected. The donor accepts or declines on the site.
 */

const DEFAULT_WEBSITE_URL = "";

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function policyFromEnv(): CallPolicy {
  return {
    quietHoursStartHour: Math.max(0, Math.min(23, numberFromEnv("DONOR_CALL_QUIET_START_HOUR", 9))),
    quietHoursEndHour: Math.max(0, Math.min(23, numberFromEnv("DONOR_CALL_QUIET_END_HOUR", 20))),
    maxAttemptsPerInvitation: Math.max(
      1,
      numberFromEnv("DONOR_CALL_MAX_ATTEMPTS_PER_INVITATION", 2),
    ),
    maxAttemptsPerDonorPerDay: Math.max(1, numberFromEnv("DONOR_CALL_MAX_ATTEMPTS_PER_DAY", 2)),
    retryCooldownMinutes: Math.max(1, numberFromEnv("DONOR_CALL_RETRY_COOLDOWN_MINUTES", 180)),
    eligibleUrgencies: ["critical", "urgent"],
  };
}

/**
 * The official website URL is configuration, never an invented constant. When
 * it is missing the call is suppressed rather than sending donors to a URL the
 * operator did not approve.
 */
function websiteUrlFromConfig(): string | null {
  const configured = (process.env.LIFELINK_WEBSITE_URL ?? DEFAULT_WEBSITE_URL).trim();
  if (!configured) return null;
  if (!/^https?:\/\/[^\s]+$/i.test(configured)) return null;
  return configured.replace(/\/+$/, "");
}

function languageFromEnv(): string {
  return (process.env.DONOR_CALL_LANGUAGE ?? "en-IN").trim() || "en-IN";
}

/* ------------------------------------------------------------------ *\
 * Donor-facing consent controls
\* ------------------------------------------------------------------ */

export const myAutomatedCallPreferences = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const donor = await getDonorProfile(ctx, user._id);
    if (!donor) {
      return {
        isDonor: false,
        consent: false,
        consentedAt: null,
        optedOutAt: null,
        calls: [],
        scriptVersion: DONOR_CALL_SCRIPT_VERSION,
      };
    }
    const consent = await ctx.db
      .query("donorConsents")
      .withIndex("by_profile", (q) => q.eq("donorProfileId", donor._id))
      .first();
    const calls = await ctx.db
      .query("donorCallLogs")
      .withIndex("by_donor", (q) => q.eq("donorUserId", user._id))
      .collect();
    return {
      isDonor: true,
      consent:
        consent?.automatedCallsConsent === true && consent.automatedCallsOptOutAt == null,
      consentedAt: consent?.automatedCallsConsentAt ?? null,
      optedOutAt: consent?.automatedCallsOptOutAt ?? null,
      calls: calls
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 25)
        .map((call) => ({
          _id: call._id,
          institutionName: call.requestingInstitutionName,
          institutionType: call.requestingInstitutionType,
          bloodGroup: call.bloodGroup,
          status: call.status,
          suppressionReason: call.suppressionReason ?? null,
          createdAt: call.createdAt,
        })),
      scriptVersion: DONOR_CALL_SCRIPT_VERSION,
    };
  },
});

export const setAutomatedCallConsent = mutation({
  args: { consent: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const donor = await getDonorProfile(ctx, user._id);
    if (!donor) {
      throw new Error("Only registered donors can manage automated-call consent.");
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("donorConsents")
      .withIndex("by_profile", (q) => q.eq("donorProfileId", donor._id))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        automatedCallsConsent: args.consent,
        automatedCallsConsentAt: args.consent ? now : existing.automatedCallsConsentAt,
        automatedCallsOptOutAt: args.consent ? undefined : now,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("donorConsents", {
        donorUserId: user._id,
        donorProfileId: donor._id,
        shareLocation: false,
        grantedAt: now,
        expiresAt: now,
        revokedAt: now,
        automatedCallsConsent: args.consent,
        automatedCallsConsentAt: args.consent ? now : undefined,
        automatedCallsOptOutAt: args.consent ? undefined : now,
        updatedAt: now,
      });
    }

    // Withdraw queued calls immediately when consent is turned off.
    if (!args.consent) {
      const pending = await ctx.db
        .query("donorCallLogs")
        .withIndex("by_donor", (q) => q.eq("donorUserId", user._id))
        .collect();
      for (const row of pending) {
        if (row.status === "queued") {
          await ctx.db.patch(row._id, {
            status: "opted_out",
            suppressionReason: describeSuppression("opted_out"),
            updatedAt: now,
          });
        }
      }
    }

    await logCommunityActivity(ctx, user._id, {
      kind: "consent",
      title: args.consent ? "Automated donation calls enabled" : "Automated donation calls disabled",
      detail: args.consent
        ? "A verified hospital or blood bank may call you about an urgent request. You can opt out at any time."
        : "You will not receive automated donation request calls.",
    });

    return { consent: args.consent, optedOutAt: args.consent ? null : now };
  },
});

/* ------------------------------------------------------------------ *\
 * Institution-facing call status
\* ------------------------------------------------------------------ */

export const callStatusForRequest = query({
  args: { requestId: v.id("bloodRequests") },
  handler: async (ctx, args) => {
    // Read by a subscription, so an unauthorized viewer gets an empty result
    // instead of a thrown error that would break the whole request page.
    const user = await optionalUser(ctx);
    if (!user || user.suspended) return { allowed: false as const, calls: [], summary: null };
    if (!hasAnyRole(user, STAFF_ROLES)) {
      return { allowed: false as const, calls: [], summary: null };
    }
    const rows = await ctx.db
      .query("donorCallLogs")
      .withIndex("by_request", (q) => q.eq("requestId", args.requestId))
      .collect();
    if (rows.length === 0) return { allowed: false, calls: [], summary: null };
    if (roleOf(user) !== "admin" && rows[0].requestingOrgId !== user.organizationId) {
      return { allowed: false, calls: [], summary: null };
    }
    const summary = {
      total: rows.length,
      placed: rows.filter(
        (row) => row.status !== "queued" && row.status !== "suppressed",
      ).length,
      answered: rows.filter((row) => row.answeredAt != null).length,
      suppressed: rows.filter((row) => row.status === "suppressed").length,
      optedOut: rows.filter((row) => row.status === "opted_out").length,
      scriptVersion: DONOR_CALL_SCRIPT_VERSION,
    };
    return {
      allowed: true,
      summary,
      calls: rows
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((row) => ({
          _id: row._id,
          institutionName: row.requestingInstitutionName,
          donorMasked: row.phoneMasked,
          status: row.status,
          attempt: row.attempt,
          suppressionReason: row.suppressionReason ?? null,
          provider: row.provider,
          providerCallId: row.providerCallId ?? null,
          createdAt: row.createdAt,
          initiatedAt: row.initiatedAt ?? null,
          answeredAt: row.answeredAt ?? null,
          endedAt: row.endedAt ?? null,
        })),
    };
  },
});

/* ------------------------------------------------------------------ *\
 * Queueing
\* ------------------------------------------------------------------ */

/**
 * Creates one call row per donor invitation. Donors without consent get a
 * `suppressed` row for the audit trail and are never dialled.
 */
export const enqueueCallsForRequest = internalMutation({
  args: { requestId: v.id("bloodRequests") },
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (!request?.hospitalOrgId) {
      return { queued: 0, suppressed: 0, skipped: "no_institution" as const };
    }
    const org = await ctx.db.get(request.hospitalOrgId);
    if (!org || org.status !== "verified") {
      return { queued: 0, suppressed: 0, skipped: "institution_not_verified" as const };
    }
    // Only verified hospitals and blood banks raise calls. A Red Cross branch
    // cannot own a request under this policy.
    if (org.type !== "hospital" && org.type !== "blood_bank") {
      return { queued: 0, suppressed: 0, skipped: "institution_type" as const };
    }

    const invitations = await ctx.db
      .query("donorInvitations")
      .withIndex("by_request", (q) => q.eq("requestId", request._id))
      .collect();

    const now = Date.now();
    const policy = policyFromEnv();
    let queued = 0;
    let suppressed = 0;

    for (const invitation of invitations) {
      if (invitation.status !== "sent") continue;
      const dedupeKey = `donorcall:${invitation.idempotencyKey}`;
      const already = await ctx.db
        .query("donorCallLogs")
        .withIndex("by_dedupe", (q) => q.eq("dedupeKey", dedupeKey))
        .first();
      if (already) continue;

      const donor = await ctx.db.get(invitation.donorProfileId);
      if (!donor) continue;
      const consent = await ctx.db
        .query("donorConsents")
        .withIndex("by_profile", (q) => q.eq("donorProfileId", donor._id))
        .first();
      const consentGiven = consent?.automatedCallsConsent === true;
      const optedOutAt = consent?.automatedCallsOptOutAt ?? null;

      const base = {
        invitationId: invitation._id,
        requestId: request._id,
        requestingOrgId: org._id,
        requestingInstitutionType: org.type as "hospital" | "blood_bank",
        requestingInstitutionName: org.name,
        donorUserId: invitation.donorUserId,
        donorProfileId: donor._id,
        phoneMasked: maskPhone(donor.phone),
        bloodGroup: invitation.bloodGroup,
        component: invitation.component,
        urgency: request.urgency,
        scriptVersion: DONOR_CALL_SCRIPT_VERSION,
        language: languageFromEnv(),
        provider: "twilio_voice",
        attempt: 0,
        dedupeKey,
        createdAt: now,
        updatedAt: now,
      };

      const reason: SuppressionReason | null =
        optedOutAt != null
          ? "opted_out"
          : !consentGiven
            ? "no_consent"
            : !donor.phone
              ? "no_phone"
              : policy.eligibleUrgencies.includes(request.urgency)
                ? null
                : "urgency_not_eligible";

      if (reason) {
        await ctx.db.insert("donorCallLogs", {
          ...base,
          status: reason === "opted_out" ? "opted_out" : "suppressed",
          suppressionReason: describeSuppression(reason),
        });
        suppressed += 1;
        continue;
      }

      await ctx.db.insert("donorCallLogs", {
        ...base,
        status: "queued",
        nextAttemptAt: now,
      });
      queued += 1;
    }

    return { queued, suppressed, skipped: null };
  },
});

/* ------------------------------------------------------------------ *\
 * Dispatch
\* ------------------------------------------------------------------ */

export const pendingCalls = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const now = Date.now();
    const rows = await ctx.db
      .query("donorCallLogs")
      .withIndex("by_status", (q) => q.eq("status", "queued"))
      .take(Math.max(10, Math.min(200, args.limit * 4)));
    return rows
      .filter((row) => row.nextAttemptAt == null || row.nextAttemptAt <= now)
      .slice(0, Math.max(1, Math.min(25, args.limit)));
  },
});

type PreparedAttempt =
  | { placed: false; callId: Id<"donorCallLogs">; reason: SuppressionReason | "not_found" }
  | {
      placed: true;
      callId: Id<"donorCallLogs">;
      to: string;
      script: string;
      language: string;
      institutionName: string;
    };

/**
 * Re-validates consent and limits immediately before dialling. This is the only
 * place a call attempt counter is incremented, so two dispatchers can never both
 * place the same attempt.
 */
export const prepareAttempt = internalMutation({
  args: {
    callId: v.id("donorCallLogs"),
    websiteUrl: v.string(),
    language: v.string(),
  },
  handler: async (ctx, args): Promise<PreparedAttempt> => {
    const row = await ctx.db.get(args.callId);
    if (!row) return { placed: false, callId: args.callId, reason: "not_found" };
    if (row.status !== "queued") {
      return { placed: false, callId: row._id, reason: "invitation_closed" };
    }
    const now = Date.now();
    const policy = policyFromEnv();

    const donor = await ctx.db.get(row.donorProfileId);
    if (!donor) return { placed: false, callId: row._id, reason: "no_phone" };
    const consent = await ctx.db
      .query("donorConsents")
      .withIndex("by_profile", (q) => q.eq("donorProfileId", donor._id))
      .first();
    const invitation = row.invitationId ? await ctx.db.get(row.invitationId) : null;

    const invitationId = row.invitationId;
    const sameInvitation = invitationId
      ? (
          await ctx.db
            .query("donorCallLogs")
            .withIndex("by_invitation", (q) => q.eq("invitationId", invitationId))
            .collect()
        ).filter((entry) => entry.status !== "queued" && entry.status !== "suppressed")
      : [];
    const attempted = sameInvitation.filter((entry) => entry.initiatedAt != null);
    const lastAttemptAt =
      attempted.length > 0
        ? Math.max(...attempted.map((entry) => entry.initiatedAt ?? 0))
        : null;

    const dayStart = now - 24 * 3_600_000;
    const donorRows = await ctx.db
      .query("donorCallLogs")
      .withIndex("by_donor", (q) => q.eq("donorUserId", row.donorUserId))
      .collect();
    const attemptsForDonorToday = donorRows.filter(
      (entry) => entry.initiatedAt != null && entry.initiatedAt > dayStart,
    ).length;

    const reason = callSuppressionReason({
      now,
      policy,
      urgency: row.urgency,
      automatedCallsConsent: consent?.automatedCallsConsent === true,
      optedOutAt: consent?.automatedCallsOptOutAt ?? null,
      invitationStatus: invitation?.status ?? "cancelled",
      attemptsForInvitation: attempted.length,
      attemptsForDonorToday,
      lastAttemptAt,
      phone: donor.phone ?? null,
    });

    if (reason) {
      await ctx.db.patch(row._id, {
        status: reason === "opted_out" ? "opted_out" : "suppressed",
        suppressionReason: describeSuppression(reason),
        websiteUrl: args.websiteUrl,
        updatedAt: now,
        nextAttemptAt: undefined,
      });
      return { placed: false, callId: row._id, reason };
    }

    const script = buildDonorCallScript({
      institutionName: row.requestingInstitutionName,
      bloodGroup: row.bloodGroup,
      websiteUrl: args.websiteUrl,
    });

    await ctx.db.patch(row._id, {
      status: "initiated",
      attempt: row.attempt + 1,
      websiteUrl: args.websiteUrl,
      language: args.language,
      consentVerifiedAt: now,
      initiatedAt: now,
      updatedAt: now,
      nextAttemptAt: undefined,
      suppressionReason: undefined,
      error: undefined,
    });

    return {
      placed: true,
      callId: row._id,
      to: donor.phone ?? "",
      script: script.text,
      language: args.language,
      institutionName: row.requestingInstitutionName,
    };
  },
});

export type DonorCallDispatchResult = {
  processed: number;
  placed: number;
  suppressed: number;
  failed: number;
  retrying: number;
  providerConfigured: boolean;
  websiteConfigured: boolean;
};

const RETRYABLE = new Set(["failed", "no_answer", "busy"]);

export const recordCallOutcome = internalMutation({
  args: {
    callId: v.id("donorCallLogs"),
    status: v.union(
      v.literal("initiated"),
      v.literal("ringing"),
      v.literal("answered"),
      v.literal("completed"),
      v.literal("failed"),
      v.literal("no_answer"),
      v.literal("busy"),
    ),
    providerCallId: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.callId);
    if (!row) return { ok: false as const };
    const now = Date.now();
    const retry =
      RETRYABLE.has(args.status) &&
      row.attempt < policyFromEnv().maxAttemptsPerInvitation;
    await ctx.db.patch(row._id, {
      status: retry ? "queued" : args.status,
      providerCallId: args.providerCallId ?? row.providerCallId,
      error: args.error,
      updatedAt: now,
      answeredAt: args.status === "answered" ? now : row.answeredAt,
      endedAt: ["completed", "failed", "no_answer", "busy"].includes(args.status)
        ? now
        : row.endedAt,
      nextAttemptAt: retry
        ? now + policyFromEnv().retryCooldownMinutes * 60_000
        : undefined,
    });
    return { ok: true as const, retrying: retry };
  },
});

/** Status callback for the voice provider, keyed by its call id. */
export const recordProviderStatus = internalMutation({
  args: {
    providerCallId: v.string(),
    providerStatus: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("donorCallLogs")
      .withIndex("by_provider_call", (q) => q.eq("providerCallId", args.providerCallId))
      .first();
    if (!row) return { ok: false as const };
    const now = Date.now();
    const map: Record<string, "initiated" | "ringing" | "answered" | "completed" | "failed" | "no_answer" | "busy"> = {
      queued: "initiated",
      initiated: "initiated",
      ringing: "ringing",
      "in-progress": "answered",
      answered: "answered",
      completed: "completed",
      busy: "busy",
      "no-answer": "no_answer",
      failed: "failed",
      canceled: "failed",
    };
    const status = map[args.providerStatus.toLowerCase()];
    if (!status) return { ok: true as const, ignored: true as const };
    await ctx.db.patch(row._id, {
      status,
      updatedAt: now,
      answeredAt: status === "answered" ? (row.answeredAt ?? now) : row.answeredAt,
      endedAt: ["completed", "failed", "no_answer", "busy"].includes(status)
        ? now
        : row.endedAt,
      nextAttemptAt: undefined,
    });
    return { ok: true as const, ignored: false as const };
  },
});

async function placeTwilioCall(input: {
  to: string;
  twiml: string;
}): Promise<{ ok: true; providerCallId?: string } | { ok: false; error: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_VOICE_FROM_NUMBER ?? process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) {
    return {
      ok: false,
      error:
        "Voice provider not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VOICE_FROM_NUMBER (or TWILIO_FROM_NUMBER) on the deployment.",
    };
  }
  try {
    const body = new URLSearchParams({ To: input.to, From: from, Twiml: input.twiml });
    const callback = process.env.DONOR_CALL_STATUS_CALLBACK_URL;
    if (callback) body.set("StatusCallback", callback);
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (!response.ok) {
      return { ok: false, error: `Voice provider returned HTTP ${response.status}.` };
    }
    const payload = (await response.json().catch(() => null)) as { sid?: string } | null;
    return { ok: true, providerCallId: payload?.sid };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Voice call failed.",
    };
  }
}

/**
 * Drains queued donor calls. Nothing is dialled without provider credentials and
 * a configured official website URL, so an unconfigured deployment records an
 * explicit suppression instead of pretending a call happened.
 */
export const dispatchPending = internalAction({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args): Promise<DonorCallDispatchResult> => {
    const websiteUrl = websiteUrlFromConfig();
    const language = languageFromEnv();
    const providerConfigured = Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        (process.env.TWILIO_VOICE_FROM_NUMBER ?? process.env.TWILIO_FROM_NUMBER),
    );
    if (!websiteUrl || !providerConfigured) {
      return {
        processed: 0,
        placed: 0,
        suppressed: 0,
        failed: 0,
        retrying: 0,
        providerConfigured,
        websiteConfigured: Boolean(websiteUrl),
      };
    }

    const calls = await ctx.runQuery(internal.donorCalls.pendingCalls, {
      limit: args.limit ?? 10,
    });
    let placed = 0;
    let suppressed = 0;
    let failed = 0;
    let retrying = 0;

    for (const call of calls) {
      const prepared = await ctx.runMutation(internal.donorCalls.prepareAttempt, {
        callId: call._id,
        websiteUrl,
        language,
      });
      if (!prepared.placed) {
        if (prepared.reason === "not_found") continue;
        suppressed += 1;
        continue;
      }

      const script = buildDonorCallScript({
        institutionName: prepared.institutionName,
        bloodGroup: call.bloodGroup,
        websiteUrl,
      });
      const twiml = buildCallTwiml(script, prepared.language);
      const result = await placeTwilioCall({ to: prepared.to, twiml });
      if (result.ok) {
        placed += 1;
        await ctx.runMutation(internal.donorCalls.recordCallOutcome, {
          callId: prepared.callId,
          status: "initiated",
          providerCallId: result.providerCallId,
        });
      } else {
        failed += 1;
        const outcome = await ctx.runMutation(internal.donorCalls.recordCallOutcome, {
          callId: prepared.callId,
          status: "failed",
          error: result.error,
        });
        if (outcome.ok && outcome.retrying) retrying += 1;
      }
    }

    return {
      processed: calls.length,
      placed,
      suppressed,
      failed,
      retrying,
      providerConfigured,
      websiteConfigured: true,
    };
  },
});

/** Dispatcher entry point used by the cron and after a shortfall escalation. */
export const drainQueue = internalAction({
  args: { requestId: v.optional(v.id("bloodRequests")) },
  handler: async (
    ctx,
    args,
  ): Promise<{ queued: number; result: DonorCallDispatchResult }> => {
    let queued = 0;
    if (args.requestId) {
      const enqueued = await ctx.runMutation(internal.donorCalls.enqueueCallsForRequest, {
        requestId: args.requestId,
      });
      queued = enqueued.queued;
    }
    const result: DonorCallDispatchResult = await ctx.runAction(
      internal.donorCalls.dispatchPending,
      { limit: 10 },
    );
    return { queued, result };
  },
});
