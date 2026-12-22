/** Bed categories a hospital can list for donors. */
export const BED_FIELDS = [
  { key: "general", label: "General ward" },
  { key: "icu", label: "ICU" },
  { key: "emergency", label: "Emergency" },
  { key: "maternity", label: "Maternity" },
  { key: "pediatric", label: "Pediatric" },
  { key: "private", label: "Private rooms" },
] as const;

export type BedKey = (typeof BED_FIELDS)[number]["key"];
export type BedCounts = Partial<Record<BedKey, number>>;

export type BedEntry = { key: BedKey; label: string; count: number };

/** Only the bed types the hospital has filled in, in a fixed display order. */
export function bedEntries(beds?: BedCounts | null): BedEntry[] {
  if (!beds) return [];
  const rows: BedEntry[] = [];
  for (const field of BED_FIELDS) {
    const count = beds[field.key];
    if (typeof count === "number") {
      rows.push({ key: field.key, label: field.label, count });
    }
  }
  return rows;
}
