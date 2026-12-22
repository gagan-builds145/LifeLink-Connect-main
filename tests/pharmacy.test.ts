import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Pharmacy role. A pharmacy types a donor ID and reads only the medicine
 * receipt a hospital doctor sent for that donor. No other donor record is
 * reachable, and a non-pharmacy account is refused.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./pharmacy.ts": () => import("../src/convex/pharmacy"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedHospital(t: TestApp) {
  const orgId = await t.run(
    async (ctx) =>
      await ctx.db.insert("organizations", {
        orgId: "ORG-PHARM-HOSP",
        type: "hospital",
        name: "Receipt Hospital",
        contactPerson: "Admin",
        phone: "+911234567890",
        email: "receipts@appt.test",
        address: "1 Clinic Road",
        city: "Pune",
        status: "verified",
        createdAt: NOW,
        updatedAt: NOW,
      }),
  );
  const staffId = await t.run(
    async (ctx) =>
      await ctx.db.insert("users", {
        name: "Doctor staff",
        email: "doctor@appt.test",
        role: "hospital",
        roles: ["hospital"],
        organizationId: orgId,
        city: "Pune",
        profileCompleted: true,
        createdAt: NOW,
      }),
  );
  // A doctor account at the same hospital issues the prescription.
  const doctorId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", {
      name: "Dr. A. Rao",
      email: "dr.rao@appt.test",
      role: "doctor",
      roles: ["community", "doctor"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("doctorProfiles", {
      userId: id,
      doctorId: "REC-DOC-0001",
      hospitalOrgId: orgId,
      hospitalName: "Receipt Hospital",
      donorId: "LL-D-0001",
      fullName: "Dr. A. Rao",
      email: "dr.rao@appt.test",
      active: true,
      createdAt: NOW,
    });
    return id;
  });
  return { orgId, staffId, doctorId };
}

async function seedDonor(t: TestApp, donorId: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: `Donor ${donorId}`,
      email: `${donorId.toLowerCase()}@appt.test`,
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName: `Donor ${donorId}`,
      bloodGroup: "O+",
      dateOfBirth: "1994-05-10",
      phone: "+919876543210",
      email: `${donorId.toLowerCase()}@appt.test`,
      address: "12 MG Road",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return userId;
  });
}

describe("pharmacy medicine receipt lookup", () => {
  test("a pharmacy reads only the receipt for the typed donor ID", async () => {
    const t = convexTest(schema, modules);
    const { doctorId } = await seedHospital(t);
    await seedDonor(t, "LL-D-1001");
    await seedDonor(t, "LL-D-1002");

    const pharmacyUser = await t.run(
      async (ctx) =>
        await ctx.db.insert("users", {
          name: "City Pharmacy",
          email: "pharmacy@appt.test",
          role: "pharmacy",
          roles: ["pharmacy"],
          city: "Pune",
          profileCompleted: true,
          createdAt: NOW,
        }),
    );
    await t.run(
      async (ctx) =>
        await ctx.db.insert("pharmacyProfiles", {
          userId: pharmacyUser,
          name: "City Pharmacy",
          licenceNumber: "MH-PH-2231",
          phone: "+919876500001",
          city: "Pune",
          address: "5 Market Road",
          createdAt: NOW,
          updatedAt: NOW,
        }),
    );

    const issued = await t.withIdentity({ subject: doctorId }).mutation(api.pharmacy.issueReceipt, {
      donorId: "ll-d-1001",
      items: [
        { name: "Ferrous sulphate", dose: "200 mg", quantity: "30 tablets", instructions: "After food" },
        { name: "Folic acid", dose: "5 mg", quantity: "30 tablets" },
      ],
    });
    expect(issued.items).toBe(2);

    const lookup = await t
      .withIdentity({ subject: pharmacyUser })
      .query(api.pharmacy.lookupReceipts, { donorId: "LL-D-1001" });
    expect(lookup.donorId).toBe("LL-D-1001");
    expect(lookup.receipts).toHaveLength(1);
    expect(lookup.receipts[0].doctorId).toBe("REC-DOC-0001");
    expect(lookup.receipts[0].doctorName).toBe("Dr. A. Rao");
    expect(lookup.receipts[0].hospitalName).toBe("Receipt Hospital");
    expect(lookup.receipts[0].items[0].name).toBe("Ferrous sulphate");
    // Only the receipt fields are returned: no phone, blood group or address.
    expect(Object.keys(lookup.receipts[0]).sort()).toEqual(
      ["_id", "createdAt", "doctorId", "doctorName", "hospitalCity", "hospitalName", "items"].sort(),
    );

    // Another donor has no receipt.
    const other = await t
      .withIdentity({ subject: pharmacyUser })
      .query(api.pharmacy.lookupReceipts, { donorId: "LL-D-1002" });
    expect(other.receipts).toHaveLength(0);
  });

  test("only a doctor can prescribe, and a donor account cannot read receipts", async () => {
    const t = convexTest(schema, modules);
    const { staffId, doctorId } = await seedHospital(t);
    const donorUser = await seedDonor(t, "LL-D-1003");

    await expect(
      t.withIdentity({ subject: donorUser }).query(api.pharmacy.lookupReceipts, {
        donorId: "LL-D-1003",
      }),
    ).rejects.toThrow(/not authorized/);

    // The hospital itself cannot prescribe: only a doctor can.
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.pharmacy.issueReceipt, {
        donorId: "LL-D-1003",
        items: [{ name: "Iron", dose: "1 tab", quantity: "10" }],
      }),
    ).rejects.toThrow(/not authorized/);

    await expect(
      t.withIdentity({ subject: doctorId }).mutation(api.pharmacy.issueReceipt, {
        donorId: "LL-D-9999",
        items: [{ name: "Iron", dose: "1 tab", quantity: "10" }],
      }),
    ).rejects.toThrow(/No Member has that Member ID/);

    await expect(
      t.withIdentity({ subject: doctorId }).mutation(api.pharmacy.issueReceipt, {
        donorId: "LL-D-1003",
        items: [],
      }),
    ).rejects.toThrow(/between 1 and/);
  });
});
