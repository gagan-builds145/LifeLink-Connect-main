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

/**
 * Shared logo destination: dashboard when signed in, the code screen while a
 * sign-in is in progress, public home otherwise.
 */
export function resolveLogoHref(input: {
  isAuthenticated: boolean;
  role?: string | null;
  authInProgress?: boolean;
}): string {
  if (input.isAuthenticated && hasDashboardRole(input.role)) {
    return dashboardPathForRole(input.role);
  }
  return input.authInProgress ? AUTH_ROUTE : "/";
}
