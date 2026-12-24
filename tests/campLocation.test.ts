import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import { cityCoords, haversineKm } from "../src/lib/blood";
import { campCoordinates, locationForPincode } from "../src/lib/geography";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./camps.ts": () => import("../src/convex/camps"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const FUTURE = new Date(NOW + 10 * 86_400_000).toISOString().slice(0, 10);

async function seed(t: TestApp) {
  return await t.run(async (ctx) => {
    const orgId = await ctx.db.insert("organizations", {
      orgId: "BB-CAMP-LOC-001",
      type: "blood_bank",
      name: "Location Test Blood Bank",
      contactPerson: "Coordinator",
      phone: "+911234567890",
      email: "camp-location@test.example",
      address: "1 Camp Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const staff = await ctx.db.insert("users", {
      name: "Blood Bank Staff",
      email: "staff-location@test.example",
      role: "blood_bank",
      roles: ["blood_bank"],
      organizationId: orgId,
      profileCompleted: true,
      createdAt: NOW,
    });
    const member = await ctx.db.insert("users", {
      name: "Member",
      email: "member-location@test.example",
      role: "community",
      roles: ["community"],
      profileCompleted: true,
      createdAt: NOW,
    });
    const redCrossOrgId = await ctx.db.insert("organizations", {
      orgId: "RC-CAMP-LOC-001",
      type: "red_cross",
      name: "Location Test Red Cross",
      contactPerson: "Coordinator",
      phone: "+911234567891",
      email: "redcross-location@test.example",
      address: "2 Relief Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const redCrossStaff = await ctx.db.insert("users", {
      name: "Red Cross Staff",
      email: "redcross-staff@test.example",
      role: "red_cross",
      roles: ["red_cross"],
      organizationId: redCrossOrgId,
      profileCompleted: true,
      createdAt: NOW,
    });
    const otherOrgId = await ctx.db.insert("organizations", {
      orgId: "BB-CAMP-OTHER-001",
      type: "blood_bank",
      name: "Other Blood Bank",
      contactPerson: "Coordinator",
      phone: "+911234567892",
      email: "other-bank@test.example",
      address: "3 Other Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const otherStaff = await ctx.db.insert("users", {
      name: "Other Bank Staff",
      email: "other-staff@test.example",
      role: "blood_bank",
      roles: ["blood_bank"],
      organizationId: otherOrgId,
      profileCompleted: true,
      createdAt: NOW,
    });
    return { orgId, staff, member, redCrossOrgId, redCrossStaff, otherOrgId, otherStaff };
  });
}

function campArgs(overrides: Record<string, unknown> = {}) {
  return {
    title: "Community Blood Donation Camp",
    description: "Voluntary blood donation camp for local residents.",
    venue: "Community Hall",
    city: "Pune",
    date: FUTURE,
    startTime: "09:00",
    endTime: "17:00",
    capacity: 40,
    organizer: "Location Test Blood Bank",
    ...overrides,
  };
}

describe("camp optional PIN Code and map coordinates", () => {
  test("PIN Code alone stores the location and derives known coordinates", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asStaff = t.withIdentity({ subject: seeded.staff });
    const created = await asStaff.mutation(
      api.camps.createCamp,
      campArgs({ pincode: "560001", city: "Bengaluru" }),
    );
    const expected = locationForPincode("560001")?.coords;
    expect(expected).not.toBeNull();
    const stored = await t.run((ctx) => ctx.db.get(created.campId));
    expect(stored?.pincode).toBe("560001");
    expect(stored?.latitude).toBe(expected?.lat);
    expect(stored?.longitude).toBe(expected?.lng);

    const publicRows = await t.query(api.camps.listPublic, {});
    expect(publicRows).toHaveLength(1);
    expect(publicRows[0].pincode).toBe("560001");
    expect(publicRows[0].latitude).toBe(expected?.lat);
    expect(publicRows[0].longitude).toBe(expected?.lng);

    const orgRows = await asStaff.query(api.camps.listForOrg, {});
    expect(orgRows[0].pincode).toBe("560001");
    expect(orgRows[0].latitude).toBe(expected?.lat);
    expect(orgRows[0].longitude).toBe(expected?.lng);
  });

  test("entered map coordinates are saved as entered, with or without a PIN Code", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asStaff = t.withIdentity({ subject: seeded.staff });
    const created = await asStaff.mutation(
      api.camps.createCamp,
      campArgs({ pincode: "560001", latitude: 12.9716, longitude: 77.5946 }),
    );
    const stored = await t.run((ctx) => ctx.db.get(created.campId));
    expect(stored?.pincode).toBe("560001");
    expect(stored?.latitude).toBe(12.9716);
    expect(stored?.longitude).toBe(77.5946);

    const noPin = await asStaff.mutation(
      api.camps.createCamp,
      campArgs({ city: "New Delhi", latitude: 28.6562, longitude: 77.241 }),
    );
    const second = await t.run((ctx) => ctx.db.get(noPin.campId));
    expect(second?.pincode).toBeUndefined();
    expect(second?.latitude).toBe(28.6562);
    expect(second?.longitude).toBe(77.241);
  });

  test("camps without PIN Code or coordinates keep working with city fallback", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const created = await t
      .withIdentity({ subject: seeded.staff })
      .mutation(api.camps.createCamp, campArgs());
    const stored = await t.run((ctx) => ctx.db.get(created.campId));
    expect(stored?.city).toBe("Pune");
    expect(stored?.pincode).toBeUndefined();
    expect(stored?.latitude).toBeUndefined();
    expect(stored?.longitude).toBeUndefined();

    const rows = await t.query(api.camps.listPublic, {});
    expect(rows[0].pincode).toBeNull();
    expect(rows[0].latitude).toBeNull();
    expect(rows[0].longitude).toBeNull();
  });

  test("invalid PIN Code and invalid or half-entered coordinates are rejected", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asStaff = t.withIdentity({ subject: seeded.staff });
    const invalid = [
      { pincode: "41100" },
      { pincode: "41100A" },
      { pincode: "011001" },
      { latitude: 18.52 },
      { longitude: 73.85 },
      { latitude: 95, longitude: 73.85 },
      { latitude: 18.52, longitude: 200 },
    ];
    for (const overrides of invalid) {
      await expect(asStaff.mutation(api.camps.createCamp, campArgs(overrides))).rejects.toThrow();
    }
    const rows = await t.run((ctx) => ctx.db.query("bloodCamps").collect());
    expect(rows).toHaveLength(0);
  });

  test("member accounts still cannot publish camps", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    await expect(
      t
        .withIdentity({ subject: seeded.member })
        .mutation(api.camps.createCamp, campArgs({ pincode: "411001" })),
    ).rejects.toThrow();
  });
});

describe("editing camp location after publishing", () => {
  test("a blood bank can add a PIN Code to an existing camp and coordinates are derived", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asStaff = t.withIdentity({ subject: seeded.staff });
    const created = await asStaff.mutation(
      api.camps.createCamp,
      campArgs({ city: "Pune" }),
    );
    const expected = locationForPincode("560001")?.coords;
    const updated = await asStaff.mutation(api.camps.updateCampLocation, {
      campId: created.campId,
      pincode: "560001",
      latitude: null,
      longitude: null,
    });
    expect(updated.ok).toBe(true);
    expect(updated.pincode).toBe("560001");
    expect(updated.latitude).toBe(expected?.lat);
    expect(updated.longitude).toBe(expected?.lng);

    const publicRows = await t.query(api.camps.listPublic, {});
    expect(publicRows[0].pincode).toBe("560001");
    expect(publicRows[0].latitude).toBe(expected?.lat);
    expect(publicRows[0].longitude).toBe(expected?.lng);

    const audits = await t.run((ctx) => ctx.db.query("auditLogs").collect());
    expect(audits.some((row) => row.action === "camp.location_updated")).toBe(true);
  });

  test("a Red Cross admin can update coordinates and clear location back to city centre", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asRedCross = t.withIdentity({ subject: seeded.redCrossStaff });
    const created = await asRedCross.mutation(api.camps.createCamp, campArgs({ city: "Pune" }));

    const updated = await asRedCross.mutation(api.camps.updateCampLocation, {
      campId: created.campId,
      pincode: "411001",
      latitude: 18.61,
      longitude: 73.92,
    });
    expect(updated.pincode).toBe("411001");
    expect(updated.latitude).toBe(18.61);
    expect(updated.longitude).toBe(73.92);
    let stored = await t.run((ctx) => ctx.db.get(created.campId));
    expect(stored?.latitude).toBe(18.61);
    expect(stored?.longitude).toBe(73.92);

    const cleared = await asRedCross.mutation(api.camps.updateCampLocation, {
      campId: created.campId,
      pincode: null,
      latitude: null,
      longitude: null,
    });
    expect(cleared.pincode).toBeNull();
    expect(cleared.latitude).toBeNull();
    expect(cleared.longitude).toBeNull();
    stored = await t.run((ctx) => ctx.db.get(created.campId));
    expect(stored?.pincode).toBeUndefined();
    expect(stored?.latitude).toBeUndefined();
    expect(stored?.longitude).toBeUndefined();
    expect(stored?.city).toBe("Pune");
    const rows = await t.query(api.camps.listPublic, {});
    expect(rows[0].pincode).toBeNull();
    expect(rows[0].latitude).toBeNull();
    expect(campCoordinates(rows[0])).toEqual(cityCoords("Pune"));
  });

  test("invalid edits are rejected and the saved location is unchanged", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asStaff = t.withIdentity({ subject: seeded.staff });
    const created = await asStaff.mutation(
      api.camps.createCamp,
      campArgs({ pincode: "411001", latitude: 18.5204, longitude: 73.8567 }),
    );
    const before = await t.run((ctx) => ctx.db.get(created.campId));
    const invalid = [
      { pincode: "41100", latitude: null, longitude: null },
      { pincode: "41100A", latitude: null, longitude: null },
      { pincode: null, latitude: 18.52, longitude: null },
      { pincode: null, latitude: null, longitude: 73.85 },
      { pincode: null, latitude: 95, longitude: 73.85 },
      { pincode: null, latitude: 18.52, longitude: 200 },
    ];
    for (const args of invalid) {
      await expect(
        asStaff.mutation(api.camps.updateCampLocation, { campId: created.campId, ...args }),
      ).rejects.toThrow();
    }
    const after = await t.run((ctx) => ctx.db.get(created.campId));
    expect(after?.pincode).toBe(before?.pincode);
    expect(after?.latitude).toBe(before?.latitude);
    expect(after?.longitude).toBe(before?.longitude);
  });

  test("only staff of the camp's own organization can edit its location", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const created = await t
      .withIdentity({ subject: seeded.staff })
      .mutation(api.camps.createCamp, campArgs());
    const edit = { campId: created.campId, pincode: "560001", latitude: null, longitude: null };

    await expect(
      t.withIdentity({ subject: seeded.redCrossStaff }).mutation(api.camps.updateCampLocation, edit),
    ).rejects.toThrow(/not found for your organization/i);
    await expect(
      t.withIdentity({ subject: seeded.otherStaff }).mutation(api.camps.updateCampLocation, edit),
    ).rejects.toThrow(/not found for your organization/i);
    await expect(
      t.withIdentity({ subject: seeded.member }).mutation(api.camps.updateCampLocation, edit),
    ).rejects.toThrow();
    await expect(t.mutation(api.camps.updateCampLocation, edit)).rejects.toThrow(/signed in/i);

    const stored = await t.run((ctx) => ctx.db.get(created.campId));
    expect(stored?.pincode).toBeUndefined();
  });
});

describe("camp distance coordinates", () => {
  test("coordinates win over PIN Code, which wins over city centre", () => {
    expect(
      campCoordinates({ city: "Pune", pincode: "411001", latitude: 18.6, longitude: 73.9 }),
    ).toEqual({ lat: 18.6, lng: 73.9 });
    expect(campCoordinates({ city: "Pune", pincode: "411001" })).toEqual(
      locationForPincode("411001")?.coords ?? null,
    );
    expect(campCoordinates({ city: "Pune", pincode: null, latitude: null, longitude: null })).toEqual(
      cityCoords("Pune"),
    );
    expect(campCoordinates({ city: "Unknown" })).toBeNull();
  });

  test("two camps in one city show different distances when their coordinates differ", () => {
    const viewer = cityCoords("Pune")!;
    const westCamp = campCoordinates({ city: "Pune", latitude: 18.5204, longitude: 73.75 })!;
    const eastCamp = campCoordinates({ city: "Pune", latitude: 18.5204, longitude: 73.98 })!;
    const cityOnly = campCoordinates({ city: "Pune" })!;

    const westKm = Math.round(haversineKm(viewer, westCamp) * 10) / 10;
    const eastKm = Math.round(haversineKm(viewer, eastCamp) * 10) / 10;
    expect(westKm).toBeGreaterThan(0);
    expect(eastKm).toBeGreaterThan(0);
    expect(westKm).not.toBe(eastKm);
    expect(haversineKm(viewer, cityOnly)).toBe(0);
  });
});
