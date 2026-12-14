import { api } from "@/convex/_generated/api";
import { SectionHeading } from "@/components/lifelink/community/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  CheckCircle2,
  ClipboardList,
  Clock3,
  Loader2,
  Save,
  Search,
  Ticket,
  UserCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { today } from "./shared";

/**
 * Hospital-side token settings and the desk list. The hospital sets how many
 * tokens it gives in one day, the queue start time and what donors must bring.
 * Typing a donor's LifeLink ID opens their record and records the moment they
 * were seen, which sets the minutes-per-patient figure in the arrival model.
 */
export function TokenSection() {
  const [date, setDate] = useState(today());
  const [tokens, setTokens] = useState("20");
  const [requirements, setRequirements] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [busy, setBusy] = useState(false);
  const [donorId, setDonorId] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);

  const board = useQuery(api.appointments.bookingsForDate, { date });
  const lookup = useQuery(
    api.appointments.lookupDonor,
    donorId.trim().length >= 4 ? { donorId: donorId.trim() } : "skip",
  );
  const save = useMutation(api.appointments.saveSettings);
  const serve = useMutation(api.appointments.serveDonor);
  const issueReceipt = useMutation(api.pharmacy.issueReceipt);
  const hospitalDoctors = useQuery(api.doctors.hospitalDoctors);
  const [doctorName, setDoctorName] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [medicines, setMedicines] = useState([
    { name: "", dose: "", quantity: "", instructions: "" },
  ]);
  const [receiptBusy, setReceiptBusy] = useState(false);

  const sendReceipt = async () => {
    if (!donorId.trim()) return;
    const items = medicines
      .filter((m) => m.name.trim() && m.dose.trim() && m.quantity.trim())
      .map((m) => ({
        name: m.name.trim(),
        dose: m.dose.trim(),
        quantity: m.quantity.trim(),
        instructions: m.instructions.trim() || undefined,
      }));
    if (items.length === 0) {
      toast.error("Add at least one medicine with name, dose and quantity");
      return;
    }
    setReceiptBusy(true);
    try {
      const result = await issueReceipt({
        donorId: donorId.trim(),
        doctorName: doctorName.trim() || "Duty doctor",
        doctorId: doctorId.trim() || undefined,
        items,
      });
      toast.success("Medicine receipt sent", {
        description: `${result.items} medicine(s) sent for ${donorId.trim()}. The pharmacy can open it by this donor ID.`,
      });
      setMedicines([{ name: "", dose: "", quantity: "", instructions: "" }]);
    } catch (error) {
      toast.error("Could not send the receipt", { description: friendlyError(error) });
    } finally {
      setReceiptBusy(false);
    }
  };

  useEffect(() => {
    const saved = board?.settings;
    if (!saved) return;
    setTokens(String(saved.tokensPerDay || 20));
    setRequirements(saved.requirements ?? "");
    setStartTime(saved.startTime || "09:00");
  }, [board?.settings]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await save({ tokensPerDay: Number(tokens), requirements, startTime });
      toast.success("Token settings saved", {
        description: "Donors now see these numbers and the queue start time.",
      });
    } catch (error) {
      toast.error("Could not save the settings", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  const handleServe = async () => {
    if (!donorId.trim()) return;
    setLookupBusy(true);
    try {
      const result = await serve({ donorId: donorId.trim() });
      toast.success(`Token ${result.tokenLabel} marked as seen`, {
        description: result.serviceFromData
          ? `Minutes per patient is now about ${result.serviceMinutes} from ${result.serviceSamples} measured gaps.`
          : `Not enough measured gaps yet; the model uses ${result.serviceMinutes} min until more patients are seen.`,
      });
      setDonorId("");
    } catch (error) {
      toast.error("Could not record this donor", { description: friendlyError(error) });
    } finally {
      setLookupBusy(false);
    }
  };

  const bookings = board?.bookings ?? [];
  const booked = bookings.filter((row) => row.status === "booked").length;
  const limit = board?.settings?.tokensPerDay ?? 0;

  return (
    <div className="space-y-4">
      <SectionHeading
        eyebrow="Appointment tokens"
        title="Doctor appointment tokens"
        description="Set how many tokens you give in one day, when the queue starts and what donors must bring. The arrival time for each token is worked out from the donor's distance and the time your desk takes per patient."
      />

      <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        <form
          className="rounded-2xl border border-border bg-card p-5"
          onSubmit={(event) => void handleSave(event)}
        >
          <h2 className="flex items-center gap-2 text-[14px] font-bold">
            <Ticket className="size-4 text-primary" /> Daily tokens and requirements
          </h2>
          <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
            A token is one appointment slot for one day. When the day's tokens are gone, donors
            cannot book that day here.
          </p>
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tokens-per-day">Total tokens per day</Label>
                <Input
                  id="tokens-per-day"
                  type="number"
                  min={0}
                  max={500}
                  value={tokens}
                  onChange={(event) => setTokens(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="token-start-time">Queue starts at</Label>
                <Input
                  id="token-start-time"
                  type="time"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="token-requirements">What the donor must bring</Label>
              <Textarea
                id="token-requirements"
                rows={4}
                placeholder="For example: photo ID, previous prescription, and a listed attendant."
                value={requirements}
                onChange={(event) => setRequirements(event.target.value)}
              />
            </div>
            <Button type="submit" size="sm" className="w-full gap-1.5" disabled={busy}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              Save settings
            </Button>
          </div>
        </form>

        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[14px] font-bold">
              <ClipboardList className="size-4 text-primary" /> Tokens for a day
            </h2>
            <Input
              type="date"
              className="h-8 w-40 text-[11px]"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted/25 p-2.5 text-center">
            <div>
              <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Total</p>
              <p className="mt-0.5 text-[15px] font-bold">{limit}</p>
            </div>
            <div>
              <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Booked</p>
              <p className="mt-0.5 text-[15px] font-bold">{booked}</p>
            </div>
            <div>
              <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Left</p>
              <p className="mt-0.5 text-[15px] font-bold text-primary">{Math.max(0, limit - booked)}</p>
            </div>
          </div>

          <p className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <Clock3 className="size-3" /> Queue starts {board?.settings?.startTime ?? "09:00"} · about{" "}
            {board?.service?.minutes ?? 8} min per patient
            {board?.service?.fromData
              ? ` from ${board.service.samples} measured gap(s)`
              : " (default until enough patients are seen)"}
          </p>

          <div className="mt-3 space-y-2">
            {board === undefined ? (
              <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading tokens…
              </div>
            ) : bookings.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
                No donor has booked a token for this day yet.
              </p>
            ) : (
              bookings.map((row) => (
                <div
                  key={row._id}
                  className="rounded-xl border border-border bg-background p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-[10.5px] font-bold text-primary">
                        {row.tokenNumber}
                      </span>
                      <div>
                        <p className="text-[11.5px] font-semibold">{row.donorName}</p>
                        <p className="text-[9.5px] text-muted-foreground">
                          {row.donorId ? `${row.donorId} · ` : ""}
                          {row.bloodGroup ?? "—"}
                          {row.city ? ` · ${row.city}` : ""}
                          {row.phone ? ` · ${row.phone}` : ""}
                        </p>
                      </div>
                    </div>
                    <Badge variant={row.status === "booked" ? "secondary" : "outline"}>
                      {row.status === "booked" ? row.tokenLabel : row.status}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-[10px] text-muted-foreground">
                    Turn about {row.arrival.turnAt} · reach by {row.arrival.arriveBy}
                    {row.arrival.distanceKm != null ? ` · ${row.arrival.distanceKm} km away` : ""}
                    {row.servedAt ? " · seen" : ""}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-bold">
          <UserCheck className="size-4 text-primary" /> Desk lookup by donor ID
        </h2>
        <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
          Enter the donor's LifeLink ID to open their token. Recording it marks the time the doctor
          opened the record, and those gaps set the minutes-per-patient figure.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="donor-id-lookup">Donor ID</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
              <Input
                id="donor-id-lookup"
                className="pl-8"
                placeholder="LL-D-0001"
                value={donorId}
                onChange={(event) => setDonorId(event.target.value.toUpperCase())}
              />
            </div>
          </div>
          <Button
            size="sm"
            className="h-9 gap-1.5"
            disabled={lookupBusy || !donorId.trim() || !lookup?.appointmentId}
            onClick={() => void handleServe()}
          >
            {lookupBusy ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
            Mark as seen
          </Button>
        </div>

        {donorId.trim().length >= 4 && lookup === null && (
          <p className="mt-2 text-[11px] text-muted-foreground">No donor has that ID.</p>
        )}
        {lookup && (
          <div className="mt-3 rounded-xl border border-border bg-muted/20 p-3 text-[11px] text-muted-foreground">
            <p className="text-[12px] font-semibold text-foreground">
              {lookup.name} · {lookup.donorId} · {lookup.bloodGroup}
            </p>
            <p className="mt-0.5">
              {lookup.appointmentId
                ? `Token ${lookup.tokenLabel} · turn about ${lookup.arrival?.turnAt} · reach by ${lookup.arrival?.arriveBy}`
                : "No booked token for today at this hospital."}
            </p>
            {lookup.requirements && <p className="mt-0.5">Bring: {lookup.requirements}</p>}
            {lookup.servedAt && (
              <p className="mt-0.5 text-teal-700">Seen at the desk already.</p>
            )}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-bold">
          <Ticket className="size-4 text-primary" /> Send a medicine receipt
        </h2>
        <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
          The doctor sends the medicine list for the donor above. The pharmacy opens it by the donor's
          LifeLink ID and sees only this list.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="receipt-doctor">Doctor name</Label>
            <Input
              id="receipt-doctor"
              placeholder="Dr. A. Rao"
              value={doctorName}
              onChange={(event) => setDoctorName(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="receipt-doctor-id">Issuing doctor (optional)</Label>
            <select
              id="receipt-doctor-id"
              className="h-9 w-full rounded-md border border-border bg-background px-2 text-[12px]"
              value={doctorId}
              onChange={(event) => {
                const next = event.target.value;
                setDoctorId(next);
                const found = (hospitalDoctors ?? []).find((d) => d.doctorId === next);
                if (found) setDoctorName(found.fullName);
              }}
            >
              <option value="">Duty doctor (no doctor ID)</option>
              {(hospitalDoctors ?? []).map((d) => (
                <option key={d._id} value={d.doctorId}>
                  {d.fullName} · {d.doctorId}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3 space-y-2">
          {medicines.map((medicine, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[1.4fr_0.8fr_0.7fr_1.4fr]">
              <Input
                placeholder="Medicine"
                value={medicine.name}
                onChange={(event) =>
                  setMedicines((rows) =>
                    rows.map((row, i) => (i === index ? { ...row, name: event.target.value } : row)),
                  )
                }
              />
              <Input
                placeholder="Dose"
                value={medicine.dose}
                onChange={(event) =>
                  setMedicines((rows) =>
                    rows.map((row, i) => (i === index ? { ...row, dose: event.target.value } : row)),
                  )
                }
              />
              <Input
                placeholder="Qty"
                value={medicine.quantity}
                onChange={(event) =>
                  setMedicines((rows) =>
                    rows.map((row, i) =>
                      i === index ? { ...row, quantity: event.target.value } : row,
                    ),
                  )
                }
              />
              <Input
                placeholder="Instructions"
                value={medicine.instructions}
                onChange={(event) =>
                  setMedicines((rows) =>
                    rows.map((row, i) =>
                      i === index ? { ...row, instructions: event.target.value } : row,
                    ),
                  )
                }
              />
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-[11px]"
            disabled={medicines.length >= 6}
            onClick={() =>
              setMedicines((rows) => [...rows, { name: "", dose: "", quantity: "", instructions: "" }])
            }
          >
            Add medicine
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-[11px]"
            disabled={receiptBusy || !donorId.trim()}
            onClick={() => void sendReceipt()}
          >
            {receiptBusy ? <Loader2 className="size-3 animate-spin" /> : <CheckCircle2 className="size-3" />}
            Send receipt
          </Button>
        </div>
      </section>
    </div>
  );
}
