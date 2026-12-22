import { Button } from "@/components/ui/button";
import {
  isEligiblePayrollOrgType,
  PAYROLL_ORG_TYPE_LABELS,
  type OrganisationRole,
  type PayrollPermission,
} from "@/lib/payrollFoundation";
import { Building2, Clock3, Loader2, ShieldAlert, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

function PayrollPageFrame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f4f8fb] px-4 py-10 sm:px-6">
      <div className="mx-auto flex min-h-[70vh] w-full max-w-2xl items-center justify-center">
        {children}
      </div>
    </div>
  );
}

export function PayrollLoadingState({
  label = "Checking your organisation payroll access",
}: {
  label?: string;
}) {
  return (
    <PayrollPageFrame>
      <div
        className="flex flex-col items-center gap-4 rounded-3xl border border-slate-200 bg-white px-6 py-10 text-center shadow-sm"
        role="status"
        aria-live="polite"
      >
        <div className="flex size-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          <Loader2 className="size-6 animate-spin" />
        </div>
        <div>
          <p className="font-display text-lg font-extrabold text-[#0b1f3a]">
            LifeLink Payroll
          </p>
          <p className="mt-1 text-[12px] text-slate-600">{label}</p>
        </div>
      </div>
    </PayrollPageFrame>
  );
}

export function PayrollAccessDenied() {
  return (
    <PayrollPageFrame>
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
          <ShieldAlert className="size-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0b1f3a]">
          Payroll access denied
        </h1>
        <p className="mx-auto mt-2 max-w-md text-[12px] leading-6 text-slate-600">
          LifeLink Payroll is available only to active members of an authorised organisation who
          hold a payroll permission. This account does not have active payroll access.
        </p>
        <p className="mx-auto mt-2 max-w-md text-[11px] leading-5 text-slate-500">
          If you should have access, ask an organisation owner or payroll administrator to invite
          your account and grant the correct role.
        </p>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <Button asChild>
            <Link to="/dashboard">Go to my dashboard</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/">Back to home</Link>
          </Button>
        </div>
      </div>
    </PayrollPageFrame>
  );
}

export function PayrollUnavailableState({
  title,
  description,
  tone = "amber",
  action,
}: {
  title: string;
  description: string;
  tone?: "amber" | "slate";
  action?: ReactNode;
}) {
  const toneClass =
    tone === "amber"
      ? "border-amber-200 bg-amber-50 text-amber-900"
      : "border-slate-200 bg-slate-50 text-slate-700";
  return (
    <PayrollPageFrame>
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <div
          className={`mx-auto flex size-12 items-center justify-center rounded-2xl border ${toneClass}`}
        >
          <Clock3 className="size-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0b1f3a]">{title}</h1>
        <p className="mx-auto mt-2 max-w-md text-[12px] leading-6 text-slate-600">
          {description}
        </p>
        {action && <div className="mt-5 flex justify-center">{action}</div>}
        <div className="mt-6">
          <Button asChild variant="outline">
            <Link to="/dashboard">Go to my dashboard</Link>
          </Button>
        </div>
      </div>
    </PayrollPageFrame>
  );
}

export type PayrollOrganisationChoice = {
  organizationId: string;
  organizationName: string;
  organizationCode: string;
  organizationType: string;
  role: OrganisationRole;
  roleLabel?: string;
  accessState: "active" | "not_activated" | "unavailable";
  permissions: PayrollPermission[];
};

export function PayrollSelectOrganisation({
  organisations,
  onSelect,
}: {
  organisations: PayrollOrganisationChoice[];
  onSelect: (organizationId: string) => void;
}) {
  return (
    <PayrollPageFrame>
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
            <Wallet className="size-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-teal-700">
              LifeLink Payroll
            </p>
            <h1 className="mt-1 font-display text-2xl font-extrabold text-[#0b1f3a]">
              Choose an organisation
            </h1>
            <p className="mt-1 text-[12px] leading-6 text-slate-600">
              Your account has payroll access in more than one organisation. Choose the workspace
              you want to open. Each organisation&apos;s data stays isolated.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-2.5">
          {organisations.map((organisation) => (
            <button
              key={organisation.organizationId}
              type="button"
              onClick={() => onSelect(organisation.organizationId)}
              className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-left transition-colors hover:border-teal-300 hover:bg-teal-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-600 ring-1 ring-slate-200">
                  <Building2 className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-bold text-[#0b1f3a]">
                    {organisation.organizationName}
                  </span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-slate-500">
                    {organisation.organizationCode} ·{" "}
                    {isEligiblePayrollOrgType(organisation.organizationType)
                      ? PAYROLL_ORG_TYPE_LABELS[organisation.organizationType]
                      : organisation.organizationType}{" "}
                    · {organisation.roleLabel ?? organisation.role}
                  </span>
                </span>
              </span>
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.05em] text-slate-600">
                {organisation.accessState === "active"
                  ? "Active"
                  : organisation.accessState === "not_activated"
                    ? "Not activated"
                    : "Unavailable"}
              </span>
            </button>
          ))}
        </div>
      </div>
    </PayrollPageFrame>
  );
}
