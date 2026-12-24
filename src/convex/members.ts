import { v } from "convex/values";
import {
  internalAction,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  audit,
  enforceFwRateLimit,
  enforceRateLimit,
  normalizeEmail,
  requireAdmin,
  requireText,
  requireUser,
  roleOf,
  rolesOf,
  verifyImageUpload,
} from "./lib/helpers";
import { randomCode, randomHex, sha256Hex } from "./lib/hash";
import {
  hashDepartmentPassword,
  timingSafeEqualString,
  verifyDepartmentPassword,
} from "./lib/password";
import { sendLifeLinkEmail } from "./lib/sendEmail";
import { memberIdForUser, resolveAccountByIdentifier } from "./lib/memberIdentity";
import {
  assertMemberProfileCompleted,
  isMemberAccountRole,
  memberCompletionInfo,
  validUpdatedMemberIdForUser,
} from "./lib/memberCompletion";
import {
  buildMemberId,
  isMemberIdShape,
  isValidMemberId,
  MEMBER_ID_COMBINATIONS,
  MEMBER_ID_UNIQUE_LENGTH,
  parseMemberId,
} from "../lib/memberId";
import {
  findDistrict,
  findState,
  geographyForCity,
  validateGeographySelection,
} from "../lib/geography";
import {
  normalizeAadhaar,
  normalizeIndianPhone,
  validateAadhaar,
  validateDateOfBirth,
  validateEmailFormat,
  validateFullName,
  validatePassword,
  validatePasswordConfirmation,
} from "../lib/memberValidation";
import { ROLE_LABELS, type AppRole } from "../lib/roles";

const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const EMAIL_CODE_MAX_ATTEMPTS = 5;

function aadhaarToken(userId: Id<"users">, aadhaar: string): string {
  // One-way token: the full Aadhaar number is never stored or logged.
  const salt = randomHex(16);
  return `v1$${salt}$${sha256Hex(`aadhaar:${salt}:${userId}:${normalizeAadhaar(aadhaar)}`)}`;
}

async function uniqueMemberId(
  ctx: MutationCtx,
  stateCode: string,
  districtCode: string,
): Promise<string> {
  for (let attempt = 0; attempt < 128; attempt += 1) {
    const candidate = buildMemberId(stateCode, districtCode);
    const [existingMember, existingLegacy, existingLife, existingDonor] = await Promise.all([
      ctx.db
        .query("memberIds")
        .withIndex("by_member_id", (q) => q.eq("memberId", candidate))
        .first(),
      ctx.db
        .query("memberIds")
        .withIndex("by_legacy_id", (q) => q.eq("legacyId", candidate))
        .first(),
      ctx.db
        .query("lifeLinkIds")
        .withIndex("by_life_link_id", (q) => q.eq("lifeLinkId", candidate))
        .first(),
      ctx.db
        .query("donorProfiles")
        .withIndex("by_donor_id", (q) => q.eq("donorId", candidate))
        .first(),
    ]);
    if (!existingMember && !existingLegacy && !existingLife && !existingDonor) return candidate;
  }
  throw new Error("Could not generate a unique Member ID. Please try again.");
}

async function emailInUse(
  ctx: MutationCtx,
  email: string,
  exceptUserId: Id<"users">,
): Promise<boolean> {
  const users = await ctx.db
    .query("users")
    .withIndex("email", (q) => q.eq("email", email))
    .collect();
  if (users.some((row) => row._id !== exceptUserId && !row.isAnonymous)) return true;
  const otpAccount = await ctx.db
    .query("authAccounts")
    .withIndex("providerAndAccountId", (q) =>
      q.eq("provider", "email-otp").eq("providerAccountId", email),
    )
    .first();
  if (otpAccount && otpAccount.userId !== exceptUserId) return true;
  const passwordAccount = await ctx.db
    .query("authAccounts")
    .withIndex("providerAndAccountId", (q) =>
      q.eq("provider", "password").eq("providerAccountId", email),
    )
    .first();
  return Boolean(passwordAccount && passwordAccount.userId !== exceptUserId);
}

/* ------------------------------------------------------------------ *
 * Registration
 * ------------------------------------------------------------------ */

export const registerMember = mutation({
  args: {
    fullName: v.string(),
    phone: v.string(),
    aadhaar: v.string(),
    dateOfBirth: v.string(),
    state: v.string(),
    district: v.string(),
    pincode: v.string(),
    password: v.string(),
    passwordConfirm: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await enforceRateLimit(ctx, `member-register:${user._id}`, 10);

    const email = user.email ? normalizeEmail(user.email) : "";
    if (!email) {
      throw new Error("Verify your email before creating the account.");
    }

    const legacyDonor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const existingProfile = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (existingProfile || legacyDonor) {
      throw new Error("A Member account already exists for this email.");
    }
    if (await emailInUse(ctx, email, user._id)) {
      throw new Error("An account with this email already exists.");
    }

    const fullNameError = validateFullName(args.fullName);
    if (fullNameError) throw new Error(fullNameError);
    const phone = normalizeIndianPhone(args.phone);
    if (!phone) throw new Error("Please enter a valid Indian mobile number.");
    const aadhaarError = validateAadhaar(args.aadhaar);
    if (aadhaarError) throw new Error(aadhaarError);
    const dobError = validateDateOfBirth(args.dateOfBirth);
    if (dobError) throw new Error(dobError);
    const geography = validateGeographySelection(args.state, args.district, args.pincode);
    if (!geography.ok) throw new Error(geography.error);
    const passwordError = validatePassword(args.password);
    if (passwordError) throw new Error(passwordError);
    const confirmError = validatePasswordConfirmation(args.password, args.passwordConfirm);
    if (confirmError) throw new Error(confirmError);
    if (args.password.length > 128) throw new Error("Password is too long.");

    const state = geography.state;
    const district = geography.district;
    const pincode = geography.pincode;
    const fullName = args.fullName.trim().replace(/\s+/g, " ");
    const now = Date.now();

    // Convex mutations are serializable, so the collision checks and inserts
    // below are atomic. Two simultaneous registrations cannot keep the same ID.
    const memberId = await uniqueMemberId(ctx, state.code, district.code);
    const memberIdRowId = await ctx.db.insert("memberIds", {
      userId: user._id,
      memberId,
      stateCode: state.code,
      districtCode: district.code,
      roleAtCreation: "member",
      createdAt: now,
    });

    const existingLifeLink = await ctx.db
      .query("lifeLinkIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (!existingLifeLink) {
      await ctx.db.insert("lifeLinkIds", {
        userId: user._id,
        lifeLinkId: memberId,
        roleAtCreation: "MEMBER",
        createdAt: now,
      });
    }

    const passwordSalt = randomHex(16);
    const passwordHash = await hashDepartmentPassword(
      args.password,
      passwordSalt,
      String(user._id),
    );
    await ctx.db.insert("memberCredentials", {
      userId: user._id,
      passwordSalt,
      passwordHash,
      updatedAt: now,
    });

    const profileId = await ctx.db.insert("memberProfiles", {
      userId: user._id,
      fullName,
      phone,
      dateOfBirth: args.dateOfBirth,
      state: state.name,
      district: district.name,
      pincode,
      aadhaarToken: aadhaarToken(user._id, args.aadhaar),
      aadhaarLast4: normalizeAadhaar(args.aadhaar).slice(-4),
      createdAt: now,
      updatedAt: now,
    });

    const currentRoles = rolesOf(user).filter(
      (role) => role !== "user" && role !== "member" && role !== "donor" && role !== "requestor",
    );
    const nextRoles: AppRole[] = Array.from(
      new Set<AppRole>([...currentRoles, "community", "member"]),
    );
    const shouldSetActive = ["user", "member", "donor", "requestor"].includes(roleOf(user)) ||
      !user.role;
    await ctx.db.patch(user._id, {
      name: fullName,
      phone,
      city: district.name,
      roles: nextRoles,
      ...(shouldSetActive ? { role: "community" as const } : {}),
      email,
      profileCompleted: true,
      createdAt: user.createdAt ?? now,
    });

    await ctx.db.insert("notifications", {
      userId: user._id,
      title: "Welcome to LifeLink",
      body: `Your Member ID is ${memberId}. It stays the same across all LifeLink services.`,
      kind: "system",
      read: false,
      createdAt: now,
    });

    await audit(ctx, {
      actor: { ...user, role: roleOf(user), name: fullName },
      action: "member.registered",
      entityType: "member",
      entityId: memberId,
      detail: `Member registered in ${state.name} / ${district.name}. Member ID ${memberId} assigned.`,
    });

    return {
      memberId,
      profileId,
      memberIdRowId: String(memberIdRowId),
      stateCode: state.code,
      districtCode: district.code,
      uniqueSegmentLength: MEMBER_ID_UNIQUE_LENGTH,
      possibleCombinations: MEMBER_ID_COMBINATIONS,
    };
  },
});

/** True when the signed-in account already has a Member profile. */
export const myRegistrationState = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const profile = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const legacyDonor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    return {
      registered: Boolean(profile || legacyDonor),
      memberId: await memberIdForUser(ctx, user._id),
      hasAvatar: Boolean(user.avatarStorageId),
      fullName: profile?.fullName ?? user.name ?? null,
    };
  },
});

/* ------------------------------------------------------------------ *
 * One-time legacy Member profile completion
 * ------------------------------------------------------------------ */

/** Whether the signed-in Member must complete the one-time location form. */
export const memberCompletionStatus = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await memberCompletionInfo(ctx, user);
  },
});

/**
 * Saves State, District and PIN Code once, then generates the updated Member ID
 * for an existing Member whose ID is still legacy. Convex mutations are
 * serializable and the account always comes from the session, never from the
 * client. Repeated or simultaneous calls return the same Member ID.
 */
export const completeLegacyMemberProfile = mutation({
  args: {
    state: v.string(),
    district: v.string(),
    pincode: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (!isMemberAccountRole(roleOf(user))) {
      throw new Error("This profile completion is only for Member accounts.");
    }

    // Collect instead of unique() so duplicate legacy rows cannot crash completion.
    const existingMemberRows = await ctx.db
      .query("memberIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const existingMemberRow = existingMemberRows[0] ?? null;
    const life = (await ctx.db
      .query("lifeLinkIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect())[0] ?? null;
    const donor = (await ctx.db
      .query("donorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect())[0] ?? null;
    const profile = (await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect())[0] ?? null;
    const legacyOldId = (() => {
      if (existingMemberRow?.legacyId) return existingMemberRow.legacyId;
      if (existingMemberRow && !isMemberIdShape(existingMemberRow.memberId)) {
        return existingMemberRow.memberId;
      }
      if (life && !isMemberIdShape(life.lifeLinkId)) return life.lifeLinkId;
      if (donor && !isMemberIdShape(donor.donorId)) return donor.donorId;
      return undefined;
    })();

    // Idempotence: a valid updated Member ID is never regenerated or changed.
    const existingValidId = await validUpdatedMemberIdForUser(ctx, user._id);
    if (existingValidId) {
      const parsed = parseMemberId(existingValidId)!;
      const now = Date.now();
      if (!existingMemberRow) {
        // Link an already valid geographic ID to a memberIds row without
        // generating a new identifier.
        await ctx.db.insert("memberIds", {
          userId: user._id,
          memberId: existingValidId,
          stateCode: parsed.stateCode,
          districtCode: parsed.districtCode,
          legacyId: legacyOldId,
          roleAtCreation: roleOf(user),
          createdAt: now,
        });
      }
      if (user.legacyProfileCompleted !== true) {
        await ctx.db.patch(user._id, {
          legacyProfileCompleted: true,
          legacyProfileCompletedAt: now,
        });
      }
      return {
        memberId: existingValidId,
        stateCode: parsed.stateCode,
        districtCode: parsed.districtCode,
        completedAt: user.legacyProfileCompletedAt ?? now,
        alreadyCompleted: true,
      };
    }

    const geography = validateGeographySelection(args.state, args.district, args.pincode);
    if (!geography.ok) throw new Error(geography.error);
    const state = geography.state;
    const district = geography.district;
    const pincode = geography.pincode;
    const now = Date.now();

    // The collision checks and insert/patch run in one serializable Convex
    // transaction, so two calls for the same account or two accounts can never
    // receive the same Member ID.
    const memberId = await uniqueMemberId(ctx, state.code, district.code);

    if (existingMemberRow) {
      // An old-format row is upgraded in place. Its stored legacyId (if any) is
      // kept; otherwise the previous identifier is preserved as the legacyId.
      await ctx.db.patch(existingMemberRow._id, {
        memberId,
        stateCode: state.code,
        districtCode: district.code,
        legacyId: existingMemberRow.legacyId ?? legacyOldId,
      });
    } else {
      await ctx.db.insert("memberIds", {
        userId: user._id,
        memberId,
        stateCode: state.code,
        districtCode: district.code,
        legacyId: legacyOldId,
        roleAtCreation: roleOf(user),
        createdAt: now,
      });
    }

    // Save the location to the existing Member profile records. The legacy
    // LifeLink ID, donor ID and every medical/history record stay untouched.
    if (profile) {
      await ctx.db.patch(profile._id, {
        state: state.name,
        district: district.name,
        pincode,
        updatedAt: now,
      });
    }
    if (donor) {
      await ctx.db.patch(donor._id, {
        state: state.name,
        district: district.name,
        pincode,
        updatedAt: now,
      });
    }
    await ctx.db.patch(user._id, {
      city: district.name,
      legacyProfileCompleted: true,
      legacyProfileCompletedAt: now,
    });

    await audit(ctx, {
      actor: user,
      action: "member.legacy_profile_completed",
      entityType: "member",
      entityId: memberId,
      detail: `Legacy Member completed location (${state.name} / ${district.name} / ${pincode}). Member ID ${memberId} generated${legacyOldId ? `; previous ID ${legacyOldId} preserved` : ""}.`,
    });

    return {
      memberId,
      stateCode: state.code,
      districtCode: district.code,
      completedAt: now,
      alreadyCompleted: false,
    };
  },
});

/* ------------------------------------------------------------------ *
 * Member Settings
 * ------------------------------------------------------------------ */

/** Authorized roles shown in Settings. New Members see Guardian by default. */
function settingsRoleOptions(user: Parameters<typeof roleOf>[0]) {
  const authorized = rolesOf(user).filter(
    (role) =>
      !["community", "donor", "requestor", "user", "member", "admin"].includes(role),
  );
  if (authorized.length === 0) {
    return {
      defaultRole: true,
      options: [
        {
          role: "guardian" as AppRole,
          label: "Guardian",
          authorized: false,
          active: false,
          action: "onboarding" as const,
        },
      ],
    };
  }
  return {
    defaultRole: false,
    options: authorized.map((role) => ({
      role,
      label: role === "guardian" ? "Guardian" : (ROLE_LABELS[role] ?? role),
      authorized: true,
      active: role === roleOf(user),
      action: "switch" as const,
    })),
  };
}

export const mySettings = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const profile = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const prefs = await ctx.db
      .query("memberNotificationPrefs")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const credential = await ctx.db
      .query("memberCredentials")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const avatarUrl = user.avatarStorageId
      ? await ctx.storage.getUrl(user.avatarStorageId)
      : null;
    const memberId = await memberIdForUser(ctx, user._id);
    const roles = settingsRoleOptions(user);
    return {
      user: {
        name: profile?.fullName ?? user.name ?? null,
        email: user.email ?? null,
        phone: profile?.phone ?? user.phone ?? null,
        avatarUrl,
      },
      memberId,
      profile: profile
        ? {
            fullName: profile.fullName,
            phone: profile.phone,
            dateOfBirth: profile.dateOfBirth,
            state: profile.state,
            district: profile.district,
            pincode: profile.pincode,
            aadhaarMasked: `XXXX XXXX ${profile.aadhaarLast4}`,
          }
        : null,
      hasPassword: Boolean(credential),
      roleOptions: roles.options,
      usingDefaultRole: roles.defaultRole,
      notificationPrefs: {
        emailUpdates: prefs?.emailUpdates ?? true,
        appointmentReminders: prefs?.appointmentReminders ?? true,
        bloodDonationInvites: prefs?.bloodDonationInvites ?? true,
      },
    };
  },
});

export const updateMemberProfile = mutation({
  args: {
    fullName: v.optional(v.string()),
    phone: v.optional(v.string()),
    state: v.optional(v.string()),
    district: v.optional(v.string()),
    pincode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const profile = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (!profile) throw new Error("Member profile not found.");
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    const userPatch: Record<string, unknown> = {};
    if (args.fullName !== undefined) {
      const error = validateFullName(args.fullName);
      if (error) throw new Error(error);
      const fullName = args.fullName.trim().replace(/\s+/g, " ");
      patch.fullName = fullName;
      userPatch.name = fullName;
    }
    if (args.phone !== undefined) {
      const phone = normalizeIndianPhone(args.phone);
      if (!phone) throw new Error("Please enter a valid Indian mobile number.");
      patch.phone = phone;
      userPatch.phone = phone;
    }
    if (args.state !== undefined || args.district !== undefined || args.pincode !== undefined) {
      const geography = validateGeographySelection(
        args.state ?? profile.state,
        args.district ?? profile.district,
        args.pincode ?? profile.pincode,
      );
      if (!geography.ok) throw new Error(geography.error);
      patch.state = geography.state.name;
      patch.district = geography.district.name;
      patch.pincode = geography.pincode;
      userPatch.city = geography.district.name;
    }
    await ctx.db.patch(profile._id, patch);
    if (Object.keys(userPatch).length > 0) await ctx.db.patch(user._id, userPatch);
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (donor) {
      const donorPatch: Record<string, unknown> = { updatedAt: Date.now() };
      if (patch.fullName) donorPatch.fullName = patch.fullName;
      if (patch.phone) donorPatch.phone = patch.phone;
      if (patch.state) donorPatch.state = patch.state;
      if (patch.district) donorPatch.district = patch.district;
      if (patch.pincode) donorPatch.pincode = patch.pincode;
      await ctx.db.patch(donor._id, donorPatch);
    }
    // The Member ID is permanent. Address edits never touch memberIds.
    await audit(ctx, {
      actor: user,
      action: "member.profile_updated",
      entityType: "member",
      entityId: (await memberIdForUser(ctx, user._id)) ?? String(user._id),
      detail: "Member profile updated. Member ID unchanged.",
    });
    return { ok: true, memberId: await memberIdForUser(ctx, user._id) };
  },
});

export const changePassword = mutation({
  args: {
    currentPassword: v.string(),
    newPassword: v.string(),
    confirmPassword: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await enforceRateLimit(ctx, `member-password:${user._id}`, 10);
    const credential = await ctx.db
      .query("memberCredentials")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (!credential) {
      throw new Error("No password is set for this account. Sign in with an email code.");
    }
    const check = await verifyDepartmentPassword(
      args.currentPassword,
      credential.passwordSalt,
      String(user._id),
      credential.passwordHash,
    );
    if (!check.valid) throw new Error("The current password is not correct.");
    const error = validatePassword(args.newPassword);
    if (error) throw new Error(error);
    const confirmError = validatePasswordConfirmation(args.newPassword, args.confirmPassword);
    if (confirmError) throw new Error(confirmError);
    if (args.newPassword === args.currentPassword) {
      throw new Error("Choose a new password that is different from the current password.");
    }
    const passwordSalt = randomHex(16);
    const passwordHash = await hashDepartmentPassword(
      args.newPassword,
      passwordSalt,
      String(user._id),
    );
    await ctx.db.patch(credential._id, {
      passwordSalt,
      passwordHash,
      updatedAt: Date.now(),
    });
    await audit(ctx, {
      actor: user,
      action: "member.password_changed",
      entityType: "member",
      entityId: (await memberIdForUser(ctx, user._id)) ?? String(user._id),
      detail: "Member password changed. Member ID unchanged.",
    });
    return { ok: true };
  },
});

export const requestEmailChange = mutation({
  args: { newEmail: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const error = validateEmailFormat(args.newEmail);
    if (error) throw new Error(error);
    const newEmail = normalizeEmail(args.newEmail);
    const currentEmail = user.email ? normalizeEmail(user.email) : "";
    if (newEmail === currentEmail) {
      throw new Error("Enter a different email address.");
    }
    const allowed = await enforceFwRateLimit(
      ctx,
      `member-email-change:${user._id}`,
      5,
      15 * 60_000,
      "medium",
    );
    if (!allowed) throw new Error("Too many codes requested. Try again in 15 minutes.");
    if (await emailInUse(ctx, newEmail, user._id)) {
      throw new Error("An account with this email already exists.");
    }
    const now = Date.now();
    const existingRows = await ctx.db
      .query("memberEmailChanges")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    for (const row of existingRows) await ctx.db.delete(row._id);
    const code = randomCode(6);
    const expiresAt = now + EMAIL_CODE_TTL_MS;
    await ctx.db.insert("memberEmailChanges", {
      userId: user._id,
      newEmail,
      codeHash: sha256Hex(`${user._id}:${newEmail}:${code}`),
      expiresAt,
      attempts: 0,
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.members.deliverEmailChangeOtp, {
      email: newEmail,
      code,
    });
    return { sent: true, expiresAt };
  },
});

export const deliverEmailChangeOtp = internalAction({
  args: { email: v.string(), code: v.string() },
  handler: async (_ctx, args) => {
    await sendLifeLinkEmail(
      args.email,
      "Verify your new LifeLink email",
      `Your code to verify this email address is ${args.code}. It expires in 10 minutes. If you did not request this change, ignore this email.`,
    );
    return { sent: true };
  },
});

export const confirmEmailChange = mutation({
  args: { newEmail: v.string(), code: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const newEmail = normalizeEmail(args.newEmail);
    const code = args.code.trim();
    if (!/^\d{6}$/.test(code)) throw new Error("Enter the 6-digit code sent to the new email.");
    const rows = await ctx.db
      .query("memberEmailChanges")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const row = rows.find((entry) => entry.newEmail === newEmail) ??
      rows.sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!row) throw new Error("Request a new email code first.");
    if (row.expiresAt <= Date.now()) {
      await ctx.db.delete(row._id);
      throw new Error("That code has expired. Request a new code.");
    }
    if (row.attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      await ctx.db.delete(row._id);
      throw new Error("Too many incorrect codes. Request a new code.");
    }
    const expected = sha256Hex(`${user._id}:${row.newEmail}:${code}`);
    if (!timingSafeEqualString(expected, row.codeHash)) {
      await ctx.db.patch(row._id, { attempts: row.attempts + 1 });
      throw new Error("That code is not correct.");
    }
    if (await emailInUse(ctx, row.newEmail, user._id)) {
      await ctx.db.delete(row._id);
      throw new Error("An account with this email already exists.");
    }
    const oldEmail = user.email ? normalizeEmail(user.email) : "";
    await ctx.db.patch(user._id, { email: row.newEmail });
    for (const provider of ["email-otp", "password"] as const) {
      const candidates = new Set([oldEmail, user.email ?? ""].filter(Boolean));
      for (const old of candidates) {
        const account = await ctx.db
          .query("authAccounts")
          .withIndex("providerAndAccountId", (q) =>
            q.eq("provider", provider).eq("providerAccountId", old),
          )
          .unique();
        if (account && account.userId === user._id) {
          await ctx.db.patch(account._id, { providerAccountId: row.newEmail });
        }
      }
    }
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (donor) await ctx.db.patch(donor._id, { email: row.newEmail, updatedAt: Date.now() });
    await ctx.db.delete(row._id);
    await audit(ctx, {
      actor: user,
      action: "member.email_changed",
      entityType: "member",
      entityId: (await memberIdForUser(ctx, user._id)) ?? String(user._id),
      detail: "Member email changed after OTP verification. Member ID unchanged.",
    });
    return { ok: true, email: row.newEmail, memberId: await memberIdForUser(ctx, user._id) };
  },
});

export const updateNotificationPrefs = mutation({
  args: {
    emailUpdates: v.optional(v.boolean()),
    appointmentReminders: v.optional(v.boolean()),
    bloodDonationInvites: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const existing = await ctx.db
      .query("memberNotificationPrefs")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const now = Date.now();
    if (!existing) {
      await ctx.db.insert("memberNotificationPrefs", {
        userId: user._id,
        emailUpdates: args.emailUpdates ?? true,
        appointmentReminders: args.appointmentReminders ?? true,
        bloodDonationInvites: args.bloodDonationInvites ?? true,
        updatedAt: now,
      });
    } else {
      await ctx.db.patch(existing._id, {
        ...(args.emailUpdates !== undefined ? { emailUpdates: args.emailUpdates } : {}),
        ...(args.appointmentReminders !== undefined
          ? { appointmentReminders: args.appointmentReminders }
          : {}),
        ...(args.bloodDonationInvites !== undefined
          ? { bloodDonationInvites: args.bloodDonationInvites }
          : {}),
        updatedAt: now,
      });
    }
    await audit(ctx, {
      actor: user,
      action: "member.notification_prefs_updated",
      entityType: "member",
      entityId: (await memberIdForUser(ctx, user._id)) ?? String(user._id),
      detail: "Member notification preferences updated.",
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * Member IDs and migration
 * ------------------------------------------------------------------ */

/** Safe lookup for authorized staff. Never returns medical data. */
export const memberIdentity = query({
  args: { identifier: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (!["admin", "hospital", "red_cross", "blood_bank", "doctor", "pharmacy"].some((role) => rolesOf(user).includes(role as AppRole))) {
      throw new Error("Your account is not authorized to look up a Member ID.");
    }
    const resolved = await resolveAccountByIdentifier(ctx, args.identifier);
    if (!resolved) return null;
    const account = await ctx.db.get(resolved.userId);
    return {
      memberId: resolved.memberId,
      legacyId: resolved.legacyId,
      name: account?.name ?? null,
      createdAt: account?.createdAt ?? null,
    };
  },
});

/**
 * Safe, idempotent migration for existing donor profiles. It adds a
 * geographic Member ID beside the historical LL-D ID and never overwrites,
 * deletes or reassigns an existing identifier or healthcare record.
 */
export const migrateExistingMemberIds = mutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batch: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const page = await ctx.db
      .query("donorProfiles")
      .paginate({ cursor: args.cursor ?? null, numItems: Math.min(args.batch ?? 50, 200) });
    let scanned = 0;
    let assigned = 0;
    let already = 0;
    const skipped: Array<{ userId: string; reason: string }> = [];
    const now = Date.now();
    for (const donor of page.page) {
      scanned += 1;
      const existing = await ctx.db
        .query("memberIds")
        .withIndex("by_user", (q) => q.eq("userId", donor.userId))
        .unique();
      if (existing) {
        already += 1;
        continue;
      }
      const geo = geographyForCity(donor.city);
      if (!geo) {
        skipped.push({ userId: String(donor.userId), reason: "City has no central geography mapping." });
        continue;
      }
      const legacyLife = await ctx.db
        .query("lifeLinkIds")
        .withIndex("by_user", (q) => q.eq("userId", donor.userId))
        .unique();
      const memberId = await uniqueMemberId(ctx, geo.state.code, geo.district.code);
      await ctx.db.insert("memberIds", {
        userId: donor.userId,
        memberId,
        stateCode: geo.state.code,
        districtCode: geo.district.code,
        legacyId: legacyLife?.lifeLinkId ?? donor.donorId,
        roleAtCreation: "member",
        createdAt: now,
      });
      await audit(ctx, {
        actor: admin,
        action: "member.id_migrated",
        entityType: "member",
        entityId: memberId,
        detail: `Geographic Member ID assigned. Legacy ID ${legacyLife?.lifeLinkId ?? donor.donorId} and all health records preserved.`,
      });
      assigned += 1;
    }
    return {
      scanned,
      assigned,
      already,
      skipped,
      done: page.isDone,
      nextCursor: page.continueCursor ?? null,
    };
  },
});

/* ------------------------------------------------------------------ *
 * Member ID regeneration and migration
 * ------------------------------------------------------------------ */

/**
 * Regenerates the public Member ID for every existing Member account.
 *
 * The internal Convex document ID stays unchanged. The previous Member ID is
 * preserved in `legacyId`, so historical records and old references continue
 * to resolve to the same account. Re-running the migration is idempotent:
 * rows whose `legacyId` is already a Member ID shape were regenerated before
 * and are left untouched.
 */
async function regenerateMemberIdsImpl(
  ctx: MutationCtx,
  args: { cursor?: string | null; batch?: number },
) {
  const admin = await requireAdmin(ctx);
  const page = await ctx.db
    .query("memberIds")
    .paginate({ cursor: args.cursor ?? null, numItems: Math.min(args.batch ?? 50, 200) });
  let scanned = 0;
  let regenerated = 0;
  let already = 0;
  const skipped: Array<{ userId: string; reason: string }> = [];
  for (const row of page.page) {
    scanned += 1;
    // Idempotence: a legacy ID that is itself a Member ID shape means this
    // row has already been regenerated in a previous run.
    if (row.legacyId && isMemberIdShape(row.legacyId)) {
      already += 1;
      continue;
    }

    const stateCode = row.stateCode;
    const districtCode = row.districtCode;
    const state = stateCode ? findState(stateCode) : null;
    const district =
      state && districtCode
        ? state.districts.find((item) => item.code === districtCode) ?? null
        : null;
    let geo: { state: { code: string }; district: { code: string } } | null =
      state && district ? { state, district } : null;

    if (!geo) {
      const profile = await ctx.db
        .query("memberProfiles")
        .withIndex("by_user", (q) => q.eq("userId", row.userId))
        .unique();
      if (profile) {
        const selection = validateGeographySelection(
          profile.state,
          profile.district,
          profile.pincode,
        );
        if (selection.ok) {
          geo = { state: selection.state, district: selection.district };
        }
      }
    }
    if (!geo) {
      const donor = await ctx.db
        .query("donorProfiles")
        .withIndex("by_user", (q) => q.eq("userId", row.userId))
        .unique();
      if (donor) {
        const mapped = geographyForCity(donor.city);
        if (mapped) geo = mapped;
      }
    }
    if (!geo) {
      const user = await ctx.db.get(row.userId);
      if (user?.city) {
        const mapped = geographyForCity(user.city);
        if (mapped) geo = mapped;
      }
    }
    if (!geo) {
      skipped.push({
        userId: String(row.userId),
        reason: "Member geography could not be resolved.",
      });
      continue;
    }

    const oldMemberId = row.memberId;
    const newMemberId = await uniqueMemberId(
      ctx,
      geo.state.code,
      geo.district.code,
    );
    await ctx.db.patch(row._id, {
      memberId: newMemberId,
      stateCode: geo.state.code,
      districtCode: geo.district.code,
      legacyId: oldMemberId,
    });
    await audit(ctx, {
      actor: admin,
      action: "member.id_regenerated",
      entityType: "member",
      entityId: newMemberId,
      detail: `Member ID regenerated from ${oldMemberId} to ${newMemberId}. Account and records preserved.`,
    });
    regenerated += 1;
  }

  return {
    scanned,
    regenerated,
    updated: regenerated,
    changed: regenerated,
    migrated: regenerated,
    assigned: 0,
    already,
    skipped,
    done: page.isDone,
    nextCursor: page.continueCursor ?? null,
  };
}

const regenerateMemberIdsMutation = mutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batch: v.optional(v.number()),
  },
  handler: async (ctx, args) => regenerateMemberIdsImpl(ctx, args),
});

export const regenerateMemberIds = regenerateMemberIdsMutation;
export const regenerateExistingMemberIds = regenerateMemberIdsMutation;
export const regenerateRegisteredMemberIds = regenerateMemberIdsMutation;
export const regenerateAllMemberIds = regenerateMemberIdsMutation;

/* ------------------------------------------------------------------ *
 * Advertisement management
 * ------------------------------------------------------------------ */

export const listActiveAds = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    // Read every record directly so one legacy or incomplete row cannot break
    // the index lookup for the whole Member dashboard.
    let rows: Array<Record<string, unknown>> = [];
    try {
      rows = (await ctx.db.query("memberAds").collect()) as Array<Record<string, unknown>>;
    } catch {
      return [];
    }
    const result = [];
    for (const row of rows) {
      try {
        // Only advertisements explicitly marked active are public.
        if (row?.active !== true) continue;
        if (typeof row.title !== "string" || typeof row.description !== "string" || typeof row.campaign !== "string") {
          continue;
        }
        const startsAt =
          typeof row.startsAt === "number" && Number.isFinite(row.startsAt)
            ? row.startsAt
            : undefined;
        const endsAt =
          typeof row.endsAt === "number" && Number.isFinite(row.endsAt)
            ? row.endsAt
            : undefined;
        // Only active advertisements inside their configured campaign window.
        if (startsAt !== undefined && startsAt > now) continue;
        if (endsAt !== undefined && endsAt < now) continue;
        let imageUrl: string | null = typeof row.imageUrl === "string" ? row.imageUrl : null;
        if (row.imageStorageId) {
          try {
            const storedUrl = await ctx.storage.getUrl(row.imageStorageId as Parameters<typeof ctx.storage.getUrl>[0]);
            if (storedUrl) imageUrl = storedUrl;
          } catch {
            // Keep the direct URL when a stored image cannot be resolved.
          }
        }
        const sortOrder =
          typeof row.sortOrder === "number" && Number.isFinite(row.sortOrder)
            ? row.sortOrder
            : 0;
        result.push({
          _id: row._id as Id<"memberAds">,
          title: row.title,
          description: row.description,
          campaign: row.campaign,
          imageUrl,
          link: typeof row.link === "string" ? row.link : null,
          sortOrder,
          startsAt: startsAt ?? null,
          endsAt: endsAt ?? null,
        });
      } catch {
        // A single legacy row must not make the whole query fail.
        continue;
      }
    }
    return result.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

export const listAllAds = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    let rows: Array<Record<string, unknown>> = [];
    try {
      rows = (await ctx.db.query("memberAds").collect()) as Array<Record<string, unknown>>;
    } catch {
      return [];
    }
    const result = [];
    for (const row of rows) {
      let imageUrl: string | null = typeof row.imageUrl === "string" ? row.imageUrl : null;
      if (row.imageStorageId) {
        try {
          const storedUrl = await ctx.storage.getUrl(row.imageStorageId as Parameters<typeof ctx.storage.getUrl>[0]);
          if (storedUrl) imageUrl = storedUrl;
        } catch {
          // Keep the direct URL when a stored image cannot be resolved.
        }
      }
      const sortOrder =
        typeof row.sortOrder === "number" && Number.isFinite(row.sortOrder)
          ? row.sortOrder
          : 0;
      result.push({
        ...row,
        title: typeof row.title === "string" ? row.title : "",
        description: typeof row.description === "string" ? row.description : "",
        campaign: typeof row.campaign === "string" ? row.campaign : "",
        link: typeof row.link === "string" ? row.link : undefined,
        sortOrder,
        imageUrl,
      });
    }
    return result.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  },
});

function validateAdLink(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const link = value.trim();
  if (link.length > 500) throw new Error("Advertisement link is too long.");
  if (link.startsWith("/") && !link.startsWith("//")) return link;
  if (/^https:\/\//i.test(link)) return link;
  throw new Error("Advertisement link must be a site path or an HTTPS URL.");
}

/** Accepts an epoch timestamp or null to clear the campaign bound. */
function adCampaignBound(value: number | null | undefined, label: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isFinite(value) || value <= 0 || value > 9_999_999_999_999) {
    throw new Error(`${label} is not a valid date.`);
  }
  return Math.trunc(value);
}

export const upsertMemberAd = mutation({
  args: {
    adId: v.optional(v.id("memberAds")),
    title: v.string(),
    description: v.string(),
    campaign: v.string(),
    imageStorageId: v.optional(v.id("_storage")),
    imageUrl: v.optional(v.string()),
    link: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    active: v.optional(v.boolean()),
    /** Campaign window in epoch ms. Send null to clear an existing bound. */
    startsAt: v.optional(v.union(v.number(), v.null())),
    endsAt: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const title = requireText(args.title, "Title", 2, 80);
    const description = requireText(args.description, "Description", 2, 180);
    const campaign = requireText(args.campaign, "Campaign", 2, 60);
    const link = validateAdLink(args.link);
    const imageUrl = args.imageUrl?.trim();
    if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
      throw new Error("Image URL must use HTTPS.");
    }
    if (args.imageStorageId) await verifyImageUpload(ctx, args.imageStorageId);
    const now = Date.now();
    if (args.adId) {
      const existing = await ctx.db.get(args.adId);
      if (!existing) throw new Error("Advertisement not found.");
      const startsAt =
        args.startsAt === undefined
          ? existing.startsAt
          : (adCampaignBound(args.startsAt, "Campaign start date") ?? undefined);
      const endsAt =
        args.endsAt === undefined
          ? existing.endsAt
          : (adCampaignBound(args.endsAt, "Campaign end date") ?? undefined);
      if (startsAt !== undefined && endsAt !== undefined && endsAt <= startsAt) {
        throw new Error("Campaign end date must be after the start date.");
      }
      await ctx.db.patch(existing._id, {
        title,
        description,
        campaign,
        imageStorageId: args.imageStorageId ?? existing.imageStorageId,
        imageUrl: imageUrl ?? existing.imageUrl,
        link,
        sortOrder: args.sortOrder ?? existing.sortOrder,
        active: args.active ?? existing.active,
        startsAt,
        endsAt,
        updatedAt: now,
      });
      await audit(ctx, {
        actor: admin,
        action: "member.ad_updated",
        entityType: "memberAd",
        entityId: String(existing._id),
        detail: `Advertisement "${title}" updated for campaign ${campaign}.`,
      });
      return { adId: existing._id };
    }
    const startsAt = adCampaignBound(args.startsAt, "Campaign start date");
    const endsAt = adCampaignBound(args.endsAt, "Campaign end date");
    if (startsAt !== undefined && endsAt !== undefined && endsAt <= startsAt) {
      throw new Error("Campaign end date must be after the start date.");
    }
    const adId = await ctx.db.insert("memberAds", {
      title,
      description,
      campaign,
      imageStorageId: args.imageStorageId,
      imageUrl,
      link,
      sortOrder: args.sortOrder ?? 0,
      active: args.active ?? true,
      startsAt,
      endsAt,
      createdByUserId: admin._id,
      createdAt: now,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: admin,
      action: "member.ad_created",
      entityType: "memberAd",
      entityId: String(adId),
      detail: `Advertisement "${title}" created for campaign ${campaign}.`,
    });
    return { adId };
  },
});

export const removeMemberAd = mutation({
  args: { adId: v.id("memberAds") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const existing = await ctx.db.get(args.adId);
    if (!existing) throw new Error("Advertisement not found.");
    await ctx.db.delete(args.adId);
    await audit(ctx, {
      actor: admin,
      action: "member.ad_removed",
      entityType: "memberAd",
      entityId: String(args.adId),
      detail: `Advertisement "${existing.title}" removed from the Member home carousel.`,
    });
    return { ok: true };
  },
});

/** Prescriptions issued to this Member only. Never returns another Member's data. */
export const myPrescriptions = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const memberId = await memberIdForUser(ctx, user._id);
    const ids = new Set(
      [donor?.donorId, memberId].filter((value): value is string => Boolean(value)),
    );
    if (ids.size === 0) return [];
    const rows = [];
    for (const id of ids) {
      const receipts = await ctx.db
        .query("medicineReceipts")
        .withIndex("by_donor_id", (q) => q.eq("donorId", id))
        .collect();
      rows.push(...receipts);
    }
    const seen = new Set<string>();
    const result = [];
    for (const receipt of rows) {
      if (seen.has(String(receipt._id))) continue;
      seen.add(String(receipt._id));
      const hospital = await ctx.db.get(receipt.hospitalOrgId);
      result.push({
        _id: receipt._id,
        doctorName: receipt.doctorName,
        hospitalName: hospital?.name ?? "Hospital",
        createdAt: receipt.createdAt,
        items: receipt.items,
      });
    }
    return result.sort((a, b) => b.createdAt - a.createdAt);
  },
});

/** Validates a member ID format for tests and legacy surfaces. */
export const validateMemberId = query({
  args: { memberId: v.string() },
  handler: async (_ctx, args) => ({ valid: isValidMemberId(args.memberId) }),
});

/** Finds the geography assigned to an existing account without exposing PII. */
export const myMemberGeography = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const rows = await ctx.db
      .query("memberIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const row = rows.find((item) => isValidMemberId(item.memberId)) ?? rows[0] ?? null;
    if (!row) return null;
    const state = findState(row.stateCode) ?? null;
    const district = state ? findDistrict(state, row.districtCode) : null;
    return {
      memberId: row.memberId,
      stateCode: row.stateCode,
      districtCode: row.districtCode,
      stateName: state?.name ?? null,
      districtName: district?.name ?? null,
    };
  },
});
