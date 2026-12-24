/* LifeLink service worker: offline fallback + Web Push. Never caches private data. */
const CACHE_NAME = "lifelink-offline-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/logo.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("lifelink-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function safeLocalPath(value) {
  if (typeof value !== "string" || !value) return "/community/dashboard";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("://")) {
    return "/community/dashboard";
  }
  return value;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Network first for pages. When offline, show only the public offline page.
    // No private page, report, prescription or API response is cached.
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return cached || new Response("Offline", { status: 503 });
      }),
    );
    return;
  }

  // Only the public offline assets are served from the cache.
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => (await caches.match(url.pathname)) || Response.error()),
    );
  }
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" && data.title.trim() ? data.title.slice(0, 120) : "LifeLink";
  const body =
    typeof data.body === "string" && data.body.trim()
      ? data.body.slice(0, 400)
      : "You have a new update in LifeLink.";
  const url = safeLocalPath(data.url);
  const options = {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: typeof data.tag === "string" ? data.tag.slice(0, 120) : undefined,
    renotify: false,
    data: {
      url,
      category: typeof data.category === "string" ? data.category.slice(0, 40) : "announcements",
    },
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // Display confirmation is best-effort and never blocks showing the alert.
      if (data.ackUrl && data.deliveryId && data.ackToken) {
        try {
          await fetch(data.ackUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ deliveryId: data.deliveryId, token: data.ackToken }),
            keepalive: true,
          });
        } catch {
          // Ignore acknowledgement failures.
        }
      }
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = safeLocalPath(data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) {
            try {
              await client.navigate(target);
            } catch {
              // Focus alone is enough when navigation is restricted.
            }
          } else {
            client.postMessage({ type: "NAVIGATE", url: target });
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
