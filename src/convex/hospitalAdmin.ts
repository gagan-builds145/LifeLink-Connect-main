import { v } from "convex/values";
import { internalAction, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import {
  audit,
  requireOrganization,
  requireRole,
  requireText,
} from "./lib/helpers";
import { requireHospitalAdmin, requireHospitalPayrollAccess, validHm } from "./lib/hospitalAdmin";
import { randomCode, randomHex, sha256Hex } from "./lib/hash";
import { sendLifeLinkEmail } from "./lib/sendEmail";
import { staffRoleOf } from "./lib/staff";
import { BUILTIN_EMPLOYEE_TYPES } from "../lib/payroll";

const OTP_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const OTP_WINDOW_MS = 15 * 60 * 1000;
const OTP_MAX_PER_WINDOW = 5;

function hashPassword(salt: string, password: string, userId: Id<"users">) {
  return sha256Hex(`${salt}:${password}:${userId}`);
}

async function issueSession(
  ctx: MutationCtx,
  userId: Id<"users">,
  organizationId: Id<"organizations">,
) {
  const existing = await ctx.db
    .query("hospitalAdminSessions")
    .withIndex("by_org_user", (q) =>
      q.eq("organizationId", organizationId).eq("userId", userId),
    )
    .collect();
  for (const row of existing) await ctx.db.delete(row._id);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  await ctx.db.insert("hospitalAdminSessions", {
    organizationId,
    userId,
    expiresAt,
    createdAt: now,
  });
  return expiresAt;
}

async function checkOtp(
  ctx: MutationCtx,
  userId: Id<"users">,
  organizationId: Id<"organizations">,
  otp: string,
) {
  const code = otp.trim();
  if (!/^\d{6}$/.test(code)) {
    throw new Error("Enter the 6-digit code sent to your email.");
  }
  const rows = await ctx.db
    .query("hospitalAdminOtps")
    .withIndex("by_org_user", (q) =>
      q.eq("organizationId", organizationId).eq("userId", userId),
    )
    .collect();
  const live = rows
    .filter((row) => !row.consumedAt && row.expiresAt > Date.now())
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!live) {
    throw new Error("That code expired or was not requested. Send a new code.");
  }
  if (live.attempts >= 5) {
    throw new Error("Too many wrong codes. Send a new code.");
  }
  if (sha256Hex(`${live.codeSalt}:${code}`) !== live.codeHash) {
    await ctx.db.patch(live._id, { attempts: live.attempts + 1 });
    throw new Error("That code is not correct.");
  }
  return live;
}

/** Lock state of the hospital admin page. Works before and after unlock. */
export const status = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["hospital"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const settings = await ctx.db
      .query("hospitalAdminSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    const sessions = await ctx.db
      .query("hospitalAdminSessions")
      .withIndex("by_org_user", (q) =>
        q.eq("organizationId", org._id).eq("userId", user._id),
      )
      .collect();
    const active = sessions
      .filter((row) => row.expiresAt > Date.now())
      .sort((a, b) => b.expiresAt - a.expiresAt)[0];
    return {
      configured: Boolean(settings),
      unlocked: Boolean(active),
      expiresAt: active?.expiresAt ?? null,
      email: user.email ?? null,
      organizationName: org.name,
    };
  },
});

/** Sends a fresh 6-digit code to the signed-in hospital account's email. */
export const requestOtp = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["hospital"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const email = (user.email ?? "").trim();
    if (!email) {
      throw new Error("This account has no email address. Add one before using hospital admin.");
    }
    const recent = await ctx.db
      .query("hospitalAdminOtps")
      .withIndex("by_org_user", (q) =>
        q.eq("organizationId", org._id).eq("userId", user._id),
      )
      .collect();
    const now = Date.now();
    const inWindow = recent.filter((row) => now - row.createdAt < OTP_WINDOW_MS);
    if (inWindow.length >= OTP_MAX_PER_WINDOW) {
      throw new Error("Too many codes requested. Try again in 15 minutes.");
    }
    const code = randomCode(6);
    const codeSalt = randomHex(12);
    const expiresAt = now + OTP_TTL_MS;
    await ctx.db.insert("hospitalAdminOtps", {
      organizationId: org._id,
      userId: user._id,
      codeHash: sha256Hex(`${codeSalt}:${code}`),
      codeSalt,
      expiresAt,
      attempts: 0,
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.hospitalAdmin.deliverOtp, {
      email,
      code,
      organizationName: org.name,
    });
    await audit(ctx, {
      actor: user,
      action: "hospital_admin.otp_requested",
      entityType: "organization",
      entityId: org.orgId,
      detail: "Hospital admin email code requested.",
      organizationId: org._id,
    });
    return { sent: true, expiresAt };
  },
});

/** Internal action that delivers the hospital admin code by email. */
export const deliverOtp = internalAction({
  args: {
    email: v.string(),
    code: v.string(),
    organizationName: v.string(),
  },
  handler: async (_ctx, args) => {
    const subject = `Your LifeLink hospital admin code`;
    const text = [
      `Your code to open the ${args.organizationName} hospital admin dashboard is ${args.code}.`,
      "The code expires in 10 minutes. Your password is also needed.",
      "If you did not ask for this code, ignore this email and keep your password safe.",
    ].join("\n");
    await sendLifeLinkEmail(args.email, subject, text);
    return { sent: true };
  },
});

/** First-time setup: checks the email code, sets the password and unlocks. */
export const setupPassword = mutation({
  args: { password: v.string(), otp: v.string() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["hospital"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const existing = await ctx.db
      .query("hospitalAdminSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    if (existing) {
      throw new Error("Admin password is already set. Unlock with your password and code.");
    }
    const password = validatePassword(args.password);
    const otpRow = await checkOtp(ctx, user._id, org._id, args.otp);
    const salt = randomHex(16);
    const now = Date.now();
    await ctx.db.insert("hospitalAdminSettings", {
      organizationId: org._id,
      passwordHash: hashPassword(salt, password, user._id),
      passwordSalt: salt,
      updatedByUserId: user._id,
      updatedAt: now,
    });
    await ctx.db.patch(otpRow._id, { consumedAt: now });
    const expiresAt = await issueSession(ctx, user._id, org._id);
    await audit(ctx, {
      actor: user,
      action: "hospital_admin.password_set",
      entityType: "organization",
      entityId: org.orgId,
      detail: "Hospital admin password set and page unlocked.",
      organizationId: org._id,
    });
    return { unlocked: true, expiresAt };
  },
});

/** Sign in to the hospital admin page with password AND email code. */
export const unlock = mutation({
  args: { password: v.string(), otp: v.string() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["hospital"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const settings = await ctx.db
      .query("hospitalAdminSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    if (!settings) {
      throw new Error("Set the hospital admin password first.");
    }
    if (
      hashPassword(settings.passwordSalt, args.password, user._id) !==
      settings.passwordHash
    ) {
      throw new Error("The admin password is not correct.");
    }
    const otpRow = await checkOtp(ctx, user._id, org._id, args.otp);
    await ctx.db.patch(otpRow._id, { consumedAt: Date.now() });
    const expiresAt = await issueSession(ctx, user._id, org._id);
    await audit(ctx, {
      actor: user,
      action: "hospital_admin.unlocked",
      entityType: "organization",
      entityId: org.orgId,
      detail: "Hospital admin page unlocked with password and email code.",
      organizationId: org._id,
    });
    return { unlocked: true, expiresAt };
  },
});

export const lock = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["hospital"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const existing = await ctx.db
      .query("hospitalAdminSessions")
      .withIndex("by_org_user", (q) =>
        q.eq("organizationId", org._id).eq("userId", user._id),
      )
      .collect();
    for (const row of existing) await ctx.db.delete(row._id);
    return { ok: true };
  },
});

export const changePassword = mutation({
  args: { currentPassword: v.string(), newPassword: v.string() },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const settings = await ctx.db
      .query("hospitalAdminSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    if (!settings) throw new Error("Set the admin password first.");
    if (
      hashPassword(settings.passwordSalt, args.currentPassword, user._id) !==
      settings.passwordHash
    ) {
      throw new Error("The current admin password is not correct.");
    }
    const password = validatePassword(args.newPassword);
    const salt = randomHex(16);
    await ctx.db.patch(settings._id, {
      passwordHash: hashPassword(salt, password, user._id),
      passwordSalt: salt,
      updatedByUserId: user._id,
      updatedAt: Date.now(),
    });
    await audit(ctx, {
      actor: user,
      action: "hospital_admin.password_changed",
      entityType: "organization",
      entityId: org.orgId,
      detail: "Hospital admin password changed.",
      organizationId: org._id,
    });
    return { ok: true };
  },
});

function validatePassword(value: string): string {
  if (typeof value !== "string" || value.length < 8 || value.length > 100) {
    throw new Error("Admin password must be 8 to 100 characters long.");
  }
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    throw new Error("Admin password must contain at least one letter and one number.");
  }
  return value;
}

/* ------------------------------------------------------------------ *
 * Employee types and payroll rules
 * ------------------------------------------------------------------ */

type TypeInput = {
  name: string;
  pfPercent: number;
  insurancePercent: number;
  otherPercent: number;
  paidHolidaysPerYear: number;
  paidLeavesPerYear: number;
  paidLeaveTypes: string[];
  defaultAnnualSalary?: number;
};

function cleanTypeInput(input: TypeInput) {
  const name = requireText(input.name, "Employee type name", 2, 40);
  const numbers = [
    ["PF percent", input.pfPercent, 0, 100],
    ["Insurance percent", input.insurancePercent, 0, 100],
    ["Other deduction percent", input.otherPercent, 0, 100],
    ["Paid holidays", input.paidHolidaysPerYear, 0, 60],
    ["Paid leave days", input.paidLeavesPerYear, 0, 365],
  ] as const;
  for (const [label, value, min, max] of numbers) {
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new Error(`${label} must be between ${min} and ${max}.`);
    }
  }
  const totalPercent = input.pfPercent + input.insurancePercent + input.otherPercent;
  if (totalPercent > 100) {
    throw new Error("PF, insurance and other deductions together cannot be more than 100%.");
  }
  const paidLeaveTypes = Array.from(
    new Set(
      input.paidLeaveTypes
        .map((value) => value.trim().slice(0, 40))
        .filter((value) => value.length > 0),
    ),
  ).slice(0, 12);
  let defaultAnnualSalary: number | undefined;
  if (input.defaultAnnualSalary !== undefined) {
    if (
      !Number.isFinite(input.defaultAnnualSalary) ||
      input.defaultAnnualSalary < 0 ||
      input.defaultAnnualSalary > 100_000_000
    ) {
      throw new Error("Default annual salary must be between 0 and 10,00,00,000.");
    }
    defaultAnnualSalary = Math.round(input.defaultAnnualSalary);
  }
  return {
    name,
    pfPercent: input.pfPercent,
    insurancePercent: input.insurancePercent,
    otherPercent: input.otherPercent,
    paidHolidaysPerYear: input.paidHolidaysPerYear,
    paidLeavesPerYear: input.paidLeavesPerYear,
    paidLeaveTypes,
    defaultAnnualSalary,
  };
}

export const listEmployeeTypes = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalPayrollAccess(ctx, "payroll.settings.manage", { allowInactivePayroll: true });

    const stored = await ctx.db
      .query("hospitalEmployeeTypes")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const byKey = new Map(stored.map((row) => [row.key, row]));
    const builtinKeys = new Set(BUILTIN_EMPLOYEE_TYPES.map((type) => type.key));
    const out = BUILTIN_EMPLOYEE_TYPES.map((base) => {
      const row = byKey.get(base.key);
      return {
        key: base.key,
        name: row?.name ?? base.name,
        pfPercent: row?.pfPercent ?? base.pfPercent,
        insurancePercent: row?.insurancePercent ?? base.insurancePercent,
        otherPercent: row?.otherPercent ?? base.otherPercent,
        paidHolidaysPerYear: row?.paidHolidaysPerYear ?? base.paidHolidaysPerYear,
        paidLeavesPerYear: row?.paidLeavesPerYear ?? base.paidLeavesPerYear,
        paidLeaveTypes: row?.paidLeaveTypes ?? base.paidLeaveTypes,
        defaultAnnualSalary: row?.defaultAnnualSalary ?? null,
        isBuiltIn: true,
      };
    });
    const custom = stored
      .filter((row) => !builtinKeys.has(row.key))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((row) => ({
        key: row.key,
        name: row.name,
        pfPercent: row.pfPercent,
        insurancePercent: row.insurancePercent,
        otherPercent: row.otherPercent,
        paidHolidaysPerYear: row.paidHolidaysPerYear,
        paidLeavesPerYear: row.paidLeavesPerYear,
        paidLeaveTypes: row.paidLeaveTypes,
        defaultAnnualSalary: row.defaultAnnualSalary ?? null,
        isBuiltIn: false,
      }));
    return [...out, ...custom];
  },
});

export const upsertEmployeeType = mutation({
  args: {
    key: v.optional(v.string()),
    name: v.string(),
    pfPercent: v.number(),
    insurancePercent: v.number(),
    otherPercent: v.number(),
    paidHolidaysPerYear: v.number(),
    paidLeavesPerYear: v.number(),
    paidLeaveTypes: v.array(v.string()),
    defaultAnnualSalary: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalPayrollAccess(ctx, "payroll.settings.manage", { allowInactivePayroll: true });
    const input = cleanTypeInput(args);
    const now = Date.now();
    const requestedKey = (args.key ?? "").trim();
    if (requestedKey) {
      const existing = await ctx.db
        .query("hospitalEmployeeTypes")
        .withIndex("by_org_key", (q) =>
          q.eq("organizationId", org._id).eq("key", requestedKey),
        )
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, {
          ...input,
          updatedAt: now,
        });
        await audit(ctx, {
          actor: user,
          action: "employee_type.updated",
          entityType: "hospitalEmployeeTypes",
          entityId: requestedKey,
          detail: `Employee type ${input.name} updated.`,
          organizationId: org._id,
        });
        return { key: requestedKey };
      }
      if (!BUILTIN_EMPLOYEE_TYPES.some((type) => type.key === requestedKey)) {
        throw new Error("That employee type does not exist. Create a new one instead.");
      }
      await ctx.db.insert("hospitalEmployeeTypes", {
        organizationId: org._id,
        key: requestedKey,
        ...input,
        isBuiltIn: true,
        createdAt: now,
        updatedAt: now,
      });
      return { key: requestedKey };
    }
    const key = `custom_${now.toString(36)}_${randomHex(2)}`;
    await ctx.db.insert("hospitalEmployeeTypes", {
      organizationId: org._id,
      key,
      ...input,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: user,
      action: "employee_type.created",
      entityType: "hospitalEmployeeTypes",
      entityId: key,
      detail: `Employee type ${input.name} created.`,
      organizationId: org._id,
    });
    return { key };
  },
});

export const deleteEmployeeType = mutation({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalPayrollAccess(ctx, "payroll.settings.manage", { allowInactivePayroll: true });
    const row = await ctx.db
      .query("hospitalEmployeeTypes")
      .withIndex("by_org_key", (q) =>
        q.eq("organizationId", org._id).eq("key", args.key),
      )
      .first();
    if (!row) throw new Error("That employee type does not exist.");
    if (row.isBuiltIn) throw new Error("Built-in employee types cannot be deleted.");
    const staff = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    if (staff.some((member) => member.employeeTypeKey === args.key)) {
      throw new Error("Some staff use this employee type. Change their type first.");
    }
    await ctx.db.delete(row._id);
    await audit(ctx, {
      actor: user,
      action: "employee_type.deleted",
      entityType: "hospitalEmployeeTypes",
      entityId: args.key,
      detail: `Employee type ${row.name} deleted.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * What donors see when they search for this hospital
 * ------------------------------------------------------------------ */

export const getPublicSettings = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalAdmin(ctx);
    const settings = await ctx.db
      .query("hospitalPublicSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    const staff = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    const doctors = staff
      .filter((row) => staffRoleOf(row) === "doctor")
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((row) => ({
        doctorProfileId: row._id,
        doctorId: row.doctorId,
        fullName: row.fullName,
        publicVisible: row.publicVisible !== false,
      }));
    return {
      listed: settings?.listed ?? true,
      showBeds: settings?.showBeds ?? true,
      showDoctors: settings?.showDoctors ?? true,
      showPhone: settings?.showPhone ?? true,
      showAddress: settings?.showAddress ?? true,
      description: settings?.description ?? "",
      departments: org.departments ?? [],
      doctors,
    };
  },
});

export const savePublicSettings = mutation({
  args: {
    listed: v.boolean(),
    showBeds: v.boolean(),
    showDoctors: v.boolean(),
    showPhone: v.boolean(),
    showAddress: v.boolean(),
    description: v.string(),
    departments: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const description = args.description.trim().slice(0, 400);
    const seen = new Set<string>();
    const departments: string[] = [];
    for (const raw of args.departments) {
      const value = raw.trim().slice(0, 60);
      if (!value) continue;
      const lower = value.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      departments.push(value);
      if (departments.length >= 20) break;
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("hospitalPublicSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    const patch = {
      listed: args.listed,
      showBeds: args.showBeds,
      showDoctors: args.showDoctors,
      showPhone: args.showPhone,
      showAddress: args.showAddress,
      description: description || undefined,
      updatedByUserId: user._id,
      updatedAt: now,
    };
    if (existing) await ctx.db.patch(existing._id, patch);
    else
      await ctx.db.insert("hospitalPublicSettings", {
        organizationId: org._id,
        ...patch,
      });
    await ctx.db.patch(org._id, {
      departments: departments.length > 0 ? departments : undefined,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: user,
      action: "organization.public_settings_updated",
      entityType: "organization",
      entityId: org.orgId,
      detail: `Donor search display settings saved for ${org.name}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

export const setDoctorVisibility = mutation({
  args: { doctorProfileId: v.id("doctorProfiles"), visible: v.boolean() },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const row = await ctx.db.get(args.doctorProfileId);
    if (!row || row.hospitalOrgId !== org._id || staffRoleOf(row) !== "doctor") {
      throw new Error("That doctor is not on this hospital's list.");
    }
    await ctx.db.patch(row._id, { publicVisible: args.visible });
    await audit(ctx, {
      actor: user,
      action: "doctor.visibility_updated",
      entityType: "doctorProfile",
      entityId: row.doctorId,
      detail: `${row.fullName} is now ${args.visible ? "shown" : "hidden"} to donors.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * Bill format settings
 * ------------------------------------------------------------------ */

async function billingSettingsFor(
  ctx: Parameters<typeof requireHospitalAdmin>[0],
  organizationId: Id<"organizations">,
) {
  return await ctx.db
    .query("hospitalBillingSettings")
    .withIndex("by_organization", (q) => q.eq("organizationId", organizationId))
    .first();
}

export const getBillingSettings = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalAdmin(ctx);
    const row = await billingSettingsFor(ctx, org._id);
    return {
      billPrefix: row?.billPrefix ?? "BILL",
      taxPercent: row?.taxPercent ?? 0,
      footerNote: row?.footerNote ?? "",
      templateName: row?.templateName ?? null,
      templateUrl: row?.templateStorageId
        ? await ctx.storage.getUrl(row.templateStorageId)
        : null,
    };
  },
});

export const saveBillingSettings = mutation({
  args: {
    billPrefix: v.string(),
    taxPercent: v.number(),
    footerNote: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const billPrefix = args.billPrefix.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,12}$/.test(billPrefix)) {
      throw new Error("Bill prefix must be 1 to 12 letters, numbers or dashes.");
    }
    if (!Number.isFinite(args.taxPercent) || args.taxPercent < 0 || args.taxPercent > 100) {
      throw new Error("Tax percent must be between 0 and 100.");
    }
    const footerNote = args.footerNote.trim().slice(0, 300);
    const now = Date.now();
    const existing = await billingSettingsFor(ctx, org._id);
    const patch = {
      billPrefix,
      taxPercent: args.taxPercent,
      footerNote: footerNote || undefined,
      updatedByUserId: user._id,
      updatedAt: now,
    };
    if (existing) await ctx.db.patch(existing._id, patch);
    else
      await ctx.db.insert("hospitalBillingSettings", {
        organizationId: org._id,
        ...patch,
      });
    await audit(ctx, {
      actor: user,
      action: "organization.billing_settings_updated",
      entityType: "organization",
      entityId: org.orgId,
      detail: `Bill format settings saved for ${org.name}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/** Hospital uploads the bill format file they use. */
export const setBillingTemplate = mutation({
  args: { storageId: v.id("_storage"), fileName: v.string() },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new Error("The uploaded format file could not be found.");
    if (blob.size <= 0 || blob.size > 5 * 1024 * 1024) {
      throw new Error("The bill format file must be under 5 MB.");
    }
    const type = blob.type || "";
    if (!["application/pdf", "image/jpeg", "image/png"].includes(type)) {
      throw new Error("Bill format must be a PDF, JPEG or PNG file.");
    }
    const fileName = requireText(args.fileName, "File name", 1, 120);
    const now = Date.now();
    const existing = await billingSettingsFor(ctx, org._id);
    if (existing) {
      await ctx.db.patch(existing._id, {
        templateStorageId: args.storageId,
        templateName: fileName,
        updatedByUserId: user._id,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("hospitalBillingSettings", {
        organizationId: org._id,
        billPrefix: "BILL",
        taxPercent: 0,
        templateStorageId: args.storageId,
        templateName: fileName,
        updatedByUserId: user._id,
        updatedAt: now,
      });
    }
    await audit(ctx, {
      actor: user,
      action: "organization.bill_format_uploaded",
      entityType: "organization",
      entityId: org.orgId,
      detail: `Bill format ${fileName} uploaded for ${org.name}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * Salary auto-debit schedule
 * ------------------------------------------------------------------ */

export const getPayrollSchedule = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalPayrollAccess(ctx, "payroll.settings.manage", { allowInactivePayroll: true });

    const row = await ctx.db
      .query("payrollSchedules")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    return {
      dayOfMonth: row?.dayOfMonth ?? null,
      time: row?.time ?? null,
      enabled: row?.enabled ?? false,
      lastRunMonth: row?.lastRunMonth ?? null,
    };
  },
});

export const savePayrollSchedule = mutation({
  args: {
    dayOfMonth: v.number(),
    time: v.string(),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalPayrollAccess(ctx, "payroll.settings.manage", { allowInactivePayroll: true });
    if (!Number.isInteger(args.dayOfMonth) || args.dayOfMonth < 1 || args.dayOfMonth > 31) {
      throw new Error("Choose a day of the month between 1 and 31.");
    }
    if (!validHm(args.time)) {
      throw new Error("Choose a valid time (HH:MM).");
    }
    if (args.enabled) {
      throw new Error(
        "Automatic salary payment is disabled in this phase. Scheduling an auto-debit is not allowed because no verified payment provider is connected.",
      );
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("payrollSchedules")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        dayOfMonth: args.dayOfMonth,
        time: args.time,
        enabled: args.enabled,
        updatedByUserId: user._id,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("payrollSchedules", {
        organizationId: org._id,
        dayOfMonth: args.dayOfMonth,
        time: args.time,
        enabled: args.enabled,
        updatedByUserId: user._id,
        updatedAt: now,
      });
    }
    await audit(ctx, {
      actor: user,
      action: "payroll.schedule_saved",
      entityType: "payrollSchedules",
      entityId: org.orgId,
      detail: `Legacy salary auto-debit kept off (day ${args.dayOfMonth} at ${args.time}).`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});
