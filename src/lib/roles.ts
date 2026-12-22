export type AppRole =
  | "admin"
  | "community"
  | "donor"
  | "requestor"
  | "red_cross"
  | "blood_bank"
  | "hospital"
  | "pharmacy"
  | "doctor"
  | "nurse"
  | "ward_boy"
  | "administrative_staff"
  | "technical_staff"
  | "common_staff"
  | "guardian"
  | "drone_ops"
  | "user"
  | "member";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrator",
  community: "Member",
  // Legacy role values are kept for existing accounts, but every self-service
  // profile now presents as Member in the interface. `requestor` is deprecated
  // and never granted.
  donor: "Member",
  requestor: "Member (legacy account)",
  red_cross: "Red Cross",
  blood_bank: "Blood Bank",
  hospital: "Hospital",
  pharmacy: "Pharmacy",
  doctor: "Doctor",
  nurse: "Nurse",
  ward_boy: "Ward boy",
  administrative_staff: "Administrative staff",
  technical_staff: "Technical & support staff",
  common_staff: "Common staff",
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
      return "/hospital/command-center";
    case "pharmacy":
      return "/pharmacy/dashboard";
    case "doctor":
      return "/doctor/dashboard";
    case "nurse":
    case "ward_boy":
    case "administrative_staff":
    case "technical_staff":
    case "common_staff":
      return "/staff/dashboard";
    case "drone_ops":
      return "/drones";
    default:
      return "/signup";
  }
}

/** The subset of an account document the role helpers read. */
export type RoleBearer =
  | {
      role?: string | null;
      roles?: readonly string[] | null;
    }
  | null
  | undefined;

/**
 * Every role granted to a signed-in account. `role` is the active workspace;
 * `roles` holds the additional grants the backend checks. Mirrors `rolesOf` in
 * `convex/lib/helpers.ts`.
 */
export function grantedRolesOf(user: RoleBearer): AppRole[] {
  const granted = new Set<AppRole>();
  granted.add((user?.role ?? "user") as AppRole);
  for (const role of user?.roles ?? []) granted.add(role as AppRole);
  return Array.from(granted);
}

/**
 * True when any of `roles` is granted. Mirrors `hasAnyRole` in
 * `convex/lib/helpers.ts`, which authorizes the matching backend calls.
 */
export function hasAnyRole(user: RoleBearer, roles: readonly AppRole[]): boolean {
  const granted = grantedRolesOf(user);
  return roles.some((role) => granted.includes(role));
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
    role === "pharmacy" ||
    role === "doctor" ||
    role === "nurse" ||
    role === "ward_boy" ||
    role === "administrative_staff" ||
    role === "technical_staff" ||
    role === "common_staff" ||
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
    title: "Member",
    description:
      "Create one Member account for appointments, blood donation, ambulance requests and prescriptions.",
    href: "/signup/member",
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
    href: "/hospital/onboarding",
    accent: "amber" as const,
  },
  {
    role: "pharmacy",
    title: "Pharmacy",
    description:
      "Open a medicine receipt sent by a hospital doctor by typing the donor's LifeLink ID.",
    href: "/signup/pharmacy",
    accent: "teal" as const,
  },
  // Guardian is no longer offered at role selection. Its sign-up page and
  // dashboard stay available for providers added through the donor workspace.
];
