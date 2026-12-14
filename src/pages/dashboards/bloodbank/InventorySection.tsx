import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BatchDeadlineEditor, BloodTypeCoverage } from "@/components/lifelink/StockWatchPanels";
import { BloodGroupChip, DemoDataBanner, EmptyState } from "@/components/lifelink/ui-bits";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  COMPONENT_LABELS,
  formatDate,
  formatDateTime,
  formatRelative,
  type Component,
} from "@/lib/blood";
import { useQuery } from "convex/react";
import { Droplets, Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { AddStockDialog, MovementDialog } from "./dialogs";
import type { BloodBankOrg } from "./shared";

type MoveBatch = {
  _id: Id<"inventory">;
  bloodGroup: string;
  component: string;
  batchRef: string;
  free: number;
} | null;

export function InventorySection({ org }: { org: BloodBankOrg }) {
  const inventory = useQuery(api.inventory.listForOrg, {});
  const transactions = useQuery(api.inventory.transactions, {});
  const coverage = useQuery(api.inventory.typeCoverage, {});

  const [addStockOpen, setAddStockOpen] = useState(false);
  const [moveBatch, setMoveBatch] = useState<MoveBatch>(null);

  return (
    <div className="mt-4 space-y-4">
      {(inventory ?? []).some((item) => item.isDemo) && <DemoDataBanner />}

      <BloodTypeCoverage coverage={coverage} city={org?.city} roleLabel="Blood Bank" />

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14px] font-bold">Shared blood inventory</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            Verified batches only. Reservations are transactional; negative inventory is
            impossible.
          </p>
        </div>
        <Button size="sm" className="w-fit gap-1.5" onClick={() => setAddStockOpen(true)}>
          <Plus className="size-3.5" /> Add stock
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {inventory === undefined ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading inventory…
          </div>
        ) : inventory.length === 0 ? (
          <EmptyState
            icon={Droplets}
            title="No inventory batches yet"
            description="Add the first verified batch after a collection, or load demo data to explore the screens."
            action={
              <Button size="sm" onClick={() => setAddStockOpen(true)}>
                Add stock
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Batch / group</TableHead>
                  <TableHead>Component</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead>Storage</TableHead>
                  <TableHead>Flags</TableHead>
                  <TableHead className="text-right">Movement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventory.map((item) => (
                  <TableRow key={item._id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <BloodGroupChip group={item.bloodGroup} size="sm" />
                        <div>
                          <p className="text-[11px] font-semibold">{item.batchRef}</p>
                          <p className="text-[9.5px] text-muted-foreground">
                            {item.verified ? "Verified" : "Unverified"} · updated{" "}
                            {formatRelative(item.lastUpdated)}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-[11px]">
                      {COMPONENT_LABELS[item.component as Component]}
                    </TableCell>
                    <TableCell>
                      <p className="text-[11px] font-medium">{item.unitsAvailable} total</p>
                      <p className="text-[9.5px] text-muted-foreground">
                        {item.unitsReserved} reserved · {item.free} free
                      </p>
                    </TableCell>
                    <TableCell>
                      <p
                        className={`text-[11px] ${
                          item.isExpiring || item.isExpired
                            ? "font-semibold text-primary"
                            : ""
                        }`}
                      >
                        {formatDate(item.expiryDate)}
                      </p>
                      <p className="text-[9.5px] text-muted-foreground">
                        {item.isExpired ? "expired" : `${item.expiryDays} day(s)`}
                      </p>
                    </TableCell>
                    <TableCell className="text-[10.5px] text-muted-foreground">
                      {item.storageLocation}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {item.isLowStock && (
                          <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[8.5px] font-bold text-amber-800">
                            LOW
                          </span>
                        )}
                        {item.isExpiring && (
                          <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[8.5px] font-bold text-rose-800">
                            EXPIRING
                          </span>
                        )}
                        {item.isExpired && (
                          <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[8.5px] font-bold text-rose-900">
                            EXPIRED
                          </span>
                        )}
                        {!item.isLowStock && !item.isExpiring && !item.isExpired && (
                          <span className="rounded-full bg-teal-50 px-1.5 py-0.5 text-[8.5px] font-bold text-teal-800">
                            OK
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[10px]"
                        onClick={() => setMoveBatch(item)}
                      >
                        Record
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <BatchDeadlineEditor batches={inventory} roleLabel="Blood Bank" />

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="border-b border-border p-4">
          <h2 className="text-[14px] font-bold">Movement ledger</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            Every collection, reservation, dispatch and adjustment is attributed and timestamped.
          </p>
        </div>
        {transactions === undefined ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading ledger…
          </div>
        ) : transactions.length === 0 ? (
          <p className="p-6 text-center text-[11.5px] text-muted-foreground">
            No movements recorded yet.
          </p>
        ) : (
          <div className="max-h-[320px] overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Units</TableHead>
                  <TableHead>Blood / component</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((t) => (
                  <TableRow key={t._id}>
                    <TableCell className="text-[10.5px] font-semibold uppercase">
                      {t.type}
                    </TableCell>
                    <TableCell className="text-[11px]">
                      {t.units > 0 ? `+${t.units}` : t.units}
                    </TableCell>
                    <TableCell className="text-[10.5px]">
                      {t.bloodGroup} · {COMPONENT_LABELS[t.component as Component]}
                    </TableCell>
                    <TableCell className="max-w-[260px] truncate text-[10.5px] text-muted-foreground">
                      {t.note ?? "—"}
                    </TableCell>
                    <TableCell className="text-[10px] text-muted-foreground">
                      {formatDateTime(t.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <AddStockDialog
        open={addStockOpen}
        onOpenChange={setAddStockOpen}
        organizationName={org?.name ?? "your branch"}
      />
      <MovementDialog batch={moveBatch} onClose={() => setMoveBatch(null)} onDone={() => undefined} />
    </div>
  );
}
