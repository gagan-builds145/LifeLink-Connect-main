import { api } from "@/convex/_generated/api";
import { SectionErrorBoundary } from "@/components/lifelink/SectionErrorBoundary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatRupees } from "@/lib/payroll";
import {
  availabilityBreakdown,
  availabilityLabel,
  billPaymentDates,
  buildBedMetrics,
  buildBillingMetrics,
  buildEquipmentMetrics,
  buildPatientMetrics,
  buildSalaryMetrics,
  buildSalaryPaymentTrend,
  buildTrend,
  countMedicalStaff,
  DATE_RANGE_OPTIONS,
  deductionsOf,
  filterAdmissionsByRange,
  filterRowsByDateRange,
  formatCount,
  formatPercent,
  isBillInRange,
  istDate,
  istMonth,
  istToday,
  MEDICAL_STAFF_LABELS,
  MEDICAL_STAFF_ROLES,
  NOT_RECORDED,
  TREND_MODE_OPTIONS,
  type DateRangeKey,
  type MedicalStaffRole,
  type TrendMode,
} from "@/lib/hospitalCommandMetrics";
import { cn } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useQuery } from "convex/react";
import { ArrowLeft, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { useState } from "react";
import {
  AdminLink,
  BarChart,
  CommandPanel,
  DonutChart,
  EmptyState,
  FilterBar,
  LineChart,
  MissingValue,
  PaginationNote,
  ProgressBar,
  SearchField,
  Segmented,
  StatTile,
  UnavailableNote,
} from "./CommandUi";
import { CHART_COLORS, selectClass } from "./commandTokens";

export type OverviewData = NonNullable<FunctionReturnType<typeof api.hospitalOps.adminOverview>>;
export type StaffRow = NonNullable<FunctionReturnType<typeof api.doctors.hospitalDoctors>>[number];
export type AdmissionRow = NonNullable<
  FunctionReturnType<typeof api.hospitalOps.listAdmissions>
>[number];
export type BillRow = NonNullable<FunctionReturnType<typeof api.hospitalOps.listBills>>[number];
export type EquipmentRow = NonNullable<
  FunctionReturnType<typeof api.hospitalOps.listEquipment>
>[number];
export type SalaryPaymentRow = NonNullable<
  FunctionReturnType<typeof api.hospitalStaff.listSalaryPayments>
>[number];
export type PayrollSchedule = NonNullable<
  FunctionReturnType<typeof api.hospitalAdmin.getPayrollSchedule>
>;
export type ReceptionBoard = NonNullable<
  FunctionReturnType<typeof api.hospitalOps.receptionBoard>
>;

const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

function fmtDateTime(ms?: number | null): string {
  return typeof ms === "number" ? dateTimeFormatter.format(new Date(ms)) : "—";
}

function fmtDateYmd(date?: string | null): string {
  if (!date) return "—";
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function DetailHeader({
  title,
  subtitle,
  onBack,
  adminTo,
  adminLabel,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  adminTo: string;
  adminLabel: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 border-slate-200 bg-white text-[10.5px]"
          onClick={onBack}
        >
          <ArrowLeft className="size-3.5" />
          Back to Command Centre
        </Button>
        <h1 className="mt-2.5 font-display text-[22px] font-extrabold leading-tight text-[#0b1f3a] sm:text-[26px]">
          {title}
        </h1>
        <p className="mt-1 max-w-2xl text-[11px] leading-4 text-slate-500">{subtitle}</p>
      </div>
      <AdminLink to={adminTo}>{adminLabel}</AdminLink>
    </div>
  );
}

function TableShell({ children, minWidth = 760 }: { children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-left text-[11px]" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

function Th({ children, right = false }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        "whitespace-nowrap border-b border-slate-200 bg-slate-50/80 px-2.5 py-2 text-[9.5px] font-bold uppercase tracking-[0.06em] text-slate-500",
        right && "text-right",
      )}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  right = false,
  className,
}: {
  children: React.ReactNode;
  right?: boolean;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "border-b border-slate-100 px-2.5 py-2 align-top text-slate-700 last:border-0",
        right && "text-right tabular-nums",
        className,
      )}
    >
      {children}
    </td>
  );
}

/* ------------------------------------------------------------------ *\
 * A. Bed management
 * ------------------------------------------------------------------ */

export function BedsDetail({
  overview,
  hasRecordedBeds,
  onBack,
}: {
  overview: OverviewData;
  hasRecordedBeds: boolean;
  nowMs: number;
  onBack: () => void;
}) {
  const metrics = buildBedMetrics(overview.beds.categories, hasRecordedBeds);
  const [category, setCategory] = useState("all");
  const rows =
    category === "all"
      ? metrics.categories
      : metrics.categories.filter((row) => row.key === category);

  return (
    <div className="ll-fade-up">
      <DetailHeader
        title="Bed management"
        subtitle="Current bed capacity and occupancy recorded on your hospital's organisation profile."
        onBack={onBack}
        adminTo="/hospital/admin?tab=beds"
        adminLabel="Manage beds in Hospital admin"
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <StatTile
          label="Total beds"
          value={metrics.recorded ? formatCount(metrics.total ?? 0) : <MissingValue label="Not recorded" />}
          hint={metrics.recorded ? `${metrics.categories.length} categories with beds` : "No bed setup saved yet"}
          tone="navy"
        />
        <StatTile
          label="Occupied"
          value={metrics.recorded ? formatCount(metrics.occupied ?? 0) : <MissingValue label="Not recorded" />}
          hint={metrics.recorded ? `${formatPercent(metrics.occupancyRate)} occupancy` : "No bed setup saved yet"}
          tone="sky"
        />
        <StatTile
          label="Available"
          value={metrics.recorded ? formatCount(metrics.available ?? 0) : <MissingValue label="Not recorded" />}
          hint="Total minus occupied"
          tone="teal"
        />
        <StatTile
          label="Maintenance"
          value={<MissingValue />}
          hint="Maintenance beds are not stored"
          tone="muted"
        />
        <StatTile
          label="Unavailable"
          value={<MissingValue />}
          hint="Blocked or unavailable beds are not stored"
          tone="muted"
        />
      </div>

      {!metrics.recorded ? (
        <div className="mt-4">
          <EmptyState
            title="No bed configuration found"
            description="This hospital has not saved bed categories yet. Add them in Hospital admin → Beds & donor view. Until then, bed totals are shown as not recorded rather than zero."
            action={<AdminLink to="/hospital/admin?tab=beds">Open Beds & donor view</AdminLink>}
          />
        </div>
      ) : (
        <>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <CommandPanel
              title="Occupied versus available"
              description="Current snapshot from the hospital's saved bed counts."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <DonutChart
                  label="Bed occupancy distribution"
                  centerValue={formatPercent(metrics.occupancyRate)}
                  centerLabel="Occupied"
                  formatValue={(value) => formatCount(value)}
                  segments={[
                    { label: "Occupied", value: metrics.occupied ?? 0, color: "#0369a1" },
                    { label: "Available", value: metrics.available ?? 0, color: "#0d9488" },
                  ]}
                />
                <div className="space-y-3">
                  <ProgressBar
                    label="Hospital occupancy"
                    value={metrics.occupied ?? 0}
                    max={metrics.total ?? 0}
                    valueLabel={`${formatCount(metrics.occupied ?? 0)}/${formatCount(metrics.total ?? 0)}`}
                  />
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[10.5px] leading-4 text-slate-600">
                    <p>
                      <span className="font-semibold text-[#0b1f3a]">Available</span> is total beds
                      minus occupied beds, exactly as stored on the organisation record.
                    </p>
                    <p className="mt-1">
                      Maintenance and blocked beds are not part of the stored bed counts.
                    </p>
                  </div>
                </div>
              </div>
            </CommandPanel>

            <CommandPanel
              title="Beds by category"
              description="Occupied and available beds for each recorded category."
            >
              <div className="space-y-5">
                <div>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                    Occupied beds
                  </p>
                  <BarChart
                    label="Occupied beds by category"
                    data={metrics.categories.map((row) => ({ label: row.label, value: row.occupied }))}
                    height={120}
                    colors={["#0369a1"]}
                  />
                </div>
                <div>
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">
                    Available beds
                  </p>
                  <BarChart
                    label="Available beds by category"
                    data={metrics.categories.map((row) => ({ label: row.label, value: row.remaining }))}
                    height={120}
                    colors={["#0d9488"]}
                  />
                </div>
              </div>
            </CommandPanel>
          </div>

          <div className="mt-3">
            <CommandPanel
              title="Bed category table"
              description="Filter by bed category and check occupancy for each row."
              action={
                <label className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <span className="sr-only">Filter by bed category</span>
                  <select
                    className={selectClass}
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    aria-label="Filter by bed category"
                  >
                    <option value="all">All categories</option>
                    {metrics.categories.map((row) => (
                      <option key={row.key} value={row.key}>
                        {row.label}
                      </option>
                    ))}
                  </select>
                </label>
              }
            >
              {rows.length === 0 ? (
                <EmptyState title="No bed category matches this filter" />
              ) : (
                <TableShell minWidth={620}>
                  <thead>
                    <tr>
                      <Th>Category</Th>
                      <Th right>Total</Th>
                      <Th right>Occupied</Th>
                      <Th right>Available</Th>
                      <Th right>Unavailable</Th>
                      <Th>Occupancy</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const rate = row.total > 0 ? Math.round((row.occupied / row.total) * 100) : 0;
                      return (
                        <tr key={row.key}>
                          <Td className="font-semibold text-[#0b1f3a]">{row.label}</Td>
                          <Td right>{formatCount(row.total)}</Td>
                          <Td right>{formatCount(row.occupied)}</Td>
                          <Td right>{formatCount(row.remaining)}</Td>
                          <Td right>
                            <MissingValue label="Not recorded" />
                          </Td>
                          <Td>
                            <div className="min-w-[120px]">
                              <ProgressBar
                                label={row.label}
                                value={row.occupied}
                                max={row.total}
                                valueLabel={`${rate}%`}
                              />
                            </div>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableShell>
              )}
            </CommandPanel>
          </div>
        </>
      )}

      <div className="mt-3">
        <CommandPanel
          title="Daily, weekly and monthly occupancy trends"
          description="Historical bed occupancy is not stored by the current backend."
        >
          <UnavailableNote>
            Only the current bed snapshot is saved on the hospital organisation record. No daily,
            weekly or monthly occupancy history exists yet, so no trend graph is drawn and no values
            are estimated.
          </UnavailableNote>
        </CommandPanel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *\
 * B. Medical staff
 * ------------------------------------------------------------------ */

function availabilityBadgeClass(value: string) {
  if (value === "Available" || value === "On duty") return "border-teal-200 bg-teal-50 text-teal-800";
  if (value === "On leave") return "border-amber-200 bg-amber-50 text-amber-800";
  if (value === "Unavailable") return "border-rose-200 bg-rose-50 text-rose-800";
  return "border-slate-200 bg-slate-50 text-slate-600";
}

export function StaffDetail({
  staff,
  onBack,
}: {
  staff: StaffRow[];
  onBack: () => void;
}) {
  const [role, setRole] = useState<MedicalStaffRole>("doctor");
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [availability, setAvailability] = useState("all");
  const [sort, setSort] = useState<"name" | "id" | "department">("name");

  const counts = countMedicalStaff(staff);
  const roleStaff = staff.filter((row) => (row.staffRole ?? "doctor") === role);
  const departments = Array.from(
    new Set(roleStaff.map((row) => row.department?.trim()).filter((value): value is string => Boolean(value))),
  ).sort((a, b) => a.localeCompare(b));
  const availabilityOptions = Array.from(
    new Set(roleStaff.map((row) => availabilityLabel(row.availabilityStatus))),
  ).sort((a, b) => a.localeCompare(b));

  const needle = search.trim().toLowerCase();
  const rows = roleStaff
    .filter((row) => {
      if (department !== "all" && (row.department?.trim() || NOT_RECORDED) !== department) return false;
      if (availability !== "all" && availabilityLabel(row.availabilityStatus) !== availability) return false;
      if (!needle) return true;
      return [
        row.fullName,
        row.doctorId,
        row.department,
        row.specialty,
        row.qualification,
        row.registrationNumber,
        row.shiftTimings,
        row.consultationTimings,
        row.availabilityStatus,
        row.employmentType,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    })
    .sort((a, b) => {
      if (sort === "id") return a.doctorId.localeCompare(b.doctorId);
      if (sort === "department") {
        return (a.department ?? "zzz").localeCompare(b.department ?? "zzz") || a.fullName.localeCompare(b.fullName);
      }
      return a.fullName.localeCompare(b.fullName);
    });

  const availabilityRows = availabilityBreakdown(roleStaff);

  return (
    <div className="ll-fade-up">
      <DetailHeader
        title="Medical staff overview"
        subtitle="Doctors, nurses and ward boys recorded at this hospital, with the details each staff row actually stores."
        onBack={onBack}
        adminTo="/hospital/admin?tab=staff"
        adminLabel="Manage staff in Hospital admin"
      />

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatTile label="Doctors" value={formatCount(counts.doctor)} hint="Recorded staff rows" tone="navy" />
        <StatTile label="Nurses" value={formatCount(counts.nurse)} hint="Recorded staff rows" tone="sky" />
        <StatTile label="Ward boys" value={formatCount(counts.ward_boy)} hint="Recorded staff rows" tone="teal" />
        <StatTile
          label="Medical staff total"
          value={formatCount(counts.total)}
          hint="Doctors + nurses + ward boys"
        />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <CommandPanel title="Medical staff by role" description="Counts from the hospital staff directory.">
          <BarChart
            label="Medical staff by role"
            data={[
              { label: "Doctors", value: counts.doctor },
              { label: "Nurses", value: counts.nurse },
              { label: "Ward boys", value: counts.ward_boy },
            ]}
            height={140}
          />
        </CommandPanel>
        <CommandPanel
          title={`Recorded availability · ${MEDICAL_STAFF_LABELS[role]}`}
          description="Availability as saved on each staff profile. Missing values are kept separate from real statuses."
        >
          {availabilityRows.length === 0 ? (
            <EmptyState title={`No ${MEDICAL_STAFF_LABELS[role].toLowerCase()} recorded`} />
          ) : (
            <DonutChart
              label={`Recorded availability for ${MEDICAL_STAFF_LABELS[role]}`}
              centerValue={formatCount(roleStaff.length)}
              centerLabel={MEDICAL_STAFF_LABELS[role]}
              segments={availabilityRows.map((row, index) => ({
                label: row.label,
                value: row.value,
                color:
                  row.label === NOT_RECORDED
                    ? "#94a3b8"
                    : CHART_COLORS[index % CHART_COLORS.length],
              }))}
            />
          )}
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Staff directory"
          description="Search and filter the selected staff category. Scroll the table sideways on small screens."
          action={
            <Segmented
              label="Choose staff category"
              value={role}
              onChange={(value) => {
                setRole(value as MedicalStaffRole);
                setDepartment("all");
                setAvailability("all");
              }}
              options={MEDICAL_STAFF_ROLES.map((item) => ({
                value: item,
                label: MEDICAL_STAFF_LABELS[item],
                count: counts[item],
              }))}
            />
          }
        >
          <FilterBar>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search name, staff ID, department…"
              label="Search medical staff"
            />
            <select
              className={selectClass}
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              aria-label="Filter by department"
            >
              <option value="all">All departments</option>
              {departments.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value={NOT_RECORDED}>{NOT_RECORDED}</option>
            </select>
            <select
              className={selectClass}
              value={availability}
              onChange={(event) => setAvailability(event.target.value)}
              aria-label="Filter by availability"
            >
              <option value="all">All availability</option>
              {availabilityOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select
              className={selectClass}
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              aria-label="Sort staff"
            >
              <option value="name">Sort: Name</option>
              <option value="id">Sort: Staff ID</option>
              <option value="department">Sort: Department</option>
            </select>
          </FilterBar>

          <div className="mt-3">
            {rows.length === 0 ? (
              <EmptyState
                title={
                  roleStaff.length === 0
                    ? `No ${MEDICAL_STAFF_LABELS[role].toLowerCase()} recorded yet`
                    : "No staff matches these filters"
                }
                description={
                  roleStaff.length === 0
                    ? "Staff added in Hospital admin → Doctors & staff appear here with their real ID and profile fields."
                    : "Clear the search or change the department and availability filters."
                }
              />
            ) : (
              <>
                <TableShell minWidth={860}>
                  <thead>
                    <tr>
                      <Th>Name and staff ID</Th>
                      <Th>Department / specialisation</Th>
                      <Th>Qualifications & registration</Th>
                      <Th>Duty schedule</Th>
                      <Th>Availability</Th>
                      <Th>Employment</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const status = availabilityLabel(row.availabilityStatus);
                      const schedule =
                        (role === "doctor" ? row.consultationTimings : row.shiftTimings) ??
                        row.shiftTimings ??
                        row.consultationTimings ??
                        row.shift ??
                        null;
                      return (
                        <tr key={row._id}>
                          <Td>
                            <p className="font-semibold text-[#0b1f3a]">{row.fullName}</p>
                            <p className="font-mono text-[10px] text-slate-500">{row.doctorId}</p>
                          </Td>
                          <Td>
                            <p>{row.department?.trim() || NOT_RECORDED}</p>
                            {role === "doctor" ? (
                              <p className="text-[10px] text-slate-500">
                                {row.specialty?.trim() || "Specialisation not recorded"}
                              </p>
                            ) : null}
                          </Td>
                          <Td>
                            <p>{row.qualification?.trim() || NOT_RECORDED}</p>
                            <p className="text-[10px] text-slate-500">
                              {row.registrationNumber?.trim()
                                ? `Reg. ${row.registrationNumber}`
                                : "Registration not recorded"}
                            </p>
                          </Td>
                          <Td>{schedule?.trim() || NOT_RECORDED}</Td>
                          <Td>
                            <span
                              className={cn(
                                "inline-flex rounded-full border px-2 py-0.5 text-[9.5px] font-semibold",
                                availabilityBadgeClass(status),
                              )}
                            >
                              {status}
                            </span>
                          </Td>
                          <Td>{row.employmentType?.trim() || NOT_RECORDED}</Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableShell>
                <PaginationNote shown={rows.length} total={roleStaff.length} />
              </>
            )}
          </div>

          <div className="mt-3">
            <UnavailableNote>
              The current staff feed does not include an employment active/inactive flag. Only the
              recorded availability is shown; no active or inactive status is assumed. Staff actions
              stay in the admin-gated Doctors & staff section.
            </UnavailableNote>
          </div>
        </CommandPanel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *\
 * C. Patient activity
 * ------------------------------------------------------------------ */

type FlatAppointment = {
  _id: string;
  time: string;
  patientName: string;
  donorId: string | null;
  phone: string | null;
  reason: string | null;
  status: string;
  doctorName: string;
  doctorId: string;
};

function flattenBoardAppointments(board: ReceptionBoard): FlatAppointment[] {
  return board.doctors.flatMap((doctor) =>
    doctor.appointments.map((appointment) => ({
      ...appointment,
      doctorName: doctor.fullName,
      doctorId: doctor.doctorId,
    })),
  );
}

function AppointmentDayPanel({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState<"time" | "doctor" | "patient">("time");

  return (
    <div>
      <FilterBar>
        <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-600">
          <span>Date</span>
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value || initialDate)}
            aria-label="Appointment date"
            className={selectClass}
          />
        </label>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search patient, doctor or member ID…"
          label="Search appointments"
        />
        <select
          className={selectClass}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label="Filter appointments by status"
        >
          <option value="all">All statuses</option>
          <option value="booked">Booked / pending</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          className={selectClass}
          value={sort}
          onChange={(event) => setSort(event.target.value as typeof sort)}
          aria-label="Sort appointments"
        >
          <option value="time">Sort: Time</option>
          <option value="doctor">Sort: Doctor</option>
          <option value="patient">Sort: Patient</option>
        </select>
      </FilterBar>
      <div className="mt-3" key={date}>
        <SectionErrorBoundary label="patient-appointments" scope="HospitalCommandCentre">
          <AppointmentDayBoard
            date={date}
            search={search}
            status={status}
            sort={sort}
            initialDate={initialDate}
          />
        </SectionErrorBoundary>
      </div>
    </div>
  );
}

function AppointmentDayBoard({
  date,
  search,
  status,
  sort,
  initialDate,
}: {
  date: string;
  search: string;
  status: string;
  sort: "time" | "doctor" | "patient";
  initialDate: string;
}) {
  const board = useQuery(api.hospitalOps.receptionBoard, { date });

  if (board === undefined) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-6 text-[11px] text-slate-500">
        <Loader2 className="size-4 animate-spin" />
        Loading appointments for {fmtDateYmd(date)}…
      </div>
    );
  }

  const all = flattenBoardAppointments(board);
  const booked = all.filter((row) => row.status === "booked").length;
  const cancelled = all.filter((row) => row.status === "cancelled").length;
  const needle = search.trim().toLowerCase();
  const rows = all
    .filter((row) => status === "all" || row.status === status)
    .filter((row) => {
      if (!needle) return true;
      return [row.patientName, row.doctorName, row.donorId, row.reason, row.phone]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    })
    .sort((a, b) => {
      if (sort === "doctor") return a.doctorName.localeCompare(b.doctorName) || a.time.localeCompare(b.time);
      if (sort === "patient") return a.patientName.localeCompare(b.patientName);
      return a.time.localeCompare(b.time);
    });

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="Appointments" value={formatCount(all.length)} hint={fmtDateYmd(date)} />
        <StatTile label="Pending" value={formatCount(booked)} hint="Status: booked" tone="sky" />
        <StatTile label="Cancelled" value={formatCount(cancelled)} hint="Status: cancelled" tone="amber" />
        <StatTile
          label="Completed"
          value={<MissingValue label="Not recorded" />}
          hint="No completed status is stored"
          tone="muted"
        />
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title={all.length === 0 ? "No appointments for this date" : "No appointments match these filters"}
          description={
            all.length === 0
              ? "Book appointments from the Reception desk in Hospital admin. They will appear here with their saved status."
              : "Change the search text or status filter."
          }
        />
      ) : (
        <>
          <TableShell minWidth={760}>
            <thead>
              <tr>
                <Th>Time</Th>
                <Th>Patient</Th>
                <Th>Doctor</Th>
                <Th>Reason</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id}>
                  <Td className="whitespace-nowrap font-semibold">{row.time}</Td>
                  <Td>
                    <p className="font-semibold text-[#0b1f3a]">{row.patientName}</p>
                    <p className="text-[10px] text-slate-500">
                      {row.donorId ? `Donor ${row.donorId}` : "No member ID"}
                      {row.phone ? ` · ${row.phone}` : ""}
                    </p>
                  </Td>
                  <Td>
                    <p>{row.doctorName}</p>
                    <p className="font-mono text-[10px] text-slate-500">{row.doctorId}</p>
                  </Td>
                  <Td>{row.reason?.trim() || NOT_RECORDED}</Td>
                  <Td>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[9.5px] font-semibold",
                        row.status === "booked"
                          ? "border-sky-200 bg-sky-50 text-sky-800"
                          : "border-rose-200 bg-rose-50 text-rose-800",
                      )}
                    >
                      {row.status === "booked" ? "Pending / booked" : "Cancelled"}
                    </Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <PaginationNote shown={rows.length} total={all.length} />
        </>
      )}
      <p className="mt-2 text-[10px] leading-4 text-slate-500">
        Source: reception board for {date === initialDate ? "today" : fmtDateYmd(date)} (IST). The
        backend stores appointments per date, so only the selected date is loaded.
      </p>
    </>
  );
}

export function PatientActivityDetail({
  admissions,
  todayBoard,
  nowMs,
  onBack,
}: {
  admissions: AdmissionRow[];
  todayBoard: ReceptionBoard;
  nowMs: number;
  onBack: () => void;
}) {
  const [range, setRange] = useState<DateRangeKey>("all");
  const [admissionStatus, setAdmissionStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "name" | "room">("newest");
  const [trendMode, setTrendMode] = useState<TrendMode>("month");
  const [appointmentDate] = useState(istToday(nowMs));

  const metrics = buildPatientMetrics(admissions, range, nowMs);
  const todayAppointments = flattenBoardAppointments(todayBoard);
  const todayBooked = todayAppointments.filter((row) => row.status === "booked").length;
  const todayCancelled = todayAppointments.filter((row) => row.status === "cancelled").length;
  const admittedCount = admissions.filter((row) => row.status === "admitted").length;
  const dischargedCount = admissions.filter((row) => row.status === "discharged").length;

  const needle = search.trim().toLowerCase();
  const admissionRows = filterAdmissionsByRange(admissions, range, nowMs)
    .filter((row) => admissionStatus === "all" || row.status === admissionStatus)
    .filter((row) => {
      if (!needle) return true;
      return [row.patientName, row.donorId, row.roomNumber, row.ward, row.disease, row.doctorName]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    })
    .sort((a, b) => {
      if (sort === "oldest") return a.admittedAt - b.admittedAt;
      if (sort === "name") return a.patientName.localeCompare(b.patientName);
      if (sort === "room") return a.roomNumber.localeCompare(b.roomNumber);
      return b.admittedAt - a.admittedAt;
    });

  const admissionDates = admissions.map((row) => istDate(row.admittedAt));
  const trend = buildTrend(admissionDates, trendMode, nowMs);
  const rangedTotal = filterAdmissionsByRange(admissions, range, nowMs).length;

  return (
    <div className="ll-fade-up">
      <DetailHeader
        title="Patient activity"
        subtitle="Unique patients, admissions and date-specific appointments for this hospital. Unique patients are kept separate from admissions and appointment visits."
        onBack={onBack}
        adminTo="/hospital/admin?tab=admissions"
        adminLabel="Open admission & billing"
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile
          label="New patients"
          value={formatCount(metrics.newPatientsInRange)}
          hint="Unique member IDs admitted in the selected period"
          tone="navy"
        />
        <StatTile
          label="Hospital admissions"
          value={formatCount(metrics.admissionsInRange)}
          hint="Admission records in the selected period"
        />
        <StatTile
          label="Currently admitted"
          value={formatCount(admittedCount)}
          hint="Admission status: admitted"
          tone="sky"
        />
        <StatTile
          label="Appointments today"
          value={formatCount(todayAppointments.length)}
          hint={fmtDateYmd(istToday(nowMs))}
        />
        <StatTile
          label="Pending appointments"
          value={formatCount(todayBooked)}
          hint="Today, status: booked"
          tone="teal"
        />
        <StatTile
          label="Cancelled appointments"
          value={formatCount(todayCancelled)}
          hint="Today, status: cancelled"
          tone="amber"
        />
      </div>

      <div className="mt-3">
        <UnavailableNote tone="amber">
          <span className="font-semibold">Not recorded by the current backend:</span> outpatient
          visits, completed appointments, and admissions created through an appointment. Appointments
          store only book/cancel status and have no link to an admission, so these values are shown
          as not recorded instead of zero.
        </UnavailableNote>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.25fr_1fr]">
        <CommandPanel
          title="Patient admission trend"
          description={`All ${admissions.length} admission record${admissions.length === 1 ? "" : "s"}, grouped by admission date in IST.`}
          action={
            <Segmented
              label="Admission trend period"
              value={trendMode}
              onChange={(value) => setTrendMode(value as TrendMode)}
              options={TREND_MODE_OPTIONS}
            />
          }
        >
          <LineChart
            label={`Admission trend (${TREND_MODE_OPTIONS.find((item) => item.value === trendMode)?.label})`}
            data={trend.map((point) => ({ label: point.label, value: point.value }))}
            formatValue={(value) => formatCount(value)}
            emptyLabel="No admissions recorded yet"
          />
        </CommandPanel>

        <CommandPanel
          title="Admission status distribution"
          description="All admission records for this hospital."
        >
          {admissions.length === 0 ? (
            <EmptyState title="No admission records yet" />
          ) : (
            <DonutChart
              label="Admission status distribution"
              centerValue={formatCount(admissions.length)}
              centerLabel="Admissions"
              segments={[
                { label: "Currently admitted", value: admittedCount, color: "#0369a1" },
                { label: "Discharged", value: dischargedCount, color: "#0d9488" },
              ]}
            />
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <StatTile
              label="Unique admitted patients"
              value={formatCount(metrics.uniqueAdmittedPatientsAllTime)}
              hint="Distinct member IDs across all admissions"
            />
            <StatTile
              label="Total admission records"
              value={formatCount(metrics.totalAdmissions)}
              hint="Each admission is one record"
            />
          </div>
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Admission records"
          description="Search, filter and sort the real admission records saved by this hospital."
        >
          <FilterBar>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search patient, member ID, room, disease…"
              label="Search admissions"
            />
            <select
              className={selectClass}
              value={range}
              onChange={(event) => setRange(event.target.value as DateRangeKey)}
              aria-label="Filter admissions by date range"
            >
              {DATE_RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className={selectClass}
              value={admissionStatus}
              onChange={(event) => setAdmissionStatus(event.target.value)}
              aria-label="Filter admissions by status"
            >
              <option value="all">All statuses</option>
              <option value="admitted">Admitted</option>
              <option value="discharged">Discharged</option>
            </select>
            <select
              className={selectClass}
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              aria-label="Sort admissions"
            >
              <option value="newest">Sort: Newest first</option>
              <option value="oldest">Sort: Oldest first</option>
              <option value="name">Sort: Patient name</option>
              <option value="room">Sort: Room number</option>
            </select>
          </FilterBar>
          <div className="mt-3">
            {admissionRows.length === 0 ? (
              <EmptyState
                title={admissions.length === 0 ? "No admission records yet" : "No admissions match these filters"}
                description={
                  admissions.length === 0
                    ? "Admissions created in Hospital admin → Admission & billing will appear here."
                    : "Change the date range, status or search text."
                }
              />
            ) : (
              <>
                <TableShell minWidth={820}>
                  <thead>
                    <tr>
                      <Th>Patient</Th>
                      <Th>Room / ward</Th>
                      <Th>Disease / doctor</Th>
                      <Th>Admitted</Th>
                      <Th>Discharged</Th>
                      <Th>Status</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {admissionRows.map((row) => (
                      <tr key={row._id}>
                        <Td>
                          <p className="font-semibold text-[#0b1f3a]">{row.patientName}</p>
                          <p className="font-mono text-[10px] text-slate-500">{row.donorId}</p>
                        </Td>
                        <Td>
                          <p>Room {row.roomNumber}</p>
                          <p className="text-[10px] text-slate-500">{row.ward?.trim() || "Ward not recorded"}</p>
                        </Td>
                        <Td>
                          <p>{row.disease}</p>
                          <p className="text-[10px] text-slate-500">
                            {row.doctorName?.trim() || "Doctor not recorded"}
                          </p>
                        </Td>
                        <Td className="whitespace-nowrap">{fmtDateTime(row.admittedAt)}</Td>
                        <Td className="whitespace-nowrap">{fmtDateTime(row.dischargedAt)}</Td>
                        <Td>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[9.5px] font-semibold",
                              row.status === "admitted"
                                ? "border-sky-200 bg-sky-50 text-sky-800"
                                : "border-teal-200 bg-teal-50 text-teal-800",
                            )}
                          >
                            {row.status === "admitted" ? "Admitted" : "Discharged"}
                          </Badge>
                          {row.outcome ? (
                            <p className="mt-1 text-[9.5px] capitalize text-slate-500">{row.outcome}</p>
                          ) : null}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
                <PaginationNote shown={admissionRows.length} total={rangedTotal} />
              </>
            )}
          </div>
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Appointment records"
          description="Appointments from the reception board for one selected date. Completed appointments are not stored; only booked and cancelled statuses exist."
          action={<AdminLink to="/hospital/admin?tab=reception">Open reception desk</AdminLink>}
        >
          <AppointmentDayPanel initialDate={appointmentDate} />
          <div className="mt-3">
            <UnavailableNote>
              Appointment history across multiple dates is not returned by the current backend. Use
              the date picker to load another day's real reception board. No cross-date appointment
              trend is drawn.
            </UnavailableNote>
          </div>
        </CommandPanel>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <StatTile
          label="Admissions through appointments"
          value={<MissingValue label="Not tracked" />}
          hint="No appointment-to-admission link is stored"
          tone="muted"
        />
        <StatTile
          label="Outpatient visits"
          value={<MissingValue label="Not recorded" />}
          hint="No outpatient visit register is stored"
          tone="muted"
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *\
 * D. Patient billing
 * ------------------------------------------------------------------ */

function billStatusClass(status: string) {
  if (status === "paid") return "border-teal-200 bg-teal-50 text-teal-800";
  if (status === "partial") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-rose-200 bg-rose-50 text-rose-800";
}

function billStatusLabel(status: string) {
  if (status === "paid") return "Paid";
  if (status === "partial") return "Partially paid";
  return "Unpaid";
}

export function BillingDetail({
  bills,
  nowMs,
  onBack,
}: {
  bills: BillRow[];
  nowMs: number;
  onBack: () => void;
}) {
  const [range, setRange] = useState<DateRangeKey>("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "total" | "outstanding">("newest");
  const [trendMode, setTrendMode] = useState<TrendMode>("month");
  const [openBillId, setOpenBillId] = useState<string | null>(null);

  const metrics = buildBillingMetrics(bills, range, nowMs);
  const needle = search.trim().toLowerCase();
  const rows = bills
    .filter((bill) => isBillInRange(bill, range, nowMs))
    .filter((bill) => status === "all" || bill.status === status)
    .filter((bill) => {
      if (!needle) return true;
      return [bill.billNumber, bill.patientName, bill.donorId]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    })
    .sort((a, b) => {
      if (sort === "oldest") return a.createdAt - b.createdAt;
      if (sort === "total") return b.total - a.total;
      if (sort === "outstanding") return b.remaining - a.remaining;
      return b.createdAt - a.createdAt;
    });
  const openBill = bills.find((bill) => String(bill._id) === openBillId) ?? null;
  const collectionDates = billPaymentDates(bills, range, nowMs);
  const collectionTrend = buildTrend(collectionDates, trendMode, nowMs);

  return (
    <div className="ll-fade-up">
      <DetailHeader
        title="Patient billing"
        subtitle="Invoices, collections and outstanding balances from this hospital's billing records. Only hospital admin sessions can load this view."
        onBack={onBack}
        adminTo="/hospital/admin?tab=admissions"
        adminLabel="Open admission & billing"
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile
          label="Total billing"
          value={formatRupees(metrics.totalBilled)}
          hint={`${metrics.billCount} bill${metrics.billCount === 1 ? "" : "s"} in range`}
          tone="navy"
        />
        <StatTile
          label="Collected"
          value={formatRupees(metrics.collected)}
          hint={`${formatPercent(metrics.collectionRate)} of billed`}
          tone="teal"
        />
        <StatTile
          label="Outstanding"
          value={formatRupees(metrics.outstanding)}
          hint="Remaining on unpaid and partial bills"
          tone="amber"
        />
        <StatTile
          label="Partially paid"
          value={formatCount(metrics.partialBills)}
          hint="Bills with some payment received"
        />
        <StatTile
          label="Pending bills"
          value={formatCount(metrics.pendingBills)}
          hint="Unpaid + partially paid bills"
        />
        <StatTile
          label="Refunds"
          value={<MissingValue label="Not supported" />}
          hint="No refund workflow is stored"
          tone="muted"
        />
      </div>

      {metrics.overpaid > 0 ? (
        <div className="mt-3">
          <UnavailableNote tone="amber">
            Overpayments recorded on bills: {formatRupees(metrics.overpaid)}. The backend records the
            excess amount but does not store a refund status or refund history.
          </UnavailableNote>
        </div>
      ) : null}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <CommandPanel
          title="Collection trend"
          description={`Payments received for bills in the selected date range, grouped by payment date in IST.`}
          action={
            <Segmented
              label="Collection trend period"
              value={trendMode}
              onChange={(value) => setTrendMode(value as TrendMode)}
              options={TREND_MODE_OPTIONS}
            />
          }
        >
          <LineChart
            label="Collections trend"
            data={collectionTrend.map((point) => ({ label: point.label, value: point.value }))}
            formatValue={(value) => formatRupees(value)}
            emptyLabel="No payments recorded in this range"
          />
        </CommandPanel>

        <CommandPanel title="Bills by payment status" description="Selected date range.">
          {metrics.billCount === 0 ? (
            <EmptyState title="No bills in this date range" />
          ) : (
            <DonutChart
              label="Bills by payment status"
              centerValue={formatCount(metrics.billCount)}
              centerLabel="Bills"
              segments={[
                { label: "Paid", value: metrics.paidBills, color: "#0d9488" },
                { label: "Partially paid", value: metrics.partialBills, color: "#d97706" },
                { label: "Unpaid", value: metrics.unpaidBills, color: "#e11d48" },
              ]}
            />
          )}
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Collections by payment method"
          description="Sum of payments recorded against bills in the selected date range."
        >
          <BarChart
            label="Collections by payment method"
            data={metrics.collectionsByMethod.map((row) => ({ label: row.label, value: row.value }))}
            formatValue={(value) => formatRupees(value)}
            emptyLabel="No payments recorded in this range"
            height={130}
          />
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Billing records"
          description="Search by invoice, patient or member ID; filter by status and date range; open a bill for items and payment history."
        >
          <FilterBar>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search invoice, patient or member ID…"
              label="Search billing records"
            />
            <select
              className={selectClass}
              value={range}
              onChange={(event) => setRange(event.target.value as DateRangeKey)}
              aria-label="Filter bills by date range"
            >
              {DATE_RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className={selectClass}
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter bills by payment status"
            >
              <option value="all">All statuses</option>
              <option value="paid">Paid</option>
              <option value="partial">Partially paid</option>
              <option value="unpaid">Unpaid</option>
            </select>
            <select
              className={selectClass}
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              aria-label="Sort bills"
            >
              <option value="newest">Sort: Newest first</option>
              <option value="oldest">Sort: Oldest first</option>
              <option value="total">Sort: Total billed</option>
              <option value="outstanding">Sort: Outstanding balance</option>
            </select>
          </FilterBar>

          <div className="mt-3">
            {rows.length === 0 ? (
              <EmptyState
                title={bills.length === 0 ? "No bills recorded yet" : "No bills match these filters"}
                description={
                  bills.length === 0
                    ? "Bills created in Hospital admin → Admission & billing appear here with their real payments."
                    : "Change the date range, payment status or search text."
                }
              />
            ) : (
              <>
                <TableShell minWidth={820}>
                  <thead>
                    <tr>
                      <Th>Invoice / patient</Th>
                      <Th>Date</Th>
                      <Th right>Total</Th>
                      <Th right>Collected</Th>
                      <Th right>Outstanding</Th>
                      <Th>Status</Th>
                      <Th>Details</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((bill) => {
                      const open = String(bill._id) === openBillId;
                      return (
                        <tr key={bill._id}>
                          <Td>
                            <p className="font-semibold text-[#0b1f3a]">{bill.billNumber}</p>
                            <p className="text-[10px] text-slate-500">
                              {bill.patientName} · {bill.donorId}
                            </p>
                          </Td>
                          <Td className="whitespace-nowrap">{fmtDateTime(bill.createdAt)}</Td>
                          <Td right>{formatRupees(bill.total)}</Td>
                          <Td right>{formatRupees(bill.paidTotal)}</Td>
                          <Td right>{formatRupees(Math.max(0, bill.remaining))}</Td>
                          <Td>
                            <Badge
                              variant="outline"
                              className={cn("text-[9.5px] font-semibold", billStatusClass(bill.status))}
                            >
                              {billStatusLabel(bill.status)}
                            </Badge>
                          </Td>
                          <Td>
                            <button
                              type="button"
                              aria-expanded={open}
                              onClick={() => setOpenBillId(open ? null : String(bill._id))}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-sky-800 transition-colors hover:border-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                            >
                              {open ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                              {open ? "Hide" : "View"}
                            </button>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableShell>
                <PaginationNote
                  shown={rows.length}
                  total={bills.filter((bill) => isBillInRange(bill, range, nowMs)).length}
                />
              </>
            )}
          </div>
        </CommandPanel>
      </div>

      {openBill ? (
        <div className="mt-3">
          <CommandPanel
            title={`Invoice ${openBill.billNumber}`}
            description={`${openBill.patientName} · ${openBill.donorId}`}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-[10.5px]"
                onClick={() => setOpenBillId(null)}
              >
                Close
              </Button>
            }
          >
            <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
              <div className="min-w-0">
                <h3 className="text-[11.5px] font-bold text-[#0b1f3a]">Invoice items</h3>
                <div className="mt-2">
                  <TableShell minWidth={480}>
                    <thead>
                      <tr>
                        <Th>Service</Th>
                        <Th right>Qty</Th>
                        <Th right>Rate</Th>
                        <Th right>Amount</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {openBill.items.map((item, index) => (
                        <tr key={`${item.service}-${index}`}>
                          <Td>{item.service}</Td>
                          <Td right>{item.quantity}</Td>
                          <Td right>{formatRupees(item.rate)}</Td>
                          <Td right>{formatRupees(item.amount)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableShell>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] sm:grid-cols-3">
                  {[
                    ["Subtotal", formatRupees(openBill.subtotal)],
                    ["Discount", formatRupees(openBill.discount)],
                    [`Tax (${openBill.taxPercent}%)`, formatRupees(openBill.tax)],
                    ["Adjustment", formatRupees(openBill.adjustment ?? 0)],
                    ["Payable total", formatRupees(openBill.total)],
                    ["Collected", formatRupees(openBill.paidTotal)],
                    ["Outstanding", formatRupees(Math.max(0, openBill.remaining))],
                    ["Created", fmtDateTime(openBill.createdAt)],
                    ["Linked admission", openBill.admissionId ? "Yes" : "Not linked"],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-[9.5px] uppercase tracking-[0.06em] text-slate-500">{label}</dt>
                      <dd className="truncate font-semibold text-[#0b1f3a]">{value}</dd>
                    </div>
                  ))}
                </dl>
                {openBill.notes ? (
                  <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[10.5px] text-slate-600">
                    Note: {openBill.notes}
                  </p>
                ) : null}
              </div>

              <div className="min-w-0">
                <h3 className="text-[11.5px] font-bold text-[#0b1f3a]">Payment history</h3>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {openBill.payments.length} payment{openBill.payments.length === 1 ? "" : "s"} recorded.
                </p>
                <div className="mt-2 space-y-2">
                  {openBill.payments.length === 0 ? (
                    <EmptyState title="No payments recorded for this bill" />
                  ) : (
                    openBill.payments.map((payment) => (
                      <div
                        key={payment._id}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-[10.5px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#0b1f3a]">{formatRupees(payment.amount)}</span>
                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[9.5px] font-semibold text-slate-600">
                            {payment.methodLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-500">
                          {fmtDateTime(payment.createdAt)} · {payment.paidByName}
                          {payment.payerRelationLabel ? ` (${payment.payerRelationLabel})` : ""}
                        </p>
                        {payment.note ? <p className="mt-1 text-slate-500">Note: {payment.note}</p> : null}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </CommandPanel>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ *\
 * E. Hospital equipment
 * ------------------------------------------------------------------ */

export function EquipmentDetail({
  equipment,
  nowMs,
  onBack,
}: {
  equipment: EquipmentRow[];
  nowMs: number;
  onBack: () => void;
}) {
  const [search, setSearch] = useState("");
  const [range, setRange] = useState<DateRangeKey>("all");
  const [sort, setSort] = useState<"recent" | "name" | "quantity" | "cost">("recent");
  const metrics = buildEquipmentMetrics(equipment);
  const needle = search.trim().toLowerCase();
  const rows = filterRowsByDateRange(equipment, (row) => row.purchasedAt, range, nowMs)
    .filter((row) => {
      if (!needle) return true;
      return [row.name, row.vendor, row.notes, row.purchasedAt]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    })
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "quantity") return b.quantity - a.quantity;
      if (sort === "cost") return b.cost - a.cost;
      return b.purchasedAt.localeCompare(a.purchasedAt);
    });

  return (
    <div className="ll-fade-up">
      <DetailHeader
        title="Hospital equipment"
        subtitle="Only the equipment fields actually saved on your hospital's records are shown: name, quantity, cost, purchase date, vendor and notes."
        onBack={onBack}
        adminTo="/hospital/admin?tab=records"
        adminLabel="Open equipment & records"
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
        <StatTile
          label="Registered units"
          value={formatCount(metrics.units)}
          hint={`${metrics.itemRecords} item record${metrics.itemRecords === 1 ? "" : "s"}`}
          tone="navy"
        />
        <StatTile
          label="Purchase value"
          value={formatRupees(metrics.purchaseValue)}
          hint="Sum of recorded equipment cost"
          tone="sky"
        />
        <StatTile
          label="Operational"
          value={<MissingValue />}
          hint="Operational status is not stored"
          tone="muted"
        />
        <StatTile
          label="Under maintenance"
          value={<MissingValue />}
          hint="Maintenance status is not stored"
          tone="muted"
        />
        <StatTile
          label="Out of service"
          value={<MissingValue />}
          hint="Unavailable status is not stored"
          tone="muted"
        />
        <StatTile
          label="Servicing due"
          value={<MissingValue />}
          hint="Next service date is not stored"
          tone="muted"
        />
        <StatTile
          label="Item records"
          value={formatCount(metrics.itemRecords)}
          hint="Rows saved in equipment records"
        />
      </div>

      <div className="mt-3">
        <UnavailableNote tone="amber">
          The equipment record stores no equipment ID, category, department/location, operational
          status, warranty, maintenance history, next service date or inspection alerts. Those
          fields are shown as not recorded; no equipment, service history or alert is invented.
        </UnavailableNote>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Registered equipment units by item"
          description="Sum of recorded quantities. Items with no quantity are not shown as zero alerts or statuses."
        >
          <BarChart
            label="Equipment units by item"
            data={[...equipment]
              .sort((a, b) => b.quantity - a.quantity)
              .slice(0, 8)
              .map((row) => ({ label: row.name, value: row.quantity }))}
            formatValue={(value) => formatCount(value)}
            emptyLabel="No equipment records yet"
            height={140}
          />
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Equipment records"
          description="Search and sort the stored fields. Status, warranty and service details are not part of the current record."
        >
          <FilterBar>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search equipment, vendor or notes…"
              label="Search equipment"
            />
            <select
              className={selectClass}
              value={range}
              onChange={(event) => setRange(event.target.value as DateRangeKey)}
              aria-label="Filter equipment by purchase date"
            >
              {DATE_RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className={selectClass}
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              aria-label="Sort equipment"
            >
              <option value="recent">Sort: Newest purchase</option>
              <option value="name">Sort: Name</option>
              <option value="quantity">Sort: Quantity</option>
              <option value="cost">Sort: Cost</option>
            </select>
          </FilterBar>

          <div className="mt-3">
            {rows.length === 0 ? (
              <EmptyState
                title={
                  equipment.length === 0
                    ? "No equipment records yet"
                    : "No equipment matches these filters"
                }
                description={
                  equipment.length === 0
                    ? "Equipment added in Hospital admin → Equipment & records will appear here with its real stored fields."
                    : "Change the purchase date range or search text."
                }
              />
            ) : (
              <>
                <TableShell minWidth={920}>
                  <thead>
                    <tr>
                      <Th>Equipment</Th>
                      <Th>Category / ID</Th>
                      <Th>Department / location</Th>
                      <Th right>Qty</Th>
                      <Th>Purchased</Th>
                      <Th right>Cost</Th>
                      <Th>Vendor</Th>
                      <Th>Warranty / next service</Th>
                      <Th>Status</Th>
                      <Th>Notes</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row._id}>
                        <Td className="font-semibold text-[#0b1f3a]">{row.name}</Td>
                        <Td><MissingValue label="Not recorded" /></Td>
                        <Td><MissingValue label="Not recorded" /></Td>
                        <Td right>{formatCount(row.quantity)}</Td>
                        <Td className="whitespace-nowrap">{fmtDateYmd(row.purchasedAt)}</Td>
                        <Td right>{formatRupees(row.cost)}</Td>
                        <Td>{row.vendor?.trim() || NOT_RECORDED}</Td>
                        <Td><MissingValue label="Not recorded" /></Td>
                        <Td><MissingValue label="Not recorded" /></Td>
                        <Td className="max-w-[220px] text-[10.5px] text-slate-500">
                          {row.notes?.trim() || "—"}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
                <PaginationNote
                  shown={rows.length}
                  total={filterRowsByDateRange(equipment, (row) => row.purchasedAt, range, nowMs).length}
                />
              </>
            )}
          </div>
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel title="Maintenance history and alerts" description="Not available in the current backend.">
          <UnavailableNote>
            Maintenance history, warranty information, next service dates and maintenance alerts are
            not stored for hospital equipment yet. No maintenance record or alert is generated.
          </UnavailableNote>
        </CommandPanel>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *\
 * F. Salary payments
 * ------------------------------------------------------------------ */

export function SalaryDetail({
  staff,
  payments,
  schedule,
  nowMs,
  onBack,
}: {
  staff: StaffRow[];
  payments: SalaryPaymentRow[];
  schedule: PayrollSchedule;
  nowMs: number;
  onBack: () => void;
}) {
  const [month, setMonth] = useState(istMonth(nowMs));
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"name" | "status" | "net">("name");

  const metrics = buildSalaryMetrics(staff, payments, month);
  const paidProfileIds = new Set(metrics.paidThisMonth.map((payment) => String(payment.staffProfileId)));
  const roster = [
    ...metrics.paidThisMonth.map((payment) => ({
      key: `paid-${payment._id}`,
      staffId: payment.staffId,
      staffName: payment.staffName,
      staffRole: payment.staffRole,
      annualSalary: payment.annualSalary,
      payment,
    })),
    ...staff
      .filter((member) => (member.annualSalary ?? 0) > 0 && !paidProfileIds.has(String(member._id)))
      .map((member) => ({
        key: `pending-${member._id}`,
        staffId: member.doctorId,
        staffName: member.fullName,
        staffRole: member.staffRole ?? "doctor",
        annualSalary: member.annualSalary ?? 0,
        payment: null,
      })),
  ].filter((row) => {
    if (status === "paid" && !row.payment) return false;
    if (status === "pending" && row.payment) return false;
    if (!search.trim()) return true;
    const needle = search.trim().toLowerCase();
    return [row.staffName, row.staffId, row.staffRole]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle));
  }).sort((a, b) => {
    if (sort === "status") return Number(Boolean(a.payment)) - Number(Boolean(b.payment));
    if (sort === "net") return (b.payment?.net ?? 0) - (a.payment?.net ?? 0);
    return a.staffName.localeCompare(b.staffName);
  });

  const paymentTrend = buildSalaryPaymentTrend(payments, nowMs);
  const hasAnySalaryData = metrics.eligibleCount > 0 || metrics.paidCount > 0 || payments.length > 0;
  const totalPayrollValue =
    metrics.totalPayroll != null
      ? formatRupees(metrics.totalPayroll)
      : hasAnySalaryData
        ? "Awaiting Payroll"
        : "—";
  const outstandingValue =
    metrics.outstanding != null
      ? formatRupees(metrics.outstanding)
      : hasAnySalaryData
        ? "Awaiting Payroll"
        : "—";

  return (
    <div className="ll-fade-up">
      <DetailHeader
        title="Legacy salary records"
        subtitle="Existing salary ledger entries saved by this hospital. They are not verified payments. This dashboard does not process payments and is ready for the upcoming LifeLink Payroll integration."
        onBack={onBack}
        adminTo="/hospital/admin?tab=payroll"
        adminLabel="Open salary & payroll"
      />

      <div className="mb-3">
        <UnavailableNote tone="amber">
          <span className="font-semibold">LifeLink Payroll integration is pending.</span> Figures
          below come only from existing staff salary settings and legacy salary records saved by
          this hospital. They are not proof of payment. Failed payments, transaction references and
          weekly/daily payroll runs are not stored, so they are shown as not tracked. No payment is
          processed from this page.
        </UnavailableNote>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile
          label="Staff eligible"
          value={formatCount(metrics.eligibleCount)}
          hint={`${metrics.missingSalaryCount} staff without a saved annual salary`}
          tone="navy"
        />
        <StatTile
          label="Legacy records"
          value={formatCount(metrics.paidCount)}
          hint={`Legacy records for ${month} · not verified`}
          tone="amber"
        />
        <StatTile
          label="Pending payments"
          value={formatCount(metrics.pendingCount)}
          hint="Eligible staff with no payment recorded for this month"
          tone="amber"
        />
        <StatTile
          label="Failed payments"
          value={<MissingValue label="Not tracked" />}
          hint="Only legacy records are stored"
          tone="muted"
        />
        <StatTile
          label="Total payroll"
          value={totalPayrollValue}
          hint={
            metrics.totalPayroll != null
              ? `Net recorded for ${month}`
              : "Complete pending salaries first; payroll integration pending"
          }
        />
        <StatTile
          label="Outstanding payroll"
          value={outstandingValue}
          hint={
            metrics.outstanding != null
              ? "All eligible staff have a legacy record for this month"
              : "Pending net salaries are not calculated here"
          }
        />
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Payroll period"
          description="Choose the month and see who has a recorded salary payment and who does not."
          action={
            <label className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-600">
              <span>Month</span>
              <input
                type="month"
                value={month}
                onChange={(event) => setMonth(event.target.value || istMonth(nowMs))}
                aria-label="Payroll month"
                className={selectClass}
              />
            </label>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[10.5px] leading-4 text-slate-600">
              <p className="font-bold text-[#0b1f3a]">Legacy recorded net · {month}</p>
              <p className="mt-1 font-display text-[22px] font-extrabold tabular-nums text-[#0b1f3a]">
                {formatRupees(metrics.paidAmount)}
              </p>
              <p className="mt-1">
                From {metrics.paidCount} legacy record{metrics.paidCount === 1 ? "" : "s"} in the
                existing salary ledger. Payment is not verified.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[10.5px] leading-4 text-slate-600">
              <p className="font-bold text-[#0b1f3a]">Legacy auto-debit schedule (disabled)</p>
              {schedule.enabled && schedule.dayOfMonth && schedule.time ? (
                <p className="mt-1">
                  Saved for day {schedule.dayOfMonth} at {schedule.time} (IST), but automatic
                  salary payment is disabled.
                  {schedule.lastRunMonth ? ` Last legacy run month: ${schedule.lastRunMonth}.` : " No run recorded."}
                </p>
              ) : (
                <p className="mt-1">
                  No enabled auto-debit schedule is saved for this hospital. Schedule settings stay
                  in Hospital admin → Salary & payroll.
                </p>
              )}
            </div>
          </div>
        </CommandPanel>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.25fr_1fr]">
        <CommandPanel
          title="Legacy salary records by month"
          description="Net amount of legacy salary records already saved, last 6 months."
        >
          <BarChart
            label="Legacy net salary records by month"
            data={paymentTrend.map((point) => ({ label: point.label, value: point.value }))}
            formatValue={(value) => formatRupees(value)}
            emptyLabel="No salary payments recorded yet"
            height={150}
            colors={["#0d9488"]}
          />
        </CommandPanel>
        <CommandPanel title="This month's payment status" description={`Eligible staff and recorded payments for ${month}.`}>
          {!hasAnySalaryData ? (
            <EmptyState
              title="No legacy salary records yet"
              description="Add annual salaries to staff in Hospital admin → Doctors & staff. Eligible staff will appear here as pending until a payment is recorded."
            />
          ) : (
            <DonutChart
              label={`Salary payment status for ${month}`}
              centerValue={`${metrics.paidCount}/${metrics.eligibleCount}`}
              centerLabel="Recorded / eligible"
              segments={[
                { label: "Legacy recorded", value: metrics.paidCount, color: "#d97706" },
                { label: "No payment recorded", value: metrics.pendingCount, color: "#d97706" },
              ]}
            />
          )}
          <p className="mt-3 text-[10px] leading-4 text-slate-500">
            Failed payments are not part of this chart because the backend stores only legacy
            salary rows and no verified payment results.
          </p>
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title={`Legacy salary records · ${month}`}
          description="Legacy rows show the saved split, not a verified payment. Staff without a legacy record show 'Awaiting Payroll' instead of estimated gross or net values."
        >
          <FilterBar>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search staff name, ID or role…"
              label="Search salary records"
            />
            <select
              className={selectClass}
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter salary records by status"
            >
              <option value="all">All staff</option>
              <option value="paid">Legacy recorded</option>
              <option value="pending">No payment recorded</option>
            </select>
            <select
              className={selectClass}
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              aria-label="Sort salary records"
            >
              <option value="name">Sort: Staff name</option>
              <option value="status">Sort: Payment status</option>
              <option value="net">Sort: Legacy net</option>
            </select>
          </FilterBar>
          <div className="mt-3">
            {roster.length === 0 ? (
              <EmptyState
                title={
                  hasAnySalaryData
                    ? "No salary records match these filters"
                    : "No eligible staff or salary payments recorded yet"
                }
                description={
                  hasAnySalaryData
                    ? "Change the search text or status filter, or choose another month."
                    : "Staff become eligible when an annual salary is saved. Legacy salary records already saved will appear here for their month."
                }
              />
            ) : (
              <>
                <TableShell minWidth={1060}>
                  <thead>
                    <tr>
                      <Th>Staff</Th>
                      <Th right>Gross</Th>
                      <Th right>Deductions</Th>
                      <Th right>Legacy net</Th>
                      <Th>Frequency</Th>
                      <Th>Method</Th>
                      <Th>Status</Th>
                      <Th>Reference</Th>
                      <Th>Recorded at</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((row) => (
                      <tr key={row.key}>
                        <Td>
                          <p className="font-semibold text-[#0b1f3a]">{row.staffName}</p>
                          <p className="font-mono text-[10px] text-slate-500">{row.staffId}</p>
                          <p className="text-[10px] capitalize text-slate-500">
                            {row.staffRole.replace(/_/g, " ")} · Annual salary {formatRupees(row.annualSalary)}
                          </p>
                        </Td>
                        {row.payment ? (
                          <>
                            <Td right>{formatRupees(row.payment.gross)}</Td>
                            <Td right>{formatRupees(deductionsOf(row.payment))}</Td>
                            <Td right className="font-semibold text-[#0b1f3a]">{formatRupees(row.payment.net)}</Td>
                            <Td>Monthly</Td>
                            <Td>Legacy ledger</Td>
                            <Td>
                              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[9.5px] font-semibold text-amber-800">
                                Legacy · unverified
                              </Badge>
                            </Td>
                            <Td><MissingValue label="Not stored" /></Td>
                            <Td className="whitespace-nowrap">{fmtDateTime(row.payment.paidAt)}</Td>
                          </>
                        ) : (
                          <>
                            <Td right><MissingValue label="Awaiting Payroll" /></Td>
                            <Td right><MissingValue label="Awaiting Payroll" /></Td>
                            <Td right><MissingValue label="Awaiting Payroll" /></Td>
                            <Td><MissingValue label="Awaiting Payroll" /></Td>
                            <Td><MissingValue label="Awaiting Payroll" /></Td>
                            <Td>
                              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[9.5px] font-semibold text-amber-800">
                                No payment recorded
                              </Badge>
                            </Td>
                            <Td><MissingValue label="Awaiting Payroll" /></Td>
                            <Td>—</Td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
                <PaginationNote shown={roster.length} total={metrics.paidCount + metrics.pendingCount} />
              </>
            )}
          </div>
        </CommandPanel>
      </div>

      <div className="mt-3">
        <CommandPanel
          title="Legacy salary history"
          description="Every legacy salary record saved for this hospital, newest first. These are not verified payments."
        >
          {payments.length === 0 ? (
            <EmptyState
              title="No legacy salary records yet"
              description="Legacy records may appear here. Verified payment history will populate from LifeLink Payroll once the integration is available."
            />
          ) : (
            <>
              <TableShell minWidth={860}>
                <thead>
                  <tr>
                    <Th>Month</Th>
                    <Th>Staff</Th>
                    <Th right>Gross</Th>
                    <Th right>Deductions</Th>
                    <Th right>Legacy net</Th>
                    <Th>Method</Th>
                    <Th>Status</Th>
                    <Th>Recorded at</Th>
                  </tr>
                </thead>
                <tbody>
                  {[...payments]
                    .sort((a, b) => b.paidAt - a.paidAt)
                    .slice(0, 60)
                    .map((payment) => (
                      <tr key={payment._id}>
                        <Td className="font-mono">{payment.month}</Td>
                        <Td>
                          <p className="font-semibold text-[#0b1f3a]">{payment.staffName}</p>
                          <p className="font-mono text-[10px] text-slate-500">{payment.staffId}</p>
                        </Td>
                        <Td right>{formatRupees(payment.gross)}</Td>
                        <Td right>{formatRupees(deductionsOf(payment))}</Td>
                        <Td right className="font-semibold text-[#0b1f3a]">{formatRupees(payment.net)}</Td>
                        <Td>Legacy ledger</Td>
                        <Td>
                          <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[9.5px] font-semibold text-amber-800">
                            Legacy · unverified
                          </Badge>
                        </Td>
                        <Td className="whitespace-nowrap">{fmtDateTime(payment.paidAt)}</Td>
                      </tr>
                    ))}
                </tbody>
              </TableShell>
              <PaginationNote shown={Math.min(60, payments.length)} total={payments.length} />
            </>
          )}
        </CommandPanel>
      </div>
    </div>
  );
}
