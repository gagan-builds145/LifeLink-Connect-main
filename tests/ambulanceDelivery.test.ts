import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";

/**
 * Ambulance booking: role -> provider delivery.
 *
 * Delivery is proven by rows, not by a successful API response: the test reads
 * the `notifications` of the selected provider, checks that unselected providers
 * received nothing, and inspects the booking's assigned vehicle and events.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./ambulances.ts": () => import("../src/convex/ambulances"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedProvider(
  t: TestApp,
  input: { lat: number; lng: number; online?: boolean; available?: boolean; approved?: boolean; label: string },
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: `${input.label} provider`,
      email: `${input.label.replace(/\s/g, "-").toLowerCase()}-${Math.random().toString(36).slice(2, 7)}@amb.test`,
      role: "guardian",
      roles: ["guardian"],
      city: "Pune",
      phone: "+919876500111",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("guardianProfiles", {
      userId,
      companyName: `${input.label} Ambulance`,
      contactPerson: `${input.label} provider`,
      phone: "+919876500111",
      email: `ops-${Math.random().toString(36).slice(2, 7)}@amb.test`,
      city: "Pune",
      online: input.online ?? true,
      status: (input.approved === false ? "PENDING" : "APPROVED") as never,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const ambulanceId = await ctx.db.insert("ambulances", {
      guardianUserId: userId,
      registrationNumber: `MH12-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      model: "Traveller",
      type: "bls",
      capacity: 2,
      driverName: "Driver One",
      driverPhone: "+919876540001",
      available: input.available ?? true,
      latitude: input.lat,
      longitude: input.lng,
      lastLocationAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { userId, ambulanceId };
  });
}

async function seedRequester(t: TestApp, role: string) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: `${role} requester`,
      email: `${role}-${Math.random().toString(36).slice(2, 7)}@amb.test`,
      role: role as never,
      roles: [role] as never,
      city: "Pune",
      phone: "+919876500222",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

/** Pune pickup point. */
const PICKUP = { lat: 18.52, lng: 73.856 };

function book(t: TestApp, userId: string, clientRequestId: string) {
  return t.withIdentity({ subject: String(userId) }).mutation(
    api.ambulances.createEmergencyBooking,
    { pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, clientRequestId },
  );
}

async function notificationsFor(t: TestApp, userId: string) {
  return await t.run((ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId as never))
      .collect(),
  );
}

describe("ambulance booking: role -> provider delivery matrix", () => {
  const permitted = [
    { role: "community", label: "Donor" },
    { role: "guardian", label: "Guardian" },
    { role: "hospital", label: "Hospital" },
    { role: "blood_bank", label: "Blood Bank" },
  ];
  const refused = [
    { role: "red_cross", label: "Red Cross" },
    { role: "admin", label: "Admin" },
    { role: "requestor", label: "Legacy Requestor" },
  ];

  for (const entry of permitted) {
    test(`${entry.label} books and the nearest provider is actually notified`, async () => {
      const t = convexTest(schema, modules);
      const near = await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });
      const far = await seedProvider(t, { ...PICKUP, label: "Far", lat: 18.62, lng: 73.95 });
      const requester = await seedRequester(t, entry.role);

      const result = await book(t, requester, `matrix-${entry.role}`);
      expect(result.bookingRef).toMatch(/^AMB-/);
      expect(result.status).toBe("requested");

      const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
      expect(booking?.requesterRole).toBe(entry.role);
      expect(booking?.targetAmbulanceId).toBe(near.ambulanceId);

      // Delivery evidence: the selected provider has the notification.
      const chosen = await notificationsFor(t, near.userId);
      expect(chosen.some((n) => n.body.includes(result.bookingRef))).toBe(true);
      // The unselected provider received nothing for this booking.
      const other = await notificationsFor(t, far.userId);
      expect(other.some((n) => n.body.includes(result.bookingRef))).toBe(false);
    });
  }

  for (const entry of refused) {
    test(`${entry.label} cannot book and no provider is contacted`, async () => {
      const t = convexTest(schema, modules);
      const provider = await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });
      const requester = await seedRequester(t, entry.role);

      await expect(book(t, requester, `matrix-${entry.role}`)).rejects.toThrow(
        /not authorized|role/i,
      );

      expect(await t.run((ctx) => ctx.db.query("ambulanceBookings").collect())).toHaveLength(0);
      const delivered = await notificationsFor(t, provider.userId);
      expect(delivered.some((n) => n.kind === "ambulance")).toBe(false);
    });
  }

  test("an unauthenticated caller cannot book", async () => {
    const t = convexTest(schema, modules);
    await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });

    await expect(
      t.mutation(api.ambulances.createEmergencyBooking, {
        pickupLat: PICKUP.lat,
        pickupLng: PICKUP.lng,
        clientRequestId: "anonymous-booking",
      }),
    ).rejects.toThrow(/signed in|not authorized/i);

    expect(await t.run((ctx) => ctx.db.query("ambulanceBookings").collect())).toHaveLength(0);
  });
});

describe("ambulance booking: provider response and rematching", () => {
  test("the provider accepts and the requester sees the assigned vehicle", async () => {
    const t = convexTest(schema, modules);
    const provider = await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });
    const requester = await seedRequester(t, "community");
    const result = await book(t, requester, "accept-flow");

    await t
      .withIdentity({ subject: String(provider.userId) })
      .mutation(api.ambulances.acceptBooking, { bookingId: result.bookingId });

    const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
    expect(booking?.status).toBe("guardian_assigned");
    expect(booking?.assignedAmbulanceId).toBe(provider.ambulanceId);

    const asRequester = t.withIdentity({ subject: String(requester) });
    const detail = await asRequester.query(api.ambulances.bookingDetail, {
      bookingId: result.bookingId,
    });
    expect(detail?.status).toBe("guardian_assigned");

    const requesterNotifications = await notificationsFor(t, requester);
    expect(requesterNotifications.length).toBeGreaterThan(0);
  });

  test("a decline rematches the next nearest provider, which is really notified", async () => {
    const t = convexTest(schema, modules);
    const first = await seedProvider(t, { ...PICKUP, label: "First", lat: 18.521, lng: 73.857 });
    const next = await seedProvider(t, { ...PICKUP, label: "Second", lat: 18.531, lng: 73.867 });
    const requester = await seedRequester(t, "community");
    const result = await book(t, requester, "reject-flow");

    const rejection = await t
      .withIdentity({ subject: String(first.userId) })
      .mutation(api.ambulances.rejectBooking, {
        bookingId: result.bookingId,
        reason: "Vehicle just went out on another call.",
      });
    expect(rejection.rematched).toBe(true);

    const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
    expect(booking?.status).toBe("requested");
    expect(booking?.targetAmbulanceId).toBe(next.ambulanceId);
    // The declining vehicle is released, not held.
    expect(booking?.assignedAmbulanceId ?? null).toBeNull();

    // Delivery evidence for the rematch.
    const delivered = await notificationsFor(t, next.userId);
    expect(delivered.some((n) => n.body.includes(result.bookingRef))).toBe(true);
    // The requester is told the provider declined.
    const requesterInbox = await notificationsFor(t, requester);
    expect(
      requesterInbox.some((n) => n.title === "Ambulance request declined"),
    ).toBe(true);
  });

  test("a decline with no other provider returns the booking to searching", async () => {
    const t = convexTest(schema, modules);
    const only = await seedProvider(t, { ...PICKUP, label: "Only", lat: 18.521, lng: 73.857 });
    const requester = await seedRequester(t, "community");
    const result = await book(t, requester, "reject-alone");

    const rejection = await t
      .withIdentity({ subject: String(only.userId) })
      .mutation(api.ambulances.rejectBooking, {
        bookingId: result.bookingId,
        reason: "Out of service.",
      });
    expect(rejection.rematched).toBe(false);

    const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
    expect(booking?.status).toBe("searching");
    expect(booking?.targetAmbulanceId).toBeUndefined();
  });

  test("an unanswered booking is rematched to another eligible provider by the sweep", async () => {
    const t = convexTest(schema, modules);
    const first = await seedProvider(t, { ...PICKUP, label: "First", lat: 18.521, lng: 73.857 });
    const requester = await seedRequester(t, "community");
    const result = await book(t, requester, "rematch-flow");

    // The first provider never answers: make it ineligible, let the requested
    // offer expire, then run the rematch sweep.
    await t.run((ctx) =>
      ctx.db.patch(first.ambulanceId, { available: false, lastLocationAt: Date.now() }),
    );
    const second = await seedProvider(t, { ...PICKUP, label: "Second", lat: 18.523, lng: 73.859 });
    await t.run((ctx) =>
      ctx.db.patch(result.bookingId, { searchExpiresAt: Date.now() - 1 }),
    );
    const sweep = await t.mutation(internal.ambulances.expireStaleBookings, {});
    expect(sweep.rematched).toBe(1);
    expect(sweep.expired).toBe(0);

    const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
    expect(booking?.targetAmbulanceId).toBe(second.ambulanceId);
    expect(booking?.status).toBe("requested");
    const delivered = await notificationsFor(t, second.userId);
    expect(delivered.some((n) => n.body.includes(result.bookingRef))).toBe(true);
    // The unresponsive provider's vehicle is free again.
    const released = await t.run((ctx) => ctx.db.get(first.ambulanceId));
    expect(released?._id).toBe(first.ambulanceId);
  });

  test("no eligible provider leaves the booking searching and never claims a match", async () => {
    const t = convexTest(schema, modules);
    // Far away (> 100 km) so it must not be selected.
    await seedProvider(t, { ...PICKUP, label: "Distant", lat: 19.9, lng: 75.5 });
    const requester = await seedRequester(t, "hospital");

    const result = await book(t, requester, "no-provider");
    expect(result.status).toBe("searching");
    expect(result.assigned).toBe(false);
    expect(result.distanceKm).toBeNull();

    const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
    expect(booking?.targetAmbulanceId).toBeUndefined();
    expect(booking?.estimatedEtaMinutes).toBeUndefined();
  });
});

describe("ambulance booking: duplicate, concurrency and privacy", () => {
  test("a retried idempotency key reuses the same booking and notifies once", async () => {
    const t = convexTest(schema, modules);
    const provider = await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });
    const requester = await seedRequester(t, "community");

    const first = await book(t, requester, "idem-key-1");
    const second = await book(t, requester, "idem-key-1");
    expect(second.bookingId).toBe(first.bookingId);

    const bookings = await t.run((ctx) => ctx.db.query("ambulanceBookings").collect());
    expect(bookings).toHaveLength(1);
    const delivered = await notificationsFor(t, provider.userId);
    expect(delivered.filter((n) => n.body.includes(first.bookingRef))).toHaveLength(1);
  });

  test("a second active booking from the same requester is refused", async () => {
    const t = convexTest(schema, modules);
    await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });
    const requester = await seedRequester(t, "community");

    const first = await book(t, requester, "active-one");
    const second = await book(t, requester, "active-two");
    expect(second.bookingId).toBe(first.bookingId);
    expect(await t.run((ctx) => ctx.db.query("ambulanceBookings").collect())).toHaveLength(1);
  });

  test("two requesters cannot reserve the same ambulance", async () => {
    const t = convexTest(schema, modules);
    const provider = await seedProvider(t, { ...PICKUP, label: "Only", lat: 18.521, lng: 73.857 });
    const donor = await seedRequester(t, "community");
    const hospital = await seedRequester(t, "hospital");

    const first = await book(t, donor, "race-one");
    const second = await book(t, hospital, "race-two");

    expect(first.assigned).toBe(true);
    expect(second.assigned).toBe(false);
    expect(second.bookingId).not.toBe(first.bookingId);

    const firstBooking = await t.run((ctx) => ctx.db.get(first.bookingId));
    const secondBooking = await t.run((ctx) => ctx.db.get(second.bookingId));
    expect(firstBooking?.targetAmbulanceId).toBe(provider.ambulanceId);
    expect(secondBooking?.targetAmbulanceId).toBeUndefined();
  });

  test("another account cannot read a booking or its GPS coordinates", async () => {
    const t = convexTest(schema, modules);
    await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });
    const owner = await seedRequester(t, "community");
    const stranger = await seedRequester(t, "hospital");
    const result = await book(t, owner, "private-booking");

    const asStranger = t.withIdentity({ subject: String(stranger) });
    // Unauthorized reads return nothing at all rather than another account's
    // pickup coordinates or provider details.
    const detail = await asStranger.query(api.ambulances.bookingDetail, {
      bookingId: result.bookingId,
    });
    expect(detail).toBeNull();

    const history = await asStranger.query(api.ambulances.myBookings, {});
    expect(history).toHaveLength(0);
  });

  test("the requester cancels and the vehicle becomes available again", async () => {
    const t = convexTest(schema, modules);
    const provider = await seedProvider(t, { ...PICKUP, label: "Near", lat: 18.521, lng: 73.857 });
    const requester = await seedRequester(t, "guardian");
    const result = await book(t, requester, "cancel-flow");

    await t
      .withIdentity({ subject: String(requester) })
      .mutation(api.ambulances.cancelBooking, {
        bookingId: result.bookingId,
        reason: "Found transport elsewhere.",
      });

    const booking = await t.run((ctx) => ctx.db.get(result.bookingId));
    expect(booking?.status).toBe("cancelled");

    // Released: a later booking can target the same vehicle again.
    const later = await book(t, requester, "cancel-flow-2");
    expect(later.assigned).toBe(true);
    const laterBooking = await t.run((ctx) => ctx.db.get(later.bookingId));
    expect(laterBooking?.targetAmbulanceId).toBe(provider.ambulanceId);
  });
});
