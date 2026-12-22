import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./bloodTests.ts": () => import("../src/convex/bloodTests"),
  "./memberRecords.ts": () => import("../src/convex/memberRecords"),
  "./hospitalOps.ts": () => import("../src/convex/hospitalOps"),
  "./lib/family.ts": () => import("../src/convex/lib/family"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/memberIdentity.ts": () => import("../src/convex/lib/memberIdentity"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/sendEmail.ts": () => import("../src/convex/lib/sendEmail"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

function istToday() {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

function addDays(ymd: string, days: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

async function seedMember(t: TestApp, memberId: string, name: string, email: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name,
      email,
      role: "community",
      roles: ["community", "guardian"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("memberIds", {
      userId,
      memberId,
      stateCode: memberId.split("-")[0],
      districtCode: memberId.split("-")[1],
      roleAtCreation: "member",
      createdAt: NOW,
    });
    await ctx.db.insert("lifeLinkIds", {
      userId,
      lifeLinkId: memberId,
      roleAtCreation: "member",
      createdAt: NOW,
    });
    await ctx.db.insert("memberProfiles", {
      userId,
      fullName: name,
      phone: "+919876543210",
      dateOfBirth: "1992-04-15",
      state: "Maharashtra",
      district: "Pune",
      pincode: "411001",
      aadhaarToken: "token",
      aadhaarLast4: "1234",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return userId;
  });
}

async function seedHospital(t: TestApp, name: string, orgId: string) {
  return await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      orgId,
      type: "hospital",
      name,
      contactPerson: "Admin",
      phone: "+911234567890",
      email: `${orgId.toLowerCase()}@hospital.test`,
      address: "1 Hospital Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const staffId = await ctx.db.insert("users", {
      name: `${name} admin`,
      email: `staff-${orgId.toLowerCase()}@hospital.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("hospitalAdminSessions", {
      organizationId,
      userId: staffId,
      expiresAt: Date.now() + 3_600_000,
      createdAt: Date.now(),
    });
    return { organizationId, staffId };
  });
}

function bookingArgs(overrides: Record<string, unknown> = {}) {
  return {
    testId: "cbc",
    date: addDays(istToday(), 1),
    timeSlot: "07:00–09:00",
    addressLine: "Flat 4, Sunrise Apartments, MG Road",
    city: "Pune",
    state: "Maharashtra",
    pincode: "411001",
    phone: "+91 98765 43210",
    ...overrides,
  };
}

describe("blood test home sample collection", () => {
  test("requires sign-in and lists real tests and packages", async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.bloodTests.listCatalog, {})).rejects.toThrow(/signed in/i);
    const userId = await seedMember(t, "MH-PUN-A1B2C", "Asha Rao", "asha@test.local");
    const catalog = await t
      .withIdentity({ subject: userId })
      .query(api.bloodTests.listCatalog, {});
    expect(catalog.tests.length).toBeGreaterThanOrEqual(8);
    expect(catalog.tests.some((item) => item.kind === "Package")).toBe(true);
    expect(catalog.note).toMatch(/phlebotomist|sample-collection professional/i);
    expect(catalog.note).toMatch(/not a blood donation/i);
  });

  test("books a real home collection request with validation and Member ID", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedMember(t, "MH-PUN-A1B2C", "Asha Rao", "asha@test.local");
    const asMember = t.withIdentity({ subject: userId });

    await expect(
      asMember.mutation(api.bloodTests.bookHomeCollection, bookingArgs({ testId: "fake-test" })),
    ).rejects.toThrow(/Select an available blood test/i);
    await expect(
      asMember.mutation(api.bloodTests.bookHomeCollection, bookingArgs({ date: "2020-01-01" })),
    ).rejects.toThrow(/cannot be in the past/i);
    await expect(
      asMember.mutation(
        api.bloodTests.bookHomeCollection,
        bookingArgs({ date: addDays(istToday(), 60) }),
      ),
    ).rejects.toThrow(/within the next/i);
    await expect(
      asMember.mutation(api.bloodTests.bookHomeCollection, bookingArgs({ timeSlot: "03:00–04:00" })),
    ).rejects.toThrow(/available home collection time slot/i);
    await expect(
      asMember.mutation(api.bloodTests.bookHomeCollection, bookingArgs({ pincode: "012345" })),
    ).rejects.toThrow(/PIN code/i);

    const booked = await asMember.mutation(api.bloodTests.bookHomeCollection, bookingArgs());
    expect(booked.status).toBe("requested");
    expect(booked.reference).toBe("BTH-00001");

    const rows = await asMember.query(api.bloodTests.myBookings, {});
    expect(rows).toHaveLength(1);
    expect(rows[0].memberId).toBe("MH-PUN-A1B2C");
    expect(rows[0].status).toBe("requested");
    expect(rows[0].testName).toBe("Complete Blood Count (CBC)");

    // Same Member, same date and slot cannot create a duplicate active booking.
    await expect(
      asMember.mutation(api.bloodTests.bookHomeCollection, bookingArgs()),
    ).rejects.toThrow(/already requested/i);

    // Another Member cannot see or cancel this booking.
    const otherId = await seedMember(t, "MH-PUN-Z9Y8X", "Rohan Mehta", "rohan@test.local");
    const asOther = t.withIdentity({ subject: otherId });
    expect(await asOther.query(api.bloodTests.myBookings, {})).toHaveLength(0);
    await expect(
      asOther.mutation(api.bloodTests.cancelBooking, { bookingId: booked.bookingId }),
    ).rejects.toThrow(/not found for your account/i);

    // The owner can cancel.
    await asMember.mutation(api.bloodTests.cancelBooking, { bookingId: booked.bookingId });
    const after = await asMember.query(api.bloodTests.myBookings, {});
    expect(after[0].status).toBe("cancelled");
  });
});

describe("Member bills and reports isolation", () => {
  test("a Member without a donor profile can receive and view a bill by Member ID only", async () => {
    const t = convexTest(schema, modules);
    const { staffId } = await seedHospital(t, "Sunrise Care", "ORG-MEM");
    const ashaId = await seedMember(t, "MH-PUN-A1B2C", "Asha Rao", "asha@test.local");
    const rohanId = await seedMember(t, "MH-PUN-Z9Y8X", "Rohan Mehta", "rohan@test.local");

    const bill = await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.createBill, {
      donorId: "MH-PUN-A1B2C",
      patientName: "Asha Rao",
      items: [{ service: "Consultation", quantity: 2, rate: 500 }],
    });

    const asha = t.withIdentity({ subject: ashaId });
    const ownBills = await asha.query(api.memberRecords.myHospitalBills, {});
    expect(ownBills).toHaveLength(1);
    expect(ownBills[0].hospitalName).toBe("Sunrise Care");
    expect(ownBills[0].billNumber).toBe(bill.billNumber);
    expect(ownBills[0].total).toBe(1000);
    expect(ownBills[0].statusLabel).toBe("Unpaid");

    // A partial payment is shown to the owner.
    await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.recordCashPayment, {
      billId: bill.billId,
      amount: 400,
    });
    const afterPay = await asha.query(api.memberRecords.myHospitalBills, {});
    expect(afterPay[0].statusLabel).toBe("Partially paid");
    expect(afterPay[0].remaining).toBe(600);
    expect(afterPay[0].payments).toHaveLength(1);

    // Another Member sees no bill.
    const rohan = t.withIdentity({ subject: rohanId });
    expect(await rohan.query(api.memberRecords.myHospitalBills, {})).toHaveLength(0);
  });

  test("hospital lab reports are visible only to the owning Member", async () => {
    const t = convexTest(schema, modules);
    const { organizationId } = await seedHospital(t, "Sunrise Care", "ORG-MEM");
    const ashaId = await seedMember(t, "MH-PUN-A1B2C", "Asha Rao", "asha@test.local");
    const rohanId = await seedMember(t, "MH-PUN-Z9Y8X", "Rohan Mehta", "rohan@test.local");

    await t.run(async (ctx) => {
      await ctx.db.insert("hospitalLabReports", {
        organizationId,
        donorId: "MH-PUN-A1B2C",
        donorUserId: ashaId,
        patientName: "Asha Rao",
        testName: "Complete Blood Count (CBC)",
        reportDate: istToday(),
        summary: "All values within normal range.",
        resultStatus: "Normal",
        uploadedByLabel: "Laboratory",
        createdAt: NOW,
      });
      await ctx.db.insert("hospitalLabReports", {
        organizationId,
        donorId: "MH-PUN-Z9Y8X",
        donorUserId: rohanId,
        patientName: "Rohan Mehta",
        testName: "Lipid Profile",
        reportDate: istToday(),
        summary: "Borderline cholesterol.",
        uploadedByLabel: "Laboratory",
        createdAt: NOW + 1,
      });
    });

    const ashaReports = await t
      .withIdentity({ subject: ashaId })
      .query(api.memberRecords.myHospitalReports, {});
    expect(ashaReports).toHaveLength(1);
    expect(ashaReports[0].title).toBe("Complete Blood Count (CBC)");
    expect(ashaReports[0].category).toBe("Laboratory report");
    expect(ashaReports[0].hospitalName).toBe("Sunrise Care");
    expect(ashaReports[0].status).toBe("Normal");

    const rohanReports = await t
      .withIdentity({ subject: rohanId })
      .query(api.memberRecords.myHospitalReports, {});
    expect(rohanReports).toHaveLength(1);
    expect(rohanReports[0].title).toBe("Lipid Profile");

    await expect(t.query(api.memberRecords.myHospitalReports, {})).rejects.toThrow(
      /signed in/i,
    );
  });
});
