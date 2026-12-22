import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { requireUser, type AppUser } from "./helpers";
import {
  defaultPermissionsForRole,
  isEligiblePayrollOrgType,
  type OrganisationRole,
  type PayrollPermission,
} from "../../lib/payrollFoundation";

export type PayrollCtx = QueryCtx | MutationCtx;
export type MembershipDoc = Doc<"organizationMembers">;
export type PayrollSettingsDoc = Doc<"payrollSettings">;

export type OrgAccessContext = {
  user: AppUser;
  org: Doc<"organizations">;
  membership: MembershipDoc;
  settings: PayrollSettingsDoc | null;
};

/** Looks up a membership for the authenticated user only. */
export async function membershipForUser(
  ctx: PayrollCtx,
  userId: Id<"users">,
  organizationId: Id<"organizations">,
): Promise<MembershipDoc | null> {
  return await ctx.db
    .query("organizationMembers")
    .withIndex("by_org_user", (q) =>
      q.eq("organizationId", organizationId).eq("userId", userId),
    )
    .first();
}

export async function loadPayrollSettings(
  ctx: PayrollCtx,
  organizationId: Id<"organizations">,
): Promise<PayrollSettingsDoc | null> {
  return await ctx.db
    .query("payrollSettings")
    .withIndex("by_organization", (q) => q.eq("organizationId", organizationId))
    .first();
}

export function roleDefaultPermissions(role: OrganisationRole): PayrollPermission[] {
  return defaultPermissionsForRole(role);
}

export function membershipIsActive(
  membership: MembershipDoc | null | undefined,
): membership is MembershipDoc {
  return membership?.status === "active";
}

function assertPayrollEligible(org: Doc<"organizations">) {
  if (org.status !== "verified") {
    throw new Error("This organisation is not verified yet.");
  }
  if (!isEligiblePayrollOrgType(org.type)) {
    throw new Error("This organisation type is not eligible for payroll.");
  }
}

/**
 * Backend-enforced organisation permission guard.
 *
 * The client never supplies a trusted organisation id. When an id is passed,
 * it is only used to find the authenticated user's own membership in that
 * organisation. Active status and the exact permission are checked on every
 * call. Payroll activation is required unless the caller explicitly permits
 * setup actions for an inactive organisation.
 */
export async function requireOrgPermission(
  ctx: PayrollCtx,
  permission: PayrollPermission,
  options: {
    organizationId?: Id<"organizations">;
    allowInactivePayroll?: boolean;
  } = {},
): Promise<OrgAccessContext> {
  const user = await requireUser(ctx);
  let membership: MembershipDoc | null = null;

  if (options.organizationId) {
    membership = await membershipForUser(ctx, user._id, options.organizationId);
    if (!membership || membership.status !== "active") {
      throw new Error("You do not have active access to this organisation.");
    }
  } else {
    const activeMemberships = (
      await ctx.db
        .query("organizationMembers")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    ).filter(
      (row) => row.status === "active" && row.permissions.includes(permission),
    );
    if (activeMemberships.length === 0) {
      throw new Error("You do not have active payroll access to any organisation.");
    }
    if (activeMemberships.length > 1) {
      throw new Error("You belong to multiple organisations. Select an organisation first.");
    }
    membership = activeMemberships[0];
  }

  const org = await ctx.db.get(membership.organizationId);
  if (!org) throw new Error("Organisation not found.");
  assertPayrollEligible(org);

  if (!membership.permissions.includes(permission)) {
    throw new Error(`Missing required payroll permission: ${permission}.`);
  }

  const settings = await loadPayrollSettings(ctx, org._id);
  if (!options.allowInactivePayroll) {
    if (settings?.status === "suspended") {
      throw new Error("Payroll is suspended for this organisation.");
    }
    if (settings?.status !== "active") {
      throw new Error("Payroll is not activated for this organisation.");
    }
  }

  return { user, org, membership, settings };
}

/**
 * Picks the active, effective-dated statutory rule set for a jurisdiction on
 * a given date. Rates live only in stored rule-set documents, never in code.
 */
export async function resolvePayrollRuleSet(
  ctx: PayrollCtx,
  input: { countryCode: string; jurisdiction: string; onDate: string },
): Promise<Doc<"payrollRuleSets"> | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.onDate)) {
    throw new Error("Use an effective date in YYYY-MM-DD format.");
  }
  const rows = await ctx.db
    .query("payrollRuleSets")
    .withIndex("by_jurisdiction_status", (q) =>
      q
        .eq("countryCode", input.countryCode)
        .eq("jurisdiction", input.jurisdiction)
        .eq("status", "active"),
    )
    .collect();
  const matching = rows
    .filter(
      (row) =>
        row.effectiveFrom <= input.onDate &&
        (row.effectiveTo === undefined || input.onDate <= row.effectiveTo),
    )
    .sort((a, b) => {
      if (a.effectiveFrom !== b.effectiveFrom) {
        return b.effectiveFrom.localeCompare(a.effectiveFrom);
      }
      return b.version.localeCompare(a.version);
    });
  return matching[0] ?? null;
}
