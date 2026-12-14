import { dashboardPathForRole, hasDashboardRole } from "./roles";

export type HomeRouteDecision =
  | { type: "loading" }
  | { type: "landing" }
  | { type: "redirect"; to: string };

/**
 * Decide what `/` renders without exposing the public landing page while
 * authentication is still being restored.
 *
 * Root is the public page for every visitor without a workspace: signed-out
 * visitors, legacy guests, and accounts that have not chosen a role yet. Only an
 * account with a dashboard role is redirected, to `dashboardPathForRole`.
 *
 * `landingIntent` is the app icon's explicit request for the public page, so the
 * icon reaches it even from a signed-in session.
 */
export function resolveHomeRoute(input: {
  isLoading: boolean;
  isAuthenticated: boolean;
  role?: string | null;
  /** True for the legacy anonymous identity; treated exactly like signed out. */
  isAnonymous?: boolean;
  /**
   * True while a sign-in challenge has been requested but not yet verified.
   * An unauthenticated visitor in that state stays inside the authentication
   * flow: "home" resolves back to the code screen, never the landing page.
   */
  authInProgress?: boolean;
  /** The app icon asked for the public landing page. */
  landingIntent?: boolean;
}): HomeRouteDecision {
  if (input.isLoading) return { type: "loading" };
  if (input.landingIntent) return { type: "landing" };
  const hasAccount = input.isAuthenticated && input.isAnonymous !== true;
  if (!hasAccount) {
    return input.authInProgress ? { type: "redirect", to: AUTH_ROUTE } : { type: "landing" };
  }

  // Signed in but still on the placeholder `user` role: no workspace yet. The
  // landing page links to `/signup`, and `DashboardRedirect` still finishes
  // sign-up after sign-in, so nothing is stranded.
  if (!hasDashboardRole(input.role)) return { type: "landing" };

  return { type: "redirect", to: dashboardPathForRole(input.role) };
}

/** Where the sign-in / code screen lives. */
export const AUTH_ROUTE = "/login";

/** Where the app icon always points: the public landing page. */
export const LANDING_ROUTE = "/";

/**
 * Shared logo destination.
 *
 * The app icon is a "home" control, not a workspace shortcut: clicking it from
 * any screen returns the visitor to the public landing page. The click carries
 * `landingIntent` (see `LOGO_LANDING_STATE`) in router state so `HomeRoute`
 * renders the public page even for a signed-in visitor, instead of redirecting
 * them straight back to the dashboard they were already on.
 */
export function resolveLogoHref(): string {
  return LANDING_ROUTE;
}

/** Router state the app icon attaches to its landing navigation. */
export const LOGO_LANDING_STATE = { land: true } as const;

/** Reads that intent back, tolerating any other router state. */
export function readLandingIntent(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { land?: unknown }).land === true;
}
