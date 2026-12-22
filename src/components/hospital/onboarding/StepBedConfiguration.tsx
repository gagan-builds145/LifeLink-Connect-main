import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  bedCategoryAvailable,
  bedSummary,
  createBedCategory,
  formatCount,
  parseAmount,
  type BedCategoryDraft,
} from "@/lib/hospitalOnboarding";
import { cn } from "@/lib/utils";
import { BedDouble, Plus, Trash2, TriangleAlert } from "lucide-react";
import { PreviewNotice, SectionHeading } from "./OnboardingShell";

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "navy" | "blue" | "teal" | "slate";
}) {
  const tones = {
    navy: "from-[#0b2442] to-[#123a5c] text-white",
    blue: "from-sky-50 to-white text-sky-900 border-sky-100",
    teal: "from-teal-50 to-white text-teal-900 border-teal-100",
    slate: "from-slate-50 to-white text-slate-800 border-slate-200",
  } as const;
  return (
    <div className={cn("rounded-xl border border-transparent bg-gradient-to-br p-3", tones[tone])}>
      <p className={cn("text-[9px] font-bold uppercase tracking-[0.12em]", tone === "navy" ? "text-sky-200/80" : "text-muted-foreground")}>
        {label}
      </p>
      <p className="mt-1 font-display text-[22px] font-extrabold leading-none tabular-nums">{formatCount(value)}</p>
    </div>
  );
}

export function StepBedConfiguration({
  capacity,
  categories,
  onCapacityChange,
  onChange,
}: {
  capacity: string;
  categories: BedCategoryDraft[];
  onCapacityChange: (value: string) => void;
  onChange: (next: BedCategoryDraft[]) => void;
}) {
  const summary = bedSummary(categories);
  const capacityValue = parseAmount(capacity);
  const overCapacity = capacityValue > 0 && summary.total > capacityValue;
  const underCapacity = capacityValue > 0 && summary.total < capacityValue;
  const capacityMismatch = overCapacity || underCapacity;
  const occupancy = summary.total > 0 ? Math.round((summary.occupied / summary.total) * 100) : 0;

  const update = (id: string, patch: Partial<BedCategoryDraft>) => {
    onChange(categories.map((category) => (category.id === id ? { ...category, ...patch } : category)));
  };

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Stage 3 · Capacity"
        title="Configure hospital beds"
        description="Set the overall capacity and add every bed category. Available beds are calculated as total minus occupied and unavailable beds."
        aside={
          <Button
            type="button"
            variant="outline"
            onClick={() => onChange([...categories, createBedCategory()])}
            className="h-10 gap-1.5 border-sky-300 text-[11.5px] font-bold text-sky-800 hover:bg-sky-50"
          >
            <Plus className="size-4" />
            Add bed category
          </Button>
        }
      />

      <PreviewNotice>
        Bed categories are saved to the hospital account when you complete registration.
      </PreviewNotice>

      <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
        <div className="rounded-2xl border border-border bg-white p-4">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <BedDouble className="size-4" />
            </span>
            <div>
              <h3 className="text-[12px] font-bold text-[#0b1f3a]">Hospital bed capacity</h3>
              <p className="text-[10px] text-muted-foreground">All categories must fit inside this number.</p>
            </div>
          </div>
          <div className="mt-3">
            <Label htmlFor="bed-capacity" className="text-[11px] font-semibold">
              Total hospital beds
            </Label>
            <Input
              id="bed-capacity"
              type="number"
              min={0}
              inputMode="numeric"
              value={capacity}
              onChange={(event) => onCapacityChange(event.target.value)}
              className={cn("mt-1.5 h-11 font-display text-[18px] font-bold tabular-nums", capacityMismatch && "border-destructive/60")}
            />
            <p className="mt-1 text-[9.5px] leading-4 text-muted-foreground">
              Categories configured: <span className="font-bold tabular-nums">{formatCount(summary.total)}</span>
            </p>
            {overCapacity ? (
              <p className="mt-1.5 flex items-start gap-1 rounded-lg bg-destructive/5 px-2 py-1.5 text-[9.5px] leading-4 text-destructive">
                <TriangleAlert className="mt-0.5 size-3 shrink-0" />
                Category totals exceed the hospital capacity by {formatCount(summary.total - capacityValue)} beds. Lower category totals or raise the capacity.
              </p>
            ) : underCapacity ? (
              <p className="mt-1.5 flex items-start gap-1 rounded-lg bg-amber-50 px-2 py-1.5 text-[9.5px] leading-4 text-amber-800">
                <TriangleAlert className="mt-0.5 size-3 shrink-0" />
                Category totals are {formatCount(capacityValue - summary.total)} beds short of the hospital capacity. Add beds to categories or lower the capacity.
              </p>
            ) : null}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Stat label="Category total" value={summary.total} tone="navy" />
            <Stat label="Occupied" value={summary.occupied} tone="blue" />
            <Stat label="Available" value={summary.available} tone="teal" />
            <Stat label="Unavailable" value={summary.unavailable} tone="slate" />
          </div>
          <div className="mt-3">
            <div className="flex items-center justify-between text-[9.5px] font-semibold text-muted-foreground">
              <span>Occupancy</span>
              <span className="tabular-nums">{occupancy}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-sky-100">
              <div className="h-full rounded-full bg-gradient-to-r from-sky-600 to-teal-500" style={{ width: `${Math.min(100, occupancy)}%` }} />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-white p-4">
          <h3 className="text-[12px] font-bold text-[#0b1f3a]">Bed mix by category</h3>
          <p className="text-[10px] text-muted-foreground">Occupied, available and unavailable beds per category.</p>
          <div className="mt-3 space-y-2.5">
            {categories.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[10.5px] text-muted-foreground">
                Add a bed category to see the breakdown.
              </p>
            ) : null}
            {categories.map((category) => {
              const total = parseAmount(category.total);
              const occupied = parseAmount(category.occupied);
              const unavailable = parseAmount(category.unavailable);
              const available = bedCategoryAvailable(category);
              const occupiedPct = total > 0 ? (occupied / total) * 100 : 0;
              const unavailablePct = total > 0 ? (unavailable / total) * 100 : 0;
              return (
                <div key={category.id}>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="truncate font-semibold text-foreground">{category.name || "Unnamed category"}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatCount(occupied)} / {formatCount(total)}
                    </span>
                  </div>
                  <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-sky-600" style={{ width: `${occupiedPct}%` }} />
                    <div className="h-full bg-slate-400" style={{ width: `${unavailablePct}%` }} />
                  </div>
                  <div className="mt-0.5 flex items-center gap-3 text-[8.5px] text-muted-foreground">
                    <span><span className="mr-1 inline-block size-1.5 rounded-full bg-sky-600" />Occupied {occupied}</span>
                    <span><span className="mr-1 inline-block size-1.5 rounded-full bg-teal-500" />Available {available}</span>
                    <span><span className="mr-1 inline-block size-1.5 rounded-full bg-slate-400" />Unavailable {unavailable}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {categories.map((category, index) => {
          const total = parseAmount(category.total);
          const occupied = parseAmount(category.occupied);
          const unavailable = parseAmount(category.unavailable);
          const invalid = occupied + unavailable > total || occupied > total || unavailable > total;
          return (
            <div key={category.id} className="rounded-2xl border border-border bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-[#0b1f3a]">
                  {category.name.trim() || `Bed category ${index + 1}`}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-[9.5px] text-muted-foreground hover:text-destructive"
                  onClick={() => onChange(categories.filter((item) => item.id !== category.id))}
                >
                  <Trash2 className="size-3" />
                  Remove
                </Button>
              </div>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
                <div className="lg:col-span-2">
                  <Label htmlFor={`bed-name-${category.id}`} className="text-[9.5px] font-semibold text-muted-foreground">
                    Category name
                  </Label>
                  <Input
                    id={`bed-name-${category.id}`}
                    value={category.name}
                    onChange={(event) => update(category.id, { name: event.target.value })}
                    placeholder="e.g. ICU"
                    className="mt-1 h-9 text-[11px]"
                  />
                </div>
                <div className="lg:col-span-2">
                  <Label htmlFor={`bed-dept-${category.id}`} className="text-[9.5px] font-semibold text-muted-foreground">
                    Description / department
                  </Label>
                  <Input
                    id={`bed-dept-${category.id}`}
                    value={category.department}
                    onChange={(event) => update(category.id, { department: event.target.value })}
                    placeholder="e.g. Critical Care"
                    className="mt-1 h-9 text-[11px]"
                  />
                </div>
                {(
                  [
                    { key: "total", label: "Total" },
                    { key: "occupied", label: "Occupied" },
                    { key: "unavailable", label: "Unavailable" },
                  ] as const
                ).map((field) => (
                  <div key={field.key}>
                    <Label htmlFor={`bed-${field.key}-${category.id}`} className="text-[9.5px] font-semibold text-muted-foreground">
                      {field.label}
                    </Label>
                    <Input
                      id={`bed-${field.key}-${category.id}`}
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={category[field.key]}
                      onChange={(event) => update(category.id, { [field.key]: event.target.value })}
                      className={cn("mt-1 h-9 text-[11px] tabular-nums", invalid && "border-destructive/50")}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[9.5px]">
                <span className="font-semibold text-teal-700">
                  Available beds: <span className="tabular-nums">{bedCategoryAvailable(category)}</span>
                </span>
                {invalid ? (
                  <span className="font-medium text-destructive">
                    Occupied and unavailable beds cannot exceed the total.
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
