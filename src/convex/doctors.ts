import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  audit,
  notifyUser,
  normalizeEmail,
  requireRole,
  requireText,
  requireUser,
  rolesOf,
  verifyImageUpload,
} from "./lib/helpers";
import { requireHospitalAdmin } from "./lib/hospitalAdmin";
import {
  normalizeStaffRole,
  staffAppRole,
  STAFF_ID_CODES,
  STAFF_ROLE_LABELS,
  staffRoleOf,
  type StaffRole,
} from "./lib/staff";
import { staffRoleValidator } from "./validators";
import { resolveAccountByIdentifier } from "./lib/memberIdentity";
import { getDonorProfile } from "./lib/helpers";
import {
  effectiveVerificationStatus,
  normalizeCertificateNumber,
  requiresStaffRegistration,
  validateStaffRegistrationNumber,
} from "../lib/verification";

/**
 * Doctor role.
 *
 * A doctor is never created at sign-up. A hospital adds an existing account by
 * email and member ID, and the doctor ID carries the first three letters of the
 * hospital name. One doctor can work at several hospitals, so there is one row
 * per hospital and `active` marks the current one.
 */

/** First three letters of the hospital name, in capitals. */
function hospitalPrefix(name: string) {
  const letters = name.toUpperCase().replace(/[^A-Z]/g, "");
  return letters.slice(0, 3) || "HOS";
}

export const addDoctor = mutation({
  args: {
    email: v.string(),
    donorId: v.string(),
    /** Defaults to "doctor" so existing callers keep the same behaviour. */
    staffRole: v.optional(staffRoleValidator),
    /** Employee type key for salary rules (built-in role key or custom type). */
    employeeTypeKey: v.optional(v.string()),
    /** MCR (doctor) or KSNC (nurse) registration number. Required for both roles. */
    registrationNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Only an unlocked hospital admin can create doctor and staff IDs.
    const { user, org } = await requireHospitalAdmin(ctx);
    const email = normalizeEmail(args.email);
    const donorId = requireText(args.donorId, "Member ID", 4, 40).toUpperCase();
    const staffRole: StaffRole = normalizeStaffRole(args.staffRole ?? "doctor");
    const needsRegistration = requiresStaffRegistration(staffRole);
    const credential = needsRegistration
      ? validateStaffRegistrationNumber(staffRole, args.registrationNumber)
      : null;
    if (credential && !credential.ok) throw new Error(credential.error);
    const registration = credential && credential.ok ? credential : null;

    const requestedTypeKey = (args.employeeTypeKey ?? "").trim();
    const employeeTypeKey: string | undefined = requestedTypeKey || staffRole;
    let typeName: string | null = null;
    if (employeeTypeKey) {
      const storedType = await ctx.db
        .query("hospitalEmployeeTypes")
        .withIndex("by_org_key", (q) =>
          q.eq("organizationId", org._id).eq("key", employeeTypeKey!),
        )
        .first();
      typeName = storedType?.name ?? null;
      if (!storedType && staffRole === "other") {
        throw new Error("Choose an employee type for this staff member.");
      }
      if (!storedType) {
        // Built-in key that the hospital has not edited yet is fine.
        const builtinNames: Record<string, string> = {
          doctor: "Doctor",
          nurse: "Nurse",
          ward_boy: "Ward boy",
          housekeeping: "Housekeeping",
          ambulance: "Ambulance staff",
          administrative: "Administrative staff",
          technical: "Technical & support staff",
          common: "Common staff",
          other: "Other staff",
        };
        if (!(employeeTypeKey in builtinNames)) {
          throw new Error("That employee type does not exist for this hospital.");
        }
        typeName = builtinNames[employeeTypeKey];
      }
    }
    const label = staffRole === "other" && typeName ? typeName : STAFF_ROLE_LABELS[staffRole];
    const labelLower = label.toLowerCase();
    const doctorUser = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .first();
    if (!doctorUser) {
      throw new Error(
        `No account uses that email. Ask the ${labelLower} to create a LifeLink account first.`,
      );
    }
    // Resolve new geographic Member IDs as well as legacy donor IDs. A Member
    // does not need a blood-donor profile to be added as hospital staff.
    const resolved = await resolveAccountByIdentifier(ctx, donorId);
    const donor = await getDonorProfile(ctx, doctorUser._id);
    if (!resolved) {
      if (!donor || donor.donorId !== donorId) {
        throw new Error("No donor has that LifeLink ID.");
      }
    } else if (resolved.userId !== doctorUser._id) {
      throw new Error("That member ID belongs to a different account.");
    }
    const storedDonorId = donor?.donorId ?? resolved?.memberId ?? donorId;

    const existing = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    if (registration) {
      const allProfiles = await ctx.db.query("doctorProfiles").collect();
      const duplicate = allProfiles.find(
        (row) =>
          staffRoleOf(row) === staffRole &&
          row.userId !== doctorUser._id &&
          normalizeCertificateNumber(row.registrationNumber) === registration.normalized,
      );
      if (duplicate) {
        const code = staffRole === "doctor" ? "MCR" : "KSNC";
        throw new Error(
          `This ${code} registration number is already registered to another ${staffRole === "doctor" ? "doctor" : "nurse"}.`,
        );
      }
    }

    const samePerson = existing.filter((row) => row.userId === doctorUser._id);
    const already = samePerson.find((row) => staffRoleOf(row) === staffRole);
    if (already) return { doctorId: already.doctorId, alreadyAdded: true };
    const otherRole = samePerson[0];
    if (otherRole) {
      throw new Error(
        `${donor?.fullName || doctorUser.name || "This Member"} is already on this hospital's list as a ${STAFF_ROLE_LABELS[staffRoleOf(otherRole)].toLowerCase()}.`,
      );
    }

    const prefix = hospitalPrefix(org.name);
    // Count only this hospital's rows of the same category, so each category numbers its own.
    const sameCategory = existing.filter((row) => staffRoleOf(row) === staffRole).length;
    const doctorId = `${prefix}-${STAFF_ID_CODES[staffRole]}-${String(sameCategory + 1).padStart(4, "0")}`;

    const memberProfile = await ctx.db
      .query("memberProfiles")
      .withIndex("by_user", (q) => q.eq("userId", doctorUser._id))
      .unique();
    const fullName = memberProfile?.fullName || donor?.fullName || doctorUser.name || "Doctor";
    // The first hospital to add a doctor makes that profile active. Adding the
    // same doctor to another hospital must not take over the active workspace.
    const knownProfiles = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", doctorUser._id))
      .collect();
    await ctx.db.insert("doctorProfiles", {
      userId: doctorUser._id,
      doctorId,
      hospitalOrgId: org._id,
      hospitalName: org.name,
      donorId: storedDonorId,
      staffRole,
      employeeTypeKey,
      fullName,
      email,
      registrationNumber: registration?.value,
      verificationStatus: needsRegistration ? "pending" : undefined,
      active: !knownProfiles.some((row) => row.active),
      createdAt: Date.now(),
    });

    // Each staff category gets its own account role. Doctors additionally get
    // the Doctor workspace (and with it, prescribing); other staff land in the
    // staff workspace and never get clinical access.
    const appRole = staffAppRole(staffRole);
    // Pending doctors and nurses get their workspace role only after an
    // administrator approves their council registration number.
    if (appRole && !needsRegistration) {
      const roles = rolesOf(doctorUser).filter((role) => role !== "user");
      if (!roles.includes(appRole)) roles.push(appRole);
      const placeholder = !doctorUser.role || doctorUser.role === "user" || doctorUser.role === "member";
      await ctx.db.patch(doctorUser._id, {
        roles,
        ...(placeholder ? { role: appRole } : {}),
      });
    }

    let noticeTitle: string;
    let noticeBody: string;
    let noticeLink: string | undefined;
    if (needsRegistration) {
      noticeTitle = `Your ${labelLower} application at ${org.name} is pending verification`;
      noticeBody = `Your ${labelLower} ID is ${doctorId}. A LifeLink administrator must approve your ${staffRole === "doctor" ? "MCR" : "KSNC"} registration before you can open your workspace.`;
      noticeLink = undefined;
    } else {
      noticeTitle = `You are now listed as a ${labelLower} at ${org.name}`;
      noticeBody = `Your ${labelLower} ID is ${doctorId}. You can switch to your staff workspace from your account.`;
      noticeLink = "/staff/dashboard";
    }
    await notifyUser(ctx, doctorUser._id, {
      title: noticeTitle,
      body: noticeBody,
      kind: "system",
      link: noticeLink,
    });
    await audit(ctx, {
      actor: user,
      action: staffRole === "doctor" ? "doctor.added" : "staff.added",
      entityType: "doctorProfile",
      entityId: doctorId,
      detail: `${fullName} added as a ${labelLower} with member ID ${storedDonorId}${registration ? ` and registration ${registration.value}; verification pending` : ""}.`,
      organizationId: org._id,
    });
    return { doctorId, alreadyAdded: false };
  },
});

/** The doctors a hospital has added. Hospital staff and admin only. */
export const hospitalDoctors = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalAdmin(ctx);
    const rows = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    const out = [];
    for (const row of rows.sort((a, b) => b.createdAt - a.createdAt)) {
      const account = await ctx.db.get(row.userId);
      const photoId = row.photoStorageId ?? account?.avatarStorageId;
      out.push({
        _id: row._id,
        doctorId: row.doctorId,
        staffRole: staffRoleOf(row),
        fullName: row.fullName,
        email: row.email,
        donorId: row.donorId,
        createdAt: row.createdAt,
        specialty: row.specialty ?? null,
        experienceYears: row.experienceYears ?? null,
        achievements: row.achievements ?? null,
        operationsCount: row.operationsCount ?? null,
        phone: row.phone ?? null,
        dateOfBirth: row.dateOfBirth ?? null,
        annualSalary: row.annualSalary ?? null,
        employeeTypeKey: row.employeeTypeKey ?? null,
        publicVisible: row.publicVisible !== false,
        qualification: row.qualification ?? null,
        registrationNumber: row.registrationNumber ?? null,
        verificationStatus: effectiveVerificationStatus(row),
        rejectionReason: row.rejectionReason ?? null,
        department: row.department ?? null,
        consultationTimings: row.consultationTimings ?? null,
        shiftTimings: row.shiftTimings ?? null,
        employmentType: row.employmentType ?? null,
        joiningDate: row.joiningDate ?? null,
        availabilityStatus: row.availabilityStatus ?? null,
        designation: row.designation ?? null,
        staffCategory: row.staffCategory ?? null,
        jobRole: row.jobRole ?? null,
        gender: row.gender ?? null,
        shift: row.shift ?? null,
        attendanceStatus: row.attendanceStatus ?? null,
        leaveStatus: row.leaveStatus ?? null,
        photoUrl: photoId ? await ctx.storage.getUrl(photoId) : null,
      });
    }
    return out;
  },
});

/** Hospital sets the public-facing details of one of its doctors. */
export const updateDoctorDetails = mutation({
  args: {
    doctorProfileId: v.id("doctorProfiles"),
    specialty: v.optional(v.string()),
    experienceYears: v.optional(v.number()),
    achievements: v.optional(v.string()),
    operationsCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const row = await ctx.db.get(args.doctorProfileId);
    if (!row || row.hospitalOrgId !== org._id) {
      throw new Error("That doctor is not on this hospital's list.");
    }
    const patch: Record<string, unknown> = {};
    if (args.specialty !== undefined) {
      const specialty = args.specialty.trim().slice(0, 60);
      patch.specialty = specialty || undefined;
    }
    if (args.experienceYears !== undefined) {
      if (!Number.isFinite(args.experienceYears) || args.experienceYears < 0 || args.experienceYears > 80) {
        throw new Error("Experience must be between 0 and 80 years.");
      }
      patch.experienceYears = Math.round(args.experienceYears);
    }
    if (args.operationsCount !== undefined) {
      if (!Number.isFinite(args.operationsCount) || args.operationsCount < 0 || args.operationsCount > 100000) {
        throw new Error("Operations must be between 0 and 100000.");
      }
      patch.operationsCount = Math.round(args.operationsCount);
    }
    if (args.achievements !== undefined) {
      patch.achievements = args.achievements.trim().slice(0, 600) || undefined;
    }
    await ctx.db.patch(row._id, patch);
    await audit(ctx, {
      actor: user,
      action: "doctor.profile_updated",
      entityType: "doctorProfile",
      entityId: row.doctorId,
      detail: `Hospital updated public details for ${row.fullName}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/** Hospital uploads a profile photo for one of its doctors. */
export const setDoctorPhoto = mutation({
  args: { doctorProfileId: v.id("doctorProfiles"), storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalAdmin(ctx);
    const row = await ctx.db.get(args.doctorProfileId);
    if (!row || row.hospitalOrgId !== org._id) {
      throw new Error("That doctor is not on this hospital's list.");
    }
    const { url } = await verifyImageUpload(ctx, args.storageId);
    await ctx.db.patch(row._id, { photoStorageId: args.storageId });
    return { ok: true, url };
  },
});

function groupDoctorTypes(doctors: Array<{ specialty?: string | null }>) {
  const map = new Map<string, number>();
  for (const doctor of doctors) {
    const type = (doctor.specialty ?? "").trim() || "Duty doctor";
    map.set(type, (map.get(type) ?? 0) + 1);
  }
  return Array.from(map, ([type, count]) => ({ type, count })).sort(
    (a, b) => b.count - a.count || a.type.localeCompare(b.type),
  );
}

/** Public profile of one verified hospital and all its doctors, for donors. */
export const publicHospitalProfile = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.type !== "hospital" || org.status !== "verified") return null;
    const settings = await ctx.db
      .query("hospitalPublicSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    if (settings && settings.listed === false) return null;
    // Donors only see doctors the hospital has not hidden. Other staff stay internal.
    const rows = (
      await ctx.db
        .query("doctorProfiles")
        .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
        .collect()
    ).filter(
      (row) =>
        staffRoleOf(row) === "doctor" &&
        row.publicVisible !== false &&
        effectiveVerificationStatus(row) === "approved",
    );
    const doctors = [];
    for (const row of rows.sort((a, b) => a.fullName.localeCompare(b.fullName))) {
      const account = await ctx.db.get(row.userId);
      const photoId = row.photoStorageId ?? account?.avatarStorageId;
      doctors.push({
        _id: row._id,
        doctorId: row.doctorId,
        fullName: row.fullName,
        specialty: row.specialty ?? null,
        experienceYears: row.experienceYears ?? null,
        achievements: row.achievements ?? null,
        operationsCount: row.operationsCount ?? null,
        photoUrl: photoId ? await ctx.storage.getUrl(photoId) : null,
      });
    }
    const showDoctors = settings?.showDoctors !== false;
    const showBeds = settings?.showBeds !== false;
    return {
      _id: org._id,
      name: org.name,
      city: org.city,
      area: org.area ?? null,
      address: settings?.showAddress === false ? null : org.address,
      phone: settings?.showPhone === false ? null : org.phone,
      photoUrl: org.photoStorageId ? await ctx.storage.getUrl(org.photoStorageId) : null,
      description: settings?.description ?? null,
      departments: org.departments ?? [],
      beds: showBeds ? (org.beds ?? null) : null,
      doctorTypes: showDoctors ? groupDoctorTypes(doctors) : [],
      doctorCount: doctors.length,
      doctors: showDoctors ? doctors : [],
    };
  },
});

/**
 * Plain-language condition keywords mapped to doctor type stems. Used by the
 * donor "care finder" chat to match a symptom to hospitals and doctors.
 */
const CONDITION_STEMS: { keywords: string[]; stems: string[] }[] = [
  { keywords: ["heart", "chest pain", "cardiac", "blood pressure", "palpitation", "bp"], stems: ["cardi", "heart"] },
  { keywords: ["bone", "fracture", "joint", "knee", "spine", "back pain", "ortho", "hip"], stems: ["ortho", "bone", "joint", "spine"] },
  { keywords: ["brain", "headache", "migraine", "stroke", "seizure", "neuro", "memory"], stems: ["neuro", "brain"] },
  { keywords: ["skin", "rash", "acne", "eczema", "allergy", "itch"], stems: ["dermat", "skin"] },
  { keywords: ["child", "baby", "infant", "kid", "pediatric", "newborn"], stems: ["paediat", "pediat", "child"] },
  { keywords: ["pregnancy", "pregnant", "gyn", "women", "period", "delivery", "maternity", "obg"], stems: ["gynaec", "gynec", "obg", "obstetric", "maternity"] },
  { keywords: ["cancer", "tumor", "tumour", "oncology", "chemo"], stems: ["onco", "cancer"] },
  { keywords: ["eye", "vision", "cataract", "retina", "spectacle"], stems: ["ophthal", "eye"] },
  { keywords: ["ear", "nose", "throat", "tonsil", "sinus", "hearing"], stems: ["ent", "otolaryng", "ear", "throat"] },
  { keywords: ["stomach", "gastric", "ulcer", "liver", "digestive", "acidity", "gut"], stems: ["gastro", "stomach", "liver"] },
  { keywords: ["kidney", "urine", "renal", "urinary", "prostate"], stems: ["nephro", "urolog", "kidney"] },
  { keywords: ["lung", "breath", "asthma", "cough", "respiratory", "tb"], stems: ["pulmo", "respir", "chest", "lung"] },
  { keywords: ["diabetes", "sugar", "thyroid", "hormone", "obesity"], stems: ["endocrin", "diabet", "thyroid"] },
  { keywords: ["teeth", "tooth", "dental", "gum"], stems: ["dent", "tooth", "dental"] },
  { keywords: ["fever", "cold", "flu", "infection", "vomit", "diarrhea", "general"], stems: ["general", "physician", "medicine"] },
  { keywords: ["injury", "accident", "emergency", "trauma", "wound", "burn"], stems: ["emergency", "trauma", "surgeon", "surgery"] },
  { keywords: ["mental", "depression", "anxiety", "stress", "sleep", "counsel"], stems: ["psych", "mental"] },
  { keywords: ["fracture", "surgery", "operation", "appendix", "hernia"], stems: ["surgeon", "surgery"] },
];

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "have", "this", "that", "what", "which", "who", "how",
  "hospital", "hospitals", "doctor", "doctors", "best", "good", "near", "nearby", "need", "want",
  "please", "suggest", "recommend", "should", "where", "there", "about", "your", "you",
]);

function normalizeText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Donor "care finder": matches a symptom or condition phrase to verified
 * hospitals and their doctors. Data comes only from what hospitals entered on
 * their dashboard.
 */
export const recommendCare = query({
  args: { query: v.string() },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const raw = normalizeText(args.query);
    if (raw.length < 2) return { matchedTerms: [] as string[], hospitals: [] };
    const words = raw.split(" ").filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

    const stems: string[] = [];
    const matchedTerms: string[] = [];
    for (const group of CONDITION_STEMS) {
      if (group.keywords.some((keyword) => raw.includes(keyword))) {
        stems.push(...group.stems);
        matchedTerms.push(group.keywords[0]);
      }
    }
    const targets = Array.from(new Set([...stems, ...words.filter((w) => w.length >= 4)]));
    if (targets.length === 0) return { matchedTerms: [] as string[], hospitals: [] };

    const publicSettings = await ctx.db.query("hospitalPublicSettings").collect();
    const settingsByOrg = new Map(
      publicSettings.map((row) => [String(row.organizationId), row]),
    );
    const orgs = (await ctx.db.query("organizations").collect()).filter(
      (o) =>
        o.type === "hospital" &&
        o.status === "verified" &&
        settingsByOrg.get(String(o._id))?.listed !== false,
    );
    const hits = (text: string) => {
      const lower = text.toLowerCase();
      return targets.reduce((total, target) => (lower.includes(target) ? total + 1 : total), 0);
    };

    const hospitals = [];
    for (const org of orgs) {
      // Donors only see doctors the hospital has not hidden.
      const settings = settingsByOrg.get(String(org._id));
      const rows = (
        await ctx.db
          .query("doctorProfiles")
          .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
          .collect()
      ).filter(
        (row) =>
          staffRoleOf(row) === "doctor" &&
          row.publicVisible !== false &&
          effectiveVerificationStatus(row) === "approved",
      );
      const deptText = (org.departments ?? []).join(" ");
      const nameHits = hits(org.name + " " + org.city + " " + (org.area ?? ""));
      const departmentHits = hits(deptText);

      const doctors = [];
      let doctorHits = 0;
      for (const row of rows) {
        const rowHits = hits(`${row.specialty ?? ""} ${row.achievements ?? ""} ${row.fullName}`);
        doctorHits += rowHits;
        const account = await ctx.db.get(row.userId);
        const photoId = row.photoStorageId ?? account?.avatarStorageId;
        doctors.push({
          _id: row._id,
          doctorId: row.doctorId,
          fullName: row.fullName,
          specialty: row.specialty ?? null,
          experienceYears: row.experienceYears ?? null,
          achievements: row.achievements ?? null,
          operationsCount: row.operationsCount ?? null,
          photoUrl: photoId ? await ctx.storage.getUrl(photoId) : null,
          match: rowHits > 0,
        });
      }
      const score = departmentHits * 2 + doctorHits + nameHits * 2;
      if (score <= 0) continue;
      doctors.sort((a, b) => Number(b.match) - Number(a.match) || a.fullName.localeCompare(b.fullName));
      const showDoctors = settings?.showDoctors !== false;
      const showBeds = settings?.showBeds !== false;
      hospitals.push({
        _id: org._id,
        name: org.name,
        city: org.city,
        area: org.area ?? null,
        phone: settings?.showPhone === false ? null : org.phone,
        photoUrl: org.photoStorageId ? await ctx.storage.getUrl(org.photoStorageId) : null,
        description: settings?.description ?? null,
        departments: org.departments ?? [],
        beds: showBeds ? (org.beds ?? null) : null,
        doctorTypes: showDoctors ? groupDoctorTypes(doctors) : [],
        doctorCount: rows.length,
        score,
        doctors: showDoctors ? doctors.slice(0, 8) : [],
      });
    }
    hospitals.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return {
      matchedTerms: Array.from(new Set(matchedTerms)),
      hospitals: hospitals.slice(0, 6),
    };
  },
});

/** The signed-in doctor's hospitals, with the active one first. */
export const myDoctors = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["doctor"]);
    const rows = (
      await ctx.db
        .query("doctorProfiles")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    ).filter(
      (row) =>
        staffRoleOf(row) === "doctor" && effectiveVerificationStatus(row) === "approved",
    );
    const sorted = rows.sort(
      (a, b) => b.createdAt - a.createdAt || a.doctorId.localeCompare(b.doctorId),
    );
    const active = sorted.find((row) => row.active) ?? sorted[0] ?? null;
    return {
      activeDoctorId: active?.doctorId ?? null,
      hospitals: sorted.map((row) => ({
        _id: row._id,
        doctorId: row.doctorId,
        hospitalName: row.hospitalName,
        donorId: row.donorId,
        active: row.active,
      })),
    };
  },
});

/** Choose which hospital the doctor is working in now. */
export const switchHospital = mutation({
  args: { doctorProfileId: v.id("doctorProfiles") },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["doctor"]);
    const target = await ctx.db.get(args.doctorProfileId);
    if (!target || target.userId !== user._id) {
      throw new Error("That doctor profile is not on this account.");
    }
    if (effectiveVerificationStatus(target) !== "approved") {
      throw new Error("This doctor profile is awaiting administrator verification.");
    }
    const rows = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    for (const row of rows) {
      await ctx.db.patch(row._id, { active: row._id === target._id });
    }
    await audit(ctx, {
      actor: user,
      action: "doctor.hospital_switched",
      entityType: "doctorProfile",
      entityId: target.doctorId,
      detail: `Doctor now works at ${target.hospitalName}.`,
      organizationId: target.hospitalOrgId,
    });
    return { doctorId: target.doctorId, hospitalName: target.hospitalName };
  },
});
