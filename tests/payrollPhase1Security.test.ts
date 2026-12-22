import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";
import type { Id } from "../src/convex/_generated/dataModel";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./doctorCare.ts": () => import("../src/convex/doctorCare"),
  "./doctors.ts": () => import("../src/convex/doctors"),
  "./hospitalAdmin.ts": () => import("../src/convex/hospitalAdmin"),
  "./hospitalBeds.ts": () => import("../src/convex/hospitalBeds"),
  "./hospitalOps.ts": () => import("../src/convex/hospitalOps"),
  "./hospitalStaff.ts": () => import("../src/convex/hospitalStaff"),
  "./organizationMembers.ts": () => import("../src/convex/organizationMembers"),
  "./users.ts": () => import("../src/convex/users"),
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/notificationEmail.ts": () => import("../src/convex/lib/notificationEmail"),
  "./lib/orgPermissions.ts": () => import("../src/convex/lib/orgPermissions"),
  "./lib/payrollAudit.ts": () => import("../src/convex/lib/payrollAudit"),
  "./lib/sendEmail.ts": () => import("../src/convex/lib/sendEmail"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedOrganisation(
  t: TestApp,
  input: {
    orgId: string;
    name: string;
    type?: "hospital" | "blood_bank" | "red_cross" | "pharmacy" | "ambulance_provider";
    status?: "pending" | "verified" | "suspended";
    ownerRole?: string;
    payrollActive?: boolean;
  },
) {
  return await t.run(async (ctx) => {
    const type = input.type ?? "hospital";
    const organizationId = await ctx.db.insert("organizations", {
      orgId: input.orgId,
      type,
      name: input.name,
      contactPerson: "Owner",
      phone: "+911234567890",
      email: `${input.orgId.toLowerCase()}@org.test`,
      address: "1 Health Road",
      city: "Pune",
      status: input.status ?? "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const ownerUserId = await ctx.db.insert("users", {
      name: `${input.name} owner`,
      email: `owner-${input.orgId.toLowerCase()}@org.test`,
      role: input.ownerRole ?? (type === "hospital" ? "hospital" : type),
      roles: [input.ownerRole ?? (type === "hospital" ? "hospital" : type)],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    if (input.payrollActive) {
      await ctx.db.insert("payrollSettings", {
        organizationId,
        status: "active",
        countryCode: "IN",
        jurisdiction: "IN",
        currency: "INR",
        moneyScale: 2,
        activatedAt: NOW,
        activatedByUserId: ownerUserId,
        updatedAt: NOW,
      });
    }
    return { organizationId, ownerUserId };
  });
}

async function seedUser(
  t: TestApp,
  input: { name: string; email: string; role?: string },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: input.name,
      email: input.email,
      role: (input.role ?? "community") as never,
      roles: [(input.role ?? "community") as never],
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

async function seedMembership(t: TestApp, input: {
  organizationId: Id<"organizations">;
  userId: Id<"users">;
  role: "organisation_owner" | "payroll_administrator" | "payroll_preparer" | "payroll_approver" | "payment_authoriser" | "read_only_viewer" | "employee";
  status?: "invited" | "active" | "suspended" | "revoked";
  permissions?: string[];
  staffProfileId?: Id<"doctorProfiles">;
}) {
  return await t.run(async (ctx) => {
    // A legitimate active member has their primary organisation linked on the
    // user row as well as the organisationMembers row.
    await ctx.db.patch(input.userId, { organizationId: input.organizationId });
    return await ctx.db.insert("organizationMembers", {
      organizationId: input.organizationId,
      userId: input.userId,
      ...(input.staffProfileId ? { staffProfileId: input.staffProfileId } : {}),
      status: input.status ?? "active",
      role: input.role,
      permissions: input.permissions ?? [] as never,
      activatedAt: input.status === "invited" ? undefined : NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });
}

async function seedHospitalStaff(t: TestApp, input: {
  organizationId: Id<"organizations">;
  userId: Id<"users">;
  hospitalName: string;
  staffId: string;
  role?: "doctor" | "nurse" | "ward_boy";
}) {
  return await t.run(async (ctx) =>
    ctx.db.insert("doctorProfiles", {
      userId: input.userId,
      doctorId: input.staffId,
      hospitalOrgId: input.organizationId,
      hospitalName: input.hospitalName,
      fullName: input.staffId,
      email: `${input.staffId.toLowerCase()}@staff.test`,
      active: true,
      staffRole: input.role ?? "nurse",
      createdAt: NOW,
    }),
  );
}

describe("payroll phase 1 security", () => {
  test("hospital admin without membership is denied", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-1", name: "Hospital 1" });
    const staff = await seedUser(t, { name: "Staff", email: "staff1@staff.test", role: "nurse" });
    const staffProfileId = await seedHospitalStaff(t, {
      organizationId: org.organizationId,
      userId: staff,
      hospitalName: "Hospital 1",
      staffId: "HOSP-1-NUR-0001",
      role: "nurse",
    });
    const admin = await seedUser(t, { name: "Admin", email: "admin1@staff.test", role: "hospital" });
    await t.run(async (ctx) => {
      await ctx.db.patch(admin, { organizationId: org.organizationId });
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      });
    });
    await expect(
      t.withIdentity({ subject: admin }).query(api.hospitalStaff.salaryQuote, {
        staffProfileId,
        month: "2026-11",
      }),
    ).rejects.toThrow(/active payroll access/);
  });

  test("hospital admin with inactive membership is denied", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-2", name: "Hospital 2" });
    const staff = await seedUser(t, { name: "Staff", email: "staff2@staff.test", role: "nurse" });
    const staffProfileId = await seedHospitalStaff(t, {
      organizationId: org.organizationId,
      userId: staff,
      hospitalName: "Hospital 2",
      staffId: "HOSP-2-NUR-0001",
      role: "nurse",
    });
    const admin = await seedUser(t, { name: "Admin", email: "admin2@staff.test", role: "hospital" });
    await seedMembership(t, { organizationId: org.organizationId, userId: admin, role: "organisation_owner", status: "invited" });
    await t.run(async (ctx) =>
      ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      }),
    );
    await expect(
      t.withIdentity({ subject: admin }).query(api.hospitalStaff.salaryQuote, {
        staffProfileId,
        month: "2026-11",
      }),
    ).rejects.toThrow(/active payroll access/);
  });

  test("suspended membership is denied", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-3", name: "Hospital 3" });
    const staff = await seedUser(t, { name: "Staff", email: "staff3@staff.test", role: "nurse" });
    const staffProfileId = await seedHospitalStaff(t, {
      organizationId: org.organizationId,
      userId: staff,
      hospitalName: "Hospital 3",
      staffId: "HOSP-3-NUR-0001",
      role: "nurse",
    });
    const admin = await seedUser(t, { name: "Admin", email: "admin3@staff.test", role: "hospital" });
    const membershipId = await seedMembership(t, {
      organizationId: org.organizationId,
      userId: admin,
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view", "payroll.employee.manage"],
    });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: org.ownerUserId,
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view", "payroll.employee.manage"],
    });
    await t.run(async (ctx) =>
      ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      }),
    );
    await t.withIdentity({ subject: org.ownerUserId }).mutation(api.organizationMembers.suspendMember, { membershipId });
    await expect(
      t.withIdentity({ subject: admin }).mutation(api.hospitalStaff.addStaffLeave, {
        staffProfileId,
        leaveType: "Sick leave",
        fromDate: "2026-11-01",
        toDate: "2026-11-02",
      }),
    ).rejects.toThrow(/active payroll access/);
  });

  test("revoked membership is denied", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-4", name: "Hospital 4" });
    const staff = await seedUser(t, { name: "Staff", email: "staff4@staff.test", role: "nurse" });
    const staffProfileId = await seedHospitalStaff(t, {
      organizationId: org.organizationId,
      userId: staff,
      hospitalName: "Hospital 4",
      staffId: "HOSP-4-NUR-0001",
      role: "nurse",
    });
    const admin = await seedUser(t, { name: "Admin", email: "admin4@staff.test", role: "hospital" });
    const membershipId = await seedMembership(t, {
      organizationId: org.organizationId,
      userId: admin,
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view", "payroll.employee.manage"],
    });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: org.ownerUserId,
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view", "payroll.employee.manage"],
    });
    await t.run(async (ctx) =>
      ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      }),
    );
    await t.withIdentity({ subject: org.ownerUserId }).mutation(api.organizationMembers.revokeMember, { membershipId });
    await expect(
      t.withIdentity({ subject: admin }).mutation(api.hospitalStaff.addStaffLeave, {
        staffProfileId,
        leaveType: "Sick leave",
        fromDate: "2026-11-01",
        toDate: "2026-11-02",
      }),
    ).rejects.toThrow(/active payroll access/);
  });

  test("active membership with sufficient payroll settings permission manages employee types", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-5", name: "Hospital 5" });
    const admin = await seedUser(t, { name: "Admin", email: "admin5@staff.test", role: "hospital" });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: admin,
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view", "payroll.employee.manage"],
    });
    await t.run(async (ctx) =>
      ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      }),
    );
    const result = await t.withIdentity({ subject: admin }).mutation(api.hospitalAdmin.upsertEmployeeType, {
      key: "nurse",
      name: "Nurse",
      pfPercent: 10,
      insurancePercent: 5,
      otherPercent: 0,
      paidHolidaysPerYear: 8,
      paidLeavesPerYear: 2,
      paidLeaveTypes: ["Sick leave"],
    });
    expect(result.key).toBe("nurse");
  });

  test("active membership with insufficient permission is denied", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-5a", name: "Hospital 5a" });
    const admin = await seedUser(t, { name: "Admin", email: "admin5a@staff.test", role: "hospital" });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: admin,
      role: "read_only_viewer",
      permissions: ["payroll.view"],
    });
    await t.run(async (ctx) =>
      ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      }),
    );
    await expect(
      t.withIdentity({ subject: admin }).mutation(api.hospitalAdmin.upsertEmployeeType, {
        key: "nurse",
        name: "Nurse",
        pfPercent: 10,
        insurancePercent: 5,
        otherPercent: 0,
        paidHolidaysPerYear: 8,
        paidLeavesPerYear: 2,
        paidLeaveTypes: ["Sick leave"],
      }),
    ).rejects.toThrow(/Missing required payroll permission/);
  });

  test("active membership with correct permission and legacy session succeeds", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-6", name: "Hospital 6" });
    const admin = await seedUser(t, { name: "Admin", email: "admin6@staff.test", role: "hospital" });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: admin,
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view", "payroll.employee.manage"],
    });
    await t.run(async (ctx) =>
      ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      }),
    );
    const result = await t.withIdentity({ subject: admin }).mutation(api.hospitalAdmin.upsertEmployeeType, {
      key: "nurse",
      name: "Nurse",
      pfPercent: 10,
      insurancePercent: 5,
      otherPercent: 0,
      paidHolidaysPerYear: 8,
      paidLeavesPerYear: 2,
      paidLeaveTypes: ["Sick leave"],
    });
    expect(result.key).toBe("nurse");
  });

  test("hospital admin with legacy session but no membership is denied", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-9", name: "Hospital 9" });
    const admin = await seedUser(t, { name: "Admin", email: "admin9@staff.test", role: "hospital" });
    await t.run(async (ctx) => {
      await ctx.db.patch(admin, { organizationId: org.organizationId });
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      });
    });
    await expect(
      t.withIdentity({ subject: admin }).mutation(api.hospitalAdmin.upsertEmployeeType, {
        key: "nurse",
        name: "Nurse",
        pfPercent: 10,
        insurancePercent: 5,
        otherPercent: 0,
        paidHolidaysPerYear: 8,
        paidLeavesPerYear: 2,
        paidLeaveTypes: ["Sick leave"],
      }),
    ).rejects.toThrow(/active payroll access/);
  });

  test("cross-organisation access is denied", async () => {
    const t = convexTest(schema, modules);
    const hosp1 = await seedOrganisation(t, { orgId: "HOSP-7", name: "Hospital 7" });
    const hosp2 = await seedOrganisation(t, { orgId: "HOSP-8", name: "Hospital 8" });
    const staff = await seedUser(t, { name: "Staff", email: "staff7@staff.test", role: "nurse" });
    const staffProfileId = await seedHospitalStaff(t, {
      organizationId: hosp2.organizationId,
      userId: staff,
      hospitalName: "Hospital 8",
      staffId: "HOSP-8-NUR-0001",
      role: "nurse",
    });
    const admin = await seedUser(t, { name: "Admin", email: "admin7@staff.test", role: "hospital" });
    await seedMembership(t, {
      organizationId: hosp1.organizationId,
      userId: admin,
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view", "payroll.employee.view"],
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(admin, { organizationId: hosp1.organizationId });
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId: hosp1.organizationId,
        userId: admin,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      });
    });
    await expect(
      t.withIdentity({ subject: admin }).query(api.hospitalStaff.salaryQuote, {
        staffProfileId,
        month: "2026-11",
      }),
    ).rejects.toThrow(/active payroll access|not on this hospital's list/);
  });
});
