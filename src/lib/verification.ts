/**
 * Shared registration-certificate rules used by both the hospital sign-up
 * form and the Convex backend. Keeping one implementation prevents the
 * browser and server from disagreeing about what is valid.
 *
 * KPME: the project already accepts the number printed on the Karnataka
 * Private Medical Establishments certificate (letters, digits, "/" and "-",
 * at least 5 characters). No state-specific pattern is invented here.
 *
 * MCR / KSNC: the project requires a non-empty council registration number up
 * to 60 characters (see STAFF_TEXT_LIMITS.registrationNumber). We accept
 * letters, digits, spaces, "/" and "-" and reject clearly malformed values.
 */

export type VerificationStatus = "pending" | "approved" | "rejected";

export const KPME_MIN_LENGTH = 5;
export const KPME_MAX_LENGTH = 64;
export const STAFF_REGISTRATION_MIN_LENGTH = 3;
export const STAFF_REGISTRATION_MAX_LENGTH = 60;

const KPME_PATTERN = /^[A-Z0-9/-]+$/;
const STAFF_REGISTRATION_PATTERN = /^[A-Z0-9][A-Z0-9/ -]*$/;

/**
 * Canonical form used only for duplicate comparison. Case, whitespace and
 * common separators do not create a second registration.
 */
export function normalizeCertificateNumber(value: string | undefined | null): string {
  return (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function validateKpmeNumber(
  raw: string | undefined | null,
): { ok: true; value: string; normalized: string } | { ok: false; error: string } {
  const value = (raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!value) return { ok: false, error: "Enter the KPME certificate number." };
  if (
    value.length < KPME_MIN_LENGTH ||
    value.length > KPME_MAX_LENGTH ||
    !KPME_PATTERN.test(value)
  ) {
    return {
      ok: false,
      error:
        "Use the KPME certificate number printed on the certificate (letters, digits, / or -, 5 to 64 characters).",
    };
  }
  const normalized = normalizeCertificateNumber(value);
  if (normalized.length < KPME_MIN_LENGTH) {
    return {
      ok: false,
      error: "Use the KPME certificate number printed on the certificate (letters and digits only).",
    };
  }
  return { ok: true, value, normalized };
}

function registrationLabel(role: "doctor" | "nurse") {
  return role === "doctor" ? "MCR" : "KSNC";
}

export function requiresStaffRegistration(role: string | undefined | null): role is "doctor" | "nurse" {
  return role === "doctor" || role === "nurse";
}

export function validateStaffRegistrationNumber(
  role: "doctor" | "nurse",
  raw: string | undefined | null,
): { ok: true; value: string; normalized: string } | { ok: false; error: string } {
  const label = registrationLabel(role);
  const value = (raw ?? "").trim().toUpperCase();
  if (!value) return { ok: false, error: `${label} registration number is required.` };
  if (
    value.length < STAFF_REGISTRATION_MIN_LENGTH ||
    value.length > STAFF_REGISTRATION_MAX_LENGTH ||
    !STAFF_REGISTRATION_PATTERN.test(value)
  ) {
    return {
      ok: false,
      error: `${label} registration number must be ${STAFF_REGISTRATION_MIN_LENGTH} to ${STAFF_REGISTRATION_MAX_LENGTH} characters using letters, digits, /, - or spaces.`,
    };
  }
  const normalized = normalizeCertificateNumber(value);
  if (normalized.length < STAFF_REGISTRATION_MIN_LENGTH) {
    return {
      ok: false,
      error: `${label} registration number must contain at least ${STAFF_REGISTRATION_MIN_LENGTH} letters or digits.`,
    };
  }
  return { ok: true, value, normalized };
}

/** Legacy rows that predate verification stay approved so existing users keep working. */
export function effectiveVerificationStatus(row: {
  verificationStatus?: VerificationStatus | null;
}): VerificationStatus {
  return row.verificationStatus ?? "approved";
}
