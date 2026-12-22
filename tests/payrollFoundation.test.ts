import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";
import type { Id } from "../src/convex/_generated/dataModel";
import {
  maskAuditValue,
  sanitizePayrollAuditChanges,
} from "../src/convex/lib/payrollAudit";
import { defaultPermissionsForRole } from "../src/lib/payrollFoundation";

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
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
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
    type?: "hospital" | "blood_bank" | "red_cross";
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

async function seedMembership(
  t: TestApp,
  input: {
    organizationId: Id<"organizations">;
    userId: Id<"users">;
    role:
      | "organisation_owner"
      | "payroll_administrator"
      | "payroll_preparer"
      | "payroll_reviewer"
      | "payroll_approver"
      | "payment_authoriser"
      | "payroll_auditor"
      | "read_only_viewer"
      | "employee";
    status?: "invited" | "active" | "suspended" | "revoked";
    permissions?: string[];
    staffProfileId?: Id<"doctorProfiles">;
  },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("organizationMembers", {
      organizationId: input.organizationId,
      userId: input.userId,
      ...(input.staffProfileId ? { staffProfileId: input.staffProfileId } : {}),
      status: input.status ?? "active",
      role: input.role,
      permissions: (input.permissions ??
        defaultPermissionsForRole(input.role)) as never,
      activatedAt: input.status === "invited" ? undefined : NOW,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
}

async function seedHospitalStaff(
  t: TestApp,
  input: {
    organizationId: Id<"organizations">;
    userId: Id<"users">;
    hospitalName: string;
    staffId: string;
    role?: "doctor" | "nurse" | "ward_boy" | "housekeeping" | "ambulance";
    donorId?: string;
  },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("doctorProfiles", {
      userId: input.userId,
      doctorId: input.staffId,
      hospitalOrgId: input.organizationId,
      hospitalName: input.hospitalName,
      donorId: input.donorId ?? "LL-D-9000",
      fullName: input.staffId,
      email: `${input.staffId.toLowerCase()}@staff.test`,
      active: true,
      staffRole: input.role ?? "doctor",
      createdAt: NOW,
    }),
  );
}

async function membershipRowsFor(
  t: TestApp,
  organizationId: Id<"organizations">,
) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("organizationMembers")
      .withIndex("by_organization", (q) => q.eq("organizationId", organizationId))
      .collect(),
  );
}

describe("organisation membership foundation", () => {
  test("hospital backfill is idempotent and keeps staff out of payroll", async () => {
    const t = convexTest(schema, modules);
    const hospital = await seedOrganisation(t, {
      orgId: "HOSP-A",
      name: "Hospital A",
    });
    const nurse = await seedUser(t, {
      name: "Nurse Meera",
      email: "meera@staff.test",
      role: "nurse",
    });
    const doctor = await seedUser(t, {
      name: "Dr Rao",
      email: "rao@staff.test",
      role: "doctor",
    });
    const ambiguous = await seedUser(t, {
      name: "Ambiguous Staff",
      email: "ambiguous@staff.test",
      role: "common_staff",
    });
    const nurseProfile = await seedHospitalStaff(t, {
      organizationId: hospital.organizationId,
      userId: nurse,
      hospitalName: "Hospital A",
      staffId: "HOSP-A-NUR-0001",
      role: "nurse",
    });
    await seedHospitalStaff(t, {
      organizationId: hospital.organizationId,
      userId: doctor,
      hospitalName: "Hospital A",
      staffId: "HOSP-A-DOC-0001",
      role: "doctor",
    });
    await seedHospitalStaff(t, {
      organizationId: hospital.organizationId,
      userId: ambiguous,
      hospitalName: "Hospital A",
      staffId: "HOSP-A-COM-0001",
      role: "housekeeping",
    });
    await seedHospitalStaff(t, {
      organizationId: hospital.organizationId,
      userId: ambiguous,
      hospitalName: "Hospital A",
      staffId: "HOSP-A-COM-0002",
      role: "ambulance",
    });

    const unverified = await seedOrganisation(t, {
      orgId: "HOSP-U",
      name: "Pending Hospital",
      status: "pending",
    });
    const pendingStaff = await seedUser(t, {
      name: "Pending Nurse",
      email: "pending@staff.test",
      role: "nurse",
    });
    await seedHospitalStaff(t, {
      organizationId: unverified.organizationId,
      userId: pendingStaff,
      hospitalName: "Pending Hospital",
      staffId: "HOSP-U-NUR-0001",
      role: "nurse",
    });

    const salaryPaymentId = await t.run(async (ctx) =>
      ctx.db.insert("salaryPayments", {
        organizationId: hospital.organizationId,
        staffProfileId: nurseProfile,
        staffUserId: nurse,
        staffId: "HOSP-A-NUR-0001",
        staffName: "Nurse Meera",
        staffRole: "nurse",
        month: "2026-11",
        annualSalary: 360000,
        gross: 30000,
        pf: 3600,
        insurance: 600,
        other: 0,
        unpaidLeaveDays: 0,
        unpaidLeaveDeduction: 0,
        net: 25800,
        method: "lifelink",
        status: "paid",
        paidAt: NOW,
      }),
    );

    const first = await t.mutation(
      internal.organizationMembers.backfillHospitalMemberships,
      {},
    );
    expect(first.organizationsScanned).toBe(2);
    expect(first.membershipsCreated).toBe(3);
    expect(first.staffLinked).toBe(2);
    expect(first.skippedAmbiguous).toBe(1);
    expect(first.skippedUnverified).toBe(1);

    const rows = await membershipRowsFor(t, hospital.organizationId);
    expect(rows).toHaveLength(3);
    const ownerMembership = rows.find((row) => row.userId === hospital.ownerUserId)!;
    expect(ownerMembership.role).toBe("organisation_owner");
    expect(ownerMembership.permissions).toContain("payroll.settings.manage");
    expect(ownerMembership.permissions).not.toContain("payroll.prepare");
    expect(ownerMembership.permissions).not.toContain("payroll.approve");
    expect(ownerMembership.permissions).not.toContain("payroll.pay");
    const nurseMembership = rows.find((row) => row.userId === nurse)!;
    expect(nurseMembership.role).toBe("employee");
    expect(nurseMembership.permissions).toEqual([]);
    expect(nurseMembership.staffProfileId).toBe(nurseProfile);
    expect(await membershipRowsFor(t, unverified.organizationId)).toHaveLength(0);
    expect(
      await t.run(async (ctx) => ctx.db.query("payrollSettings").collect()),
    ).toHaveLength(0);

    const second = await t.mutation(
      internal.organizationMembers.backfillHospitalMemberships,
      {},
    );
    expect(second.membershipsCreated).toBe(0);
    expect(second.staffLinked).toBe(0);
    expect(await membershipRowsFor(t, hospital.organizationId)).toHaveLength(3);
    expect(await t.run(async (ctx) => ctx.db.get(salaryPaymentId))).not.toBeNull();
    expect(
      await t.run(async (ctx) => ctx.db.query("doctorProfiles").collect()),
    ).toHaveLength(5);
  });

  test("permission guard blocks viewers, preparers and outsiders", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, {
      orgId: "HOSP-P",
      name: "Permission Hospital",
      payrollActive: true,
    });
    const viewer = await seedUser(t, { name: "Viewer", email: "viewer@test.com" });
    const preparer = await seedUser(t, { name: "Preparer", email: "preparer@test.com" });
    const outsider = await seedUser(t, { name: "Outsider", email: "outsider@test.com" });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: org.ownerUserId,
      role: "organisation_owner",
    });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: viewer,
      role: "read_only_viewer",
    });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: preparer,
      role: "payroll_preparer",
    });

    await expect(
      t
        .withIdentity({ subject: viewer })
        .mutation(internal.organizationMembers.assertOrgPermission, {
          organizationId: org.organizationId,
          permission: "payroll.approve",
        }),
    ).rejects.toThrow(/Missing required payroll permission/);
    await expect(
      t
        .withIdentity({ subject: preparer })
        .mutation(internal.organizationMembers.assertOrgPermission, {
          organizationId: org.organizationId,
          permission: "payroll.approve",
        }),
    ).rejects.toThrow(/Missing required payroll permission/);
    await t
      .withIdentity({ subject: preparer })
      .mutation(internal.organizationMembers.assertOrgPermission, {
        organizationId: org.organizationId,
        permission: "payroll.prepare",
      });
    await expect(
      t
        .withIdentity({ subject: outsider })
        .mutation(internal.organizationMembers.assertOrgPermission, {
          organizationId: org.organizationId,
          permission: "payroll.view",
        }),
    ).rejects.toThrow(/active access/);

    const preparerMembership = (
      await membershipRowsFor(t, org.organizationId)
    ).find((row) => row.userId === preparer)!;
    await expect(
      t
        .withIdentity({ subject: org.ownerUserId })
        .mutation(api.organizationMembers.updateMembership, {
          membershipId: preparerMembership._id,
          permissions: ["payroll.prepare", "payroll.approve"],
        }),
    ).rejects.toThrow(/cannot be combined/);

    const ownerMembership = (
      await membershipRowsFor(t, org.organizationId)
    ).find((row) => row.userId === org.ownerUserId)!;
    await expect(
      t
        .withIdentity({ subject: org.ownerUserId })
        .mutation(api.organizationMembers.updateMembership, {
          membershipId: ownerMembership._id,
          permissions: ["payroll.view", "payroll.approve"],
        }),
    ).rejects.toThrow(/your own role or permissions/);

    const viewerMembership = (
      await membershipRowsFor(t, org.organizationId)
    ).find((row) => row.userId === viewer)!;
    await expect(
      t
        .withIdentity({ subject: viewer })
        .mutation(api.organizationMembers.updateMembership, {
          membershipId: viewerMembership._id,
          permissions: ["payroll.view", "payroll.approve"],
        }),
    ).rejects.toThrow(/Missing required payroll permission/);

    await expect(
      t
        .withIdentity({ subject: org.ownerUserId })
        .mutation(api.organizationMembers.inviteMember, {
          organizationId: org.organizationId,
          email: "preparer@test.com",
          role: "payroll_preparer",
        }),
    ).rejects.toThrow(/already has a membership/);
  });

  test("suspended and revoked members lose payroll access immediately", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, {
      orgId: "HOSP-S",
      name: "Suspension Hospital",
      payrollActive: true,
    });
    const member = await seedUser(t, { name: "Member", email: "member@test.com" });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: org.ownerUserId,
      role: "organisation_owner",
    });
    const membershipId = await seedMembership(t, {
      organizationId: org.organizationId,
      userId: member,
      role: "read_only_viewer",
    });

    const before = await t
      .withIdentity({ subject: member })
      .query(api.organizationMembers.payrollContext, {
        organizationId: org.organizationId,
      });
    expect(before.state).toBe("active");

    await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.suspendMember, { membershipId });
    expect(
      await t
        .withIdentity({ subject: member })
        .query(api.organizationMembers.payrollContext, {
          organizationId: org.organizationId,
        }),
    ).toEqual({ state: "denied" });
    await expect(
      t
        .withIdentity({ subject: member })
        .mutation(internal.organizationMembers.assertOrgPermission, {
          organizationId: org.organizationId,
          permission: "payroll.view",
        }),
    ).rejects.toThrow(/active access/);

    await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.revokeMember, { membershipId });
    expect(
      await t
        .withIdentity({ subject: member })
        .query(api.organizationMembers.payrollContext, {
          organizationId: org.organizationId,
        }),
    ).toEqual({ state: "denied" });
  });

  test("users cannot cross organisation boundaries or self-escalate", async () => {
    const t = convexTest(schema, modules);
    const first = await seedOrganisation(t, {
      orgId: "HOSP-1",
      name: "First Hospital",
      payrollActive: true,
    });
    const second = await seedOrganisation(t, {
      orgId: "HOSP-2",
      name: "Second Hospital",
      payrollActive: true,
    });
    const shared = await seedUser(t, {
      name: "Shared Member",
      email: "shared@test.com",
    });
    await seedMembership(t, {
      organizationId: first.organizationId,
      userId: first.ownerUserId,
      role: "organisation_owner",
    });
    await seedMembership(t, {
      organizationId: second.organizationId,
      userId: second.ownerUserId,
      role: "organisation_owner",
    });
    const sharedFirstMembership = await seedMembership(t, {
      organizationId: first.organizationId,
      userId: shared,
      role: "payroll_administrator",
    });
    const secondOwnerMembership = (
      await membershipRowsFor(t, second.organizationId)
    )[0];

    expect(
      await t
        .withIdentity({ subject: shared })
        .query(api.organizationMembers.payrollContext, {
          organizationId: second.organizationId,
        }),
    ).toEqual({ state: "denied" });
    await expect(
      t
        .withIdentity({ subject: shared })
        .mutation(api.organizationMembers.updateMembership, {
          membershipId: secondOwnerMembership._id,
          role: "read_only_viewer",
        }),
    ).rejects.toThrow(/active access/);

    await expect(
      t
        .withIdentity({ subject: shared })
        .mutation(api.organizationMembers.updateMembership, {
          membershipId: sharedFirstMembership,
          permissions: ["payroll.view", "payroll.approve"],
        }),
    ).rejects.toThrow(/your own role or permissions/);

    await seedMembership(t, {
      organizationId: second.organizationId,
      userId: shared,
      role: "payroll_auditor",
    });
    const selector = await t
      .withIdentity({ subject: shared })
      .query(api.organizationMembers.payrollContext, {});
    expect(selector.state).toBe("select_organisation");
    if (selector.state === "select_organisation") {
      expect(
        selector.organisations.map((row) => row.organizationCode).sort(),
      ).toEqual(["HOSP-1", "HOSP-2"]);
    }
    const secondContext = await t
      .withIdentity({ subject: shared })
      .query(api.organizationMembers.payrollContext, {
        organizationId: second.organizationId,
      });
    expect(secondContext.state).toBe("active");
    expect(
      await t.run(async (ctx) => ctx.db.get(secondOwnerMembership._id)),
    ).toMatchObject({ userId: second.ownerUserId, role: "organisation_owner" });
  });

  test("invitation, activation and audit events are scoped and masked", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-I", name: "Invite Hospital" });
    const invited = await seedUser(t, {
      name: "Invited Member",
      email: "invitee@test.com",
    });
    await seedMembership(t, {
      organizationId: org.organizationId,
      userId: org.ownerUserId,
      role: "organisation_owner",
    });

    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invitee@test.com",
        role: "payroll_preparer",
        permissions: ["payroll.view", "payroll.prepare"],
      });
    const invitedRow = await t.run(async (ctx) => ctx.db.get(invite.membershipId));
    expect(invitedRow?.status).toBe("invited");
    expect(invitedRow?.invitedByUserId).toBe(org.ownerUserId);

    await t
      .withIdentity({ subject: invited })
      .mutation(api.organizationMembers.acceptInvitation, {
        membershipId: invite.membershipId,
      });
    expect(
      await t
        .withIdentity({ subject: invited })
        .query(api.organizationMembers.payrollContext, {
          organizationId: org.organizationId,
        }),
    ).toMatchObject({ state: "not_activated" });

    const activated = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.activatePayrollOrganisation, {
        organizationId: org.organizationId,
      });
    expect(activated.status).toBe("active");
    expect(activated.countryCode).toBe("IN");
    expect(activated.currency).toBe("INR");
    expect(
      await t
        .withIdentity({ subject: invited })
        .query(api.organizationMembers.payrollContext, {
          organizationId: org.organizationId,
        }),
    ).toMatchObject({ state: "active" });

    const audit = await t.run(async (ctx) =>
      ctx.db
        .query("payrollAuditEvents")
        .withIndex("by_organization", (q) =>
          q.eq("organizationId", org.organizationId),
        )
        .collect(),
    );
    expect(audit.map((row) => row.eventType)).toContain("membership.invited");
    expect(audit.map((row) => row.eventType)).toContain("membership.activated");
    expect(audit.map((row) => row.eventType)).toContain(
      "payroll.organisation_activated",
    );
    expect(audit.every((row) => row.organizationId === org.organizationId)).toBe(
      true,
    );

    expect(maskAuditValue("bankAccountNumber", "1234567890")).toBe("[masked]");
    expect(maskAuditValue("upiPin", "1234")).toBe("[masked]");
    expect(maskAuditValue("otp", "984321")).toBe("[masked]");
    expect(maskAuditValue("role", "payroll_preparer")).toBe("payroll_preparer");
    const masked = sanitizePayrollAuditChanges([
      { field: "accountNumber", before: "111122223333", after: "999988887777" },
      { field: "role", before: "viewer", after: "payroll_preparer" },
    ]);
    expect(JSON.stringify(masked)).not.toContain("111122223333");
    expect(JSON.stringify(masked)).not.toContain("999988887777");
    expect(masked?.[0].before).toBe("[masked]");
    expect(masked?.[1].after).toBe("payroll_preparer");

    await expect(
      t
        .withIdentity({ subject: org.ownerUserId })
        .mutation(api.organizationMembers.inviteMember, {
          organizationId: org.organizationId,
          email: "invitee@test.com",
          role: "payroll_approver",
        }),
    ).rejects.toThrow(/already has a membership/);
  });

  test("legacy employer migration is explicit and idempotent", async () => {
    const t = convexTest(schema, modules);
    const pharmacyUser = await seedUser(t, {
      name: "Pharmacy Owner",
      email: "pharmacy@test.com",
      role: "pharmacy",
    });
    const guardianUser = await seedUser(t, {
      name: "Guardian Owner",
      email: "guardian@test.com",
      role: "guardian",
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("pharmacyProfiles", {
        userId: pharmacyUser,
        name: "Care Pharmacy",
        licenceNumber: "PH-123",
        phone: "+919999999999",
        city: "Pune",
        address: "2 Market Road",
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("guardianProfiles", {
        userId: guardianUser,
        companyName: "Safe Ride Ambulance",
        contactPerson: "Guardian Owner",
        phone: "+918888888888",
        city: "Pune",
        address: "3 Transport Road",
        online: false,
        documentsStatus: "verified",
        status: "APPROVED",
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("guardianProfiles", {
        userId: guardianUser,
        companyName: "Pending Ride",
        contactPerson: "Guardian Owner",
        phone: "+918888888888",
        city: "Pune",
        address: "4 Transport Road",
        online: false,
        documentsStatus: "pending",
        status: "DRAFT",
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    const preview = await t.query(
      internal.organizationMembers.previewLegacyEmployerMigration,
      {},
    );
    expect(preview.pharmacyPending).toBe(1);
    expect(preview.guardianPending).toBe(1);
    await expect(
      t.mutation(internal.organizationMembers.migrateLegacyEmployerOrganisations, {
        confirm: false,
      }),
    ).rejects.toThrow(/confirm/);
    const first = await t.mutation(
      internal.organizationMembers.migrateLegacyEmployerOrganisations,
      { confirm: true },
    );
    expect(first.pharmacyCreated).toBe(1);
    expect(first.guardiansCreated).toBe(1);
    expect(first.guardiansUnverified).toBe(1);
    const orgs = await t.run(async (ctx) => ctx.db.query("organizations").collect());
    expect(orgs.map((row) => row.type).sort()).toEqual([
      "ambulance_provider",
      "pharmacy",
    ]);
    expect(orgs.every((row) => row.status === "pending")).toBe(true);
    expect(
      await t.run(async (ctx) => ctx.db.query("organizationMembers").collect()),
    ).toHaveLength(0);
    expect(
      await t.run(async (ctx) => ctx.db.query("payrollSettings").collect()),
    ).toHaveLength(0);
    const second = await t.mutation(
      internal.organizationMembers.migrateLegacyEmployerOrganisations,
      { confirm: true },
    );
    expect(second.pharmacyCreated).toBe(0);
    expect(second.guardiansCreated).toBe(0);
    expect(
      await t.run(async (ctx) => ctx.db.query("pharmacyProfiles").collect()),
    ).toHaveLength(1);
    expect(
      await t.run(async (ctx) => ctx.db.query("guardianProfiles").collect()),
    ).toHaveLength(2);
  });

  test("statutory rule sets are versioned and effective-dated without hardcoded rates", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.organizationMembers.upsertPayrollRuleSet, {
      countryCode: "IN",
      jurisdiction: "IN-MH",
      version: "2026.1",
      effectiveFrom: "2026-04-01",
      effectiveTo: "2026-09-30",
      status: "active",
      currency: "INR",
      rules: [
        {
          code: "PF",
          name: "Provident Fund",
          kind: "statutory_deduction",
          basis: "basic",
          ratePercent: 12,
        },
      ],
    });
    await t.mutation(internal.organizationMembers.upsertPayrollRuleSet, {
      countryCode: "IN",
      jurisdiction: "IN-MH",
      version: "2026.2",
      effectiveFrom: "2026-10-01",
      status: "active",
      currency: "INR",
      rules: [
        {
          code: "PF",
          name: "Provident Fund",
          kind: "statutory_deduction",
          basis: "basic",
          ratePercent: 10,
        },
      ],
    });
    const before = await t.query(
      internal.organizationMembers.resolvePayrollRuleSetForDate,
      { countryCode: "IN", jurisdiction: "IN-MH", onDate: "2026-03-31" },
    );
    expect(before).toBeNull();
    const first = await t.query(
      internal.organizationMembers.resolvePayrollRuleSetForDate,
      { countryCode: "IN", jurisdiction: "IN-MH", onDate: "2026-04-15" },
    );
    expect(first?.version).toBe("2026.1");
    const second = await t.query(
      internal.organizationMembers.resolvePayrollRuleSetForDate,
      { countryCode: "IN", jurisdiction: "IN-MH", onDate: "2026-11-15" },
    );
    expect(second?.version).toBe("2026.2");
    expect(second?.rules[0].ratePercent).toBe(10);
  });
});

describe("legacy payroll safety", () => {
  test("legacy pay actions cannot create paid rows or salary-paid notifications", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-L", name: "Legacy Hospital" });
    // Legacy fixture: add a legitimate active owner membership so the
    // hospital-staff membership gate passes and the legacy payment block is hit.
    await t.run(async (ctx) => {
      await ctx.db.insert("organizationMembers", {
        organizationId: org.organizationId,
        userId: org.ownerUserId,
        status: "active",
        role: "organisation_owner",
        permissions: defaultPermissionsForRole("organisation_owner") as never,
        activatedAt: NOW,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });
    const nurse = await seedUser(t, {
      name: "Legacy Nurse",
      email: "legacy-nurse@staff.test",
      role: "nurse",
    });
    const staffProfileId = await seedHospitalStaff(t, {
      organizationId: org.organizationId,
      userId: nurse,
      hospitalName: "Legacy Hospital",
      staffId: "HOSP-L-NUR-0001",
      role: "nurse",
    });
    const existingPaymentId = await t.run(async (ctx) =>
      ctx.db.insert("salaryPayments", {
        organizationId: org.organizationId,
        staffProfileId,
        staffUserId: nurse,
        staffId: "HOSP-L-NUR-0001",
        staffName: "Legacy Nurse",
        staffRole: "nurse",
        month: "2026-11",
        annualSalary: 360000,
        gross: 30000,
        pf: 3600,
        insurance: 600,
        other: 0,
        unpaidLeaveDays: 0,
        unpaidLeaveDeduction: 0,
        net: 25800,
        method: "lifelink",
        status: "paid",
        paidAt: NOW,
      }),
    );
    const scheduleId = await t.run(async (ctx) =>
      ctx.db.insert("payrollSchedules", {
        organizationId: org.organizationId,
        dayOfMonth: 1,
        time: "10:00",
        enabled: true,
        updatedAt: NOW,
      }),
    );
    await t.run(async (ctx) =>
      ctx.db.insert("hospitalAdminSessions", {
        organizationId: org.organizationId,
        userId: org.ownerUserId,
        expiresAt: NOW + 3_600_000,
        createdAt: NOW,
      }),
    );

    await expect(
      t
        .withIdentity({ subject: org.ownerUserId })
        .mutation(api.hospitalStaff.paySalary, {
          staffProfileId,
          month: "2026-12",
        }),
    ).rejects.toThrow(/Legacy salary payment is disabled/);
    expect(
      await t.run(async (ctx) => ctx.db.query("salaryPayments").collect()),
    ).toHaveLength(1);

    const auto = await t.mutation(
      internal.hospitalStaff.runDueSchedules,
      {},
    );
    expect(auto).toMatchObject({
      orgsProcessed: 0,
      paidCount: 0,
      skippedReason: "legacy_auto_debit_disabled",
    });
    expect(
      await t.run(async (ctx) => ctx.db.query("salaryPayments").collect()),
    ).toHaveLength(1);
    expect(
      await t.run(async (ctx) => ctx.db.query("notifications").collect()),
    ).toHaveLength(0);
    const unchangedSchedule = await t.run(async (ctx) => ctx.db.get(scheduleId));
    expect(unchangedSchedule?.lastRunMonth).toBeUndefined();
    expect(unchangedSchedule?.enabled).toBe(true);

    await expect(
      t
        .withIdentity({ subject: org.ownerUserId })
        .mutation(api.hospitalAdmin.savePayrollSchedule, {
          dayOfMonth: 2,
          time: "11:00",
          enabled: true,
        }),
    ).rejects.toThrow(/Automatic salary payment is disabled/);

    const history = await t
      .withIdentity({ subject: org.ownerUserId })
      .query(api.hospitalStaff.listSalaryPayments, {});
    expect(history.map((row) => row._id)).toContain(existingPaymentId);
    expect(history[0].status).toBe("paid");
    const staffView = await t
      .withIdentity({ subject: nurse })
      .query(api.hospitalStaff.myStaffPayslips, {});
    expect(
      staffView.payments.map((row) => row._id),
    ).toContain(existingPaymentId);
  });
});
