import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { EmptyState } from "@/components/lifelink/ui-bits";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  BLOOD_GROUPS,
  COMPONENTS,
  COMPONENT_LABELS,
  CITIES,
  type Component,
} from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  CalendarHeart,
  CheckCircle2,
  Droplets,
  Loader2,
  PackagePlus,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { plusDays, today } from "./shared";

export function AddStockDialog({
  open,
  onOpenChange,
  organizationName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationName: string;
}) {
  const addStock = useMutation(api.inventory.addStock);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    bloodGroup: "O+",
    component: "red_cells" as Component,
    unitsAvailable: "5",
    collectionDate: today(),
    expiryDate: plusDays(35),
    storageLocation: "Cold room A · 2–6 °C",
    batchRef: "",
    lowStockThreshold: "3",
  });

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      await addStock({
        bloodGroup: form.bloodGroup as (typeof BLOOD_GROUPS)[number],
        component: form.component,
        unitsAvailable: Number(form.unitsAvailable),
        collectionDate: form.collectionDate,
        expiryDate: form.expiryDate,
        storageLocation: form.storageLocation,
        batchRef: form.batchRef.trim() || undefined,
        lowStockThreshold: Number(form.lowStockThreshold),
      });
      toast.success("Stock added", {
        description: "The collection and inventory ledger were updated in one transaction.",
      });
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err, "Could not add stock."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add verified stock</DialogTitle>
          <DialogDescription>
            This creates a verified batch for {organizationName}. Every addition is written to the
            audit log and movement ledger.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Blood group</Label>
            <Select
              value={form.bloodGroup}
              onValueChange={(v) => setForm((p) => ({ ...p, bloodGroup: v }))}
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
              value={form.component}
              onValueChange={(v) => setForm((p) => ({ ...p, component: v as Component }))}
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
            <Label htmlFor="stock-units">Units available</Label>
            <Input
              id="stock-units"
              type="number"
              min={1}
              max={20}
              value={form.unitsAvailable}
              onChange={(e) => setForm((p) => ({ ...p, unitsAvailable: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stock-threshold">Low-stock threshold</Label>
            <Input
              id="stock-threshold"
              type="number"
              min={0}
              value={form.lowStockThreshold}
              onChange={(e) => setForm((p) => ({ ...p, lowStockThreshold: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stock-collected">Collection date</Label>
            <Input
              id="stock-collected"
              type="date"
              max={today()}
              value={form.collectionDate}
              onChange={(e) => setForm((p) => ({ ...p, collectionDate: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stock-expiry">Expiry date</Label>
            <Input
              id="stock-expiry"
              type="date"
              min={today()}
              value={form.expiryDate}
              onChange={(e) => setForm((p) => ({ ...p, expiryDate: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="stock-location">Storage location</Label>
            <Input
              id="stock-location"
              value={form.storageLocation}
              onChange={(e) => setForm((p) => ({ ...p, storageLocation: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="stock-batch">Batch reference (optional)</Label>
            <Input
              id="stock-batch"
              value={form.batchRef}
              onChange={(e) => setForm((p) => ({ ...p, batchRef: e.target.value }))}
              placeholder="Auto-generated if left blank"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={busy} className="gap-2">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <PackagePlus className="size-4" />}
            Add to inventory
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MovementDialog({
  batch,
  onClose,
  onDone,
}: {
  batch: {
    _id: Id<"inventory">;
    bloodGroup: string;
    component: string;
    batchRef: string;
    free: number;
  } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const recordMovement = useMutation(api.inventory.recordMovement);
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState<"issue" | "expiry" | "collection">("issue");
  const [units, setUnits] = useState("1");
  const [note, setNote] = useState("");

  return (
    <Dialog open={batch != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record stock movement</DialogTitle>
          <DialogDescription>
            {batch
              ? `${batch.batchRef} · ${batch.bloodGroup} ${
                  COMPONENT_LABELS[batch.component as Component] ?? batch.component
                } · ${batch.free} free unit(s)`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label>Movement type</Label>
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="issue">Issue / manual removal</SelectItem>
                <SelectItem value="expiry">Expired units removed</SelectItem>
                <SelectItem value="collection">Additional collection</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="move-units">Units</Label>
            <Input
              id="move-units"
              type="number"
              min={1}
              value={units}
              onChange={(e) => setUnits(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="move-note">Reason / note</Label>
            <Textarea
              id="move-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Required for the audit trail"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !batch || note.trim().length < 3}
            className="gap-2"
            onClick={async () => {
              if (!batch) return;
              setBusy(true);
              try {
                await recordMovement({ inventoryId: batch._id, type, units: Number(units), note });
                toast.success("Movement recorded");
                onClose();
                onDone();
              } catch (err) {
                toast.error("Could not record movement", { description: friendlyError(err) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Droplets className="size-4" />}
            Record movement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CampDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createCamp = useMutation(api.camps.createCamp);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    venue: "",
    city: "Pune",
    date: plusDays(14),
    startTime: "09:00",
    endTime: "15:00",
    capacity: "60",
    organizer: "",
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Publish a donation camp</DialogTitle>
          <DialogDescription>
            Published camps appear on the public camps page with live capacity count.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="camp-title">Camp title</Label>
            <Input
              id="camp-title"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Community donation drive"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="camp-desc">Description</Label>
            <Textarea
              id="camp-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-date">Date</Label>
            <Input
              id="camp-date"
              type="date"
              min={today()}
              value={form.date}
              onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-capacity">Capacity</Label>
            <Input
              id="camp-capacity"
              type="number"
              min={5}
              max={1000}
              value={form.capacity}
              onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-start">Start time</Label>
            <Input
              id="camp-start"
              type="time"
              value={form.startTime}
              onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-end">End time</Label>
            <Input
              id="camp-end"
              type="time"
              value={form.endTime}
              onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="camp-venue">Venue</Label>
            <Input
              id="camp-venue"
              value={form.venue}
              onChange={(e) => setForm((p) => ({ ...p, venue: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>City</Label>
            <Select
              value={form.city}
              onValueChange={(v) => setForm((p) => ({ ...p, city: v }))}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CITIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="camp-organizer">Organizer</Label>
            <Input
              id="camp-organizer"
              value={form.organizer}
              onChange={(e) => setForm((p) => ({ ...p, organizer: e.target.value }))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            className="gap-2"
            onClick={async () => {
              setError(null);
              setBusy(true);
              try {
                await createCamp({
                  title: form.title,
                  description: form.description,
                  venue: form.venue,
                  city: form.city,
                  date: form.date,
                  startTime: form.startTime,
                  endTime: form.endTime,
                  capacity: Number(form.capacity),
                  organizer: form.organizer,
                });
                toast.success("Camp published");
                onOpenChange(false);
              } catch (err) {
                setError(friendlyError(err, "Could not publish camp."));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CalendarHeart className="size-4" />
            )}
            Publish camp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CampRegistrationsDialog({
  camp,
  onClose,
}: {
  camp: { _id: Id<"bloodCamps">; title: string } | null;
  onClose: () => void;
}) {
  const registrations = useQuery(
    api.camps.registrationsForCamp,
    camp ? { campId: camp._id } : "skip",
  );
  const recordDonation = useMutation(api.camps.recordCampDonation);
  const [busy, setBusy] = useState<string | null>(null);

  return (
    <Dialog open={camp != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Camp registrations</DialogTitle>
          <DialogDescription>
            {camp?.title ?? ""} · record a donation only after on-site screening.
          </DialogDescription>
        </DialogHeader>
        {registrations === undefined ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading registrations…
          </div>
        ) : registrations.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No registrations yet"
            description="Registrations from donors appear here."
          />
        ) : (
          <div className="space-y-2">
            {registrations.map((reg) => (
              <div
                key={reg._id}
                className="flex flex-col gap-2 rounded-xl border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-[12px] font-semibold">{reg.name}</p>
                  <p className="text-[10.5px] text-muted-foreground">
                    {reg.donorId ?? "No donor profile"} · {reg.bloodGroup ?? "—"} ·{" "}
                    {reg.phone ?? "contact protected"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[9.5px] font-bold uppercase text-muted-foreground">
                    {reg.status}
                  </span>
                  {reg.status === "registered" && (
                    <Button
                      size="sm"
                      className="h-8 text-[10.5px]"
                      disabled={busy === reg._id}
                      onClick={async () => {
                        setBusy(reg._id);
                        try {
                          await recordDonation({
                            campId: camp!._id,
                            registrationId: reg._id,
                            component: "whole_blood",
                            units: 1,
                          });
                          toast.success("Donation recorded");
                        } catch (err) {
                          toast.error("Could not record donation", {
                            description: friendlyError(err),
                          });
                        } finally {
                          setBusy(null);
                        }
                      }}
                    >
                      {busy === reg._id ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <CheckCircle2 className="size-3" />
                      )}
                      Record 1 unit
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RecordDonationDialog({
  donor,
  onClose,
}: {
  donor: { _id: Id<"donorProfiles">; donorId: string; fullName: string; bloodGroup: string } | null;
  onClose: () => void;
}) {
  const recordDonation = useMutation(api.donors.recordDonation);
  const [busy, setBusy] = useState(false);
  const [component, setComponent] = useState<Component>("whole_blood");
  const [units, setUnits] = useState("1");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");

  return (
    <Dialog open={donor != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record a donation</DialogTitle>
          <DialogDescription>
            {donor ? `${donor.donorId} · ${donor.fullName} · ${donor.bloodGroup}` : ""}. The
            90-day interval is checked server-side.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label>Component</Label>
            <Select value={component} onValueChange={(v) => setComponent(v as Component)}>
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
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="donation-units">Units</Label>
              <Input
                id="donation-units"
                type="number"
                min={1}
                max={2}
                value={units}
                onChange={(e) => setUnits(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="donation-date">Date</Label>
              <Input
                id="donation-date"
                type="date"
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="donation-note">Note (optional)</Label>
            <Textarea
              id="donation-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            className="gap-2"
            onClick={async () => {
              if (!donor) return;
              setBusy(true);
              try {
                await recordDonation({
                  donorProfileId: donor._id,
                  component,
                  units: Number(units),
                  donationDate: date,
                  note: note.trim() || undefined,
                });
                toast.success("Donation recorded");
                onClose();
              } catch (err) {
                toast.error("Could not record donation", { description: friendlyError(err) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CheckCircle2 className="size-4" />
            )}
            Record donation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
