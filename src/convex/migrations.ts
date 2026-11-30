import { v } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import {
  audit,
  requireAdmin,
  requireRole,
  requireUser,
  roleOf,
  rolesOf,
  type AppUser,
} from "./lib/helpers";

/**
 * Blood Bank / Red Cross role split migration.
 *
 * Before this migration a single `red_cross` role covered both a Blood Bank
 * facility and Red Cross network oversight. Identity is resolved from the
 * server-side organization record — never from an account's display name:
 *
 *  1. The linked organization is `blood_bank`  → Blood Bank facility.
 *  2. The linked organization is `red_cross` **and** the account created that
 *     organization itself through the self-service registration (`createdByUserId`
 *     equals the user) → Blood Bank facility, because that registration form is
 *     the Blood Bank sign-up.
 *  3. Any other `red_cross` organization (provisioned by an administrator) stays
 *     Red Cross oversight.
 *
 * Nothing else is touched: LifeLink IDs, auth identities, organization records,
 * requests, audit rows and history are left exactly as they are. Running it
 * twice is a no-op.
 */

const BATCH = 100;

export type BloodBankMigrationSummary = {
  scanned: number;
  migrated: number;
  keptRedCross: number;
  alreadyBloodBank: number;
  done: boolean;
  nextCursor: string | null;
};

async function classify(ctx: MutationCtx | QueryCtx, user: AppUser) {
  if (!user.organizationId) return "keep" as const;
  const org = await ctx.db.get(user.organizationId);
  if (!org) return "keep" as const;
  if (org.status !== "verified") return "keep" as const;
  if (org.type === "blood_bank") return "migrate" as const;
  if (org.type === "red_cross" && org.createdByUserId === user._id) {
    return "migrate" as const;
  }
  return "keep" as const;
}

export const separateBloodBankRoles = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())), batch: v.optional(v.number()) },
  handler: async (ctx, args): Promise<BloodBankMigrationSummary> => {
    const page = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "red_cross"))
      .paginate({ cursor: args.cursor ?? null, numItems: args.batch ?? BATCH });

    let migrated = 0;
    let keptRedCross = 0;
    let alreadyBloodBank = 0;

    for (const user of page.page) {
      if (roleOf(user) !== "red_cross") {
        alreadyBloodBank += 1;
        continue;
      }
      const decision = await classify(ctx, user);
      if (decision === "keep") {
        keptRedCross += 1;
        continue;
      }
      const roles = rolesOf(user).map((r) => (r === "red_cross" ? "blood_bank" : r));
      if (!roles.includes("blood_bank")) roles.push("blood_bank");
      await ctx.db.patch(user._id, { role: "blood_bank", roles });
      await audit(ctx, {
        actor: { ...user, role: "blood_bank" },
        action: "account.role_migrated",
        entityType: "user",
        entityId: user._id,
        detail:
          "Role split: verified Blood Bank facility account moved from the shared `red_cross` role to `blood_bank`. Organization, LifeLink ID and history unchanged.",
        organizationId: user.organizationId,
      });
      migrated += 1;
    }

    return {
      scanned: page.page.length,
      migrated,
      keptRedCross,
      alreadyBloodBank,
      done: page.isDone,
      nextCursor: page.continueCursor ?? null,
    };
  },
});

/** Read-only preview of what the migration would do. */
export const bloodBankRoleMigrationPreview = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "red_cross"))
      .take(args.limit ?? 200);

    const wouldMigrate: Array<{
      userId: string;
      organizationId: string | null;
      organizationType: string | null;
      reason: string;
    }> = [];
    const wouldKeep: Array<{
      userId: string;
      organizationId: string | null;
      organizationType: string | null;
      reason: string;
    }> = [];

    for (const user of rows) {
      const org = user.organizationId ? await ctx.db.get(user.organizationId) : null;
      const decision = await classify(ctx, user);
      const record = {
        userId: user._id as string,
        organizationId: (user.organizationId as string | undefined) ?? null,
        organizationType: org?.type ?? null,
        reason:
          decision === "migrate"
            ? org?.type === "blood_bank"
              ? "verified blood_bank organization"
              : "self-registered verified organization (Blood Bank sign-up)"
            : "no verified blood_bank organization linked",
      };
      (decision === "migrate" ? wouldMigrate : wouldKeep).push(record);
    }

    return { scanned: rows.length, wouldMigrate, wouldKeep };
  },
});

/** Admin entry point so the migration can be run from the console too. */
export const runBloodBankRoleMigration = mutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const page = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "red_cross"))
      .paginate({ cursor: args.cursor ?? null, numItems: BATCH });

    let migrated = 0;
    for (const user of page.page) {
      const decision = await classify(ctx, user);
      if (decision !== "migrate") continue;
      const roles = rolesOf(user).map((r) => (r === "red_cross" ? "blood_bank" : r));
      if (!roles.includes("blood_bank")) roles.push("blood_bank");
      await ctx.db.patch(user._id, { role: "blood_bank", roles });
      migrated += 1;
    }
    return {
      scanned: page.page.length,
      migrated,
      done: page.isDone,
      nextCursor: page.continueCursor ?? null,
    };
  },
});

/* ------------------------------------------------------------------ *
 * Legacy Requestor retirement
 * ------------------------------------------------------------------ */

/**
 * Every remaining Requestor reference, for audit purposes. Requestor is a
 * deprecated identity: registration, permissions and dashboard entry are gone.
 * Historical rows keep their attribution.
 */
export const legacyRequestorReport = internalQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "requestor"))
      .take(500);
    const profiles = await ctx.db.query("requestorProfiles").take(500);
    const invitedUsers = await ctx.db
      .query("users")
      .filter((q) => q.neq(q.field("roles"), undefined))
      .take(500);
    const withRequestorGrant = invitedUsers.filter((u) =>
      (u.roles ?? []).includes("requestor"),
    );

    return {
      usersWithLegacyRole: users.map((u) => ({
        userId: u._id as string,
        createdAt: u.createdAt ?? null,
        hasOrganization: Boolean(u.organizationId),
      })),
      profiles: profiles.length,
      accountsGrantingRequestor: withRequestorGrant.map((u) => u._id as string),
      requestorCanCreateRequests: false,
      requestorIsSelectableAtRegistration: false,
    };
  },
});

/**
 * Self-service legacy resolution.
 *
 * A legacy Requestor account resolves to the unified community (donor)
 * workspace. Nothing is deleted and no historical row is rewritten; only the
 * account's active role is clarified so the owner can reach a dashboard. This
 * never grants blood-request creation — only verified Hospitals and Blood Banks
 * can create requests.
 */
export const resolveLegacyRequestorAccount = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const role = roleOf(user);
    if (role !== "requestor") {
      return { resolved: false as const, role };
    }
    const roles = rolesOf(user).map((r) => (r === "requestor" ? "community" : r));
    if (!roles.includes("community")) roles.push("community");
    await ctx.db.patch(user._id, { role: "community", roles });
    await audit(ctx, {
      actor: { ...user, role: "community" },
      action: "account.legacy_role_resolved",
      entityType: "user",
      entityId: user._id,
      detail:
        "Legacy Requestor account moved to the unified community workspace. Historical attribution preserved; no blood-request permission granted.",
    });
    return { resolved: true as const, role: "community" as const };
  },
});

/** Legacy-account resolution status for the signed-in account. */
export const myLegacyStatus = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const role = roleOf(user);
    return {
      role,
      isLegacyRequestor: role === "requestor",
      grantedRoles: rolesOf(user),
      canCreateBloodRequests: role === "hospital" || role === "blood_bank",
    };
  },
});

/** Staff-only: confirm the requesting institution role split is in effect. */
export const roleSplitStatus = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["admin", "red_cross"]);
    const bloodBanks = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "blood_bank"))
      .take(1);
    const legacy = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "red_cross"))
      .take(200);
    let linkedToBloodBankOrg = 0;
    for (const user of legacy) {
      if (!user.organizationId) continue;
      const org = await ctx.db.get(user.organizationId);
      if (org?.type === "blood_bank") linkedToBloodBankOrg += 1;
    }
    return {
      bloodBankRoleInUse: bloodBanks.length > 0,
      redCrossAccounts: legacy.length,
      redCrossAccountsStillOnBloodBankOrg: linkedToBloodBankOrg,
      migrationPending: linkedToBloodBankOrg > 0,
    };
  },
});
