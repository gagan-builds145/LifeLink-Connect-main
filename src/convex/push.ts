import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import {
  audit,
  optionalUser,
  requireRole,
  requireText,
  requireUser,
} from "./lib/helpers";
import {
  DEFAULT_CATEGORY_PREFS,
  enqueuePushForNotification,
  normalizePushPrefs,
  type ServicePushCategory,
} from "./lib/pushQueue";
import { promoFrequencyValidator, promoInterestValidator } from "./validators";

const PROMO_INTERESTS = [
  "insurance",
  "preventive_checkups",
  "dental_care",
  "health_packages",
  "health_coverage",
] as const;

const DIRECT_SALES_PATTERNS: RegExp[] = [
  /buy now/i,
  /limited[\s-]time offer/i,
  /best deal/i,
  /hurry up/i,
  /get yours today/i,
  /don'?t miss this offer/i,
  /purchase this insurance/i,
];

function validatePromoCopy(text: string, label: string) {
  for (const pattern of DIRECT_SALES_PATTERNS) {
    if (pattern.test(text)) {
      throw new Error(
        `${label} must use helpful, indirect wording. Remove direct sales language.`,
      );
    }
  }
}

function safeInternalPath(path: string | undefined, fallback: string) {
  const value = (path ?? "").trim();
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("://")) {
    throw new Error("Destination must be an internal LifeLink path.");
  }
  return value.slice(0, 300);
}

const WEEK_MS = 7 * 86_400_000;

export const getPublicKey = query({
  args: {},
  handler: async () => process.env.VAPID_PUBLIC_KEY ?? null,
});

export const registerSubscription = mutation({
  args: {
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgent: v.optional(v.string()),
    platform: v.optional(v.string()),
    installed: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const endpoint = args.endpoint.trim();
    if (!/^https:\/\/\S+$/i.test(endpoint) || endpoint.length > 2048) {
      throw new Error("Invalid push endpoint.");
    }
    const p256dh = args.p256dh.trim();
    const auth = args.auth.trim();
    if (p256dh.length < 20 || p256dh.length > 256 || !/^[A-Za-z0-9_\-=+/]+$/.test(p256dh)) {
      throw new Error("Invalid push encryption key.");
    }
    if (auth.length < 8 || auth.length > 128 || !/^[A-Za-z0-9_\-=+/]+$/.test(auth)) {
      throw new Error("Invalid push authentication secret.");
    }
    const userAgent = args.userAgent?.trim().slice(0, 300) || undefined;
    const platform = args.platform?.trim().slice(0, 60) || undefined;
    const now = Date.now();

    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    let subscriptionId;
    if (existing) {
      // The endpoint belongs to the signed-in account. If a shared device
      // switches accounts, queued rows for the previous account are cancelled.
      if (existing.userId !== user._id) {
        const pending = await ctx.db
          .query("pushDeliveries")
          .withIndex("by_subscription", (q) =>
            q.eq("subscriptionId", existing._id).eq("status", "queued"),
          )
          .collect();
        for (const row of pending) {
          await ctx.db.patch(row._id, {
            status: "skipped",
            lastError: "Device owner changed before delivery.",
          });
        }
      }
      await ctx.db.patch(existing._id, {
        userId: user._id,
        p256dh,
        auth,
        userAgent,
        platform,
        installed: args.installed,
        active: true,
        failureCount: 0,
        lastStatusCode: undefined,
        deactivatedReason: undefined,
        deactivatedAt: undefined,
        updatedAt: now,
      });
      subscriptionId = existing._id;
    } else {
      subscriptionId = await ctx.db.insert("pushSubscriptions", {
        userId: user._id,
        endpoint,
        p256dh,
        auth,
        userAgent,
        platform,
        installed: args.installed,
        active: true,
        failureCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    const prefs = await ctx.db
      .query("pushPreferences")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (!prefs) {
      await ctx.db.insert("pushPreferences", {
        userId: user._id,
        enabled: true,
        categories: { ...DEFAULT_CATEGORY_PREFS },
        promotionalEnabled: false,
        promotionalInterests: [],
        promotionalFrequency: "weekly_two",
        updatedAt: now,
      });
    } else if (!prefs.enabled) {
      await ctx.db.patch(prefs._id, { enabled: true, updatedAt: now });
    }
    return { subscriptionId };
  },
});

export const removeSubscription = mutation({
  args: { subscriptionId: v.id("pushSubscriptions") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const subscription = await ctx.db.get(args.subscriptionId);
    if (!subscription || subscription.userId !== user._id) {
      throw new Error("Device subscription not found.");
    }
    const pending = await ctx.db
      .query("pushDeliveries")
      .withIndex("by_subscription", (q) =>
        q.eq("subscriptionId", subscription._id).eq("status", "queued"),
      )
      .collect();
    for (const row of pending) {
      await ctx.db.patch(row._id, { status: "skipped", lastError: "Device removed by the user." });
    }
    await ctx.db.delete(subscription._id);
    return { ok: true };
  },
});

export const removeSubscriptionByEndpoint = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const subscription = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint.trim()))
      .first();
    if (!subscription || subscription.userId !== user._id) {
      return { removed: false };
    }
    const pending = await ctx.db
      .query("pushDeliveries")
      .withIndex("by_subscription", (q) =>
        q.eq("subscriptionId", subscription._id).eq("status", "queued"),
      )
      .collect();
    for (const row of pending) {
      await ctx.db.patch(row._id, { status: "skipped", lastError: "Device removed by the user." });
    }
    await ctx.db.delete(subscription._id);
    return { removed: true };
  },
});

/** Safe device list: never returns endpoint or encryption secrets. */
export const mySubscriptions = query({
  args: {},
  handler: async (ctx) => {
    const user = await optionalUser(ctx);
    if (!user) return [];
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        _id: row._id,
        endpointTail: row.endpoint.slice(-10),
        userAgent: row.userAgent ?? null,
        platform: row.platform ?? null,
        installed: row.installed ?? false,
        active: row.active,
        failureCount: row.failureCount,
        lastStatusCode: row.lastStatusCode ?? null,
        deactivatedReason: row.deactivatedReason ?? null,
        createdAt: row.createdAt,
        lastAttemptAt: row.lastAttemptAt ?? null,
        lastSuccessAt: row.lastSuccessAt ?? null,
      }));
  },
});

export const getSettings = query({
  args: {},
  handler: async (ctx) => {
    const user = await optionalUser(ctx);
    if (!user) return null;
    const row = await ctx.db
      .query("pushPreferences")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const prefs = normalizePushPrefs(row);
    return {
      ...prefs,
      updatedAt: row?.updatedAt ?? null,
    };
  },
});

export const updateSettings = mutation({
  args: {
    enabled: v.optional(v.boolean()),
    categories: v.optional(
      v.object({
        appointments: v.optional(v.boolean()),
        ambulance: v.optional(v.boolean()),
        lab: v.optional(v.boolean()),
        bloodDonation: v.optional(v.boolean()),
        prescriptions: v.optional(v.boolean()),
        bills: v.optional(v.boolean()),
        hospitalStaff: v.optional(v.boolean()),
        announcements: v.optional(v.boolean()),
      }),
    ),
    promotionalEnabled: v.optional(v.boolean()),
    promotionalInterests: v.optional(v.array(promoInterestValidator)),
    promotionalFrequency: v.optional(promoFrequencyValidator),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query("pushPreferences")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const current = normalizePushPrefs(existing);
    const categories = { ...current.categories };
    if (args.categories) {
      for (const key of Object.keys(categories) as ServicePushCategory[]) {
        const next = args.categories[key];
        if (typeof next === "boolean") categories[key] = next;
      }
    }
    const interests = args.promotionalInterests
      ? Array.from(new Set(args.promotionalInterests))
      : current.promotionalInterests;
    if (args.promotionalInterests) {
      for (const interest of interests) {
        if (!(PROMO_INTERESTS as readonly string[]).includes(interest)) {
          throw new Error("Unknown promotional interest.");
        }
      }
    }
    const next = {
      enabled: args.enabled ?? current.enabled,
      categories,
      promotionalEnabled: args.promotionalEnabled ?? current.promotionalEnabled,
      promotionalInterests: interests,
      promotionalFrequency: args.promotionalFrequency ?? current.promotionalFrequency,
      updatedAt: now,
    };
    if (existing) {
      await ctx.db.patch(existing._id, next);
    } else {
      await ctx.db.insert("pushPreferences", { userId: user._id, ...next });
    }
    return { ok: true };
  },
});

/**
 * User-requested test notification. It is sent only to the requesting user's
 * own registered devices and requires notifications to be enabled.
 */
export const requestTestNotification = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const prefsRow = await ctx.db
      .query("pushPreferences")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    const prefs = normalizePushPrefs(prefsRow);
    if (!prefs.enabled) {
      throw new Error("Enable notifications before sending a test notification.");
    }
    const subscriptions = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    if (!subscriptions.some((sub) => sub.active)) {
      throw new Error("Enable notifications on this device first.");
    }
    const now = Date.now();
    const title = "LifeLink test notification";
    const body = "You will now receive LifeLink notifications on this device.";
    const notificationId = await ctx.db.insert("notifications", {
      userId: user._id,
      title,
      body,
      kind: "system",
      category: "announcements",
      link: "/settings/notifications",
      read: false,
      createdAt: now,
    });
    const result = await enqueuePushForNotification(ctx, {
      userId: user._id,
      notificationId,
      title,
      body,
      kind: "system",
      link: "/settings/notifications",
      category: "announcements",
      forceCategory: true,
      pushBody:
        "Notifications are working on this device. Open LifeLink to manage your registered devices.",
    });
    return { notificationId, queued: result.queued };
  },
});

/** Admin-only announcement to all devices that opted in to announcements. */
export const broadcastAnnouncement = mutation({
  args: {
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    dedupeKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const title = requireText(args.title, "Title", 4, 120);
    const body = requireText(args.body, "Message", 10, 400);
    const link = args.link ? safeInternalPath(args.link, "/") : "/";
    const subscriptions = await ctx.db.query("pushSubscriptions").collect();
    const userIds = Array.from(
      new Set(subscriptions.filter((sub) => sub.active).map((sub) => sub.userId)),
    );
    let recipients = 0;
    let alreadySent = 0;
    const now = Date.now();
    for (const userId of userIds) {
      if (args.dedupeKey) {
        const existing = await ctx.db
          .query("notifications")
          .withIndex("by_dedupe", (q) =>
            q.eq("dedupeKey", `${args.dedupeKey}:${userId}`),
          )
          .first();
        if (existing) {
          alreadySent += 1;
          continue;
        }
      }
      const notificationId = await ctx.db.insert("notifications", {
        userId,
        title,
        body,
        kind: "system",
        category: "announcements",
        link,
        dedupeKey: args.dedupeKey ? `${args.dedupeKey}:${userId}` : undefined,
        read: false,
        createdAt: now,
      });
      const result = await enqueuePushForNotification(ctx, {
        userId,
        notificationId,
        title,
        body,
        kind: "system",
        link,
        category: "announcements",
      });
      if (result.queued > 0) recipients += 1;
    }
    await audit(ctx, {
      actor: admin,
      action: "announcement.broadcast",
      entityType: "notification",
      entityId: args.dedupeKey ?? String(now),
      detail: `Announcement queued for ${recipients} account(s) with active push devices.`,
    });
    return { recipients, deduped: recipients === 0 && alreadySent > 0 };
  },
});

/* ------------------------- promotional campaigns ------------------------- */

export const listActivePromos = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const rows = await ctx.db.query("promoPushCampaigns").collect();
    return rows
      .filter(
        (row) =>
          (row.status === "approved" || row.status === "sent") &&
          row.startAt <= now &&
          row.endAt >= now,
      )
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        _id: row._id,
        title: row.title,
        body: row.body,
        advertiserName: row.advertiserName,
        interest: row.interest,
        destinationPath: row.destinationPath,
        terms: row.terms,
        eligibility: row.eligibility,
        startAt: row.startAt,
        endAt: row.endAt,
        promotional: true,
        sponsoredLabel: "Sponsored promotional content",
      }));
  },
});

export const createPromoCampaign = mutation({
  args: {
    title: v.string(),
    body: v.string(),
    advertiserName: v.string(),
    interest: promoInterestValidator,
    destinationPath: v.optional(v.string()),
    terms: v.string(),
    eligibility: v.string(),
    startAt: v.number(),
    endAt: v.number(),
  },
  handler: async (ctx, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const title = requireText(args.title, "Title", 4, 120);
    const body = requireText(args.body, "Message", 20, 320);
    validatePromoCopy(title, "Title");
    validatePromoCopy(body, "Message");
    const advertiserName = requireText(args.advertiserName, "Advertiser name", 2, 100);
    const terms = requireText(args.terms, "Terms", 10, 600);
    const eligibility = requireText(args.eligibility, "Eligibility", 5, 400);
    const destinationPath = safeInternalPath(args.destinationPath, "/offers");
    const now = Date.now();
    if (!Number.isFinite(args.startAt) || !Number.isFinite(args.endAt)) {
      throw new Error("Campaign start and end times are required.");
    }
    if (args.endAt <= args.startAt) throw new Error("Campaign end must be after its start.");
    if (args.endAt <= now) throw new Error("Campaign end must be in the future.");
    const campaignId = await ctx.db.insert("promoPushCampaigns", {
      title,
      body,
      advertiserName,
      interest: args.interest,
      destinationPath,
      terms,
      eligibility,
      startAt: args.startAt,
      endAt: args.endAt,
      status: "draft",
      createdByUserId: admin._id,
      createdAt: now,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: admin,
      action: "promo.campaign.created",
      entityType: "promoPushCampaign",
      entityId: String(campaignId),
      detail: `Promotional campaign draft created for ${advertiserName}.`,
    });
    return { campaignId };
  },
});

export const approvePromoCampaign = mutation({
  args: { campaignId: v.id("promoPushCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign) throw new Error("Campaign not found.");
    if (campaign.status !== "draft") throw new Error("Only draft campaigns can be approved.");
    if (campaign.endAt <= Date.now()) throw new Error("Expired campaigns cannot be approved.");
    await ctx.db.patch(campaign._id, {
      status: "approved",
      approvedByUserId: admin._id,
      approvedAt: Date.now(),
      updatedAt: Date.now(),
    });
    await audit(ctx, {
      actor: admin,
      action: "promo.campaign.approved",
      entityType: "promoPushCampaign",
      entityId: String(campaign._id),
      detail: `Promotional campaign approved for ${campaign.advertiserName}.`,
    });
    return { ok: true };
  },
});

export const cancelPromoCampaign = mutation({
  args: { campaignId: v.id("promoPushCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign) throw new Error("Campaign not found.");
    if (campaign.status === "sent") throw new Error("Sent campaigns cannot be cancelled.");
    await ctx.db.patch(campaign._id, { status: "cancelled", updatedAt: Date.now() });
    await audit(ctx, {
      actor: admin,
      action: "promo.campaign.cancelled",
      entityType: "promoPushCampaign",
      entityId: String(campaign._id),
      detail: "Promotional campaign cancelled.",
    });
    return { ok: true };
  },
});

export const sendPromoCampaign = mutation({
  args: { campaignId: v.id("promoPushCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireRole(ctx, ["admin"]);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign) throw new Error("Campaign not found.");
    if (campaign.status !== "approved") {
      throw new Error("Only approved campaigns can be sent.");
    }
    const now = Date.now();
    if (now < campaign.startAt) throw new Error("Campaign has not started yet.");
    if (now > campaign.endAt) throw new Error("Expired campaigns cannot be sent.");

    const prefsRows = await ctx.db.query("pushPreferences").collect();
    const subscriptions = await ctx.db.query("pushSubscriptions").collect();
    const activeOwners = new Set(
      subscriptions.filter((sub) => sub.active).map((sub) => String(sub.userId)),
    );
    let sent = 0;
    let skippedFrequency = 0;
    let skippedPreference = 0;
    let skippedNoDevice = 0;
    for (const prefsRow of prefsRows) {
      const prefs = normalizePushPrefs(prefsRow);
      if (
        !prefs.enabled ||
        !prefs.promotionalEnabled ||
        !prefs.promotionalInterests.includes(campaign.interest)
      ) {
        skippedPreference += 1;
        continue;
      }
      const existingLog = await ctx.db
        .query("promoPushLog")
        .withIndex("by_campaign_user", (q) =>
          q.eq("campaignId", campaign._id).eq("userId", prefsRow.userId),
        )
        .first();
      if (existingLog) continue;
      if (!activeOwners.has(String(prefsRow.userId))) {
        skippedNoDevice += 1;
        continue;
      }
      const limit =
        prefs.promotionalFrequency === "weekly_two"
          ? 2
          : prefs.promotionalFrequency === "weekly_one"
            ? 1
            : 0;
      if (limit === 0) {
        skippedPreference += 1;
        continue;
      }
      const recent = await ctx.db
        .query("promoPushLog")
        .withIndex("by_user_created", (q) =>
          q.eq("userId", prefsRow.userId).gte("createdAt", now - WEEK_MS),
        )
        .collect();
      if (recent.length >= limit) {
        skippedFrequency += 1;
        continue;
      }
      const link = `/offers?campaign=${campaign._id}`;
      const notificationId = await ctx.db.insert("notifications", {
        userId: prefsRow.userId,
        title: campaign.title,
        body: campaign.body,
        kind: "system",
        category: "promotional",
        link,
        dedupeKey: `promo:${campaign._id}:${prefsRow.userId}`,
        read: false,
        createdAt: now,
      });
      const result = await enqueuePushForNotification(ctx, {
        userId: prefsRow.userId,
        notificationId,
        title: campaign.title,
        body: campaign.body,
        kind: "system",
        link,
        category: "promotional",
        pushTitle: campaign.title,
        pushBody: campaign.body,
      });
      await ctx.db.insert("promoPushLog", {
        campaignId: campaign._id,
        userId: prefsRow.userId,
        notificationId,
        createdAt: now,
      });
      if (result.queued > 0) sent += 1;
      else skippedNoDevice += 1;
    }
    await ctx.db.patch(campaign._id, {
      status: "sent",
      sentAt: now,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: admin,
      action: "promo.campaign.sent",
      entityType: "promoPushCampaign",
      entityId: String(campaign._id),
      detail: `Promotional campaign queued for ${sent} opted-in account(s).`,
    });
    return { sent, skippedFrequency, skippedPreference, skippedNoDevice };
  },
});

export const listPromoCampaigns = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, ["admin"]);
    const campaigns = await ctx.db.query("promoPushCampaigns").collect();
    const log = await ctx.db.query("promoPushLog").collect();
    return campaigns
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((campaign) => ({
        _id: campaign._id,
        title: campaign.title,
        body: campaign.body,
        advertiserName: campaign.advertiserName,
        interest: campaign.interest,
        destinationPath: campaign.destinationPath,
        terms: campaign.terms,
        eligibility: campaign.eligibility,
        startAt: campaign.startAt,
        endAt: campaign.endAt,
        status: campaign.status,
        createdAt: campaign.createdAt,
        approvedAt: campaign.approvedAt ?? null,
        sentAt: campaign.sentAt ?? null,
        deliveryAttempts: log.filter((row) => row.campaignId === campaign._id).length,
      }));
  },
});

/* ----------------------------- outbox / worker ---------------------------- */

export const pendingPushDeliveries = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, args) => {
    const now = Date.now();
    const limit = Math.max(1, Math.min(40, Math.round(args.limit)));
    const rows = await ctx.db
      .query("pushDeliveries")
      .withIndex("by_status", (q) => q.eq("status", "queued"))
      .take(120);
    const due = rows
      .filter((row) => row.nextAttemptAt == null || row.nextAttemptAt <= now)
      .slice(0, limit);
    const out = [];
    for (const delivery of due) {
      const subscription = await ctx.db.get(delivery.subscriptionId);
      out.push({
        delivery,
        subscription: subscription
          ? {
              _id: subscription._id,
              endpoint: subscription.endpoint,
              p256dh: subscription.p256dh,
              auth: subscription.auth,
              active: subscription.active,
            }
          : null,
      });
    }
    return out;
  },
});

export const markDeliveryResult = internalMutation({
  args: {
    deliveryId: v.id("pushDeliveries"),
    outcome: v.union(
      v.literal("accepted"),
      v.literal("retry"),
      v.literal("failed"),
      v.literal("expired"),
      v.literal("skipped"),
    ),
    statusCode: v.optional(v.number()),
    error: v.optional(v.string()),
    nextAttemptAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (!delivery) return { ok: false };
    const subscription = await ctx.db.get(delivery.subscriptionId);
    const now = Date.now();
    const attempts = delivery.attempts + 1;
    const errorText = args.error ? args.error.slice(0, 300) : undefined;

    if (args.outcome === "accepted") {
      await ctx.db.patch(delivery._id, {
        status: "accepted",
        attempts,
        attemptedAt: now,
        acceptedAt: now,
        lastStatusCode: args.statusCode,
        lastError: undefined,
        nextAttemptAt: undefined,
      });
      if (subscription) {
        await ctx.db.patch(subscription._id, {
          lastSuccessAt: now,
          lastAttemptAt: now,
          lastStatusCode: args.statusCode,
          failureCount: 0,
          active: true,
          updatedAt: now,
        });
      }
      return { ok: true };
    }

    if (args.outcome === "retry") {
      await ctx.db.patch(delivery._id, {
        status: "queued",
        attempts,
        attemptedAt: now,
        lastStatusCode: args.statusCode,
        lastError: errorText,
        nextAttemptAt: args.nextAttemptAt ?? now + 60_000 * attempts,
      });
      if (subscription) {
        await ctx.db.patch(subscription._id, {
          lastAttemptAt: now,
          lastStatusCode: args.statusCode,
          failureCount: (subscription.failureCount ?? 0) + 1,
          updatedAt: now,
        });
      }
      return { ok: true };
    }

    if (args.outcome === "expired") {
      await ctx.db.patch(delivery._id, {
        status: "expired",
        attempts,
        attemptedAt: now,
        lastStatusCode: args.statusCode,
        lastError: errorText ?? "Subscription endpoint expired.",
        nextAttemptAt: undefined,
      });
      if (subscription) {
        await ctx.db.patch(subscription._id, {
          active: false,
          deactivatedAt: now,
          deactivatedReason: `push_service_${args.statusCode ?? "gone"}`,
          lastAttemptAt: now,
          lastStatusCode: args.statusCode,
          failureCount: (subscription.failureCount ?? 0) + 1,
          updatedAt: now,
        });
        const pending = await ctx.db
          .query("pushDeliveries")
          .withIndex("by_subscription", (q) =>
            q.eq("subscriptionId", subscription._id).eq("status", "queued"),
          )
          .collect();
        for (const row of pending) {
          await ctx.db.patch(row._id, {
            status: "skipped",
            lastError: "Device subscription expired.",
          });
        }
      }
      return { ok: true };
    }

    if (args.outcome === "failed") {
      await ctx.db.patch(delivery._id, {
        status: "failed",
        attempts,
        attemptedAt: now,
        lastStatusCode: args.statusCode,
        lastError: errorText,
        nextAttemptAt: undefined,
      });
      if (subscription) {
        await ctx.db.patch(subscription._id, {
          lastAttemptAt: now,
          lastStatusCode: args.statusCode,
          failureCount: (subscription.failureCount ?? 0) + 1,
          updatedAt: now,
        });
      }
      return { ok: true };
    }

    await ctx.db.patch(delivery._id, {
      status: "skipped",
      attempts,
      attemptedAt: now,
      lastStatusCode: args.statusCode,
      lastError: errorText,
      nextAttemptAt: undefined,
    });
    return { ok: true };
  },
});

/** Called by the service worker after it shows the notification. */
export const ackDelivery = internalMutation({
  args: { deliveryId: v.id("pushDeliveries"), token: v.string() },
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (!delivery || !delivery.ackToken || delivery.ackToken !== args.token) {
      return { ok: false };
    }
    if (delivery.displayedAt == null) {
      await ctx.db.patch(delivery._id, { displayedAt: Date.now() });
    }
    return { ok: true };
  },
});

/** Retention: 30-day delivery log and 90-day inactive device cleanup. */
export const cleanupPushData = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const oldDeliveries = await ctx.db.query("pushDeliveries").take(500);
    let deliveriesRemoved = 0;
    for (const row of oldDeliveries) {
      if (row.status !== "queued" && row.createdAt < now - 30 * 86_400_000) {
        await ctx.db.delete(row._id);
        deliveriesRemoved += 1;
      }
    }
    const subscriptions = await ctx.db.query("pushSubscriptions").collect();
    let subscriptionsRemoved = 0;
    for (const sub of subscriptions) {
      if (!sub.active && (sub.deactivatedAt ?? sub.updatedAt) < now - 90 * 86_400_000) {
        await ctx.db.delete(sub._id);
        subscriptionsRemoved += 1;
      }
    }
    return { deliveriesRemoved, subscriptionsRemoved };
  },
});
