import { dashboardPathForRole, hasDashboardRole } from "./roles";

export type HomeRouteDecision =
  | { type: "loading" }
  | { type: "landing" }
  | { type: "redirect"; to: string };

/**
 * Decide what `/` renders without exposing the public landing page while
 * authentication is still being restored.
 *
 * Signed-out visitors get the landing page. A guest identity left behind by the
 * old demo path is not an account either: it has no dashboard role, so sending
 * it to role setup made the landing page unreachable for a visitor who never
 * signed in. Every authenticated non-guest account with a finished role is sent
 * to the dashboard resolved by `dashboardPathForRole`; an unfinished account is
 * sent to role setup — never to a default donor dashboard.
 *
 * `landingIntent` is the app icon's explicit request for the public page. It is
 * honoured for any visitor, including a signed-in one, so the icon can always
 * reach the landing page instead of bouncing back to a workspace.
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

  return {
    type: "redirect",
    to: hasDashboardRole(input.role)
      ? dashboardPathForRole(input.role)
      : "/signup",
  };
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
