/** Staff role helpers shared by the hospital admin and doctor modules. */

export type StaffRole =
  | "doctor"
  | "nurse"
  | "ward_boy"
  | "housekeeping"
  | "ambulance"
  | "administrative"
  | "technical"
  | "common"
  | "other";

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  doctor: "Doctor",
  nurse: "Nurse",
  ward_boy: "Ward boy",
  housekeeping: "Housekeeping",
  ambulance: "Ambulance staff",
  administrative: "Administrative staff",
  technical: "Technical & support staff",
  common: "Common staff",
  other: "Staff",
};

export const STAFF_ID_CODES: Record<StaffRole, string> = {
  doctor: "DOC",
  nurse: "NUR",
  ward_boy: "WRD",
  housekeeping: "HSK",
  ambulance: "AMB",
  administrative: "ADM",
  technical: "TEC",
  common: "CMN",
  other: "EMP",
};

/** Account roles that a hospital-granted staff category can add. */
export type StaffAccountRole =
  | "doctor"
  | "nurse"
  | "ward_boy"
  | "administrative_staff"
  | "technical_staff"
  | "common_staff";

/**
 * The account role granted when a hospital adds a staff member in a category.
 * Legacy categories keep their old behaviour (no extra account role).
 */
export function staffAppRole(
  role: StaffRole | string | null | undefined,
): StaffAccountRole | null {
  switch (role) {
    case "doctor":
      return "doctor";
    case "nurse":
      return "nurse";
    case "ward_boy":
      return "ward_boy";
    case "administrative":
      return "administrative_staff";
    case "technical":
      return "technical_staff";
    case "common":
      return "common_staff";
    default:
      return null;
  }
}

/** Compounder and ward boy are the same role now. Older rows keep working. */
export function normalizeStaffRole(role?: string | null): StaffRole {
  if (role === "compounder") return "ward_boy";
  if (
    role === "doctor" ||
    role === "nurse" ||
    role === "ward_boy" ||
    role === "housekeeping" ||
    role === "ambulance" ||
    role === "administrative" ||
    role === "technical" ||
    role === "common" ||
    role === "other"
  ) {
    return role;
  }
  return "doctor";
}

export function staffRoleOf(row: { staffRole?: string | null }): StaffRole {
  return normalizeStaffRole(row.staffRole ?? "doctor");
}
