import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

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
  const orgId = await t.run(async (ctx) =>
    ctx.db.insert("organizations", {
      orgId: "ORG-DR-RECEIPT",
      type: "hospital",
      name: "Receipt Hospital",
      contactPerson: "Admin",
      phone: "+911234567890",
      email: "receipts@dr.test",
      address: "1 Clinic Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  const staffId = await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: "Hospital staff",
      email: "staff@dr.test",
      role: "hospital",
      roles: ["hospital"],
      organizationId: orgId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
  return { orgId, staffId };
}

async function seedDonor(t: TestApp, donorId: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: `Donor ${donorId}`,
      email: `${donorId.toLowerCase()}@dr.test`,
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
      email: `${donorId.toLowerCase()}@dr.test`,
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

async function seedDoctor(t: TestApp, email: string, donorId: string, orgId: any, doctorId: string) {
  const userId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", {
      name: "Dr. Meera Rao",
      email,
      role: "community",
      roles: ["community", "doctor"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("doctorProfiles", {
      userId: id,
      hospitalOrgId: orgId,
      doctorId,
      donorId,
      fullName: "Dr. Meera Rao",
      email,
      active: true,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return id;
  });
  return userId;
}

describe("doctor ID on medicine receipts", () => {
  test("issueReceipt stores the selected doctor ID", async () => {
    const t = convexTest(schema, modules);
    const { staffId } = await seedHospital(t);
    await seedDonor(t, "LL-D-3001");

    const issued = await t.withIdentity({ subject: staffId }).mutation(api.pharmacy.issueReceipt, {
      donorId: "LL-D-3001",
      doctorName: "Dr. Meera Rao",
      doctorId: "RUB-DOC-0001",
      items: [{ name: "Iron", dose: "1 tab", quantity: "10" }],
    });
    expect(issued.items).toBe(1);

    const stored = await t.run(async (ctx) => await ctx.db.query("medicineReceipts").collect());
    expect(stored).toHaveLength(1);
    expect(stored[0].doctorId).toBe("RUB-DOC-0001");
  });

  test("myIssuedReceipts returns only that doctor's own receipts", async () => {
    const t = convexTest(schema, modules);
    const { orgId, staffId } = await seedHospital(t);
    await seedDonor(t, "LL-D-3001");
    await seedDonor(t, "LL-D-3002");

    const doctorA = await seedDoctor(t, "meera@dr.test", "LL-D-3001", orgId, "RUB-DOC-0001");
    const doctorB = await seedDoctor(t, "other@dr.test", "LL-D-3002", orgId, "RUB-DOC-0002");

    await t.withIdentity({ subject: staffId }).mutation(api.pharmacy.issueReceipt, {
      donorId: "LL-D-3001",
      doctorName: "Dr. Meera Rao",
      doctorId: "RUB-DOC-0001",
      items: [{ name: "Iron", dose: "1 tab", quantity: "10" }],
    });
    await t.withIdentity({ subject: staffId }).mutation(api.pharmacy.issueReceipt, {
      donorId: "LL-D-3002",
      doctorName: "Dr. Other",
      doctorId: "RUB-DOC-0002",
      items: [{ name: "Vitamin D", dose: "1 tab", quantity: "5" }],
    });

    const aList = await t.withIdentity({ subject: doctorA }).query(api.pharmacy.myIssuedReceipts, {});
    expect(aList).toHaveLength(1);
    expect(aList[0].doctorId).toBe("RUB-DOC-0001");
    expect(aList[0].donorId).toBe("LL-D-3001");

    const bList = await t.withIdentity({ subject: doctorB }).query(api.pharmacy.myIssuedReceipts, {});
    expect(bList).toHaveLength(1);
    expect(bList[0].doctorId).toBe("RUB-DOC-0002");
    expect(bList[0].donorId).toBe("LL-D-3002");
  });
});
