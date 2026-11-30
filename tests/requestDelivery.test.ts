import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Blood request delivery.
 *
 * A created request is not proof of delivery. Every assertion here reads the
 * persisted delivery receipts (`requestDeliveries`), the recipient accounts'
 * `notifications`, or the scoping rules of the read queries.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./requests.ts": () => import("../src/convex/requests"),
  "./validators.ts": () => import("../src/convex/validators"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/community.ts": () => import("../src/convex/lib/community"),
  "./lib/stockWatch.ts": () => import("../src/convex/lib/stockWatch"),
  "./lib/requestLifecycle.ts": () => import("../src/convex/lib/requestLifecycle"),
  "./lib/requestDelivery.ts": () => import("../src/convex/lib/requestDelivery"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const TODAY = new Date().toISOString().slice(0, 10);
const EXPIRY = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

async function org(
  t: TestApp,
  input: { type: "hospital" | "blood_bank" | "red_cross"; name: string; city?: string },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("organizations", {
      orgId: `ORG-${Math.random().toString(36).slice(2, 8)}`,
      type: input.type,
      name: input.name,
      contactPerson: "Contact",
      phone: "+911234567890",
      email: `org-${Math.random().toString(36).slice(2, 8)}@delivery.test`,
      address: "1 Road",
      city: input.city ?? "Pune",
      latitude: 18.52,
      longitude: 73.85,
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
}

async function staff(
  t: TestApp,
  input: { role: string; organizationId?: string },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: `${input.role} staff`,
      email: `${input.role}-${Math.random().toString(36).slice(2, 8)}@delivery.test`,
      role: input.role as never,
      roles: [input.role] as never,
      organizationId: input.organizationId as never,
      city: "Pune",
      phone: "+919876500000",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

async function batch(
  t: TestApp,
  input: {
    organizationId: string;
    bloodGroup: string;
    component?: string;
    units?: number;
    screened?: boolean;
    released?: boolean;
    expired?: boolean;
  },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("inventory", {
      organizationId: input.organizationId as never,
      bloodGroup: input.bloodGroup as never,
      component: (input.component ?? "red_cells") as never,
      unitsAvailable: input.units ?? 6,
      unitsReserved: 0,
      collectionDate: TODAY,
      expiryDate: input.expired
        ? new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10)
        : EXPIRY,
      storageLocation: "Fridge 1",
      batchRef: `B-${Math.random().toString(36).slice(2, 7)}`,
      lowStockThreshold: 2,
      verified: true,
      screened: input.screened ?? true,
      released: input.released ?? true,
      lastUpdated: NOW,
      createdAt: NOW,
    }),
  );
}

async function donor(
  t: TestApp,
  input: { bloodGroup: string; city?: string; compatible?: boolean },
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Donor",
      email: `donor-${Math.random().toString(36).slice(2, 8)}@delivery.test`,
      role: "community",
      roles: ["community"],
      city: input.city ?? "Pune",
      phone: "+919812345678",
      profileCompleted: true,
      createdAt: NOW,
    });
    const donorProfileId = await ctx.db.insert("donorProfiles", {
      userId,
      donorId: `LL-D-${Math.floor(Math.random() * 100000)}`,
      fullName: "Donor",
      bloodGroup: input.bloodGroup as never,
      dateOfBirth: "1994-05-10",
      phone: "+919812345678",
      email: "donor@delivery.test",
      address: "12 MG Road",
      city: input.city ?? "Pune",
      available: true,
      shareContact: true,
      createdAt: NOW,
    });
    await ctx.db.insert("donorConsents", {
      donorUserId: userId,
      donorProfileId,
      shareLocation: true,
      grantedAt: NOW,
      expiresAt: NOW + 7 * 86_400_000,
      updatedAt: NOW,
    });
    return { userId, donorProfileId };
  });
}

function requestArgs(overrides: Record<string, unknown> = {}) {
  return {
    source: "hospital" as const,
    requestorName: "Dr Meera",
    requestorType: "representative" as const,
    requesterPhone: "+919876543210",
    patientName: "Patient",
    patientRef: "MRN-1",
    hospitalName: "Client Supplied",
    city: "Pune",
    bloodGroup: "O+" as const,
    component: "red_cells" as const,
    units: 4,
    requiredBy: NOW + 6 * 3_600_000,
    urgency: "urgent" as const,
    reason: "Emergency surgery requires four units of packed red cells.",
    consent: true,
    ...overrides,
  };
}

async function deliveries(t: TestApp, requestId: string) {
  return await t.run((ctx) =>
    ctx.db
      .query("requestDeliveries")
      .withIndex("by_request", (q) => q.eq("requestId", requestId as never))
      .collect(),
  );
}

async function inbox(t: TestApp, userId: string) {
  return await t.run((ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId as never))
      .collect(),
  );
}

describe("hospital request -> blood bank delivery", () => {
  test("a matching blood bank receives a delivery receipt and a staff notification", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const bank = await org(t, { type: "blood_bank", name: "Sanjeevani Blood Bank" });
    const bankStaff = await staff(t, { role: "blood_bank", organizationId: bank });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    await batch(t, { organizationId: bank, bloodGroup: "O+", units: 6 });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    const rows = await deliveries(t, result.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].organizationId).toBe(bank);
    expect(rows[0].outcome).toBe("delivered");
    expect(rows[0].eligibleUnits).toBe(6);
    expect(rows[0].requestedUnits).toBe(4);
    expect(rows[0].shortfallUnits).toBe(0);
    expect(rows[0].notifiedUserIds).toContain(bankStaff);

    // Real notification record for the recipient account.
    const received = await inbox(t, bankStaff);
    expect(received.some((n) => n.requestId === result.id)).toBe(true);
    expect(received.find((n) => n.requestId === result.id)?.body).toContain("O+");
  });

  test("reserved, expired, unscreened and unreleased stock is excluded from the offer", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const bank = await org(t, { type: "blood_bank", name: "Careful Blood Bank" });
    const bankStaff = await staff(t, { role: "blood_bank", organizationId: bank });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    await batch(t, { organizationId: bank, bloodGroup: "O+", units: 5, expired: true });
    await batch(t, { organizationId: bank, bloodGroup: "O+", units: 5, screened: false });
    await batch(t, { organizationId: bank, bloodGroup: "O+", units: 5, released: false });
    await batch(t, { organizationId: bank, bloodGroup: "A+", units: 5 });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    const rows = await deliveries(t, result.id);
    expect(rows[0].outcome).toBe("skipped");
    expect(rows[0].skipReason).toBe("no_eligible_stock");
    expect(rows[0].eligibleUnits).toBe(0);
    expect(rows[0].notifiedUserIds).toHaveLength(0);
    const received = await inbox(t, bankStaff);
    expect(received.some((n) => n.requestId === result.id)).toBe(false);
  });

  test("a Red Cross branch is never a recipient of an institutional request", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const redCross = await org(t, { type: "red_cross", name: "Red Cross Pune Branch" });
    const rcStaff = await staff(t, { role: "red_cross", organizationId: redCross });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    await batch(t, { organizationId: redCross, bloodGroup: "O+", units: 6 });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    expect(await deliveries(t, result.id)).toHaveLength(0);
    const received = await inbox(t, rcStaff);
    // The branch gets the oversight verification alert, never a supplier
    // delivery: no "your blood bank" notification and no delivery receipt.
    expect(
      received.some(
        (n) => n.requestId === result.id && /your blood bank/i.test(n.title),
      ),
    ).toBe(false);
    expect(received.some((n) => n.requestId === result.id && /verify/i.test(n.body))).toBe(
      true,
    );
  });

  test("a blood bank outside the service area is skipped with a recorded reason", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall", city: "Pune" });
    const distant = await org(t, {
      type: "blood_bank",
      name: "Distant Blood Bank",
      city: "Kolkata",
    });
    const distantStaff = await staff(t, { role: "blood_bank", organizationId: distant });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    await batch(t, { organizationId: distant, bloodGroup: "O+", units: 6 });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    const rows = await deliveries(t, result.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("skipped");
    expect(rows[0].skipReason).toBe("outside_service_area");
    const received = await inbox(t, distantStaff);
    expect(received.some((n) => n.requestId === result.id)).toBe(false);
  });

  test("a blood bank created request is never routed to other institutions", async () => {
    const t = convexTest(schema, modules);
    const bank = await org(t, { type: "blood_bank", name: "Recruiting Blood Bank" });
    const otherBank = await org(t, { type: "blood_bank", name: "Other Blood Bank" });
    await batch(t, { organizationId: otherBank, bloodGroup: "O+", units: 6 });
    const bankStaff = await staff(t, { role: "blood_bank", organizationId: bank });

    const result = await t
      .withIdentity({ subject: String(bankStaff) })
      .mutation(api.requests.create, requestArgs());

    expect(await t.run((ctx) => ctx.db.get(result.id))).toBeTruthy();
    expect(await deliveries(t, result.id)).toHaveLength(0);
  });

  test("a retried request does not duplicate deliveries", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const bank = await org(t, { type: "blood_bank", name: "Shield Blood Bank" });
    const bankStaff = await staff(t, { role: "blood_bank", organizationId: bank });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    await batch(t, { organizationId: bank, bloodGroup: "O+", units: 6 });

    const as = t.withIdentity({ subject: String(hospitalStaff) });
    const first = await as.mutation(
      api.requests.create,
      requestArgs({ clientRequestId: "retry-key-1" }),
    );
    const second = await as.mutation(
      api.requests.create,
      requestArgs({ clientRequestId: "retry-key-1" }),
    );

    expect(second.id).toBe(first.id);
    expect(second.duplicate).toBe(true);
    expect(await deliveries(t, first.id)).toHaveLength(1);
    const received = await inbox(t, bankStaff);
    expect(received.filter((n) => n.requestId === first.id)).toHaveLength(1);
  });
});

describe("donor delivery", () => {
  test("an eligible compatible donor is notified and an ineligible donor is not", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    const compatible = await donor(t, { bloodGroup: "O-" });
    const wrongGroup = await donor(t, { bloodGroup: "AB+" });
    const elsewhere = await donor(t, { bloodGroup: "O-", city: "Chennai" });

    await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    const compatibleInbox = await inbox(t, compatible.userId);
    expect(compatibleInbox.some((n) => n.kind === "match")).toBe(true);

    expect((await inbox(t, wrongGroup.userId)).some((n) => n.kind === "match")).toBe(
      false,
    );
    expect((await inbox(t, elsewhere.userId)).some((n) => n.kind === "match")).toBe(
      false,
    );
  });

  test("a donor without active location consent receives nothing", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    const seeded = await donor(t, { bloodGroup: "O-" });
    await t.run(async (ctx) => {
      const consents = await ctx.db.query("donorConsents").collect();
      const consent = consents.find((row) => row.donorProfileId === seeded.donorProfileId);
      if (consent) await ctx.db.patch(consent._id, { revokedAt: NOW });
    });

    await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    expect((await inbox(t, seeded.userId)).some((n) => n.kind === "match")).toBe(false);
  });
});

describe("role isolation on delivery receipts", () => {
  test("the requesting hospital sees every recipient, including skipped banks", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const stocked = await org(t, { type: "blood_bank", name: "Stocked Bank" });
    const empty = await org(t, { type: "blood_bank", name: "Empty Bank" });
    await batch(t, { organizationId: stocked, bloodGroup: "O+", units: 6 });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    const view = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .query(api.requests.deliveriesForRequest, { requestId: result.id });
    expect(view).toHaveLength(2);
    expect(view.map((row) => row.organizationId).sort()).toEqual(
      [stocked, empty].sort(),
    );
    expect(view.find((row) => row.organizationId === empty)?.outcome).toBe("skipped");
  });

  test("a blood bank sees only its own receipt and cannot read another bank's", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const bankA = await org(t, { type: "blood_bank", name: "Bank A" });
    const bankB = await org(t, { type: "blood_bank", name: "Bank B" });
    const outsider = await org(t, { type: "blood_bank", name: "Unrelated Bank" });
    await t.run((ctx) => ctx.db.patch(outsider, { status: "pending" }));
    await batch(t, { organizationId: bankA, bloodGroup: "O+", units: 6 });
    await batch(t, { organizationId: bankB, bloodGroup: "O+", units: 3 });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    const staffA = await staff(t, { role: "blood_bank", organizationId: bankA });
    const outsiderStaff = await staff(t, { role: "blood_bank", organizationId: outsider });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    const viewA = await t
      .withIdentity({ subject: String(staffA) })
      .query(api.requests.deliveriesForRequest, { requestId: result.id });
    expect(viewA).toHaveLength(1);
    expect(viewA[0].organizationId).toBe(bankA);

    await expect(
      t
        .withIdentity({ subject: String(outsiderStaff) })
        .query(api.requests.deliveriesForRequest, { requestId: result.id }),
    ).rejects.toThrow(/not authorized/i);
  });

  test("a donor cannot read an institution's delivery receipts", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const bank = await org(t, { type: "blood_bank", name: "Bank A" });
    await batch(t, { organizationId: bank, bloodGroup: "O+", units: 6 });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    const donorAccount = await donor(t, { bloodGroup: "O-" });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    await expect(
      t
        .withIdentity({ subject: String(donorAccount.userId) })
        .query(api.requests.deliveriesForRequest, { requestId: result.id }),
    ).rejects.toThrow(/not authorized/i);
  });

  test("another hospital cannot read a request it did not create", async () => {
    const t = convexTest(schema, modules);
    const hospital = await org(t, { type: "hospital", name: "Ruby Hall" });
    const otherHospital = await org(t, { type: "hospital", name: "Other Hospital" });
    const hospitalStaff = await staff(t, { role: "hospital", organizationId: hospital });
    const otherStaff = await staff(t, { role: "hospital", organizationId: otherHospital });

    const result = await t
      .withIdentity({ subject: String(hospitalStaff) })
      .mutation(api.requests.create, requestArgs());

    const detail = await t
      .withIdentity({ subject: String(otherStaff) })
      .query(api.requests.getDetail, { id: result.id });
    // Denied: the query returns nothing rather than another facility's request.
    expect(detail).toBeNull();
  });
});
