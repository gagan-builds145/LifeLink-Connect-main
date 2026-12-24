import { api } from "@/convex/_generated/api";
import { HospitalAdminGate, type HospitalAdminStatus } from "@/components/hospital/HospitalAdminGate";
import {
  BillingDetail,
  BedsDetail,
  EquipmentDetail,
  PatientActivityDetail,
  SalaryDetail,
  StaffDetail,
  type OverviewData,
  type ReceptionBoard,
} from "@/components/hospital/command/CommandDetailViews";
import {
  BarChart,
  EmptyState,
  ProgressBar,
  UnavailableNote,
} from "@/components/hospital/command/CommandUi";
import { HospitalLoadingScreen } from "@/components/hospital/command/HospitalLoadingScreen";
import { LifeLinkMark } from "@/components/lifelink/Logo";
import { LogoutDialog } from "@/components/lifelink/LogoutConfirmation";
import { SectionErrorBoundary } from "@/components/lifelink/SectionErrorBoundary";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLogoutConfirmation } from "@/hooks/use-logout-confirmation";
import {
  appointmentMetrics,
  buildBedMetrics,
  buildBillingMetrics,
  buildEquipmentMetrics,
  buildPatientMetrics,
  buildSalaryMetrics,
  countMedicalStaff,
  formatCount,
  formatPercent,
  istMonth,
  istToday,
} from "@/lib/hospitalCommandMetrics";
import { formatRupees } from "@/lib/payroll";
import { cn } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useQuery } from "convex/react";
import {
  Activity,
  ArrowRight,
  BedDouble,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FileText,
  HeartPulse,
  Hospital,
  LayoutDashboard,
  Loader2,
  LogOut,
  Settings,
  ShieldCheck,
  Stethoscope,
  UserRound,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { HospitalProfileSection } from "./HospitalProfileSection";

type ViewKey =
  | "overview"
  | "beds"
  | "staff"
  | "patients"
  | "billing"
  | "equipment"
  | "salary"
  | "profile";

type MeData = NonNullable<FunctionReturnType<typeof api.profiles.me>>;

function HospitalLogo({
  url,
  name,
  className,
}: {
  url?: string | null;
  name: string;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = Boolean(url) && failedUrl === url;

  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "H";

  if (url && !failed) {
    return (
      <img
        src={url}
        alt={`${name} logo`}
        onError={() => setFailedUrl(url ?? null)}
        className={cn(
          "shrink-0 rounded-xl border border-slate-200 bg-white object-cover shadow-sm",
          className ?? "size-9",
        )}
      />
    );
  }

  return (
    <span
      aria-label={`${name} logo placeholder`}
      role="img"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0b2b4a] via-sky-700 to-teal-600 font-display font-extrabold text-white shadow-sm",
        className ?? "size-9",
      )}
    >
      <span className="text-[12px] leading-none tracking-tight">{initials}</span>
    </span>
  );
}

function CommandHeader({
  hospitalName,
  photoUrl,
  me,
  onHome,
  onSignOut,
}: {
  hospitalName: string;
  photoUrl: string | null;
  me: MeData;
  onHome: () => void;
  onSignOut: () => void;
}) {
  const userName = me.user.name?.trim() || "Hospital account";
  const userEmail = me.user.email?.trim() || "No email on account";

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-[1500px] items-center gap-2 px-3 sm:gap-4 sm:px-5">
        <Link
          to="/hospital/command-center"
          onClick={onHome}
          aria-label="LifeLink Hospital Command Centre home"
          className="flex min-w-0 shrink-0 items-center gap-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-sky-100 bg-sky-50/70">
            <LifeLinkMark className="size-7" />
          </span>
          <span className="leading-none">
            <span className="block font-display text-[18px] font-extrabold tracking-tight text-[#0b1f3a] sm:text-[19px]">
              Life<span className="text-sky-700">Link</span>
            </span>
            <span className="mt-1 hidden text-[8.5px] font-bold uppercase tracking-[0.16em] text-slate-400 sm:block">
              Hospital Command Centre
            </span>
          </span>
        </Link>

        <div className="ml-auto flex min-w-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.09em] text-teal-800 lg:inline-flex">
            <ShieldCheck className="size-3" />
            Organisation data
          </span>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Hospital account and profile menu for ${hospitalName}`}
                className="flex min-w-0 max-w-[calc(100vw-150px)] items-center gap-2 rounded-xl border border-slate-200 bg-white py-1.5 pl-1.5 pr-2 text-left transition-colors hover:border-sky-300 hover:bg-sky-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:max-w-[300px]"
              >
                <HospitalLogo url={photoUrl} name={hospitalName} className="size-8 rounded-lg" />
                <span className="hidden min-w-0 sm:block">
                  <span className="block max-w-[190px] truncate text-[11px] font-bold leading-tight text-[#0b1f3a]">
                    {hospitalName}
                  </span>
                  <span className="mt-0.5 block text-[9px] text-slate-500">
                    Hospital admin · {userName}
                  </span>
                </span>
                <span className="min-w-0 sm:hidden">
                  <span className="line-clamp-2 max-w-[140px] break-words text-[9.5px] font-bold leading-[11px] text-[#0b1f3a]">
                    {hospitalName}
                  </span>
                </span>
                <ChevronDown className="size-3.5 shrink-0 text-slate-400" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="space-y-0.5">
                <span className="block truncate text-[11.5px] font-bold text-[#0b1f3a]">
                  {hospitalName}
                </span>
                <span className="block truncate text-[10px] font-normal text-slate-500">
                  {userEmail}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-[11px]" onSelect={onHome}>
                <LayoutDashboard className="size-3.5" />
                Command Centre overview
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="text-[11px]">
                <Link to="/hospital/command-center?view=profile">
                  <Hospital className="size-3.5" />
                  Hospital profile & logo
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="text-[11px]">
                <Link to="/hospital/admin">
                  <Settings className="size-3.5" />
                  Hospital admin operations
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-[11px] text-rose-700 focus:text-rose-800"
                onSelect={onSignOut}
              >
                <LogOut className="size-3.5" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

function DataLoadingState() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-slate-200 bg-white p-5"
    >
      <div className="flex items-center gap-2 text-[12px] font-semibold text-[#0b1f3a]">
        <Loader2 className="size-4 animate-spin text-sky-700" />
        Loading your hospital records…
      </div>
      <p className="mt-1 text-[10.5px] text-slate-500">
        Beds, medical staff, patient activity, billing, equipment and salary records are being
        retrieved for this hospital only.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-slate-50"
          />
        ))}
      </div>
    </div>
  );
}

function CardShell({
  code,
  title,
  description,
  icon: Icon,
  onClick,
  badge,
  children,
}: {
  code: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open ${title} detailed view`}
      className="group flex h-full w-full min-w-0 flex-col rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-[0_18px_45px_-38px_rgba(15,42,74,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-[0_24px_55px_-34px_rgba(3,105,161,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 sm:p-5"
    >
      <span className="flex w-full items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 transition-colors group-hover:bg-sky-100">
            <Icon className="size-4.5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
              {code}
            </span>
            <span className="mt-0.5 block font-display text-[15px] font-extrabold leading-tight text-[#0b1f3a]">
              {title}
            </span>
          </span>
        </span>
        {badge ?? (
          <ChevronRight className="mt-1 size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-sky-700" />
        )}
      </span>
      <span className="mt-1.5 block text-[10.5px] leading-4 text-slate-500">{description}</span>
      <span className="mt-3 block w-full min-w-0 flex-1">{children}</span>
      <span className="mt-3 flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-[0.09em] text-sky-700">
        View detailed report
        <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}

function Overview({
  me,
  overview,
  staff,
  admissions,
  bills,
  equipment,
  salaryPayments,
  todayBoard,
  hasRecordedBeds,
  nowMs,
  onOpen,
}: {
  me: MeData;
  overview: OverviewData;
  staff: NonNullable<FunctionReturnType<typeof api.doctors.hospitalDoctors>>;
  admissions: Parameters<typeof buildPatientMetrics>[0];
  bills: Parameters<typeof buildBillingMetrics>[0];
  equipment: Parameters<typeof buildEquipmentMetrics>[0];
  salaryPayments: Parameters<typeof buildSalaryMetrics>[1];
  todayBoard: ReceptionBoard;
  hasRecordedBeds: boolean;
  nowMs: number;
  onOpen: (view: ViewKey) => void;
}) {
  const hospitalName = me.organization?.name ?? "Hospital";
  const beds = buildBedMetrics(overview.beds.categories, hasRecordedBeds);
  const staffCounts = countMedicalStaff(staff);
  const patient = buildPatientMetrics(admissions, "all", nowMs);
  const todayAppointments = todayBoard.doctors.flatMap((doctor) =>
    doctor.appointments.map((appointment) => ({
      ...appointment,
      doctorName: doctor.fullName,
    })),
  );
  const appointment = appointmentMetrics(todayAppointments);
  const billing = buildBillingMetrics(bills, "all", nowMs);
  const equipmentMetrics = buildEquipmentMetrics(equipment);
  const salary = buildSalaryMetrics(staff, salaryPayments, istMonth(nowMs));
  const hasSalaryData = salary.eligibleCount > 0 || salary.paidCount > 0 || salaryPayments.length > 0;
  const todayLabel = new Date(nowMs).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

  return (
    <div className="ll-fade-up">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-sky-700">
            Live organisation overview
          </p>
          <h1 className="mt-1 font-display text-[24px] font-extrabold leading-tight text-[#0b1f3a] sm:text-[28px]">
            Hospital Command Centre
          </h1>
          <p className="mt-1 text-[11px] leading-4 text-slate-500">
            {hospitalName} · {todayLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[9.5px] font-bold text-sky-800">
            <ShieldCheck className="size-3" />
            Hospital records only
          </span>
          <Link
            to="/hospital/admin"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Settings className="size-3" />
            Admin operations
          </Link>
        </div>
      </div>

      <div className="mb-4">
        <UnavailableNote>
          This Command Centre is read-only and shows real records for {hospitalName}. Add or change
          records in the admin-gated Hospital admin sections linked from each card. Fields not stored
          by the backend are labelled <span className="font-semibold">Not recorded</span> or{" "}
          <span className="font-semibold">Not tracked</span>; they are never shown as zero.
        </UnavailableNote>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {/* A. Bed management */}
        <CardShell
          code="A"
          title="Bed management"
          description="Capacity, occupied beds and available beds by category."
          icon={BedDouble}
          onClick={() => onOpen("beds")}
        >
          {beds.recorded ? (
            <span className="block">
              <span className="flex items-end justify-between gap-2">
                <span>
                  <span className="block text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                    Total hospital beds
                  </span>
                  <span className="mt-0.5 block font-display text-[30px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">
                    {formatCount(beds.total ?? 0)}
                  </span>
                </span>
                <span className="rounded-full bg-sky-50 px-2 py-1 text-[9.5px] font-bold text-sky-800">
                  {formatPercent(beds.occupancyRate)} occupied
                </span>
              </span>
              <span className="mt-3 block">
                <ProgressBar
                  label="Occupancy"
                  value={beds.occupied ?? 0}
                  max={beds.total ?? 0}
                  valueLabel={`${formatCount(beds.occupied ?? 0)} / ${formatCount(beds.total ?? 0)}`}
                />
              </span>
              <span className="mt-3 grid grid-cols-3 gap-1.5">
                <span className="block rounded-lg border border-sky-100 bg-sky-50/60 px-2 py-2">
                  <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                    Occupied
                  </span>
                  <span className="mt-0.5 block text-[16px] font-extrabold tabular-nums text-[#0b1f3a]">
                    {formatCount(beds.occupied ?? 0)}
                  </span>
                </span>
                <span className="block rounded-lg border border-teal-100 bg-teal-50/60 px-2 py-2">
                  <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                    Available
                  </span>
                  <span className="mt-0.5 block text-[16px] font-extrabold tabular-nums text-[#0b1f3a]">
                    {formatCount(beds.available ?? 0)}
                  </span>
                </span>
                <span className="block rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-2">
                  <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                    Maintenance
                  </span>
                  <span className="mt-1 block text-[9.5px] font-semibold text-slate-500">Not tracked</span>
                </span>
              </span>
              <span className="mt-2.5 block space-y-1">
                {beds.categories.slice(0, 3).map((row) => (
                  <span key={row.key} className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="truncate text-slate-600">{row.label}</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      {row.occupied}/{row.total} occupied · {row.remaining} free
                    </span>
                  </span>
                ))}
                {beds.categories.length > 3 ? (
                  <span className="block text-[9.5px] text-slate-400">
                    + {beds.categories.length - 3} more categor{beds.categories.length - 3 === 1 ? "y" : "ies"}
                  </span>
                ) : null}
              </span>
              <span className="mt-2 block text-[9.5px] text-slate-400">
                Unavailable / maintenance beds are not stored by the backend.
              </span>
            </span>
          ) : (
            <EmptyState
              title="Bed setup not recorded"
              description="No bed categories are saved for this hospital yet. Bed totals are shown as not recorded in the detailed view."
            />
          )}
        </CardShell>

        {/* B. Medical staff */}
        <CardShell
          code="B"
          title="Medical staff overview"
          description="Doctors, nurses and ward boys in the hospital staff directory."
          icon={Stethoscope}
          onClick={() => onOpen("staff")}
        >
          <span className="grid grid-cols-3 gap-1.5">
            <span className="block rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Doctors
              </span>
              <span className="mt-0.5 block font-display text-[22px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">
                {formatCount(staffCounts.doctor)}
              </span>
            </span>
            <span className="block rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Nurses
              </span>
              <span className="mt-0.5 block font-display text-[22px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">
                {formatCount(staffCounts.nurse)}
              </span>
            </span>
            <span className="block rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Ward boys
              </span>
              <span className="mt-0.5 block font-display text-[22px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">
                {formatCount(staffCounts.ward_boy)}
              </span>
            </span>
          </span>
          <span className="mt-3 block">
            <BarChart
              label="Medical staff counts"
              data={[
                { label: "Doctors", value: staffCounts.doctor },
                { label: "Nurses", value: staffCounts.nurse },
                { label: "Ward boys", value: staffCounts.ward_boy },
              ]}
              height={62}
              formatValue={(value) => formatCount(value)}
            />
          </span>
          <span className="mt-2 block text-[9.5px] text-slate-500">
            {formatCount(staffCounts.total)} medical staff recorded. Availability is shown where saved;
            an active/inactive flag is not included in the staff feed.
          </span>
        </CardShell>

        {/* C. Patient activity */}
        <CardShell
          code="C"
          title="Patient activity"
          description="Unique patients, admissions and today's appointment activity."
          icon={Activity}
          onClick={() => onOpen("patients")}
        >
          <span className="grid grid-cols-2 gap-x-3 gap-y-2">
            {[
              ["Unique admitted patients", formatCount(patient.uniqueAdmittedPatientsAllTime), "All admission records"],
              ["Hospital admissions", formatCount(patient.totalAdmissions), "All admission records"],
              ["Currently admitted", formatCount(patient.currentlyAdmitted), "Status: admitted"],
              ["Appointments today", formatCount(appointment.total), istToday(nowMs)],
              ["Pending appointments", formatCount(appointment.pending), "Today, status: booked"],
              ["Cancelled appointments", formatCount(appointment.cancelled), "Today, status: cancelled"],
            ].map(([label, value, hint]) => (
              <span key={label} className="block min-w-0">
                <span className="block truncate text-[9px] font-bold uppercase tracking-[0.06em] text-slate-500">
                  {label}
                </span>
                <span className="mt-0.5 block text-[17px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">
                  {value}
                </span>
                <span className="mt-0.5 block truncate text-[9px] text-slate-400">{hint}</span>
              </span>
            ))}
          </span>
          <span className="mt-3 flex flex-wrap gap-1.5">
            <span className="inline-flex rounded-full border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 text-[9px] font-semibold text-slate-500">
              Outpatient visits: Not recorded
            </span>
            <span className="inline-flex rounded-full border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 text-[9px] font-semibold text-slate-500">
              Completed appointments: Not recorded
            </span>
            <span className="inline-flex rounded-full border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 text-[9px] font-semibold text-slate-500">
              Admissions via appointments: Not tracked
            </span>
          </span>
          <span className="mt-2 block text-[9.5px] text-slate-500">
            {formatCount(appointment.uniquePatients)} unique patient
            {appointment.uniquePatients === 1 ? "" : "s"} with appointments today. Unique patients
            are counted separately from admission and appointment visits.
          </span>
        </CardShell>

        {/* D. Patient billing */}
        <CardShell
          code="D"
          title="Patient billing"
          description="Billed amount, collections, pending bills and outstanding balances."
          icon={FileText}
          onClick={() => onOpen("billing")}
        >
          <span className="flex items-end justify-between gap-2">
            <span>
              <span className="block text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                Total billing
              </span>
              <span className="mt-0.5 block font-display text-[28px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">
                {formatRupees(billing.totalBilled)}
              </span>
            </span>
            <span className="rounded-full bg-teal-50 px-2 py-1 text-[9.5px] font-bold text-teal-800">
              {formatPercent(billing.collectionRate)} collected
            </span>
          </span>
          <span className="mt-3 block">
            <ProgressBar
              label="Collections against billed amount"
              value={billing.collected}
              max={billing.totalBilled}
              valueLabel={`${formatRupees(billing.collected)} / ${formatRupees(billing.totalBilled)}`}
            />
          </span>
          <span className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
            {[
              ["Collected", formatRupees(billing.collected)],
              ["Outstanding", formatRupees(billing.outstanding)],
              ["Pending bills", formatCount(billing.pendingBills)],
              ["Partially paid", formatCount(billing.partialBills)],
              ["Unpaid bills", formatCount(billing.unpaidBills)],
              ["Refunds", "Not supported"],
            ].map(([label, value]) => (
              <span key={label} className="block min-w-0">
                <span className="block truncate text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                  {label}
                </span>
                <span
                  className={cn(
                    "mt-0.5 block truncate text-[12.5px] font-bold tabular-nums",
                    value === "Not supported" ? "text-[10px] font-semibold text-slate-500" : "text-[#0b1f3a]",
                  )}
                >
                  {value}
                </span>
              </span>
            ))}
          </span>
          <span className="mt-2 block text-[9.5px] text-slate-500">
            {formatCount(billing.billCount)} bill{billing.billCount === 1 ? "" : "s"} recorded. Refunds
            are not stored by the backend.
          </span>
        </CardShell>

        {/* E. Hospital equipment */}
        <CardShell
          code="E"
          title="Hospital equipment"
          description="Registered equipment units and purchase value from saved equipment records."
          icon={Wrench}
          onClick={() => onOpen("equipment")}
        >
          <span className="flex items-end justify-between gap-2">
            <span>
              <span className="block text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                Registered equipment units
              </span>
              <span className="mt-0.5 block font-display text-[28px] font-extrabold leading-none tabular-nums text-[#0b1f3a]">
                {formatCount(equipmentMetrics.units)}
              </span>
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-1 text-[9.5px] font-bold text-slate-700">
              {formatCount(equipmentMetrics.itemRecords)} item record
              {equipmentMetrics.itemRecords === 1 ? "" : "s"}
            </span>
          </span>
          <span className="mt-3 grid grid-cols-2 gap-1.5">
            <span className="block rounded-lg border border-slate-200 bg-slate-50/60 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Purchase value
              </span>
              <span className="mt-0.5 block truncate text-[13px] font-extrabold tabular-nums text-[#0b1f3a]">
                {formatRupees(equipmentMetrics.purchaseValue)}
              </span>
            </span>
            <span className="block rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Operational
              </span>
              <span className="mt-1 block text-[9.5px] font-semibold text-slate-500">Not tracked</span>
            </span>
            <span className="block rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Under maintenance
              </span>
              <span className="mt-1 block text-[9.5px] font-semibold text-slate-500">Not tracked</span>
            </span>
            <span className="block rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Out of service
              </span>
              <span className="mt-1 block text-[9.5px] font-semibold text-slate-500">Not tracked</span>
            </span>
            <span className="col-span-2 block rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-2">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Requiring inspection / servicing
              </span>
              <span className="mt-1 block text-[9.5px] font-semibold text-slate-500">
                Not tracked — next service date is not stored
              </span>
            </span>
          </span>
        </CardShell>

        {/* F. Salary payments */}
        <CardShell
          code="F"
          title="Legacy salary records"
          description="Existing legacy ledger. Payment is not verified; LifeLink Payroll is pending."
          icon={Wallet}
          onClick={() => onOpen("salary")}
          badge={
            <span className="mt-0.5 inline-flex shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.05em] text-amber-800">
              Awaiting Payroll
            </span>
          }
        >
          <span className="grid grid-cols-2 gap-x-3 gap-y-2">
            {[
              ["Staff eligible", formatCount(salary.eligibleCount)],
              ["Legacy records", formatCount(salary.paidCount)],
              ["Pending records", formatCount(salary.pendingCount)],
              ["Verified payments", "Not tracked"],
            ].map(([label, value]) => (
              <span key={label} className="block min-w-0">
                <span className="block truncate text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                  {label}
                </span>
                <span
                  className={cn(
                    "mt-0.5 block truncate text-[15px] font-extrabold tabular-nums text-[#0b1f3a]",
                    value === "Not tracked" && "text-[10px] font-semibold text-slate-500",
                  )}
                >
                  {value}
                </span>
              </span>
            ))}
          </span>
          <span className="mt-3 flex flex-wrap items-end justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
            <span>
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Legacy recorded net · {istMonth(nowMs)}
              </span>
              <span className="mt-0.5 block text-[16px] font-extrabold tabular-nums text-[#0b1f3a]">
                {formatRupees(salary.paidAmount)}
              </span>
            </span>
            <span className="text-right">
              <span className="block text-[8.5px] font-bold uppercase tracking-[0.06em] text-slate-500">
                Total payroll / outstanding
              </span>
              <span className="mt-0.5 block text-[10px] font-semibold text-amber-800">
                {hasSalaryData ? "Awaiting Payroll integration" : "No salary records"}
              </span>
            </span>
          </span>
          <span className="mt-2 block text-[9.5px] text-slate-500">
            Legacy entries are not verified payments. No payments are processed here; transaction
            references are not stored.
          </span>
        </CardShell>
      </div>

      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-[14px] font-extrabold text-[#0b1f3a]">
              Role-separated hospital operations
            </h2>
            <p className="mt-1 max-w-3xl text-[10.5px] leading-4 text-slate-500">
              This Command Centre is the organisation-wide, admin-gated overview. Reception desk
              workflows, Admission & billing actions, staff management, beds and payroll actions stay
              in their separate Hospital admin sections and keep the same backend permission checks.
            </p>
          </div>
          <Link
            to="/hospital/admin"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b1f3a] px-3 py-2 text-[10.5px] font-bold text-white transition-colors hover:bg-[#12345f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <Settings className="size-3.5" />
            Open Hospital admin
          </Link>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Reception desk", to: "/hospital/admin?tab=reception", icon: CalendarDays },
            { label: "Admission & billing", to: "/hospital/admin?tab=admissions", icon: FileText },
            { label: "Doctors & staff", to: "/hospital/admin?tab=staff", icon: Users },
            { label: "Beds & donor view", to: "/hospital/admin?tab=beds", icon: BedDouble },
            { label: "Salary & payroll", to: "/hospital/admin?tab=payroll", icon: Wallet },
            { label: "Equipment & records", to: "/hospital/admin?tab=records", icon: Wrench },
            { label: "Patient data", to: "/hospital/admin?tab=patients", icon: UserRound },
            { label: "Hospital profile", to: "/hospital/command-center?view=profile", icon: HeartPulse },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                to={item.to}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-[10.5px] font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50/60 hover:text-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon className="size-3.5 shrink-0 text-sky-700" />
                  <span className="truncate">{item.label}</span>
                </span>
                <ChevronRight className="size-3 shrink-0 text-slate-400" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CommandCentreData({
  view,
  me,
  hasRecordedBeds,
  nowMs,
  onOpen,
}: {
  view: ViewKey;
  me: MeData;
  hasRecordedBeds: boolean;
  nowMs: number;
  onOpen: (view: ViewKey) => void;
}) {
  const overview = useQuery(api.hospitalOps.adminOverview);
  const staff = useQuery(api.doctors.hospitalDoctors);
  const admissions = useQuery(api.hospitalOps.listAdmissions, { status: "all" });
  const bills = useQuery(api.hospitalOps.listBills, {});
  const equipment = useQuery(api.hospitalOps.listEquipment, {});
  const salaryPayments = useQuery(api.hospitalStaff.listSalaryPayments, {});
  const schedule = useQuery(api.hospitalAdmin.getPayrollSchedule);
  const todayBoard = useQuery(api.hospitalOps.receptionBoard, { date: istToday(nowMs) });

  if (view === "profile") {
    return (
      <HospitalProfileSection
        org={me.organization}
        onBack={() => onOpen("overview")}
      />
    );
  }

  if (
    overview === undefined ||
    staff === undefined ||
    admissions === undefined ||
    bills === undefined ||
    equipment === undefined ||
    salaryPayments === undefined ||
    schedule === undefined ||
    todayBoard === undefined
  ) {
    return <DataLoadingState />;
  }

  if (view === "beds") {
    return (
      <BedsDetail
        overview={overview}
        hasRecordedBeds={hasRecordedBeds}
        nowMs={nowMs}
        onBack={() => onOpen("overview")}
      />
    );
  }
  if (view === "staff") {
    return <StaffDetail staff={staff} onBack={() => onOpen("overview")} />;
  }
  if (view === "patients") {
    return (
      <PatientActivityDetail
        admissions={admissions}
        todayBoard={todayBoard}
        nowMs={nowMs}
        onBack={() => onOpen("overview")}
      />
    );
  }
  if (view === "billing") {
    return <BillingDetail bills={bills} nowMs={nowMs} onBack={() => onOpen("overview")} />;
  }
  if (view === "equipment") {
    return (
      <EquipmentDetail equipment={equipment} nowMs={nowMs} onBack={() => onOpen("overview")} />
    );
  }
  if (view === "salary") {
    return (
      <SalaryDetail
        staff={staff}
        payments={salaryPayments}
        schedule={schedule}
        nowMs={nowMs}
        onBack={() => onOpen("overview")}
      />
    );
  }

  return (
    <Overview
      me={me}
      overview={overview}
      staff={staff}
      admissions={admissions}
      bills={bills}
      equipment={equipment}
      salaryPayments={salaryPayments}
      todayBoard={todayBoard}
      hasRecordedBeds={hasRecordedBeds}
      nowMs={nowMs}
      onOpen={onOpen}
    />
  );
}

export default function HospitalCommandCenterPage() {
  const status = useQuery(api.hospitalAdmin.status);
  const me = useQuery(api.profiles.me);
  const photoUrl = useQuery(api.profiles.myOrganizationPhoto);
  const logout = useLogoutConfirmation();
  const [nowMs] = useState(() => Date.now());
  const [searchParams] = useSearchParams();
  const paramView = searchParams.get("view");
  const [viewState, setViewState] = useState<{ view: ViewKey; paramView: string | null }>(() => ({
    view: paramView === "profile" ? "profile" : "overview",
    paramView,
  }));
  const view: ViewKey =
    paramView !== viewState.paramView && paramView === "profile" ? "profile" : viewState.view;

  const [expiredAt, setExpiredAt] = useState<number | null>(null);
  const sessionExpiry = status?.unlocked ? (status.expiresAt ?? null) : null;
  const expired = sessionExpiry !== null && expiredAt === sessionExpiry;

  useEffect(() => {
    if (sessionExpiry === null) return;
    const delay = Math.max(
      0,
      Math.min(sessionExpiry - Date.now(), 2_000_000_000),
    );
    const timer = window.setTimeout(() => setExpiredAt(sessionExpiry), delay);
    return () => window.clearTimeout(timer);
  }, [sessionExpiry]);

  if (status === undefined || me === undefined) {
    return <HospitalLoadingScreen hospitalName={me?.organization?.name ?? null} />;
  }

  const organizationName = me.organization?.name ?? status.organizationName ?? "Hospital";
  const gateStatus: HospitalAdminStatus = {
    configured: status.configured,
    unlocked: status.unlocked && !expired,
    expiresAt: status.expiresAt,
    email: status.email,
    organizationName,
  };

  if (!gateStatus.configured || !gateStatus.unlocked) {
    return (
      <HospitalAdminGate
        status={gateStatus}
        notice={
          expired && status.unlocked
            ? "Your hospital admin session expired. Unlock again with your admin password and a new email code to continue."
            : undefined
        }
      />
    );
  }

  const orgBeds = me.organization?.beds;
  const hasRecordedBeds = Boolean(
    orgBeds && Object.values(orgBeds).some((value) => typeof value === "number"),
  );

  const openView = (next: ViewKey) => {
    setViewState({ view: next, paramView });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-[#f4f8fb] text-slate-900">
      <CommandHeader
        hospitalName={organizationName}
        photoUrl={photoUrl ?? null}
        me={me}
        onHome={() => openView("overview")}
        onSignOut={logout.requestLogout}
      />

      <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-5 sm:py-6">
        <SectionErrorBoundary key={view} label={view} scope="HospitalCommandCentre">
          <CommandCentreData
            view={view}
            me={me}
            hasRecordedBeds={hasRecordedBeds}
            nowMs={nowMs}
            onOpen={openView}
          />
        </SectionErrorBoundary>
      </main>

      <LogoutDialog
        open={logout.open}
        onOpenChange={logout.onOpenChange}
        pending={logout.pending}
        onConfirm={() => void logout.confirmLogout()}
      />
    </div>
  );
}
