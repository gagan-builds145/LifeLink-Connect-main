import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Donor directory scope.
 *
 * A blood bank works at its own premises: it may only list donors it has itself
 * collected from, i.e. donors with a donation recorded against its organization.
 * The other institutions that already read the directory keep the network view.
 * Getting this wrong leaks the whole network's donor roster to one facility.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./donors.ts": () => import("../src/convex/donors"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;

const NOW = Date.now();

async function seedOrganization(
  t: TestApp,
  type: "red_cross" | "blood_bank" | "hospital",
  name: string,
) {
  return await t.run(async (ctx) =>
    await ctx.db.insert("organizations", {
      orgId: `ORG-${name.replace(/\s+/g, "-")}`,
      type,
      name,
      contactPerson: "Contact Person",
      phone: "+911234567890",
      email: `${name.replace(/\s+/g, ".").toLowerCase()}@dirscope.test`,
      address: "1 Facility Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
}

async function seedUser(
  t: TestApp,
  role: "blood_bank" | "red_cross" | "admin",
  organizationId?: Awaited<ReturnType<typeof seedOrganization>>,
) {
  return await t.run(async (ctx) =>
    await ctx.db.insert("users", {
      name: `${role} account`,
      email: `${role}-${Math.random().toString(36).slice(2, 8)}@dirscope.test`,
      role,
      roles: [role],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

async function seedDonor(t: TestApp, donorId: string, phone: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: `Donor ${donorId}`,
      email: `${donorId.toLowerCase()}@dirscope.test`,
      role: "community",
      roles: ["community"],
      phone,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const donorProfileId = await ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName: `Donor ${donorId}`,
      bloodGroup: "O+",
      dateOfBirth: "1994-05-10",
      phone,
      email: `${donorId.toLowerCase()}@dirscope.test`,
      address: "12 MG Road, Pune",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
    });
    return { userId, donorProfileId };
  });
}

async function recordDonationFor(
  t: TestApp,
  donor: { userId: Awaited<ReturnType<typeof seedDonor>>["userId"]; donorProfileId: Awaited<ReturnType<typeof seedDonor>>["donorProfileId"] },
  organizationId: Awaited<ReturnType<typeof seedOrganization>>,
  recordedByUserId: Awaited<ReturnType<typeof seedUser>>,
) {
  await t.run(async (ctx) => {
    await ctx.db.insert("donations", {
      donorProfileId: donor.donorProfileId,
      donorUserId: donor.userId,
      organizationId,
      donationDate: "2026-01-05",
      component: "whole_blood",
      units: 1,
      recordedByUserId,
      createdAt: NOW,
    });
  });
}

describe("donor directory: blood banks see only their own donors", () => {
  test("a blood bank lists donors donated at its own bank, not the network", async () => {
    const t = convexTest(schema, modules);
    const bankOrg = await seedOrganization(t, "blood_bank", "Pune Blood Bank");
    const otherBankOrg = await seedOrganization(t, "blood_bank", "Mumbai Blood Bank");
    const bankUser = await seedUser(t, "blood_bank", bankOrg);
    const otherBankUser = await seedUser(t, "blood_bank", otherBankOrg);

    const ownDonor = await seedDonor(t, "LL-D-8001", "+919800000001");
    const foreignDonor = await seedDonor(t, "LL-D-8002", "+919800000002");
    const untouchedDonor = await seedDonor(t, "LL-D-8003", "+919800000003");

    await recordDonationFor(t, ownDonor, bankOrg, bankUser);
    await recordDonationFor(t, foreignDonor, otherBankOrg, otherBankUser);

    const asBank = t.withIdentity({ subject: String(bankUser) });
    const rows = await asBank.query(api.donors.directory, {});

    expect(rows.map((r) => r.donorId)).toEqual(["LL-D-8001"]);
    expect(rows[0].fullName).toBe("Donor LL-D-8001");
    expect(rows[0].phone).toBe("+919800000001");

    // The donor with no donation anywhere is not in the network roster yet.
    expect(rows.some((r) => r.donorId === untouchedDonor.donorProfileId)).toBe(false);
  });

  test("a blood bank with no donations yet gets an empty list, not an error", async () => {
    const t = convexTest(schema, modules);
    const bankOrg = await seedOrganization(t, "blood_bank", "Empty Blood Bank");
    const bankUser = await seedUser(t, "blood_bank", bankOrg);
    await seedDonor(t, "LL-D-8101", "+919800000011");

    const rows = await t
      .withIdentity({ subject: String(bankUser) })
      .query(api.donors.directory, {});
    expect(rows).toEqual([]);
  });

  test("a blood bank account without an organization gets an empty list", async () => {
    const t = convexTest(schema, modules);
    const bankUser = await seedUser(t, "blood_bank", undefined);
    await seedDonor(t, "LL-D-8201", "+919800000021");

    const rows = await t
      .withIdentity({ subject: String(bankUser) })
      .query(api.donors.directory, {});
    expect(rows).toEqual([]);
  });

  test("a blood bank facility holding the red_cross role is still scoped to its own donations", async () => {
    const t = convexTest(schema, modules);
    const bankOrg = await seedOrganization(t, "blood_bank", "Facility Blood Bank");
    const otherBankOrg = await seedOrganization(t, "blood_bank", "Other Blood Bank");
    // Blood bank facilities are provisioned with the red_cross role; the
    // organization type is what makes them a blood bank.
    const facilityUser = await seedUser(t, "red_cross", bankOrg);
    const otherUser = await seedUser(t, "blood_bank", otherBankOrg);

    const ownDonor = await seedDonor(t, "LL-D-8401", "+919800000041");
    const foreignDonor = await seedDonor(t, "LL-D-8402", "+919800000042");
    await recordDonationFor(t, ownDonor, bankOrg, facilityUser);
    await recordDonationFor(t, foreignDonor, otherBankOrg, otherUser);

    const rows = await t
      .withIdentity({ subject: String(facilityUser) })
      .query(api.donors.directory, {});
    expect(rows.map((r) => r.donorId)).toEqual(["LL-D-8401"]);
  });

  test("red cross and admin still see the whole network", async () => {
    const t = convexTest(schema, modules);
    const bankOrg = await seedOrganization(t, "blood_bank", "Kothrud Blood Bank");
    const rcOrg = await seedOrganization(t, "red_cross", "Red Cross Pune");
    const bankUser = await seedUser(t, "blood_bank", bankOrg);
    const rcUser = await seedUser(t, "red_cross", rcOrg);
    const adminUser = await seedUser(t, "admin", undefined);

    const ownDonor = await seedDonor(t, "LL-D-8301", "+919800000031");
    const foreignDonor = await seedDonor(t, "LL-D-8302", "+919800000032");
    await recordDonationFor(t, ownDonor, bankOrg, bankUser);
    await recordDonationFor(t, foreignDonor, rcOrg, rcUser);

    for (const userId of [rcUser, adminUser]) {
      const rows = await t
        .withIdentity({ subject: String(userId) })
        .query(api.donors.directory, {});
      expect(rows.map((r) => r.donorId).sort()).toEqual(["LL-D-8301", "LL-D-8302"]);
    }
  });

  test("community, donor and guardian accounts are still rejected", async () => {
    const t = convexTest(schema, modules);
    for (const role of ["community", "donor", "guardian"] as const) {
      const userId = await t.run(
        async (ctx) =>
          await ctx.db.insert("users", {
            name: `${role} account`,
            email: `${role}-${Math.random().toString(36).slice(2, 8)}@dirscope.test`,
            role,
            roles: [role],
            profileCompleted: true,
            createdAt: NOW,
          }),
      );
      let failed = false;
      try {
        await t.withIdentity({ subject: String(userId) }).query(api.donors.directory, {});
      } catch {
        failed = true;
      }
      expect(failed).toBe(true);
    }
  });
});
