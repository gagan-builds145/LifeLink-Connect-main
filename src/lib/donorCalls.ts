/**
 * Automated donor call policy and script.
 *
 * Everything here is pure so it can be unit tested without a voice provider.
 * The spoken script names the requesting institution exactly as it is stored on
 * the verified organization record, and never claims LifeLink is the hospital
 * or blood bank.
 *
 * Regulatory note: this module implements consent, opt-out, quiet hours and
 * retry limits. India's DND / DLT framework is enforced by the voice provider
 * and the registered sender identity, so a call is only ever placed from a
 * number the operator has registered and scrubbed with the provider; no
 * registry lookup is performed in application code.
 */

export const DONOR_CALL_SCRIPT_VERSION = "lifelink-donor-request-v1";

/** Default official website. Overridden by LIFELINK_WEBSITE_URL on the server. */
export const DEFAULT_LIFELINK_WEBSITE_URL = "https://lifelinkconnect.org";

/** India is the operating market; quiet hours are evaluated in IST (UTC+5:30). */
export const CALL_TIMEZONE_OFFSET_MINUTES = 330;

export type CallPolicy = {
  /** First hour a call may be placed, inclusive, in local time. */
  quietHoursStartHour: number;
  /** First hour a call may NOT be placed, exclusive of the window above. */
  quietHoursEndHour: number;
  /** Attempts allowed per donor invitation. */
  maxAttemptsPerInvitation: number;
  /** Attempts allowed per donor per rolling day. */
  maxAttemptsPerDonorPerDay: number;
  /** Minimum minutes between two attempts for the same invitation. */
  retryCooldownMinutes: number;
  /** Calls are only placed for these urgency levels unless forced. */
  eligibleUrgencies: readonly string[];
};

export const DEFAULT_CALL_POLICY: CallPolicy = {
  quietHoursStartHour: 9,
  quietHoursEndHour: 20,
  maxAttemptsPerInvitation: 2,
  maxAttemptsPerDonorPerDay: 2,
  retryCooldownMinutes: 180,
  eligibleUrgencies: ["critical", "urgent"],
};

export function localHour(now: number, offsetMinutes = CALL_TIMEZONE_OFFSET_MINUTES): number {
  const shifted = new Date(now + offsetMinutes * 60_000);
  return shifted.getUTCHours();
}

export function withinQuietHours(now: number, policy: CallPolicy = DEFAULT_CALL_POLICY): boolean {
  const hour = localHour(now);
  const { quietHoursStartHour: start, quietHoursEndHour: end } = policy;
  if (start === end) return true;
  // Handles a window that crosses midnight (e.g. 22 -> 6).
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

export type SuppressionInput = {
  now: number;
  policy?: CallPolicy;
  urgency: string;
  /** Explicit automated-call consent rows only. */
  automatedCallsConsent: boolean;
  optedOutAt: number | null;
  invitationStatus: "sent" | "accepted" | "declined" | "expired" | "cancelled";
  attemptsForInvitation: number;
  attemptsForDonorToday: number;
  lastAttemptAt: number | null;
  phone: string | null;
  force?: boolean;
};

export type SuppressionReason =
  | "no_consent"
  | "opted_out"
  | "invitation_declined"
  | "invitation_closed"
  | "no_phone"
  | "website_not_configured"
  | "quiet_hours"
  | "retry_limit"
  | "daily_limit"
  | "cooldown"
  | "urgency_not_eligible";

/**
 * Decides whether a call may be placed. Returns null when the call is allowed,
 * otherwise the machine-readable reason it must be suppressed. Suppression is
 * deliberate: it is recorded, never retried blindly.
 */
export function callSuppressionReason(input: SuppressionInput): SuppressionReason | null {
  const policy = input.policy ?? DEFAULT_CALL_POLICY;
  if (input.optedOutAt != null) return "opted_out";
  if (!input.automatedCallsConsent) return "no_consent";
  if (input.invitationStatus === "declined") return "invitation_declined";
  if (input.invitationStatus !== "sent") return "invitation_closed";
  if (!input.phone) return "no_phone";
  if (!input.force && !policy.eligibleUrgencies.includes(input.urgency)) {
    return "urgency_not_eligible";
  }
  if (!input.force && !withinQuietHours(input.now, policy)) return "quiet_hours";
  if (input.attemptsForInvitation >= policy.maxAttemptsPerInvitation) return "retry_limit";
  if (input.attemptsForDonorToday >= policy.maxAttemptsPerDonorPerDay) return "daily_limit";
  if (
    input.lastAttemptAt != null &&
    !input.force &&
    input.now - input.lastAttemptAt < policy.retryCooldownMinutes * 60_000
  ) {
    return "cooldown";
  }
  return null;
}

/** Human-readable explanation stored next to the suppression reason. */
export function describeSuppression(reason: SuppressionReason): string {
  switch (reason) {
    case "no_consent":
      return "The donor has not consented to automated donation calls.";
    case "opted_out":
      return "The donor opted out of automated donation calls.";
    case "invitation_declined":
      return "The donor already declined this invitation.";
    case "invitation_closed":
      return "The invitation is no longer open.";
    case "no_phone":
      return "The donor profile has no callable phone number.";
    case "website_not_configured":
      return "The official LifeLink website URL is not configured, so no call was placed.";
    case "quiet_hours":
      return "Outside the permitted calling window.";
    case "retry_limit":
      return "The per-invitation attempt limit was reached.";
    case "daily_limit":
      return "The per-donor daily attempt limit was reached.";
    case "cooldown":
      return "Waiting for the retry cooldown to pass.";
    case "urgency_not_eligible":
      return "Only urgent and critical requests trigger automated calls.";
    default:
      return "The call was suppressed.";
  }
}

/** Never store a full phone number in a call log. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "unknown";
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.length <= 4) return "****";
  return `******${digits.slice(-4)}`;
}

export type ScriptInput = {
  /** Verified registered institution name from the organization record. */
  institutionName: string;
  bloodGroup: string;
  /** Official LifeLink website, already resolved from configuration. */
  websiteUrl: string;
};

export type CallScript = {
  version: string;
  /** Plain text used for the transcript, logs and provider TTS input. */
  text: string;
  /** Short DTMF-free SSML-friendly summary for providers that need one. */
  spokenInstitutionName: string;
};

/**
 * Builds the required script. The institution name is interpolated verbatim from
 * the verified server-side record; nothing else identifies the requester.
 * There is no keypad response: the donor is directed to the website.
 */
export function buildDonorCallScript(input: ScriptInput): CallScript {
  const institutionName = input.institutionName.trim().replace(/\s+/g, " ");
  if (!institutionName) {
    throw new Error("A verified institution name is required for an automated donor call.");
  }
  const websiteUrl = input.websiteUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(websiteUrl)) {
    throw new Error("The official LifeLink website URL must be an absolute http(s) URL.");
  }
  const bloodGroup = input.bloodGroup.trim();

  const text = [
    "Hello.",
    `This is a blood donation request from ${institutionName}, coordinated through LifeLink Connect.`,
    `We urgently need ${bloodGroup} blood.`,
    `If you are interested in donating, please visit the LifeLink website at ${websiteUrl}, sign in to your account and check the donation request.`,
    "You can review the details and decide whether you would like to donate.",
    "Thank you for supporting blood donation.",
  ].join(" ");

  return {
    version: DONOR_CALL_SCRIPT_VERSION,
    text,
    spokenInstitutionName: institutionName,
  };
}

/** Escapes text so it can be embedded inside TwiML and SSML safely. */
export function escapeTwiml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * TwiML document for one call. <Say> only: the donor never needs to press a key.
 * <Hangup/> ends the call after the script so no keypad prompt is implied.
 */
export function buildCallTwiml(script: CallScript, language = "en-IN"): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    `  <Say voice="Polly.Aditi" language="${escapeTwiml(language)}">${escapeTwiml(script.text)}</Say>`,
    "  <Hangup/>",
    "</Response>",
  ].join("\n");
}
