import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BatchDeadlineEditor, BloodTypeCoverage } from "@/components/lifelink/StockWatchPanels";
import {
  BloodGroupChip,
  DemoDataBanner,
  EmptyState,
} from "@/components/lifelink/ui-bits";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BLOOD_GROUPS,
  COMPONENTS,
  COMPONENT_LABELS,
  formatDate,
  type Component,
} from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  Droplets,
  HeartHandshake,
  Loader2,
  MapPin,
  PackagePlus,
  Phone,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { plusDays, today, type HospitalOrg } from "./shared";

export function StorageSection({ org }: { org: HospitalOrg }) {
  const myStock = useQuery(api.inventory.listForOrg, {});
  const stockAlerts = useQuery(api.inventory.openStockAlerts, {});
  const inboundAlerts = useQuery(api.inventory.inboundStockAlerts, {});
  const coverage = useQuery(api.inventory.typeCoverage, {});
  const addStock = useMutation(api.inventory.addStock);
  const offerStockHelp = useMutation(api.inventory.offerStockHelp);

  const [helpBusy, setHelpBusy] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchForm, setBatchForm] = useState({
    bloodGroup: "O+",
    component: "red_cells" as Component,
    unitsAvailable: "4",
    collectionDate: today(),
    expiryDate: plusDays(35),
    storageLocation: "Hospital blood bank · 2–6 °C",
    lowStockThreshold: "3",
  });

  const openAlerts = useMemo(
    () => (stockAlerts ?? []).filter((a) => a.status === "open"),
    [stockAlerts],
  );

  const groupedStorage = useMemo(() => {
    const map = new Map<
      string,
      {
        bloodGroup: string;
        component: Component;
        free: number;
        threshold: number;
        earliestExpiry: string;
      }
    >();
    for (const batch of myStock ?? []) {
      const key = `${batch.bloodGroup}:${batch.component}`;
      const existing = map.get(key);
      if (existing) {
        existing.free += Math.max(0, batch.free);
        existing.threshold = Math.max(existing.threshold, batch.lowStockThreshold);
        if (batch.expiryDate < existing.earliestExpiry) existing.earliestExpiry = batch.expiryDate;
      } else {
        map.set(key, {
          bloodGroup: batch.bloodGroup,
          component: batch.component as Component,
          free: Math.max(0, batch.free),
          threshold: batch.lowStockThreshold,
          earliestExpiry: batch.expiryDate,
        });
      }
    }
    return [...map.values()].sort(
      (a, b) =>
        a.bloodGroup.localeCompare(b.bloodGroup) || a.component.localeCompare(b.component),
    );
  }, [myStock]);

  const submitBatch = async () => {
    setBatchError(null);
    setBatchBusy(true);
    try {
      await addStock({
        bloodGroup: batchForm.bloodGroup as (typeof BLOOD_GROUPS)[number],
        component: batchForm.component,
        unitsAvailable: Number(batchForm.unitsAvailable),
        collectionDate: batchForm.collectionDate,
        expiryDate: batchForm.expiryDate,
        storageLocation: batchForm.storageLocation,
        lowStockThreshold: Number(batchForm.lowStockThreshold),
      });
      toast("Units added to hospital storage", {
        description:
          "The batch was written to the shared ledger. If a group is at its threshold, the network request is raised automatically.",
      });
    } catch (err) {
      setBatchError(friendlyError(err, "Could not record the batch."));
    } finally {
      setBatchBusy(false);
    }
  };

  const offerHelpOnAlert = async (alertId: Id<"stockAlerts">) => {
    setHelpBusy(alertId);
    try {
      await offerStockHelp({ alertId });
      toast.success("Offer sent", {
        description:
          "The requesting hospital has your organization's contact details, and theirs is unlocked for you here.",
      });
    } catch (err) {
      toast.error("Could not send your offer", {
        description: friendlyError(err),
      });
    } finally {
      setHelpBusy(null);
    }
  };

  return (
    <div className="mt-4 space-y-4">
      {(myStock ?? []).some((b) => b.isDemo) && <DemoDataBanner />}

      <BloodTypeCoverage coverage={coverage} city={org?.city} roleLabel="Hospital" />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-[14px] font-bold">Hospital blood storage</h2>
              <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
                Unreserved units per group and component. Each group is re-checked against its
                threshold every time stock changes.
              </p>
            </div>
            <span className="w-fit shrink-0 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
              {org?.city ?? "—"} region
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {myStock === undefined ? (
              <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading storage…
              </div>
            ) : groupedStorage.length === 0 ? (
              <EmptyState
                icon={Droplets}
                title="No hospital stock recorded yet"
                description="Record received units to start monitoring this hospital's storage. Threshold alerts raise themselves as soon as a group runs low."
              />
            ) : (
              groupedStorage.map((row) => {
                const low = row.free <= row.threshold;
                return (
                  <div
                    key={`${row.bloodGroup}:${row.component}`}
                    className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <BloodGroupChip group={row.bloodGroup} size="sm" />
                      <div>
                        <p className="text-[12px] font-semibold">
                          {COMPONENT_LABELS[row.component]}
                        </p>
                        <p className="text-[10.5px] text-muted-foreground">
                          Earliest expiry {formatDate(row.earliestExpiry)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span
                        className={
                          low ? "font-semibold text-amber-700" : "font-semibold text-teal-700"
                        }
                      >
                        {row.free} free
                      </span>
                      <span className="text-muted-foreground">/ threshold {row.threshold}</span>
                      {low && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-800">
                          Low
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-[14px] font-bold">Record received units</h2>
          <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
            Every batch is written to the shared inventory ledger. Recording a low batch triggers
            the automatic network request immediately.
          </p>
          <form
            className="mt-4 space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              void submitBatch();
            }}
          >
            {batchError && (
              <Alert variant="destructive">
                <AlertDescription>{batchError}</AlertDescription>
              </Alert>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Blood group</Label>
                <Select
                  value={batchForm.bloodGroup}
                  onValueChange={(v) => setBatchForm((p) => ({ ...p, bloodGroup: v }))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BLOOD_GROUPS.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Component</Label>
                <Select
                  value={batchForm.component}
                  onValueChange={(v) =>
                    setBatchForm((p) => ({ ...p, component: v as Component }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPONENTS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {COMPONENT_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hosp-stock-units">Units received</Label>
                <Input
                  id="hosp-stock-units"
                  type="number"
                  min={1}
                  max={20}
                  value={batchForm.unitsAvailable}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, unitsAvailable: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hosp-stock-threshold">Low-stock threshold</Label>
                <Input
                  id="hosp-stock-threshold"
                  type="number"
                  min={0}
                  value={batchForm.lowStockThreshold}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, lowStockThreshold: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hosp-stock-collected">Collection date</Label>
                <Input
                  id="hosp-stock-collected"
                  type="date"
                  max={today()}
                  value={batchForm.collectionDate}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, collectionDate: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hosp-stock-expiry">Expiry date</Label>
                <Input
                  id="hosp-stock-expiry"
                  type="date"
                  min={today()}
                  value={batchForm.expiryDate}
                  onChange={(e) => setBatchForm((p) => ({ ...p, expiryDate: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="hosp-stock-location">Storage location</Label>
                <Input
                  id="hosp-stock-location"
                  value={batchForm.storageLocation}
                  onChange={(e) =>
                    setBatchForm((p) => ({ ...p, storageLocation: e.target.value }))
                  }
                />
              </div>
            </div>
            <Button type="submit" className="h-10 w-full gap-2" disabled={batchBusy}>
              {batchBusy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <PackagePlus className="size-4" />
              )}
              Add batch to storage
            </Button>
          </form>
        </section>
      </div>

      <BatchDeadlineEditor batches={myStock} roleLabel="Hospital" />

      <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
        <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.1em] text-amber-900">
          <AlertTriangle className="size-3.5" /> Automatic network requests
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-amber-900/80">
          Before this hospital runs out, the alert reaches your own staff, every other verified
          hospital in {org?.city ?? "the region"}, the Red Cross sources in the city, and compatible
          donors. A batch that passes its storage deadline counts as unusable stock, so that raises
          the same request automatically — no one has to raise it by hand.
        </p>
        <div className="mt-2.5 space-y-2">
          {openAlerts.length === 0 ? (
            <p className="text-[11px] text-amber-800">
              No group is at its threshold, so nothing is being requested.
            </p>
          ) : (
            openAlerts.map((a) => (
              <div key={a._id} className="rounded-lg bg-white/70 px-3 py-2">
                <p className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-amber-950">
                  <BloodGroupChip group={a.bloodGroup} size="sm" />
                  {COMPONENT_LABELS[a.component as Component]}
                  <span className="font-normal text-amber-800">
                    {a.freeUnits} free / threshold {a.threshold}
                  </span>
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-amber-800">
                    {a.level === "out" ? "Stock-out" : a.level}
                  </span>
                  {a.reason === "deadline" && (
                    <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-rose-800">
                      deadline
                    </span>
                  )}
                </p>
                <p className="mt-1 text-[10.5px] leading-4 text-amber-900/80">
                  Automatic request for {a.requestedUnits} unit(s) sent to {a.hospitalsRequested}{" "}
                  hospital(s), {a.redCrossRequested} Red Cross source(s) and {a.donorsNotified}{" "}
                  donor(s).
                </p>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          <RefreshCw className="size-3.5 text-primary" /> Requests from other hospitals
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
          Shared region: these hospitals in {org?.city ?? "your city"} are low on stock and the
          network asked your hospital to help if you can spare compatible units.
        </p>
        <div className="mt-2.5 space-y-2">
          {inboundAlerts === undefined ? (
            <div className="flex items-center gap-2 py-3 text-[11px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading network requests…
            </div>
          ) : inboundAlerts.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">
              No other hospital in your region is currently asking for help.
            </p>
          ) : (
            inboundAlerts.map((a) => (
              <div key={a._id} className="rounded-xl border border-border bg-background p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <BloodGroupChip group={a.bloodGroup} size="sm" />
                    <div>
                      <p className="text-[12px] font-semibold">{a.organizationName}</p>
                      <p className="text-[10.5px] text-muted-foreground">
                        {COMPONENT_LABELS[a.component as Component]} · {a.freeUnits} free · needs
                        about {a.requestedUnits} unit(s) · {a.city}
                      </p>
                    </div>
                  </div>
                  <span className="w-fit rounded-full bg-amber-100 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-800">
                    {a.level === "out" ? "Stock-out" : a.level}
                  </span>
                </div>
                {a.offeredHelp ? (
                  <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-2 text-[10.5px] leading-5 text-teal-900">
                    <p className="font-semibold">You offered to help · coordinating contact</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="size-3" />
                        {a.contactPerson ?? "Contact person not listed"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="size-3" />
                        {a.phone ? (
                          <a className="hover:underline" href={`tel:${a.phone}`}>
                            {a.phone}
                          </a>
                        ) : (
                          "Phone not listed"
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" />
                        {a.address ?? "Address not listed"}, {a.city}
                      </span>
                    </p>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 h-7 w-fit gap-1 text-[10px]"
                    disabled={helpBusy === a._id}
                    onClick={() => void offerHelpOnAlert(a._id)}
                  >
                    {helpBusy === a._id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <HeartHandshake className="size-3" />
                    )}
                    Offer help
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
