import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";

/**
 * Blood Bank / Red Cross role separation and Requestor retirement.
 *
 * These call backend mutations directly, so they verify the permission model
 * rather than any hidden or disabled interface control.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./migrations.ts": () => import("../src/convex/migrations"),
  "./requests.ts": () => import("../src/convex/requests"),
  "./ambulances.ts": () => import("../src/convex/ambulances"),
  "./validators.ts": () => import("../src/convex/validators"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/community.ts": () => import("../src/convex/lib/community"),
  "./lib/stockWatch.ts": () => import("../src/convex/lib/stockWatch"),
  "./lib/requestLifecycle.ts": () => import("../src/convex/lib/requestLifecycle"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedOrg(
  t: TestApp,
  input: {
    type: "hospital" | "red_cross" | "blood_bank";
    name: string;
    createdByUserId?: string;
    status?: "verified" | "pending";
  },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("organizations", {
      orgId: `ORG-${Math.random().toString(36).slice(2, 8)}`,
      type: input.type,
      name: input.name,
      contactPerson: "Contact",
      phone: "+911234567890",
      email: `org-${Math.random().toString(36).slice(2, 8)}@rolesplit.test`,
      address: "1 Road",
      city: "Pune",
      status: input.status ?? "verified",
      createdAt: NOW,
      updatedAt: NOW,
      createdByUserId: input.createdByUserId as never,
    }),
  );
}

async function seedUser(
  t: TestApp,
  input: { role: string; organizationId?: string; roles?: string[] },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: `${input.role} account`,
      email: `${input.role}-${Math.random().toString(36).slice(2, 8)}@rolesplit.test`,
      role: input.role as never,
      roles: (input.roles ?? [input.role]) as never,
      organizationId: input.organizationId as never,
      city: "Pune",
      phone: "+919876500000",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

describe("role split: migration", () => {
  test("a verified blood_bank organization moves its account to the blood_bank role", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrg(t, { type: "blood_bank", name: "Sanjeevani Blood Bank" });
    const userId = await seedUser(t, { role: "red_cross", organizationId: org, roles: ["red_cross"] });

    const result = await t.mutation(internal.migrations.separateBloodBankRoles, {});
    expect(result.migrated).toBe(1);

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.role).toBe("blood_bank");
    expect(user?.roles).toContain("blood_bank");
    expect(user?.roles).not.toContain("red_cross");

    // The organization record itself is untouched.
    const organization = await t.run((ctx) => ctx.db.get(org));
    expect(organization?.type).toBe("blood_bank");
    expect(organization?.name).toBe("Sanjeevani Blood Bank");
  });

  test("a self-registered verified red_cross organization is a blood bank and migrates", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "red_cross" });
    const org = await seedOrg(t, {
      type: "red_cross",
      name: "Pre-split facility",
      createdByUserId: userId,
    });
    await t.run((ctx) => ctx.db.patch(userId, { organizationId: org }));

    const result = await t.mutation(internal.migrations.separateBloodBankRoles, {});
    expect(result.migrated).toBe(1);
    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.role).toBe("blood_bank");
  });

  test("an administrator-provisioned red_cross organization stays Red Cross", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedUser(t, { role: "admin" });
    const org = await seedOrg(t, {
      type: "red_cross",
      name: "Red Cross state branch",
      createdByUserId: admin,
    });
    const userId = await seedUser(t, { role: "red_cross", organizationId: org });

    const result = await t.mutation(internal.migrations.separateBloodBankRoles, {});
    expect(result.migrated).toBe(0);
    expect(result.keptRedCross).toBe(1);

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.role).toBe("red_cross");
  });

  test("an account without an organization is never reclassified from its name", async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) =>
      ctx.db.insert("users", {
        name: "Sanjeevani Blood Bank Director",
        email: "director@rolesplit.test",
        role: "red_cross",
        roles: ["red_cross"],
        city: "Pune",
        profileCompleted: true,
        createdAt: NOW,
      }),
    );

    const result = await t.mutation(internal.migrations.separateBloodBankRoles, {});
    expect(result.migrated).toBe(0);
    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.role).toBe("red_cross");
  });

  test("running the migration twice changes nothing the second time", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrg(t, { type: "blood_bank", name: "Repeat Bank" });
    const userId = await seedUser(t, { role: "red_cross", organizationId: org });

    await t.mutation(internal.migrations.separateBloodBankRoles, {});
    const second = await t.mutation(internal.migrations.separateBloodBankRoles, {});
    expect(second.migrated).toBe(0);

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.role).toBe("blood_bank");
    const audits = await t.run((ctx) =>
      ctx.db
        .query("auditLogs")
        .filter((q) => q.eq(q.field("action"), "account.role_migrated"))
        .collect(),
    );
    expect(audits).toHaveLength(1);
  });

  test("the preview reports the same decision without writing", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrg(t, { type: "blood_bank", name: "Preview Bank" });
    const userId = await seedUser(t, { role: "red_cross", organizationId: org });

    const preview = await t.query(internal.migrations.bloodBankRoleMigrationPreview, {});
    expect(preview.wouldMigrate.map((row) => row.userId)).toContain(userId as string);

    const user = await t.run((ctx) => ctx.db.get(userId));
    expect(user?.role).toBe("red_cross");
  });
});

describe("role split: permissions", () => {
  const requestArgs = {
    source: "hospital" as const,
    requestorName: "Dr Test",
    requestorType: "representative" as const,
    requesterPhone: "+919876543210",
    patientName: "Patient",
    patientRef: "MRN-1",
    hospitalName: "Client Supplied",
    city: "Pune",
    bloodGroup: "O+" as const,
    component: "red_cells" as const,
    units: 2,
    requiredBy: NOW + 6 * 3_600_000,
    urgency: "urgent" as const,
    reason: "Emergency surgery requires two units of packed red cells.",
    consent: true,
  };

  test("a blood_bank account creates a request for its own facility", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrg(t, { type: "blood_bank", name: "Verified Blood Bank" });
    const userId = await seedUser(t, { role: "blood_bank", organizationId: org });

    const result = await t
      .withIdentity({ subject: String(userId) })
      .mutation(api.requests.create, requestArgs);
    const row = await t.run((ctx) => ctx.db.get(result.id));
    expect(row?.requestingInstitutionName).toBe("Verified Blood Bank");
    expect(row?.requestingInstitutionType).toBe("blood_bank");
  });

  test("a Red Cross oversight account cannot create a request", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrg(t, { type: "red_cross", name: "Red Cross Branch" });
    const userId = await seedUser(t, { role: "red_cross", organizationId: org });

    await expect(
      t.withIdentity({ subject: String(userId) }).mutation(api.requests.create, requestArgs),
    ).rejects.toThrow(/Red Cross oversight|organization type/i);
  });

  test("a blood_bank account cannot create a request for a hospital organization", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrg(t, { type: "hospital", name: "Some Hospital" });
    const userId = await seedUser(t, { role: "blood_bank", organizationId: org });

    await expect(
      t.withIdentity({ subject: String(userId) }).mutation(api.requests.create, requestArgs),
    ).rejects.toThrow(/organization type/i);
  });

  test("Red Cross cannot book an ambulance but a Blood Bank can", async () => {
    const t = convexTest(schema, modules);
    const bankOrg = await seedOrg(t, { type: "blood_bank", name: "Booking Bank" });
    const rcOrg = await seedOrg(t, { type: "red_cross", name: "Booking Red Cross" });
    const bank = await seedUser(t, { role: "blood_bank", organizationId: bankOrg });
    const redCross = await seedUser(t, { role: "red_cross", organizationId: rcOrg });

    const bankResult = await t
      .withIdentity({ subject: String(bank) })
      .mutation(api.ambulances.createEmergencyBooking, {
        pickupLat: 18.521,
        pickupLng: 73.856,
        clientRequestId: "bank-booking",
      });
    expect(bankResult.bookingRef).toMatch(/^AMB-/);

    await expect(
      t.withIdentity({ subject: String(redCross) }).mutation(
        api.ambulances.createEmergencyBooking,
        {
          pickupLat: 18.521,
          pickupLng: 73.856,
          clientRequestId: "rc-booking",
        },
      ),
    ).rejects.toThrow(/not authorized|not permitted|role/i);
  });
});

describe("requestor retirement", () => {
  test("a legacy requestor cannot create a blood request", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "requestor", roles: ["requestor"] });

    await expect(
      t
        .withIdentity({ subject: String(userId) })
        .mutation(api.requests.create, {
          source: "hospital",
          requestorName: "Legacy",
          requestorType: "family",
          requesterPhone: "+919876543210",
          patientName: "Patient",
          patientRef: "MRN-1",
          hospitalName: "Somewhere",
          city: "Pune",
          bloodGroup: "O+",
          component: "red_cells",
          units: 1,
          requiredBy: NOW + 3_600_000,
          urgency: "urgent",
          reason: "Emergency surgery requires a unit of packed red cells.",
          consent: true,
        }),
    ).rejects.toThrow(/cannot create one|hospital or blood bank/i);
  });

  test("a legacy requestor resolves to the community workspace and is audited", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "requestor", roles: ["requestor"] });
    const as = t.withIdentity({ subject: String(userId) });

    const before = await as.query(api.migrations.myLegacyStatus, {});
    expect(before.isLegacyRequestor).toBe(true);
    expect(before.canCreateBloodRequests).toBe(false);

    const result = await as.mutation(api.migrations.resolveLegacyRequestorAccount, {});
    expect(result.resolved).toBe(true);

    const after = await as.query(api.migrations.myLegacyStatus, {});
    expect(after.isLegacyRequestor).toBe(false);
    expect(after.role).toBe("community");
    expect(after.canCreateBloodRequests).toBe(false);

    const audits = await t.run((ctx) =>
      ctx.db
        .query("auditLogs")
        .filter((q) => q.eq(q.field("action"), "account.legacy_role_resolved"))
        .collect(),
    );
    expect(audits).toHaveLength(1);
  });

  test("the audit report shows the legacy posture and grants nothing", async () => {
    const t = convexTest(schema, modules);
    await seedUser(t, { role: "requestor", roles: ["requestor"] });

    const report = await t.query(internal.migrations.legacyRequestorReport, {});
    expect(report.usersWithLegacyRole.length).toBe(1);
    expect(report.requestorCanCreateRequests).toBe(false);
    expect(report.requestorIsSelectableAtRegistration).toBe(false);
  });
});
