import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit, requireUser } from "./lib/helpers";
import {
  daysInclusive,
  istNowParts,
  requireHospitalPayrollAccess,
  validYmd,
} from "./lib/hospitalAdmin";
import { normalizeStaffRole, staffRoleOf } from "./lib/staff";
import {
  BUILTIN_EMPLOYEE_TYPES,
  findEmployeeType,
  round2,
  salaryBreakdown,
  type PayrollFeatures,
} from "../lib/payroll";
import {
  normalizeCertificateNumber,
  requiresStaffRegistration,
  validateStaffRegistrationNumber,
} from "../lib/verification";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_MS = 86_400_000;

async function featuresForStaff(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  staff: Doc<"doctorProfiles">,
): Promise<PayrollFeatures | null> {
  const key = staff.employeeTypeKey ?? normalizeStaffRole(staff.staffRole);
  const stored = await ctx.db
    .query("hospitalEmployeeTypes")
    .withIndex("by_org_key", (q) =>
      q.eq("organizationId", organizationId).eq("key", key),
    )
    .first();
  if (stored) {
    return {
      key: stored.key,
      name: stored.name,
      pfPercent: stored.pfPercent,
      insurancePercent: stored.insurancePercent,
      otherPercent: stored.otherPercent,
      paidHolidaysPerYear: stored.paidHolidaysPerYear,
      paidLeavesPerYear: stored.paidLeavesPerYear,
      paidLeaveTypes: stored.paidLeaveTypes,
      defaultAnnualSalary: stored.defaultAnnualSalary,
    };
  }
  return (
    findEmployeeType(BUILTIN_EMPLOYEE_TYPES, key) ??
    BUILTIN_EMPLOYEE_TYPES.find((type) => type.key === "other") ??
    null
  );
}

/** Unpaid leave days that fall inside one month (YYYY-MM). */
function unpaidDaysInMonth(
  leaves: Doc<"staffLeaveRequests">[],
  month: string,
): number {
  const [year, monthNumber] = month.split("-").map(Number);
  const monthStart = Date.UTC(year, monthNumber - 1, 1);
  const monthEnd = Date.UTC(year, monthNumber, 1);
  let total = 0;
  for (const leave of leaves) {
    if (leave.unpaidDays <= 0) continue;
    const start = new Date(`${leave.fromDate}T00:00:00Z`).getTime();
    const end = new Date(`${leave.toDate}T00:00:00Z`).getTime();
    const overlapStart = Math.max(start, monthStart);
    const overlapEnd = Math.min(end + DAY_MS, monthEnd);
    if (overlapEnd <= overlapStart) continue;
    const totalDays = Math.round((end - start) / DAY_MS) + 1;
    const overlapDays = Math.round((overlapEnd - overlapStart) / DAY_MS);
    total += (leave.unpaidDays / totalDays) * overlapDays;
  }
  return round2(total);
}

async function leavesForStaff(
  ctx: QueryCtx | MutationCtx,
  staffProfileId: Id<"doctorProfiles">,
) {
  return await ctx.db
    .query("staffLeaveRequests")
    .withIndex("by_staff", (q) => q.eq("staffProfileId", staffProfileId))
    .collect();
}

async function paymentForMonth(
  ctx: QueryCtx | MutationCtx,
  staffProfileId: Id<"doctorProfiles">,
  month: string,
) {
  const rows = await ctx.db
    .query("salaryPayments")
    .withIndex("by_staff", (q) => q.eq("staffProfileId", staffProfileId))
    .collect();
  return rows.find((row) => row.month === month) ?? null;
}

/* ------------------------------------------------------------------ *
 * Staff profile details
 * ------------------------------------------------------------------ */

/** Hospital admin saves the full staff profile (HR, contact and pay details). */
export const updateStaffProfile = mutation({
  args: {
    doctorProfileId: v.id("doctorProfiles"),
    phone: v.optional(v.string()),
    dateOfBirth: v.optional(v.string()),
    experienceYears: v.optional(v.number()),
    operationsCount: v.optional(v.number()),
    specialty: v.optional(v.string()),
    achievements: v.optional(v.string()),
    annualSalary: v.optional(v.number()),
    employeeTypeKey: v.optional(v.string()),
    /** MCR or KSNC registration number; corrected values re-enter review. */
    registrationNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalPayrollAccess(
      ctx,
      "payroll.employee.manage",
      { allowInactivePayroll: true },
    );
    const row = await ctx.db.get(args.doctorProfileId);
    if (!row || row.hospitalOrgId !== org._id) {
      throw new Error("That staff member is not on this hospital's list.");
    }
    const patch: Record<string, unknown> = {};
    if (args.phone !== undefined) {
      const phone = args.phone.trim();
      if (!phone) patch.phone = undefined;
      else {
        if (!/^[+0-9\s-]{7,20}$/.test(phone)) {
          throw new Error("Enter a valid phone number (7 to 20 digits).");
        }
        patch.phone = phone;
      }
    }
    if (args.dateOfBirth !== undefined) {
      const dob = args.dateOfBirth.trim();
      if (!dob) patch.dateOfBirth = undefined;
      else {
        if (!validYmd(dob)) throw new Error("Enter date of birth as YYYY-MM-DD.");
        const today = istNowParts(Date.now()).date;
        if (dob > today) throw new Error("Date of birth cannot be in the future.");
        if (dob < "1900-01-01") throw new Error("Date of birth is too old.");
        patch.dateOfBirth = dob;
      }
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
    if (args.specialty !== undefined) {
      patch.specialty = args.specialty.trim().slice(0, 60) || undefined;
    }
    if (args.achievements !== undefined) {
      patch.achievements = args.achievements.trim().slice(0, 600) || undefined;
    }
    if (args.annualSalary !== undefined) {
      if (!Number.isFinite(args.annualSalary) || args.annualSalary < 0 || args.annualSalary > 100_000_000) {
        throw new Error("Annual salary must be between 0 and 10,00,00,000.");
      }
      patch.annualSalary = args.annualSalary > 0 ? Math.round(args.annualSalary) : undefined;
    }
    if (args.registrationNumber !== undefined) {
      const role = staffRoleOf(row);
      if (!requiresStaffRegistration(role)) {
        throw new Error("Registration numbers apply only to doctors and nurses.");
      }
      const credential = validateStaffRegistrationNumber(role, args.registrationNumber);
      if (!credential.ok) throw new Error(credential.error);
      const allProfiles = await ctx.db.query("doctorProfiles").collect();
      const duplicate = allProfiles.find(
        (profile) =>
          profile._id !== row._id &&
          profile.userId !== row.userId &&
          staffRoleOf(profile) === role &&
          normalizeCertificateNumber(profile.registrationNumber) === credential.normalized,
      );
      if (duplicate) {
        const code = role === "doctor" ? "MCR" : "KSNC";
        throw new Error(
          `This ${code} registration number is already registered to another ${role}.`,
        );
      }
      patch.registrationNumber = credential.value;
      // A corrected application after rejection goes back to the admin queue.
      if (row.verificationStatus === "rejected") {
        patch.verificationStatus = "pending";
        patch.rejectionReason = undefined;
        patch.reviewedAt = undefined;
        patch.reviewedByUserId = undefined;
      }
    }
    if (args.employeeTypeKey !== undefined) {
      const key = args.employeeTypeKey.trim();
      if (!key) {
        patch.employeeTypeKey = undefined;
      } else {
        const stored = await ctx.db
          .query("hospitalEmployeeTypes")
          .withIndex("by_org_key", (q) =>
            q.eq("organizationId", org._id).eq("key", key),
          )
          .first();
        const isBuiltin = BUILTIN_EMPLOYEE_TYPES.some((type) => type.key === key);
        if (!stored && !isBuiltin) {
          throw new Error("That employee type does not exist for this hospital.");
        }
        patch.employeeTypeKey = key;
      }
    }
    await ctx.db.patch(row._id, patch);
    await audit(ctx, {
      actor: user,
      action: "staff.details_updated",
      entityType: "doctorProfile",
      entityId: row.doctorId,
      detail: `Admin updated details for ${row.fullName}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * Leave
 * ------------------------------------------------------------------ */

export const addStaffLeave = mutation({
  args: {
    staffProfileId: v.id("doctorProfiles"),
    leaveType: v.string(),
    fromDate: v.string(),
    toDate: v.string(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalPayrollAccess(
      ctx,
      "payroll.employee.manage",
      { allowInactivePayroll: true },
    );
    const staff = await ctx.db.get(args.staffProfileId);
    if (!staff || staff.hospitalOrgId !== org._id) {
      throw new Error("That staff member is not on this hospital's list.");
    }
    const leaveType = args.leaveType.trim().slice(0, 40);
    if (leaveType.length < 2) throw new Error("Enter the leave type (for example Sick leave).");
    if (!validYmd(args.fromDate) || !validYmd(args.toDate)) {
      throw new Error("Pick valid leave start and end dates.");
    }
    if (args.toDate < args.fromDate) {
      throw new Error("Leave end date cannot be before the start date.");
    }
    const days = daysInclusive(args.fromDate, args.toDate);
    if (days < 1 || days > 90) {
      throw new Error("Leave must be between 1 and 90 days.");
    }
    const year = args.fromDate.slice(0, 4);
    const existing = (await leavesForStaff(ctx, staff._id)).filter(
      (row) => row.fromDate.slice(0, 4) === year,
    );
    const usedPaid = existing.reduce((total, row) => total + row.paidDays, 0);
    const features = await featuresForStaff(ctx, org._id, staff);
    const allowance = features?.paidLeavesPerYear ?? 0;
    const paidNames = features?.paidLeaveTypes ?? [];
    const isPaidType = paidNames.some(
      (name) => name.toLowerCase() === leaveType.toLowerCase(),
    );
    const paidDays = isPaidType ? Math.min(days, Math.max(0, allowance - usedPaid)) : 0;
    const unpaidDays = days - paidDays;
    const reason = args.reason?.trim().slice(0, 300) || undefined;
    await ctx.db.insert("staffLeaveRequests", {
      organizationId: org._id,
      staffProfileId: staff._id,
      staffUserId: staff.userId,
      staffId: staff.doctorId,
      staffName: staff.fullName,
      leaveType,
      fromDate: args.fromDate,
      toDate: args.toDate,
      days,
      paidDays,
      unpaidDays,
      reason,
      createdByUserId: user._id,
      createdAt: Date.now(),
    });
    await audit(ctx, {
      actor: user,
      action: "staff.leave_recorded",
      entityType: "doctorProfile",
      entityId: staff.doctorId,
      detail: `${staff.fullName}: ${leaveType} for ${days} day(s), ${paidDays} paid and ${unpaidDays} unpaid.`,
      organizationId: org._id,
    });
    return {
      days,
      paidDays,
      unpaidDays,
      paidLeft: Math.max(0, allowance - usedPaid - paidDays),
    };
  },
});

export const listStaffLeaves = query({
  args: { staffProfileId: v.optional(v.id("doctorProfiles")) },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalPayrollAccess(ctx, "payroll.employee.view", { allowInactivePayroll: true });
    const rows = args.staffProfileId
      ? await ctx.db
          .query("staffLeaveRequests")
          .withIndex("by_staff", (q) => q.eq("staffProfileId", args.staffProfileId!))
          .collect()
      : await ctx.db
          .query("staffLeaveRequests")
          .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
          .collect();
    return rows
      .filter((row) => row.organizationId === org._id)
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

/* ------------------------------------------------------------------ *
 * Salary calculation and payment
 * ------------------------------------------------------------------ */

export const salaryQuote = query({
  args: { staffProfileId: v.id("doctorProfiles"), month: v.string() },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalPayrollAccess(ctx, "payroll.employee.view", { allowInactivePayroll: true });
    if (!MONTH_RE.test(args.month)) throw new Error("Pick a valid month (YYYY-MM).");
    const staff = await ctx.db.get(args.staffProfileId);
    if (!staff || staff.hospitalOrgId !== org._id) {
      throw new Error("That staff member is not on this hospital's list.");
    }
    const features = await featuresForStaff(ctx, org._id, staff);
    const leaves = await leavesForStaff(ctx, staff._id);
    const unpaidDays = unpaidDaysInMonth(leaves, args.month);
    const breakdown = salaryBreakdown({
      annualSalary: staff.annualSalary ?? 0,
      features,
      unpaidLeaveDays: unpaidDays,
    });
    const existing = await paymentForMonth(ctx, staff._id, args.month);
    return {
      ...breakdown,
      employeeTypeName: features?.name ?? null,
      paid: false,
      verifiedPayment: false,
      paymentVerified: false,
      isLegacy: Boolean(existing),
      legacy: Boolean(existing),
      paymentStatus: existing ? "historical_unverified" : "not_paid",
      verificationStatus: existing ? "unverified" : "none",
      paymentId: existing?._id ?? null,
    };
  },
});

/**
 * Legacy salary payment action. Disabled in Phase 1: it used to write a
 * "paid" row and send a "Salary paid via LifeLink Pay" notification without
 * any verified external payment. It now rejects before writing anything.
 */
export const paySalary = mutation({
  args: {
    staffProfileId: v.id("doctorProfiles"),
    month: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx) => {
    await requireHospitalPayrollAccess(ctx, undefined, { allowInactivePayroll: true });
    throw new Error(
      "Legacy salary payment is disabled. No payment was sent and no salary record was created. Verified salary payments will use LifeLink Payroll in a later phase.",
    );
  },
});

export const listSalaryPayments = query({
  args: { month: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalPayrollAccess(ctx, "payroll.employee.view", { allowInactivePayroll: true });
    if (args.month && !MONTH_RE.test(args.month)) {
      throw new Error("Pick a valid month (YYYY-MM).");
    }
    const rows = args.month
      ? await ctx.db
          .query("salaryPayments")
          .withIndex("by_org_month", (q) =>
            q.eq("organizationId", org._id).eq("month", args.month!),
          )
          .collect()
      : await ctx.db
          .query("salaryPayments")
          .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
          .collect();
    return rows
      .map((row) => ({
        ...row,
        verified: false,
        verifiedPayment: false,
        isLegacy: true,
        legacy: true,
        paymentStatus: "historical_unverified" as const,
        verificationStatus: "unverified" as const,
      }))
      .sort((a, b) => b.paidAt - a.paidAt);
  },
});

/** Staff view: payslips paid to this account by any hospital. */
export const myStaffPayslips = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const staffRows = (
      await ctx.db
        .query("doctorProfiles")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    ).filter((row) => staffRoleOf(row) !== "doctor");
    const payments = [];
    for (const row of staffRows) {
      const rows = await ctx.db
        .query("salaryPayments")
        .withIndex("by_staff", (q) => q.eq("staffProfileId", row._id))
        .collect();
      const org = await ctx.db.get(row.hospitalOrgId);
      for (const payment of rows) {
        payments.push({
          ...payment,
          hospitalName: org?.name ?? row.hospitalName,
          verified: false,
          verifiedPayment: false,
          isLegacy: true,
          legacy: true,
          paymentStatus: "historical_unverified",
          verificationStatus: "unverified",
        });
      }
    }
    payments.sort((a, b) => b.paidAt - a.paidAt);
    return {
      staffRows: staffRows.map((row) => ({
        profileId: row._id,
        staffId: row.doctorId,
        staffRole: staffRoleOf(row),
        hospitalName: row.hospitalName,
      })),
      payments,
    };
  },
});

/* ------------------------------------------------------------------ *
 * Auto debit: same day and time every month
 * ------------------------------------------------------------------ */

/**
 * Legacy monthly auto-debit job. Disabled in Phase 1; it must never create
 * "paid" salary rows or salary-paid notifications without verified payment
 * evidence. Kept as an internal no-op for compatibility.
 */
export const runDueSchedules = internalMutation({
  args: {},
  handler: async () => {
    return {
      orgsProcessed: 0,
      paidCount: 0,
      skippedReason: "legacy_auto_debit_disabled" as const,
    };
  },
});
