/**
 * Pure calculations for the hospital command centre.
 *
 * Every number in the UI comes from this module so the graph totals can be
 * checked against the underlying records. Nothing here invents a value: when
 * the backend does not store a field, the result is `null` and the UI shows a
 * "not recorded" state instead of a zero.
 */

export const IST_OFFSET_MS = 5.5 * 3_600_000;

export type DateRangeKey = "all" | "today" | "7d" | "30d" | "month";
export const DATE_RANGE_OPTIONS: { value: DateRangeKey; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "month", label: "This month" },
];

export type TrendMode = "day" | "week" | "month";
export const TREND_MODE_OPTIONS: { value: TrendMode; label: string }[] = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
];

export type TrendPoint = { key: string; label: string; value: number };

export function istDate(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function istToday(nowMs = Date.now()): string {
  return istDate(nowMs);
}

export function istMonth(nowMs = Date.now()): string {
  return istToday(nowMs).slice(0, 7);
}

function parseYmd(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

function addDaysYmd(date: string, days: number): string {
  const parsed = parseYmd(date);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function mondayOf(date: string): string {
  const parsed = parseYmd(date);
  const day = parsed.getUTCDay();
  parsed.setUTCDate(parsed.getUTCDate() - ((day + 6) % 7));
  return parsed.toISOString().slice(0, 10);
}

function shortDateLabel(date: string): string {
  return parseYmd(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function startOfRange(range: DateRangeKey, nowMs: number): string | null {
  const today = istToday(nowMs);
  switch (range) {
    case "all":
      return null;
    case "today":
      return today;
    case "7d":
      return addDaysYmd(today, -6);
    case "30d":
      return addDaysYmd(today, -29);
    case "month":
      return `${today.slice(0, 7)}-01`;
  }
}

/** Selectable date-range lists always end at today in IST. */
export function inDateRange(date: string, range: DateRangeKey, nowMs: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const start = startOfRange(range, nowMs);
  if (!start) return true;
  return date >= start && date <= istToday(nowMs);
}

export function filterRowsByDateRange<T>(
  rows: T[],
  getDate: (row: T) => string,
  range: DateRangeKey,
  nowMs: number,
): T[] {
  return rows.filter((row) => inDateRange(getDate(row), range, nowMs));
}

/** Trend buckets: last 7 days, last 8 weeks or last 6 months, ending today. */
export function buildTrend(dates: string[], mode: TrendMode, nowMs = Date.now()): TrendPoint[] {
  const today = istToday(nowMs);
  const valid = dates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));

  if (mode === "day") {
    const start = addDaysYmd(today, -6);
    const keys = Array.from({ length: 7 }, (_, index) => addDaysYmd(start, index));
    const counts = new Map<string, number>();
    for (const date of valid) {
      if (date >= start && date <= today) counts.set(date, (counts.get(date) ?? 0) + 1);
    }
    return keys.map((key) => ({
      key,
      label: shortDateLabel(key),
      value: counts.get(key) ?? 0,
    }));
  }

  if (mode === "week") {
    const currentMonday = mondayOf(today);
    return Array.from({ length: 8 }, (_, index) => {
      const weekStart = addDaysYmd(currentMonday, -7 * (7 - index));
      const weekEnd = addDaysYmd(weekStart, 6);
      return {
        key: weekStart,
        label: shortDateLabel(weekStart),
        value: valid.filter((date) => date >= weekStart && date <= weekEnd).length,
      };
    });
  }

  const [year, monthNumber] = today.slice(0, 7).split("-").map(Number);
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(year, monthNumber - 1 - (5 - index), 1));
    const key = date.toISOString().slice(0, 7);
    return {
      key,
      label: date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
      value: valid.filter((item) => item.startsWith(key)).length,
    };
  });
}

/* ------------------------------------------------------------------ *\
 * Beds
 * ------------------------------------------------------------------ */

export type BedCategoryInput = {
  key: string;
  label: string;
  total: number;
  occupied: number;
  remaining: number;
};

export type BedMetrics = {
  recorded: boolean;
  total: number | null;
  occupied: number | null;
  available: number | null;
  occupancyRate: number | null;
  categories: BedCategoryInput[];
  /** Not stored by the backend yet. */
  unavailable: null;
  maintenance: null;
};

export function buildBedMetrics(
  categories: BedCategoryInput[],
  hasRecordedBeds: boolean,
): BedMetrics {
  if (!hasRecordedBeds) {
    return {
      recorded: false,
      total: null,
      occupied: null,
      available: null,
      occupancyRate: null,
      categories: [],
      unavailable: null,
      maintenance: null,
    };
  }
  const rows = categories
    .filter((row) => row.total > 0 || row.occupied > 0)
    .map((row) => ({
      ...row,
      total: Math.max(0, row.total),
      occupied: Math.max(0, Math.min(row.occupied, row.total)),
      remaining: Math.max(0, row.total - row.occupied),
    }));
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const occupied = rows.reduce((sum, row) => sum + row.occupied, 0);
  const available = rows.reduce((sum, row) => sum + row.remaining, 0);
  return {
    recorded: true,
    total,
    occupied,
    available,
    occupancyRate: total > 0 ? Math.round((occupied / total) * 100) : null,
    categories: rows,
    unavailable: null,
    maintenance: null,
  };
}

/* ------------------------------------------------------------------ *\
 * Medical staff
 * ------------------------------------------------------------------ */

export const MEDICAL_STAFF_ROLES = ["doctor", "nurse", "ward_boy"] as const;
export type MedicalStaffRole = (typeof MEDICAL_STAFF_ROLES)[number];

export const MEDICAL_STAFF_LABELS: Record<MedicalStaffRole, string> = {
  doctor: "Doctors",
  nurse: "Nurses",
  ward_boy: "Ward boys",
};

export function isMedicalStaffRole(role: string | null | undefined): role is MedicalStaffRole {
  return role === "doctor" || role === "nurse" || role === "ward_boy";
}

export function countMedicalStaff(
  staff: Array<{ staffRole?: string | null }>,
): Record<MedicalStaffRole, number> & { total: number } {
  const counts = { doctor: 0, nurse: 0, ward_boy: 0, total: 0 };
  for (const row of staff) {
    const role = row.staffRole ?? "doctor";
    if (isMedicalStaffRole(role)) {
      counts[role] += 1;
      counts.total += 1;
    }
  }
  return counts;
}

export const NOT_RECORDED = "Not recorded";

export function availabilityLabel(value: string | null | undefined): string {
  return value?.trim() ? value.trim() : NOT_RECORDED;
}

export function availabilityBreakdown(
  staff: Array<{ availabilityStatus?: string | null }>,
): TrendPoint[] {
  const counts = new Map<string, number>();
  for (const row of staff) {
    const label = availabilityLabel(row.availabilityStatus);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts, ([label, value]) => ({ key: label, label, value })).sort(
    (a, b) => b.value - a.value || a.label.localeCompare(b.label),
  );
}

/* ------------------------------------------------------------------ *\
 * Patient activity
 * ------------------------------------------------------------------ */

export type AdmissionLike = {
  _id: string;
  donorId: string;
  patientName: string;
  admittedAt: number;
  dischargedAt?: number | null;
  status: string;
};

export type AppointmentLike = {
  doctorName?: string | null;
  status: string;
  patientName?: string | null;
  donorId?: string | null;
};

export function normalizeDonorId(value: string): string {
  return value.trim().toUpperCase();
}

export function uniquePatients(rows: Array<{ donorId?: string | null }>): number {
  return new Set(
    rows
      .map((row) => (row.donorId ? normalizeDonorId(row.donorId) : ""))
      .filter(Boolean),
  ).size;
}

export function filterAdmissionsByRange<T extends { admittedAt: number }>(
  admissions: T[],
  range: DateRangeKey,
  nowMs: number,
): T[] {
  return filterRowsByDateRange(admissions, (row) => istDate(row.admittedAt), range, nowMs);
}

export function buildPatientMetrics(
  allAdmissions: AdmissionLike[],
  range: DateRangeKey,
  nowMs: number,
) {
  const ranged = filterAdmissionsByRange(allAdmissions, range, nowMs);
  return {
    totalAdmissions: allAdmissions.length,
    currentlyAdmitted: allAdmissions.filter((row) => row.status === "admitted").length,
    /** Unique member IDs among admissions in the selected period (not visits). */
    newPatientsInRange: uniquePatients(ranged),
    admissionsInRange: ranged.length,
    uniqueAdmittedPatientsAllTime: uniquePatients(allAdmissions),
    /** Outpatient visits are not stored in this backend. */
    outpatientVisits: null,
    /** Admissions have no appointment link, so this cannot be derived. */
    admissionsThroughAppointments: null,
  };
}

export function appointmentMetrics(appointments: AppointmentLike[]) {
  const booked = appointments.filter((row) => row.status === "booked").length;
  const cancelled = appointments.filter((row) => row.status === "cancelled").length;
  return {
    total: appointments.length,
    pending: booked,
    cancelled,
    /** The schema stores only "booked" and "cancelled". */
    completed: null,
    uniquePatients: uniquePatients(appointments),
  };
}

/* ------------------------------------------------------------------ *\
 * Patient billing
 * ------------------------------------------------------------------ */

export type PaymentLike = {
  _id: string;
  amount: number;
  method: string;
  methodLabel?: string;
  createdAt: number;
};

export type BillLike = {
  _id: string;
  billNumber: string;
  patientName: string;
  donorId: string;
  createdAt: number;
  total: number;
  paidTotal: number;
  remaining: number;
  overpaid: number;
  status: "paid" | "partial" | "unpaid";
  payments: PaymentLike[];
};

export function isBillInRange(bill: { createdAt: number }, range: DateRangeKey, nowMs: number) {
  return inDateRange(istDate(bill.createdAt), range, nowMs);
}

export function buildBillingMetrics(bills: BillLike[], range: DateRangeKey, nowMs: number) {
  const rows = bills.filter((bill) => isBillInRange(bill, range, nowMs));
  const totalBilled = round2(rows.reduce((sum, bill) => sum + bill.total, 0));
  const collected = round2(rows.reduce((sum, bill) => sum + Math.min(bill.paidTotal, bill.total), 0));
  const outstanding = round2(rows.reduce((sum, bill) => sum + Math.max(0, bill.remaining), 0));
  const overpaid = round2(rows.reduce((sum, bill) => sum + Math.max(0, bill.overpaid), 0));
  const payments = rows.flatMap((bill) => bill.payments);
  const byMethod = new Map<string, number>();
  for (const payment of payments) {
    const label =
      payment.method === "cash"
        ? "Cash"
        : payment.method === "lifelink"
          ? "LifeLink Pay"
          : (payment.methodLabel ?? payment.method);
    byMethod.set(label, round2((byMethod.get(label) ?? 0) + payment.amount));
  }
  return {
    billCount: rows.length,
    totalBilled,
    collected,
    outstanding,
    overpaid,
    pendingBills: rows.filter((bill) => bill.status !== "paid").length,
    partialBills: rows.filter((bill) => bill.status === "partial").length,
    unpaidBills: rows.filter((bill) => bill.status === "unpaid").length,
    paidBills: rows.filter((bill) => bill.status === "paid").length,
    collectionRate: totalBilled > 0 ? Math.round((collected / totalBilled) * 100) : null,
    /** No refund workflow exists in the backend. */
    refunds: null,
    payments,
    collectionsByMethod: Array.from(byMethod, ([label, value]) => ({
      key: label,
      label,
      value,
    })).sort((a, b) => b.value - a.value),
  };
}

export function billPaymentDates(bills: BillLike[], range: DateRangeKey, nowMs: number): string[] {
  return bills
    .filter((bill) => isBillInRange(bill, range, nowMs))
    .flatMap((bill) => bill.payments.map((payment) => istDate(payment.createdAt)));
}

/* ------------------------------------------------------------------ *\
 * Equipment
 * ------------------------------------------------------------------ */

export type EquipmentLike = {
  _id: string;
  name: string;
  quantity: number;
  cost: number;
  purchasedAt: string;
  vendor?: string | null;
};

export function buildEquipmentMetrics(rows: EquipmentLike[]) {
  return {
    /** Registered units = sum of quantities recorded on the item rows. */
    units: rows.reduce((sum, row) => sum + row.quantity, 0),
    itemRecords: rows.length,
    purchaseValue: round2(rows.reduce((sum, row) => sum + row.cost, 0)),
    /** These fields are not stored by the backend yet. */
    operational: null,
    maintenance: null,
    outOfService: null,
    servicingDue: null,
  };
}

/* ------------------------------------------------------------------ *\
 * Salary payments
 * ------------------------------------------------------------------ */

export type SalaryStaffLike = {
  _id: string;
  doctorId: string;
  fullName: string;
  staffRole: string;
  annualSalary?: number | null;
};

export type SalaryPaymentLike = {
  _id: string;
  staffProfileId: string;
  staffId: string;
  staffName: string;
  staffRole: string;
  month: string;
  annualSalary: number;
  gross: number;
  pf: number;
  insurance: number;
  other: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  net: number;
  method: string;
  status: string;
  note?: string | null;
  paidAt: number;
};

export function isEligibleForSalary(staff: SalaryStaffLike): boolean {
  return (staff.annualSalary ?? 0) > 0;
}

export function buildSalaryMetrics(
  staff: SalaryStaffLike[],
  payments: SalaryPaymentLike[],
  month: string,
) {
  const eligible = staff.filter(isEligibleForSalary);
  const monthPayments = payments.filter((payment) => payment.month === month);
  const paidProfileIds = new Set(monthPayments.map((payment) => String(payment.staffProfileId)));
  const pendingStaff = eligible.filter((member) => !paidProfileIds.has(String(member._id)));
  const paidAmount = round2(monthPayments.reduce((sum, payment) => sum + payment.net, 0));
  const fullyPaid = pendingStaff.length === 0 && monthPayments.length > 0;
  return {
    eligibleCount: eligible.length,
    missingSalaryCount: staff.length - eligible.length,
    paidCount: monthPayments.length,
    pendingCount: pendingStaff.length,
    paidAmount,
    /** Only a complete month of recorded payments gives a real total. */
    totalPayroll: fullyPaid ? paidAmount : null,
    outstanding: fullyPaid ? 0 : null,
    /** The backend stores only paid rows, so failure data is unavailable. */
    failedCount: null,
    paidThisMonth: monthPayments,
    pendingStaff,
  };
}

export function deductionsOf(payment: SalaryPaymentLike): number {
  return round2(
    payment.pf + payment.insurance + payment.other + payment.unpaidLeaveDeduction,
  );
}

/** Net amount of recorded salary payments in each of the last 6 months. */
export function buildSalaryPaymentTrend(
  payments: SalaryPaymentLike[],
  nowMs = Date.now(),
): TrendPoint[] {
  const [year, monthNumber] = istMonth(nowMs).split("-").map(Number);
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(year, monthNumber - 1 - (5 - index), 1));
    const key = date.toISOString().slice(0, 7);
    return {
      key,
      label: date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
      value: round2(
        payments
          .filter((payment) => payment.month === key)
          .reduce((sum, payment) => sum + payment.net, 0),
      ),
    };
  });
}

/* ------------------------------------------------------------------ *\
 * General helpers
 * ------------------------------------------------------------------ */

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

export function formatPercent(value: number | null): string {
  return value == null ? "—" : `${value}%`;
}
