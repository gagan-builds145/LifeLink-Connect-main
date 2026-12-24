import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import {
  audit,
  notifyUser,
  recordSecurityEvent,
  requireRole,
  requireText,
} from "./lib/helpers";
import { istDate, istNowParts, requireHospitalAdmin, validYmd } from "./lib/hospitalAdmin";
import {
  ensureDepartmentDashboards,
  type DepartmentKey,
} from "./lib/hospitalDepartments";
import { randomHex, sha256Hex } from "./lib/hash";
import {
  dummyDepartmentPasswordHash,
  hashDepartmentPassword,
  verifyDepartmentPassword,
} from "./lib/password";
import { staffRoleOf } from "./lib/staff";
import { BED_FIELDS } from "../lib/hospitalBeds";
import { resolveAccountByIdentifier } from "./lib/memberIdentity";

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_REPORT_FILE_BYTES = 5 * 1024 * 1024;
const UPLOAD_INTENT_TTL_MS = 10 * 60 * 1000;
const ALLOWED_REPORT_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_FAILURE_LIMIT_PER_DASHBOARD = 20;
const LOGIN_FAILURE_LIMIT_GLOBAL = 600;

const departmentKeyValidator = v.union(
  v.literal("administration_billing"),
  v.literal("laboratory"),
  v.literal("pharmacy"),
  v.literal("reception"),
);

type Ctx = QueryCtx | MutationCtx;

function validateDepartmentPassword(password: string) {
  if (typeof password !== "string" || password.length < 8) {
    throw new Error("Use at least 8 characters for the dashboard password.");
  }
  if (password.length > 128) {
    throw new Error("The dashboard password is too long.");
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error("The dashboard password must include at least one letter and one number.");
  }
  return password;
}

async function dashboardRowFor(
  ctx: Ctx,
  organizationId: Id<"organizations">,
  key: DepartmentKey,
) {
  return await ctx.db
    .query("hospitalDepartmentDashboards")
    .withIndex("by_org_key", (q) =>
      q.eq("organizationId", organizationId).eq("key", key),
    )
    .first();
}

async function requireDepartmentSession(ctx: Ctx, token: string) {
  const clean = token.trim();
  if (clean.length < 16) throw new Error("Sign in to the department dashboard first.");
  const tokenHash = sha256Hex(clean);
  const session = await ctx.db
    .query("hospitalDepartmentSessions")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .first();
  if (!session || session.expiresAt <= Date.now()) {
    throw new Error("The department dashboard session expired. Sign in again.");
  }
  const dashboard = await ctx.db.get(session.dashboardRowId);
  if (!dashboard || dashboard.organizationId !== session.organizationId) {
    throw new Error("This dashboard is not available. Sign in again.");
  }
  const org = await ctx.db.get(dashboard.organizationId);
  if (!org || org.status !== "verified") {
    throw new Error("This hospital is not verified yet.");
  }
  return { session, dashboard, org };
}

async function requireDepartment(
  ctx: Ctx,
  token: string,
  key: DepartmentKey,
) {
  const access = await requireDepartmentSession(ctx, token);
  if (access.dashboard.key !== key) {
    throw new Error("This dashboard session cannot open that department dashboard.");
  }
  return access;
}

function periodCounts(dates: string[], today: string, month: string, year: string) {
  return {
    day: dates.filter((date) => date === today).length,
    month: dates.filter((date) => date.startsWith(month)).length,
    year: dates.filter((date) => date.startsWith(year)).length,
    overall: dates.length,
  };
}

async function auditDepartmentAction(
  ctx: MutationCtx,
  input: {
    organizationId: Id<"organizations">;
    action: string;
    entityType: string;
    entityId: string;
    detail: string;
    dashboardId: string;
    sessionId: string;
  },
) {
  await ctx.db.insert("auditLogs", {
    actorRole: "department_dashboard",
    // Only the internal session id and public dashboard id are recorded.
    // Tokens, passwords and hashes are never written to the audit log.
    actorSessionId: input.sessionId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    detail: `${input.detail} Department dashboard ${input.dashboardId}, session ${input.sessionId}.`,
    organizationId: input.organizationId,
    createdAt: Date.now(),
  });
}

/**
 * Department admin access: the legacy hospital admin session stays mandatory,
 * and an active organisation membership with the matching permission is
 * required on top of it. This mirrors payroll organisation access.
 */
async function requireDepartmentAdminBase(ctx: Ctx) {
  const { user, org } = await requireHospitalAdmin(ctx);
  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_org_user", (q) =>
      q.eq("organizationId", org._id).eq("userId", user._id),
    )
    .first();
  if (!membership || membership.status !== "active" || membership.permissions.length === 0) {
    throw new Error("You do not have active hospital admin access to this organisation.");
  }
  return { user, org, membership };
}

async function requireDepartmentAdminWrite(ctx: MutationCtx) {
  const access = await requireDepartmentAdminBase(ctx);
  if (!(access.membership.permissions as string[]).includes("payroll.settings.manage")) {
    throw new Error("Missing required permission: payroll.settings.manage.");
  }
  return access;
}

async function requireDepartmentAdminRead(ctx: Ctx) {
  const access = await requireDepartmentAdminBase(ctx);
  if (!(access.membership.permissions as string[]).includes("payroll.view")) {
    throw new Error("Missing required permission: payroll.view.");
  }
  return access;
}

/* ------------------------------------------------------------------ *
 * Hospital admin: department dashboard IDs, passwords and settings
 * ------------------------------------------------------------------ */

/** Creates any missing default dashboard rows for this hospital. */
export const ensureDashboards = mutation({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireDepartmentAdminWrite(ctx);
    const rows = await ensureDepartmentDashboards(ctx, org);
    return {
      count: rows.length,
      keys: rows.map((row) => row.key),
    };
  },
});

/** Admin-only list of the four dashboard IDs, password state and settings. */
export const listDashboards = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireDepartmentAdminRead(ctx);
    const rows = await ctx.db
      .query("hospitalDepartmentDashboards")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    return rows
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((row) => ({
        key: row.key,
        name: row.name,
        dashboardId: row.dashboardId,
        passwordConfigured: Boolean(row.passwordHash && row.passwordSalt),
        passwordUpdatedAt: row.passwordUpdatedAt ?? null,
        dataScope: row.dataScope,
        dataTypes: row.dataTypes,
      }));
  },
});

/** Admin sets or replaces the password for one department dashboard. */
export const setDashboardPassword = mutation({
  args: { key: departmentKeyValidator, password: v.string() },
  handler: async (ctx, args) => {
    const { user, org } = await requireDepartmentAdminWrite(ctx);
    const password = validateDepartmentPassword(args.password);
    let row = await dashboardRowFor(ctx, org._id, args.key);
    if (!row) {
      await ensureDepartmentDashboards(ctx, org);
      row = await dashboardRowFor(ctx, org._id, args.key);
    }
    if (!row) throw new Error("That dashboard is not available for this hospital.");
    const salt = randomHex(16);
    const now = Date.now();
    const passwordHash = await hashDepartmentPassword(password, salt, String(row._id));
    await ctx.db.patch(row._id, {
      passwordHash,
      passwordSalt: salt,
      passwordUpdatedAt: now,
      updatedAt: now,
    });
    // A new password ends every old session for this dashboard.
    const sessions = await ctx.db
      .query("hospitalDepartmentSessions")
      .withIndex("by_dashboard_row", (q) => q.eq("dashboardRowId", row._id))
      .collect();
    for (const session of sessions) await ctx.db.delete(session._id);
    await audit(ctx, {
      actor: user,
      action: "hospital_department.password_set",
      entityType: "hospitalDepartmentDashboard",
      entityId: row.dashboardId,
      detail: `Password updated for ${row.name}.`,
      organizationId: org._id,
    });
    return { ok: true, key: row.key, passwordUpdatedAt: now };
  },
});

/** Admin updates what data the dashboard connects to and extracts. */
export const updateDashboardSettings = mutation({
  args: {
    key: departmentKeyValidator,
    dataScope: v.string(),
    dataTypes: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireDepartmentAdminWrite(ctx);
    let row = await dashboardRowFor(ctx, org._id, args.key);
    if (!row) {
      await ensureDepartmentDashboards(ctx, org);
      row = await dashboardRowFor(ctx, org._id, args.key);
    }
    if (!row) throw new Error("That dashboard is not available for this hospital.");
    const dataScope = requireText(args.dataScope, "Data connection note", 3, 240);
    if (args.dataTypes.length > 16) {
      throw new Error("Add at most 16 data types.");
    }
    const seen = new Set<string>();
    const dataTypes: string[] = [];
    for (const raw of args.dataTypes) {
      const value = raw.trim().slice(0, 60);
      if (!value) continue;
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      dataTypes.push(value);
    }
    const now = Date.now();
    await ctx.db.patch(row._id, { dataScope, dataTypes, updatedAt: now });
    await audit(ctx, {
      actor: user,
      action: "hospital_department.settings_updated",
      entityType: "hospitalDepartmentDashboard",
      entityId: row.dashboardId,
      detail: `Data settings updated for ${row.name}.`,
      organizationId: org._id,
    });
    return { ok: true, dataScope, dataTypes };
  },
});

/* ------------------------------------------------------------------ *
 * Common department sign-in page (dashboard ID + password)
 * ------------------------------------------------------------------ */

async function bumpLoginFailureCounter(ctx: MutationCtx, key: string, now: number) {
  const existing = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (existing) {
    await ctx.db.patch(existing._id, { count: existing.count + 1 });
  } else {
    await ctx.db.insert("rateLimits", { key, count: 1, windowStartedAt: now });
  }
}

/**
 * Common department sign-in. Returns a structured result so failed-attempt
 * counters survive the transaction (Convex rolls writes back on a throw).
 *
 * Failure throttling never locks out the correct password: the password is
 * verified first and a correct password clears the counter. An attacker who
 * only sends wrong passwords therefore cannot keep a real user out.
 */
export const login = mutation({
  args: { dashboardId: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    const dashboardId = args.dashboardId.trim().toUpperCase();
    const password = args.password;
    if (!dashboardId || !password) {
      throw new Error("Enter the dashboard ID and password.");
    }
    const now = Date.now();
    const bucket = Math.floor(now / LOGIN_FAILURE_WINDOW_MS);
    const idDigest = sha256Hex(dashboardId);
    const perDashboardKey = `dept-login-fail:${idDigest}:${bucket}`;
    const globalKey = `dept-login-fail:global:${bucket}`;

    const row = await ctx.db
      .query("hospitalDepartmentDashboards")
      .withIndex("by_dashboard_id", (q) => q.eq("dashboardId", dashboardId))
      .first();

    let verified = false;
    let upgradeSalt: string | null = null;
    if (row && row.passwordHash && row.passwordSalt) {
      const check = await verifyDepartmentPassword(
        password,
        row.passwordSalt,
        String(row._id),
        row.passwordHash,
      );
      verified = check.valid;
      if (verified && check.legacy) upgradeSalt = randomHex(16);
    } else {
      // Equalise timing for an unknown dashboard ID.
      await dummyDepartmentPasswordHash(password);
    }

    if (!verified || !row) {
      const perDashboard = await ctx.db
        .query("rateLimits")
        .withIndex("by_key", (q) => q.eq("key", perDashboardKey))
        .unique();
      const global = await ctx.db
        .query("rateLimits")
        .withIndex("by_key", (q) => q.eq("key", globalKey))
        .unique();
      if (
        (perDashboard?.count ?? 0) >= LOGIN_FAILURE_LIMIT_PER_DASHBOARD ||
        (global?.count ?? 0) >= LOGIN_FAILURE_LIMIT_GLOBAL
      ) {
        await recordSecurityEvent(ctx, {
          kind: "rate_limited",
          severity: "medium",
          service: "auth",
          reason: "Department login failure limit reached.",
          summary: "Department dashboard sign-in throttled.",
          entityType: "hospitalDepartmentDashboard",
          entityId: idDigest,
          organizationId: row?.organizationId,
        });
        return {
          ok: false as const,
          error: "Too many failed attempts. Please wait a few minutes and try again.",
        };
      }
      await bumpLoginFailureCounter(ctx, perDashboardKey, now);
      await bumpLoginFailureCounter(ctx, globalKey, now);
      await recordSecurityEvent(ctx, {
        kind: "auth_failure",
        severity: "low",
        service: "auth",
        reason: "Department dashboard sign-in failed.",
        summary: "Department dashboard sign-in failed.",
        entityType: "hospitalDepartmentDashboard",
        entityId: idDigest,
        organizationId: row?.organizationId,
      });
      return { ok: false as const, error: "Dashboard ID or password is not correct." };
    }

    const org = await ctx.db.get(row.organizationId);
    if (!org || org.status !== "verified") {
      throw new Error("This hospital is not verified yet.");
    }

    // Clear this dashboard's failure counter after a successful login.
    const perDashboard = await ctx.db
      .query("rateLimits")
      .withIndex("by_key", (q) => q.eq("key", perDashboardKey))
      .unique();
    if (perDashboard && perDashboard.count > 0) {
      await ctx.db.patch(perDashboard._id, { count: 0 });
    }
    if (upgradeSalt && row.passwordSalt) {
      await ctx.db.patch(row._id, {
        passwordHash: await hashDepartmentPassword(password, upgradeSalt, String(row._id)),
        passwordSalt: upgradeSalt,
        updatedAt: now,
      });
    }

    const token = randomHex(32);
    const expiresAt = now + SESSION_TTL_MS;
    await ctx.db.insert("hospitalDepartmentSessions", {
      dashboardRowId: row._id,
      organizationId: row.organizationId,
      key: row.key,
      tokenHash: sha256Hex(token),
      expiresAt,
      createdAt: now,
    });
    return {
      ok: true as const,
      token,
      key: row.key,
      name: row.name,
      organizationName: org.name,
      expiresAt,
    };
  },
});

/** Current department session, or null when the token is missing or expired. */
export const session = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const clean = args.token.trim();
    if (clean.length < 16) return null;
    const sessionRow = await ctx.db
      .query("hospitalDepartmentSessions")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", sha256Hex(clean)))
      .first();
    if (!sessionRow || sessionRow.expiresAt <= Date.now()) return null;
    const dashboard = await ctx.db.get(sessionRow.dashboardRowId);
    if (!dashboard) return null;
    const org = await ctx.db.get(sessionRow.organizationId);
    if (!org || org.status !== "verified") return null;
    return {
      key: dashboard.key,
      name: dashboard.name,
      organizationName: org.name,
      dataScope: dashboard.dataScope,
      dataTypes: dashboard.dataTypes,
      expiresAt: sessionRow.expiresAt,
    };
  },
});

export const logout = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const clean = args.token.trim();
    if (clean.length < 16) return { ok: true };
    const sessionRow = await ctx.db
      .query("hospitalDepartmentSessions")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", sha256Hex(clean)))
      .first();
    if (sessionRow) await ctx.db.delete(sessionRow._id);
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * Administration and Billing dashboard
 * ------------------------------------------------------------------ */

export const admissionBillingBoard = query({
  args: { token: v.string(), date: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { dashboard, org } = await requireDepartment(
      ctx,
      args.token,
      "administration_billing",
    );
    const now = Date.now();
    const parts = istNowParts(now);
    const date = args.date && validYmd(args.date) ? args.date : parts.date;

    const admissions = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const admitted = admissions
      .filter((row) => row.status === "admitted")
      .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber));

    const events = await ctx.db
      .query("hospitalClinicalEvents")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const operationDates = events
      .filter((row) => row.kind === "operation")
      .map((row) => row.date);

    const bills = await ctx.db
      .query("hospitalBills")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const dailyBills = bills
      .filter((row) => istDate(row.createdAt) === date)
      .sort((a, b) => b.createdAt - a.createdAt);

    return {
      department: dashboard.name,
      hospitalName: org.name,
      date,
      today: parts.date,
      admittedCount: admitted.length,
      bedAllotments: admitted.map((row) => ({
        admissionId: row._id,
        patientName: row.patientName,
        donorId: row.donorId,
        roomNumber: row.roomNumber,
        ward: row.ward ?? null,
        disease: row.disease,
        doctorName: row.doctorName ?? null,
        admittedAt: row.admittedAt,
      })),
      operations: periodCounts(operationDates, parts.date, parts.month, parts.year),
      dailyBilling: {
        date,
        billCount: dailyBills.length,
        total: Math.round(dailyBills.reduce((sum, row) => sum + row.total, 0) * 100) / 100,
        bills: dailyBills.map((row) => ({
          billId: row._id,
          billNumber: row.billNumber,
          patientName: row.patientName,
          donorId: row.donorId,
          total: row.total,
          createdAt: row.createdAt,
        })),
      },
    };
  },
});

/* ------------------------------------------------------------------ *
 * Laboratory dashboard
 * ------------------------------------------------------------------ */

/** Reads the real file signature instead of trusting the client MIME type. */
async function detectReportFileType(blob: Blob): Promise<string | null> {
  const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (
    header[0] === 0x25 &&
    header[1] === 0x50 &&
    header[2] === 0x44 &&
    header[3] === 0x46
  ) {
    return "application/pdf";
  }
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

/**
 * Issues a short-lived upload ticket for one laboratory session. Convex upload
 * URLs cannot restrict type or size at upload time, so the uploaded file is
 * checked and deleted if rejected when the report is attached.
 */
export const labUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const { session, dashboard, org } = await requireDepartment(
      ctx,
      args.token,
      "laboratory",
    );
    const now = Date.now();
    // Purge expired, unused upload intents for this dashboard. Any file that
    // was already claimed is deleted too; an unclaimed file leaves no server
    // reference and is covered by the storage retention policy.
    const oldIntents = await ctx.db
      .query("hospitalDepartmentUploads")
      .withIndex("by_dashboard_row", (q) => q.eq("dashboardRowId", dashboard._id))
      .collect();
    for (const old of oldIntents) {
      if (old.usedAt === undefined && old.expiresAt <= now) {
        if (old.storageId) {
          try {
            await ctx.storage.delete(old.storageId);
          } catch {
            // The file is already missing; remove the intent either way.
          }
        }
        await ctx.db.delete(old._id);
      }
    }
    const uploadUrl = await ctx.storage.generateUploadUrl();
    const uploadToken = randomHex(32);
    const expiresAt = now + UPLOAD_INTENT_TTL_MS;
    await ctx.db.insert("hospitalDepartmentUploads", {
      organizationId: org._id,
      dashboardRowId: dashboard._id,
      sessionId: session._id,
      key: "laboratory",
      uploadTokenHash: sha256Hex(uploadToken),
      expiresAt,
      createdAt: now,
    });
    return {
      uploadUrl,
      uploadToken,
      expiresAt,
      allowedTypes: [...ALLOWED_REPORT_TYPES],
      maxBytes: MAX_REPORT_FILE_BYTES,
    };
  },
});

export const uploadLabReport = mutation({
  args: {
    token: v.string(),
    donorId: v.string(),
    testName: v.string(),
    reportDate: v.string(),
    summary: v.string(),
    resultStatus: v.optional(v.string()),
    uploadToken: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    fileName: v.optional(v.string()),
    contentType: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { session, dashboard, org } = await requireDepartment(
      ctx,
      args.token,
      "laboratory",
    );
    const donorId = requireText(args.donorId, "Member ID", 3, 40).toUpperCase();
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    // Laboratory reports can be saved for any Member ID, not only blood donors.
    const account = donor ? null : await resolveAccountByIdentifier(ctx, donorId);
    if (!donor && !account) throw new Error("No Member has that Member ID.");
    const ownerUserId = donor ? donor.userId : account!.userId;
    const memberProfile = donor
      ? null
      : await ctx.db
          .query("memberProfiles")
          .withIndex("by_user", (q) => q.eq("userId", ownerUserId))
          .unique();
    const memberUser = donor ? null : await ctx.db.get(ownerUserId);
    const patientName = donor ? donor.fullName : (memberProfile?.fullName ?? memberUser?.name ?? "Member");
    const testName = requireText(args.testName, "Test name", 2, 120);
    if (!validYmd(args.reportDate)) {
      throw new Error("Pick a valid report date (YYYY-MM-DD).");
    }
    const today = istNowParts(Date.now()).date;
    if (args.reportDate > today) {
      throw new Error("Report date cannot be in the future.");
    }
    const summary = requireText(args.summary, "Report summary", 2, 2000);
    const resultStatus = args.resultStatus?.trim().slice(0, 40) || undefined;
    const now = Date.now();

    let storedContentType: string | undefined;
    if (args.storageId) {
      const uploadToken = (args.uploadToken ?? "").trim();
      if (uploadToken.length < 16) {
        throw new Error("The uploaded file was not authorised for this laboratory session.");
      }
      const intent = await ctx.db
        .query("hospitalDepartmentUploads")
        .withIndex("by_token_hash", (q) =>
          q.eq("uploadTokenHash", sha256Hex(uploadToken)),
        )
        .first();
      if (
        !intent ||
        intent.key !== "laboratory" ||
        intent.organizationId !== org._id ||
        intent.dashboardRowId !== dashboard._id ||
        intent.sessionId !== session._id ||
        intent.usedAt !== undefined ||
        intent.expiresAt <= now
      ) {
        throw new Error("The uploaded file was not authorised for this laboratory session.");
      }

      // A storage file already attached to any report or claimed by another
      // upload intent cannot be attached again or borrowed across hospitals.
      const attached = await ctx.db
        .query("hospitalLabReports")
        .withIndex("by_storage_id", (q) => q.eq("storageId", args.storageId!))
        .first();
      const claimed = await ctx.db
        .query("hospitalDepartmentUploads")
        .withIndex("by_storage_id", (q) => q.eq("storageId", args.storageId!))
        .first();
      if (attached || (claimed && claimed._id !== intent._id)) {
        throw new Error("That uploaded file is already used or does not belong to this laboratory.");
      }

      const blob = await ctx.storage.get(args.storageId);
      if (!blob) {
        await ctx.db.patch(intent._id, { usedAt: now });
        return { ok: false as const, error: "The uploaded report file could not be found." };
      }

      // Rejected files are deleted and the ticket is consumed. The mutation
      // returns instead of throwing so this cleanup commit is not rolled back.
      const rejectUpload = async (message: string) => {
        try {
          await ctx.storage.delete(args.storageId!);
        } catch {
          // Already gone; nothing else to clean.
        }
        await ctx.db.patch(intent._id, { usedAt: now });
        return { ok: false as const, error: message };
      };

      if (blob.size <= 0 || blob.size > MAX_REPORT_FILE_BYTES) {
        return await rejectUpload("Report files must be under 5 MB.");
      }
      const declared = (blob.type || args.contentType || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (!(ALLOWED_REPORT_TYPES as readonly string[]).includes(declared)) {
        return await rejectUpload("Upload a PDF, JPEG or PNG report file.");
      }
      const detected = await detectReportFileType(blob);
      if (!detected || detected !== declared) {
        return await rejectUpload(
          "The file content does not match its declared PDF, JPEG or PNG type.",
        );
      }
      storedContentType = detected;
      await ctx.db.patch(intent._id, { usedAt: now, storageId: args.storageId });
    }

    const reportId = await ctx.db.insert("hospitalLabReports", {
      organizationId: org._id,
      donorId,
      donorProfileId: donor?._id,
      donorUserId: ownerUserId,
      patientName,
      testName,
      reportDate: args.reportDate,
      summary,
      resultStatus,
      fileName: args.fileName?.trim().slice(0, 160) || undefined,
      contentType: storedContentType,
      storageId: args.storageId,
      uploadedByLabel: dashboard.name,
      createdAt: now,
    });
    if (ownerUserId) {
      await notifyUser(ctx, ownerUserId, {
        title: "Lab report ready",
        body: "Your laboratory report is ready. Open LifeLink to view your report securely.",
        kind: "system",
        category: "lab",
        link: "/reports",
        pushTitle: "Lab report ready",
        pushBody:
          "Your laboratory report is ready. Open LifeLink to view your report securely.",
      });
    }
    await auditDepartmentAction(ctx, {
      organizationId: org._id,
      action: "hospital_lab.report_uploaded",
      entityType: "hospitalLabReports",
      entityId: donorId,
      detail: `Laboratory report ${testName} saved for donor ${donorId} on ${args.reportDate}.`,
      dashboardId: dashboard.dashboardId,
      sessionId: String(session._id),
    });
    return { ok: true as const, reportId };
  },
});

export const labReports = query({
  args: { token: v.string(), donorId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { dashboard, org } = await requireDepartment(ctx, args.token, "laboratory");
    const donorFilter = (args.donorId ?? "").trim().toUpperCase();
    const rows = donorFilter
      ? await ctx.db
          .query("hospitalLabReports")
          .withIndex("by_org_donor", (q) =>
            q.eq("organizationId", org._id).eq("donorId", donorFilter),
          )
          .collect()
      : await ctx.db
          .query("hospitalLabReports")
          .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
          .collect();
    const sorted = rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
    const reports = [];
    for (const row of sorted) {
      reports.push({
        _id: row._id,
        donorId: row.donorId,
        patientName: row.patientName,
        testName: row.testName,
        reportDate: row.reportDate,
        summary: row.summary,
        resultStatus: row.resultStatus ?? null,
        fileName: row.fileName ?? null,
        fileUrl: row.storageId ? await ctx.storage.getUrl(row.storageId) : null,
        uploadedByLabel: row.uploadedByLabel,
        createdAt: row.createdAt,
      });
    }
    return {
      department: dashboard.name,
      hospitalName: org.name,
      donorFilter: donorFilter || null,
      reports,
    };
  },
});

/**
 * Doctor view of laboratory reports. The doctor must type the member ID; only
 * reports of the doctor's active hospital for that donor are returned.
 */
export const labReportsForDoctor = query({
  args: { donorId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["doctor"]);
    const profiles = (
      await ctx.db
        .query("doctorProfiles")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    ).filter((row) => staffRoleOf(row) === "doctor");
    const active = profiles.find((row) => row.active) ?? profiles[0];
    if (!active) throw new Error("No hospital has added you as a doctor yet.");
    const donorId = args.donorId.trim().toUpperCase();
    if (donorId.length < 3) {
      return { donorId, found: false, hospitalName: active.hospitalName, donor: null, reports: [] };
    }
    // Only a same-hospital laboratory report grants access to donor details.
    // The organisation filter is part of the index query, so another
    // hospital's report can never unlock donor information here.
    const rows = await ctx.db
      .query("hospitalLabReports")
      .withIndex("by_org_donor", (q) =>
        q.eq("organizationId", active.hospitalOrgId).eq("donorId", donorId),
      )
      .collect();
    if (rows.length === 0) {
      return { donorId, found: false, hospitalName: active.hospitalName, donor: null, reports: [] };
    }
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    const account = donor ? null : await resolveAccountByIdentifier(ctx, donorId);
    if (!donor && !account) {
      return { donorId, found: false, hospitalName: active.hospitalName, donor: null, reports: [] };
    }
    const ownerUserId = donor ? donor.userId : account!.userId;
    const memberProfile = donor
      ? null
      : await ctx.db
          .query("memberProfiles")
          .withIndex("by_user", (q) => q.eq("userId", ownerUserId))
          .unique();
    const memberUser = donor ? null : await ctx.db.get(ownerUserId);
    const reports = [];
    for (const row of rows.sort((a, b) => b.createdAt - a.createdAt)) {
      reports.push({
        _id: row._id,
        testName: row.testName,
        reportDate: row.reportDate,
        summary: row.summary,
        resultStatus: row.resultStatus ?? null,
        fileName: row.fileName ?? null,
        fileUrl: row.storageId ? await ctx.storage.getUrl(row.storageId) : null,
        uploadedByLabel: row.uploadedByLabel,
        createdAt: row.createdAt,
      });
    }
    return {
      donorId,
      found: true,
      hospitalName: active.hospitalName,
      donor: {
        donorId: donor?.donorId ?? donorId,
        fullName: donor?.fullName ?? memberProfile?.fullName ?? memberUser?.name ?? "Member",
        bloodGroup: donor?.bloodGroup ?? null,
        gender: donor?.gender ?? null,
        dateOfBirth: donor?.dateOfBirth ?? memberProfile?.dateOfBirth ?? null,
      },
      reports,
    };
  },
});

/* ------------------------------------------------------------------ *
 * Pharmacy dashboard
 * ------------------------------------------------------------------ */

export const pharmacyLookup = query({
  args: { token: v.string(), donorId: v.string() },
  handler: async (ctx, args) => {
    const { dashboard, org } = await requireDepartment(ctx, args.token, "pharmacy");
    const donorId = args.donorId.trim().toUpperCase();
    if (donorId.length < 3) {
      return {
        department: dashboard.name,
        hospitalName: org.name,
        donorId,
        receipts: [],
        dispenses: [],
      };
    }
    const allReceipts = await ctx.db
      .query("medicineReceipts")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .collect();
    const receipts = allReceipts
      .filter((row) => row.hospitalOrgId === org._id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        _id: row._id,
        doctorId: row.doctorId ?? null,
        doctorName: row.doctorName,
        createdAt: row.createdAt,
        items: row.items,
      }));
    const dispenses = (
      await ctx.db
        .query("pharmacyDispenses")
        .withIndex("by_org_donor", (q) =>
          q.eq("organizationId", org._id).eq("donorId", donorId),
        )
        .collect()
    )
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        _id: row._id,
        receiptId: row.receiptId ?? null,
        items: row.items,
        totalUnits: row.totalUnits,
        createdAt: row.createdAt,
      }));
    return {
      department: dashboard.name,
      hospitalName: org.name,
      donorId,
      receipts,
      dispenses,
    };
  },
});

function normalizeMedicineName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export const recordPharmacySale = mutation({
  args: {
    token: v.string(),
    donorId: v.string(),
    receiptId: v.id("medicineReceipts"),
    items: v.array(
      v.object({
        name: v.string(),
        quantity: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const { session, dashboard, org } = await requireDepartment(
      ctx,
      args.token,
      "pharmacy",
    );
    const donorId = requireText(args.donorId, "Member ID", 3, 40).toUpperCase();
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    if (!donor) throw new Error("No donor has that LifeLink ID.");

    const receipt = await ctx.db.get(args.receiptId);
    if (
      !receipt ||
      receipt.hospitalOrgId !== org._id ||
      receipt.donorId !== donorId
    ) {
      throw new Error("That prescription is not for this hospital and donor.");
    }

    // Idempotency: one dispense row per hospital prescription. Repeat calls
    // return the existing sale instead of adding units again.
    const existing = await ctx.db
      .query("pharmacyDispenses")
      .withIndex("by_org_receipt", (q) =>
        q.eq("organizationId", org._id).eq("receiptId", receipt._id),
      )
      .first();
    if (existing) {
      return {
        dispenseId: existing._id,
        totalUnits: existing.totalUnits,
        alreadyRecorded: true,
      };
    }

    if (args.items.length < 1 || args.items.length > 30) {
      throw new Error("Add between 1 and 30 medicine lines.");
    }
    const prescribedByKey = new Map<string, (typeof receipt.items)[number]>();
    for (const prescribed of receipt.items) {
      prescribedByKey.set(normalizeMedicineName(prescribed.name), prescribed);
    }
    const seen = new Set<string>();
    const items = args.items.map((item) => {
      const name = requireText(item.name, "Medicine name", 2, 80);
      const key = normalizeMedicineName(name);
      const prescribed = prescribedByKey.get(key);
      if (!prescribed) {
        throw new Error(`Medicine "${name}" is not on this prescription.`);
      }
      if (seen.has(key)) {
        throw new Error(`Medicine "${name}" is listed more than once.`);
      }
      seen.add(key);
      if (
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 10_000
      ) {
        throw new Error("Quantity must be a whole number between 1 and 10000.");
      }
      const prescribedDigits = String(prescribed.quantity ?? "").match(/\d+/);
      const maxQuantity = prescribedDigits ? Number(prescribedDigits[0]) : null;
      if (
        maxQuantity !== null &&
        Number.isFinite(maxQuantity) &&
        maxQuantity > 0 &&
        item.quantity > maxQuantity
      ) {
        throw new Error(
          `Quantity for ${prescribed.name} cannot be more than ${maxQuantity} (prescribed amount).`,
        );
      }
      return { name: prescribed.name, quantity: item.quantity };
    });
    const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
    const now = Date.now();
    const dispenseId = await ctx.db.insert("pharmacyDispenses", {
      organizationId: org._id,
      donorId,
      receiptId: receipt._id,
      items,
      totalUnits,
      dispensedByLabel: dashboard.name,
      createdAt: now,
    });
    await auditDepartmentAction(ctx, {
      organizationId: org._id,
      action: "hospital_pharmacy.sale_recorded",
      entityType: "pharmacyDispenses",
      entityId: donorId,
      detail: `Pharmacy recorded ${totalUnits} medicine unit(s) sold for donor ${donorId} on prescription ${receipt._id}.`,
      dashboardId: dashboard.dashboardId,
      sessionId: String(session._id),
    });
    return { dispenseId, totalUnits, alreadyRecorded: false };
  },
});

async function pharmacySalesFor(ctx: Ctx, organizationId: Id<"organizations">) {
  const rows = await ctx.db
    .query("pharmacyDispenses")
    .withIndex("by_organization", (q) => q.eq("organizationId", organizationId))
    .collect();
  const parts = istNowParts(Date.now());
  const dates = rows.map((row) => istDate(row.createdAt));
  const period = periodCounts(dates, parts.date, parts.month, parts.year);
  const unitsIn = (predicate: (date: string) => boolean) =>
    rows
      .filter((row) => predicate(istDate(row.createdAt)))
      .reduce((sum, row) => sum + row.totalUnits, 0);
  return {
    records: period,
    units: {
      day: unitsIn((date) => date === parts.date),
      month: unitsIn((date) => date.startsWith(parts.month)),
      year: unitsIn((date) => date.startsWith(parts.year)),
      overall: rows.reduce((sum, row) => sum + row.totalUnits, 0),
    },
  };
}

export const pharmacySales = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const { dashboard, org } = await requireDepartment(ctx, args.token, "pharmacy");
    const sales = await pharmacySalesFor(ctx, org._id);
    return {
      department: dashboard.name,
      hospitalName: org.name,
      today: istNowParts(Date.now()).date,
      ...sales,
    };
  },
});

/* ------------------------------------------------------------------ *
 * Reception dashboard
 * ------------------------------------------------------------------ */

export const receptionBoard = query({
  args: { token: v.string(), date: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { dashboard, org } = await requireDepartment(ctx, args.token, "reception");
    const parts = istNowParts(Date.now());
    const date = args.date && validYmd(args.date) ? args.date : parts.date;

    const appointments = (
      await ctx.db
        .query("doctorAppointments")
        .withIndex("by_org_date", (q) =>
          q.eq("organizationId", org._id).eq("date", date),
        )
        .collect()
    )
      .filter((row) => row.status === "booked")
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((row) => ({
        _id: row._id,
        doctorId: row.doctorId,
        doctorName: row.doctorName,
        date: row.date,
        time: row.time,
        patientName: row.patientName,
        donorId: row.donorId ?? null,
        phone: row.phone ?? null,
        reason: row.reason ?? null,
        status: row.status,
      }));

    const admitted = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_org_status", (q) =>
        q.eq("organizationId", org._id).eq("status", "admitted"),
      )
      .collect();

    // Bed totals come from configured custom bed types when present,
    // otherwise from legacy org.beds. Occupancy is derived from real admitted
    // patients; manually stored org.bedsOccupied is never trusted.
    type BedCategory = {
      key: string;
      label: string;
      total: number;
      occupied: number;
      available: number;
    };
    const normalizeWard = (value: string | undefined) =>
      (value ?? "")
        .toLowerCase()
        .replace(/\b(wards?|units?|rooms?|beds?)\b/g, " ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const categories: BedCategory[] = [];
    const bedTypes = org.bedTypes ?? [];
    if (bedTypes.length > 0) {
      for (const row of bedTypes) {
        const label = row.name.trim();
        if (!label) continue;
        categories.push({
          key: normalizeWard(label) || label.toLowerCase(),
          label,
          total: Math.max(0, Math.round(row.count)),
          occupied: 0,
          available: 0,
        });
      }
    } else {
      const legacyBeds = (org.beds ?? {}) as Record<string, number | undefined>;
      const known = new Set(BED_FIELDS.map((field) => field.key as string));
      for (const field of BED_FIELDS) {
        const count = legacyBeds[field.key];
        if (typeof count === "number") {
          categories.push({
            key: field.key,
            label: field.label,
            total: Math.max(0, Math.round(count)),
            occupied: 0,
            available: 0,
          });
        }
      }
      // Preserve unknown legacy keys instead of silently dropping them.
      for (const [key, count] of Object.entries(legacyBeds)) {
        if (known.has(key) || typeof count !== "number") continue;
        categories.push({
          key,
          label: key,
          total: Math.max(0, Math.round(count)),
          occupied: 0,
          available: 0,
        });
      }
    }

    const unassigned: typeof admitted = [];
    for (const admission of admitted) {
      const ward = normalizeWard(admission.ward);
      const match = ward
        ? categories.find(
            (category) =>
              category.occupied < category.total &&
              (normalizeWard(category.label) === ward || category.key === ward),
          )
        : undefined;
      if (match) match.occupied += 1;
      else unassigned.push(admission);
    }
    // Admissions without a matching ward still occupy a bed somewhere; fill
    // remaining capacity so total, occupied and available stay consistent.
    for (let index = 0; index < unassigned.length; index += 1) {
      const fallback = categories.find(
        (category) => category.occupied < category.total,
      );
      if (!fallback) break;
      fallback.occupied += 1;
    }
    for (const category of categories) {
      category.available = Math.max(0, category.total - category.occupied);
    }
    const totalBeds = categories.reduce((sum, category) => sum + category.total, 0);
    const occupiedBeds = categories.reduce(
      (sum, category) => sum + category.occupied,
      0,
    );
    const availableBeds = Math.max(0, totalBeds - occupiedBeds);

    const staff = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    const staffCounts = {
      total: staff.length,
      doctors: 0,
      nurses: 0,
      wardBoys: 0,
      other: 0,
    };
    for (const row of staff) {
      const role = staffRoleOf(row);
      if (role === "doctor") staffCounts.doctors += 1;
      else if (role === "nurse") staffCounts.nurses += 1;
      else if (role === "ward_boy") staffCounts.wardBoys += 1;
      else staffCounts.other += 1;
    }

    return {
      department: dashboard.name,
      hospitalName: org.name,
      today: parts.date,
      date,
      activeAppointments: appointments,
      beds: {
        total: totalBeds,
        occupied: occupiedBeds,
        available: availableBeds,
        admittedCount: admitted.length,
        categories,
      },
      staff: staffCounts,
    };
  },
});

export const doctorPresence = query({
  args: { token: v.string(), doctorId: v.string(), date: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { org } = await requireDepartment(ctx, args.token, "reception");
    const parts = istNowParts(Date.now());
    const date = args.date && validYmd(args.date) ? args.date : parts.date;
    const doctorId = args.doctorId.trim().toUpperCase();
    if (doctorId.length < 3) {
      return { found: false, doctorId, date, present: false, marked: false, doctor: null };
    }
    const rows = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_doctor_id", (q) => q.eq("doctorId", doctorId))
      .collect();
    const doctor = rows.find(
      (row) => row.hospitalOrgId === org._id && staffRoleOf(row) === "doctor",
    );
    if (!doctor) {
      return { found: false, doctorId, date, present: false, marked: false, doctor: null };
    }
    const attendance = await ctx.db
      .query("staffAttendance")
      .withIndex("by_staff_date", (q) =>
        q.eq("staffProfileId", doctor._id).eq("date", date),
      )
      .first();
    return {
      found: true,
      doctorId: doctor.doctorId,
      date,
      present: attendance?.present ?? false,
      marked: Boolean(attendance),
      doctor: {
        fullName: doctor.fullName,
        specialty: doctor.specialty ?? null,
        department: doctor.department ?? null,
      },
    };
  },
});

/* ------------------------------------------------------------------ *
 * Hospital admin summary from the department dashboards
 * ------------------------------------------------------------------ */

export const adminSummary = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireDepartmentAdminRead(ctx);
    const parts = istNowParts(Date.now());
    const labs = await ctx.db
      .query("hospitalLabReports")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const sales = await pharmacySalesFor(ctx, org._id);
    const dashboards = await ctx.db
      .query("hospitalDepartmentDashboards")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    return {
      today: parts.date,
      labReports: {
        today: labs.filter((row) => istDate(row.createdAt) === parts.date).length,
        overall: labs.length,
        uniqueDonors: new Set(labs.map((row) => row.donorId)).size,
      },
      pharmacySales: sales,
      dashboards: {
        total: dashboards.length,
        configured: dashboards.filter((row) => Boolean(row.passwordHash)).length,
      },
    };
  },
});
