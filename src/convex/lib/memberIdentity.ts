import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { isMemberIdShape } from "../../lib/memberId";
import { getDonorProfile } from "./helpers";

type Ctx = QueryCtx | MutationCtx;

/** Returns the permanent geographic Member ID for an account, if one exists. */
export async function memberIdForUser(
  ctx: Ctx,
  userId: Id<"users">,
): Promise<string | null> {
  const row = await ctx.db
    .query("memberIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (row) return row.memberId;
  const life = await ctx.db
    .query("lifeLinkIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (life && isMemberIdShape(life.lifeLinkId)) return life.lifeLinkId.trim().toUpperCase();
  const donor = await getDonorProfile(ctx, userId);
  if (donor && isMemberIdShape(donor.donorId)) return donor.donorId.trim().toUpperCase();
  return null;
}

/** Resolves either a legacy LL-… ID or a geographic Member ID to one account. */
export async function resolveAccountByIdentifier(
  ctx: Ctx,
  value: string,
): Promise<{
  userId: Id<"users">;
  matchedId: string;
  memberId: string | null;
  legacyId: string | null;
} | null> {
  const normalized = value.trim().toUpperCase();
  if (!normalized) return null;

  const member = await ctx.db
    .query("memberIds")
    .withIndex("by_member_id", (q) => q.eq("memberId", normalized))
    .unique();
  if (member) {
    return {
      userId: member.userId,
      matchedId: member.memberId,
      memberId: member.memberId,
      legacyId: member.legacyId ?? null,
    };
  }

  const byLegacy = await ctx.db
    .query("memberIds")
    .withIndex("by_legacy_id", (q) => q.eq("legacyId", normalized))
    .first();
  if (byLegacy) {
    return {
      userId: byLegacy.userId,
      matchedId: normalized,
      memberId: byLegacy.memberId,
      legacyId: byLegacy.legacyId ?? null,
    };
  }

  const life = await ctx.db
    .query("lifeLinkIds")
    .withIndex("by_life_link_id", (q) => q.eq("lifeLinkId", normalized))
    .unique();
  if (life) {
    return {
      userId: life.userId,
      matchedId: life.lifeLinkId,
      memberId: await memberIdForUser(ctx, life.userId),
      legacyId: isMemberIdShape(life.lifeLinkId) ? null : life.lifeLinkId,
    };
  }

  // New member IDs are also written to donorProfiles.donorId when blood
  // donation is activated, so accept that lookup for older data.
  const donor = await ctx.db
    .query("donorProfiles")
    .withIndex("by_donor_id", (q) => q.eq("donorId", normalized))
    .first();
  if (donor) {
    return {
      userId: donor.userId,
      matchedId: donor.donorId,
      memberId: await memberIdForUser(ctx, donor.userId),
      legacyId: isMemberIdShape(donor.donorId) ? null : donor.donorId,
    };
  }
  return null;
}
