import type { MutationCtx, QueryCtx } from "../_generated/server";
import { requireOrganization, requireRole } from "./helpers";

type Ctx = QueryCtx | MutationCtx;

/**
 * Every hospital admin action needs the hospital account AND an unlocked admin
 * session. The session is created only after the admin password and an email
 * code are both correct.
 */
export async function requireHospitalAdmin(ctx: Ctx) {
  const user = await requireRole(ctx, ["hospital"]);
  const org = await requireOrganization(ctx, user, ["hospital"]);
  const session = await ctx.db
    .query("hospitalAdminSessions")
    .withIndex("by_org_user", (q) =>
      q.eq("organizationId", org._id).eq("userId", user._id),
    )
    .first();
  if (!session || session.expiresAt <= Date.now()) {
    throw new Error("Hospital admin is locked. Enter the admin password and email code.");
  }
  return { user, org };
}

export const IST_OFFSET_MS = 5.5 * 3_600_000;

/** YYYY-MM-DD for a timestamp in Indian Standard Time. */
export function istDate(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function istNowParts(ms: number) {
  const iso = new Date(ms + IST_OFFSET_MS).toISOString();
  return {
    date: iso.slice(0, 10),
    month: iso.slice(0, 7),
    year: iso.slice(0, 4),
    time: iso.slice(11, 16),
  };
}

export function validYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Payroll-aware hospital access guard.
 *
 * An active organisation membership with the required permission is always
 * mandatory. The legacy hospital admin password/OTP session is an additional
 * security gate on top of membership, never a substitute for it.
 */
export async function requireHospitalPayrollAccess(
  ctx: Ctx,
  permission?: string,
  options?: { allowInactivePayroll?: boolean },
) {
  const user = await requireRole(ctx, ["hospital"]);
  const org = await requireOrganization(ctx, user, ["hospital"]);

  // Active membership in the correct organisation is mandatory.
  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_org_user", (q) =>
      q.eq("organizationId", org._id).eq("userId", user._id),
    )
    .first();
  if (
    !membership ||
    membership.status !== "active" ||
    membership.permissions.length === 0
  ) {
    throw new Error("You do not have active payroll access to this organisation.");
  }
  if (permission && !(membership.permissions as string[]).includes(permission)) {
    throw new Error(`Missing required payroll permission: ${permission}.`);
  }

  // Legacy hospital admin session is an additional gate, not a substitute.
  const session = await ctx.db
    .query("hospitalAdminSessions")
    .withIndex("by_org_user", (q) =>
      q.eq("organizationId", org._id).eq("userId", user._id),
    )
    .first();
  const legacyUnlocked = Boolean(session && session.expiresAt > Date.now());
  if (!legacyUnlocked) {
    throw new Error(
      "Hospital admin is locked. Enter the admin password and email code.",
    );
  }

  // Payroll activation check where required.
  if (!options?.allowInactivePayroll) {
    const settings = await ctx.db
      .query("payrollSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    if (settings?.status === "suspended") {
      throw new Error("Payroll is suspended for this organisation.");
    }
    if (settings?.status !== "active") {
      throw new Error("Payroll is not activated for this organisation.");
    }
  }

  return { user, org, membership, legacyUnlocked };
}

export function validHm(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [h, m] = value.split(":").map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function hmToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function daysInclusive(fromDate: string, toDate: string): number {
  const from = new Date(`${fromDate}T00:00:00Z`).getTime();
  const to = new Date(`${toDate}T00:00:00Z`).getTime();
  return Math.round((to - from) / 86_400_000) + 1;
}
