import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

/**
 * Full-workspace map shell. The map fills the complete content area as the
 * background layer; every control and information panel floats above it.
 */
export function MapWorkspace({
  map,
  children,
  className,
  label = "Interactive map",
}: {
  map: ReactNode;
  children?: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <div
      data-testid="map-workspace"
      role="region"
      aria-label={label}
      className={cn(
        "relative isolate h-full min-h-0 w-full overflow-hidden bg-muted/40",
        className,
      )}
    >
      <div className="absolute inset-0 z-0">{map}</div>
      {children}
    </div>
  );
}

/**
 * Floating, collapsible information panel. On desktop it docks to the left
 * (or right) over the map. On mobile it becomes a compact bottom sheet. Long
 * content scrolls inside the panel and never pushes the panel outside the
 * viewport.
 */
export function MapPanel({
  title,
  subtitle,
  icon: Icon,
  side = "left",
  children,
  footer,
  defaultOpen = true,
  headerExtra,
  className,
  bodyClassName,
  ariaLabel,
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  side?: "left" | "right";
  children: ReactNode;
  footer?: ReactNode;
  defaultOpen?: boolean;
  headerExtra?: ReactNode;
  className?: string;
  bodyClassName?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      data-testid="map-panel"
      role="dialog"
      aria-label={ariaLabel ?? title}
      data-open={open ? "true" : "false"}
      className={cn(
        "pointer-events-auto absolute z-[1100] flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-card/92 shadow-2xl backdrop-blur-xl transition-[max-height] duration-300",
        // Mobile: compact bottom sheet that stays inside the viewport.
        "inset-x-2 bottom-2 max-h-[58dvh]",
        // Desktop: floating side panel with its own scroll area.
        "md:inset-x-auto md:bottom-auto md:top-3 md:max-h-[calc(100%-1.5rem)] md:w-[370px] md:max-w-[calc(100%-5.75rem)]",
        side === "left" ? "md:left-3" : "md:right-3",
        !open && "max-h-none md:max-h-none",
        className,
      )}
    >
      <div className="flex shrink-0 items-start gap-2.5 border-b border-border/60 px-3.5 py-3">
        {Icon && (
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold leading-5">{title}</p>
          {subtitle && (
            <p className="truncate text-[10.5px] leading-4 text-muted-foreground">{subtitle}</p>
          )}
        </div>
        {headerExtra}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={open ? "Collapse panel" : "Expand panel"}
          title={open ? "Collapse panel" : "Expand panel"}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
        </button>
      </div>

      {open && (
        <>
          <div
            className={cn(
              "min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-3.5 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]",
              bodyClassName,
            )}
          >
            {children}
          </div>
          {footer && (
            <div className="shrink-0 border-t border-border/60 bg-card/80 px-3.5 py-3">
              {footer}
            </div>
          )}
        </>
      )}
    </div>
  );
}
