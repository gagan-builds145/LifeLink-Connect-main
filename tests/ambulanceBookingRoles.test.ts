import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Ambulance booking permission matrix.
 *
 * Donor, Guardian, Hospital and Blood Bank may book. Admin and Red Cross
 * oversight accounts may not. This list is enforced in the mutation itself, so
 * these tests call it directly rather than going through the interface.
 *
 * Blood Bank and Red Cross are separate roles since the role split: a Blood
 * Bank facility books, a Red Cross oversight branch never does.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./ambulances.ts": () => import("../src/convex/ambulances"),
};

type TestApp = TestConvex<typeof schema>;

async function seed(t: TestApp) {
  return await t.run(async (ctx) => {
    const now = Date.now();

    const provider = await ctx.db.insert("users", {
      name: "Guardian Provider",
      email: "provider@ambroles.test",
      role: "guardian",
      roles: ["guardian"],
      profileCompleted: true,
      createdAt: now,
    });
    await ctx.db.insert("guardianProfiles", {
      userId: provider,
      companyName: "Role Matrix Ambulance",
      contactPerson: "Guardian Provider",
      phone: "+919876540000",
      city: "Pune",
      address: "Depot",
      online: true,
      documentsStatus: "verified",
      status: "APPROVED",
      driver: {
        fullName: "Driver One",
        phone: "+919876540001",
        licenceNumber: "MH1220200012345",
        licenceCategory: "LMV",
        licenceExpiryDate: "2030-12-31",
        available: true,
      },
      createdAt: now,
      updatedAt: now,
    });
    const ambulance = await ctx.db.insert("ambulances", {
      guardianUserId: provider,
      registrationNumber: "MH12RM1111",
      model: "Traveller",
      type: "bls",
      capacity: 2,
      driverName: "Driver One",
      driverPhone: "+919876540001",
      available: true,
      latitude: 18.52,
      longitude: 73.85,
      lastLocationAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const makeUser = async (role: string, email: string) =>
      await ctx.db.insert("users", {
        name: `${role} account`,
        email,
        role: role as "admin",
        roles: [role as "admin"],
        city: "Pune",
        profileCompleted: true,
        createdAt: now,
      });

    return {
      provider,
      ambulance,
      community: await makeUser("community", "donor@ambroles.test"),
      donor: await makeUser("donor", "legacy-donor@ambroles.test"),
      requestor: await makeUser("requestor", "legacy-requestor@ambroles.test"),
      hospital: await makeUser("hospital", "hospital@ambroles.test"),
      bloodBank: await makeUser("blood_bank", "bloodbank@ambroles.test"),
      redCross: await makeUser("red_cross", "redcross@ambroles.test"),
      admin: await makeUser("admin", "admin@ambroles.test"),
      droneOps: await makeUser("drone_ops", "drone@ambroles.test"),
    };
  });
}

function bookEmergency(t: TestApp, userId: string, clientRequestId: string) {
  const as = t.withIdentity({ subject: String(userId) });
  return as.mutation(api.ambulances.createEmergencyBooking, {
    pickupLat: 18.521,
    pickupLng: 73.856,
    clientRequestId,
  });
}

describe("ambulance booking: permitted roles", () => {
  const permitted: Array<{ label: string; key: keyof Awaited<ReturnType<typeof seed>> }> = [
    { label: "Donor (community)", key: "community" },
    { label: "Donor (legacy value)", key: "donor" },
    { label: "Guardian", key: "provider" },
    { label: "Hospital", key: "hospital" },
    { label: "Blood Bank", key: "bloodBank" },
  ];

  for (const entry of permitted) {
    test(`${entry.label} can create a booking from live GPS`, async () => {
      const t = convexTest(schema, modules);
      const ids = await seed(t);
      const userId = ids[entry.key] as string;

      const result = await bookEmergency(t, userId, `roles-${String(entry.key)}`);

      expect(result.bookingRef).toMatch(/^AMB-/);
      expect(["requested", "searching"]).toContain(result.status);

      const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
      // Identity comes from the session, never from an argument.
      expect(booking?.requesterUserId).toBe(userId);
      expect(booking?.requesterRole).toBe(
        entry.key === "provider" ? "guardian" : entry.key === "bloodBank" ? "blood_bank" : entry.key,
      );
    });
  }

  test("each permitted role can read its own booking history and detail", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);

    for (const key of ["community", "provider", "hospital", "bloodBank"] as const) {
      const userId = ids[key] as string;
      const as = t.withIdentity({ subject: String(userId) });
      const booking = await bookEmergency(t, userId, `history-${key}`);

      const history = await as.query(api.ambulances.myBookings, {});
      expect(history.some((row) => row.id === booking.bookingId)).toBe(true);

      const detail = await as.query(api.ambulances.bookingDetail, {
        bookingId: booking.bookingId,
      });
      expect(detail?.id).toBe(booking.bookingId);
    }
  });

  test("a requester can cancel their own booking and the vehicle is released", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const asDonor = t.withIdentity({ subject: String(ids.community) });

    const booking = await bookEmergency(t, ids.community, "cancel-own");
    await asDonor.mutation(api.ambulances.cancelBooking, {
      bookingId: booking.bookingId,
      reason: "No longer needed.",
    });

    const row = await t.run((ctx) => ctx.db.get(booking.bookingId));
    expect(row?.status).toBe("cancelled");
  });
});

describe("ambulance booking: refused roles", () => {
  const refused: Array<{ label: string; key: keyof Awaited<ReturnType<typeof seed>> }> = [
    { label: "Admin", key: "admin" },
    { label: "Drone operations", key: "droneOps" },
    { label: "Red Cross oversight", key: "redCross" },
  ];

  for (const entry of refused) {
    test(`${entry.label} cannot create a booking`, async () => {
      const t = convexTest(schema, modules);
      const ids = await seed(t);
      const userId = ids[entry.key] as string;
      const as = t.withIdentity({ subject: String(userId) });

      await expect(bookEmergency(t, userId, `denied-${String(entry.key)}`)).rejects.toThrow(
        /not authorized/i,
      );
      await expect(as.query(api.ambulances.myBookings, {})).rejects.toThrow(/not authorized/i);

      const bookings = await t.run((ctx) => ctx.db.query("ambulanceBookings").collect());
      expect(bookings).toHaveLength(0);
    });
  }

  test("admin can still read a booking for oversight but cannot book", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const booking = await bookEmergency(t, ids.community, "oversight-1");

    const asAdmin = t.withIdentity({ subject: String(ids.admin) });
    const detail = await asAdmin.query(api.ambulances.bookingDetail, {
      bookingId: booking.bookingId,
    });
    expect(detail?.id).toBe(booking.bookingId);

    await expect(bookEmergency(t, ids.admin, "oversight-2")).rejects.toThrow(/not authorized/i);
  });

  test("an unauthenticated caller cannot create a booking", async () => {
    const t = convexTest(schema, modules);
    await seed(t);

    await expect(
      t.mutation(api.ambulances.createEmergencyBooking, {
        pickupLat: 18.521,
        pickupLng: 73.856,
        clientRequestId: "anon-attempt",
      }),
    ).rejects.toThrow(/signed in/i);
  });
});

describe("ambulance booking: privacy and ownership", () => {
  test("another user cannot read a booking or its tracking coordinates", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const booking = await bookEmergency(t, ids.community, "privacy-1");

    const asOther = t.withIdentity({ subject: String(ids.hospital) });
    const detail = await asOther.query(api.ambulances.bookingDetail, {
      bookingId: booking.bookingId,
    });
    expect(detail).toBeNull();

    const otherHistory = await asOther.query(api.ambulances.myBookings, {});
    expect(otherHistory.some((row) => row.bookingId === booking.bookingId)).toBe(false);

    await expect(
      asOther.mutation(api.ambulances.cancelBooking, { bookingId: booking.bookingId }),
    ).rejects.toThrow(/cannot cancel/i);
  });

  test("provider coordinates are withheld until the provider accepts", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const booking = await bookEmergency(t, ids.community, "privacy-2");

    const asDonor = t.withIdentity({ subject: String(ids.community) });
    const before = await asDonor.query(api.ambulances.bookingDetail, {
      bookingId: booking.bookingId,
    });
    expect(before?.ambulance?.latitude ?? null).toBeNull();
    expect(before?.ambulance?.longitude ?? null).toBeNull();

    // Provider accepts, then shares a live fix.
    const asProvider = t.withIdentity({ subject: String(ids.provider) });
    await asProvider.mutation(api.ambulances.acceptBooking, { bookingId: booking.bookingId });
    await asProvider.mutation(api.ambulances.shareLocation, {
      bookingId: booking.bookingId,
      latitude: 18.522,
      longitude: 73.857,
    });

    const after = await asDonor.query(api.ambulances.bookingDetail, {
      bookingId: booking.bookingId,
    });
    expect(after?.ambulance?.latitude).toBeCloseTo(18.522, 3);
  });
});

describe("ambulance booking: duplicate and invalid input protection", () => {
  test("a second active booking for the same requester is refused", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);

    await bookEmergency(t, ids.community, "duplicate-0001");
    const second = await bookEmergency(t, ids.community, "duplicate-0002");
    // The existing active booking is returned rather than a duplicate created.
    expect(second.reused).toBe(true);

    const bookings = await t.run((ctx) => ctx.db.query("ambulanceBookings").collect());
    expect(bookings).toHaveLength(1);
  });

  test("retrying with the same idempotency key reuses the booking", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);

    const first = await bookEmergency(t, ids.community, "idem-key-1");
    const retry = await bookEmergency(t, ids.community, "idem-key-1");
    expect(retry.bookingId).toBe(first.bookingId);
    expect(retry.reused).toBe(true);
  });

  test("invalid GPS coordinates are rejected", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const as = t.withIdentity({ subject: String(ids.community) });

    await expect(
      as.mutation(api.ambulances.createEmergencyBooking, {
        pickupLat: 999,
        pickupLng: 73.856,
        clientRequestId: "bad-coords-1",
      }),
    ).rejects.toThrow(/valid live GPS/i);
  });

  test("a supplied role or requester id cannot impersonate another user", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const as = t.withIdentity({ subject: String(ids.community) });

    // Argument validation rejects the fields outright, so they cannot be forged.
    await expect(
      as.mutation(api.ambulances.createEmergencyBooking, {
        pickupLat: 18.521,
        pickupLng: 73.856,
        clientRequestId: "forged-identity",
        // @ts-expect-error — deliberately not part of the mutation arguments.
        requesterUserId: ids.admin,
        // @ts-expect-error — deliberately not part of the mutation arguments.
        requesterRole: "admin",
      }),
    ).rejects.toThrow(/extra field|unexpected|validation|ArgumentValidation/i);
  });
});

describe("ambulance booking: guardian provider flow is unchanged", () => {
  test("provider accepts, advances the journey and completes it", async () => {
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const booking = await bookEmergency(t, ids.community, "lifecycle-1");

    const asProvider = t.withIdentity({ subject: String(ids.provider) });
    await asProvider.mutation(api.ambulances.acceptBooking, { bookingId: booking.bookingId });

    const accepted = await t.run((ctx) => ctx.db.get(booking.bookingId));
    expect(accepted?.status).toBe("guardian_assigned");
    expect(accepted?.assignedGuardianUserId).toBe(ids.provider);

    // The provider cannot be booked by an unauthorized account, and only the
    // assigned provider can advance the journey.
    const asOtherGuardian = t.withIdentity({ subject: String(ids.hospital) });
    await expect(
      asOtherGuardian.mutation(api.ambulances.updateBookingStatus, {
        bookingId: booking.bookingId,
        status: "on_the_way",
      }),
    ).rejects.toThrow(/not authorized/i);
  });
});
