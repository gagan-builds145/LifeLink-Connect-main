import type { Doc } from "../_generated/dataModel";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import { parseMemberId, isValidMemberId } from "../../lib/memberId";
import { findState, validateGeographySelection } from "../../lib/geography";
import { roleOf } from "./helpers";
import { memberIdForUser } from "./memberIdentity";

type Ctx = QueryCtx | MutationCtx;

/** Account types that use the Member dashboard and Member ID. */
export const MEMBER_ACCOUNT_ROLES = ["community", "donor", "requestor", "member"] as const;

export function isMemberAccountRole(role: string | null | undefined): boolean {
  return Boolean(role && (MEMBER_ACCOUNT_ROLES as readonly string[]).includes(role));
}

/**
 * True only for an ID in the current geographic format whose state and district
 * codes exist in the central Indian geography dataset.
 */
export function isValidUpdatedMemberId(value: unknown): value is string {
  if (!isValidMemberId(value)) return false;
  const parsed = parseMemberId(value);
  if (!parsed) return false;
  const state = findState(parsed.stateCode);
  if (!state) return false;
  return state.districts.some((district) => district.code === parsed.districtCode);
}

function normalizedUpdatedId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return isValidUpdatedMemberId(normalized) ? normalized : null;
}

/**
 * The account's Member ID when it already has a valid updated geographic ID.
 *
 * Reads every identity record instead of assuming one row per account. This
 * avoids throwing on duplicate legacy rows and never gates an account that has
 * a valid current ID in memberIds, lifeLinkIds or donorProfiles.
 */
export async function validUpdatedMemberIdForUser(
  ctx: Ctx,
  userId: Doc<"users">["_id"],
): Promise<string | null> {
  const memberRows = await ctx.db
    .query("memberIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of memberRows) {
    const valid = normalizedUpdatedId(row.memberId);
    if (valid) return valid;
  }
  const lifeRows = await ctx.db
    .query("lifeLinkIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of lifeRows) {
    const valid = normalizedUpdatedId(row.lifeLinkId);
    if (valid) return valid;
  }
  const donorRows = await ctx.db
    .query("donorProfiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of donorRows) {
    const valid = normalizedUpdatedId(row.donorId);
    if (valid) return valid;
  }
  return null;
}

export type MemberCompletionInfo = {
  required: boolean;
  completed: boolean;
  memberId: string | null;
  completedAt: number | null;
  prefill: { state: string; district: string; pincode: string } | null;
};

/**
 * Backend source of truth for the one-time legacy Member profile completion.
 *
 * Only accounts whose active workspace is a Member account are in scope. Staff
 * and administrator workspaces are never gated. A valid current Member ID or
 * the persistent completion flag always wins, so the form is never shown again.
 */
export async function memberCompletionInfo(
  ctx: Ctx,
  user: Doc<"users">,
): Promise<MemberCompletionInfo> {
  if (!isMemberAccountRole(roleOf(user))) {
    return {
      required: false,
      completed: true,
      memberId: null,
      completedAt: null,
      prefill: null,
    };
  }

  const validId = await validUpdatedMemberIdForUser(ctx, user._id);
  if (validId) {
    return {
      required: false,
      completed: true,
      memberId: validId,
      completedAt: user.legacyProfileCompletedAt ?? null,
      prefill: null,
    };
  }

  // The persistent completion flag is authoritative across devices and logins.
  if (user.legacyProfileCompleted === true && typeof user.legacyProfileCompletedAt === "number") {
    return {
      required: false,
      completed: true,
      memberId: await memberIdForUser(ctx, user._id),
      completedAt: user.legacyProfileCompletedAt,
      prefill: null,
    };
  }

  let prefill: MemberCompletionInfo["prefill"] = null;
  // Duplicate legacy profile rows must not crash the status query.
  const donors = await ctx.db
    .query("donorProfiles")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .collect();
  for (const donor of donors) {
    const check = validateGeographySelection(donor.state, donor.district, donor.pincode);
    if (check.ok) {
      prefill = {
        state: check.state.name,
        district: check.district.name,
        pincode: check.pincode,
      };
      break;
    }
  }
  if (!prefill) {
    const profiles = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    for (const profile of profiles) {
      const check = validateGeographySelection(profile.state, profile.district, profile.pincode);
      if (check.ok) {
        prefill = {
          state: check.state.name,
          district: check.district.name,
          pincode: check.pincode,
        };
        break;
      }
    }
  }

  return {
    required: true,
    completed: false,
    memberId: await memberIdForUser(ctx, user._id),
    completedAt: null,
    prefill,
  };
}

/**
 * Server-side gate for member-only data. Staff and admin workspaces pass
 * through unchanged; incomplete legacy Member accounts must finish first.
 */
export async function assertMemberProfileCompleted(
  ctx: Ctx,
  user: Doc<"users">,
): Promise<void> {
  if (!isMemberAccountRole(roleOf(user))) return;
  if (user.legacyProfileCompleted === true) return;
  if (await validUpdatedMemberIdForUser(ctx, user._id)) return;
  throw new Error(
    "Complete your profile to continue. Add your State, District and PIN Code to generate your LifeLink Member ID.",
  );
}
