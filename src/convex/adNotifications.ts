import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { enqueuePushForNotification } from "./lib/pushQueue";

const HOUR_MS = 3_600_000;

const FALLBACK_ADS = [
  {
    title: "Fresh health offers on LifeLink",
    body: "Open Offers to see the latest health services and partner offers in your account.",
    link: "/offers",
  },
  {
    title: "Find care near you",
    body: "Search verified hospitals and doctors and book an appointment from LifeLink.",
    link: "/appointments",
  },
  {
    title: "Your LifeLink services in one place",
    body: "Explore ambulance, blood donation, appointments and health records from your home page.",
    link: "/community/dashboard",
  },
] as const;

function safeInternalLink(link: unknown): string {
  if (typeof link !== "string") return "/offers";
  const trimmed = link.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("://")) {
    return "/offers";
  }
  return trimmed;
}

/**
 * Hourly promotional notification.
 *
 * Every active account gets exactly one random ad notification per UTC hour.
 * The random ad comes from active memberAds inside their campaign window, or
 * from a small fallback set when no ad is active. The hour bucket in dedupeKey
 * makes retries and duplicate cron starts idempotent. Push is queued only for
 * accounts that opted in to promotional push; no email is sent.
 */
export const sendHourlyAdNotifications = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const hourBucket = Math.floor(now / HOUR_MS);

    const adRows = await ctx.db.query("memberAds").collect();
    const activeAds = adRows.filter(
      (ad) =>
        ad.active === true &&
        (typeof ad.startsAt !== "number" || ad.startsAt <= now) &&
        (typeof ad.endsAt !== "number" || ad.endsAt >= now) &&
        typeof ad.title === "string" &&
        ad.title.trim().length > 0 &&
        typeof ad.description === "string" &&
        ad.description.trim().length > 0,
    );
    const adPool =
      activeAds.length > 0
        ? activeAds.map((ad) => ({
            title: ad.title.trim(),
            body: ad.description.trim(),
            link: safeInternalLink(ad.link),
          }))
        : FALLBACK_ADS.map((ad) => ({ ...ad }));

    const users = await ctx.db.query("users").collect();
    let sent = 0;
    let skipped = 0;
    let pushQueued = 0;

    for (const user of users) {
      if (user.isAnonymous === true || user.suspended === true) {
        skipped += 1;
        continue;
      }
      const dedupeKey = `hourly-ad:${user._id}:${hourBucket}`;
      const existing = await ctx.db
        .query("notifications")
        .withIndex("by_dedupe", (q) => q.eq("dedupeKey", dedupeKey))
        .first();
      if (existing) {
        skipped += 1;
        continue;
      }

      const ad = adPool[Math.floor(Math.random() * adPool.length)] ?? adPool[0];
      const notificationId = await ctx.db.insert("notifications", {
        userId: user._id,
        title: ad.title,
        body: ad.body,
        kind: "promotion",
        category: "promotional",
        link: ad.link,
        dedupeKey,
        read: false,
        createdAt: now,
      });
      const result = await enqueuePushForNotification(ctx, {
        userId: user._id,
        notificationId,
        title: ad.title,
        body: ad.body,
        kind: "promotion",
        link: ad.link,
        category: "promotional",
        pushTitle: ad.title,
        pushBody: ad.body,
      });
      if (result.queued > 0) pushQueued += 1;
      sent += 1;
    }

    return { sent, skipped, pushQueued, hourBucket, adPoolSize: adPool.length };
  },
});
