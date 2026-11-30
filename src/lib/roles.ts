export type AppRole =
  | "admin"
  | "community"
  | "donor"
  | "requestor"
  | "red_cross"
  | "blood_bank"
  | "hospital"
  | "guardian"
  | "drone_ops"
  | "user"
  | "member";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrator",
  community: "Donor",
  // Legacy role values are kept for existing accounts, but every self-service
  // profile now presents as Donor in the interface. `requestor` is deprecated
  // and never granted.
  donor: "Donor",
  requestor: "Donor (legacy account)",
  red_cross: "Red Cross",
  blood_bank: "Blood Bank",
  hospital: "Hospital",
  guardian: "Guardian ambulance provider",
  drone_ops: "Drone operations",
  user: "Visitor",
  member: "Member",
};

/** Roles that can reach a backend staff workspace at all. */
export const STAFF_ROLES: AppRole[] = ["red_cross", "blood_bank", "hospital", "admin"];

/**
 * True when the account is a Blood Bank facility.
 *
 * The role is authoritative. The legacy branch covers accounts created before
 * the role split, which carry `red_cross` but are attached to a verified
 * organization of type `blood_bank`; `migrations:separateBloodBankRoles` moves
 * them to the `blood_bank` role.
 */
export function isBloodBankAccount(
  role?: string | null,
  organizationType?: string | null,
): boolean {
  if (role === "blood_bank") return true;
  return role === "red_cross" && organizationType === "blood_bank";
}

/** Red Cross oversight: verification and network view, no operating actions. */
export function isRedCrossOversight(role?: string | null): boolean {
  return role === "red_cross";
}

export function dashboardPathForRole(role?: string | null): string {
  switch (role) {
    case "community":
    case "donor":
    case "requestor":
      return "/community/dashboard";
    case "blood_bank":
      return "/blood-bank/dashboard";
    case "red_cross":
      return "/red-cross/dashboard";
    case "guardian":
      return "/guardian/dashboard";
    case "admin":
      return "/admin/dashboard";
    case "hospital":
      return "/hospital/dashboard";
    case "drone_ops":
      return "/drones";
    default:
      return "/signup";
  }
}

export function isStaffRole(role?: string | null) {
  return (
    role === "red_cross" ||
    role === "blood_bank" ||
    role === "hospital" ||
    role === "admin"
  );
}

/**
 * True only when the account has finished sign-up and owns a dashboard
 * workspace. A session without a role (an abandoned or in-progress sign-up)
 * must keep showing "Log in / Create account", not a Dashboard button that
 * just bounces back to the role picker.
 */
export function hasDashboardRole(role?: string | null): boolean {
  return (
    role === "community" ||
    role === "donor" ||
    role === "requestor" ||
    role === "red_cross" ||
    role === "blood_bank" ||
    role === "hospital" ||
    role === "guardian" ||
    role === "drone_ops" ||
    role === "admin"
  );
}

/**
 * Selectable registration roles.
 *
 * `requestor` is deliberately absent: it is a deprecated legacy identity and
 * must never be offered again.
 */
export const ROLE_CARDS = [
  {
    role: "community",
    title: "Donor",
    description:
      "Give blood, request blood for a patient, and add either profile from one verified account.",
    href: "/signup/community",
    accent: "crimson" as const,
  },
  {
    role: "blood_bank",
    title: "Blood Bank",
    description:
      "Confirm incoming requests, manage blood inventory, expiry and stock movements with an auditable ledger.",
    href: "/signup/red-cross",
    accent: "teal" as const,
  },
  {
    role: "hospital",
    title: "Hospital",
    description:
      "Submit hospital blood requests, track dispatch, confirm receipt and book patient transport.",
    href: "/signup/hospital",
    accent: "amber" as const,
  },
  {
    role: "guardian",
    title: "Guardian ambulance provider",
    description:
      "Register ambulances, manage drivers, accept nearby bookings and share live journey status.",
    href: "/signup/guardian",
    accent: "navy" as const,
  },
];
