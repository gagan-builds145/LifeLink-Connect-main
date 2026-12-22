/** Shared registration validation used by the browser and Convex mutations. */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const SPECIAL_CHARACTERS = "!@#$%^&*()-_=+[]{};:,.?/";

export function validateEmailFormat(value: string): string | null {
  const email = value.trim();
  if (!email) return "Please enter your email address.";
  if (email.length > 320) return "That email address is too long.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Please enter a valid email address.";
  }
  return null;
}

/** Accepts Indian mobile format with optional +91 / 0 prefix and spaces. */
export function normalizeIndianPhone(value: string): string | null {
  const cleaned = value.trim().replace(/[\s()-]/g, "");
  const match = /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(cleaned);
  if (!match) return null;
  return `+91${match[1]}`;
}

export function validatePhone(value: string): string | null {
  if (!value.trim()) return "Please enter a valid phone number.";
  if (!normalizeIndianPhone(value)) {
    return "Please enter a valid Indian mobile number (10 digits, starting 6–9).";
  }
  return null;
}

export function normalizeAadhaar(value: string): string {
  return value.replace(/[\s-]/g, "");
}

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

function verhoeffValid(digits: string): boolean {
  let checksum = 0;
  const reversed = digits.split("").reverse().map(Number);
  for (let index = 0; index < reversed.length; index += 1) {
    checksum = VERHOEFF_D[checksum][VERHOEFF_P[index % 8][reversed[index]]];
  }
  return checksum === 0;
}

export function validateAadhaar(value: string): string | null {
  const aadhaar = normalizeAadhaar(value);
  if (!aadhaar) return "Please enter a valid Aadhaar number.";
  if (!/^\d{12}$/.test(aadhaar)) return "Please enter a valid 12-digit Aadhaar number.";
  if (/^0/.test(aadhaar) || /^1/.test(aadhaar)) {
    return "Please enter a valid Aadhaar number.";
  }
  if (!verhoeffValid(aadhaar)) return "Please enter a valid Aadhaar number.";
  return null;
}

/** Masks an Aadhaar number for display. Only the last four digits remain. */
export function maskAadhaar(value: string | null | undefined): string {
  if (!value) return "Not provided";
  const digits = normalizeAadhaar(value);
  if (digits.length < 4) return "XXXX XXXX XXXX";
  return `XXXX XXXX ${digits.slice(-4)}`;
}

export function validatePassword(value: string): string | null {
  if (!value) return "Please enter a password.";
  if (value.length < PASSWORD_MIN_LENGTH) {
    return "Password must contain at least 8 characters with uppercase, lowercase, number and special character.";
  }
  if (value.length > PASSWORD_MAX_LENGTH) return "Password is too long.";
  if (!/[a-z]/.test(value)) {
    return "Password must contain at least 8 characters with uppercase, lowercase, number and special character.";
  }
  if (!/[A-Z]/.test(value)) {
    return "Password must contain at least 8 characters with uppercase, lowercase, number and special character.";
  }
  if (!/\d/.test(value)) {
    return "Password must contain at least 8 characters with uppercase, lowercase, number and special character.";
  }
  const hasSpecial = value
    .split("")
    .some((character) => SPECIAL_CHARACTERS.includes(character));
  if (!hasSpecial) {
    return "Password must contain at least 8 characters with uppercase, lowercase, number and special character.";
  }
  return null;
}

export function validatePasswordConfirmation(
  password: string,
  confirmation: string,
): string | null {
  if (!confirmation) return "Please confirm your password.";
  if (password !== confirmation) return "Passwords do not match.";
  return null;
}

export function validateFullName(value: string): string | null {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) return "Please enter your full name.";
  if (name.length < 2 || name.length > 120) return "Please enter your full name.";
  if (!/^[\p{L}][\p{L} .'-]*$/u.test(name)) {
    return "Please enter your full name using letters only.";
  }
  return null;
}

/** Date must be valid, not in the future, and not before 1900. No age limit. */
export function validateDateOfBirth(value: string, today = new Date()): string | null {
  if (!value) return "Please select your date of birth.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Please select your date of birth.";
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "Please select your date of birth.";
  if (date.toISOString().slice(0, 10) !== value) return "Please select your date of birth.";
  const current = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
  if (date.getTime() > current.getTime()) return "Date of birth cannot be in the future.";
  if (date.getUTCFullYear() < 1900) return "Please enter a valid date of birth.";
  return null;
}
