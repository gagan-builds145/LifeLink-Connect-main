import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import { Check, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

export type WorkflowStep = {
  title: string;
  body: string;
  icon: LucideIcon;
};

const TONES = {
  blood: {
    soft: "border-primary/15 bg-primary/[0.035]",
    doneIcon: "border-primary/25 bg-primary/10 text-primary",
    activeIcon:
      "border-primary bg-primary text-primary-foreground rounded-full",
    idleIcon: "border-border bg-card text-muted-foreground/70 rounded-full",
    badge: "bg-primary/10 text-primary",
    label: "text-primary",
    caption: "text-[13.5px] font-bold leading-snug",
    body: "text-[11px] leading-5 text-muted-foreground",
  },
  ambulance: {
    soft: "border-teal-200/60 bg-teal-50/40",
    doneIcon: "border-teal-400/30 bg-teal-50 text-teal-700 rounded-full",
    activeIcon:
      "border-teal-600 bg-teal-600 text-white rounded-full",
    idleIcon: "border-border bg-card text-muted-foreground/70 rounded-full",
    badge: "bg-teal-100 text-teal-700",
    label: "text-teal-700",
    caption: "text-[13.5px] font-bold leading-snug",
    body: "text-[11px] leading-5 text-muted-foreground",
  },
} as const;

/**
 * Self-playing walkthrough of a real workflow.
 * - 6 circular nodes, one lights up at a time (active).
 * - When a step finishes, its node shows a check mark (done).
 * - Caption fades in/out with each step.
 * - Reduced motion shows a plain list instead.
 */
export function WorkflowAnimation({
  steps,
  label,
  tone = "blood",
  className,
}: {
  steps: WorkflowStep[];
  label?: string;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const count = steps.length;
  const current = steps[active];
  const palette = TONES[tone];

  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => {
      setActive((v) => (v + 1) % count);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [reduce, count]);

  if (reduce) {
    return (
      <div className={cn("rounded-3xl border bg-card p-5", palette.soft, className)}>
        {label && (
          <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
            {label}
          </p>
        )}
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-card text-[10px] font-bold">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <p className="text-[12.5px] font-bold leading-snug">{step.title}</p>
                <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  const states = steps.map((_, i) => i < active ? "done" : i === active ? "active" : "idle");

  return (
    <div
      className={cn(
        "relative rounded-3xl border bg-card p-5 sm:p-6",
        palette.soft,
        className,
      )}
    >
      {label && (
        <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          {label}
        </p>
      )}

      {/* Nodes with 3-state coloring and check marks. */}
      <ol className="relative mt-5 grid grid-cols-6 gap-1" aria-hidden>
        {steps.map((step, index) => {
          const state = states[index];
          return (
            <li
              key={step.title}
              className={cn(
                "flex flex-col items-center gap-2.5",
                state === "active" && "opacity-100 transition-opacity duration-300",
                state === "done" && "opacity-80 transition-opacity duration-300",
                state === "idle" && "opacity-50 transition-opacity duration-300",
              )}
            >
              <span
                className={cn(
                  "relative z-10 flex size-11 items-center justify-center rounded-full border",
                  state === "active" && palette.activeIcon,
                  state === "done" && palette.doneIcon,
                  state === "idle" && palette.idleIcon,
                )}
              >
                {state === "done" ? (
                  <Check className="size-4" strokeWidth={3} />
                ) : (
                  <step.icon className="size-4" />
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {/* One caption at a time, fading. */}
      <div className="relative mt-4 min-h-[76px] sm:min-h-[80px]">
        <motion.div
          key={current.title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className={cn(
            "flex items-start gap-3",
            palette.caption,
          )}
        >
          {tone === "blood" ? (
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary">
              {String(active + 1).padStart(2, "0")}
            </span>
          ) : null}
          <div className="min-w-0">
            <p className={palette.caption}>{current.title}</p>
            <p className={palette.body}>{current.body}</p>
          </div>
        </motion.div>
      </div>

      <ol className="sr-only">
        {steps.map((step, index) => (
          <li key={step.title}>
            {index + 1}. {step.title}: {step.body}
          </li>
        ))}
      </ol>
    </div>
  );
}
