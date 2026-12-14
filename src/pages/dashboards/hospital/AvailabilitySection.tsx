import { api } from "@/convex/_generated/api";
import {
  BloodGroupChip,
  DemoBadge,
  DemoDataBanner,
  EmptyState,
  VerifiedBadge,
} from "@/components/lifelink/ui-bits";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BLOOD_GROUPS,
  CITIES,
  COMPONENT_LABELS,
  formatDate,
  type Component,
} from "@/lib/blood";
import { useQuery } from "convex/react";
import { Info, Loader2, Search } from "lucide-react";
import { useMemo, useState } from "react";

export function AvailabilitySection() {
  const stock = useQuery(api.inventory.publicStock, {});
  const [stockGroup, setStockGroup] = useState("all");
  const [stockCity, setStockCity] = useState("all");

  const filteredStock = useMemo(
    () =>
      (stock ?? [])
        .filter((s) => (stockGroup === "all" ? true : s.bloodGroup === stockGroup))
        .filter((s) => (stockCity === "all" ? true : s.city === stockCity)),
    [stock, stockGroup, stockCity],
  );

  return (
    <div className="mt-4 space-y-4">
      {(stock ?? []).some((s) => s.isDemo) && <DemoDataBanner />}

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[14px] font-bold">Reported partner availability</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            Verified Red Cross branches and blood banks only. Stock is reported, not reserved for
            your hospital.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={stockGroup} onValueChange={setStockGroup}>
            <SelectTrigger className="h-9 w-[130px] text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All groups</SelectItem>
              {BLOOD_GROUPS.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={stockCity} onValueChange={setStockCity}>
            <SelectTrigger className="h-9 w-[140px] text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All cities</SelectItem>
              {CITIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {stock === undefined ? (
        <div className="flex items-center justify-center gap-2 py-14 text-[12px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading reported availability…
        </div>
      ) : filteredStock.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No reported stock matches"
          description="Try another city or blood group. Only verified, unexpired stock appears."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStock.map((item) => (
            <div
              key={`${item.organizationId}-${item.bloodGroup}-${item.component}`}
              className="rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <BloodGroupChip group={item.bloodGroup} size="md" />
                  <div>
                    <p className="text-[12px] font-semibold leading-4">
                      {item.organizationName}
                    </p>
                    <p className="mt-0.5 text-[9.5px] text-muted-foreground">
                      {item.city} · {item.orgId}
                    </p>
                  </div>
                </div>
                {item.isDemo && <DemoBadge />}
              </div>
              <p className="mt-3 text-[11px]">{COMPONENT_LABELS[item.component as Component]}</p>
              <div className="mt-2 flex items-center justify-between text-[10.5px]">
                <span className="font-semibold text-teal-700">{item.units} unit(s) reported</span>
                <span className="text-muted-foreground">
                  updated {formatDate(item.lastUpdated)}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
                <VerifiedBadge />
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="rounded-2xl border border-border bg-muted/30 p-3 text-[10.5px] leading-5 text-muted-foreground">
        <Info className="mr-1 inline size-3" />
        Contact partner organizations through official channels. LifeLink does not expose donor
        identity or promise that reported stock remains available.
      </div>
    </div>
  );
}
