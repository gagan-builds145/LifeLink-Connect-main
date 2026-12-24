import { Button } from "@/components/ui/button";
import {
  formatCount,
  STAFF_CATEGORIES,
  type OnboardingSummary,
} from "@/lib/hospitalOnboarding";
import {
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";

export function RegistrationComplete({
  summary,
  registeredOrgId,
  lifeLinkId,
  onContinue,
  onEditStage,
}: {
  summary: OnboardingSummary;
  registeredOrgId?: string | null;
  lifeLinkId?: string | null;
  onContinue: () => void;
  onEditStage: (stage: number) => void;
}) {
  const staffRows = STAFF_CATEGORIES.map((category) => ({
    label: category.label,
    value: summary.staffCounts[category.key],
  }));
  const totalStaff = staffRows.reduce((sum, row) => sum + row.value, 0);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-3xl border border-sky-200/70 bg-gradient-to-br from-[#081a30] via-[#0b2b4a] to-[#0d4a5c] p-5 text-white shadow-[0_30px_70px_-45px_rgba(8,26,48,0.9)] sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/30 bg-teal-400/10 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.16em] text-teal-200">
              <CheckCircle2 className="size-3" />
              Registration submitted
            </span>
            <h2 className="mt-3 font-display text-[26px] font-extrabold leading-tight sm:text-[32px]">
              {summary.hospitalName || "Your hospital"} is registered and pending verification
            </h2>
            <p className="mt-1.5 text-[11.5px] leading-5 text-sky-100/80">
              The hospital account and KPME certificate number were saved. A LifeLink administrator
              must verify the hospital and each doctor or nurse registration before the hospital
              workspace and department dashboards are enabled.
            </p>
            {registeredOrgId && (
              <p className="mt-2 font-mono text-[10.5px] text-teal-200">
                Hospital ID: {registeredOrgId}
                {lifeLinkId ? ` · LifeLink ID: ${lifeLinkId}` : ""}
              </p>
            )}
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3">
            <p className="text-[9px] uppercase tracking-[0.14em] text-sky-200/70">Beds saved</p>
            <p className="mt-1 font-display text-[28px] font-extrabold leading-none tabular-nums">
              {formatCount(summary.bedSummary.total)}
            </p>
            <p className="mt-1 text-[9.5px] text-teal-200">
              {formatCount(summary.bedSummary.available)} available now
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-2xl border border-border bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Building2 className="size-4 text-sky-700" />
            <h3 className="text-[12.5px] font-bold text-[#0b1f3a]">Hospital information</h3>
          </div>
          <dl className="mt-3 grid gap-2.5 text-[11px] sm:grid-cols-2">
            <div>
              <dt className="text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">Hospital</dt>
              <dd className="mt-0.5 font-semibold text-foreground">{summary.hospitalName || "Not provided"}</dd>
            </div>
            <div>
              <dt className="text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">Representative</dt>
              <dd className="mt-0.5 font-semibold text-foreground">{summary.adminName || "Not provided"}</dd>
            </div>
            <div>
              <dt className="text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">Email</dt>
              <dd className="mt-0.5 flex items-center gap-1 truncate font-semibold text-foreground">
                <Mail className="size-3 shrink-0 text-muted-foreground" />
                {summary.email || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">KPME certificate</dt>
              <dd className="mt-0.5 flex items-center gap-1 font-mono text-[10.5px] font-semibold text-foreground">
                <ShieldCheck className="size-3 shrink-0 text-amber-600" />
                {summary.kpmeNumber || "Not provided"}
              </dd>
            </div>
          </dl>

          <div className="mt-4 border-t border-border pt-3">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-sky-700" />
              <h3 className="text-[12.5px] font-bold text-[#0b1f3a]">Staff on this registration</h3>
              <span className="ml-auto rounded-full bg-sky-50 px-2 py-0.5 text-[9.5px] font-bold text-sky-800">
                {totalStaff} total
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {staffRows.map((row) => (
                <div key={row.label} className="rounded-xl border border-border bg-muted/20 px-2.5 py-2">
                  <p className="truncate text-[9px] font-semibold text-muted-foreground">{row.label}</p>
                  <p className="mt-0.5 font-display text-[18px] font-extrabold tabular-nums text-[#0b1f3a]">{row.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-border bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <BedDouble className="size-4 text-sky-700" />
              <h3 className="text-[12.5px] font-bold text-[#0b1f3a]">Bed capacity</h3>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-[#0b2442] px-2 py-2.5 text-white">
                <dt className="text-[8.5px] uppercase tracking-[0.1em] text-sky-200/70">Total</dt>
                <dd className="mt-0.5 text-[18px] font-extrabold tabular-nums">{formatCount(summary.bedSummary.total)}</dd>
              </div>
              <div className="rounded-xl bg-sky-50 px-2 py-2.5 text-sky-900">
                <dt className="text-[8.5px] uppercase tracking-[0.1em] text-sky-700/70">Occupied</dt>
                <dd className="mt-0.5 text-[18px] font-extrabold tabular-nums">{formatCount(summary.bedSummary.occupied)}</dd>
              </div>
              <div className="rounded-xl bg-teal-50 px-2 py-2.5 text-teal-900">
                <dt className="text-[8.5px] uppercase tracking-[0.1em] text-teal-700/70">Available</dt>
                <dd className="mt-0.5 text-[18px] font-extrabold tabular-nums">{formatCount(summary.bedSummary.available)}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 px-2 py-2.5 text-slate-800">
                <dt className="text-[8.5px] uppercase tracking-[0.1em] text-slate-500">Unavailable</dt>
                <dd className="mt-0.5 text-[18px] font-extrabold tabular-nums">{formatCount(summary.bedSummary.unavailable)}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-[9.5px] leading-4 text-amber-900">
            <p className="flex items-center gap-1.5 font-bold">
              <ShieldCheck className="size-3.5 text-amber-700" />
              Pending administrator verification
            </p>
            <p className="mt-1">
              The hospital and submitted doctor and nurse registrations stay Pending until a
              LifeLink administrator reviews the KPME, MCR and KSNC details in the admin console.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="text-[10.5px]" onClick={() => onEditStage(0)}>
            <ClipboardCheck className="mr-1 size-3" />
            Edit hospital
          </Button>
          <Button type="button" variant="ghost" size="sm" className="text-[10.5px]" onClick={() => onEditStage(1)}>
            Edit staff
          </Button>
          <Button type="button" variant="ghost" size="sm" className="text-[10.5px]" onClick={() => onEditStage(2)}>
            Edit beds
          </Button>
        </div>
        <Button
          type="button"
          onClick={onContinue}
          className="h-11 gap-2 bg-gradient-to-r from-sky-600 to-teal-500 px-5 text-[12px] font-bold text-white shadow-[0_16px_35px_-18px_rgba(2,132,199,0.7)] hover:from-sky-500 hover:to-teal-400"
        >
          Back to LifeLink home
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
