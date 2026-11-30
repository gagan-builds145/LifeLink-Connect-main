/**
 * Authentication-in-progress marker.
 *
 * Once a sign-in challenge has been requested the visitor is *inside* the
 * authentication flow, not a signed-out browser session. Navigating "home"
 * (app icon, logo, browser back to `/`) must keep them on the code screen
 * instead of resetting them to the public landing page.
 *
 * What is stored: the step, the email address being verified, and when the
 * challenge started. What is never stored: the verification code, the session
 * token, or anything else the authentication provider owns. The provider stays
 * the single source of truth for "authenticated" — this marker only decides
 * where an *unauthenticated* visitor belongs.
 *
 * Storage is `sessionStorage` (per tab) rather than `localStorage`:
 *  - a page refresh and an app re-open in the same tab restore the code screen;
 *  - closing the tab discards it, so a shared device does not inherit a
 *    half-finished sign-in;
 *  - nothing leaks across tabs or into URLs.
 */

export const AUTH_PROGRESS_KEY = "lifelink.auth.progress.v1";

/** Matches the provider's code lifetime; an older marker is meaningless. */
export const AUTH_PROGRESS_TTL_MS = 15 * 60 * 1000;

/** Resend is rate limited for this long after a code is requested. */
export const AUTH_RESEND_SECONDS = 45;

export type AuthProgress = {
  step: "code";
  email: string;
  startedAt: number;
};

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    // Private mode or a blocked cookie policy: the flow still works, it just
    // cannot be restored after a refresh.
    return null;
  }
}

function isValidEmail(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 3 &&
    value.length <= 320 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  );
}

/**
 * The stored progress, or null when there is none, it is malformed, or it is
 * older than the code lifetime. A malformed or expired entry is removed so it
 * can never redirect a visitor forever.
 */
export function readAuthProgress(now: number = Date.now()): AuthProgress | null {
  const store = storage();
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(AUTH_PROGRESS_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    clearAuthProgress();
    return null;
  }
  const candidate = parsed as Partial<AuthProgress> | null;
  const startedAt = candidate?.startedAt;
  const email = candidate?.email;
  const valid =
    candidate?.step === "code" &&
    isValidEmail(email) &&
    typeof startedAt === "number" &&
    Number.isFinite(startedAt) &&
    startedAt <= now + 60_000 &&
    now - startedAt < AUTH_PROGRESS_TTL_MS;

  if (!valid) {
    clearAuthProgress();
    return null;
  }
  return { step: "code", email, startedAt };
}

export function startAuthProgress(email: string, now: number = Date.now()): void {
  const store = storage();
  if (!store || !isValidEmail(email)) return;
  try {
    store.setItem(
      AUTH_PROGRESS_KEY,
      JSON.stringify({ step: "code", email, startedAt: now } satisfies AuthProgress),
    );
  } catch {
    // Storage full or blocked: the in-page flow still continues.
  }
}

export function clearAuthProgress(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(AUTH_PROGRESS_KEY);
  } catch {
    // Nothing to do; the entry is unreadable anyway.
  }
}

export function isAuthInProgress(now: number = Date.now()): boolean {
  return readAuthProgress(now) !== null;
}

/** Seconds left before "Resend code" becomes available again. */
export function resendSecondsRemaining(
  progress: AuthProgress,
  now: number = Date.now(),
): number {
  const elapsed = Math.floor((now - progress.startedAt) / 1000);
  return Math.max(0, AUTH_RESEND_SECONDS - elapsed);
}
