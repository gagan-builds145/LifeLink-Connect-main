import { dashboardPathForRole, hasDashboardRole } from "./roles";

export type HomeRouteDecision =
  | { type: "loading" }
  | { type: "landing" }
  | { type: "redirect"; to: string };

/**
 * Decide what `/` renders without exposing the public landing page while
 * authentication is still being restored.
 *
 * Signed-out visitors get the landing page. Every authenticated account with a
 * finished role is sent to the dashboard resolved by `dashboardPathForRole`.
 * An unfinished account is sent to role setup — never to a default donor
 * dashboard.
 */
export function resolveHomeRoute(input: {
  isLoading: boolean;
  isAuthenticated: boolean;
  role?: string | null;
  /**
   * True while a sign-in challenge has been requested but not yet verified.
   * An unauthenticated visitor in that state stays inside the authentication
   * flow: "home" resolves back to the code screen, never the landing page.
   */
  authInProgress?: boolean;
}): HomeRouteDecision {
  if (input.isLoading) return { type: "loading" };
  if (!input.isAuthenticated) {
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
 * an explicit landing intent in router state so `HomeRoute` renders the public
 * page even for a signed-in visitor, instead of redirecting them straight back
 * to the dashboard they were already on.
 */
export function resolveLogoHref(): string {
  return LANDING_ROUTE;
}
