import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

/**
 * Storage deadlines are enforced even when nobody opens a dashboard: once a
 * day every verified organization's batches are re-checked, and any group
 * whose deadline has passed raises the same automatic network request as a
 * manual low-stock update (hospitals -> nearby hospitals, Red Cross sources
 * and donors; Red Cross branches -> donors only).
 */
const crons = cronJobs();

crons.daily(
  "blood storage deadline sweep",
  { hourUTC: 1, minuteUTC: 30 },
  internal.inventory.expirySweep,
);

// Software-in-the-loop drone telemetry only. No real aircraft is commanded.
crons.interval(
  "drone telemetry simulation",
  { seconds: 30 },
  internal.drones.simulateTelemetry,
);

// Automated donor calls: retries within the configured attempt, cooldown and
// quiet-hours limits. Suppressed calls are never retried.
crons.interval(
  "automated donor call dispatch",
  { minutes: 5 },
  internal.donorCalls.dispatchPending,
  { limit: 10 },
);

// Retention: drains queued email/SMS/push attempts and records provider status.
crons.interval(
  "notification outbox dispatch",
  { seconds: 120 },
  internal.notificationsQueue.dispatchPending,
);

// Web Push delivery: VAPID-signed sends, retries and expired endpoint cleanup.
crons.interval(
  "web push outbox dispatch",
  { seconds: 60 },
  internal.pushSend.dispatchPending,
);

// One random ad notification per active account each hour.
crons.interval(
  "hourly ad notifications",
  { hours: 1 },
  internal.adNotifications.sendHourlyAdNotifications,
  {},
);

// Retention: 30-day delivery log and 90-day inactive device cleanup.
crons.daily(
  "web push data retention cleanup",
  { hourUTC: 2, minuteUTC: 45 },
  internal.push.cleanupPushData,
);

// Fallback synchronisation for integrations marked periodic (mock adapters
// only; live sync requires an operator-triggered credentialed action).
crons.interval(
  "periodic facility sync",
  { hours: 6 },
  internal.integrations.runPeriodicSyncs,
);

// XGBoost forecast refresh. If ML_SERVICE_URL is absent the internal action
// skips rather than inventing a forecast.
crons.daily(
  "demand forecast refresh",
  { hourUTC: 2, minuteUTC: 10 },
  internal.ml.refreshScheduledForecasts,
);

crons.daily(
  "demand anomaly sweep",
  { hourUTC: 2, minuteUTC: 30 },
  internal.forecasting.anomalySweep,
);

// Reminds Guardians and administrators before document expiry, marks expired
// documents and removes operational eligibility. Notifications are deduped.
crons.daily(
  "guardian document expiry sweep",
  { hourUTC: 3, minuteUTC: 0 },
  internal.guardianDocuments.expirySweep,
);


// Searching emergency bookings re-check the live network on a bounded schedule.
// Each booking carries its own next-attempt time and attempt cap, so this job is
// idempotent and cannot schedule unlimited retries.
crons.interval(
  "re-match searching ambulance bookings",
  { minutes: 1 },
  internal.ambulances.rematchSearchingBookings,
);

// Ambulance requests that nobody accepts must not stay open forever.
crons.interval(
  "expire stale ambulance requests",
  { minutes: 10 },
  internal.ambulances.expireStaleBookings,
);

// Hospital salary auto-debit is deliberately not scheduled in Phase 1. The
// legacy job wrote "paid" rows without a verified payment provider. It stays
// available as an internal no-op until verified payroll payments exist.

export default crons;
