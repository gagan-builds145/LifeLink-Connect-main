import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  orgRoleValidator,
  payrollPermissionValidator,
  payrollRuleSetStatusValidator,
  payrollRuleValidator,
} from "./validators";
import { nextSequentialId, requireUser } from "./lib/helpers";
import { staffRoleOf } from "./lib/staff";
import {
  defaultPermissionsForRole,
  isEligiblePayrollOrgType,
  ORGANISATION_ROLE_LABELS,
  PAYROLL_DEFAULTS,
  validatePayrollPermissionSet,
  type OrganisationRole,
  type PayrollPermission,
} from "../lib/payrollFoundation";
import {
  loadPayrollSettings,
  membershipForUser,
  requireOrgPermission,
  resolvePayrollRuleSet,
  type PayrollCtx,
} from "./lib/orgPermissions";
import { PAYROLL_AUDIT_EVENTS, recordPayrollAudit } from "./lib/payrollAudit";

const INVITATION_TTL_MS = 7 * 24 * 3_600_000;

/* ------------------------------------------------------------------ *\
 * Shared access views
 * ------------------------------------------------------------------ */

type PayrollAccessState = "active" | "not_activated" | "unavailable";

function buildPayrollContext(
  org: Doc<"organizations">,
  membership: Doc<"organizationMembers">,
  settings: Doc<"payrollSettings"> | null,
) {
  let state: PayrollAccessState = "active";
  let reason: string | undefined;
  const eligible =
    org.status === "verified" && isEligiblePayrollOrgType(org.type);
  if (!eligible) {
    state = "unavailable";
    reason =
      org.status !== "verified"
        ? "organisation_not_verified"
        : "organisation_type_not_eligible";
  } else if (settings?.status === "suspended") {
    state = "unavailable";
    reason = "payroll_suspended";
  } else if (settings?.status !== "active") {
    state = "not_activated";
    reason = "payroll_not_activated";
  }

  const context = {
    organizationId: org._id,
    organizationName: org.name,
    organizationCode: org.orgId,
    organizationType: org.type,
    membershipId: membership._id,
    role: membership.role,
    roleLabel: ORGANISATION_ROLE_LABELS[membership.role] ?? membership.role,
    permissions: membership.permissions,
    countryCode:
      settings?.countryCode ?? org.countryCode ?? PAYROLL_DEFAULTS.countryCode,
    jurisdiction:
      settings?.jurisdiction ?? org.jurisdiction ?? PAYROLL_DEFAULTS.jurisdiction,
    currency: settings?.currency ?? PAYROLL_DEFAULTS.currency,
    moneyScale: settings?.moneyScale ?? PAYROLL_DEFAULTS.moneyScale,
  };
  return { state, reason, context };
}

/**
 * Permission-aware payroll context for the signed-in user. When an
 * organisation id is supplied it is only a selector: the query looks up the
 * caller's own membership and never returns another organisation's data.
 */
export const payrollContext = query({
  args: { organizationId: v.optional(v.id("organizations")) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    if (args.organizationId) {
      const membership = await membershipForUser(
        ctx,
        user._id,
        args.organizationId,
      );
      if (
        !membership ||
        membership.status !== "active" ||
        membership.permissions.length === 0
      ) {
        return { state: "denied" as const };
      }
      const org = await ctx.db.get(args.organizationId);
      if (!org) return { state: "denied" as const };
      const settings = await loadPayrollSettings(ctx, org._id);
      const built = buildPayrollContext(org, membership, settings);
      return {
        state: built.state,
        ...(built.reason ? { reason: built.reason } : {}),
        context: built.context,
      };
    }

    const memberships = (
      await ctx.db
        .query("organizationMembers")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    ).filter(
      (membership) =>
        membership.status === "active" && membership.permissions.length > 0,
    );

    const entries = [];
    for (const membership of memberships) {
      const org = await ctx.db.get(membership.organizationId);
      if (!org) continue;
      const settings = await loadPayrollSettings(ctx, org._id);
      entries.push(buildPayrollContext(org, membership, settings));
    }

    if (entries.length === 0) return { state: "denied" as const };
    if (entries.length === 1) {
      const only = entries[0];
      return {
        state: only.state,
        ...(only.reason ? { reason: only.reason } : {}),
        context: only.context,
      };
    }
    return {
      state: "select_organisation" as const,
      organisations: entries.map((entry) => ({
        ...entry.context,
        accessState: entry.state,
        ...(entry.reason ? { reason: entry.reason } : {}),
      })),
    };
  },
});

/** Active memberships for the signed-in account, for shared org context. */
export const myOrganisationMemberships = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = (
      await ctx.db
        .query("organizationMembers")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    ).filter((row) => row.status === "active");
    const result = [];
    for (const membership of rows) {
      const org = await ctx.db.get(membership.organizationId);
      if (!org) continue;
      const settings = await loadPayrollSettings(ctx, org._id);
      result.push({
        membershipId: membership._id,
        organizationId: org._id,
        organizationName: org.name,
        organizationCode: org.orgId,
        organizationType: org.type,
        organizationStatus: org.status,
        role: membership.role,
        permissions: membership.permissions,
        staffProfileId: membership.staffProfileId ?? null,
        payrollStatus: settings?.status ?? ("not_activated" as const),
        countryCode:
          settings?.countryCode ??
          org.countryCode ??
          PAYROLL_DEFAULTS.countryCode,
        jurisdiction:
          settings?.jurisdiction ??
          org.jurisdiction ??
          PAYROLL_DEFAULTS.jurisdiction,
        currency: settings?.currency ?? PAYROLL_DEFAULTS.currency,
      });
    }
    return result;
  },
});

/* ------------------------------------------------------------------ *\
 * Membership management
 * ------------------------------------------------------------------ */

function resolveRolePermissions(
  role: OrganisationRole,
  requested: PayrollPermission[] | undefined,
): PayrollPermission[] {
  let permissions: PayrollPermission[];
  if (requested !== undefined) {
    const validated = validatePayrollPermissionSet(requested);
    if (!validated.ok) throw new Error(validated.error);
    permissions = validated.permissions;
  } else {
    permissions = defaultPermissionsForRole(role);
  }
  if (role === "employee" && permissions.length > 0) {
    throw new Error(
      "Employee memberships cannot hold payroll permissions. Assign a payroll role to grant access.",
    );
  }
  if (
    role === "organisation_owner" &&
    !permissions.includes("payroll.settings.manage")
  ) {
    throw new Error(
      "The organisation owner role must include payroll.settings.manage.",
    );
  }
  return permissions;
}

function assertPermissionGrantCeiling(
  actor: Doc<"organizationMembers">,
  permissions: readonly string[],
) {
  if (actor.role === "organisation_owner") return;
  for (const permission of permissions) {
    if (permission === "payroll.settings.manage") {
      throw new Error(
        "Only an organisation owner can grant payroll.settings.manage.",
      );
    }
    if (!(actor.permissions as string[]).includes(permission)) {
      throw new Error(`Missing required payroll permission: ${permission}.`);
    }
  }
}

async function hasAnotherActiveOwner(
  ctx: PayrollCtx,
  organizationId: Id<"organizations">,
  excludeMembershipId: Id<"organizationMembers">,
) {
  const active = await ctx.db
    .query("organizationMembers")
    .withIndex("by_org_status", (q) =>
      q.eq("organizationId", organizationId).eq("status", "active"),
    )
    .collect();
  return active.some(
    (row) =>
      row._id !== excludeMembershipId &&
      row.role === "organisation_owner" &&
      row.permissions.includes("payroll.settings.manage"),
  );
}

export const inviteMember = mutation({
  args: {
    organizationId: v.id("organizations"),
    userId: v.optional(v.id("users")),
    email: v.optional(v.string()),
    role: orgRoleValidator,
    permissions: v.optional(v.array(payrollPermissionValidator)),
    staffProfileId: v.optional(v.id("doctorProfiles")),
  },
  handler: async (ctx, args) => {
    const actorCtx = await requireOrgPermission(
      ctx,
      "payroll.settings.manage",
      { organizationId: args.organizationId, allowInactivePayroll: true },
    );
    const actor = actorCtx.user;
    const org = actorCtx.org;

    let targetUser: Doc<"users"> | null = null;
    if (args.userId) {
      targetUser = await ctx.db.get(args.userId);
    } else {
      const email = args.email?.trim();
      if (!email) throw new Error("Enter the member's email address.");
      targetUser =
        (await ctx.db
          .query("users")
          .withIndex("email", (q) => q.eq("email", email.toLowerCase()))
          .first()) ??
        (await ctx.db
          .query("users")
          .withIndex("email", (q) => q.eq("email", email))
          .first());
    }
    if (!targetUser) {
      throw new Error("No LifeLink account uses that email. Ask them to sign up first.");
    }
    if (targetUser.suspended) {
      throw new Error("That account is suspended and cannot be invited.");
    }
    if (targetUser._id === actor._id) {
      throw new Error("You cannot create or change your own membership.");
    }
    if (targetUser.role === "admin" || targetUser.roles?.includes("admin")) {
      throw new Error(
        "Platform administrator accounts cannot hold organisation payroll memberships.",
      );
    }
    if (
      args.role === "organisation_owner" &&
      actorCtx.membership.role !== "organisation_owner"
    ) {
      throw new Error("Only an organisation owner can assign the organisation owner role.");
    }

    const permissions = resolveRolePermissions(args.role, args.permissions);
    assertPermissionGrantCeiling(actorCtx.membership, permissions);

    if (args.staffProfileId) {
      const staff = await ctx.db.get(args.staffProfileId);
      if (
        !staff ||
        staff.hospitalOrgId !== org._id ||
        staff.userId !== targetUser._id
      ) {
        throw new Error(
          "The staff profile must belong to this organisation and the invited member.",
        );
      }
    }

    const existing = await membershipForUser(ctx, targetUser._id, org._id);
    const now = Date.now();
    if (existing) {
      if (existing.status === "active" || existing.status === "suspended") {
        throw new Error(
          "This account already has a membership in this organisation. Update the existing membership instead.",
        );
      }
      if (
        existing.status === "invited" &&
        (!existing.expiresAt || existing.expiresAt > now)
      ) {
        throw new Error(
          "This account already has a pending invitation in this organisation.",
        );
      }
      await ctx.db.patch(existing._id, {
        status: "invited",
        role: args.role,
        permissions,
        invitedByUserId: actor._id,
        invitedAt: now,
        expiresAt: now + INVITATION_TTL_MS,
        activatedAt: undefined,
        suspendedAt: undefined,
        revokedAt: undefined,
        ...(args.staffProfileId ? { staffProfileId: args.staffProfileId } : {}),
        updatedAt: now,
      });
      await recordPayrollAudit(ctx, {
        organizationId: org._id,
        actorUserId: actor._id,
        eventType: PAYROLL_AUDIT_EVENTS.membershipInvited,
        targetType: "organizationMember",
        targetId: String(existing._id),
        changes: [
          { field: "role", after: args.role },
          { field: "status", after: "invited" },
          { field: "permissions", after: permissions.join(", ") || "(none)" },
        ],
        detail: "Replaced an expired or revoked invitation.",
      });
      return { membershipId: existing._id, status: "invited" as const };
    }


    const membershipId = await ctx.db.insert("organizationMembers", {
      organizationId: org._id,
      userId: targetUser._id,
      ...(args.staffProfileId ? { staffProfileId: args.staffProfileId } : {}),
      status: "invited",
      role: args.role,
      permissions,
      invitedByUserId: actor._id,
      invitedAt: now,
      expiresAt: now + INVITATION_TTL_MS,
      createdAt: now,
      updatedAt: now,
    });

    await recordPayrollAudit(ctx, {
      organizationId: org._id,
      actorUserId: actor._id,
      eventType: PAYROLL_AUDIT_EVENTS.membershipCreated,
      targetType: "organizationMember",
      targetId: String(membershipId),
      changes: [
        { field: "role", after: args.role },
        { field: "status", after: "invited" },
      ],
      detail: "Membership record created in invited state.",
    });
    await recordPayrollAudit(ctx, {
      organizationId: org._id,
      actorUserId: actor._id,
      eventType: PAYROLL_AUDIT_EVENTS.membershipInvited,
      targetType: "organizationMember",
      targetId: String(membershipId),
      changes: [
        { field: "permissions", after: permissions.join(", ") || "(none)" },
      ],
      detail: `Invited member with role ${ORGANISATION_ROLE_LABELS[args.role]}.`,
    });

    return { membershipId, status: "invited" as const };
  },
});

export const acceptInvitation = mutation({
  args: { membershipId: v.id("organizationMembers") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const membership = await ctx.db.get(args.membershipId);
    if (!membership || membership.userId !== user._id) {
      throw new Error("Invitation not found.");
    }
    if (membership.status !== "invited") {
      throw new Error("This invitation is no longer pending.");
    }
    const now = Date.now();
    if (membership.expiresAt && membership.expiresAt < now) {
      throw new Error("This invitation has expired.");
    }
    const org = await ctx.db.get(membership.organizationId);
    if (!org || org.status !== "verified") {
      throw new Error("This organisation is not verified yet.");
    }
    if (membership.invitedByUserId) {
      const inviterMembership = await membershipForUser(
        ctx,
        membership.invitedByUserId,
        org._id,
      );
      if (
        !inviterMembership ||
        inviterMembership.status !== "active" ||
        !(inviterMembership.permissions as string[]).includes(
          "payroll.settings.manage",
        )
      ) {
        throw new Error(
          "The inviter no longer has authority to grant this invitation.",
        );
      }
    }
    const now2 = now;
    await ctx.db.patch(membership._id, {
      status: "active",
      activatedAt: now,
      updatedAt: now,
    });
    await recordPayrollAudit(ctx, {
      organizationId: org._id,
      actorUserId: user._id,
      eventType: PAYROLL_AUDIT_EVENTS.membershipActivated,
      targetType: "organizationMember",
      targetId: String(membership._id),
      changes: [{ field: "status", before: "invited", after: "active" }],
      detail: "Member accepted the invitation.",
    });
    return { ok: true, membershipId: membership._id };
  },
});

export const updateMembership = mutation({
  args: {
    membershipId: v.id("organizationMembers"),
    role: v.optional(orgRoleValidator),
    permissions: v.optional(v.array(payrollPermissionValidator)),
  },
  handler: async (ctx, args) => {
    const target = await ctx.db.get(args.membershipId);
    if (!target) throw new Error("Membership not found.");
    const actorCtx = await requireOrgPermission(
      ctx,
      "payroll.settings.manage",
      { organizationId: target.organizationId, allowInactivePayroll: true },
    );
    const actor = actorCtx.user;
    if (target.userId === actor._id) {
      throw new Error("You cannot change your own role or permissions.");
    }
    if (
      target.role === "organisation_owner" &&
      actorCtx.membership.role !== "organisation_owner"
    ) {
      throw new Error("Only an organisation owner can change an owner membership.");
    }
    if (target.status === "revoked") {
      throw new Error("A revoked membership cannot be changed. Reactivate it first.");
    }

    const nextRole = args.role ?? target.role;
    if (
      nextRole === "organisation_owner" &&
      actorCtx.membership.role !== "organisation_owner"
    ) {
      throw new Error("Only an organisation owner can assign the organisation owner role.");
    }
    const permissionsChanged = args.permissions !== undefined;
    const roleChanged = nextRole !== target.role;
    const nextPermissions = permissionsChanged
      ? resolveRolePermissions(nextRole, args.permissions)
      : roleChanged
        ? resolveRolePermissions(nextRole, undefined)
        : resolveRolePermissions(nextRole, target.permissions);
    assertPermissionGrantCeiling(actorCtx.membership, nextPermissions);

    if (
      target.status === "active" &&
      target.role === "organisation_owner" &&
      nextRole !== "organisation_owner" &&
      !(await hasAnotherActiveOwner(ctx, target.organizationId, target._id))
    ) {
      throw new Error("At least one active organisation owner must remain.");
    }

    const now = Date.now();
    const beforePermissions = target.permissions.join(", ") || "(none)";
    const afterPermissions = nextPermissions.join(", ") || "(none)";
    const didRoleChange = nextRole !== target.role;
    const didPermissionsChange = beforePermissions !== afterPermissions;
    if (!didRoleChange && !didPermissionsChange) {
      return { ok: true, changed: false };
    }

    await ctx.db.patch(target._id, {
      role: nextRole,
      permissions: nextPermissions,
      updatedAt: now,
    });

    if (didRoleChange) {
      await recordPayrollAudit(ctx, {
        organizationId: target.organizationId,
        actorUserId: actor._id,
        eventType: PAYROLL_AUDIT_EVENTS.membershipRoleChanged,
        targetType: "organizationMember",
        targetId: String(target._id),
        changes: [{ field: "role", before: target.role, after: nextRole }],
        detail: "Membership role changed.",
      });
    }
    if (didPermissionsChange) {
      await recordPayrollAudit(ctx, {
        organizationId: target.organizationId,
        actorUserId: actor._id,
        eventType: PAYROLL_AUDIT_EVENTS.membershipPermissionsChanged,
        targetType: "organizationMember",
        targetId: String(target._id),
        changes: [
          {
            field: "permissions",
            before: beforePermissions,
            after: afterPermissions,
          },
        ],
        detail: "Membership permissions changed.",
      });
    }
    return { ok: true, changed: true };
  },
});

async function changeMembershipStatus(
  ctx: MutationCtx,
  actorUserId: Id<"users">,
  membershipId: Id<"organizationMembers">,
  nextStatus: "active" | "suspended" | "revoked",
) {
  const target = await ctx.db.get(membershipId);
  if (!target) throw new Error("Membership not found.");
  const actorCtx = await requireOrgPermission(
    ctx,
    "payroll.settings.manage",
    { organizationId: target.organizationId, allowInactivePayroll: true },
  );
  if (target.userId === actorUserId) {
    throw new Error("You cannot change your own membership status.");
  }
  if (
    target.role === "organisation_owner" &&
    actorCtx.membership.role !== "organisation_owner"
  ) {
    throw new Error("Only an organisation owner can change an owner membership.");
  }
  if (target.status === nextStatus) {
    return { ok: true, changed: false, status: nextStatus };
  }
  if (nextStatus === "active" && target.status === "invited") {
    throw new Error("Invited members must accept their own invitation.");
  }
  if (
    target.status === "active" &&
    nextStatus !== "active" &&
    target.role === "organisation_owner" &&
    !(await hasAnotherActiveOwner(ctx, target.organizationId, target._id))
  ) {
    throw new Error("At least one active organisation owner must remain.");
  }

  const now = Date.now();
  if (nextStatus === "suspended") {
    await ctx.db.patch(target._id, {
      status: "suspended",
      suspendedAt: now,
      updatedAt: now,
    });
  } else if (nextStatus === "revoked") {
    await ctx.db.patch(target._id, {
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
    });
  } else {
    await ctx.db.patch(target._id, {
      status: "active",
      activatedAt: target.activatedAt ?? now,
      suspendedAt: undefined,
      revokedAt: undefined,
      updatedAt: now,
    });
  }

  const eventType =
    nextStatus === "suspended"
      ? PAYROLL_AUDIT_EVENTS.membershipSuspended
      : nextStatus === "revoked"
        ? PAYROLL_AUDIT_EVENTS.membershipRevoked
        : PAYROLL_AUDIT_EVENTS.membershipActivated;
  await recordPayrollAudit(ctx, {
    organizationId: target.organizationId,
    actorUserId,
    eventType,
    targetType: "organizationMember",
    targetId: String(target._id),
    changes: [{ field: "status", before: target.status, after: nextStatus }],
    detail:
      nextStatus === "suspended"
        ? "Membership suspended; payroll access removed immediately."
        : nextStatus === "revoked"
          ? "Membership revoked; payroll access removed immediately."
          : "Membership reactivated.",
  });
  return { ok: true, changed: true, status: nextStatus };
}

export const suspendMember = mutation({
  args: { membershipId: v.id("organizationMembers") },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    return await changeMembershipStatus(ctx, actor._id, args.membershipId, "suspended");
  },
});

export const revokeMember = mutation({
  args: { membershipId: v.id("organizationMembers") },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    return await changeMembershipStatus(ctx, actor._id, args.membershipId, "revoked");
  },
});

export const reactivateMember = mutation({
  args: { membershipId: v.id("organizationMembers") },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    return await changeMembershipStatus(ctx, actor._id, args.membershipId, "active");
  },
});

/* ------------------------------------------------------------------ *\
 * Payroll activation and jurisdiction settings
 * ------------------------------------------------------------------ */

export const activatePayrollOrganisation = mutation({
  args: {
    organizationId: v.id("organizations"),
    countryCode: v.optional(v.string()),
    jurisdiction: v.optional(v.string()),
    currency: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actorCtx = await requireOrgPermission(
      ctx,
      "payroll.settings.manage",
      { organizationId: args.organizationId, allowInactivePayroll: true },
    );
    const org = actorCtx.org;
    const existing = actorCtx.settings;
    if (existing?.status === "suspended") {
      throw new Error("Payroll is suspended for this organisation.");
    }
    if (existing?.status === "active") {
      return {
        ok: true,
        alreadyActive: true,
        status: "active" as const,
        countryCode: existing.countryCode,
        jurisdiction: existing.jurisdiction,
        currency: existing.currency,
        moneyScale: existing.moneyScale,
      };
    }

    const countryCode = (
      args.countryCode ??
      org.countryCode ??
      PAYROLL_DEFAULTS.countryCode
    )
      .trim()
      .toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      throw new Error("Enter a two-letter country code (for example IN).");
    }
    const jurisdiction = (
      args.jurisdiction ??
      org.jurisdiction ??
      countryCode
    )
      .trim()
      .toUpperCase();
    if (!/^[A-Z]{2}(-[A-Z0-9]{1,6})?$/.test(jurisdiction)) {
      throw new Error(
        "Enter a jurisdiction code (for example IN or IN-MH).",
      );
    }
    const currency = (args.currency ?? PAYROLL_DEFAULTS.currency)
      .trim()
      .toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new Error("Enter a three-letter currency code (for example INR).");
    }

    if (existing) {
      const now = Date.now();
      await ctx.db.patch(existing._id, {
        status: "active",
        countryCode,
        jurisdiction,
        currency,
        moneyScale: PAYROLL_DEFAULTS.moneyScale,
        activatedAt: now,
        activatedByUserId: actorCtx.user._id,
        updatedAt: now,
      });
      await recordPayrollAudit(ctx, {
        organizationId: org._id,
        actorUserId: actorCtx.user._id,
        eventType: PAYROLL_AUDIT_EVENTS.payrollOrganisationActivated,
        targetType: "payrollSettings",
        targetId: String(org._id),
        changes: [
          { field: "status", before: existing.status ?? "not_activated", after: "active" },
        ],
        detail: "Organisation payroll activated with jurisdiction settings.",
      });
      return {
        ok: true,
        alreadyActive: false,
        status: "active" as const,
        countryCode,
        jurisdiction,
        currency,
        moneyScale: PAYROLL_DEFAULTS.moneyScale,
      };
    }

    const now = Date.now();
    await ctx.db.insert("payrollSettings", {
      organizationId: org._id,
      status: "active",
      countryCode,
      jurisdiction,
      currency,
      moneyScale: PAYROLL_DEFAULTS.moneyScale,
      activatedAt: now,
      activatedByUserId: actorCtx.user._id,
      updatedAt: now,
    });
    await recordPayrollAudit(ctx, {
      organizationId: org._id,
      actorUserId: actorCtx.user._id,
      eventType: PAYROLL_AUDIT_EVENTS.payrollOrganisationActivated,
      targetType: "payrollSettings",
      targetId: String(org._id),
      changes: [
        { field: "status", before: "not_activated", after: "active" },
        { field: "countryCode", after: countryCode },
        { field: "jurisdiction", after: jurisdiction },
        { field: "currency", after: currency },
      ],
      detail: "Organisation payroll activated with jurisdiction settings.",
    });
    return {
      ok: true,
      alreadyActive: false,
      status: "active" as const,
      countryCode,
      jurisdiction,
      currency,
      moneyScale: PAYROLL_DEFAULTS.moneyScale,
    };
  },
});

/* ------------------------------------------------------------------ *\
 * Versioned statutory rule configuration (no rates hardcoded)
 * ------------------------------------------------------------------ */

function validYmdLocal(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

/** Internal operator mutation for configuring effective-dated rule versions. */
export const upsertPayrollRuleSet = internalMutation({
  args: {
    countryCode: v.string(),
    jurisdiction: v.string(),
    version: v.string(),
    effectiveFrom: v.string(),
    effectiveTo: v.optional(v.string()),
    status: payrollRuleSetStatusValidator,
    currency: v.string(),
    rules: v.array(payrollRuleValidator),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const countryCode = args.countryCode.trim().toUpperCase();
    const jurisdiction = args.jurisdiction.trim().toUpperCase();
    const version = args.version.trim();
    const currency = args.currency.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      throw new Error("Enter a two-letter country code.");
    }
    if (!/^[A-Z]{2}(-[A-Z0-9]{1,6})?$/.test(jurisdiction)) {
      throw new Error("Enter a valid jurisdiction code.");
    }
    if (!version) throw new Error("Enter a rule-set version.");
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new Error("Enter a three-letter currency code.");
    }
    if (!validYmdLocal(args.effectiveFrom)) {
      throw new Error("Effective from must be a valid YYYY-MM-DD date.");
    }
    if (
      args.effectiveTo !== undefined &&
      (!validYmdLocal(args.effectiveTo) ||
        args.effectiveTo < args.effectiveFrom)
    ) {
      throw new Error("Effective to must be a valid date on or after effective from.");
    }
    for (const rule of args.rules) {
      if (!rule.code.trim() || !rule.name.trim() || !rule.basis.trim()) {
        throw new Error("Every rule needs a code, name and basis.");
      }
      if (
        rule.ratePercent !== undefined &&
        (!Number.isFinite(rule.ratePercent) ||
          rule.ratePercent < 0 ||
          rule.ratePercent > 100)
      ) {
        throw new Error("Rule rates must be between 0 and 100.");
      }
      for (const amount of [rule.fixedAmountMinor, rule.ceilingMinor]) {
        if (
          amount !== undefined &&
          (!Number.isInteger(amount) || amount < 0)
        ) {
          throw new Error("Rule money amounts must be non-negative integer minor units.");
        }
      }
    }
    const existing = await ctx.db
      .query("payrollRuleSets")
      .withIndex("by_jurisdiction_effective", (q) =>
        q
          .eq("countryCode", countryCode)
          .eq("jurisdiction", jurisdiction)
          .eq("effectiveFrom", args.effectiveFrom),
      )
      .collect();
    if (existing.some((row) => row.version === version)) {
      throw new Error("That rule-set version already exists for this effective date.");
    }
    const now = Date.now();
    const ruleSetId = await ctx.db.insert("payrollRuleSets", {
      countryCode,
      jurisdiction,
      version,
      effectiveFrom: args.effectiveFrom,
      ...(args.effectiveTo !== undefined
        ? { effectiveTo: args.effectiveTo }
        : {}),
      status: args.status,
      currency,
      rules: args.rules,
      ...(args.notes?.trim() ? { notes: args.notes.trim().slice(0, 600) } : {}),
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("auditLogs", {
      actorRole: "system",
      action: "payroll.rule_set_created",
      entityType: "payrollRuleSets",
      entityId: `${countryCode}-${jurisdiction}-${version}`,
      detail: `Stored statutory rule-set version ${version} for ${countryCode}/${jurisdiction}, effective ${args.effectiveFrom}.`,
      createdAt: now,
    });
    return { ruleSetId };
  },
});

export const resolvePayrollRuleSetForDate = internalQuery({
  args: {
    countryCode: v.string(),
    jurisdiction: v.string(),
    onDate: v.string(),
  },
  handler: async (ctx, args) => {
    return await resolvePayrollRuleSet(ctx, {
      countryCode: args.countryCode.trim().toUpperCase(),
      jurisdiction: args.jurisdiction.trim().toUpperCase(),
      onDate: args.onDate,
    });
  },
});

/* ------------------------------------------------------------------ *\
 * Safe, idempotent backfills
 * ------------------------------------------------------------------ */

/**
 * Backfill verified hospital owners and existing hospital staff profiles into
 * organisationMembers. Staff get an "employee" membership with no payroll
 * permissions. Payroll is never activated automatically. Re-running is safe.
 */
export const backfillHospitalMemberships = internalMutation({
  args: {},
  handler: async (ctx) => {
    const hospitals = await ctx.db
      .query("organizations")
      .withIndex("by_type", (q) => q.eq("type", "hospital"))
      .collect();
    let organizationsScanned = 0;
    let membershipsCreated = 0;
    let staffLinked = 0;
    let skippedExisting = 0;
    let skippedUnverified = 0;
    let skippedAmbiguous = 0;

    for (const org of hospitals) {
      organizationsScanned += 1;
      if (org.status !== "verified") {
        skippedUnverified += 1;
        continue;
      }

      const ownerCandidates = (
        await ctx.db
          .query("users")
          .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
          .collect()
      ).filter(
        (user) =>
          user.role === "hospital" || user.roles?.includes("hospital") === true,
      );

      for (const owner of ownerCandidates) {
        if (owner.suspended) {
          skippedUnverified += 1;
          continue;
        }
        const existing = await membershipForUser(ctx, owner._id, org._id);
        if (existing) {
          skippedExisting += 1;
          continue;
        }
        const ownerStaffRows = (
          await ctx.db
            .query("doctorProfiles")
            .withIndex("by_user", (q) => q.eq("userId", owner._id))
            .collect()
        ).filter((row) => row.hospitalOrgId === org._id);
        const staffProfileId =
          ownerStaffRows.length === 1 ? ownerStaffRows[0]._id : undefined;
        const now = Date.now();
        const membershipId = await ctx.db.insert("organizationMembers", {
          organizationId: org._id,
          userId: owner._id,
          ...(staffProfileId ? { staffProfileId } : {}),
          status: "active",
          role: "organisation_owner",
          permissions: defaultPermissionsForRole("organisation_owner"),
          activatedAt: now,
          createdAt: now,
          updatedAt: now,
        });
        await recordPayrollAudit(ctx, {
          organizationId: org._id,
          actorLabel: "system.backfill",
          eventType: PAYROLL_AUDIT_EVENTS.membershipCreated,
          targetType: "organizationMember",
          targetId: String(membershipId),
          changes: [
            { field: "role", after: "organisation_owner" },
            { field: "status", after: "active" },
          ],
          detail: "Backfilled verified hospital owner membership.",
        });
        membershipsCreated += 1;
      }

      const staffRows = await ctx.db
        .query("doctorProfiles")
        .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
        .collect();
      const byUser = new Map<string, Doc<"doctorProfiles">[]>();
      for (const row of staffRows) {
        const list = byUser.get(row.userId) ?? [];
        list.push(row);
        byUser.set(row.userId, list);
      }

      for (const rows of byUser.values()) {
        if (rows.length > 1) {
          skippedAmbiguous += 1;
          continue;
        }
        const staff = rows[0];
        const user = await ctx.db.get(staff.userId);
        if (!user || user.suspended) {
          skippedUnverified += 1;
          continue;
        }
        const existing = await membershipForUser(ctx, staff.userId, org._id);
        if (existing) {
          skippedExisting += 1;
          continue;
        }
        const now = Date.now();
        const membershipId = await ctx.db.insert("organizationMembers", {
          organizationId: org._id,
          userId: staff.userId,
          staffProfileId: staff._id,
          status: "active",
          role: "employee",
          permissions: [],
          activatedAt: now,
          createdAt: now,
          updatedAt: now,
        });
        await recordPayrollAudit(ctx, {
          organizationId: org._id,
          actorLabel: "system.backfill",
          eventType: PAYROLL_AUDIT_EVENTS.membershipCreated,
          targetType: "doctorProfile",
          targetId: staff.doctorId,
          changes: [
            { field: "role", after: "employee" },
            { field: "status", after: "active" },
            { field: "permissions", after: "(none)" },
          ],
          detail: `Linked existing staff profile (${staffRoleOf(staff)}) to an organisation membership. No payroll permissions granted.`,
        });
        membershipsCreated += 1;
        staffLinked += 1;
      }
    }

    return {
      organizationsScanned,
      membershipsCreated,
      staffLinked,
      skippedExisting,
      skippedUnverified,
      skippedAmbiguous,
    };
  },
});

function guardianIsApproved(profile: Doc<"guardianProfiles">): boolean {
  return (
    profile.status === "APPROVED" ||
    (profile.status === undefined && profile.documentsStatus === "verified")
  );
}

async function findLegacyEmployerOrganisation(
  ctx: PayrollCtx,
  kind: "pharmacy_profile" | "guardian_profile",
  profileId: string,
) {
  return await ctx.db
    .query("organizations")
    .withIndex("by_legacy_source", (q) =>
      q.eq("legacySourceKind", kind).eq("legacySourceId", profileId),
    )
    .first();
}

/**
 * Preview the safe, explicit migration of legacy pharmacy and guardian
 * profiles into organisations rows. It does not modify any data.
 */
export const previewLegacyEmployerMigration = internalQuery({
  args: {},
  handler: async (ctx) => {
    const pharmacies = await ctx.db.query("pharmacyProfiles").collect();
    const guardians = await ctx.db.query("guardianProfiles").collect();
    let pharmacyLinked = 0;
    for (const profile of pharmacies) {
      if (
        await findLegacyEmployerOrganisation(
          ctx,
          "pharmacy_profile",
          String(profile._id),
        )
      ) {
        pharmacyLinked += 1;
      }
    }
    const eligibleGuardians = guardians.filter(guardianIsApproved);
    let guardianLinked = 0;
    for (const profile of eligibleGuardians) {
      if (
        await findLegacyEmployerOrganisation(
          ctx,
          "guardian_profile",
          String(profile._id),
        )
      ) {
        guardianLinked += 1;
      }
    }
    return {
      pharmacyProfiles: pharmacies.length,
      guardians: guardians.length,
      eligibleGuardians: eligibleGuardians.length,
      pharmacyLinked,
      guardianLinked,
      pharmacyPending: pharmacies.length - pharmacyLinked,
      guardianPending: eligibleGuardians.length - guardianLinked,
    };
  },
});

/**
 * Explicit operator migration. Pharmacy and guardian profile tables stay
 * intact. New organisations rows are linked through legacySourceKind/Id and
 * start as pending (not verified, no payroll activation or active membership).
 */
export const migrateLegacyEmployerOrganisations = internalMutation({
  args: { confirm: v.boolean() },
  handler: async (ctx, args) => {
    if (!args.confirm) {
      throw new Error("Set confirm to true to create linked employer organisations.");
    }
    let pharmacyCreated = 0;
    let pharmacyExisting = 0;
    let guardiansCreated = 0;
    let guardiansExisting = 0;
    let guardiansUnverified = 0;

    const pharmacies = await ctx.db.query("pharmacyProfiles").collect();
    for (const profile of pharmacies) {
      const profileId = String(profile._id);
      const existing = await findLegacyEmployerOrganisation(
        ctx,
        "pharmacy_profile",
        profileId,
      );
      if (existing) {
        pharmacyExisting += 1;
        continue;
      }
      const user = await ctx.db.get(profile.userId);
      const orgId = await nextSequentialId(
        ctx,
        "payroll_employer_pharmacy",
        "PHARM",
        4,
      );
      const now = Date.now();
      const organizationId = await ctx.db.insert("organizations", {
        orgId,
        type: "pharmacy",
        name: profile.name,
        contactPerson: user?.name ?? profile.name,
        phone: profile.phone,
        email: user?.email ?? "",
        address: profile.address,
        city: profile.city,
        status: "pending",
        createdByUserId: profile.userId,
        countryCode: PAYROLL_DEFAULTS.countryCode,
        jurisdiction: PAYROLL_DEFAULTS.jurisdiction,
        legacySourceKind: "pharmacy_profile",
        legacySourceId: profileId,
        createdAt: now,
        updatedAt: now,
      });
      await recordPayrollAudit(ctx, {
        organizationId,
        actorLabel: "system.migration",
        eventType: PAYROLL_AUDIT_EVENTS.payrollMigrationCompleted,
        targetType: "pharmacyProfile",
        targetId: profileId,
        detail:
          "Created pending pharmacy employer organisation from legacy profile. Payroll is not activated.",
      });
      pharmacyCreated += 1;
    }

    const guardians = await ctx.db.query("guardianProfiles").collect();
    for (const profile of guardians) {
      if (!guardianIsApproved(profile)) {
        guardiansUnverified += 1;
        continue;
      }
      const profileId = String(profile._id);
      const existing = await findLegacyEmployerOrganisation(
        ctx,
        "guardian_profile",
        profileId,
      );
      if (existing) {
        guardiansExisting += 1;
        continue;
      }
      const user = await ctx.db.get(profile.userId);
      const orgId = await nextSequentialId(
        ctx,
        "payroll_employer_guardian",
        "GUARD",
        4,
      );
      const now = Date.now();
      const organizationId = await ctx.db.insert("organizations", {
        orgId,
        type: "ambulance_provider",
        name: profile.companyName,
        contactPerson: profile.contactPerson,
        phone: profile.phone,
        email: profile.email ?? user?.email ?? "",
        address: profile.address,
        city: profile.city,
        status: "pending",
        createdByUserId: profile.userId,
        countryCode: PAYROLL_DEFAULTS.countryCode,
        jurisdiction: PAYROLL_DEFAULTS.jurisdiction,
        legacySourceKind: "guardian_profile",
        legacySourceId: profileId,
        createdAt: now,
        updatedAt: now,
      });
      await recordPayrollAudit(ctx, {
        organizationId,
        actorLabel: "system.migration",
        eventType: PAYROLL_AUDIT_EVENTS.payrollMigrationCompleted,
        targetType: "guardianProfile",
        targetId: profileId,
        detail:
          "Created pending ambulance-provider organisation from approved guardian profile. Payroll is not activated.",
      });
      guardiansCreated += 1;
    }

    return {
      pharmacyCreated,
      pharmacyExisting,
      guardiansCreated,
      guardiansExisting,
      guardiansUnverified,
    };
  },
});

/**
 * Internal-only permission probe used by backend tests to verify every
 * permission guard without exposing a test endpoint to the frontend.
 */
export const assertOrgPermission = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    permission: payrollPermissionValidator,
  },
  handler: async (ctx, args) => {
    await requireOrgPermission(ctx, args.permission, {
      organizationId: args.organizationId,
    });
    return { ok: true as const };
  },
});
