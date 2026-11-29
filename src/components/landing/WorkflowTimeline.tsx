import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";

export type WorkflowStep = {
  title: string;
  body: string;
  icon: LucideIcon;
};

/**
 * Horizontal sequence on desktop, vertical rail on mobile.
 * Numbers only — the arrows are decorative, so the order stays readable
 * for screen readers through the ordered list.
 */
export function WorkflowTimeline({
  steps,
  className,
  label,
}: {
  steps: WorkflowStep[];
  className?: string;
  label?: string;
}) {
  const reduce = useReducedMotion();

  return (
    <div className={cn("relative", className)}>
      {label && (
        <p className="mb-4 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          {label}
        </p>
      )}

      {/* Desktop: single horizontal sequence */}
      <ol className="relative hidden gap-3 lg:grid lg:grid-cols-6">
        <span
          aria-hidden
          className="absolute left-[26px] right-[26px] top-[19px] h-px bg-gradient-to-r from-primary/25 via-border to-primary/25"
        />
        {steps.map((step, index) => (
          <li key={step.title} className="relative">
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.4, delay: index * 0.07 }}
              className="relative flex h-full flex-col rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/25"
            >
              <div className="flex items-center gap-2">
                <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-card text-[10px] font-bold text-primary">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <step.icon className="size-4 text-primary/70" aria-hidden />
              </div>
              <p className="mt-3 text-[12.5px] font-bold leading-snug">{step.title}</p>
              <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">{step.body}</p>
            </motion.div>
          </li>
        ))}
      </ol>

      {/* Mobile / tablet: vertical rail */}
      <ol className="relative space-y-2.5 lg:hidden">
        <span
          aria-hidden
          className="absolute bottom-4 left-[19px] top-4 w-px bg-gradient-to-b from-primary/25 via-border to-transparent"
        />
        {steps.map((step, index) => (
          <li key={step.title} className="relative">
            <div className="flex gap-3 rounded-2xl border border-border bg-card p-3.5">
              <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-card text-[10px] font-bold text-primary">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[12.5px] font-bold leading-snug">
                  <step.icon className="size-3.5 shrink-0 text-primary/70" aria-hidden />
                  {step.title}
                </p>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{step.body}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
