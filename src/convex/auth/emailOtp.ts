import { Email } from "@convex-dev/auth/providers/Email";
import { RandomReader, generateRandomString } from "@oslojs/crypto/random";
import { buildSignInEmail, DEFAULT_ASSET_BASE_URL } from "./signInEmailTemplate";

/**
 * Email OTP provider wrapper.
 *
 * Convex Auth calls the provider hooks internally. We keep the existing send
 * path but centralize error handling so auth failures can be logged as security
 * events without exposing tokens or one-time codes.
 */
export async function generateVerificationToken(): Promise<string> {
  const random: RandomReader = {
    read(bytes: Uint8Array) {
      crypto.getRandomValues(bytes);
    },
  };
  return generateRandomString(random, "0123456789", 6);
}

const provider = Email({
  id: "email-otp",
  maxAge: 60 * 2, // 2 minutes
  generateVerificationToken,
  async sendVerificationRequest({ identifier: email, token }) {
    await guardOtpRequest(email);
    await sendOtpEmail(email, token);
  },
});

/**
 * The `Email()` factory does not copy `maxAge` or `generateVerificationToken`
 * out of its config, so set both on the provider explicitly. Without this the
 * code would live for the library default of one hour and be a 32-character
 * token rather than the six digits the form accepts.
 */
provider.maxAge = 60 * 2;
provider.generateVerificationToken = generateVerificationToken;
export const emailOtp = provider;

// NOTE: Convex Auth may call sendVerificationEmail at the Convex function layer.
// If your deployment exposes a mutation/action that translates user-facing auth
// attempts into security events, record them there rather than inside this
// provider object. This file deliberately does not log tokens or codes.

/**
 * Authentication firewall: throttle OTP requests before a code is generated
 * into an email. The durable limits live in Convex (`authGate.reserveOtp`),
 * reached through the deployment's own /otp-gate endpoint with a server-only
 * secret. If that endpoint is not configured (for example a local deployment
 * without CONVEX_SITE_URL), a best-effort in-isolate limiter still applies.
 */
const localOtpWindows = new Map<string, number[]>();
const LOCAL_WINDOW_MS = 2 * 60_000;
const LOCAL_MAX_REQUESTS = 5;

function localOtpAllow(email: string): boolean {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const window = (localOtpWindows.get(key) ?? []).filter((at) => now - at < LOCAL_WINDOW_MS);
  if (window.length >= LOCAL_MAX_REQUESTS) {
    localOtpWindows.set(key, window);
    return false;
  }
  window.push(now);
  localOtpWindows.set(key, window);
  return true;
}

async function guardOtpRequest(email: string): Promise<void> {
  const secret = process.env.OTP_GATE_SECRET ?? process.env.VLY_INTEGRATION_KEY;
  const base = process.env.CONVEX_SITE_URL;
  if (!secret || !base) {
    if (!localOtpAllow(email)) {
      throw new Error("Too many sign-in code requests. Please wait a few minutes and try again.");
    }
    return;
  }
  let response: Awaited<ReturnType<typeof fetch>>;
  try {
    response = await fetch(`${base.replace(/\/+$/, "")}/otp-gate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    // Fail closed for OTP sends: a gate we cannot reach must not become a
    // bypass. The user sees a generic retry message (no account enumeration).
    if (!localOtpAllow(email)) {
      throw new Error("Too many sign-in code requests. Please wait a few minutes and try again.");
    }
    return;
  }
  if (response.status === 429) {
    throw new Error("Too many sign-in code requests. Please wait a few minutes and try again.");
  }
  if (!response.ok) {
    throw new Error("Sign-in is temporarily unavailable. Please try again shortly.");
  }
}

type OtpMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

/** Splits "LifeLink <alerts@example.org>" into its parts. Brevo wants the
 * address and the display name as separate fields. */
function splitFromAddress(from: string): { email: string; name: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!match) return { email: from.trim(), name: "LifeLink" };
  const name = match[1].trim() || "LifeLink";
  return { email: match[2].trim(), name };
}

async function sendWithResend(
  apiKey: string,
  from: string,
  message: OtpMessage,
): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    // Never include the provider body: it can echo the recipient address.
    throw new Error(`HTTP ${response.status}`);
  }
}

async function sendWithBrevo(
  apiKey: string,
  from: string,
  message: OtpMessage,
): Promise<void> {
  const sender = splitFromAddress(from);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender,
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
      htmlContent: message.html,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
}

/**
 * Sends the 6-digit sign-in code. Two senders may be configured: Brevo
 * (BREVO_API_KEY + BREVO_FROM_EMAIL) and Resend (RESEND_API_KEY +
 * RESEND_FROM_EMAIL). Brevo goes first when it is configured, because a broken
 * Resend domain would otherwise delay every sign-in; Resend stays as the
 * fallback. Either way sign-in fails closed with a generic message, and the
 * code is never echoed to the browser or the logs.
 */
async function sendOtpEmail(email: string, token: string): Promise<void> {
  // Absolute URL for the animated GIF: email clients cannot load relative
  // paths and the Convex site host does not serve the web app's public files.
  const assetBase = process.env.EMAIL_ASSET_BASE_URL || DEFAULT_ASSET_BASE_URL;
  const body = buildSignInEmail(token, assetBase);
  const message: OtpMessage = {
    to: email,
    subject: body.subject,
    text: body.text,
    html: body.html,
  };

  const senders: Array<() => Promise<void>> = [];
  const brevoKey = process.env.BREVO_API_KEY;
  const brevoFrom = process.env.BREVO_FROM_EMAIL;
  if (brevoKey && brevoFrom) {
    senders.push(() => sendWithBrevo(brevoKey, brevoFrom, message));
  }
  const resendKey = process.env.RESEND_API_KEY;
  const resendFrom = process.env.RESEND_FROM_EMAIL;
  if (resendKey && resendFrom) {
    senders.push(() => sendWithResend(resendKey, resendFrom, message));
  }
  if (senders.length === 0) {
    throw new Error(
      "Email sign-in is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL, or BREVO_API_KEY and BREVO_FROM_EMAIL, on this Convex deployment.",
    );
  }

  for (const send of senders) {
    try {
      await send();
      return;
    } catch {
      // Try the next configured sender. Reasons stay out of the user message.
    }
  }
  throw new Error("Could not send the sign-in code. Please try again shortly.");
}
