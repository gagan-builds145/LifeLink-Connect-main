import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Travel distance for a booked token must start from the donor's real position
 * when the browser shares it. The donor's city is only a fallback, so a donor
 * who is already near the hospital is not given a multi-hour travel time.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./appointments.ts": () => import("../src/convex/appointments"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const TODAY_IST = new Date(NOW + 5.5 * 3_600_000).toISOString().slice(0, 10);

async function seed(t: TestApp, donorCity: string) {
  const orgId = await t.run(
    async (ctx) =>
      await ctx.db.insert("organizations", {
        orgId: "ORG-LOC-HOSP",
        type: "hospital",
        name: "Pune Care Hospital",
        contactPerson: "Admin",
        phone: "+911234567890",
        email: "loc@appt.test",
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
        name: "Hospital staff",
        email: "staff@appt.test",
        role: "hospital",
        roles: ["hospital"],
        organizationId: orgId,
        city: "Pune",
        profileCompleted: true,
        createdAt: NOW,
      }),
  );
  await t.withIdentity({ subject: staffId }).mutation(api.appointments.saveSettings, {
    tokensPerDay: 10,
    requirements: "Photo ID",
    startTime: "09:00",
  });
  const donorId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Donor loc",
      email: "donor-loc@appt.test",
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city: donorCity,
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("donorProfiles", {
      userId,
      donorId: "LL-D-2001",
      fullName: "Donor loc",
      bloodGroup: "O+",
      dateOfBirth: "1994-05-10",
      phone: "+919876543210",
      email: "donor-loc@appt.test",
      address: "12 MG Road",
      city: donorCity,
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return userId;
  });
  return { orgId, staffId, donorId };
}

describe("appointment travel distance", () => {
  test("the donor's browser position is used instead of the city", async () => {
    const t = convexTest(schema, modules);
    // The donor profile says Delhi, but the browser is in Pune near the hospital.
    const { orgId, donorId } = await seed(t, "New Delhi");

    const booked = await t.withIdentity({ subject: donorId }).mutation(api.appointments.book, {
      organizationId: orgId,
      date: TODAY_IST,
      lat: 18.5204,
      lng: 73.8567,
    });
    expect(booked.arrival.distanceKm).not.toBeNull();
    expect(booked.arrival.distanceKm!).toBeLessThan(5);
    expect(booked.arrival.travelMinutes!).toBeLessThan(20);

    // Only the distance is stored: the exact coordinates must not be saved.
    const stored = await t.run(async (ctx) => await ctx.db.query("hospitalAppointments").collect());
    expect(stored[0].distanceKm!).toBeLessThan(5);
    expect(Object.keys(stored[0])).not.toContain("donorLat");
    expect(Object.keys(stored[0])).not.toContain("donorLng");
    expect(Object.keys(stored[0])).not.toContain("lat");
  });

  test("without a browser position the city is the fallback", async () => {
    const t = convexTest(schema, modules);
    const { orgId, donorId } = await seed(t, "New Delhi");
    const booked = await t.withIdentity({ subject: donorId }).mutation(api.appointments.book, {
      organizationId: orgId,
      date: TODAY_IST,
    });
    expect(booked.arrival.distanceKm!).toBeGreaterThan(500);

    const board = await t.withIdentity({ subject: donorId }).query(api.appointments.searchHospitals, {
      search: "Pune Care",
      date: TODAY_IST,
    });
    expect(board.hospitals[0].usedBrowserLocation).toBe(false);

    const withLocation = await t
      .withIdentity({ subject: donorId })
      .query(api.appointments.searchHospitals, {
        search: "Pune Care",
        date: TODAY_IST,
        lat: 18.5204,
        lng: 73.8567,
      });
    expect(withLocation.hospitals[0].usedBrowserLocation).toBe(true);
    expect(withLocation.hospitals[0].distanceKm!).toBeLessThan(5);
  });

  test("an invalid position is ignored and the city still works", async () => {
    const t = convexTest(schema, modules);
    const { orgId, donorId } = await seed(t, "New Delhi");
    const booked = await t.withIdentity({ subject: donorId }).mutation(api.appointments.book, {
      organizationId: orgId,
      date: TODAY_IST,
      lat: 999,
      lng: 999,
    });
    expect(booked.arrival.distanceKm!).toBeGreaterThan(500);
  });
});
