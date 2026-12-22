/**
 * Shared, dependency-free payroll foundation constants.
 *
 * Used by the Convex backend guards, the payroll entry UI and tests. No
 * statutory rates or payment-provider details belong in this file.
 */

export const PAYROLL_PERMISSIONS = [
  "payroll.view",
  "payroll.employee.view",
  "payroll.employee.manage",
  "payroll.prepare",
  "payroll.review",
  "payroll.approve",
  "payroll.pay",
  "payroll.reconcile",
  "payroll.audit.view",
  "payroll.settings.manage",
] as const;

export type PayrollPermission = (typeof PAYROLL_PERMISSIONS)[number];

export const PAYROLL_PERMISSION_DESCRIPTIONS: Record<PayrollPermission, string> = {
  "payroll.view": "View payroll summaries and the payroll workspace.",
  "payroll.employee.view": "View employee payroll records and salary details.",
  "payroll.employee.manage": "Add or update employee payroll records and staff links.",
  "payroll.prepare": "Prepare payroll runs and calculations.",
  "payroll.review": "Review prepared payroll before approval.",
  "payroll.approve": "Approve a reviewed payroll run.",
  "payroll.pay": "Authorise a verified payment batch.",
  "payroll.reconcile": "Reconcile payment results and payroll records.",
  "payroll.audit.view": "View payroll audit events.",
  "payroll.settings.manage": "Manage payroll membership, roles, permissions and organisation settings.",
};

export const ORGANISATION_ROLES = [
  "organisation_owner",
  "payroll_administrator",
  "payroll_preparer",
  "payroll_reviewer",
  "payroll_approver",
  "payment_authoriser",
  "payroll_auditor",
  "read_only_viewer",
  "employee",
] as const;

export type OrganisationRole = (typeof ORGANISATION_ROLES)[number];

export const ORGANISATION_ROLE_LABELS: Record<OrganisationRole, string> = {
  organisation_owner: "Organisation Owner",
  payroll_administrator: "Payroll Administrator",
  payroll_preparer: "Payroll Preparer",
  payroll_reviewer: "Payroll Reviewer",
  payroll_approver: "Payroll Approver",
  payment_authoriser: "Payment Authoriser",
  payroll_auditor: "Payroll Auditor",
  read_only_viewer: "Read-only Viewer",
  employee: "Employee",
};

/**
 * Default permission templates. The organisation owner and payroll
 * administrator manage people and settings, but do not prepare, approve or
 * pay payroll by default. Those duties are separated roles.
 */
export const PAYROLL_ROLE_DEFAULT_PERMISSIONS: Record<
  OrganisationRole,
  readonly PayrollPermission[]
> = {
  organisation_owner: [
    "payroll.view",
    "payroll.employee.view",
    "payroll.employee.manage",
    "payroll.reconcile",
    "payroll.audit.view",
    "payroll.settings.manage",
  ],
  payroll_administrator: [
    "payroll.view",
    "payroll.employee.view",
    "payroll.employee.manage",
    "payroll.reconcile",
    "payroll.audit.view",
    "payroll.settings.manage",
  ],
  payroll_preparer: ["payroll.view", "payroll.employee.view", "payroll.prepare"],
  payroll_reviewer: [
    "payroll.view",
    "payroll.employee.view",
    "payroll.review",
    "payroll.audit.view",
  ],
  payroll_approver: [
    "payroll.view",
    "payroll.employee.view",
    "payroll.approve",
    "payroll.audit.view",
  ],
  payment_authoriser: [
    "payroll.view",
    "payroll.pay",
    "payroll.reconcile",
    "payroll.audit.view",
  ],
  payroll_auditor: ["payroll.view", "payroll.employee.view", "payroll.audit.view"],
  read_only_viewer: ["payroll.view", "payroll.employee.view"],
  /** Staff members get no payroll-administration permissions. */
  employee: [],
};

/**
 * Static separation-of-duties rules. Phase 1 does not implement payroll
 * approval workflows yet, but no single membership may combine duties that
 * would let one person prepare, review, approve and pay without a second
 * person.
 */
export const PAYROLL_PERMISSION_CONFLICT_PAIRS: ReadonlyArray<
  readonly [PayrollPermission, PayrollPermission]
> = [
  ["payroll.prepare", "payroll.review"],
  ["payroll.prepare", "payroll.approve"],
  ["payroll.prepare", "payroll.pay"],
  ["payroll.review", "payroll.approve"],
  ["payroll.review", "payroll.pay"],
  ["payroll.approve", "payroll.pay"],
];

export const ELIGIBLE_PAYROLL_ORG_TYPES = [
  "hospital",
  "blood_bank",
  "red_cross",
  "pharmacy",
  "clinic",
  "laboratory",
  "ngo",
  "ambulance_provider",
  "other_employer",
] as const;

export type EligiblePayrollOrgType = (typeof ELIGIBLE_PAYROLL_ORG_TYPES)[number];

export const PAYROLL_ORG_TYPE_LABELS: Record<EligiblePayrollOrgType, string> = {
  hospital: "Hospital",
  blood_bank: "Blood bank",
  red_cross: "Red Cross organisation",
  pharmacy: "Pharmacy",
  clinic: "Clinic",
  laboratory: "Laboratory",
  ngo: "NGO",
  ambulance_provider: "Ambulance / healthcare service provider",
  other_employer: "Other approved employer",
};

/** India-first defaults. No statutory rates are stored here. */
export const PAYROLL_DEFAULTS = {
  countryCode: "IN",
  jurisdiction: "IN",
  currency: "INR",
  moneyScale: 2,
} as const;

export function isEligiblePayrollOrgType(
  type: string,
): type is EligiblePayrollOrgType {
  return (ELIGIBLE_PAYROLL_ORG_TYPES as readonly string[]).includes(type);
}

export function isPayrollPermission(value: string): value is PayrollPermission {
  return (PAYROLL_PERMISSIONS as readonly string[]).includes(value);
}

export function normalizePayrollPermissions(
  permissions: readonly PayrollPermission[],
): PayrollPermission[] {
  return Array.from(new Set(permissions)).sort();
}

export function payrollPermissionConflict(
  permissions: readonly PayrollPermission[],
): string | null {
  for (const [first, second] of PAYROLL_PERMISSION_CONFLICT_PAIRS) {
    if (permissions.includes(first) && permissions.includes(second)) {
      return `${first} cannot be combined with ${second}. Keep payroll preparation, review, approval and payment authorisation with different people.`;
    }
  }
  return null;
}

export type PermissionSetValidation =
  | { ok: true; permissions: PayrollPermission[] }
  | { ok: false; error: string };

export function validatePayrollPermissionSet(
  permissions: readonly PayrollPermission[],
): PermissionSetValidation {
  const normalized = normalizePayrollPermissions(permissions);
  const conflict = payrollPermissionConflict(normalized);
  if (conflict) return { ok: false, error: conflict };
  return { ok: true, permissions: normalized };
}

export function defaultPermissionsForRole(
  role: OrganisationRole,
): PayrollPermission[] {
  return normalizePayrollPermissions(PAYROLL_ROLE_DEFAULT_PERMISSIONS[role]);
}
