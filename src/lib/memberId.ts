/**
 * Permanent geographic Member ID format: STATE-DISTRICT-XXXXX (for example
 * KA-BEN-7K2P9). The last section is exactly five characters from A-Z and 0-9
 * (36 possible characters, 36^5 = 60,466,176 combinations).
 *
 * This module is shared by the browser and Convex functions.
 */

export const MEMBER_ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
export const MEMBER_ID_UNIQUE_LENGTH = 5;

/** Current issued format. `parseMemberId` also accepts longer future suffixes. */
export const MEMBER_ID_PATTERN = /^[A-Z]{2}-[A-Z]{3,6}-[A-Z0-9]{5}$/;
export const MEMBER_ID_FUTURE_PATTERN = /^[A-Z]{2}-[A-Z]{3,6}-[A-Z0-9]{5,}$/;

export type ParsedMemberId = {
  stateCode: string;
  districtCode: string;
  unique: string;
};

export function isValidMemberId(value: unknown): value is string {
  return typeof value === "string" && MEMBER_ID_PATTERN.test(value.trim().toUpperCase());
}

/** Accepts current and future longer suffixes without breaking old IDs. */
export function isMemberIdShape(value: unknown): value is string {
  return (
    typeof value === "string" && MEMBER_ID_FUTURE_PATTERN.test(value.trim().toUpperCase())
  );
}

export function parseMemberId(value: string): ParsedMemberId | null {
  const normalized = value.trim().toUpperCase();
  if (!MEMBER_ID_FUTURE_PATTERN.test(normalized)) return null;
  const [stateCode, districtCode, unique] = normalized.split("-");
  return { stateCode, districtCode, unique };
}

function secureRandomIndex(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error("Invalid random range.");
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("A cryptographically secure random generator is not available.");
  }
  // Rejection sampling avoids modulo bias.
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (let attempt = 0; attempt < 128; attempt += 1) {
    cryptoApi.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % maxExclusive;
  }
  throw new Error("Could not generate a secure identifier. Please try again.");
}

/** Generates exactly five uppercase letters/digits using a CSPRNG. */
export function generateUniqueMemberSegment(
  length = MEMBER_ID_UNIQUE_LENGTH,
  randomIndex: (maxExclusive: number) => number = secureRandomIndex,
): string {
  if (!Number.isInteger(length) || length < 5 || length > 32) {
    throw new Error("Member ID suffix length is invalid.");
  }
  let out = "";
  for (let index = 0; index < length; index += 1) {
    out += MEMBER_ID_ALPHABET[randomIndex(MEMBER_ID_ALPHABET.length)];
  }
  return out;
}

export function buildMemberId(
  stateCode: string,
  districtCode: string,
  options?: {
    length?: number;
    randomIndex?: (maxExclusive: number) => number;
  },
): string {
  const state = stateCode.trim().toUpperCase();
  const district = districtCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) throw new Error("Invalid state code.");
  if (!/^[A-Z]{3,6}$/.test(district)) throw new Error("Invalid district code.");
  const unique = generateUniqueMemberSegment(
    options?.length ?? MEMBER_ID_UNIQUE_LENGTH,
    options?.randomIndex,
  );
  return `${state}-${district}-${unique}`;
}

/** True when a legacy LL-D / LL-... ID or a geographic Member ID matches. */
export function isValidLinkableId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toUpperCase();
  return /^LL-(D|P|HOSP|RC|GUA|ADM)-[A-Z0-9]{3,}$/.test(normalized) ||
    MEMBER_ID_FUTURE_PATTERN.test(normalized);
}

/** Number of possible five-character identifiers (for docs and tests). */
export const MEMBER_ID_COMBINATIONS = 36 ** 5;
