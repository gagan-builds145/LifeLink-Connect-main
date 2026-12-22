import { sha256Hex } from "./hash";

/**
 * Password hashing for hospital department dashboards.
 *
 * Convex mutations run in the default V8 isolate runtime, which exposes Web
 * Crypto (`crypto.subtle`) but not Node's scrypt or a native Argon2id module.
 * PBKDF2-HMAC-SHA-256 is the supported slow KDF in this runtime. Parameters:
 *  - 16-byte unique random salt per password (stored beside the hash)
 *  - 210,000 iterations (OWASP guidance for PBKDF2-HMAC-SHA-256)
 *  - 256-bit derived key
 *  - the dashboard row id is mixed into the salt so a hash cannot be moved to
 *    another dashboard row
 *
 * Limitation: PBKDF2 is weaker against GPU cracking than Argon2id or scrypt.
 * When the deployment moves password checks to a Node action runtime, migrate
 * to Argon2id/scrypt and keep verifying the PBKDF2 format below during the
 * transition. Legacy single-round SHA-256 hashes still verify once and are
 * upgraded to PBKDF2 on a successful login.
 */
export const PASSWORD_SCHEME = "pbkdf2-sha256";
export const PASSWORD_ITERATIONS = 210_000;
export const PASSWORD_KEY_BITS = 256;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

function textBytes(value: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(value);
  const copy = new Uint8Array(encoded.length);
  copy.set(encoded);
  return copy;
}

async function pbkdf2Hex(
  password: string,
  salt: string,
  context: string,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    textBytes(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: textBytes(`${salt}:${context}`),
      iterations,
    },
    key,
    PASSWORD_KEY_BITS,
  );
  return bytesToHex(new Uint8Array(bits));
}

/** Constant-time string comparison: never exits on the first mismatch. */
export function timingSafeEqualString(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) {
    diff |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return diff === 0;
}

/** Hash a new department password. `context` binds it to the dashboard row. */
export async function hashDepartmentPassword(
  password: string,
  salt: string,
  context: string,
  iterations = PASSWORD_ITERATIONS,
): Promise<string> {
  const derived = await pbkdf2Hex(password, salt, context, iterations);
  return `${PASSWORD_SCHEME}$${iterations}$${derived}`;
}

/** Equal-cost dummy derivation for unknown dashboard IDs. */
export async function dummyDepartmentPasswordHash(password: string): Promise<void> {
  await pbkdf2Hex(password, "dummy-salt", "dummy-dashboard-context", PASSWORD_ITERATIONS);
}

/**
 * Check a password against a stored hash. Returns whether it matched and
 * whether the stored value was the old single-round SHA-256 format (so the
 * caller can upgrade it after a successful login).
 */
export async function verifyDepartmentPassword(
  password: string,
  salt: string,
  context: string,
  stored: string,
): Promise<{ valid: boolean; legacy: boolean }> {
  const parts = stored.split("$");
  if (parts[0] === PASSWORD_SCHEME && parts.length === 3) {
    const iterations = Number(parts[1]);
    const expected = parts[2];
    if (
      !Number.isInteger(iterations) ||
      iterations < 10_000 ||
      iterations > 2_000_000 ||
      !/^[0-9a-f]{64}$/i.test(expected)
    ) {
      return { valid: false, legacy: false };
    }
    const derived = await pbkdf2Hex(password, salt, context, iterations);
    return { valid: timingSafeEqualString(derived, expected.toLowerCase()), legacy: false };
  }
  // Legacy format created by the first version of this module.
  const legacyExpected = sha256Hex(`${salt}:${password}:${context}`);
  return {
    valid: timingSafeEqualString(legacyExpected, stored.toLowerCase()),
    legacy: true,
  };
}
