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
import { resolveHomeRoute, resolveLogoHref } from "../src/lib/home-routing";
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
    expect(resolveLogoHref({ isAuthenticated: false })).toBe("/");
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
    expect(resolveLogoHref({ isAuthenticated: false, authInProgress: true })).toBe("/login");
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
    ).toEqual({ type: "redirect", to: "/hospital/dashboard" });

    expect(
      resolveLogoHref({ isAuthenticated: true, role: "blood_bank", authInProgress: false }),
    ).toBe("/blood-bank/dashboard");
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

  test("a signed-in account without a finished role goes to role setup", () => {
    expect(
      resolveHomeRoute({ isLoading: false, isAuthenticated: true, role: "user" }),
    ).toEqual({ type: "redirect", to: "/signup" });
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
