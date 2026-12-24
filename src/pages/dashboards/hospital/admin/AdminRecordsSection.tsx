import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatRupees } from "@/lib/payroll";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { Activity, FileUp, Loader2, Package, Save } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AdminCard } from "./shared";
import { istToday, selectClass } from "./sharedUtils";

type BillingSettings = NonNullable<
  FunctionReturnType<typeof api.hospitalAdmin.getBillingSettings>
>;

function BillSettingsForm({ settings }: { settings: BillingSettings }) {
  const saveSettings = useMutation(api.hospitalAdmin.saveBillingSettings);
  const setTemplate = useMutation(api.hospitalAdmin.setBillingTemplate);
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const inputRef = useRef<HTMLInputElement>(null);
  const [prefix, setPrefix] = useState(settings.billPrefix);
  const [tax, setTax] = useState(String(settings.taxPercent));
  const [footer, setFooter] = useState(settings.footerNote);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await saveSettings({
        billPrefix: prefix.trim(),
        taxPercent: Number(tax) || 0,
        footerNote: footer.trim(),
      });
      toast.success("Bill format settings saved");
    } catch (error) {
      toast.error("Could not save bill settings", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
      toast.error("Upload a PDF, JPEG or PNG file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("The file must be under 5 MB.");
      return;
    }
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({});
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload failed.");
      const result = (await response.json()) as { storageId: Id<"_storage"> };
      await setTemplate({ storageId: result.storageId, fileName: file.name });
      toast.success("Bill format file uploaded");
    } catch (error) {
      toast.error("Could not upload the bill format", { description: friendlyError(error) });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <form className="grid gap-2.5 sm:grid-cols-3" onSubmit={(event) => void save(event)}>
        <div className="space-y-1">
          <Label htmlFor="bill-prefix">Bill number prefix</Label>
          <Input
            id="bill-prefix"
            className="h-9 uppercase text-[12px]"
            maxLength={12}
            value={prefix}
            onChange={(event) => setPrefix(event.target.value.toUpperCase())}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bill-tax">Tax %</Label>
          <Input
            id="bill-tax"
            type="number"
            min={0}
            max={100}
            className="h-9 text-[12px]"
            value={tax}
            onChange={(event) => setTax(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bill-footer">Footer note on bill</Label>
          <Input
            id="bill-footer"
            className="h-9 text-[12px]"
            value={footer}
            onChange={(event) => setFooter(event.target.value)}
          />
        </div>
        <div className="sm:col-span-3">
          <Button type="submit" size="sm" className="h-8 gap-1.5 text-[11px]" disabled={busy}>
            {busy ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
            Save bill format
          </Button>
        </div>
      </form>

      <div className="rounded-xl border border-border bg-background p-3">
        <p className="text-[12px] font-semibold">Uploaded bill format</p>
        <p className="mt-0.5 text-[10.5px] text-muted-foreground">
          Upload the bill format file your hospital uses (PDF, JPEG or PNG). Bills created in
          Admission & billing use the prefix and tax above. The uploaded file is linked on bills
          so staff can follow your format.
        </p>
        {settings.templateName ? (
          <p className="mt-2 text-[11px]">
            Current file:{" "}
            {settings.templateUrl ? (
              <a
                className="font-medium text-primary underline"
                href={settings.templateUrl}
                target="_blank"
                rel="noreferrer"
              >
                {settings.templateName}
              </a>
            ) : (
              settings.templateName
            )}
          </p>
        ) : (
          <p className="mt-2 text-[11px] text-muted-foreground">No format file uploaded yet.</p>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-2 h-8 gap-1.5 text-[10.5px]"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Loader2 className="size-3 animate-spin" /> : <FileUp className="size-3" />}
          Upload bill format
        </Button>
      </div>
    </div>
  );
}

export function AdminRecordsSection() {
  const equipment = useQuery(api.hospitalOps.listEquipment);
  const staff = useQuery(api.doctors.hospitalDoctors);
  const overview = useQuery(api.hospitalOps.adminOverview);
  const billing = useQuery(api.hospitalAdmin.getBillingSettings);
  const addEquipment = useMutation(api.hospitalOps.addEquipment);
  const addClinicalEvent = useMutation(api.hospitalOps.addClinicalEvent);

  // Equipment form
  const [eqName, setEqName] = useState("");
  const [eqQuantity, setEqQuantity] = useState("1");
  const [eqCost, setEqCost] = useState("");
  const [eqDate, setEqDate] = useState(istToday());
  const [eqVendor, setEqVendor] = useState("");
  const [eqNotes, setEqNotes] = useState("");
  const [eqBusy, setEqBusy] = useState(false);

  // Clinical event form
  const [eventKind, setEventKind] = useState<"operation" | "birth">("operation");
  const [eventDate, setEventDate] = useState(istToday());
  const [eventPatient, setEventPatient] = useState("");
  const [eventDoctor, setEventDoctor] = useState("");
  const [eventNotes, setEventNotes] = useState("");
  const [eventBusy, setEventBusy] = useState(false);

  const doctors = (staff ?? []).filter((row) => (row.staffRole ?? "doctor") === "doctor");

  const submitEquipment = async (event: React.FormEvent) => {
    event.preventDefault();
    setEqBusy(true);
    try {
      await addEquipment({
        name: eqName.trim(),
        quantity: Number(eqQuantity) || 0,
        cost: Number(eqCost) || 0,
        purchasedAt: eqDate,
        vendor: eqVendor.trim() || undefined,
        notes: eqNotes.trim() || undefined,
      });
      toast.success(`${eqName.trim()} added to equipment`);
      setEqName("");
      setEqQuantity("1");
      setEqCost("");
      setEqVendor("");
      setEqNotes("");
    } catch (error) {
      toast.error("Could not add equipment", { description: friendlyError(error) });
    } finally {
      setEqBusy(false);
    }
  };

  const submitEvent = async (event: React.FormEvent) => {
    event.preventDefault();
    setEventBusy(true);
    try {
      await addClinicalEvent({
        kind: eventKind,
        date: eventDate,
        patientName: eventPatient.trim() || undefined,
        doctorProfileId: eventDoctor
          ? (eventDoctor as Id<"doctorProfiles">)
          : undefined,
        notes: eventNotes.trim() || undefined,
      });
      toast.success(`${eventKind === "operation" ? "Operation" : "Birth"} recorded`);
      setEventPatient("");
      setEventNotes("");
    } catch (error) {
      toast.error("Could not record the event", { description: friendlyError(error) });
    } finally {
      setEventBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title="Equipment purchased"
        description="Add each equipment purchase with its date and cost. The overview counts purchases for the current month."
      >
        <form className="grid gap-2.5 sm:grid-cols-3" onSubmit={(event) => void submitEquipment(event)}>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="eq-name">Equipment name</Label>
            <Input
              id="eq-name"
              className="h-9 text-[12px]"
              placeholder="Ventilator, X-ray machine…"
              value={eqName}
              onChange={(event) => setEqName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="eq-date">Purchase date</Label>
            <Input
              id="eq-date"
              type="date"
              className="h-9 text-[12px]"
              value={eqDate}
              onChange={(event) => setEqDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="eq-qty">Quantity</Label>
            <Input
              id="eq-qty"
              type="number"
              min={1}
              className="h-9 text-[12px]"
              value={eqQuantity}
              onChange={(event) => setEqQuantity(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="eq-cost">Total cost (₹)</Label>
            <Input
              id="eq-cost"
              type="number"
              min={0}
              className="h-9 text-[12px]"
              value={eqCost}
              onChange={(event) => setEqCost(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="eq-vendor">Vendor (optional)</Label>
            <Input
              id="eq-vendor"
              className="h-9 text-[12px]"
              value={eqVendor}
              onChange={(event) => setEqVendor(event.target.value)}
            />
          </div>
          <div className="space-y-1 sm:col-span-3">
            <Label htmlFor="eq-notes">Notes (optional)</Label>
            <Input
              id="eq-notes"
              className="h-9 text-[12px]"
              value={eqNotes}
              onChange={(event) => setEqNotes(event.target.value)}
            />
          </div>
          <div className="sm:col-span-3">
            <Button
              type="submit"
              size="sm"
              className="h-8 gap-1.5 text-[11px]"
              disabled={eqBusy || eqName.trim().length < 2 || !eqCost}
            >
              {eqBusy ? <Loader2 className="size-3 animate-spin" /> : <Package className="size-3" />}
              Add equipment
            </Button>
          </div>
        </form>

        <div className="mt-3 space-y-1.5">
          {equipment === undefined ? (
            <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading equipment…
            </div>
          ) : equipment.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">No equipment recorded yet.</p>
          ) : (
            equipment.slice(0, 25).map((item) => (
              <div
                key={item._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
              >
                <span>
                  <span className="font-semibold">
                    {item.name} × {item.quantity}
                  </span>
                  {item.vendor ? ` · ${item.vendor}` : ""}
                </span>
                <span className="text-muted-foreground">
                  {item.purchasedAt} · {formatRupees(item.cost)}
                </span>
              </div>
            ))
          )}
        </div>
      </AdminCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard
          title="Record operations and births"
          description="These feed the day, month, year and overall counts in the overview. Cured and death counts come from patient discharge."
        >
          <form className="grid gap-2.5 sm:grid-cols-2" onSubmit={(event) => void submitEvent(event)}>
            <div className="space-y-1">
              <Label htmlFor="event-kind">Type</Label>
              <select
                id="event-kind"
                className={selectClass}
                value={eventKind}
                onChange={(event) => setEventKind(event.target.value as "operation" | "birth")}
              >
                <option value="operation">Operation performed</option>
                <option value="birth">Birth</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-date">Date</Label>
              <Input
                id="event-date"
                type="date"
                className="h-9 text-[12px]"
                value={eventDate}
                onChange={(event) => setEventDate(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-patient">Patient name (optional)</Label>
              <Input
                id="event-patient"
                className="h-9 text-[12px]"
                value={eventPatient}
                onChange={(event) => setEventPatient(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-doctor">
                Doctor {eventKind === "operation" ? "(optional)" : ""}
              </Label>
              <select
                id="event-doctor"
                className={selectClass}
                value={eventDoctor}
                onChange={(event) => setEventDoctor(event.target.value)}
                disabled={eventKind !== "operation"}
              >
                <option value="">Not selected</option>
                {doctors.map((row) => (
                  <option key={row._id} value={row._id}>
                    {row.fullName} ({row.doctorId})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="event-notes">Notes (optional)</Label>
              <Textarea
                id="event-notes"
                rows={2}
                value={eventNotes}
                onChange={(event) => setEventNotes(event.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm" className="h-8 gap-1.5 text-[11px]" disabled={eventBusy}>
                {eventBusy ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Activity className="size-3" />
                )}
                Record {eventKind}
              </Button>
            </div>
          </form>
          {overview && (
            <div className="mt-3 space-y-1.5">
              {overview.recentEvents.slice(0, 6).map((event) => (
                <div
                  key={event._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-medium capitalize">
                    {event.kind}
                    {event.patientName ? ` · ${event.patientName}` : ""}
                  </span>
                  <span className="text-muted-foreground">
                    {event.date}
                    {event.doctorName ? ` · ${event.doctorName}` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </AdminCard>

        <AdminCard
          title="Bill format"
          description="Bills use the prefix and tax below. Upload your hospital's bill format file too."
        >
          {billing === undefined ? (
            <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading bill settings…
            </div>
          ) : (
            <BillSettingsForm settings={billing} />
          )}
        </AdminCard>
      </div>
      <p className="text-[10px] text-muted-foreground">Records shown for this hospital only.</p>
    </div>
  );
}
