import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/**
 * Payroll-specific append-only audit event types. Events are scoped to one
 * organisation and must never contain credentials, bank details, OTPs or
 * unmasked salary values.
 */
export const PAYROLL_AUDIT_EVENTS = {
  membershipCreated: "membership.created",
  membershipInvited: "membership.invited",
  membershipActivated: "membership.activated",
  membershipSuspended: "membership.suspended",
  membershipRevoked: "membership.revoked",
  membershipRoleChanged: "membership.role_changed",
  membershipPermissionsChanged: "membership.permissions_changed",
  membershipStaffLinked: "membership.staff_linked",
  payrollOrganisationActivated: "payroll.organisation_activated",
  payrollSensitiveRead: "payroll.sensitive_record_accessed",
  payrollEmployeeRead: "payroll.employee_record_accessed",
  payrollAccessDenied: "payroll.access_denied",
  payrollSecurityFailure: "payroll.security_failure",
  payrollMigrationCompleted: "payroll.migration_completed",
  payrollLegacyActionBlocked: "payroll.legacy_action_blocked",
} as const;

const SENSITIVE_FIELD_PATTERN =
  /(password|passcode|otp|one[-_ ]?time|token|secret|auth|bank|account|ifsc|upi|pin|card|cvv|pan|aadhaar|aadhar|salary|gross|net|deduction|payment)/i;

export function isSensitiveAuditField(field: string): boolean {
  return SENSITIVE_FIELD_PATTERN.test(field);
}

const SENSITIVE_TEXT_PATTERNS: RegExp[] = [
  /\b\d{4,}\b/g,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /(?:\u20b9|rs\.?|inr)\s*\d[\d,]*(?:\.\d+)?/gi,
  /\b(?:upi|gpay|phonepe|paytm)\s*[:=]?\s*[\w.@-]+/gi,
  /\b(?:otp|password|passcode|secret|token)\s*[:=]?\s*\S+/gi,
];

function sanitizeAuditText(value: string | null | undefined): string | undefined {
  if (value === undefined || value === null) return undefined;
  let text = String(value).replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  for (const pattern of SENSITIVE_TEXT_PATTERNS) {
    text = text.replace(pattern, "[redacted]");
  }
  if (text.length > 240) text = `${text.slice(0, 237)}...`;
  return text;
}

function cleanAuditText(value: string | null | undefined): string | undefined {
  return sanitizeAuditText(value);
}

/** Masks sensitive fields and trims verbose values before storing an event. */
export function maskAuditValue(
  field: string,
  value: string | null | undefined,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (isSensitiveAuditField(field)) return "[masked]";
  return cleanAuditText(value);
}

export type PayrollAuditChangeInput = {
  field: string;
  before?: string | null;
  after?: string | null;
};

export function sanitizePayrollAuditChanges(
  changes: readonly PayrollAuditChangeInput[] | undefined,
): Array<{ field: string; before?: string; after?: string }> | undefined {
  if (!changes || changes.length === 0) return undefined;
  return changes.slice(0, 20).map((change) => {
    const field = cleanAuditText(change.field) ?? "unknown";
    const before = maskAuditValue(field, change.before);
    const after = maskAuditValue(field, change.after);
    const row: { field: string; before?: string; after?: string } = { field };
    if (before !== undefined) row.before = before;
    if (after !== undefined) row.after = after;
    return row;
  });
}

export async function recordPayrollAudit(
  ctx: MutationCtx,
  input: {
    organizationId: Id<"organizations">;
    actorUserId?: Id<"users">;
    actorLabel?: string;
    eventType: string;
    targetType: string;
    targetId: string;
    changes?: readonly PayrollAuditChangeInput[];
    detail?: string;
    createdAt?: number;
  },
): Promise<Id<"payrollAuditEvents">> {
  const row: {
    organizationId: Id<"organizations">;
    actorUserId?: Id<"users">;
    actorLabel?: string;
    eventType: string;
    targetType: string;
    targetId: string;
    changes?: Array<{ field: string; before?: string; after?: string }>;
    detail?: string;
    createdAt: number;
  } = {
    organizationId: input.organizationId,
    eventType: input.eventType,
    targetType: input.targetType,
    targetId: input.targetId,
    createdAt: input.createdAt ?? Date.now(),
  };
  if (input.actorUserId !== undefined) row.actorUserId = input.actorUserId;
  if (input.actorLabel !== undefined) {
    const actorLabel = cleanAuditText(input.actorLabel);
    if (actorLabel !== undefined) row.actorLabel = actorLabel;
  }
  const changes = sanitizePayrollAuditChanges(input.changes);
  if (changes !== undefined) row.changes = changes;
  const detail = cleanAuditText(input.detail);
  if (detail !== undefined) row.detail = detail;
  return await ctx.db.insert("payrollAuditEvents", row);
}
