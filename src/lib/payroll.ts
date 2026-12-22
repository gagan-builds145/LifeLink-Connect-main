/** Salary rules shared by the hospital admin page and the Convex backend. */

export type PayrollFeatures = {
  key: string;
  name: string;
  pfPercent: number;
  insurancePercent: number;
  otherPercent: number;
  paidHolidaysPerYear: number;
  paidLeavesPerYear: number;
  /** Leave names that do not cut salary (for example "Sick leave"). */
  paidLeaveTypes: string[];
  defaultAnnualSalary?: number;
};

export const BUILTIN_EMPLOYEE_TYPES: PayrollFeatures[] = [
  {
    key: "doctor",
    name: "Doctor",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 10,
    paidLeavesPerYear: 12,
    paidLeaveTypes: ["Sick leave", "Casual leave"],
  },
  {
    key: "nurse",
    name: "Nurse",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 10,
    paidLeavesPerYear: 12,
    paidLeaveTypes: ["Sick leave", "Casual leave"],
  },
  {
    key: "administrative",
    name: "Administrative staff",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 10,
    paidLeavesPerYear: 12,
    paidLeaveTypes: ["Sick leave", "Casual leave"],
  },
  {
    key: "technical",
    name: "Technical & support staff",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 10,
    paidLeavesPerYear: 12,
    paidLeaveTypes: ["Sick leave", "Casual leave"],
  },
  {
    key: "common",
    name: "Common staff",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 8,
    paidLeavesPerYear: 10,
    paidLeaveTypes: ["Sick leave"],
  },
  {
    key: "ward_boy",
    name: "Ward boy",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 10,
    paidLeavesPerYear: 12,
    paidLeaveTypes: ["Sick leave", "Casual leave"],
  },
  {
    key: "housekeeping",
    name: "Housekeeping",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 8,
    paidLeavesPerYear: 10,
    paidLeaveTypes: ["Sick leave"],
  },
  {
    key: "ambulance",
    name: "Ambulance staff",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 10,
    paidLeavesPerYear: 12,
    paidLeaveTypes: ["Sick leave", "Casual leave"],
  },
  {
    key: "other",
    name: "Other staff",
    pfPercent: 12,
    insurancePercent: 2,
    otherPercent: 0,
    paidHolidaysPerYear: 8,
    paidLeavesPerYear: 10,
    paidLeaveTypes: ["Sick leave"],
  },
];

export const PAYROLL_CALC_DAYS = 30;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function findEmployeeType(
  types: PayrollFeatures[],
  key: string | null | undefined,
): PayrollFeatures | null {
  if (!key) return null;
  return (
    types.find((type) => type.key === key) ??
    BUILTIN_EMPLOYEE_TYPES.find((type) => type.key === key) ??
    null
  );
}

export type SalaryBreakdown = {
  annualSalary: number;
  monthlyGross: number;
  pf: number;
  insurance: number;
  other: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  totalDeductions: number;
  net: number;
};

/** Monthly salary split: PF, insurance, other % and unpaid leave cut. */
export function salaryBreakdown(input: {
  annualSalary: number;
  features?: Pick<
    PayrollFeatures,
    "pfPercent" | "insurancePercent" | "otherPercent"
  > | null;
  unpaidLeaveDays?: number;
}): SalaryBreakdown {
  const annualSalary = Math.max(0, input.annualSalary || 0);
  const monthlyGross = round2(annualSalary / 12);
  const pfPercent = input.features?.pfPercent ?? 0;
  const insurancePercent = input.features?.insurancePercent ?? 0;
  const otherPercent = input.features?.otherPercent ?? 0;
  const pf = round2((monthlyGross * pfPercent) / 100);
  const insurance = round2((monthlyGross * insurancePercent) / 100);
  const other = round2((monthlyGross * otherPercent) / 100);
  const unpaidLeaveDays = Math.max(0, input.unpaidLeaveDays || 0);
  const unpaidLeaveDeduction = round2(
    (monthlyGross / PAYROLL_CALC_DAYS) * unpaidLeaveDays,
  );
  const totalDeductions = round2(pf + insurance + other + unpaidLeaveDeduction);
  const net = round2(Math.max(0, monthlyGross - totalDeductions));
  return {
    annualSalary,
    monthlyGross,
    pf,
    insurance,
    other,
    unpaidLeaveDays,
    unpaidLeaveDeduction,
    totalDeductions,
    net,
  };
}

export function formatRupees(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}
