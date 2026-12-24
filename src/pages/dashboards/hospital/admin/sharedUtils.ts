/** Today's date in IST (YYYY-MM-DD). */
export function istToday(): string {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/** Current month in IST (YYYY-MM). */
export function istMonth(): string {
  return istToday().slice(0, 7);
}

export const selectClass =
  "h-9 w-full rounded-lg border border-border bg-background px-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40";
