import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./adNotifications.ts": () => import("../src/convex/adNotifications"),
  "./notifications.ts": () => import("../src/convex/notifications"),
  "./push.ts": () => import("../src/convex/push"),
  "./lib/pushQueue.ts": () => import("../src/convex/lib/pushQueue"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 24, 10, 15, 0);

async function seedUsers(t: TestApp) {
  return await t.run(async (ctx) => {
    const admin = await ctx.db.insert("users", {
      name: "Admin",
      email: "admin@hourly.test",
      role: "admin",
      roles: ["admin"],
      createdAt: NOW - 30 * 86_400_000,
    });
    const memberA = await ctx.db.insert("users", {
      name: "Member A",
      email: "a@hourly.test",
      role: "community",
      roles: ["community"],
      createdAt: NOW - 20 * 86_400_000,
    });
    const memberB = await ctx.db.insert("users", {
      name: "Member B",
      email: "b@hourly.test",
      role: "community",
      roles: ["community"],
      createdAt: NOW - 20 * 86_400_000,
    });
    const suspended = await ctx.db.insert("users", {
      name: "Suspended",
      email: "s@hourly.test",
      role: "community",
      roles: ["community"],
      suspended: true,
      createdAt: NOW - 20 * 86_400_000,
    });
    const anonymous = await ctx.db.insert("users", {
      name: "Guest",
      isAnonymous: true,
      createdAt: NOW - 20 * 86_400_000,
    });
    return { admin, memberA, memberB, suspended, anonymous };
  });
}

async function insertAd(
  t: TestApp,
  admin: string,
  overrides: {
    title: string;
    description?: string;
    active?: boolean;
    startsAt?: number;
    endsAt?: number;
    link?: string;
  },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("memberAds", {
      title: overrides.title,
      description: overrides.description ?? "A short promotional description for testing.",
      campaign: "test-campaign",
      link: overrides.link,
      sortOrder: 1,
      active: overrides.active ?? true,
      startsAt: overrides.startsAt,
      endsAt: overrides.endsAt,
      createdByUserId: admin as never,
      createdAt: NOW - HOUR,
      updatedAt: NOW - HOUR,
    }),
  );
}

describe("hourly ad notifications", () => {
  test("sends exactly one random active-ad notification per user per hour", async () => {
    const t = convexTest(schema, modules);
    const { admin, memberA, memberB, suspended, anonymous } = await seedUsers(t);
    await insertAd(t, admin, { title: "Health Checkup Offer", link: "/offers?ad=checkup" });
    await insertAd(t, admin, { title: "Dental Care Offer", link: "/offers?ad=dental" });
    // Rows outside the active window or marked inactive must never be chosen.
    await insertAd(t, admin, { title: "Inactive Ad", active: false });
    await insertAd(t, admin, { title: "Expired Ad", endsAt: NOW - HOUR });
    await insertAd(t, admin, { title: "Future Ad", startsAt: NOW + HOUR });

    // Member A opted in to promotional push and has one active device.
    await t.run(async (ctx) => {
      await ctx.db.insert("pushPreferences", {
        userId: memberA,
        enabled: true,
        categories: {
          appointments: true,
          ambulance: true,
          lab: true,
          bloodDonation: true,
          prescriptions: true,
          bills: true,
          hospitalStaff: true,
          announcements: true,
        },
        promotionalEnabled: true,
        promotionalInterests: ["health_packages"],
        promotionalFrequency: "weekly_two",
        updatedAt: NOW - HOUR,
      });
      await ctx.db.insert("pushSubscriptions", {
        userId: memberA,
        endpoint: "https://push.example.test/hourly/a",
        p256dh: "B".repeat(40),
        auth: "a".repeat(16),
        active: true,
        failureCount: 0,
        createdAt: NOW - HOUR,
        updatedAt: NOW - HOUR,
      });
    });

    const first = await t.mutation(internal.adNotifications.sendHourlyAdNotifications, {
      now: NOW,
    });
    expect(first.sent).toBe(3);
    expect(first.skipped).toBe(2);
    expect(first.pushQueued).toBe(1);
    expect(first.adPoolSize).toBe(2);

    const rows = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.kind).toBe("promotion");
      expect(row.category).toBe("promotional");
      expect(row.read).toBe(false);
      expect(["Health Checkup Offer", "Dental Care Offer"]).toContain(row.title);
      expect(["Inactive Ad", "Expired Ad", "Future Ad"]).not.toContain(row.title);
      expect(row.link).toMatch(/^\/offers\?ad=/);
      expect(row.createdAt).toBe(NOW);
    }
    expect(rows.map((row) => row.userId).sort()).toEqual([admin, memberA, memberB].sort());
    expect(rows.some((row) => row.userId === suspended)).toBe(false);
    expect(rows.some((row) => row.userId === anonymous)).toBe(false);

    const deliveries = await t.run((ctx) => ctx.db.query("pushDeliveries").collect());
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]?.userId).toBe(memberA);
    expect(deliveries[0]?.status).toBe("queued");

    // Second run in the same hour is idempotent.
    const repeat = await t.mutation(internal.adNotifications.sendHourlyAdNotifications, {
      now: NOW + 5 * 60_000,
    });
    expect(repeat.sent).toBe(0);
    expect(await t.run((ctx) => ctx.db.query("notifications").collect())).toHaveLength(3);

    // Next hour adds exactly one new notification per active user.
    const nextHour = await t.mutation(internal.adNotifications.sendHourlyAdNotifications, {
      now: NOW + HOUR,
    });
    expect(nextHour.sent).toBe(3);
    const afterNext = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(afterNext).toHaveLength(6);
    expect(afterNext.filter((row) => row.userId === memberA)).toHaveLength(2);
    expect(afterNext.filter((row) => row.userId === memberB)).toHaveLength(2);
  });

  test("uses an active ad with an external link but replaces it with a safe internal link", async () => {
    const t = convexTest(schema, modules);
    const { admin, memberA } = await seedUsers(t);
    await insertAd(t, admin, {
      title: "Partner Offer",
      description: "A partner offer with an external destination.",
      link: "https://partner.example.test/offer",
    });

    const result = await t.mutation(internal.adNotifications.sendHourlyAdNotifications, {
      now: NOW,
    });
    expect(result.sent).toBe(3);
    const row = await t.run(async (ctx) =>
      (await ctx.db.query("notifications").collect()).find((item) => item.userId === memberA),
    );
    expect(row?.title).toBe("Partner Offer");
    expect(row?.body).toBe("A partner offer with an external destination.");
    expect(row?.link).toBe("/offers");
  });

  test("hourly ads and other promotions do not push service updates out of the list", async () => {
    const t = convexTest(schema, modules);
    const { memberA } = await seedUsers(t);

    const seeded = await t.run(async (ctx) => {
      const serviceIds: string[] = [];
      const adIds: string[] = [];
      // 120 service updates, all older than the ads.
      for (let i = 0; i < 120; i += 1) {
        const createdAt = NOW - 10 * HOUR - (120 - i) * 60_000;
        const id = await ctx.db.insert("notifications", {
          userId: memberA,
          title: `Blood request update ${i}`,
          body: `Service update ${i}`,
          kind: i % 2 === 0 ? "request" : "ambulance",
          read: false,
          createdAt,
        });
        serviceIds.push(String(id));
      }
      // 30 newer ads: hourly promotion rows plus a promotional campaign row.
      for (let i = 0; i < 30; i += 1) {
        const id = await ctx.db.insert("notifications", {
          userId: memberA,
          title: `Hourly ad ${i}`,
          body: `Ad body ${i}`,
          kind: i === 29 ? "system" : "promotion",
          category: "promotional",
          dedupeKey: `hourly-ad:${memberA}:${i}`,
          read: false,
          createdAt: NOW - (30 - i) * 60_000,
        });
        adIds.push(String(id));
      }
      return { serviceIds, adIds };
    });

    const list = await t
      .withIdentity({ subject: memberA })
      .query(api.notifications.listMine, {});
    const serviceRows = list.filter((row) => row.title.startsWith("Blood request update "));
    expect(serviceRows).toHaveLength(100);
    // The newest 100 service updates survive even though 30 newer ads exist.
    expect(new Set(serviceRows.map((row) => String(row._id)))).toEqual(
      new Set(seeded.serviceIds.slice(20)),
    );
    expect(list.some((row) => row.title === "Blood request update 0")).toBe(false);
    expect(list.some((row) => row.title === "Blood request update 20")).toBe(true);
    // Ads are capped separately at the latest 24, including campaign promos.
    const adRows = list.filter((row) => row.title.startsWith("Hourly ad "));
    expect(adRows).toHaveLength(24);
    expect(new Set(adRows.map((row) => String(row._id)))).toEqual(
      new Set(seeded.adIds.slice(6)),
    );
    expect(list.some((row) => row.title === "Hourly ad 5")).toBe(false);
    expect(list.some((row) => row.title === "Hourly ad 6")).toBe(true);
    expect(list).toHaveLength(124);
    // The merged list stays newest first for both the bell and centre.
    for (let i = 1; i < list.length; i += 1) {
      expect(list[i - 1]!.createdAt).toBeGreaterThanOrEqual(list[i]!.createdAt);
    }
  });

  test("falls back to built-in ads when no active ad exists", async () => {
    const t = convexTest(schema, modules);
    const { admin } = await seedUsers(t);
    await insertAd(t, admin, { title: "Inactive Ad", active: false });
    await insertAd(t, admin, { title: "Expired Ad", endsAt: NOW - HOUR });

    const result = await t.mutation(internal.adNotifications.sendHourlyAdNotifications, {
      now: NOW,
    });
    expect(result.sent).toBe(3);
    expect(result.adPoolSize).toBe(3);
    const rows = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.kind).toBe("promotion");
      expect(row.title.length).toBeGreaterThan(0);
      expect(row.link).toMatch(/^\//);
      expect(row.link).not.toBe("//");
    }
  });
});
