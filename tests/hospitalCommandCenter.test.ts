import { describe, expect, test } from "bun:test";
import {
  appointmentMetrics,
  buildBedMetrics,
  buildBillingMetrics,
  buildEquipmentMetrics,
  buildPatientMetrics,
  buildSalaryMetrics,
  buildSalaryPaymentTrend,
  buildTrend,
  countMedicalStaff,
  deductionsOf,
  filterAdmissionsByRange,
  inDateRange,
  istDate,
  istMonth,
  istToday,
  uniquePatients,
} from "../src/lib/hospitalCommandMetrics";

const NOW = Date.UTC(2026, 11, 20, 6, 0, 0); // 20 Dec 2026, 11:30 IST

describe("hospital command metrics", () => {
  test("bed metrics add up categories and keep missing data as null", () => {
    const missing = buildBedMetrics([], false);
    expect(missing.recorded).toBe(false);
    expect(missing.total).toBeNull();
    expect(missing.available).toBeNull();
    expect(missing.unavailable).toBeNull();

    const recorded = buildBedMetrics(
      [
        { key: "general", label: "General ward", total: 10, occupied: 7, remaining: 3 },
        { key: "icu", label: "ICU", total: 4, occupied: 2, remaining: 2 },
        { key: "private", label: "Private rooms", total: 0, occupied: 0, remaining: 0 },
      ],
      true,
    );
    expect(recorded.recorded).toBe(true);
    expect(recorded.total).toBe(14);
    expect(recorded.occupied).toBe(9);
    expect(recorded.available).toBe(5);
    expect(recorded.occupancyRate).toBe(64);
    expect(recorded.categories).toHaveLength(2);
    expect(recorded.maintenance).toBeNull();
  });

  test("medical staff counts only doctors, nurses and ward boys", () => {
    const counts = countMedicalStaff([
      { staffRole: "doctor" },
      { staffRole: "doctor" },
      { staffRole: "nurse" },
      { staffRole: "ward_boy" },
      { staffRole: "administrative" },
      { staffRole: null },
    ]);
    expect(counts).toEqual({ doctor: 3, nurse: 1, ward_boy: 1, total: 5 });
  });

  test("unique patients are counted separately from admissions", () => {
    const admissions = [
      {
        _id: "a1",
        donorId: "LL-D-0001",
        patientName: "Asha",
        admittedAt: Date.UTC(2026, 11, 18, 6, 0, 0),
        status: "discharged",
      },
      {
        _id: "a2",
        donorId: "LL-D-0001",
        patientName: "Asha",
        admittedAt: Date.UTC(2026, 11, 19, 6, 0, 0),
        status: "admitted",
      },
      {
        _id: "a3",
        donorId: "LL-D-0002",
        patientName: "Ravi",
        admittedAt: Date.UTC(2026, 11, 10, 6, 0, 0),
        status: "discharged",
      },
    ];
    expect(uniquePatients(admissions)).toBe(2);
    expect(filterAdmissionsByRange(admissions, "today", NOW)).toHaveLength(0);
    expect(filterAdmissionsByRange(admissions, "7d", NOW)).toHaveLength(2);
    expect(filterAdmissionsByRange(admissions, "30d", NOW)).toHaveLength(3);

    const metrics = buildPatientMetrics(admissions, "7d", NOW);
    expect(metrics.newPatientsInRange).toBe(1);
    expect(metrics.admissionsInRange).toBe(2);
    expect(metrics.currentlyAdmitted).toBe(1);
    expect(metrics.uniqueAdmittedPatientsAllTime).toBe(2);
    expect(metrics.outpatientVisits).toBeNull();
    expect(metrics.admissionsThroughAppointments).toBeNull();

    const appointments = appointmentMetrics([
      { status: "booked", donorId: "LL-D-0001" },
      { status: "booked", donorId: "LL-D-0001" },
      { status: "cancelled", donorId: "LL-D-0002" },
    ]);
    expect(appointments.total).toBe(3);
    expect(appointments.pending).toBe(2);
    expect(appointments.cancelled).toBe(1);
    expect(appointments.completed).toBeNull();
    expect(appointments.uniquePatients).toBe(2);
  });

  test("billing metrics use bill totals and payment records", () => {
    const bills = [
      {
        _id: "b1",
        billNumber: "INV-1",
        patientName: "Asha",
        donorId: "LL-D-0001",
        createdAt: Date.UTC(2026, 11, 19, 6, 0, 0),
        total: 1000,
        paidTotal: 400,
        remaining: 600,
        overpaid: 0,
        status: "partial" as const,
        payments: [
          { _id: "p1", amount: 400, method: "cash", methodLabel: "Paid through cash", createdAt: Date.UTC(2026, 11, 19, 7, 0, 0) },
        ],
      },
      {
        _id: "b2",
        billNumber: "INV-2",
        patientName: "Ravi",
        donorId: "LL-D-0002",
        createdAt: Date.UTC(2026, 11, 10, 6, 0, 0),
        total: 500,
        paidTotal: 500,
        remaining: 0,
        overpaid: 0,
        status: "paid" as const,
        payments: [
          { _id: "p2", amount: 500, method: "lifelink", methodLabel: "LifeLink Pay", createdAt: Date.UTC(2026, 11, 10, 8, 0, 0) },
        ],
      },
    ];
    const all = buildBillingMetrics(bills, "all", NOW);
    expect(all.billCount).toBe(2);
    expect(all.totalBilled).toBe(1500);
    expect(all.collected).toBe(900);
    expect(all.outstanding).toBe(600);
    expect(all.partialBills).toBe(1);
    expect(all.pendingBills).toBe(1);
    expect(all.paidBills).toBe(1);
    expect(all.collectionRate).toBe(60);
    expect(all.refunds).toBeNull();
    expect(all.collectionsByMethod).toEqual([
      { key: "LifeLink Pay", label: "LifeLink Pay", value: 500 },
      { key: "Cash", label: "Cash", value: 400 },
    ]);

    const recent = buildBillingMetrics(bills, "7d", NOW);
    expect(recent.billCount).toBe(1);
    expect(recent.totalBilled).toBe(1000);
    expect(recent.collected).toBe(400);
    expect(recent.outstanding).toBe(600);
  });

  test("equipment metrics sum units and never invent statuses", () => {
    const metrics = buildEquipmentMetrics([
      { _id: "e1", name: "Ventilator", quantity: 3, cost: 150000, purchasedAt: "2026-12-01" },
      { _id: "e2", name: "Wheelchair", quantity: 10, cost: 20000, purchasedAt: "2026-10-15" },
    ]);
    expect(metrics.units).toBe(13);
    expect(metrics.itemRecords).toBe(2);
    expect(metrics.purchaseValue).toBe(170000);
    expect(metrics.operational).toBeNull();
    expect(metrics.maintenance).toBeNull();
    expect(metrics.outOfService).toBeNull();
    expect(metrics.servicingDue).toBeNull();
  });

  test("salary metrics derive pending staff from saved salaries without inventing pay", () => {
    const staff = [
      { _id: "s1", doctorId: "HOS-DOC-0001", fullName: "Dr Rao", staffRole: "doctor", annualSalary: 1200000 },
      { _id: "s2", doctorId: "HOS-NUR-0001", fullName: "Nurse Meera", staffRole: "nurse", annualSalary: 360000 },
      { _id: "s3", doctorId: "HOS-WRD-0001", fullName: "Ward boy Suresh", staffRole: "ward_boy", annualSalary: null },
    ];
    const payment = {
      _id: "pay1",
      staffProfileId: "s1",
      staffId: "HOS-DOC-0001",
      staffName: "Dr Rao",
      staffRole: "doctor",
      month: "2026-12",
      annualSalary: 1200000,
      gross: 100000,
      pf: 12000,
      insurance: 2000,
      other: 0,
      unpaidLeaveDays: 0,
      unpaidLeaveDeduction: 0,
      net: 86000,
      method: "lifelink",
      status: "paid",
      paidAt: Date.UTC(2026, 11, 15, 6, 0, 0),
    };

    const partial = buildSalaryMetrics(staff, [payment], "2026-12");
    expect(partial.eligibleCount).toBe(2);
    expect(partial.missingSalaryCount).toBe(1);
    expect(partial.paidCount).toBe(1);
    expect(partial.pendingCount).toBe(1);
    expect(partial.paidAmount).toBe(86000);
    expect(partial.totalPayroll).toBeNull();
    expect(partial.outstanding).toBeNull();
    expect(partial.failedCount).toBeNull();
    expect(deductionsOf(payment)).toBe(14000);

    const complete = buildSalaryMetrics(staff.slice(0, 1), [payment], "2026-12");
    expect(complete.totalPayroll).toBe(86000);
    expect(complete.outstanding).toBe(0);
    expect(complete.pendingCount).toBe(0);

    const trend = buildSalaryPaymentTrend([payment], NOW);
    expect(trend).toHaveLength(6);
    expect(trend[5]).toMatchObject({ key: "2026-12", value: 86000 });
  });

  test("date ranges and trend buckets use IST dates", () => {
    const justAfterMidnightIst = Date.UTC(2026, 11, 19, 19, 0, 0);
    expect(istDate(justAfterMidnightIst)).toBe("2026-12-20");
    expect(istToday(NOW)).toBe("2026-12-20");
    expect(istMonth(NOW)).toBe("2026-12");
    expect(inDateRange("2026-12-20", "today", NOW)).toBe(true);
    expect(inDateRange("2026-12-14", "7d", NOW)).toBe(true);
    expect(inDateRange("2026-12-13", "7d", NOW)).toBe(false);
    expect(inDateRange("2026-12-01", "month", NOW)).toBe(true);

    const daily = buildTrend(["2026-12-20", "2026-12-19", "2026-12-19"], "day", NOW);
    expect(daily).toHaveLength(7);
    expect(daily[6]).toMatchObject({ key: "2026-12-20", value: 1 });
    expect(daily[5]).toMatchObject({ key: "2026-12-19", value: 2 });

    const monthly = buildTrend(["2026-12-01", "2026-11-15", "2026-11-20"], "month", NOW);
    expect(monthly).toHaveLength(6);
    expect(monthly[5]).toMatchObject({ key: "2026-12", value: 1 });
    expect(monthly[4]).toMatchObject({ key: "2026-11", value: 2 });

    const weekly = buildTrend(["2026-12-20", "2026-12-14", "2026-12-07"], "week", NOW);
    expect(weekly).toHaveLength(8);
    expect(weekly[7].value).toBe(2);
    expect(weekly[6].value).toBe(1);
    expect(weekly[5].value).toBe(0);
  });
});
