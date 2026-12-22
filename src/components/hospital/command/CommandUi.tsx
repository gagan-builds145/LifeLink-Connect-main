import { cn } from "@/lib/utils";
import { ArrowUpRight, Info, Search } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

/* ------------------------------------------------------------------ *\
 * Layout and small display primitives
 * ------------------------------------------------------------------ */

export const CHART_COLORS = ["#0369a1", "#0d9488", "#0b1f3a", "#d97706", "#64748b", "#7c3aed"];

export function CommandPanel({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_18px_45px_-38px_rgba(15,42,74,0.45)] sm:p-5",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-[14px] font-extrabold leading-tight text-[#0b1f3a] sm:text-[15px]">
            {title}
          </h2>
          {description ? (
            <p className="mt-1 max-w-2xl text-[11px] leading-4 text-slate-500">{description}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "navy" | "sky" | "teal" | "amber" | "muted";
}) {
  const tones: Record<string, string> = {
    default: "border-slate-200 bg-white text-[#0b1f3a]",
    navy: "border-[#0b1f3a] bg-[#0b1f3a] text-white",
    sky: "border-sky-200 bg-sky-50/70 text-sky-950",
    teal: "border-teal-200 bg-teal-50/70 text-teal-950",
    amber: "border-amber-200 bg-amber-50/70 text-amber-950",
    muted: "border-dashed border-slate-300 bg-slate-50/70 text-slate-700",
  };
  return (
    <div className={cn("min-w-0 rounded-xl border p-3", tones[tone])}>
      <p
        className={cn(
          "text-[9.5px] font-bold uppercase tracking-[0.09em]",
          tone === "navy"
            ? "text-sky-200/80"
            : tone === "amber"
              ? "text-amber-800/80"
              : tone === "muted"
                ? "text-slate-500"
                : "text-slate-500",
        )}
      >
        {label}
      </p>
      <p className="mt-1 break-words font-display text-[20px] font-extrabold leading-none tabular-nums sm:text-[22px]">
        {value}
      </p>
      {hint ? (
        <p
          className={cn(
            "mt-1.5 text-[10px] leading-4",
            tone === "navy" ? "text-sky-100/70" : "text-slate-500",
          )}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function MissingValue({ label = "Not tracked" }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center rounded-full border border-dashed border-slate-300 bg-slate-50 px-2 py-0.5 text-[9.5px] font-semibold text-slate-500"
      title="This field is not stored by the current backend"
    >
      {label}
    </span>
  );
}

export function UnavailableNote({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "amber";
}) {
  const Icon = Info;
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[10.5px] leading-4",
        tone === "amber"
          ? "border-amber-200 bg-amber-50/70 text-amber-950"
          : "border-sky-200 bg-sky-50/60 text-sky-950",
      )}
    >
      <Icon className="mt-0.5 size-3.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-7 text-center">
      <p className="font-display text-[13.5px] font-bold text-[#0b1f3a]">{title}</p>
      {description ? (
        <p className="mx-auto mt-1 max-w-md text-[11px] leading-4 text-slate-500">{description}</p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function AdminLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      {children}
      <ArrowUpRight className="size-3" />
    </Link>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="relative min-w-0 flex-1 sm:min-w-[190px]">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-[11.5px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
      />
    </div>
  );
}

export const selectClass =
  "h-9 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] text-slate-700 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100";

export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>
  );
}

export function Segmented({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: string; label: string; count?: number }>;
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1"
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-lg px-2.5 py-1.5 text-[10.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
              active
                ? "bg-white text-sky-900 shadow-sm"
                : "text-slate-500 hover:text-slate-800",
            )}
          >
            {option.label}
            {option.count != null ? (
              <span className="ml-1 tabular-nums opacity-70">{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ *\
 * Charts (real values only)
 * ------------------------------------------------------------------ */

type ChartDatum = { label: string; value: number };

function accessibleSummary(label: string, data: ChartDatum[], formatValue: (value: number) => string) {
  return `${label}: ${data.map((row) => `${row.label} ${formatValue(row.value)}`).join(", ")}`;
}

export function BarChart({
  data,
  height = 150,
  formatValue = (value) => String(value),
  label,
  emptyLabel = "No data",
  colors,
}: {
  data: ChartDatum[];
  height?: number;
  formatValue?: (value: number) => string;
  label: string;
  emptyLabel?: string;
  colors?: string[];
}) {
  if (data.length === 0) {
    return <p className="py-6 text-center text-[11px] text-slate-500">{emptyLabel}</p>;
  }
  const max = Math.max(1, ...data.map((row) => row.value));
  return (
    <figure className="min-w-0">
      <div
        role="img"
        aria-label={accessibleSummary(label, data, formatValue)}
        className="flex items-end gap-1.5 sm:gap-2.5"
        style={{ height }}
      >
        {data.map((row, index) => {
          const pct = row.value === 0 ? 0 : Math.max(3, (row.value / max) * 100);
          const color = colors?.[index % colors.length] ?? CHART_COLORS[index % CHART_COLORS.length];
          return (
            <div
              key={`${row.label}-${index}`}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="max-w-full truncate text-[9px] font-semibold tabular-nums text-slate-500">
                {formatValue(row.value)}
              </span>
              <div className="flex w-full flex-1 items-end justify-center">
                <div
                  className="w-full max-w-[42px] rounded-t-md transition-all duration-500"
                  style={{ height: `${pct}%`, backgroundColor: color, minHeight: row.value > 0 ? 3 : 0 }}
                />
              </div>
              <span className="w-full truncate text-center text-[9px] leading-3 text-slate-500">
                {row.label}
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="sr-only">{accessibleSummary(label, data, formatValue)}</figcaption>
    </figure>
  );
}

export function LineChart({
  data,
  height = 150,
  formatValue = (value) => String(value),
  label,
  emptyLabel = "No data",
}: {
  data: ChartDatum[];
  height?: number;
  formatValue?: (value: number) => string;
  label: string;
  emptyLabel?: string;
}) {
  if (data.length === 0) {
    return <p className="py-6 text-center text-[11px] text-slate-500">{emptyLabel}</p>;
  }
  const width = 360;
  const padLeft = 34;
  const padRight = 12;
  const padTop = 16;
  const padBottom = 30;
  const chartHeight = 130;
  const max = Math.max(1, ...data.map((row) => row.value));
  const innerWidth = width - padLeft - padRight;
  const stepX = data.length > 1 ? innerWidth / (data.length - 1) : 0;
  const points = data.map((row, index) => {
    const x = data.length > 1 ? padLeft + stepX * index : padLeft + innerWidth / 2;
    const y = padTop + chartHeight - (row.value / max) * chartHeight;
    return { ...row, x, y };
  });
  const linePath = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const showEvery = data.length > 8 ? 2 : 1;

  return (
    <figure className="min-w-0">
      <svg
        viewBox={`0 0 ${width} ${padTop + chartHeight + padBottom}`}
        role="img"
        aria-label={accessibleSummary(label, data, formatValue)}
        className="h-auto w-full"
        style={{ maxHeight: height + 40 }}
      >
        {[0, 0.5, 1].map((fraction) => {
          const y = padTop + chartHeight - fraction * chartHeight;
          return (
            <g key={fraction}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#e2e8f0"
                strokeWidth="1"
                strokeDasharray={fraction === 0 ? undefined : "3 4"}
              />
              <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b">
                {formatValue(Math.round(max * fraction))}
              </text>
            </g>
          );
        })}
        <path d={linePath} fill="none" stroke="#0369a1" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((point, index) => (
          <g key={`${point.label}-${index}`}>
            <circle cx={point.x} cy={point.y} r="3" fill="#ffffff" stroke="#0d9488" strokeWidth="2" />
            {index % showEvery === 0 || index === points.length - 1 ? (
              <text
                x={point.x}
                y={padTop + chartHeight + 16}
                textAnchor="middle"
                fontSize="9"
                fill="#64748b"
              >
                {point.label}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
      <figcaption className="sr-only">{accessibleSummary(label, data, formatValue)}</figcaption>
    </figure>
  );
}

export function DonutChart({
  segments,
  centerValue,
  centerLabel,
  formatValue = (value) => String(value),
  label,
}: {
  segments: Array<{ label: string; value: number; color?: string }>;
  centerValue: string;
  centerLabel: string;
  formatValue?: (value: number) => string;
  label: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <figure className="flex min-w-0 flex-wrap items-center justify-center gap-4 sm:justify-start">
      <div className="relative size-[136px] shrink-0">
        <svg
          viewBox="0 0 120 120"
          role="img"
          aria-label={`${label}: ${segments.map((s) => `${s.label} ${formatValue(s.value)}`).join(", ") || "no data"}`}
          className="size-full"
        >
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="16" />
          {total > 0 &&
            segments.map((segment, index) => {
              if (segment.value <= 0) return null;
              const length = (segment.value / total) * circumference;
              const dashOffset = -offset;
              offset += length;
              return (
                <circle
                  key={segment.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={segment.color ?? CHART_COLORS[index % CHART_COLORS.length]}
                  strokeWidth="16"
                  strokeDasharray={`${length} ${Math.max(0, circumference - length)}`}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 60 60)"
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="max-w-[86px] truncate font-display text-[19px] font-extrabold leading-none text-[#0b1f3a]">
            {centerValue}
          </span>
          <span className="mt-1 max-w-[86px] text-[9px] font-semibold leading-3 text-slate-500">
            {centerLabel}
          </span>
        </div>
      </div>
      <ul className="min-w-0 space-y-1.5">
        {segments.length === 0 ? (
          <li className="text-[10.5px] text-slate-500">No data recorded.</li>
        ) : (
          segments.map((segment, index) => (
            <li key={segment.label} className="flex items-center gap-2 text-[10.5px]">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: segment.color ?? CHART_COLORS[index % CHART_COLORS.length] }}
              />
              <span className="min-w-0 truncate text-slate-600">{segment.label}</span>
              <span className="ml-auto pl-2 font-semibold tabular-nums text-[#0b1f3a]">
                {formatValue(segment.value)}
              </span>
            </li>
          ))
        )}
      </ul>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  );
}

export function ProgressBar({
  label,
  value,
  max,
  valueLabel,
}: {
  label: string;
  value: number;
  max: number;
  valueLabel?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-[10.5px]">
        <span className="truncate font-semibold text-slate-700">{label}</span>
        <span className="shrink-0 tabular-nums text-slate-500">
          {valueLabel ?? `${value}/${max}`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueLabel ?? `${value} of ${max}`}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-sky-600 to-teal-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function PaginationNote({ shown, total }: { shown: number; total: number }) {
  if (total === 0) return null;
  return (
    <p className="mt-2 text-[10px] text-slate-500">
      Showing {shown} of {total} record{total === 1 ? "" : "s"}.
    </p>
  );
}
