import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { buildNotificationEmailHtml } from "./lib/notificationEmail";
import { DEFAULT_ASSET_BASE_URL, type EmailTemplate } from "./lib/emailShell";

const BATCH = 20;
const MAX_ATTEMPTS = 3;

export const pendingJobs = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const now = Date.now();
    const jobs = await ctx.db
      .query("notificationJobs")
      .withIndex("by_status", (q) => q.eq("status", "queued"))
      .take(Math.max(20, Math.min(100, args.limit * 3)));
    return jobs
      .filter((job) => job.nextAttemptAt == null || job.nextAttemptAt <= now)
      .slice(0, Math.max(1, Math.min(BATCH, args.limit)));
  },
});

export const markJob = internalMutation({
  args: {
    jobId: v.id("notificationJobs"),
    status: v.union(
      v.literal("queued"),
      v.literal("sent"),
      v.literal("failed"),
      v.literal("skipped_no_provider"),
    ),
    error: v.optional(v.string()),
    nextAttemptAt: v.optional(v.number()),
    providerMessageId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job) return;
    await ctx.db.patch(job._id, {
      status: args.status,
      attempts: job.attempts + 1,
      lastError: args.error,
      nextAttemptAt: args.nextAttemptAt,
      providerMessageId: args.providerMessageId,
      sentAt: args.status === "sent" ? Date.now() : undefined,
    });
  },
});

type SendResult = {
  status: "sent" | "failed" | "skipped_no_provider";
  error?: string;
  providerMessageId?: string;
};

/** Splits "LifeLink <alerts@example.org>" into the address and the display
 * name. Brevo wants them as separate fields; Resend accepts the whole string. */
function splitFromAddress(from: string): { email: string; name: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!match) return { email: from.trim(), name: "LifeLink" };
  const name = match[1].trim() || "LifeLink";
  return { email: match[2].trim(), name };
}

/** Shared header, with the animation that belongs to this kind of email. */
function emailHtml(subject: string, body: string, template?: EmailTemplate): string {
  const assetBase = process.env.EMAIL_ASSET_BASE_URL || DEFAULT_ASSET_BASE_URL;
  return buildNotificationEmailHtml({ subject, body, template, assetBase });
}

type EmailJob = {
  recipient: string;
  subject: string;
  body: string;
  emailTemplate?: string;
};

async function sendViaBrevo(
  apiKey: string,
  from: string,
  job: EmailJob,
): Promise<string | undefined> {
  const sender = splitFromAddress(from);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender,
      to: [{ email: job.recipient }],
      subject: job.subject,
      textContent: job.body,
      htmlContent: emailHtml(job.subject, job.body, job.emailTemplate as EmailTemplate | undefined),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Email provider returned HTTP ${response.status}.`);
  }
  const payload = (await response.json().catch(() => null)) as { messageId?: string } | null;
  return payload?.messageId;
}

async function sendViaResend(
  apiKey: string,
  from: string,
  job: EmailJob,
): Promise<string | undefined> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [job.recipient],
      subject: job.subject,
      text: job.body,
      html: emailHtml(job.subject, job.body, job.emailTemplate as EmailTemplate | undefined),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Email provider returned HTTP ${response.status}.`);
  }
  const payload = (await response.json().catch(() => null)) as { id?: string } | null;
  return payload?.id;
}

/**
 * Sends one queued email. Brevo goes first when configured, because it is the
 * verified sender; Resend stays as the fallback. When neither provider is
 * configured the job is recorded as skipped with the exact env vars needed, so
 * the UI never claims a message was delivered.
 */
async function sendEmail(job: EmailJob): Promise<SendResult> {
  const senders: Array<{ provider: "brevo" | "resend"; apiKey: string; from: string }> = [];
  const brevoKey = process.env.BREVO_API_KEY;
  const brevoFrom = process.env.BREVO_FROM_EMAIL;
  if (brevoKey && brevoFrom) {
    senders.push({ provider: "brevo", apiKey: brevoKey, from: brevoFrom });
  }
  const resendKey = process.env.RESEND_API_KEY;
  const resendFrom = process.env.RESEND_FROM_EMAIL;
  if (resendKey && resendFrom) {
    senders.push({ provider: "resend", apiKey: resendKey, from: resendFrom });
  }
  if (senders.length === 0) {
    return {
      status: "skipped_no_provider",
      error:
        "Email provider not configured. Add BREVO_API_KEY and BREVO_FROM_EMAIL, or RESEND_API_KEY and RESEND_FROM_EMAIL, to deliver this message.",
    };
  }
  let lastError: string | undefined;
  for (const sender of senders) {
    try {
      const providerMessageId =
        sender.provider === "brevo"
          ? await sendViaBrevo(sender.apiKey, sender.from, job)
          : await sendViaResend(sender.apiKey, sender.from, job);
      return { status: "sent", providerMessageId };
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Email delivery failed.";
    }
  }
  return { status: "failed", error: lastError ?? "Email delivery failed." };
}

async function sendSms(job: { recipient: string; body: string }): Promise<SendResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) {
    return {
      status: "skipped_no_provider",
      error:
        "SMS provider not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER to deliver SMS.",
    };
  }
  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: job.recipient, From: from, Body: job.body }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) {
      return { status: "failed", error: `SMS provider returned HTTP ${response.status}.` };
    }
    const payload = (await response.json().catch(() => null)) as { sid?: string } | null;
    return { status: "sent", providerMessageId: payload?.sid };
  } catch (error) {
    return {
      status: "failed",
      error: error instanceof Error ? error.message : "SMS delivery failed.",
    };
  }
}

/**
 * Drains the notification outbox. Providers are optional: when no credentials
 * exist the job is recorded as skipped with the exact env vars needed, so the
 * UI never claims a message was delivered.
 */
export const dispatchPending = internalAction({
  args: {},
  handler: async (ctx): Promise<{
    processed: number;
    sent: number;
    failed: number;
    skipped: number;
    retrying: number;
  }> => {
    const jobs = await ctx.runQuery(internal.notificationsQueue.pendingJobs, { limit: BATCH });
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let retrying = 0;
    for (const job of jobs) {
      let result: SendResult;
      if (job.channel === "email") result = await sendEmail(job);
      else if (job.channel === "sms") result = await sendSms(job);
      else
        result = {
          status: "skipped_no_provider",
          error:
            "Push delivery requires Firebase Cloud Messaging credentials and a registered device token; neither is configured.",
        };
      const attempts = job.attempts + 1;
      const shouldRetry = result.status === "failed" && attempts < MAX_ATTEMPTS;
      await ctx.runMutation(internal.notificationsQueue.markJob, {
        jobId: job._id,
        status: shouldRetry ? "queued" : result.status,
        error: result.error,
        providerMessageId: result.providerMessageId,
        nextAttemptAt: shouldRetry
          ? Date.now() + 60_000 * attempts
          : undefined,
      });
      if (result.status === "sent") sent += 1;
      else if (shouldRetry) retrying += 1;
      else if (result.status === "failed") failed += 1;
      else skipped += 1;
    }
    return { processed: jobs.length, sent, failed, skipped, retrying };
  },
});
