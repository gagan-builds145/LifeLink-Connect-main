import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  audit,
  notifyUser,
  normalizeEmail,
  requireOrganization,
  requireRole,
  requireText,
  requireUser,
  rolesOf,
} from "./lib/helpers";

/**
 * Doctor role.
 *
 * A doctor is never created at sign-up. A hospital adds an existing account by
 * email and donor ID, and the doctor ID carries the first three letters of the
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
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["hospital", "admin"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const email = normalizeEmail(args.email);
    const donorId = requireText(args.donorId, "Donor ID", 4, 40).toUpperCase();

    const doctorUser = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .first();
    if (!doctorUser) {
      throw new Error("No account uses that email. Ask the doctor to create a LifeLink account first.");
    }
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    if (!donor) throw new Error("No donor has that LifeLink ID.");
    if (donor.userId !== doctorUser._id) {
      throw new Error("That donor ID belongs to a different account.");
    }

    const existing = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    const already = existing.find((row) => row.userId === doctorUser._id);
    if (already) return { doctorId: already.doctorId, alreadyAdded: true };

    const prefix = hospitalPrefix(org.name);
    // Count only this hospital's doctors, so each hospital numbers its own.
    const sameHospital = existing.length;
    const doctorId = `${prefix}-DOC-${String(sameHospital + 1).padStart(4, "0")}`;

    const fullName = donor.fullName || doctorUser.name || "Doctor";
    await ctx.db.insert("doctorProfiles", {
      userId: doctorUser._id,
      doctorId,
      hospitalOrgId: org._id,
      hospitalName: org.name,
      donorId,
      fullName,
      email,
      active: existing.length === 0,
      createdAt: Date.now(),
    });

    const roles = rolesOf(doctorUser);
    if (!roles.includes("doctor")) roles.push("doctor");
    const placeholder = !doctorUser.role || doctorUser.role === "user" || doctorUser.role === "member";
    await ctx.db.patch(doctorUser._id, {
      roles,
      ...(placeholder ? { role: "doctor" as const } : {}),
    });

    await notifyUser(ctx, doctorUser._id, {
      title: `You are now a doctor at ${org.name}`,
      body: `Your doctor ID is ${doctorId}. Open the Doctor workspace to switch hospitals when you work elsewhere.`,
      kind: "system",
      link: "/doctor/dashboard",
    });
    await audit(ctx, {
      actor: user,
      action: "doctor.added",
      entityType: "doctorProfile",
      entityId: doctorId,
      detail: `${fullName} added as a doctor with donor ID ${donorId}.`,
      organizationId: org._id,
    });
    return { doctorId, alreadyAdded: false };
  },
});

/** The doctors a hospital has added. Hospital staff and admin only. */
export const hospitalDoctors = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["hospital", "admin"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const rows = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        _id: row._id,
        doctorId: row.doctorId,
        fullName: row.fullName,
        email: row.email,
        donorId: row.donorId,
        createdAt: row.createdAt,
      }));
  },
});

/** The signed-in doctor's hospitals, with the active one first. */
export const myDoctors = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["doctor"]);
    const rows = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const sorted = rows.sort((a, b) => b.createdAt - a.createdAt);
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
