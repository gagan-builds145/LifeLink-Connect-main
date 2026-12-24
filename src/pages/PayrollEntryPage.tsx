import { DashboardShell } from "@/components/lifelink/DashboardShell";
import { usePayrollAccess } from "@/components/payroll/payrollAccess";
import {
  PAYROLL_ORG_TYPE_LABELS,
  PAYROLL_PERMISSION_DESCRIPTIONS,
  isEligiblePayrollOrgType,
} from "@/lib/payrollFoundation";
import {
  Building2,
  Globe2,
  LayoutDashboard,
  ShieldCheck,
  Wallet,
} from "lucide-react";

/**
 * Shared payroll entry point for authorised organisation members. Phase 1
 * shows organisation context and the active foundation only; payroll
 * processing, approvals and payments are not built here yet.
 */
export default function PayrollEntryPage() {
  const context = usePayrollAccess();
  const orgTypeLabel = isEligiblePayrollOrgType(context.organizationType)
    ? PAYROLL_ORG_TYPE_LABELS[context.organizationType]
    : context.organizationType;

  return (
    <DashboardShell
      roleLabel="Payroll"
      roleKey={context.organizationCode}
      title="LifeLink Payroll"
      items={[{ key: "overview", label: "Payroll overview", icon: Wallet }]}
      active="overview"
      onSelect={() => {}}
      accentIcon={Wallet}
      quickLinks={[
        { label: "My dashboard", href: "/dashboard", icon: LayoutDashboard },
      ]}
    >
      <div className="space-y-4">
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.08em] text-teal-800">
            <ShieldCheck className="size-3" />
            Phase 1 foundation active
          </span>
          <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight sm:text-[28px]">
            {context.organizationName}
          </h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-6 text-muted-foreground">
            This organisation has an active LifeLink Payroll foundation. Salary structures,
            payroll runs, approval workflows, payslips and verified payments are planned for later
            phases. No salary can be calculated, approved or paid from this page yet.
          </p>
        </section>

        <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-bold">
              <Building2 className="size-4 text-primary" />
              Organisation context
            </h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              {[
                ["Organisation", context.organizationName],
                ["Organisation code", context.organizationCode],
                ["Organisation type", orgTypeLabel],
                ["Country / jurisdiction", `${context.countryCode} / ${context.jurisdiction}`],
                [
                  "Base currency",
                  `${context.currency} · ${context.moneyScale === 2 ? "2 decimal minor units" : `${context.moneyScale} decimal minor units`}`,
                ],
                ["Your role", context.roleLabel],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-border bg-background px-3 py-2.5"
                >
                  <dt className="text-[9.5px] font-bold uppercase tracking-[0.07em] text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="mt-1 break-words text-[12px] font-semibold text-foreground">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 flex items-start gap-1.5 text-[10.5px] leading-5 text-muted-foreground">
              <Globe2 className="mt-0.5 size-3.5 shrink-0" />
              Jurisdiction settings are configurable. Statutory deductions are not hardcoded; future
              rule sets will be versioned and effective-dated per jurisdiction.
            </p>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-bold">
              <ShieldCheck className="size-4 text-primary" />
              Your payroll permissions
            </h2>
            <p className="mt-1 text-[10.5px] leading-5 text-muted-foreground">
              The backend enforces these permissions on every payroll action. Frontend visibility
              is not a security boundary.
            </p>
            <ul className="mt-3 space-y-2">
              {context.permissions.map((permission) => (
                <li
                  key={permission}
                  className="rounded-xl border border-border bg-background px-3 py-2"
                >
                  <p className="font-mono text-[10.5px] font-semibold text-foreground">
                    {permission}
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
                    {PAYROLL_PERMISSION_DESCRIPTIONS[permission]}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[10.5px] leading-5 text-amber-900">
              Payroll preparation, review, approval and payment are separate duties. One member
              cannot hold conflicting duties.
            </p>
          </section>
        </div>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h2 className="text-[13px] font-bold">Not included in Phase 1</h2>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
            Salary calculation, statutory deductions, attendance and leave processing, payroll
            runs, multi-level approvals, payslips, payment-provider integration and real salary
            transfers are not implemented. Legacy salary records stay read-only and are not proof
            of payment.
          </p>
        </section>
      </div>
    </DashboardShell>
  );
}
