import { cn } from "@/lib/utils";
import { ArrowLeft, Check, Hospital, ShieldCheck } from "lucide-react";
import { Link } from "react-router";

export const STAGE_META = [
  {
    step: "STEP 1",
    title: "Hospital Registration",
    description: "Hospital identity and KPME registration information.",
  },
  {
    step: "STEP 2",
    title: "Add Hospital Staff",
    description: "Doctors, nurses, ward boys, receptionists and their employment details.",
  },
  {
    step: "STEP 3",
    title: "Hospital Bed Configuration",
    description: "Bed categories, total capacity and occupied availability.",
  },
] as const;

export function HospitalSetupBar({ compact = false }: { compact?: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#081a30]/95 text-white backdrop-blur">
      <div className={cn("mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8", compact ? "h-14" : "h-16")}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-teal-400 text-[#081a30]">
            <Hospital className="size-4.5" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-[14px] font-extrabold leading-tight">
              LifeLink <span className="ml-1 font-medium text-sky-200/80">Hospital Network</span>
            </p>
            <p className="truncate text-[10px] uppercase tracking-[0.18em] text-sky-200/60">
              Registration &amp; onboarding
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-teal-300/25 bg-teal-400/10 px-2.5 py-1 text-[10px] font-semibold text-teal-200 sm:inline-flex">
            <ShieldCheck className="size-3" />
            Secure hospital registration
          </span>
          <Link
            to="/signup"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-white/10"
          >
            <ArrowLeft className="size-3" />
            <span className="hidden sm:inline">Back to sign up</span>
            <span className="sm:hidden">Back</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

export function StageProgress({ current }: { current: number }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-700">
          Hospital registration · stage {Math.min(current + 1, 3)} of 3
        </p>
        <p className="text-[10px] font-semibold text-muted-foreground">
          {current >= 3 ? "All stages complete" : `${current} of 3 stages complete`}
        </p>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-100">
        <div
          className="h-full rounded-full bg-gradient-to-r from-sky-600 to-teal-500 transition-all duration-500"
          style={{ width: `${Math.max(8, Math.min(100, ((current + (current >= 3 ? 0 : 0.35)) / 3) * 100))}%` }}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {STAGE_META.map((stage, index) => {
          const active = index === current;
          const done = index < current;
          return (
            <div
              key={stage.step}
              aria-current={active ? "step" : undefined}
              className={cn(
                "rounded-xl border p-3 transition-colors",
                active
                  ? "border-sky-300 bg-white shadow-[0_10px_30px_-18px_rgba(2,132,199,0.55)]"
                  : done
                    ? "border-teal-200 bg-teal-50/60"
                    : "border-border bg-white/60",
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-[9px] font-bold tracking-[0.08em]",
                    active
                      ? "bg-sky-600 text-white"
                      : done
                        ? "bg-teal-600 text-white"
                        : "bg-slate-100 text-slate-500",
                  )}
                >
                  {stage.step}
                </span>
                <span className="flex items-center gap-1 text-[12px] font-bold text-foreground">
                  {done ? <Check className="size-3.5 text-teal-600" /> : null}
                  {stage.title}
                </span>
              </div>
              <p className="mt-1 text-[10.5px] leading-4 text-muted-foreground">
                {stage.description}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  aside,
}: {
  eyebrow: string;
  title: string;
  description: string;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-2xl">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-700">{eyebrow}</p>
        <h2 className="mt-1.5 font-display text-[24px] font-extrabold leading-tight text-[#0b1f3a] sm:text-[28px]">
          {title}
        </h2>
        <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">{description}</p>
      </div>
      {aside}
    </div>
  );
}

export function PreviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-teal-200/70 bg-teal-50/70 px-3 py-2.5 text-[10.5px] leading-5 text-teal-900">
      <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-teal-700" />
      <p>{children}</p>
    </div>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-[10.5px] font-medium text-destructive">{message}</p>;
}
