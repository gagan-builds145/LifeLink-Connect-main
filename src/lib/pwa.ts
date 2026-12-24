/**
 * Browser helpers for the LifeLink PWA and Web Push.
 *
 * The service worker only handles the public offline page and push display.
 * It never caches private member pages, documents, reports or tokens.
 */

export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export type InstallSnapshot = {
  installed: boolean;
  canPrompt: boolean;
  isIOS: boolean;
  canUseIOSInstall: boolean;
  dismissed: boolean;
};

export type PushSupportState = "unsupported" | "needs-install" | "ready";

const DISMISS_KEY = "lifelink:pwa-install-dismissed";

let deferredPrompt: InstallPromptEvent | null = null;
let installedFlag = false;
let initialized = false;
const listeners = new Set<() => void>();

function emitInstall() {
  for (const listener of listeners) listener();
}

export function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof navigator !== "undefined";
}

export function isStandaloneApp(): boolean {
  if (!isBrowser()) return false;
  const media = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const minimal = window.matchMedia?.("(display-mode: minimal-ui)")?.matches;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(media || minimal || nav.standalone === true || installedFlag);
}

export function isIOSDevice(): boolean {
  if (!isBrowser()) return false;
  const ua = navigator.userAgent;
  const ipadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return /iPad|iPhone|iPod/.test(ua) || ipadOS;
}

export function isIOSSafari(): boolean {
  if (!isBrowser()) return false;
  const ua = navigator.userAgent;
  return isIOSDevice() && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
}

export function iosVersionAtLeast(major: number, minor: number): boolean {
  if (!isBrowser()) return false;
  const match = /OS (\d+)[_.](\d+)/.exec(navigator.userAgent);
  if (!match) return true;
  const foundMajor = Number(match[1]);
  const foundMinor = Number(match[2]);
  return foundMajor > major || (foundMajor === major && foundMinor >= minor);
}

export function detectPlatform(): string {
  if (!isBrowser()) return "unknown";
  const ua = navigator.userAgent;
  if (isIOSDevice()) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Windows/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macos";
  if (/Linux/i.test(ua)) return "linux";
  return "other";
}

export function deviceLabel(): string {
  if (!isBrowser()) return "This device";
  const platform = detectPlatform();
  const browser = /Edg\//.test(navigator.userAgent)
    ? "Edge"
    : /Chrome\//.test(navigator.userAgent) && !/CriOS/.test(navigator.userAgent)
      ? "Chrome"
      : /Firefox\//.test(navigator.userAgent)
        ? "Firefox"
        : /Safari\//.test(navigator.userAgent)
          ? "Safari"
          : "Browser";
  const names: Record<string, string> = {
    ios: "iPhone / iPad",
    android: "Android",
    windows: "Windows",
    macos: "macOS",
    linux: "Linux",
    other: "Device",
    unknown: "Device",
  };
  return `${names[platform] ?? "Device"} · ${browser}`;
}

function readDismissed(): boolean {
  if (!isBrowser()) return false;
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

let cachedSnapshot: InstallSnapshot | null = null;

export function getInstallSnapshot(): InstallSnapshot {
  const installed = isStandaloneApp();
  const ios = isIOSDevice();
  const next: InstallSnapshot = {
    installed,
    canPrompt: !installed && deferredPrompt != null,
    isIOS: ios,
    canUseIOSInstall: !installed && ios,
    dismissed: readDismissed(),
  };
  if (
    !cachedSnapshot ||
    cachedSnapshot.installed !== next.installed ||
    cachedSnapshot.canPrompt !== next.canPrompt ||
    cachedSnapshot.isIOS !== next.isIOS ||
    cachedSnapshot.canUseIOSInstall !== next.canUseIOSInstall ||
    cachedSnapshot.dismissed !== next.dismissed
  ) {
    cachedSnapshot = next;
  }
  return cachedSnapshot;
}

export function subscribeInstallState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Call once before React renders so early browser events are not missed. */
export function initPwaInstallCapture(): void {
  if (!isBrowser() || initialized) return;
  initialized = true;
  if (isStandaloneApp()) installedFlag = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as InstallPromptEvent;
    emitInstall();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedFlag = true;
    try {
      window.localStorage.removeItem(DISMISS_KEY);
    } catch {
      // Ignore storage failures.
    }
    emitInstall();
  });
  window.addEventListener("pageshow", () => emitInstall());
}

export function dismissInstallPrompt(): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // Ignore storage failures.
  }
  emitInstall();
}

export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferredPrompt) return "unavailable";
  const event = deferredPrompt;
  deferredPrompt = null;
  try {
    await event.prompt();
    const choice = await event.userChoice;
    emitInstall();
    return choice.outcome;
  } catch {
    emitInstall();
    return "unavailable";
  }
}

/* ------------------------------- service worker ------------------------------- */

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isBrowser() || !("serviceWorker" in navigator)) return Promise.resolve(null);
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        // Check for a newer worker so deployed updates do not leave stale code.
        registration.update().catch(() => undefined);
        return registration;
      })
      .catch(() => {
        swRegistrationPromise = null;
        return null;
      });
  }
  return swRegistrationPromise;
}

export async function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isBrowser() || !("serviceWorker" in navigator)) return null;
  return registerServiceWorker();
}

export function getPushSupportState(): PushSupportState {
  if (!isBrowser()) return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  if (isIOSDevice()) {
    // iOS and iPadOS support Web Push only in installed Home Screen web apps
    // on 16.4 and later.
    if (!isStandaloneApp()) return "needs-install";
    if (!iosVersionAtLeast(16, 4)) return "unsupported";
  }
  return "ready";
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (!isBrowser() || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(base64);
    const buffer = new ArrayBuffer(raw.length);
    const output = new Uint8Array(buffer);
    for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
    return output;
  } catch {
    return null;
  }
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  const registration = await getServiceWorkerRegistration();
  if (!registration?.pushManager) return null;
  try {
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeToPush(publicKey: string): Promise<PushSubscription | null> {
  const registration = await getServiceWorkerRegistration();
  if (!registration?.pushManager) return null;
  const key = urlBase64ToUint8Array(publicKey);
  if (!key) return null;
  const existing = await registration.pushManager.getSubscription();
  if (existing) return existing;
  return await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
}

export async function unsubscribeCurrentDevice(): Promise<void> {
  const subscription = await getCurrentPushSubscription();
  if (subscription) {
    try {
      await subscription.unsubscribe();
    } catch {
      // Already unsubscribed.
    }
  }
}

export function subscriptionToPayload(subscription: PushSubscription) {
  const json = subscription.toJSON();
  return {
    endpoint: subscription.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
  };
}

export function endpointTail(endpoint: string): string {
  return endpoint.slice(-10);
}

export const PUSH_CATEGORY_OPTIONS = [
  {
    key: "appointments",
    label: "Appointments",
    detail: "Booking, confirmation, cancellation and reminders.",
  },
  {
    key: "ambulance",
    label: "Ambulance",
    detail: "Request accepted, assigned, status changes and completion.",
  },
  {
    key: "lab",
    label: "Lab and reports",
    detail: "Sample collection updates and new report alerts. Generic text only on the lock screen.",
  },
  {
    key: "bloodDonation",
    label: "Blood donation",
    detail: "Camp registrations, donor requests and recorded donations.",
  },
  {
    key: "prescriptions",
    label: "Prescriptions",
    detail: "New or updated prescriptions. Medicine details stay inside LifeLink.",
  },
  {
    key: "bills",
    label: "Bills and payments",
    detail: "New bills and payment status changes.",
  },
  {
    key: "hospitalStaff",
    label: "Hospital and staff accounts",
    detail: "Verification and account review updates.",
  },
  {
    key: "announcements",
    label: "Service announcements",
    detail: "Important LifeLink service and account updates.",
  },
] as const;

export const PROMO_INTEREST_OPTIONS = [
  { key: "insurance", label: "Financial protection awareness" },
  { key: "preventive_checkups", label: "Preventive health checkups" },
  { key: "dental_care", label: "Dental care" },
  { key: "health_packages", label: "Health checkup packages" },
  { key: "health_coverage", label: "Healthcare coverage awareness" },
] as const;

export const PROMO_FREQUENCY_OPTIONS = [
  { key: "weekly_two", label: "Up to 2 per week" },
  { key: "weekly_one", label: "Up to 1 per week" },
  { key: "paused", label: "Paused" },
] as const;
