import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  Building2,
  Droplets,
  HeartHandshake,
  Hospital,
  Lock,
  ScanLine,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/* ------------------------------------------------------------------ *
 * Hero: the connected LifeLink ecosystem
 * ------------------------------------------------------------------ */

type Participant = {
  title: string;
  detail: string;
  icon: LucideIcon;
  area: string;
  tone: string;
};

const PARTICIPANTS: Participant[] = [
  {
    title: "Hospitals",
    detail: "Raise requests",
    icon: Hospital,
    area: "col-start-1 row-start-1",
    tone: "text-primary bg-primary/8 border-primary/15",
  },
  {
    title: "Blood banks",
    detail: "Hold verified stock",
    icon: Building2,
    area: "col-start-3 row-start-1",
    tone: "text-teal-700 bg-teal-50 border-teal-200/70",
  },
  {
    title: "Donors",
    detail: "Receive invitations",
    icon: HeartHandshake,
    area: "col-start-1 row-start-3",
    tone: "text-rose-700 bg-rose-50 border-rose-200/70",
  },
  {
    title: "Ambulances",
    detail: "Guardian dispatch",
    icon: Ambulance,
    area: "col-start-3 row-start-3",
    tone: "text-sky-800 bg-sky-50 border-sky-200/70",
  },
];

const CONNECTORS = [
  "M18 18 L50 50",
  "M82 18 L50 50",
  "M18 82 L50 50",
  "M82 82 L50 50",
];

export function EcosystemScene({ className }: { className?: string }) {
  const reduce = useReducedMotion();

  return (
    <div className={cn("relative", className)}>
      <div
        aria-hidden
        className="absolute -inset-6 rounded-[44px] bg-[radial-gradient(circle_at_50%_45%,oklch(0.96_0.035_22),transparent_68%)]"
      />
      <div className="relative overflow-hidden rounded-[32px] border border-border/80 bg-card/80 p-4 shadow-[0_24px_70px_-42px_oklch(0.245_0.042_258/0.55)] backdrop-blur-sm sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200/80 bg-teal-50 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-teal-800">
            <ShieldCheck className="size-3" />
            One coordinated network
          </span>
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Role-aware
          </span>
        </div>

        <div className="relative grid grid-cols-3 grid-rows-3 items-center justify-items-center gap-2 sm:gap-3">
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full"
          >
            <defs>
              <linearGradient id="landing-link-line" x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="oklch(0.525 0.205 24 / 0.45)" />
                <stop offset="1" stopColor="oklch(0.525 0.205 24 / 0.08)" />
              </linearGradient>
            </defs>
            {CONNECTORS.map((d, index) => (
              <g key={d}>
                <path d={d} stroke="oklch(0.525 0.205 24 / 0.12)" strokeWidth="0.6" fill="none" />
                <motion.path
                  d={d}
                  stroke="url(#landing-link-line)"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray="3 6"
                  initial={false}
                  animate={reduce ? {} : { strokeDashoffset: [0, -36] }}
                  transition={{ duration: 2.6, repeat: Infinity, ease: "linear", delay: index * 0.25 }}
                />
              </g>
            ))}
          </svg>

          {PARTICIPANTS.map((item, index) => (
            <motion.div
              key={item.title}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.15 + index * 0.08 }}
              className={cn("relative w-full max-w-[136px]", item.area)}
            >
              <div className="rounded-2xl border border-border bg-background/95 p-2.5 text-center shadow-sm sm:p-3">
                <span
                  className={cn(
                    "mx-auto flex size-8 items-center justify-center rounded-xl border sm:size-9",
                    item.tone,
                  )}
                >
                  <item.icon className="size-4" />
                </span>
                <p className="mt-2 text-[11px] font-bold leading-tight sm:text-[12px]">{item.title}</p>
                <p className="mt-0.5 text-[9px] leading-tight text-muted-foreground sm:text-[10px]">
                  {item.detail}
                </p>
              </div>
            </motion.div>
          ))}

          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 col-start-2 row-start-2 w-full max-w-[168px]"
          >
            <div className="rounded-[24px] border border-primary/20 bg-card p-3 text-center shadow-[0_16px_40px_-28px_oklch(0.525_0.205_24/0.85)]">
              <span className="relative mx-auto flex size-11 items-center justify-center">
                <span aria-hidden className="absolute inset-0 rounded-full bg-primary/8" />
                <span aria-hidden className="pulse-ring absolute inset-0 rounded-full" />
                <Droplets className="relative size-6 text-primary" />
              </span>
              <p className="mt-1.5 font-display text-[13px] font-extrabold leading-none tracking-tight">
                Life<span className="text-primary">Link</span>
              </p>
              <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Coordination layer
              </p>
            </div>
          </motion.div>
        </div>

        <div className="mt-4 grid gap-2 border-t border-border/70 pt-3 text-[10.5px] leading-4 text-muted-foreground sm:grid-cols-3">
          {[
            "Verified organizations only",
            "Role-based access",
            "Audit-logged actions",
          ].map((line) => (
            <span key={line} className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3 shrink-0 text-teal-600" />
              {line}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Medical records: Hospital A → LifeLink ID → Donor → Hospital B
 * ------------------------------------------------------------------ */

const RECORD_STEPS = [
  { title: "Hospital A", detail: "Uploads a report", icon: Hospital, tone: "bg-primary/8 text-primary" },
  { title: "LifeLink ID", detail: "Links the document", icon: ScanLine, tone: "bg-sky-50 text-sky-800" },
  { title: "Donor", detail: "Sees their records", icon: HeartHandshake, tone: "bg-rose-50 text-rose-700" },
  { title: "Hospital B", detail: "Access after consent", icon: Stethoscope, tone: "bg-teal-50 text-teal-700" },
];

export function RecordsFlow() {
  const reduce = useReducedMotion();

  return (
    <div className="rounded-[28px] border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
          Record sharing path
        </p>
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          <Lock className="size-2.5" /> Consent + audit
        </span>
      </div>

      <div className="mt-5 space-y-2.5">
        {RECORD_STEPS.map((step, index) => (
          <div key={step.title}>
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-background p-3">
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", step.tone)}>
                <step.icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[12px] font-bold">{step.title}</p>
                <p className="text-[10.5px] text-muted-foreground">{step.detail}</p>
              </div>
              {index === RECORD_STEPS.length - 1 && (
                <span className="ml-auto shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-teal-800">
                  Permissioned
                </span>
              )}
            </div>
            {index < RECORD_STEPS.length - 1 && (
              <div className="flex justify-center py-1" aria-hidden>
                <motion.span
                  animate={reduce ? {} : { opacity: [0.35, 1, 0.35] }}
                  transition={{ duration: 2, repeat: Infinity, delay: index * 0.3 }}
                  className="h-4 w-px bg-gradient-to-b from-border via-primary/40 to-border"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      <p className="mt-4 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3 text-[10.5px] leading-5 text-amber-900">
        A LifeLink ID identifies a donor record. It never grants access on its own — a
        hospital still needs the required authorization before a permitted document can
        be opened, and every access is recorded.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Network: illustrative map-style diagram
 * ------------------------------------------------------------------ */

export function NetworkDiagram({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const nodes = [
    { label: "Hospital", x: "18%", y: "24%" },
    { label: "Blood bank", x: "68%", y: "16%" },
    { label: "Hospital", x: "40%", y: "52%" },
    { label: "Blood bank", x: "80%", y: "58%" },
    { label: "Ambulance", x: "22%", y: "76%" },
    { label: "Hospital", x: "62%", y: "84%" },
  ];

  return (
    <div
      className={cn(
        "relative aspect-[4/3] w-full overflow-hidden rounded-[28px] border border-border bg-[radial-gradient(circle_at_50%_45%,oklch(0.97_0.02_22),oklch(0.995_0.003_95))] sm:aspect-[16/11]",
        className,
      )}
    >
      <div aria-hidden className="absolute inset-0 bg-grid opacity-40" />
      <svg aria-hidden viewBox="0 0 100 75" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {[
          "M18 18 L68 12",
          "M18 18 L40 39",
          "M68 12 L80 43",
          "M40 39 L80 43",
          "M40 39 L22 57",
          "M80 43 L62 63",
          "M22 57 L62 63",
          "M40 39 L62 63",
        ].map((d, index) => (
          <motion.path
            key={d}
            d={d}
            fill="none"
            stroke="oklch(0.525 0.205 24 / 0.28)"
            strokeWidth="0.35"
            strokeDasharray="2 2.5"
            animate={reduce ? {} : { strokeDashoffset: [0, -18] }}
            transition={{ duration: 4, repeat: Infinity, ease: "linear", delay: index * 0.2 }}
          />
        ))}
      </svg>

      {nodes.map((node) => (
        <div
          key={`${node.label}-${node.x}`}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: node.x, top: node.y }}
        >
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-card/95 px-2 py-1 shadow-sm backdrop-blur-sm">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full rounded-full bg-primary/40" />
              <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
            </span>
            <span className="whitespace-nowrap text-[9px] font-semibold text-foreground/80 sm:text-[10px]">
              {node.label}
            </span>
          </div>
        </div>
      ))}

      <div className="absolute left-3 top-3 rounded-full border border-border bg-card/90 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        Illustrative network
      </div>
    </div>
  );
}
