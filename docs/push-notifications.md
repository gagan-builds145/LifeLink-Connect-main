# LifeLink Web Push and installable PWA

This document explains the LifeLink PWA, Web Push notifications and the separate
promotional notification campaigns.

## What was added

- `public/manifest.webmanifest` — installable manifest (`LifeLink`, standalone,
  `start_url` `/`, scope `/`, theme `#b21f34`, 192 and 512 icons, maskable icon).
- `public/sw.js` — service worker for the public offline page and Web Push.
- `public/offline.html` — offline fallback page.
- `src/lib/pwa.ts` — install, service worker and Push API helpers.
- `src/components/lifelink/PwaInstallPrompt.tsx` — install prompt, iOS Add to
  Home Screen instructions and an explicit Install LifeLink button.
- `src/components/lifelink/PushNotificationSettings.tsx` — notification
  permission introduction, device management, category controls and
  promotional preferences.
- `src/pages/OffersPage.tsx` — `/offers`, clearly labelled sponsored promotional
  content with advertiser, terms, eligibility and campaign dates.
- `src/pages/AdminPromotionsPage.tsx` — `/admin/promotions`, admin-only campaign
  drafts, approval and sending.
- `src/convex/push.ts` — subscriptions, preferences, outbox, acknowledgements,
  promotional campaigns and admin announcements.
- `src/convex/pushSend.ts` — Node action that sends Web Push with `web-push`
  and VAPID; retries and deactivates expired endpoints.
- `src/convex/lib/pushQueue.ts` — outbox enqueue helper, category inference,
  safe routes and generic lock-screen text.

Existing `notifyUser` and `queueNotification` paths now also enqueue Web Push for
real backend events. Push does not need email or SMS.

## VAPID configuration

No VAPID key pair is stored in this repository. The repository owner must
generate a new key pair for each environment:

```bash
bunx web-push generate-vapid-keys --json
```

Key handling rules:

- Set `VAPID_PRIVATE_KEY` only in the Convex deployment environment variables
  (dashboard or `npx convex env set`). Never save it in `.env.local`,
  `.env.production`, `.env.example`, docs, chat, tickets or any other project
  file.
- Never put the private key in a `VITE_*` variable. Vite copies those values
  into the public browser bundle.
- The public key is not secret. Set it as `VAPID_PUBLIC_KEY` on the same Convex
  deployment. The browser can read it through `push.getPublicKey`. You may also
  set `VITE_VAPID_PUBLIC_KEY` in your own local build environment if you want to
  avoid that query.
- If a private key was ever written to a file, sent in chat or shared, treat it
  as exposed. Generate a fresh key pair, replace `VAPID_PUBLIC_KEY` and
  `VAPID_PRIVATE_KEY` on the Convex deployment, update any local public key to
  match the new pair, and deploy again. Do not reuse the old pair.

### Browser build variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | Owner's local build environment only (optional) | Public VAPID key used by the browser to subscribe. Without it, the browser reads the public key from the Convex deployment. |

Do not commit a real value to `.env.production` or any tracked file. Public
keys are not secret, but the checked-in files stay as empty placeholders.

### Convex deployment variables

Set these on each Convex deployment (development and production), for example
with `npx convex env set <NAME> <value>` or the Convex dashboard:

| Variable | Purpose |
| --- | --- |
| `VAPID_PUBLIC_KEY` | Public VAPID key. Same value as `VITE_VAPID_PUBLIC_KEY` when that is set. |
| `VAPID_PRIVATE_KEY` | Private VAPID key. Convex deployment environment only. |
| `VAPID_SUBJECT` | Contact for push services, for example `mailto:support@lifelink.app`. |
| `CONVEX_SITE_URL` | Already required by auth. Used to build the `/push/ack` URL. |

The app reads the public key from the browser build first and falls back to the
`push.getPublicKey` query, which reads `VAPID_PUBLIC_KEY` from the Convex
deployment. The dispatcher reads the private key only from the Convex
deployment environment. If the keys are missing, deliveries are marked
`skipped` with a clear error and no notification is claimed as delivered.

## Device and browser support

| Platform | Install | Web Push |
| --- | --- | --- |
| Android (Chrome, Edge, Firefox) | Home Screen / Install app | Yes, when permission is granted. |
| Android tablets | Home Screen / Install app | Yes, when permission is granted. |
| iPhone / iPad | Share → Add to Home Screen | Installed Home Screen web app only, iOS/iPadOS 16.4+. Permission must be requested inside the installed app. |
| Windows (Chrome, Edge) | Install app | Yes, when permission is granted. |
| macOS (Chrome, Edge, Safari 16+) | Install app / Add to Dock | Yes, when permission is granted. |
| Firefox desktop | No install prompt on all platforms | Browser notifications only. |
| In-app browsers and older browsers | Not supported | Not claimed as supported. |

The UI reports `Unsupported browser`, `Install required`, `Permission denied`,
`Paused`, `Subscription expired` or `Enabled` based on real browser state. It
never shows installation instructions after the app is installed.

## Notification lifecycle

1. A real LifeLink event creates an in-app notification (`notifications`).
2. `enqueuePushForNotification` checks account prefs, category prefs, active
   devices, rate limit and the per-device idempotency key, then writes
   `pushDeliveries` rows.
3. The one-minute cron runs `pushSend.dispatchPending`, which sends with VAPID
   using `web-push`.
4. `accepted` means the push service accepted the request. It does not prove the
   device displayed it.
5. The service worker shows the notification and tries to call `/push/ack` with
   a random per-delivery token. `displayedAt` is set only when that request
   reaches the backend.
6. `404`, `410` and invalid endpoint responses mark the delivery `expired`,
   deactivate that subscription and skip its remaining queued deliveries.
   Temporary push-service failures retry with backoff (up to 5 attempts).

## Privacy and lock-screen safety

- Notification taps accept only internal LifeLink paths that start with `/`.
  External URLs fall back to the dashboard. Protected pages still require
  sign-in and server-side authorisation.
- Lab and report pushes use generic text such as “Your laboratory report is
  ready”. Prescription and bill pushes never include medicine names, amounts or
  clinical detail.
- Subscription secrets (`endpoint`, `p256dh`, `auth`) are never returned by the
  public `mySubscriptions` query. Only the signed-in owner can register or
  remove a device.
- The service worker caches only the public offline page, manifest and icons.
  It never caches API responses, private pages, auth tokens, reports or
  prescriptions.

## Retention and cleanup

- `pushDeliveries`: finished rows are deleted after 30 days by the daily
  `cleanupPushData` cron.
- `pushSubscriptions`: inactive rows are deleted after 90 days.
- In-app `notifications`: existing behaviour (latest 100 shown to the member).
- Expired or removed device subscriptions stop receiving deliveries at once.

## Promotional notifications

Promotional content is stored separately in `promoPushCampaigns`.

- Off by default. A member must enable promotional notifications and choose at
  least one interest.
- Interests: financial protection awareness, preventive health checkups, dental
  care, health checkup packages, healthcare coverage awareness.
- Maximum two per week (`weekly_two`), or one per week, or paused.
- Never targeted with symptoms, diagnoses, prescriptions, reports or private
  appointment history. Only opt-in interests, promotional preference and active
  devices are used.
- Campaigns need admin approval before sending. Direct sales phrases are
  rejected server-side. Start and end dates are enforced and expired campaigns
  cannot be sent.
- Each send writes a `promoPushLog` row per recipient so retries and repeated
  campaigns do not duplicate or exceed the weekly cap.
- The destination `/offers` labels content as sponsored/promotional, names the
  advertiser, and shows terms, eligibility and the campaign window. Nothing is
  purchased, booked or enrolled automatically.
- AI message generation is not used. Admins write and approve the copy.

## Testing on real devices

The repository cannot prove device delivery without a configured deployment and
a real browser subscription. To test:

1. Ask the owner to generate a fresh key pair. Set `VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` on the Convex deployment. Optionally
   set the public `VITE_VAPID_PUBLIC_KEY` in the local browser build
   environment. Do not save the private key in any project file. Then deploy
   the Convex functions and the site. The `/push/ack` route uses
   `CONVEX_SITE_URL`.
2. Android: open in Chrome, **Settings → Notifications → Enable Notifications**,
   install the app, close the site, then use **Send test notification**.
3. iPhone/iPad: Add to Home Screen in Safari, open the installed app, go to
   **Settings → Notifications**, enable, then send the test.
4. Desktop: enable notifications, install where offered, close the app window
   and send the test.
5. Confirm the delivery row reaches `accepted`; `displayedAt` appears after the
   device shows the notification and the acknowledgement reaches Convex.
