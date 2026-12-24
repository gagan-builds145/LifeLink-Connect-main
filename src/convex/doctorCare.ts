import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { AppUser } from "./lib/helpers";
import { audit, notifyUser, requireRole, requireText, requireUser } from "./lib/helpers";
import { queueNotification } from "./lib/messaging";
import { staffRoleOf, STAFF_ROLE_LABELS, type StaffRole } from "./lib/staff";
import { effectiveVerificationStatus } from "../lib/verification";

async function activeDoctor(ctx: QueryCtx | MutationCtx, user: AppUser) {
  const profiles = (
    await ctx.db
      .query("doctorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect()
  ).filter(
    (row) =>
      staffRoleOf(row) === "doctor" && effectiveVerificationStatus(row) === "approved",
  );
  const active = profiles.find((row) => row.active) ?? profiles[0];
  if (!active) {
    throw new Error("No approved hospital has added you as a doctor yet.");
  }
  const org = await ctx.db.get(active.hospitalOrgId);
  if (!org || org.type !== "hospital") {
    throw new Error("Your active hospital is not available.");
  }
  return { active, org };
}

/** Doctor connects with a nurse or ward boy of the same hospital by staff ID. */
export const connectStaff = mutation({
  args: { staffId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["doctor"]);
    const { active, org } = await activeDoctor(ctx, user);
    const staffId = requireText(args.staffId, "Staff ID", 4, 40).toUpperCase();
    const staff = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_doctor_id", (q) => q.eq("doctorId", staffId))
      .first();
    if (
      !staff ||
      staff.hospitalOrgId !== active.hospitalOrgId ||
      effectiveVerificationStatus(staff) !== "approved"
    ) {
      throw new Error("No approved nurse or ward boy with that ID works at your hospital.");
    }
    const role = staffRoleOf(staff);
    if (role !== "nurse" && role !== "ward_boy") {
      throw new Error("You can connect only with a nurse or ward boy of this hospital.");
    }
    const existing = await ctx.db
      .query("doctorStaffConnections")
      .withIndex("by_doctor_staff", (q) =>
        q.eq("doctorProfileId", active._id).eq("staffProfileId", staff._id),
      )
      .first();
    if (existing) {
      return {
        alreadyConnected: true,
        staffProfileId: staff._id,
        staffId: staff.doctorId,
        fullName: staff.fullName,
        staffRole: role,
      };
    }
    await ctx.db.insert("doctorStaffConnections", {
      organizationId: org._id,
      doctorProfileId: active._id,
      doctorUserId: user._id,
      doctorId: active.doctorId,
      staffProfileId: staff._id,
      staffId: staff.doctorId,
      staffUserId: staff.userId,
      staffName: staff.fullName,
      staffRole: role,
      createdAt: Date.now(),
    });
    await audit(ctx, {
      actor: user,
      action: "doctor.staff_connected",
      entityType: "doctorProfiles",
      entityId: active.doctorId,
      detail: `Doctor ${active.doctorId} connected with ${STAFF_ROLE_LABELS[role]} ${staff.doctorId}.`,
      organizationId: org._id,
    });
    return {
      alreadyConnected: false,
      staffProfileId: staff._id,
      staffId: staff.doctorId,
      fullName: staff.fullName,
      staffRole: role,
    };
  },
});

export const myConnectedStaff = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["doctor"]);
    const { active } = await activeDoctor(ctx, user);
    const rows = await ctx.db
      .query("doctorStaffConnections")
      .withIndex("by_doctor_profile", (q) => q.eq("doctorProfileId", active._id))
      .collect();
    return rows
      .sort((a, b) => a.staffName.localeCompare(b.staffName))
      .map((row) => ({
        connectionId: row._id,
        staffProfileId: row.staffProfileId,
        staffId: row.staffId,
        fullName: row.staffName,
        staffRole: row.staffRole as StaffRole,
        roleLabel: STAFF_ROLE_LABELS[row.staffRole as StaffRole] ?? row.staffRole,
        connectedAt: row.createdAt,
      }));
  },
});

/** Doctor asks a connected nurse or ward boy to give medicine to a donor. */
export const sendCareInstruction = mutation({
  args: {
    staffId: v.string(),
    donorId: v.string(),
    medicine: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["doctor"]);
    const { active, org } = await activeDoctor(ctx, user);
    const staffId = requireText(args.staffId, "Staff ID", 4, 40).toUpperCase();
    const staff = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_doctor_id", (q) => q.eq("doctorId", staffId))
      .first();
    if (
      !staff ||
      staff.hospitalOrgId !== active.hospitalOrgId ||
      effectiveVerificationStatus(staff) !== "approved"
    ) {
      throw new Error("No approved nurse or ward boy with that ID works at your hospital.");
    }
    const role = staffRoleOf(staff);
    if (role !== "nurse" && role !== "ward_boy") {
      throw new Error("You can send medicine tasks only to a nurse or ward boy of this hospital.");
    }
    const connection = await ctx.db
      .query("doctorStaffConnections")
      .withIndex("by_doctor_staff", (q) =>
        q.eq("doctorProfileId", active._id).eq("staffProfileId", staff._id),
      )
      .first();
    if (!connection) {
      throw new Error("Connect with this staff member first using their staff ID.");
    }
    const donorId = requireText(args.donorId, "Member ID", 3, 40).toUpperCase();
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    if (!donor) throw new Error("No donor has that LifeLink ID.");
    const medicine = requireText(args.medicine, "Medicine instruction", 2, 500);
    const note = args.note?.trim().slice(0, 300) || undefined;
    const now = Date.now();
    const taskId = await ctx.db.insert("staffCareTasks", {
      organizationId: org._id,
      doctorProfileId: active._id,
      doctorUserId: user._id,
      doctorId: active.doctorId,
      doctorName: active.fullName,
      staffProfileId: staff._id,
      staffId: staff.doctorId,
      staffUserId: staff.userId,
      staffName: staff.fullName,
      staffRole: role,
      donorId,
      patientName: donor.fullName,
      medicine,
      note,
      status: "pending",
      createdAt: now,
    });
    await queueNotification(ctx, {
      userId: staff.userId,
      title: "Doctor asked you to give medicine",
      body: `${active.fullName} (${active.doctorId}) at ${org.name} asked you to give ${medicine} to donor ${donorId} (${donor.fullName}).`,
      kind: "system",
      link: "/staff/dashboard",
      channels: ["email"],
      emailSubject: "Medicine task from a doctor",
    });
    await audit(ctx, {
      actor: user,
      action: "doctor.care_instruction_sent",
      entityType: "staffCareTasks",
      entityId: staff.doctorId,
      detail: `Doctor ${active.doctorId} asked ${staff.doctorId} to give medicine to ${donorId}.`,
      organizationId: org._id,
    });
    return { taskId };
  },
});

/** Nurse or ward boy sees the medicine tasks sent by doctors of their hospital. */
export const myStaffTasks = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const staffRows = (
      await ctx.db
        .query("doctorProfiles")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    ).filter(
      (row) =>
        staffRoleOf(row) !== "doctor" && effectiveVerificationStatus(row) === "approved",
    );
    if (staffRows.length === 0) return { staffRows: [], tasks: [] };
    const tasks = await ctx.db
      .query("staffCareTasks")
      .withIndex("by_staff_user", (q) => q.eq("staffUserId", user._id))
      .collect();
    const orgNames = new Map<string, string>();
    for (const row of staffRows) {
      if (!orgNames.has(String(row.hospitalOrgId))) {
        const org = await ctx.db.get(row.hospitalOrgId);
        orgNames.set(String(row.hospitalOrgId), org?.name ?? row.hospitalName);
      }
    }
    return {
      staffRows: staffRows.map((row) => {
        const role = staffRoleOf(row);
        return {
          profileId: row._id,
          staffId: row.doctorId,
          staffRole: role,
          roleLabel: STAFF_ROLE_LABELS[role],
          hospitalName: orgNames.get(String(row.hospitalOrgId)) ?? row.hospitalName,
        };
      }),
      tasks: tasks
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((task) => ({
          _id: task._id,
          doctorName: task.doctorName,
          doctorId: task.doctorId,
          hospitalName: orgNames.get(String(task.organizationId)) ?? "Hospital",
          staffId: task.staffId,
          staffName: task.staffName,
          donorId: task.donorId,
          patientName: task.patientName,
          medicine: task.medicine,
          note: task.note ?? null,
          status: task.status,
          createdAt: task.createdAt,
          completedAt: task.completedAt ?? null,
        })),
    };
  },
});

export const completeStaffTask = mutation({
  args: { taskId: v.id("staffCareTasks") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const task = await ctx.db.get(args.taskId);
    if (!task || task.staffUserId !== user._id) {
      throw new Error("That task is not for your staff account.");
    }
    const staffRows = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    if (
      !staffRows.some(
        (row) =>
          staffRoleOf(row) !== "doctor" && effectiveVerificationStatus(row) === "approved",
      )
    ) {
      throw new Error("Your staff registration is not approved.");
    }
    if (task.status === "given") return { ok: true };
    const now = Date.now();
    await ctx.db.patch(task._id, { status: "given", completedAt: now });
    await notifyUser(ctx, task.doctorUserId, {
      title: "Medicine task completed",
      body: `${task.staffName} (${task.staffId}) marked ${task.medicine} as given to donor ${task.donorId}.`,
      kind: "system",
      link: "/doctor/dashboard",
    });
    await audit(ctx, {
      actor: user,
      action: "staff.care_task_completed",
      entityType: "staffCareTasks",
      entityId: task.staffId,
      detail: `${task.staffId} marked medicine task for ${task.donorId} as given.`,
      organizationId: task.organizationId,
    });
    return { ok: true };
  },
});
