import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./donors.ts": () => import("../src/convex/donors"),
  "./members.ts": () => import("../src/convex/members"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/memberIdentity.ts": () => import("../src/convex/lib/memberIdentity"),
  "./lib/password.ts": () => import("../src/convex/lib/password"),
  "./lib/sendEmail.ts": () => import("../src/convex/lib/sendEmail"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedRecords(t: TestApp) {
  return await t.run(async (ctx) => {
    const orgId = await ctx.db.insert("organizations", {
      orgId: "HOSP-ISO-001",
      type: "hospital",
      name: "Isolation Test Hospital",
      contactPerson: "Hospital Admin",
      phone: "+911234567890",
      email: "hospital@isolation.test",
      address: "1 Hospital Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const pharmacyUser = await ctx.db.insert("users", {
      name: "Dr. Prescriber",
      email: "doctor@isolation.test",
      role: "doctor",
      roles: ["doctor"],
      profileCompleted: true,
      createdAt: NOW,
    });

    const seedMember = async (
      email: string,
      donorId: string,
      memberId: string,
      fullName: string,
      phone: string,
    ) => {
      const userId = await ctx.db.insert("users", {
        name: fullName,
        email,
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
        fullName,
        bloodGroup: "O+",
        dateOfBirth: "1992-04-12",
        phone,
        email,
        address: "12 Test Road",
        city: "Pune",
        available: true,
        shareContact: true,
        bloodGroupSource: "self_declared",
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("memberIds", {
        userId,
        memberId,
        stateCode: "MH",
        districtCode: "PUN",
        roleAtCreation: "community",
        createdAt: NOW,
      });
      await ctx.db.insert("memberProfiles", {
        userId,
        fullName,
        phone,
        dateOfBirth: "1992-04-12",
        state: "Maharashtra",
        district: "Pune",
        pincode: "411001",
        aadhaarToken: `token-${memberId}`,
        aadhaarLast4: memberId === "MH-PUN-AAAAA" ? "1234" : "5678",
        createdAt: NOW,
        updatedAt: NOW,
      });
      return { userId, donorProfileId, donorId, memberId };
    };

    const memberA = await seedMember(
      "member-a@isolation.test",
      "LL-D-ISO0001",
      "MH-PUN-AAAAA",
      "Asha Member",
      "+919876510001",
    );
    const memberB = await seedMember(
      "member-b@isolation.test",
      "LL-D-ISO0002",
      "MH-PUN-BBBBB",
      "Bharat Member",
      "+919876510002",
    );

    await ctx.db.insert("donations", {
      donorProfileId: memberA.donorProfileId,
      donorUserId: memberA.userId,
      organizationId: orgId,
      donationDate: "2026-01-15",
      component: "whole_blood",
      units: 1,
      recordedByUserId: pharmacyUser,
      createdAt: NOW - 86_400_000,
    });
    await ctx.db.insert("donations", {
      donorProfileId: memberB.donorProfileId,
      donorUserId: memberB.userId,
      organizationId: orgId,
      donationDate: "2026-02-20",
      component: "plasma",
      units: 2,
      recordedByUserId: pharmacyUser,
      createdAt: NOW - 3_600_000,
    });

    await ctx.db.insert("medicineReceipts", {
      donorId: memberA.memberId,
      hospitalOrgId: orgId,
      issuedByUserId: pharmacyUser,
      doctorName: "Dr. Prescriber",
      items: [
        { name: "Paracetamol", dose: "500 mg", quantity: "10 tablets" },
      ],
      createdAt: NOW - 1000,
    });
    await ctx.db.insert("medicineReceipts", {
      donorId: memberB.memberId,
      hospitalOrgId: orgId,
      issuedByUserId: pharmacyUser,
      doctorName: "Dr. Prescriber",
      items: [{ name: "Cetirizine", dose: "10 mg", quantity: "5 tablets" }],
      createdAt: NOW - 500,
    });

    return { memberA, memberB };
  });
}

describe("donation history isolation", () => {
  test("Member A sees only their own donation history and Member B sees only theirs", async () => {
    const t = convexTest(schema, modules);
    const { memberA, memberB } = await seedRecords(t);

    const historyA = await t
      .withIdentity({ subject: memberA.userId })
      .query(api.donors.myDonations, {});
    expect(historyA.donations).toHaveLength(1);
    expect(historyA.donations[0].component).toBe("whole_blood");
    expect(historyA.donations[0].units).toBe(1);
    expect(historyA.totalUnits).toBe(1);

    const historyB = await t
      .withIdentity({ subject: memberB.userId })
      .query(api.donors.myDonations, {});
    expect(historyB.donations).toHaveLength(1);
    expect(historyB.donations[0].component).toBe("plasma");
    expect(historyB.donations[0].units).toBe(2);
    expect(historyB.donations.some((row) => row.component === "whole_blood")).toBe(false);
  });

  test("unauthorized callers cannot read any donation history", async () => {
    const t = convexTest(schema, modules);
    await seedRecords(t);
    await expect(t.query(api.donors.myDonations, {})).rejects.toThrow(/signed in/);
    await expect(
      t.withIdentity({ subject: "missing-user" }).query(api.donors.myDonations, {}),
    ).rejects.toThrow(/account could not be found/);
  });
});

describe("prescription isolation", () => {
  test("Member A sees their prescriptions and Member B cannot access Member A's prescriptions", async () => {
    const t = convexTest(schema, modules);
    const { memberA, memberB } = await seedRecords(t);

    const prescriptionsA = await t
      .withIdentity({ subject: memberA.userId })
      .query(api.members.myPrescriptions, {});
    expect(prescriptionsA).toHaveLength(1);
    expect(prescriptionsA[0].items[0].name).toBe("Paracetamol");
    expect(prescriptionsA[0].hospitalName).toBe("Isolation Test Hospital");

    const prescriptionsB = await t
      .withIdentity({ subject: memberB.userId })
      .query(api.members.myPrescriptions, {});
    expect(prescriptionsB).toHaveLength(1);
    expect(prescriptionsB[0].items[0].name).toBe("Cetirizine");
    expect(prescriptionsB.some((row) => row.items[0]?.name === "Paracetamol")).toBe(false);
  });

  test("unauthorized callers cannot read prescriptions", async () => {
    const t = convexTest(schema, modules);
    await seedRecords(t);
    await expect(t.query(api.members.myPrescriptions, {})).rejects.toThrow(/signed in/);
    await expect(
      t.withIdentity({ subject: "missing-user" }).query(api.members.myPrescriptions, {}),
    ).rejects.toThrow(/account could not be found/);
  });
});
