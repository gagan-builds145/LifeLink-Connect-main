import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import {
  audit,
  notifyUser,
  requireAdmin,
  roleOf,
  rolesOf,
} from "./lib/helpers";
import { staffAppRole, STAFF_ROLE_LABELS, staffRoleOf, type StaffRole } from "./lib/staff";
import {
  effectiveVerificationStatus,
  normalizeCertificateNumber,
  validateStaffRegistrationNumber,
  type VerificationStatus,
} from "../lib/verification";

const verificationFilterValidator = v.optional(
  v.union(
    v.literal("all"),
    v.literal("pending"),
    v.literal("approved"),
    v.literal("rejected"),
  ),
);

const hospitalFilterValidator = v.optional(
  v.union(
    v.literal("all"),
    v.literal("pending"),
    v.literal("verified"),
    v.literal("rejected"),
    v.literal("suspended"),
  ),
);

const memberStatusValidator = v.optional(
  v.union(v.literal("all"), v.literal("active"), v.literal("suspended")),
);

function cleanSearch(value: string | undefined) {
  return (value ?? "").trim().toLowerCase();
}

function cleanReason(value: string | undefined) {
  return (value ?? "").trim();
}

/* ------------------------------------------------------------------ *
 * Verification overview
 * ------------------------------------------------------------------ */

export const verificationCounts = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [orgs, staff] = await Promise.all([
      ctx.db.query("organizations").collect(),
      ctx.db.query("doctorProfiles").collect(),
    ]);
    const hospitals = orgs.filter((org) => org.type === "hospital");
    const doctors = staff.filter((row) => staffRoleOf(row) === "doctor");
    const nurses = staff.filter((row) => staffRoleOf(row) === "nurse");
    const countStatus = (rows: Array<{ verificationStatus?: VerificationStatus }>, status: VerificationStatus) =>
      rows.filter((row) => effectiveVerificationStatus(row) === status).length;
    const pendingHospitals = hospitals.filter((org) => org.status === "pending").length;
    const pendingDoctors = countStatus(doctors, "pending");
    const pendingNurses = countStatus(nurses, "pending");
    return {
      pendingHospitals,
      pendingDoctors,
      pendingNurses,
      pendingTotal: pendingHospitals + pendingDoctors + pendingNurses,
      rejectedHospitals: hospitals.filter((org) => org.status === "rejected").length,
      rejectedDoctors: countStatus(doctors, "rejected"),
      rejectedNurses: countStatus(nurses, "rejected"),
    };
  },
});

/* ------------------------------------------------------------------ *
 * Hospital verification
 * ------------------------------------------------------------------ */

export const listHospitals = query({
  args: {
    search: v.optional(v.string()),
    status: hospitalFilterValidator,
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const term = cleanSearch(args.search);
    const statusFilter = args.status ?? "all";
    const rows = await ctx.db.query("organizations").collect();
    const out = [];
    for (const org of rows) {
      if (org.type !== "hospital") continue;
      if (statusFilter !== "all" && org.status !== statusFilter) continue;
      if (term) {
        const haystack = [
          org.name,
          org.orgId,
          org.kpmeNumber ?? "",
          org.city,
          org.state ?? "",
          org.email,
          org.phone,
          org.contactPerson,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) continue;
      }
      const reviewer = org.reviewedByUserId ? await ctx.db.get(org.reviewedByUserId) : null;
      out.push({
        _id: org._id,
        orgId: org.orgId,
        name: org.name,
        type: org.type,
        contactPerson: org.contactPerson,
        phone: org.phone,
        email: org.email,
        address: org.address,
        city: org.city,
        state: org.state ?? null,
        pincode: org.pincode ?? null,
        kpmeNumber: org.kpmeNumber ?? null,
        status: org.status,
        rejectionReason: org.rejectionReason ?? null,
        reviewedAt: org.reviewedAt ?? null,
        reviewedBy: reviewer?.name ?? reviewer?.email ?? null,
        verifiedAt: org.verifiedAt ?? null,
        createdAt: org.createdAt,
      });
    }
    // Pending applications are shown first so administrators can act on them.
    const rank: Record<string, number> = { pending: 0, rejected: 1, suspended: 2, verified: 3 };
    return out.sort(
      (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.createdAt - a.createdAt,
    );
  },
});

export const reviewHospital = mutation({
  args: {
    organizationId: v.id("organizations"),
    decision: v.union(v.literal("approve"), v.literal("reject")),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const org = await ctx.db.get(args.organizationId);
    if (!org || org.type !== "hospital") {
      throw new Error("That hospital registration was not found.");
    }
    const now = Date.now();
    const reviewerLabel = admin.email ?? admin.name ?? String(admin._id);

    if (args.decision === "reject") {
      const reason = cleanReason(args.reason);
      if (reason.length < 3) {
        throw new Error("Enter a rejection reason (at least 3 characters).");
      }
      if (reason.length > 500) {
        throw new Error("The rejection reason must be under 500 characters.");
      }
      await ctx.db.patch(org._id, {
        status: "rejected",
        rejectionReason: reason,
        verifiedAt: undefined,
        verifiedBy: undefined,
        reviewedByUserId: admin._id,
        reviewedAt: now,
        updatedAt: now,
      });
      if (org.createdByUserId) {
        await notifyUser(ctx, org.createdByUserId, {
          title: "Hospital registration rejected",
          body: `${org.name} (${org.orgId}) was rejected. Reason: ${reason}`,
          kind: "system",
        });
      }
      await audit(ctx, {
        actor: admin,
        action: "hospital.verification_rejected",
        entityType: "organization",
        entityId: org.orgId,
        detail: `Rejected hospital ${org.name}; reason: ${reason}`,
        organizationId: org._id,
      });
      return { ok: true as const, status: "rejected" as const };
    }

    await ctx.db.patch(org._id, {
      status: "verified",
      verifiedAt: now,
      verifiedBy: reviewerLabel,
      rejectionReason: undefined,
      reviewedByUserId: admin._id,
      reviewedAt: now,
      updatedAt: now,
    });
    if (org.createdByUserId) {
      await notifyUser(ctx, org.createdByUserId, {
        title: "Hospital registration approved",
        body: `${org.name} (${org.orgId}) is now verified on LifeLink. The hospital workspace and department dashboards are available.`,
        kind: "system",
        link: "/hospital/command-center",
      });
    }
    await audit(ctx, {
      actor: admin,
      action: "hospital.verification_approved",
      entityType: "organization",
      entityId: org.orgId,
      detail: `Approved hospital ${org.name}${org.kpmeNumber ? ` with KPME ${org.kpmeNumber}` : ""}.`,
      organizationId: org._id,
    });
    return { ok: true as const, status: "verified" as const };
  },
});

/* ------------------------------------------------------------------ *
 * Doctor and nurse verification
 * ------------------------------------------------------------------ */

export const listStaffApplications = query({
  args: {
    role: v.union(v.literal("doctor"), v.literal("nurse")),
    search: v.optional(v.string()),
    status: verificationFilterValidator,
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const term = cleanSearch(args.search);
    const statusFilter = args.status ?? "all";
    const rows = await ctx.db.query("doctorProfiles").collect();
    const out = [];
    for (const row of rows) {
      if (staffRoleOf(row) !== args.role) continue;
      const status = effectiveVerificationStatus(row);
      if (statusFilter !== "all" && status !== statusFilter) continue;
      if (term) {
        const haystack = [
          row.fullName,
          row.doctorId,
          row.email,
          row.donorId,
          row.registrationNumber ?? "",
          row.hospitalName,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) continue;
      }
      const reviewer = row.reviewedByUserId ? await ctx.db.get(row.reviewedByUserId) : null;
      const hospital = await ctx.db.get(row.hospitalOrgId);
      out.push({
        _id: row._id,
        doctorId: row.doctorId,
        staffRole: args.role,
        fullName: row.fullName,
        email: row.email,
        donorId: row.donorId,
        registrationNumber: row.registrationNumber ?? null,
        qualification: row.qualification ?? null,
        specialty: row.specialty ?? null,
        department: row.department ?? null,
        hospitalOrgId: row.hospitalOrgId,
        hospitalName: row.hospitalName,
        hospitalStatus: hospital?.status ?? null,
        verificationStatus: status,
        rejectionReason: row.rejectionReason ?? null,
        reviewedAt: row.reviewedAt ?? null,
        reviewedBy: reviewer?.name ?? reviewer?.email ?? null,
        createdAt: row.createdAt,
      });
    }
    const rank: Record<string, number> = { pending: 0, rejected: 1, approved: 2 };
    return out.sort(
      (a, b) =>
        (rank[a.verificationStatus] ?? 9) - (rank[b.verificationStatus] ?? 9) ||
        b.createdAt - a.createdAt,
    );
  },
});

export const reviewStaffApplication = mutation({
  args: {
    doctorProfileId: v.id("doctorProfiles"),
    decision: v.union(v.literal("approve"), v.literal("reject")),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const row = await ctx.db.get(args.doctorProfileId);
    if (!row) throw new Error("That staff application was not found.");
    const role = staffRoleOf(row);
    if (role !== "doctor" && role !== "nurse") {
      throw new Error("Only doctor and nurse registrations require verification.");
    }
    const code = role === "doctor" ? "MCR" : "KSNC";
    const label = STAFF_ROLE_LABELS[role as StaffRole] ?? role;
    const staffUser = await ctx.db.get(row.userId);
    if (!staffUser) throw new Error("The staff account for this application was not found.");
    const now = Date.now();

    if (args.decision === "reject") {
      const reason = cleanReason(args.reason);
      if (reason.length < 3) {
        throw new Error("Enter a rejection reason (at least 3 characters).");
      }
      if (reason.length > 500) {
        throw new Error("The rejection reason must be under 500 characters.");
      }
      await ctx.db.patch(row._id, {
        verificationStatus: "rejected",
        rejectionReason: reason,
        reviewedByUserId: admin._id,
        reviewedAt: now,
      });

      // Remove the workspace role only when this account has no other
      // approved profile for the same clinical role.
      const appRole = staffAppRole(role);
      if (appRole) {
        const profiles = await ctx.db
          .query("doctorProfiles")
          .withIndex("by_user", (q) => q.eq("userId", staffUser._id))
          .collect();
        const hasOtherApproved = profiles.some(
          (profile) =>
            profile._id !== row._id &&
            staffRoleOf(profile) === role &&
            effectiveVerificationStatus(profile) === "approved",
        );
        if (!hasOtherApproved) {
          const roles = rolesOf(staffUser).filter(
            (granted) => granted !== appRole && granted !== "user",
          );
          const activeRole = roleOf(staffUser);
          const nextActive =
            activeRole === appRole
              ? (roles.find((granted) => granted !== "member") ?? roles[0] ?? "member")
              : activeRole;
          await ctx.db.patch(staffUser._id, {
            roles,
            role: nextActive,
          });
        }
      }

      await notifyUser(ctx, staffUser._id, {
        title: `${label} registration rejected`,
        body: `Your ${label.toLowerCase()} application (${row.doctorId}) at ${row.hospitalName} was rejected. Reason: ${reason}`,
        kind: "system",
      });
      await audit(ctx, {
        actor: admin,
        action: `${role}.verification_rejected`,
        entityType: "doctorProfile",
        entityId: row.doctorId,
        detail: `Rejected ${label.toLowerCase()} ${row.fullName} (${row.doctorId}) at ${row.hospitalName}; reason: ${reason}`,
        organizationId: row.hospitalOrgId,
      });
      return { ok: true as const, status: "rejected" as const };
    }

    const credential = validateStaffRegistrationNumber(role, row.registrationNumber);
    if (!credential.ok) {
      throw new Error(`This application has no valid ${code} registration number: ${credential.error}`);
    }
    const allProfiles = await ctx.db.query("doctorProfiles").collect();
    const duplicate = allProfiles.find(
      (profile) =>
        profile._id !== row._id &&
        profile.userId !== row.userId &&
        staffRoleOf(profile) === role &&
        normalizeCertificateNumber(profile.registrationNumber) === credential.normalized,
    );
    if (duplicate) {
      throw new Error(`This ${code} registration number is already registered to another ${role}.`);
    }

    await ctx.db.patch(row._id, {
      verificationStatus: "approved",
      rejectionReason: undefined,
      reviewedByUserId: admin._id,
      reviewedAt: now,
    });

    const appRole = staffAppRole(role);
    if (appRole) {
      const roles = rolesOf(staffUser).filter((granted) => granted !== "user");
      if (!roles.includes(appRole)) roles.push(appRole);
      const placeholder = !staffUser.role || staffUser.role === "user" || staffUser.role === "member";
      await ctx.db.patch(staffUser._id, {
        roles,
        ...(placeholder ? { role: appRole } : {}),
      });
    }

    await notifyUser(ctx, staffUser._id, {
      title: `${label} registration approved`,
      body:
        role === "doctor"
          ? `Your ${code} registration was approved. You can now open the Doctor workspace for ${row.hospitalName}.`
          : `Your ${code} registration was approved. You can now open the Staff workspace for ${row.hospitalName}.`,
      kind: "system",
      link: role === "doctor" ? "/doctor/dashboard" : "/staff/dashboard",
    });
    await audit(ctx, {
      actor: admin,
      action: `${role}.verification_approved`,
      entityType: "doctorProfile",
      entityId: row.doctorId,
      detail: `Approved ${label.toLowerCase()} ${row.fullName} (${row.doctorId}) at ${row.hospitalName}; ${code} ${credential.value}.`,
      organizationId: row.hospitalOrgId,
    });
    return { ok: true as const, status: "approved" as const };
  },
});

/* ------------------------------------------------------------------ *
 * Member management
 * ------------------------------------------------------------------ */

function isMemberLike(user: Doc<"users">, hasMemberRecord: boolean) {
  if (hasMemberRecord) return true;
  const roles = rolesOf(user) as string[];
  return roles.some((role) =>
    (["community", "donor", "member", "user", "requestor", "guardian"] as string[]).includes(role),
  );
}

export const listMembers = query({
  args: {
    search: v.optional(v.string()),
    status: memberStatusValidator,
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const term = cleanSearch(args.search);
    const statusFilter = args.status ?? "all";
    const [users, memberIds, memberProfiles, donorProfiles, credentials, lifeLinkIds] =
      await Promise.all([
        ctx.db.query("users").collect(),
        ctx.db.query("memberIds").collect(),
        ctx.db.query("memberProfiles").collect(),
        ctx.db.query("donorProfiles").collect(),
        ctx.db.query("memberCredentials").collect(),
        ctx.db.query("lifeLinkIds").collect(),
      ]);

    const memberIdByUser = new Map(memberIds.map((row) => [String(row.userId), row]));
    const profileByUser = new Map(memberProfiles.map((row) => [String(row.userId), row]));
    const donorByUser = new Map(donorProfiles.map((row) => [String(row.userId), row]));
    const credentialByUser = new Set(credentials.map((row) => String(row.userId)));
    const lifeLinkByUser = new Map(lifeLinkIds.map((row) => [String(row.userId), row]));

    const base = [];
    for (const user of users) {
      if ((rolesOf(user) as string[]).includes("admin")) continue;
      const memberRow = memberIdByUser.get(String(user._id));
      const profile = profileByUser.get(String(user._id));
      const donor = donorByUser.get(String(user._id));
      const lifeLink = lifeLinkByUser.get(String(user._id));
      const hasRecord = Boolean(memberRow || profile || donor);
      if (!isMemberLike(user, hasRecord)) continue;

      const memberId =
        memberRow?.memberId ??
        donor?.donorId ??
        (lifeLink && lifeLink.lifeLinkId.startsWith("LL-D-") ? lifeLink.lifeLinkId : null);
      const fullName = profile?.fullName ?? donor?.fullName ?? user.name ?? "Unnamed member";
      const email = user.email ?? donor?.email ?? null;
      const phone = profile?.phone ?? donor?.phone ?? user.phone ?? null;
      const createdAt =
        memberRow?.createdAt ?? profile?.createdAt ?? user.createdAt ?? donor?.createdAt ?? null;

      base.push({
        userId: user._id,
        memberId,
        fullName,
        email,
        phone,
        city: user.city ?? donor?.city ?? null,
        state: profile?.state ?? null,
        district: profile?.district ?? null,
        status: user.suspended ? "suspended" : "active",
        createdAt,
        hasPassword: credentialByUser.has(String(user._id)),
        hasAvatar: Boolean(user.avatarStorageId),
        roles: rolesOf(user) as string[],
        activeRole: roleOf(user) as string,
        aadhaarLast4: profile?.aadhaarLast4 ?? null,
        donorId: donor?.donorId ?? null,
      });
    }

    const countBy = (values: Array<string | null | undefined>) => {
      const counts = new Map<string, number>();
      for (const value of values) {
        const key = (value ?? "").trim().toLowerCase();
        if (!key) continue;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      return counts;
    };
    const phoneCounts = countBy(base.map((row) => row.phone?.replace(/\D/g, "")));
    const emailCounts = countBy(base.map((row) => row.email));
    const aadhaarCounts = countBy(base.map((row) => row.aadhaarLast4));
    const memberIdCounts = countBy(base.map((row) => row.memberId));

    const rows = base.map((row) => {
      const phoneKey = (row.phone ?? "").replace(/\D/g, "");
      const emailKey = (row.email ?? "").trim().toLowerCase();
      const aadhaarKey = (row.aadhaarLast4 ?? "").trim().toLowerCase();
      const memberIdKey = (row.memberId ?? "").trim().toLowerCase();
      const flags: string[] = [];
      if (phoneKey && (phoneCounts.get(phoneKey) ?? 0) > 1) {
        flags.push("Phone number is shared by another account");
      }
      if (emailKey && (emailCounts.get(emailKey) ?? 0) > 1) {
        flags.push("Email is shared by another account");
      }
      if (aadhaarKey && (aadhaarCounts.get(aadhaarKey) ?? 0) > 1) {
        flags.push("Aadhaar last 4 digits match another account");
      }
      if (memberIdKey && (memberIdCounts.get(memberIdKey) ?? 0) > 1) {
        flags.push("Member ID appears on more than one account");
      }
      return {
        userId: row.userId,
        memberId: row.memberId,
        fullName: row.fullName,
        email: row.email,
        phone: row.phone,
        city: row.city,
        state: row.state,
        district: row.district,
        status: row.status as "active" | "suspended",
        createdAt: row.createdAt,
        hasPassword: row.hasPassword,
        hasAvatar: row.hasAvatar,
        roles: row.roles,
        activeRole: row.activeRole,
        donorId: row.donorId,
        suspicious: flags.length > 0,
        flags,
      };
    });

    return rows
      .filter((row) => (statusFilter === "all" ? true : row.status === statusFilter))
      .filter((row) => {
        if (!term) return true;
        const haystack = [
          row.memberId ?? "",
          row.fullName,
          row.email ?? "",
          row.phone ?? "",
          row.city ?? "",
          row.district ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(term);
      })
      .sort(
        (a, b) =>
          Number(b.suspicious) - Number(a.suspicious) ||
          (b.createdAt ?? 0) - (a.createdAt ?? 0),
      );
  },
});

export const setMemberActive = mutation({
  args: {
    userId: v.id("users"),
    active: v.boolean(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("That member account was not found.");
    const targetRoles = rolesOf(target) as string[];
    if (targetRoles.includes("admin")) {
      throw new Error("Administrator accounts cannot be activated or deactivated here.");
    }
    const [memberRow, profile, donor] = await Promise.all([
      ctx.db
        .query("memberIds")
        .withIndex("by_user", (q) => q.eq("userId", target._id))
        .unique(),
      ctx.db
        .query("memberProfiles")
        .withIndex("by_user", (q) => q.eq("userId", target._id))
        .unique(),
      ctx.db
        .query("donorProfiles")
        .withIndex("by_user", (q) => q.eq("userId", target._id))
        .unique(),
    ]);
    if (!isMemberLike(target, Boolean(memberRow || profile || donor))) {
      throw new Error("That account is not a member account.");
    }
    const reason = cleanReason(args.reason);
    if (!args.active && reason.length > 500) {
      throw new Error("The reason must be under 500 characters.");
    }
    const wasActive = !target.suspended;
    if (wasActive !== args.active) {
      await ctx.db.patch(target._id, { suspended: args.active ? false : true });
    }
    await audit(ctx, {
      actor: admin,
      action: args.active ? "member.activated" : "member.deactivated",
      entityType: "user",
      entityId: memberRow?.memberId ?? donor?.donorId ?? String(target._id),
      detail: `${target.name ?? target.email ?? "Member"} (${memberRow?.memberId ?? donor?.donorId ?? String(target._id)}) ${
        args.active ? "activated" : "deactivated"
      }${reason ? `; reason: ${reason}` : ""}. No records were deleted and the Member ID was not changed.`,
    });
    return { ok: true as const, active: args.active };
  },
});

