import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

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
      orgId: "BB-CAMP-001",
      type: "blood_bank",
      name: "Camp Test Blood Bank",
      contactPerson: "Coordinator",
      phone: "+911234567890",
      email: "camp-bank@test.example",
      address: "1 Camp Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const campId = await ctx.db.insert("bloodCamps", {
      organizationId: orgId,
      title: "Community Blood Camp",
      description: "Voluntary blood donation camp",
      venue: "City Hall",
      city: "Pune",
      date: FUTURE,
      startTime: "09:00",
      endTime: "17:00",
      capacity: 20,
      organizer: "Camp Test Blood Bank",
      status: "upcoming",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const memberA = await ctx.db.insert("users", {
      name: "Member A",
      email: "member-a@camp.test",
      role: "community",
      roles: ["community"],
      phone: "+919876500001",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const memberB = await ctx.db.insert("users", {
      name: "Member B",
      email: "member-b@camp.test",
      role: "community",
      roles: ["community"],
      phone: "+919876500002",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const hospitalUser = await ctx.db.insert("users", {
      name: "Hospital Staff",
      email: "hospital@camp.test",
      role: "hospital",
      roles: ["hospital"],
      phone: "+919876500003",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    return { orgId, campId, memberA, memberB, hospitalUser };
  });
}

describe("blood donation camp registration", () => {
  test("a member registers successfully and the registration is persisted for that owner only", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asA = t.withIdentity({ subject: seeded.memberA });
    const asB = t.withIdentity({ subject: seeded.memberB });

    const result = await asA.mutation(api.camps.register, { campId: seeded.campId });
    expect(result.ok).toBe(true);

    const rows = await t.run(async (ctx) => await ctx.db.query("campRegistrations").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].campId).toBe(seeded.campId);
    expect(rows[0].userId).toBe(seeded.memberA);
    expect(rows[0].status).toBe("registered");
    expect(rows[0].createdAt).toBeGreaterThan(0);

    const notifications = await t.run(async (ctx) => await ctx.db.query("notifications").collect());
    expect(notifications.some((row) => row.userId === seeded.memberA && row.kind === "camp")).toBe(true);

    const mineA = await asA.query(api.camps.myRegistrations, {});
    expect(mineA).toHaveLength(1);
    expect(mineA[0].campId).toBe(seeded.campId);
    const mineB = await asB.query(api.camps.myRegistrations, {});
    expect(mineB).toHaveLength(0);

    // Member B cannot cancel Member A's registration.
    await expect(asB.mutation(api.camps.cancelRegistration, { campId: seeded.campId })).rejects.toThrow(
      /No active registration/,
    );
    const afterAttempt = await t.run(async (ctx) => await ctx.db.query("campRegistrations").collect());
    expect(afterAttempt[0].status).toBe("registered");
  });

  test("missing required fields and invalid camp or member references are rejected", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asA = t.withIdentity({ subject: seeded.memberA });

    await expect(asA.mutation(api.camps.register, {} as never)).rejects.toThrow();
    await expect(
      asA.mutation(api.camps.register, { campId: "not-a-camp-id" as never }),
    ).rejects.toThrow();

    // Unknown signed-in account cannot register.
    await expect(
      t.withIdentity({ subject: "missing-user-id" }).mutation(api.camps.register, {
        campId: seeded.campId,
      }),
    ).rejects.toThrow();

    // A deleted camp is not a valid reference.
    await t.run(async (ctx) => await ctx.db.delete(seeded.campId));
    await expect(asA.mutation(api.camps.register, { campId: seeded.campId })).rejects.toThrow(
      /Camp not found/,
    );
  });

  test("duplicate registration is blocked and only one active record exists", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);
    const asA = t.withIdentity({ subject: seeded.memberA });

    await asA.mutation(api.camps.register, { campId: seeded.campId });
    await expect(asA.mutation(api.camps.register, { campId: seeded.campId })).rejects.toThrow(
      /already registered/,
    );
    const rows = await t.run(async (ctx) => await ctx.db.query("campRegistrations").collect());
    expect(rows).toHaveLength(1);

    // Cancelling and registering again reuses the same row instead of duplicating it.
    await asA.mutation(api.camps.cancelRegistration, { campId: seeded.campId });
    const again = await asA.mutation(api.camps.register, { campId: seeded.campId });
    expect(again.ok).toBe(true);
    const after = await t.run(async (ctx) => await ctx.db.query("campRegistrations").collect());
    expect(after).toHaveLength(1);
    expect(after[0].status).toBe("registered");
  });

  test("signed-out, suspended and staff accounts cannot register", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seed(t);

    await expect(
      t.mutation(api.camps.register, { campId: seeded.campId }),
    ).rejects.toThrow(/signed in/);

    await expect(
      t.withIdentity({ subject: seeded.hospitalUser }).mutation(api.camps.register, {
        campId: seeded.campId,
      }),
    ).rejects.toThrow(/Only member accounts/);

    await t.run(async (ctx) => await ctx.db.patch(seeded.memberA, { suspended: true }));
    await expect(
      t.withIdentity({ subject: seeded.memberA }).mutation(api.camps.register, {
        campId: seeded.campId,
      }),
    ).rejects.toThrow(/suspended/);

    const rows = await t.run(async (ctx) => await ctx.db.query("campRegistrations").collect());
    expect(rows).toHaveLength(0);
  });
});
