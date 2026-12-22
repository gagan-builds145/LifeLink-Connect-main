import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  AUTH_PROGRESS_KEY,
  AUTH_PROGRESS_TTL_MS,
  clearAuthProgress,
  isAuthInProgress,
  readAuthProgress,
  resendSecondsRemaining,
  startAuthProgress,
} from "../src/lib/auth-progress";
import {
  LOGO_LANDING_STATE,
  readLandingIntent,
  resolveHomeRoute,
  resolveLogoHref,
} from "../src/lib/home-routing";
import { dashboardPathForRole } from "../src/lib/roles";

/**
 * App-icon / home navigation across authentication states.
 *
 * The navigation decision is a pure function of the authentication provider's
 * state plus the in-progress marker, so it can be verified without a browser.
 */
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
}

const realWindow = (globalThis as { window?: unknown }).window;

function installStorage() {
  const sessionStorage = new MemoryStorage();
  (globalThis as { window?: unknown }).window = { sessionStorage };
  return sessionStorage;
}

beforeEach(() => {
  installStorage();
});

afterEach(() => {
  (globalThis as { window?: unknown }).window = realWindow;
});

describe("home navigation: public, in-progress and authenticated", () => {
  test("signed-out with no sign-in started shows the landing page", () => {
    expect(resolveHomeRoute({ isLoading: false, isAuthenticated: false })).toEqual({
      type: "landing",
    });
    expect(resolveLogoHref()).toBe("/");
  });

  test("while the provider is restoring a session nothing is decided", () => {
    expect(
      resolveHomeRoute({ isLoading: true, isAuthenticated: false, authInProgress: true }),
    ).toEqual({ type: "loading" });
  });

  test("an in-progress sign-in keeps home inside the OTP flow, not the landing page", () => {
    startAuthProgress("doctor@hospital.example");
    expect(isAuthInProgress()).toBe(true);

    const decision = resolveHomeRoute({
      isLoading: false,
      isAuthenticated: false,
      authInProgress: isAuthInProgress(),
    });
    expect(decision).toEqual({ type: "redirect", to: "/login" });
    // The app icon is an explicit request for the public page, so it goes to
    // the landing page even mid-flow rather than trapping the visitor on the
    // code screen.
    expect(resolveLogoHref()).toBe("/");
  });

  test("after verification home goes to the role dashboard", () => {
    startAuthProgress("doctor@hospital.example");
    clearAuthProgress();

    expect(
      resolveHomeRoute({
        isLoading: false,
        isAuthenticated: true,
        role: "hospital",
        authInProgress: isAuthInProgress(),
      }),
    ).toEqual({ type: "redirect", to: "/hospital/command-center" });

    expect(resolveLogoHref()).toBe("/");
  });

  test("every dashboard role resolves to a real path", () => {
    for (const role of [
      "community",
      "donor",
      "hospital",
      "blood_bank",
      "red_cross",
      "guardian",
      "admin",
    ]) {
      const path = dashboardPathForRole(role);
      expect(path.startsWith("/")).toBe(true);
      expect(path).not.toBe("/signup");
      expect(resolveHomeRoute({ isLoading: false, isAuthenticated: true, role })).toEqual({
        type: "redirect",
        to: path,
      });
    }
  });

  test("a signed-in account without a finished role keeps the landing page", () => {
    // An unfinished sign-up has no workspace yet, so root stays the public page
    // for it too, exactly as it does for the app icon. Role setup keeps its own
    // URL: the landing page links to it and `DashboardRedirect` still sends an
    // unfinished account there after sign-in, so sign-up is not stranded.
    for (const role of ["user", "member", undefined, null]) {
      expect(resolveHomeRoute({ isLoading: false, isAuthenticated: true, role })).toEqual({
        type: "landing",
      });
    }
    expect(dashboardPathForRole("user")).toBe("/signup");
  });

  test("a legacy guest session sees the landing page, never role setup", () => {
    // The old demo path created anonymous identities. They are not accounts, so
    // `/` must keep the public page — including for a guest that somehow still
    // carries a role — instead of stranding a signed-out visitor on the picker.
    expect(
      resolveHomeRoute({
        isLoading: false,
        isAuthenticated: true,
        isAnonymous: true,
        role: "user",
      }),
    ).toEqual({ type: "landing" });
    expect(
      resolveHomeRoute({
        isLoading: false,
        isAuthenticated: true,
        isAnonymous: true,
        role: "community",
      }),
    ).toEqual({ type: "landing" });
  });

  test("the app icon's landing intent reaches the public page from any state", () => {
    expect(
      resolveHomeRoute({ isLoading: false, isAuthenticated: false, landingIntent: true }),
    ).toEqual({ type: "landing" });
    expect(
      resolveHomeRoute({
        isLoading: false,
        isAuthenticated: true,
        role: "user",
        landingIntent: true,
      }),
    ).toEqual({ type: "landing" });
    expect(
      resolveHomeRoute({
        isLoading: false,
        isAuthenticated: true,
        role: "hospital",
        landingIntent: true,
      }),
    ).toEqual({ type: "landing" });

    // The intent is carried in router state and read back defensively.
    expect(resolveLogoHref()).toBe("/");
    expect(readLandingIntent(LOGO_LANDING_STATE)).toBe(true);
    expect(readLandingIntent(null)).toBe(false);
    expect(readLandingIntent({ land: "yes" })).toBe(false);
  });

  test("after sign-out the marker is cleared and home is public again", () => {
    startAuthProgress("doctor@hospital.example");
    // createLogoutGate clears the marker on a successful sign-out; the pure
    // equivalent is asserted here.
    clearAuthProgress();

    expect(isAuthInProgress()).toBe(false);
    expect(resolveHomeRoute({ isLoading: false, isAuthenticated: false })).toEqual({
      type: "landing",
    });
  });
});

describe("authentication-in-progress marker", () => {
  test("stores the step and email but never a code", () => {
    startAuthProgress("donor@example.com");
    const raw = window.sessionStorage.getItem(AUTH_PROGRESS_KEY) ?? "";
    expect(raw).toContain("donor@example.com");
    expect(raw).toContain('"step":"code"');
    expect(raw.toLowerCase()).not.toContain("code_value");
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(["email", "startedAt", "step"]);
  });

  test("an expired marker is discarded instead of trapping the visitor", () => {
    const started = Date.now() - AUTH_PROGRESS_TTL_MS - 1;
    window.sessionStorage.setItem(
      AUTH_PROGRESS_KEY,
      JSON.stringify({ step: "code", email: "donor@example.com", startedAt: started }),
    );
    expect(readAuthProgress()).toBeNull();
    expect(window.sessionStorage.getItem(AUTH_PROGRESS_KEY)).toBeNull();
  });

  test("malformed or non-email payloads are discarded", () => {
    window.sessionStorage.setItem(AUTH_PROGRESS_KEY, "{not json");
    expect(readAuthProgress()).toBeNull();

    window.sessionStorage.setItem(
      AUTH_PROGRESS_KEY,
      JSON.stringify({ step: "email", email: "donor@example.com", startedAt: Date.now() }),
    );
    expect(readAuthProgress()).toBeNull();

    window.sessionStorage.setItem(
      AUTH_PROGRESS_KEY,
      JSON.stringify({ step: "code", email: "not-an-email", startedAt: Date.now() }),
    );
    expect(readAuthProgress()).toBeNull();
  });

  test("the resend timer counts down from the moment the code was requested", () => {
    const startedAt = Date.now() - 10_000;
    expect(resendSecondsRemaining({ step: "code", email: "a@b.co", startedAt })).toBe(35);
    expect(
      resendSecondsRemaining({ step: "code", email: "a@b.co", startedAt: startedAt - 60_000 }),
    ).toBe(0);
  });

  test("storage being unavailable never breaks the flow", () => {
    (globalThis as { window?: unknown }).window = {
      get sessionStorage(): Storage {
        throw new Error("blocked");
      },
    };
    expect(readAuthProgress()).toBeNull();
    expect(() => startAuthProgress("donor@example.com")).not.toThrow();
    expect(() => clearAuthProgress()).not.toThrow();
    expect(isAuthInProgress()).toBe(false);
  });
});
