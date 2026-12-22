import type { ReactNode } from "react";

/** Today's date in IST (YYYY-MM-DD). */
export function istToday(): string {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/** Current month in IST (YYYY-MM). */
export function istMonth(): string {
  return istToday().slice(0, 7);
}

export function AdminCard({
  title,
  description,
  children,
  className = "",
  id,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`min-w-0 scroll-mt-4 rounded-2xl border border-border bg-card p-4 sm:p-5 ${className}`}>
      {title && <h2 className="text-[14px] font-bold">{title}</h2>}
      {description && (
        <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">{description}</p>
      )}
      <div className={title || description ? "mt-3" : ""}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-background p-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-display text-[20px] font-extrabold leading-none">{value}</p>
      {hint && <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function BarChart({
  data,
  height = 110,
}: {
  data: Array<{ label: string; value: number }>;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((row) => row.value));
  return (
    <div className="flex items-end gap-2" style={{ height }}>
      {data.map((row) => {
        const pct = Math.round((row.value / max) * 100);
        return (
          <div key={row.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10px] font-semibold text-muted-foreground">{row.value}</span>
            <div
              className="w-full max-w-[44px] rounded-t-md bg-primary/80"
              style={{ height: `${Math.max(4, pct)}%` }}
              title={`${row.label}: ${row.value}`}
            />
            <span className="truncate text-[9.5px] text-muted-foreground">{row.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function PeriodTable({
  title,
  rows,
}: {
  title: string;
  rows: Array<{
    label: string;
    day: number;
    month: number;
    year: number;
    overall: number;
  }>;
}) {
  return (
    <>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[420px] text-left text-[11.5px]">
        <thead>
          <tr className="border-b border-border text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
            <th className="py-1.5 pr-2 font-semibold">{title}</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Today</th>
            <th className="py-1.5 pr-2 text-right font-semibold">This month</th>
            <th className="py-1.5 pr-2 text-right font-semibold">This year</th>
            <th className="py-1.5 text-right font-semibold">Overall</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-border/60 last:border-0">
              <td className="py-1.5 pr-2 font-medium">{row.label}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{row.day}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{row.month}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums">{row.year}</td>
              <td className="py-1.5 text-right font-semibold tabular-nums">{row.overall}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="space-y-2 sm:hidden">
      {rows.map((row) => (
        <div key={row.label} className="rounded-xl border border-border bg-background p-2.5">
          <p className="text-[11.5px] font-semibold">{row.label}</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Today</span>
              <span className="tabular-nums">{row.day}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">This month</span>
              <span className="tabular-nums">{row.month}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">This year</span>
              <span className="tabular-nums">{row.year}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Overall</span>
              <span className="font-semibold tabular-nums">{row.overall}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
    </>
  );
}

export const selectClass =
  "h-9 w-full rounded-lg border border-border bg-background px-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40";
