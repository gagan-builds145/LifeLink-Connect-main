import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { isMemberIdShape, isValidMemberId } from "../../lib/memberId";

type Ctx = QueryCtx | MutationCtx;

/** Prefer a current-format ID, then any Linkable shape, from a list of IDs. */
function preferredStoredId(values: Array<string | null | undefined>): string | null {
  const normalized = values
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim().toUpperCase());
  for (const value of normalized) {
    if (isValidMemberId(value)) return value;
  }
  for (const value of normalized) {
    if (isMemberIdShape(value)) return value;
  }
  return null;
}

/**
 * Returns the permanent geographic Member ID for an account, if one exists.
 *
 * Legacy data can contain more than one row for the same account. This lookup
 * never throws on duplicates: it reads all rows, prefers a valid current ID
 * from any identity record, and falls back to the first stored legacy ID.
 */
export async function memberIdForUser(
  ctx: Ctx,
  userId: Id<"users">,
): Promise<string | null> {
  const memberRows = await ctx.db
    .query("memberIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const memberPicked = preferredStoredId(memberRows.map((row) => row.memberId));
  if (memberPicked) return memberPicked;

  const lifeRows = await ctx.db
    .query("lifeLinkIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const lifePicked = preferredStoredId(lifeRows.map((row) => row.lifeLinkId));
  if (lifePicked) return lifePicked;

  const donorRows = await ctx.db
    .query("donorProfiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const donorPicked = preferredStoredId(donorRows.map((row) => row.donorId));
  if (donorPicked) return donorPicked;

  // Preserve the old stored legacy ID for display if no current ID exists.
  const fallback = memberRows[0]?.memberId ?? lifeRows[0]?.lifeLinkId ?? donorRows[0]?.donorId;
  return fallback ? fallback.trim().toUpperCase() : null;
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
