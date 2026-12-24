import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import {
  audit,
  backfillLifeLinkIdsForUser,
  enforceRateLimit,
  findLifeLinkIdByValue,
  getDonorProfile,
  getRequestorProfile,
  getOrCreateLifeLinkId,
  LIFELINK_ID_PATTERN,
  lifeLinkIdKind,
  nextSequentialId,
  normalizeEmail,
  notifyUser,
  optionalUser,
  requireDateString,
  requireOrganization,
  requirePhone,
  requireRole,
  requireText,
  requireUser,
  roleOf,
  rolesOf,
  verifyImageUpload,
  LifeLinkIdKind,
} from "./lib/helpers";
import {
  bedTypeRowValidator,
  bloodGroupValidator,
  hospitalOxygenValidator,
  hospitalStaffRoleValidator,
  hospitalTypeValidator,
  orgTypeValidator,
  requestorTypeValidator,
} from "./validators";
import { logCommunityActivity } from "./lib/community";
import { resolveAccountByIdentifier } from "./lib/memberIdentity";
import {
  staffAppRole,
  STAFF_ID_CODES,
  STAFF_ROLE_LABELS,
  staffRoleOf,
  type StaffRole,
} from "./lib/staff";
import type { BedKey } from "../lib/hospitalBeds";
import {
  bedLegacyKey,
  getStaffCategory,
  GOOGLE_MAPS_ERROR,
  parseGoogleMapsLocation,
  PIN_CODE_PATTERN,
  validateBedPayloads,
  validateOxygenInput,
  validateStaffInputs,
  type StaffInput,
} from "../lib/hospitalSignup";
import { ageFromDob, citiesInState, stateOfCity } from "../lib/blood";
import { isValidMapCoordinate } from "../lib/organizationMap";
import { ensureDepartmentDashboards } from "./lib/hospitalDepartments";
import { defaultPermissionsForRole } from "../lib/payrollFoundation";
import { isValidMemberId } from "../lib/memberId";
import {
  normalizeCertificateNumber,
  requiresStaffRegistration,
  validateKpmeNumber,
  validateStaffRegistrationNumber,
} from "../lib/verification";

const orgTypeArg = v.union(
  v.literal("red_cross"),
  v.literal("blood_bank"),
  v.literal("hospital"),
);

const hospitalStaffInputValidator = v.object({
  staffRole: hospitalStaffRoleValidator,
  donorId: v.string(),
  fullName: v.string(),
  photoStorageId: v.optional(v.id("_storage")),
  qualification: v.optional(v.string()),
  specialty: v.optional(v.string()),
  registrationNumber: v.optional(v.string()),
  experienceYears: v.optional(v.number()),
  department: v.optional(v.string()),
  consultationTimings: v.optional(v.string()),
  shiftTimings: v.optional(v.string()),
  employmentType: v.optional(v.string()),
  joiningDate: v.optional(v.string()),
  availabilityStatus: v.optional(v.string()),
  designation: v.optional(v.string()),
  staffCategory: v.optional(v.string()),
  jobRole: v.optional(v.string()),
  gender: v.optional(v.string()),
  dateOfBirth: v.optional(v.string()),
  shift: v.optional(v.string()),
  attendanceStatus: v.optional(v.string()),
  leaveStatus: v.optional(v.string()),
});

/** First three letters of the hospital name, in capitals. */
function hospitalPrefix(name: string) {
  const letters = name.toUpperCase().replace(/[^A-Z]/g, "");
  return letters.slice(0, 3) || "HOS";
}

/** Everything the app needs to route and personalize a signed-in account. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const donor = await getDonorProfile(ctx, user._id);
    const requestor = await getRequestorProfile(ctx, user._id);
    const organization = user.organizationId
      ? await ctx.db.get(user.organizationId)
      : null;
    const idEntry = await ctx.db
      .query("lifeLinkIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const memberIdRows = await ctx.db
      .query("memberIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    // Duplicate legacy rows are tolerated; a valid current ID is preferred.
    const memberIdRow =
      memberIdRows.find((row) => isValidMemberId(row.memberId)) ?? memberIdRows[0] ?? null;
    const memberProfile = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const avatarUrl = user.avatarStorageId
      ? await ctx.storage.getUrl(user.avatarStorageId)
      : null;
    const effectiveMemberId =
      (memberIdRow && isValidMemberId(memberIdRow.memberId)
        ? memberIdRow.memberId.trim().toUpperCase()
        : null) ??
      (idEntry && isValidMemberId(idEntry.lifeLinkId) ? idEntry.lifeLinkId : null) ??
      (donor && isValidMemberId(donor.donorId) ? donor.donorId : null) ??
      memberIdRow?.memberId ??
      null;
    return {
      user: {
        _id: user._id,
        name: user.name ?? null,
        email: user.email ?? null,
        phone: user.phone ?? null,
        city: user.city ?? null,
        role: roleOf(user),
        roles: rolesOf(user),
        isAnonymous: user.isAnonymous ?? false,
        avatarUrl,
      },
      donor,
      requestor,
      memberProfile: memberProfile
        ? {
            _id: memberProfile._id,
            fullName: memberProfile.fullName,
            phone: memberProfile.phone,
            dateOfBirth: memberProfile.dateOfBirth,
            state: memberProfile.state,
            district: memberProfile.district,
            pincode: memberProfile.pincode,
            aadhaarMasked: `XXXX XXXX ${memberProfile.aadhaarLast4}`,
            aadhaarLast4: memberProfile.aadhaarLast4,
            createdAt: memberProfile.createdAt,
            updatedAt: memberProfile.updatedAt,
          }
        : null,
      organization,
      lifeLinkId: effectiveMemberId ?? idEntry?.lifeLinkId ?? null,
      memberId: effectiveMemberId,
    };
  },
});

/**
 * Switch the active workspace without signing out. Only roles already granted
 * server-side can be selected, so this can never escalate privileges.
 */
export const switchRole = mutation({
  args: {
    role: v.union(
      v.literal("community"),
      v.literal("donor"),
      v.literal("requestor"),
      v.literal("guardian"),
      v.literal("hospital"),
      v.literal("doctor"),
      v.literal("nurse"),
      v.literal("ward_boy"),
      v.literal("administrative_staff"),
      v.literal("technical_staff"),
      v.literal("common_staff"),
      v.literal("red_cross"),
      v.literal("blood_bank"),
      v.literal("drone_ops"),
      v.literal("admin"),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const granted = rolesOf(user);
    if (!granted.includes(args.role)) {
      throw new Error("That role has not been granted to this account.");
    }
    if (user.role === args.role) return { role: args.role, roles: granted };
    await ctx.db.patch(user._id, { role: args.role });
    await audit(ctx, {
      actor: user,
      action: "account.role_switched",
      entityType: "user",
      entityId: String(user._id),
      detail: `Active workspace switched from ${roleOf(user)} to ${args.role}. No role was granted.`,
    });
    return { role: args.role, roles: granted };
  },
});

export const myRoles = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return { active: roleOf(user), roles: rolesOf(user) };
  },
});

/** The signed-in staff account's organization photo URL, or null. */
export const myOrganizationPhoto = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (!user.organizationId) return null;
    const org = await ctx.db.get(user.organizationId);
    if (!org?.photoStorageId) return null;
    return await ctx.storage.getUrl(org.photoStorageId);
  },
});

/** The signed-in account's profile photo URL, or null. Works for every role. */
export const myAvatar = query({
  args: {},
  handler: async (ctx) => {
    const user = await optionalUser(ctx);
    if (!user?.avatarStorageId) return null;
    return await ctx.storage.getUrl(user.avatarStorageId);
  },
});

/** Saves a profile photo for the signed-in account (any role). */
export const setAvatar = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const { url } = await verifyImageUpload(ctx, args.storageId);
    await ctx.db.patch(user._id, { avatarStorageId: args.storageId });
    return { ok: true, url };
  },
});

/** Removes the signed-in account's profile photo; the default avatar returns. */
export const clearAvatar = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await ctx.db.patch(user._id, { avatarStorageId: undefined });
    return { ok: true };
  },
});

/** Saves a profile photo for the signed-in hospital's organization. */
export const setOrganizationPhoto = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["hospital", "blood_bank", "red_cross", "admin"]);
    const org = await requireOrganization(ctx, user);
    const { url } = await verifyImageUpload(ctx, args.storageId);
    await ctx.db.patch(org._id, { photoStorageId: args.storageId, updatedAt: Date.now() });
    return { ok: true, url };
  },
});

export const registerDonor = mutation({
  args: {
    fullName: v.string(),
    bloodGroup: bloodGroupValidator,
    dateOfBirth: v.string(),
    gender: v.optional(v.string()),
    phone: v.string(),
    address: v.string(),
    city: v.string(),
    area: v.optional(v.string()),
    preferredCenter: v.optional(v.string()),
    lastDonationDate: v.optional(v.string()),
    available: v.boolean(),
    shareContact: v.boolean(),
    consent: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (args.consent !== true) {
      throw new Error("Please confirm the donor declaration to continue.");
    }
    const existing = await getDonorProfile(ctx, user._id);
    if (existing) throw new Error("A donor profile already exists for this account.");
    if (["red_cross", "blood_bank", "hospital", "admin"].includes(roleOf(user))) {
      throw new Error("This account is registered as staff and cannot also register as a donor.");
    }

    const fullName = requireText(args.fullName, "Full name");
    const phone = requirePhone(args.phone);
    const city = requireText(args.city, "City", 2, 80);
    const dob = requireDateString(args.dateOfBirth, "Date of birth");
    const age = ageFromDob(dob);
    if (age == null || age < 18 || age > 65) {
      throw new Error("Donors must be between 18 and 65 years old. Final eligibility is confirmed by medical staff.");
    }
    const address = requireText(args.address, "Address", 5, 300);
    const lastDonationDate = args.lastDonationDate
      ? requireDateString(args.lastDonationDate, "Last donation date")
      : undefined;

    const existingMemberId = await ctx.db
      .query("memberIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const memberProfile = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const donorId = existingMemberId?.memberId ?? (await nextSequentialId(ctx, "donor", "LL-D"));
    const now = Date.now();
    const lifeLinkId = existingMemberId?.memberId ?? (await getOrCreateLifeLinkId(ctx, user, "LL-D"));
    const profileId = await ctx.db.insert("donorProfiles", {
      userId: user._id,
      donorId,
      state: memberProfile?.state,
      district: memberProfile?.district,
      pincode: memberProfile?.pincode,
      memberProfileId: memberProfile?._id,
      fullName,
      bloodGroup: args.bloodGroup,
      dateOfBirth: dob,
      gender: args.gender,
      phone,
      email: user.email,
      address,
      city,
      area: args.area,
      preferredCenter: args.preferredCenter,
      lastDonationDate,
      available: args.available,
      shareContact: args.shareContact,
      bloodGroupSource: "self_declared",
      bloodGroupUpdatedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(user._id, {
      name: fullName,
      role: "community",
      city,
      phone,
      profileCompleted: true,
      createdAt: user.createdAt ?? now,
    });

    await ctx.db.insert("notifications", {
      userId: user._id,
      title: "Welcome to LifeLink",
      body: `Your LifeLink ID is ${lifeLinkId}. Keep your availability current so verified requests can reach you.`,
      kind: "system",
      read: false,
      createdAt: now,
    });

    await audit(ctx, {
      actor: { ...user, role: "community" },
      action: "donor.registered",
      entityType: "donorProfile",
      entityId: donorId,
      detail: `Donor ${donorId} registered in ${city} with group ${args.bloodGroup}; LifeLink ID ${lifeLinkId}.`,
    });

    return { donorId, profileId };
  },
});

/**
 * Requestor self-registration is closed.
 *
 * Blood requests may only be created by a verified hospital, so a standalone
 * "requestor" account has no capability left to grant. This mutation is kept as
 * a hard, fail-closed no-op rather than deleted: an older client build or a
 * direct backend call that still reaches it receives an explicit refusal
 * instead of silently creating a role the application no longer supports.
 *
 * Existing requestor profiles and their historical requests are left untouched.
 */
export const registerRequestor = mutation({
  args: {
    fullName: v.string(),
    phone: v.string(),
    requestorType: requestorTypeValidator,
    city: v.string(),
    consent: v.boolean(),
  },
  handler: async (ctx) => {
    await requireUser(ctx);
    throw new Error(
      "Requestor registration is closed. Blood requests can only be created by a verified hospital account.",
    );
  },
});

/**
 * Staff registration is self-service: the signed-in account is linked to a new
 * organization server-side, and the staff role can only be attached here — the
 * browser can never set a role by itself.
 */
export const registerOrganization = mutation({
  args: {
    type: orgTypeArg,
    name: v.string(),
    contactPerson: v.string(),
    phone: v.string(),
    email: v.string(),
    address: v.string(),
    city: v.string(),
    area: v.optional(v.string()),
    // Accepted for compatibility with older clients; no longer checked.
    authorizationCode: v.optional(v.string()),
    consent: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await enforceRateLimit(ctx, `org-register:${user._id}`, 5);
    if (args.consent !== true) {
      throw new Error("Please confirm you are authorized to register this organization.");
    }
    if (user.organizationId) {
      throw new Error("This account is already linked to an organization.");
    }
    if (["community", "donor", "requestor"].includes(roleOf(user))) {
      throw new Error("This account already has a personal profile.");
    }

    const name = requireText(args.name, "Organization name", 3, 160);
    const contactPerson = requireText(args.contactPerson, "Contact person");
    const phone = requirePhone(args.phone);
    const email = normalizeEmail(args.email);
    const address = requireText(args.address, "Address", 5, 300);
    const city = requireText(args.city, "City", 2, 80);
    const orgId = await nextSequentialId(
      ctx,
      args.type === "blood_bank"
        ? "blood-bank-org"
        : args.type === "red_cross"
          ? "red-cross-org"
          : "hospital-org",
      args.type === "blood_bank" ? "BB" : args.type === "red_cross" ? "RC" : "HOSP",
    );
    const now = Date.now();

    const organizationId = await ctx.db.insert("organizations", {
      orgId,
      type: args.type,
      name,
      contactPerson,
      phone,
      email,
      address,
      city,
      area: args.area,
      status: "verified",
      verifiedAt: now,
      verifiedBy: "Email-verified self-service registration",
      createdByUserId: user._id,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(user._id, {
      name: contactPerson,
      role: args.type,
      organizationId,
      city,
      phone,
      profileCompleted: true,
      createdAt: user.createdAt ?? now,
    });

    const lifeLinkKind: LifeLinkIdKind =
      args.type === "blood_bank" ? "LL-RC" : args.type === "red_cross" ? "LL-RC" : "LL-HOSP";
    const lifeLinkId = await getOrCreateLifeLinkId(ctx, user, lifeLinkKind);
    const orgOrgId = orgId as string;
    await ctx.db.insert("notifications", {
      userId: user._id,
      title: "Organization registered and verified",
      body: `${name} (${orgOrgId}) is now linked to your account. Your LifeLink ID is ${lifeLinkId}. Inventory and request actions are recorded in the audit log.`,
      kind: "system",
      read: false,
      createdAt: now,
    });

    await audit(ctx, {
      actor: { ...user, role: args.type },
      action: "organization.registered",
      entityType: "organization",
      entityId: orgOrgId,
      detail: `${name} registered as ${args.type} in ${city}; LifeLink ID ${lifeLinkId}.`,
      organizationId,
    });

    return { orgId, organizationId, lifeLinkId };
  },
});

/**
 * Hospital sign-up wizard. Creates the verified hospital with its basic
 * details, bed types, oxygen supply and staff in one transaction. Each added
 * staff donor gets a separate staff profile, ID series and account role.
 */
export const registerHospital = mutation({
  args: {
    name: v.string(),
    kpmeNumber: v.string(),
    hospitalType: hospitalTypeValidator,
    logoStorageId: v.id("_storage"),
    address: v.string(),
    city: v.string(),
    state: v.string(),
    pincode: v.string(),
    phone: v.string(),
    emergencyPhone: v.string(),
    yearEstablished: v.number(),
    googleMapsUrl: v.string(),
    parking: v.boolean(),
    cafeteria: v.boolean(),
    open24x7: v.boolean(),
    beds: v.array(bedTypeRowValidator),
    oxygen: hospitalOxygenValidator,
    staff: v.array(hospitalStaffInputValidator),
    consent: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await enforceRateLimit(ctx, `org-register:${user._id}`, 5);
    if (args.consent !== true) {
      throw new Error("Please confirm you are authorized to register this hospital.");
    }
    if (user.organizationId) {
      throw new Error("This account is already linked to an organization.");
    }
    if (["community", "donor", "requestor"].includes(roleOf(user))) {
      throw new Error("This account already has a personal profile.");
    }

    const kpme = validateKpmeNumber(args.kpmeNumber);
    if (!kpme.ok) throw new Error(kpme.error);

    const existingHospitals = await ctx.db.query("organizations").collect();
    if (
      existingHospitals.some(
        (org) =>
          org.type === "hospital" &&
          normalizeCertificateNumber(org.kpmeNumber) === kpme.normalized,
      )
    ) {
      throw new Error("A hospital is already registered with this KPME certificate number.");
    }

    const name = requireText(args.name, "Hospital name", 3, 160);
    const address = requireText(args.address, "Hospital address", 5, 300);
    const city = requireText(args.city, "City", 2, 80);
    const state = requireText(args.state, "State", 2, 60);
    const pincode = args.pincode.trim();
    if (!PIN_CODE_PATTERN.test(pincode)) {
      throw new Error("Enter a valid 6-digit PIN code.");
    }
    const phone = requirePhone(args.phone);
    const emergencyPhone = requirePhone(args.emergencyPhone);
    const currentYear = new Date().getFullYear();
    if (
      !Number.isInteger(args.yearEstablished) ||
      args.yearEstablished < 1800 ||
      args.yearEstablished > currentYear
    ) {
      throw new Error(`Year of establishment must be between 1800 and ${currentYear}.`);
    }
    const mapsUrl = args.googleMapsUrl.trim();
    if (!mapsUrl) throw new Error("Google Maps location is required.");
    if (mapsUrl.length > 500) {
      throw new Error("Google Maps location must be under 500 characters.");
    }
    const maps = parseGoogleMapsLocation(mapsUrl);
    if (!maps.ok) throw new Error(GOOGLE_MAPS_ERROR);

    const verifiedEmail = normalizeEmail(user.email ?? "");
    const contactPerson = (user.name ?? "").trim() || "Hospital Administrator";

    await verifyImageUpload(ctx, args.logoStorageId);

    const bedCheck = validateBedPayloads(args.beds);
    if (bedCheck.errors.length > 0) throw new Error(bedCheck.errors[0]);

    const oxygenCheck = validateOxygenInput(args.oxygen);
    if (oxygenCheck.error) throw new Error(oxygenCheck.error);

    const staffCheck = validateStaffInputs(args.staff as StaffInput[]);
    if (staffCheck.errors.length > 0) throw new Error(staffCheck.errors[0]);

    // Check every staff donor and photo before writing anything.
    const staffPlans: Array<{
      row: StaffInput;
      staffUser: Doc<"users">;
      staffMemberId: string;
      donorEmail: string | undefined;
      active: boolean;
    }> = [];
    const seenUsers = new Set<string>();
    const staffPerCategory: Record<string, number> = {};
    const existingStaffRows = await ctx.db.query("doctorProfiles").collect();
    for (const row of staffCheck.rows) {
      staffPerCategory[row.staffRole] = (staffPerCategory[row.staffRole] ?? 0) + 1;
      const label = `${getStaffCategory(row.staffRole).singular} row ${staffPerCategory[row.staffRole]}`;
      const donor = await ctx.db
        .query("donorProfiles")
        .withIndex("by_donor_id", (q) => q.eq("donorId", row.donorId))
        .first();
      const resolved = donor ? null : await resolveAccountByIdentifier(ctx, row.donorId);
      if (!donor && !resolved) {
        throw new Error(
          `${label}: No donor was found with LifeLink ID ${row.donorId}. Ask them to create a donor account first.`,
        );
      }
      const staffUser = await ctx.db.get(donor?.userId ?? resolved!.userId);
      if (!staffUser) throw new Error(`${label}: The donor account could not be found.`);
      if (seenUsers.has(staffUser._id)) {
        throw new Error(`${label}: This account is already added as staff.`);
      }
      seenUsers.add(staffUser._id);
      if (requiresStaffRegistration(row.staffRole)) {
        const credential = validateStaffRegistrationNumber(
          row.staffRole,
          row.registrationNumber,
        );
        if (!credential.ok) throw new Error(`${label}: ${credential.error}`);
        const duplicate = existingStaffRows.find(
          (existingRow) =>
            staffRoleOf(existingRow) === row.staffRole &&
            existingRow.userId !== staffUser._id &&
            normalizeCertificateNumber(existingRow.registrationNumber) === credential.normalized,
        );
        if (duplicate) {
          const code = row.staffRole === "doctor" ? "MCR" : "KSNC";
          throw new Error(
            `${label}: This ${code} registration number is already registered to another ${row.staffRole}.`,
          );
        }
      }
      if (row.photoStorageId) {
        await verifyImageUpload(ctx, row.photoStorageId as Id<"_storage">);
      }
      const knownProfiles = await ctx.db
        .query("doctorProfiles")
        .withIndex("by_user", (q) => q.eq("userId", staffUser._id))
        .collect();
      staffPlans.push({
        row,
        staffUser,
        staffMemberId: donor?.donorId ?? resolved?.memberId ?? row.donorId,
        donorEmail: donor?.email ?? staffUser.email,
        active: !knownProfiles.some((profile) => profile.active),
      });
    }

    const orgId = await nextSequentialId(ctx, "hospital-org", "HOSP");
    const now = Date.now();

    const legacyBeds: Partial<Record<BedKey, number>> = {};
    for (const row of bedCheck.rows) {
      const key = bedLegacyKey(row.name);
      if (key) legacyBeds[key] = row.count;
    }
    const hasLegacyBeds = Object.keys(legacyBeds).length > 0;

    const organizationId = await ctx.db.insert("organizations", {
      orgId,
      type: "hospital",
      name,
      contactPerson,
      phone,
      email: verifiedEmail,
      address,
      city,
      latitude: maps.latitude,
      longitude: maps.longitude,
      status: "pending",
      kpmeNumber: kpme.value,
      createdByUserId: user._id,
      photoStorageId: args.logoStorageId,
      hospitalType: args.hospitalType,
      yearEstablished: args.yearEstablished,
      state,
      pincode,
      emergencyPhone,
      googleMapsUrl: mapsUrl,
      parking: args.parking,
      cafeteria: args.cafeteria,
      open24x7: args.open24x7,
      beds: hasLegacyBeds ? legacyBeds : undefined,
      bedTypes: bedCheck.rows,
      oxygen: oxygenCheck.value,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(user._id, {
      name: user.name ?? contactPerson,
      role: "hospital",
      organizationId,
      city,
      phone,
      profileCompleted: true,
      createdAt: user.createdAt ?? now,
    });

    const lifeLinkId = await getOrCreateLifeLinkId(ctx, user, "LL-HOSP");

    // The registering account owns this hospital. Payroll stays inactive until
    // an authorised member explicitly activates it.
    await ctx.db.insert("organizationMembers", {
      organizationId,
      userId: user._id,
      status: "active",
      role: "organisation_owner",
      permissions: defaultPermissionsForRole("organisation_owner"),
      activatedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // Create the four default department dashboards (admin & billing, lab,
    // pharmacy, reception) with IDs that only the hospital admin page shows.
    await ensureDepartmentDashboards(ctx, { _id: organizationId, orgId });

    await ctx.db.insert("notifications", {
      userId: user._id,
      title: "Hospital registration submitted for verification",
      body: `${name} (${orgId}) is saved and pending LifeLink administrator verification. Your LifeLink ID is ${lifeLinkId}.${staffPlans.length > 0 ? ` ${staffPlans.length} staff member${staffPlans.length === 1 ? "" : "s"} submitted for the required verification.` : ""}`,
      kind: "system",
      read: false,
      createdAt: now,
    });

    await audit(ctx, {
      actor: { ...user, role: "hospital" },
      action: "organization.registered",
      entityType: "organization",
      entityId: orgId,
      detail: `${name} registered as hospital in ${city} with KPME ${kpme.value}, ${bedCheck.rows.length} bed type${bedCheck.rows.length === 1 ? "" : "s"} and ${staffPlans.length} staff member${staffPlans.length === 1 ? "" : "s"}; pending administrator verification. LifeLink ID ${lifeLinkId}.`,
      organizationId,
    });

    const prefix = hospitalPrefix(name);
    const categoryCounters: Record<string, number> = {};
    for (const plan of staffPlans) {
      const row = plan.row;
      const staffRole = row.staffRole as StaffRole;
      categoryCounters[staffRole] = (categoryCounters[staffRole] ?? 0) + 1;
      const doctorId = `${prefix}-${STAFF_ID_CODES[staffRole]}-${String(categoryCounters[staffRole]).padStart(4, "0")}`;
      const label = STAFF_ROLE_LABELS[staffRole];
      const labelLower = label.toLowerCase();

      await ctx.db.insert("doctorProfiles", {
        userId: plan.staffUser._id,
        doctorId,
        hospitalOrgId: organizationId,
        hospitalName: name,
        donorId: plan.staffMemberId,
        fullName: row.fullName,
        email: plan.donorEmail ?? "",
        active: plan.active,
        staffRole,
        employeeTypeKey: staffRole,
        photoStorageId: row.photoStorageId as Id<"_storage"> | undefined,
        qualification: row.qualification,
        specialty: row.specialty,
        registrationNumber: row.registrationNumber
          ? row.registrationNumber.trim().toUpperCase()
          : undefined,
        verificationStatus: requiresStaffRegistration(staffRole) ? "pending" : undefined,
        experienceYears: row.experienceYears,
        department: row.department,
        consultationTimings: row.consultationTimings,
        shiftTimings: row.shiftTimings,
        employmentType: row.employmentType,
        joiningDate: row.joiningDate,
        availabilityStatus: row.availabilityStatus,
        designation: row.designation,
        staffCategory: row.staffCategory,
        jobRole: row.jobRole,
        gender: row.gender,
        dateOfBirth: row.dateOfBirth,
        shift: row.shift,
        attendanceStatus: row.attendanceStatus,
        leaveStatus: row.leaveStatus,
        createdAt: now,
      });

      const appRole = staffAppRole(staffRole);
      // Doctors and nurses stay in Pending status until an administrator
      // approves their council registration. Their workspace role is granted
      // only by the approval mutation; other staff roles keep working as before.
      if (appRole && !requiresStaffRegistration(staffRole)) {
        const nextRoles = Array.from(
          new Set([
            ...rolesOf(plan.staffUser).filter((role) => role !== "user"),
            appRole,
          ]),
        );
        const placeholder =
          !plan.staffUser.role || plan.staffUser.role === "user" || plan.staffUser.role === "member";
        await ctx.db.patch(plan.staffUser._id, {
          roles: nextRoles,
          ...(placeholder ? { role: appRole } : {}),
        });
      }

      let noticeTitle: string;
      let noticeBody: string;
      let noticeLink: string | undefined;
      if (requiresStaffRegistration(staffRole)) {
        noticeTitle = `Your ${labelLower} application at ${name} is pending verification`;
        noticeBody = `Your ${labelLower} ID is ${doctorId}. A LifeLink administrator must approve your ${staffRole === "doctor" ? "MCR" : "KSNC"} registration before you can open your workspace.`;
        noticeLink = undefined;
      } else {
        noticeTitle = `You are now listed as a ${labelLower} at ${name}`;
        noticeBody = `Your ${labelLower} ID is ${doctorId}. You can switch to your staff workspace from your account.`;
        noticeLink = "/staff/dashboard";
      }
      await notifyUser(ctx, plan.staffUser._id, {
        title: noticeTitle,
        body: noticeBody,
        kind: "system",
        link: noticeLink,
      });
      await audit(ctx, {
        actor: { ...user, role: "hospital" },
        action: staffRole === "doctor" ? "doctor.added" : "staff.added",
        entityType: "doctorProfile",
        entityId: doctorId,
        detail: `${row.fullName} added as a ${labelLower} with member ID ${plan.staffMemberId} during hospital registration${requiresStaffRegistration(staffRole) ? `; verification pending for registration ${row.registrationNumber}` : ""}.`,
        organizationId,
      });
    }

    return {
      orgId,
      organizationId,
      lifeLinkId,
      staffAdded: staffPlans.length,
      bedsAdded: bedCheck.rows.length,
    };
  },
});

export const updateDonorProfile = mutation({
  args: {
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    area: v.optional(v.string()),
    preferredCenter: v.optional(v.string()),
    shareContact: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["community", "donor"]);
    const donor = await getDonorProfile(ctx, user._id);
    if (!donor) throw new Error("Member profile not found.");

    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.phone !== undefined) patch.phone = requirePhone(args.phone);
    if (args.address !== undefined) patch.address = requireText(args.address, "Address", 5, 300);
    if (args.city !== undefined) {
      const city = requireText(args.city, "City", 2, 80);
      patch.city = city;
      await ctx.db.patch(user._id, { city });
    }
    if (args.area !== undefined) patch.area = args.area;
    if (args.preferredCenter !== undefined) patch.preferredCenter = args.preferredCenter;
    if (args.shareContact !== undefined) patch.shareContact = args.shareContact;

    await ctx.db.patch(donor._id, patch);
    await logCommunityActivity(ctx, user._id, {
      kind: "donor_profile",
      title: "Member profile updated",
      detail: "Contact, location or sharing preferences changed.",
    });
    return { ok: true };
  },
});

export const setAvailability = mutation({
  args: { available: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["community", "donor"]);
    const donor = await getDonorProfile(ctx, user._id);
    if (!donor) throw new Error("Member profile not found.");
    await ctx.db.patch(donor._id, {
      available: args.available,
      updatedAt: Date.now(),
    });
    await logCommunityActivity(ctx, user._id, {
      kind: "availability",
      title: args.available ? "Availability turned on" : "Availability paused",
      detail: args.available
        ? "Compatible verified requests in your city can notify you."
        : "New donor match notifications are paused.",
    });
    return { available: args.available };
  },
});

export const updateRequestorProfile = mutation({
  args: {
    phone: v.optional(v.string()),
    city: v.optional(v.string()),
    requestorType: v.optional(requestorTypeValidator),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["community", "requestor"]);
    const requestor = await getRequestorProfile(ctx, user._id);
    if (!requestor) throw new Error("Requestor profile not found.");
    const patch: Record<string, unknown> = {};
    if (args.phone !== undefined) patch.phone = requirePhone(args.phone);
    if (args.city !== undefined) patch.city = requireText(args.city, "City", 2, 80);
    if (args.requestorType !== undefined) patch.requestorType = args.requestorType;
    await ctx.db.patch(requestor._id, patch);
    if (patch.city) await ctx.db.patch(user._id, { city: patch.city as string });
    await logCommunityActivity(ctx, user._id, {
      kind: "requestor_profile",
      title: "Requestor profile updated",
      detail: "Contact, city or relationship changed.",
    });
    return { ok: true };
  },
});

/**
 * Map-safe organization locations. Only verified hospitals and Red Cross
 * societies with real, in-range coordinates are returned as markers. The
 * viewer's own organization association is resolved from the authenticated
 * user record on the server and never from client input.
 */
export const mapLocations = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await optionalUser(ctx);
    const activeViewer =
      viewer && !viewer.isAnonymous && !viewer.suspended ? viewer : null;
    const viewerOrg = activeViewer?.organizationId
      ? await ctx.db.get(activeViewer.organizationId)
      : null;

    const rows = await ctx.db.query("organizations").collect();
    const eligible = rows.filter(
      (o) =>
        o.status === "verified" &&
        (o.type === "hospital" || o.type === "red_cross"),
    );
    const isOwnBase = (org: (typeof eligible)[number]) =>
      viewerOrg != null &&
      viewerOrg.status === "verified" &&
      (org._id === viewerOrg._id ||
        (viewerOrg.orgId.length > 0 && org.orgId === viewerOrg.orgId));

    const locations = eligible
      .filter((o) => isValidMapCoordinate(o.latitude, o.longitude))
      .map((o) => ({
        id: String(o._id),
        orgId: o.orgId,
        name: o.name,
        type: o.type,
        latitude: o.latitude as number,
        longitude: o.longitude as number,
        address: o.address,
        city: o.city,
        area: o.area ?? null,
        phone: o.phone,
        status: o.status,
        baseId: String(o._id),
        isOwnBase: isOwnBase(o),
        isDemo: o.isDemo ?? false,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const missingLocations = eligible
      .filter((o) => !isValidMapCoordinate(o.latitude, o.longitude))
      .map((o) => ({
        id: String(o._id),
        orgId: o.orgId,
        name: o.name,
        type: o.type,
        city: o.city,
        address: o.address,
        reason:
          o.latitude == null || o.longitude == null
            ? ("Missing registered coordinates" as const)
            : ("Invalid registered coordinates" as const),
        isOwnBase: isOwnBase(o),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      viewerOrganizationId: viewerOrg ? String(viewerOrg._id) : null,
      viewerOrganizationName: viewerOrg?.name ?? null,
      locations,
      missingLocations,
    };
  },
});

export const myOrganization = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (!user.organizationId) return null;
    const org = await ctx.db.get(user.organizationId);
    if (!org) return null;
    return org;
  },
});

export const updateMyOrganization = mutation({
  args: {
    contactPerson: v.optional(v.string()),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    area: v.optional(v.string()),
    /** Departments / conditions treated, e.g. Cardiology, Orthopaedics. */
    departments: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["red_cross", "blood_bank", "hospital"]);
    const org = await requireOrganization(ctx, user, [
      "red_cross",
      "blood_bank",
      "hospital",
    ]);
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.contactPerson !== undefined) patch.contactPerson = requireText(args.contactPerson, "Contact person");
    if (args.phone !== undefined) patch.phone = requirePhone(args.phone);
    if (args.address !== undefined) patch.address = requireText(args.address, "Address", 5, 300);
    if (args.city !== undefined) patch.city = requireText(args.city, "City", 2, 80);
    if (args.area !== undefined) patch.area = args.area;
    if (args.departments !== undefined) {
      const cleaned = args.departments
        .map((d) => d.trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 24);
      patch.departments = Array.from(new Set(cleaned));
    }
    await ctx.db.patch(org._id, patch);
    await audit(ctx, {
      actor: user,
      action: "organization.updated",
      entityType: "organization",
      entityId: org.orgId,
      detail: `Profile details updated for ${org.name}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/**
 * Verified, public-safe organization directory. Never returns staff emails.
 * `scope` mirrors the blood search: a single city unless an emergency widens
 * the search to the state or the whole country.
 */
export const lifeLinkIdByValue = query({
  args: { lifeLinkId: v.string() },
  handler: async (ctx, args) => {
    const entry = await findLifeLinkIdByValue(ctx, args.lifeLinkId);
    if (!entry) return null;
    const user = await ctx.db.get(entry.userId);
    if (!user) return null;
    return {
      lifeLinkId: entry.lifeLinkId,
      userId: entry.userId,
      role: roleOf(user),
      name: user.name ?? null,
      email: user.email ?? null,
      organizationId: user.organizationId ?? null,
      createdAt: entry.createdAt,
    };
  },
});

export const myLifeLinkId = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const entry = await ctx.db
      .query("lifeLinkIds")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (!entry) return null;
    if (!LIFELINK_ID_PATTERN.test(entry.lifeLinkId)) {
      // Defensive: never surface an internally-corrupted identifier.
      throw new Error("Your LifeLink ID is invalid. Contact support.");
    }
    const kind = lifeLinkIdKind(entry.lifeLinkId);
    return {
      lifeLinkId: entry.lifeLinkId,
      kind,
      roleAtCreation: entry.roleAtCreation,
      createdAt: entry.createdAt,
    };
  },
});

export const backfillLifeLinkId = mutation({
  args: {
    kind: v.union(
      v.literal("LL-D"),
      v.literal("LL-P"),
      v.literal("LL-HOSP"),
      v.literal("LL-RC"),
      v.literal("LL-GUA"),
      v.literal("LL-ADM"),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const kind = args.kind as LifeLinkIdKind;
    const lifeLinkId = await backfillLifeLinkIdsForUser(ctx, user._id, kind);
    await audit(ctx, {
      actor: user,
      action: "account.lifelink_id_backfilled",
      entityType: "user",
      entityId: String(user._id),
      detail: `LifeLink ID ${lifeLinkId} assigned (${kind}) for account that did not have one.`,
    });
    return { lifeLinkId };
  },
});

export const publicOrganizations = query({
  args: {
    type: v.optional(orgTypeValidator),
    city: v.optional(v.string()),
    scope: v.optional(
      v.union(v.literal("city"), v.literal("state"), v.literal("country")),
    ),
  },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("organizations").collect();
    const scope = args.scope ?? "city";
    const allowedCities = (() => {
      if (scope === "country" || !args.city) return null;
      if (scope === "state") {
        const cities = citiesInState(stateOfCity(args.city));
        return new Set(cities.length > 0 ? cities : [args.city]);
      }
      return new Set([args.city]);
    })();
    return rows
      .filter((o) => o.status === "verified")
      .filter((o) => (args.type ? o.type === args.type : true))
      .filter((o) => (allowedCities ? allowedCities.has(o.city) : true))
      .map((o) => ({
        _id: o._id,
        orgId: o.orgId,
        type: o.type,
        name: o.name,
        city: o.city,
        area: o.area ?? null,
        phone: o.phone,
        email: o.email,
        verified: o.status === "verified",
        isDemo: o.isDemo ?? false,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});
