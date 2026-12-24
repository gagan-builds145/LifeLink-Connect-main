import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";
import { enqueuePushForNotification } from "../src/convex/lib/pushQueue";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./push.ts": () => import("../src/convex/push"),
  "./lib/pushQueue.ts": () => import("../src/convex/lib/pushQueue"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const P256DH = "B".repeat(40);
const AUTH = "a".repeat(16);

async function seed(t: TestApp) {
  return await t.run(async (ctx) => {
    const admin = await ctx.db.insert("users", {
      name: "Admin",
      email: "admin@push.test",
      role: "admin",
      roles: ["admin"],
      createdAt: NOW,
    });
    const memberA = await ctx.db.insert("users", {
      name: "Member A",
      email: "a@push.test",
      role: "community",
      roles: ["community"],
      createdAt: NOW,
    });
    const memberB = await ctx.db.insert("users", {
      name: "Member B",
      email: "b@push.test",
      role: "community",
      roles: ["community"],
      createdAt: NOW,
    });
    return { admin, memberA, memberB };
  });
}

const endpoint = (name: string) => `https://push.example.test/send/${name}`;

function subArgs(name: string) {
  return {
    endpoint: endpoint(name),
    p256dh: P256DH,
    auth: AUTH,
    platform: "android",
    userAgent: "TestBrowser/1.0",
    installed: true,
  };
}

async function addDevice(
  t: TestApp,
  userId: string,
  name: string,
) {
  return await t.withIdentity({ subject: userId }).mutation(api.push.registerSubscription, subArgs(name));
}

async function setPromo(
  t: TestApp,
  userId: string,
  patch: {
    promotionalEnabled?: boolean;
    promotionalInterests?: ("insurance" | "preventive_checkups" | "dental_care" | "health_packages" | "health_coverage")[];
    promotionalFrequency?: "paused" | "weekly_one" | "weekly_two";
  },
) {
  await t.withIdentity({ subject: userId }).mutation(api.push.updateSettings, patch);
}

async function createApprovedCampaign(
  t: TestApp,
  admin: string,
  overrides: { title?: string; interest?: "preventive_checkups"; startAt?: number; endAt?: number } = {},
) {
  const asAdmin = t.withIdentity({ subject: admin });
  const created = await asAdmin.mutation(api.push.createPromoCampaign, {
    title: overrides.title ?? "A helpful health reminder",
    body: "Staying up to date with preventive health checks can help you understand your health better. Explore available checkup options.",
    advertiserName: "Wellness Provider Pvt Ltd",
    interest: overrides.interest ?? "preventive_checkups",
    destinationPath: "/offers",
    terms: "Sponsored promotional content. Provider terms apply. This is not medical advice.",
    eligibility: "Available to LifeLink Members who opted in.",
    startAt: overrides.startAt ?? NOW - 60_000,
    endAt: overrides.endAt ?? NOW + 7 * 86_400_000,
  });
  await asAdmin.mutation(api.push.approvePromoCampaign, { campaignId: created.campaignId });
  return created.campaignId;
}

describe("Web Push subscriptions and preferences", () => {
  test("register requires auth, dedupes endpoints, keeps multiple devices and hides secrets", async () => {
    const t = convexTest(schema, modules);
    const { memberA, memberB } = await seed(t);

    await expect(
      t.mutation(api.push.registerSubscription, subArgs("anon")),
    ).rejects.toThrow(/signed in/i);

    await addDevice(t, memberA, "a1");
    await addDevice(t, memberA, "a2");
    await addDevice(t, memberA, "a1");
    await addDevice(t, memberB, "b1");

    const asA = t.withIdentity({ subject: memberA });
    const listA = await asA.query(api.push.mySubscriptions, {});
    expect(listA).toHaveLength(2);
    for (const row of listA) {
      expect(Object.keys(row)).not.toContain("endpoint");
      expect(Object.keys(row)).not.toContain("p256dh");
      expect(Object.keys(row)).not.toContain("auth");
      expect(row.active).toBe(true);
    }
    const listB = await t.withIdentity({ subject: memberB }).query(api.push.mySubscriptions, {});
    expect(listB).toHaveLength(1);
    expect(listB[0].endpointTail).toBe(endpoint("b1").slice(-10));

    // A shared device that signs into another account moves to that account.
    await addDevice(t, memberB, "a1");
    const afterSwitch = await asA.query(api.push.mySubscriptions, {});
    expect(afterSwitch.filter((row) => row.endpointTail === endpoint("a1").slice(-10))).toHaveLength(0);
    const listBAfter = await t.withIdentity({ subject: memberB }).query(api.push.mySubscriptions, {});
    expect(listBAfter).toHaveLength(2);
  });

  test("ownership is enforced on removal and removing a device cancels queued deliveries", async () => {
    const t = convexTest(schema, modules);
    const { memberA, memberB } = await seed(t);
    const reg = await addDevice(t, memberA, "remove-1");
    await t.withIdentity({ subject: memberA }).mutation(api.push.requestTestNotification, {});
    await expect(
      t.withIdentity({ subject: memberB }).mutation(api.push.removeSubscription, {
        subscriptionId: reg.subscriptionId,
      }),
    ).rejects.toThrow(/not found/i);

    const removed = await t
      .withIdentity({ subject: memberA })
      .mutation(api.push.removeSubscription, { subscriptionId: reg.subscriptionId });
    expect(removed.ok).toBe(true);
    const rows = await t.run((ctx) => ctx.db.query("pushDeliveries").collect());
    expect(rows.every((row) => row.status === "skipped")).toBe(true);
    await expect(
      t.withIdentity({ subject: memberA }).mutation(api.push.requestTestNotification, {}),
    ).rejects.toThrow(/enable notifications on this device/i);
  });

  test("defaults, category opt-outs and master pause control the outbox", async () => {
    const t = convexTest(schema, modules);
    const { memberA } = await seed(t);
    await addDevice(t, memberA, "prefs-1");
    await addDevice(t, memberA, "prefs-2");
    const asA = t.withIdentity({ subject: memberA });

    const defaults = await asA.query(api.push.getSettings, {});
    expect(defaults?.enabled).toBe(true);
    expect(defaults?.categories.lab).toBe(true);
    expect(defaults?.promotionalEnabled).toBe(false);
    expect(defaults?.promotionalFrequency).toBe("weekly_two");

    const lab = await t.run(async (ctx) => {
      const notificationId = await ctx.db.insert("notifications", {
        userId: memberA,
        title: "Lab report ready",
        body: "Hb 9.1 low",
        kind: "system",
        category: "lab",
        read: false,
        createdAt: Date.now(),
      });
      return await enqueuePushForNotification(ctx, {
        userId: memberA,
        notificationId,
        title: "Lab report ready",
        body: "Hb 9.1 low",
        kind: "system",
        category: "lab",
        link: "/reports",
      });
    });
    expect(lab.queued).toBe(2);
    const deliveries = await t.run((ctx) => ctx.db.query("pushDeliveries").collect());
    expect(deliveries).toHaveLength(2);
    // Lock-screen text stays generic and never includes the medical detail.
    for (const row of deliveries) {
      expect(row.body).not.toContain("9.1");
      expect(row.body.toLowerCase()).toContain("laboratory report");
      expect(row.url).toBe("/reports");
    }

    await asA.mutation(api.push.updateSettings, { categories: { lab: false } });
    const labAgain = await t.run(async (ctx) => {
      const notificationId = await ctx.db.insert("notifications", {
        userId: memberA,
        title: "Lab report ready",
        body: "Hb 9.1 low",
        kind: "system",
        category: "lab",
        read: false,
        createdAt: Date.now(),
      });
      return await enqueuePushForNotification(ctx, {
        userId: memberA,
        notificationId,
        title: "Lab report ready",
        body: "Hb 9.1 low",
        kind: "system",
        category: "lab",
      });
    });
    expect(labAgain).toEqual({ queued: 0, reason: "category_off" });

    const promoOff = await t.run(async (ctx) => {
      const notificationId = await ctx.db.insert("notifications", {
        userId: memberA,
        title: "Well-being reminder",
        body: "Helpful reminder.",
        kind: "system",
        category: "promotional",
        read: false,
        createdAt: Date.now(),
      });
      return await enqueuePushForNotification(ctx, {
        userId: memberA,
        notificationId,
        title: "Well-being reminder",
        body: "Helpful reminder.",
        category: "promotional",
      });
    });
    expect(promoOff).toEqual({ queued: 0, reason: "promotional_off" });

    await asA.mutation(api.push.updateSettings, { enabled: false });
    const paused = await t.run(async (ctx) => {
      const notificationId = await ctx.db.insert("notifications", {
        userId: memberA,
        title: "Appointment confirmed",
        body: "Your appointment is confirmed.",
        kind: "system",
        category: "appointments",
        read: false,
        createdAt: Date.now(),
      });
      return await enqueuePushForNotification(ctx, {
        userId: memberA,
        notificationId,
        title: "Appointment confirmed",
        body: "Your appointment is confirmed.",
        category: "appointments",
      });
    });
    expect(paused).toEqual({ queued: 0, reason: "disabled" });
  });

  test("idempotent enqueue, retries, expired device cleanup and display acknowledgement", async () => {
    const t = convexTest(schema, modules);
    const { memberA } = await seed(t);
    const reg = await addDevice(t, memberA, "retry-1");

    const first = await t.run(async (ctx) => {
      const notificationId = await ctx.db.insert("notifications", {
        userId: memberA,
        title: "Ambulance accepted",
        body: "Your ambulance request has been accepted.",
        kind: "ambulance",
        category: "ambulance",
        read: false,
        createdAt: Date.now(),
      });
      const one = await enqueuePushForNotification(ctx, {
        userId: memberA,
        notificationId,
        title: "Ambulance accepted",
        body: "Your ambulance request has been accepted.",
        kind: "ambulance",
        link: "/ambulance",
      });
      const two = await enqueuePushForNotification(ctx, {
        userId: memberA,
        notificationId,
        title: "Ambulance accepted",
        body: "Your ambulance request has been accepted.",
        kind: "ambulance",
        link: "/ambulance",
      });
      return { one, two, notificationId };
    });
    expect(first.one.queued).toBe(1);
    expect(first.two.queued).toBe(0);

    const [delivery] = await t.run((ctx) => ctx.db.query("pushDeliveries").collect());
    await t.mutation(internal.push.markDeliveryResult, {
      deliveryId: delivery._id,
      outcome: "retry",
      statusCode: 503,
      error: "Temporary push service failure",
    });
    let sub = await t.run((ctx) => ctx.db.get(reg.subscriptionId));
    expect(sub?.failureCount).toBe(1);
    let row = await t.run((ctx) => ctx.db.get(delivery._id));
    expect(row?.status).toBe("queued");
    expect(row?.attempts).toBe(1);
    expect(row?.nextAttemptAt).toBeGreaterThan(Date.now());

    await t.mutation(internal.push.markDeliveryResult, {
      deliveryId: delivery._id,
      outcome: "accepted",
      statusCode: 201,
    });
    row = await t.run((ctx) => ctx.db.get(delivery._id));
    expect(row?.status).toBe("accepted");
    expect(row?.acceptedAt).toBeNumber();
    sub = await t.run((ctx) => ctx.db.get(reg.subscriptionId));
    expect(sub?.failureCount).toBe(0);
    expect(sub?.lastSuccessAt).toBeNumber();

    const badAck = await t.mutation(internal.push.ackDelivery, {
      deliveryId: delivery._id,
      token: "wrong",
    });
    expect(badAck.ok).toBe(false);
    const goodAck = await t.mutation(internal.push.ackDelivery, {
      deliveryId: delivery._id,
      token: row?.ackToken ?? "",
    });
    expect(goodAck.ok).toBe(true);
    row = await t.run((ctx) => ctx.db.get(delivery._id));
    expect(row?.displayedAt).toBeNumber();

    // Queue another message, then let the push service report the endpoint gone.
    await t.withIdentity({ subject: memberA }).mutation(api.push.requestTestNotification, {});
    const pending = await t.run((ctx) =>
      ctx.db
        .query("pushDeliveries")
        .withIndex("by_status", (q) => q.eq("status", "queued"))
        .collect(),
    );
    expect(pending).toHaveLength(1);
    await t.mutation(internal.push.markDeliveryResult, {
      deliveryId: pending[0]._id,
      outcome: "expired",
      statusCode: 410,
      error: "Gone",
    });
    sub = await t.run((ctx) => ctx.db.get(reg.subscriptionId));
    expect(sub?.active).toBe(false);
    expect(sub?.deactivatedReason).toBe("push_service_410");
    const expired = await t.run((ctx) => ctx.db.get(pending[0]._id));
    expect(expired?.status).toBe("expired");
    const active = await t
      .withIdentity({ subject: memberA })
      .query(api.push.mySubscriptions, {});
    expect(active.filter((device) => device.active)).toHaveLength(0);
  });
});

describe("promotional push campaigns", () => {
  test("admin approval, opt-in, interest, destination and frequency cap are enforced", async () => {
    const t = convexTest(schema, modules);
    const { admin, memberA } = await seed(t);
    await addDevice(t, memberA, "promo-1");
    await setPromo(t, memberA, {
      promotionalEnabled: true,
      promotionalInterests: ["preventive_checkups"],
      promotionalFrequency: "weekly_two",
    });
    const asAdmin = t.withIdentity({ subject: admin });
    const asA = t.withIdentity({ subject: memberA });

    await expect(
      asA.mutation(api.push.createPromoCampaign, {
        title: "Health reminder",
        body: "Taking time for preventive health checks can help you stay informed about your health.",
        advertiserName: "Provider",
        interest: "preventive_checkups",
        terms: "Sponsored promotional content. Provider terms apply.",
        eligibility: "Opted-in Members.",
        startAt: NOW - 1000,
        endAt: NOW + 86_400_000,
      }),
    ).rejects.toThrow();

    await expect(
      asAdmin.mutation(api.push.createPromoCampaign, {
        title: "Best deal today",
        body: "Buy now and get the best deal on checkups before it ends.",
        advertiserName: "Provider",
        interest: "preventive_checkups",
        terms: "Sponsored promotional content. Provider terms apply.",
        eligibility: "Opted-in Members.",
        startAt: NOW - 1000,
        endAt: NOW + 86_400_000,
      }),
    ).rejects.toThrow(/indirect wording/i);

    const created = await asAdmin.mutation(api.push.createPromoCampaign, {
      title: "A helpful preventive health reminder",
      body: "Taking time for preventive health checks can help you stay informed about your health. See which checkup packages are available.",
      advertiserName: "Wellness Provider Pvt Ltd",
      interest: "preventive_checkups",
      destinationPath: "/offers",
      terms: "Sponsored promotional content. Provider terms apply. This is not medical advice.",
      eligibility: "Available to LifeLink Members who opted in.",
      startAt: NOW - 1000,
      endAt: NOW + 7 * 86_400_000,
    });
    await expect(
      asAdmin.mutation(api.push.sendPromoCampaign, { campaignId: created.campaignId }),
    ).rejects.toThrow(/approved/i);
    await asAdmin.mutation(api.push.approvePromoCampaign, { campaignId: created.campaignId });

    const active = await t.query(api.push.listActivePromos, {});
    expect(active).toHaveLength(1);
    expect(active[0].promotional).toBe(true);
    expect(active[0].advertiserName).toBe("Wellness Provider Pvt Ltd");

    const sent = await asAdmin.mutation(api.push.sendPromoCampaign, {
      campaignId: created.campaignId,
    });
    expect(sent.sent).toBe(1);
    const deliveries = await t.run((ctx) => ctx.db.query("pushDeliveries").collect());
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].category).toBe("promotional");
    expect(deliveries[0].url).toBe(`/offers?campaign=${created.campaignId}`);
    const log = await t.run((ctx) => ctx.db.query("promoPushLog").collect());
    expect(log).toHaveLength(1);

    const second = await createApprovedCampaign(t, admin);
    const sentSecond = await asAdmin.mutation(api.push.sendPromoCampaign, { campaignId: second });
    expect(sentSecond.sent).toBe(1);

    const third = await createApprovedCampaign(t, admin);
    const sentThird = await asAdmin.mutation(api.push.sendPromoCampaign, { campaignId: third });
    expect(sentThird.sent).toBe(0);
    expect(sentThird.skippedFrequency).toBe(1);

    // Opting out blocks the next campaign immediately.
    await setPromo(t, memberA, { promotionalEnabled: false });
    const fourth = await createApprovedCampaign(t, admin);
    const sentFourth = await asAdmin.mutation(api.push.sendPromoCampaign, { campaignId: fourth });
    expect(sentFourth.sent).toBe(0);
    expect(sentFourth.skippedPreference).toBeGreaterThanOrEqual(1);
  });

  test("campaigns outside the window are not sent and members with other interests are skipped", async () => {
    const t = convexTest(schema, modules);
    const { admin, memberA } = await seed(t);
    await addDevice(t, memberA, "promo-2");
    await setPromo(t, memberA, {
      promotionalEnabled: true,
      promotionalInterests: ["dental_care"],
    });
    const campaignId = await createApprovedCampaign(t, admin);
    const asAdmin = t.withIdentity({ subject: admin });
    const result = await asAdmin.mutation(api.push.sendPromoCampaign, { campaignId });
    expect(result.sent).toBe(0);
    expect(result.skippedPreference).toBe(1);

    const future = await createApprovedCampaign(t, admin, {
      startAt: NOW + 3_600_000,
      endAt: NOW + 7_200_000,
    });
    await expect(
      asAdmin.mutation(api.push.sendPromoCampaign, { campaignId: future }),
    ).rejects.toThrow(/not started/i);
  });

  test("admin announcements are admin-only, deduped and respect category opt-outs", async () => {
    const t = convexTest(schema, modules);
    const { admin, memberA } = await seed(t);
    await addDevice(t, memberA, "announce-1");
    const asAdmin = t.withIdentity({ subject: admin });
    await expect(
      t.withIdentity({ subject: memberA }).mutation(api.push.broadcastAnnouncement, {
        title: "Service update",
        body: "LifeLink services will be updated tonight.",
      }),
    ).rejects.toThrow();

    const first = await asAdmin.mutation(api.push.broadcastAnnouncement, {
      title: "Service update",
      body: "LifeLink services will be updated tonight.",
      link: "/settings/notifications",
      dedupeKey: "announcement-1",
    });
    expect(first.recipients).toBe(1);
    const second = await asAdmin.mutation(api.push.broadcastAnnouncement, {
      title: "Service update",
      body: "LifeLink services will be updated tonight.",
      link: "/settings/notifications",
      dedupeKey: "announcement-1",
    });
    expect(second.deduped).toBe(true);
    const deliveries = await t.run((ctx) => ctx.db.query("pushDeliveries").collect());
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].category).toBe("announcements");

    await t
      .withIdentity({ subject: memberA })
      .mutation(api.push.updateSettings, { categories: { announcements: false } });
    const third = await asAdmin.mutation(api.push.broadcastAnnouncement, {
      title: "Another update",
      body: "Another important LifeLink service update for members.",
      dedupeKey: "announcement-2",
    });
    expect(third.recipients).toBe(0);
  });
});
