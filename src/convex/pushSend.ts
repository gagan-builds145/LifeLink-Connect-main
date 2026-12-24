"use node";

import * as webpush from "web-push";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const BATCH = 20;
const MAX_ATTEMPTS = 5;

type PendingDeliveryRow = {
  delivery: {
    _id: Id<"pushDeliveries">;
    attempts: number;
    title: string;
    body: string;
    url: string;
    tag: string;
    category: string;
    ackToken?: string;
  };
  subscription: {
    _id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    active: boolean;
  } | null;
};

/**
 * Drains the Web Push outbox with VAPID authentication.
 *
 * "accepted" means the push service accepted the request for delivery. The
 * operating system decides whether and when to show it. Device display is only
 * recorded when the service worker acknowledges it through /push/ack.
 */
export const dispatchPending = internalAction({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.runQuery(internal.push.pendingPushDeliveries, {
      limit: BATCH,
    })) as PendingDeliveryRow[];
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT ?? "mailto:support@lifelink.app";

    let processed = 0;
    let accepted = 0;
    let retrying = 0;
    let expired = 0;
    let failed = 0;
    let skipped = 0;

    if (!publicKey || !privateKey) {
      for (const row of rows) {
        processed += 1;
        await ctx.runMutation(internal.push.markDeliveryResult, {
          deliveryId: row.delivery._id,
          outcome: "skipped",
          error:
            "Web Push is not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on the Convex deployment.",
        });
        skipped += 1;
      }
      return { processed, accepted, retrying, expired, failed, skipped };
    }

    const siteUrl = (process.env.CONVEX_SITE_URL ?? "").replace(/\/$/, "");
    for (const row of rows) {
      processed += 1;
      const subscription = row.subscription;
      if (!subscription || !subscription.active) {
        await ctx.runMutation(internal.push.markDeliveryResult, {
          deliveryId: row.delivery._id,
          outcome: "skipped",
          error: "Device subscription is not active.",
        });
        skipped += 1;
        continue;
      }
      const payload = JSON.stringify({
        title: row.delivery.title,
        body: row.delivery.body,
        url: row.delivery.url,
        tag: row.delivery.tag,
        category: row.delivery.category,
        deliveryId: row.delivery._id,
        ackUrl: siteUrl ? `${siteUrl}/push/ack` : undefined,
        ackToken: row.delivery.ackToken,
      });
      try {
        const response = await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payload,
          {
            vapidDetails: { subject, publicKey, privateKey },
            TTL: 86_400,
            urgency: row.delivery.category === "ambulance" ? "high" : "normal",
            contentEncoding: "aes128gcm",
            timeout: 15_000,
          },
        );
        await ctx.runMutation(internal.push.markDeliveryResult, {
          deliveryId: row.delivery._id,
          outcome: "accepted",
          statusCode: response?.statusCode ?? 201,
        });
        accepted += 1;
      } catch (error) {
        const raw = error as { statusCode?: unknown; body?: unknown } | null;
        const statusCode =
          raw && typeof raw.statusCode === "number" ? raw.statusCode : undefined;
        const message =
          error instanceof Error ? error.message.slice(0, 200) : "Push delivery failed.";
        if (statusCode === 400 || statusCode === 404 || statusCode === 410) {
          // Expired, unsubscribed or invalid endpoint: deactivate it instead
          // of retrying a device that can no longer receive pushes.
          await ctx.runMutation(internal.push.markDeliveryResult, {
            deliveryId: row.delivery._id,
            outcome: "expired",
            statusCode,
            error: message,
          });
          expired += 1;
        } else if (statusCode === 401 || statusCode === 403) {
          await ctx.runMutation(internal.push.markDeliveryResult, {
            deliveryId: row.delivery._id,
            outcome: "failed",
            statusCode,
            error: "Push service rejected the VAPID credentials.",
          });
          failed += 1;
        } else if (
          statusCode === 429 ||
          statusCode === undefined ||
          statusCode >= 500
        ) {
          const attempts = row.delivery.attempts + 1;
          if (attempts >= MAX_ATTEMPTS) {
            await ctx.runMutation(internal.push.markDeliveryResult, {
              deliveryId: row.delivery._id,
              outcome: "failed",
              statusCode,
              error: message,
            });
            failed += 1;
          } else {
            const nextAttemptAt =
              Date.now() + Math.min(60_000 * 2 ** row.delivery.attempts, 3_600_000);
            await ctx.runMutation(internal.push.markDeliveryResult, {
              deliveryId: row.delivery._id,
              outcome: "retry",
              statusCode,
              error: message,
              nextAttemptAt,
            });
            retrying += 1;
          }
        } else {
          await ctx.runMutation(internal.push.markDeliveryResult, {
            deliveryId: row.delivery._id,
            outcome: "failed",
            statusCode,
            error: message,
          });
          failed += 1;
        }
      }
    }
    return { processed, accepted, retrying, expired, failed, skipped };
  },
});
