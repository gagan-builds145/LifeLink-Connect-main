import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SectionErrorBoundary } from "@/components/lifelink/SectionErrorBoundary";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FlaskConical,
  Home,
  Loader2,
  MapPin,
  TestTubes,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

const STATUS_META: Record<
  string,
  { label: string; tone: string }
> = {
  requested: { label: "Awaiting confirmation", tone: "bg-amber-50 text-amber-700 ring-amber-200" },
  confirmed: { label: "Home visit confirmed", tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  collected: { label: "Sample collected", tone: "bg-teal-50 text-teal-700 ring-teal-200" },
  report_ready: { label: "Report ready", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  cancelled: { label: "Cancelled", tone: "bg-slate-100 text-slate-600 ring-slate-200" },
};

function addDays(ymd: string, days: number) {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function formatDay(ymd: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const date = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(date.getTime())) return ymd;
  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function BloodTestsContent() {
  const catalog = useQuery(api.bloodTests.listCatalog);
  const bookings = useQuery(api.bloodTests.myBookings);
  const settings = useQuery(api.members.mySettings);
  const bookHomeCollection = useMutation(api.bloodTests.bookHomeCollection);
  const cancelBooking = useMutation(api.bloodTests.cancelBooking);

  const [selectedTestId, setSelectedTestId] = useState("");
  const [date, setDate] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [addressLine, setAddressLine] = useState("");
  // Null means "use the saved Member profile value"; typing stores an override.
  const [city, setCity] = useState<string | null>(null);
  const [stateName, setStateName] = useState<string | null>(null);
  const [pincode, setPincode] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    reference: string;
    testName: string;
    date: string;
    timeSlot: string;
  } | null>(null);

  if (catalog === undefined || bookings === undefined || settings === undefined) {
    return (
      <div className="mt-6 flex items-center gap-2 rounded-2xl border border-sky-100 bg-white p-5 text-[12px] text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading blood test services…
      </div>
    );
  }

  const selected = catalog.tests.find((item) => item.id === selectedTestId) ?? null;
  const maxDate = addDays(catalog.today, catalog.maxAdvanceDays);
  const profile = settings.profile;
  const cityValue = city ?? profile?.district ?? "";
  const stateValue = stateName ?? profile?.state ?? "";
  const pincodeValue = pincode ?? profile?.pincode ?? "";
  const phoneValue = phone ?? profile?.phone ?? settings.user.phone ?? "";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!selected) {
      setError("Select a blood test or package first.");
      return;
    }
    if (!date) {
      setError("Choose a home sample collection date.");
      return;
    }
    if (!timeSlot) {
      setError("Choose an available home collection time slot.");
      return;
    }
    if (addressLine.trim().length < 5) {
      setError("Enter your full collection address.");
      return;
    }
    if (cityValue.trim().length < 2 || stateValue.trim().length < 2) {
      setError("Enter your city and state.");
      return;
    }
    if (!/^[1-9]\d{5}$/.test(pincodeValue.trim())) {
      setError("Enter a valid 6-digit PIN code.");
      return;
    }
    if (phoneValue.trim().length < 10) {
      setError("Enter a mobile number for the home visit.");
      return;
    }
    setBusy(true);
    try {
      const result = await bookHomeCollection({
        testId: selected.id,
        date,
        timeSlot,
        addressLine: addressLine.trim(),
        city: cityValue.trim(),
        state: stateValue.trim(),
        pincode: pincodeValue.trim(),
        phone: phoneValue.trim(),
      });
      setConfirmation({
        reference: result.reference,
        testName: selected.name,
        date,
        timeSlot,
      });
      setDate("");
      setTimeSlot("");
      toast.success("Home sample collection requested", {
        description: `Booking reference ${result.reference}`,
      });
    } catch (err) {
      setError(friendlyError(err, "Could not book the home sample collection."));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (bookingId: Id<"bloodTestBookings">) => {
    if (!window.confirm("Cancel this home sample collection booking?")) return;
    setCancelling(String(bookingId));
    setError(null);
    try {
      await cancelBooking({ bookingId });
      toast("Home sample collection booking cancelled");
    } catch (err) {
      toast.error("Could not cancel the booking", { description: friendlyError(err) });
    } finally {
      setCancelling(null);
    }
  };

  return (
    <>
      <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-teal-100 bg-teal-50/60 p-4 text-[12px] leading-5 text-teal-900">
        <TestTubes className="mt-0.5 size-4 shrink-0 text-teal-700" />
        <p>{catalog.note}</p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
        <section aria-label="Available blood tests and packages">
          <h2 className="font-display text-lg font-extrabold text-slate-900">
            Available tests and packages
          </h2>
          <p className="mt-1 text-[11.5px] text-slate-500">
            Select the test your doctor advised. {catalog.tests.length} options are available.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Blood tests and packages">
            {catalog.tests.map((item) => {
              const active = selectedTestId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedTestId(item.id)}
                  className={`rounded-2xl border p-4 text-left outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring/60 ${
                    active
                      ? "border-teal-400 bg-teal-50/60 shadow-[0_6px_18px_rgba(13,148,136,0.12)]"
                      : "border-sky-100 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.04)] hover:border-teal-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex items-start gap-2">
                      <span
                        className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                          active ? "bg-teal-600 text-white" : "bg-teal-50 text-teal-700"
                        }`}
                      >
                        <FlaskConical className="size-4" />
                      </span>
                      <span className="block text-[12.5px] font-bold leading-snug text-slate-900">
                        {item.name}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[9.5px] font-bold text-slate-600 ring-1 ring-slate-200">
                      {item.kind}
                    </span>
                  </div>
                  <p className="mt-2.5 text-[11px] leading-4 text-slate-600">{item.description}</p>
                  <p className="mt-2 text-[10.5px] leading-4 text-slate-500">
                    {item.includes.join(" · ")}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[9.5px] font-semibold text-slate-600">
                    <span className="rounded-full bg-slate-50 px-2 py-0.5 ring-1 ring-slate-200">
                      {item.sampleType}
                    </span>
                    <span className="rounded-full bg-slate-50 px-2 py-0.5 ring-1 ring-slate-200">
                      {item.fasting}
                    </span>
                    <span className="rounded-full bg-slate-50 px-2 py-0.5 ring-1 ring-slate-200">
                      Report: {item.reportTime}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section aria-label="Book home sample collection" className="lg:sticky lg:top-5 lg:self-start">
          <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
            <h2 className="font-display text-lg font-extrabold text-slate-900">
              Book home sample collection
            </h2>
            <p className="mt-1 text-[11.5px] leading-5 text-slate-500">
              A qualified phlebotomist or authorised sample-collection professional visits your home
              on the selected date and time.
            </p>

            {error && (
              <Alert variant="destructive" role="alert" className="mt-4">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form className="mt-4 space-y-3.5" noValidate onSubmit={(event) => void submit(event)}>
              <div className="rounded-xl border border-border bg-muted/20 p-3 text-[11.5px]">
                <p className="text-slate-500">Selected test</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {selected ? selected.name : "Choose a test from the list"}
                </p>
                {selected && (
                  <p className="mt-0.5 text-[10.5px] text-slate-500">
                    {selected.fasting} · {selected.sampleType}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="blood-test-date">Collection date</Label>
                  <Input
                    id="blood-test-date"
                    type="date"
                    min={catalog.today}
                    max={maxDate}
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="blood-test-slot">Time slot</Label>
                  <select
                    id="blood-test-slot"
                    value={timeSlot}
                    onChange={(event) => setTimeSlot(event.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    <option value="">Select a slot</option>
                    {catalog.timeSlots.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="blood-test-address">Collection address</Label>
                <Input
                  id="blood-test-address"
                  placeholder="House / flat, street and locality"
                  value={addressLine}
                  onChange={(event) => setAddressLine(event.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="blood-test-city">City / district</Label>
                  <Input
                    id="blood-test-city"
                    value={cityValue}
                    onChange={(event) => setCity(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="blood-test-state">State</Label>
                  <Input
                    id="blood-test-state"
                    value={stateValue}
                    onChange={(event) => setStateName(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="blood-test-pincode">PIN code</Label>
                  <Input
                    id="blood-test-pincode"
                    inputMode="numeric"
                    maxLength={6}
                    value={pincodeValue}
                    onChange={(event) => setPincode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="blood-test-phone">Mobile number for the visit</Label>
                <Input
                  id="blood-test-phone"
                  type="tel"
                  inputMode="tel"
                  value={phoneValue}
                  onChange={(event) => setPhone(event.target.value)}
                />
              </div>

              <Button type="submit" className="h-10 w-full gap-2" disabled={busy}>
                {busy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Home className="size-4" />
                )}
                Request home collection
              </Button>
              <p className="flex items-center justify-center gap-1.5 text-center text-[10.5px] text-slate-500">
                <MapPin className="size-3.5" /> Home sample collection only. Final test charges are
                shared by the laboratory.
              </p>
            </form>
          </div>
        </section>
      </div>

      <section aria-label="My home collection bookings" className="mt-8">
        <h2 className="font-display text-lg font-extrabold text-slate-900">My bookings</h2>

        {confirmation && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-[12px] leading-5 text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-bold">
                Booking received · {confirmation.reference}
              </p>
              <p className="mt-0.5">
                {confirmation.testName} · {formatDay(confirmation.date)}, {confirmation.timeSlot}.
                Status: awaiting confirmation. The collection team will confirm the home visit.
              </p>
            </div>
          </div>
        )}

        {bookings.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-sky-200 bg-white p-6 text-center">
            <TestTubes className="mx-auto size-7 text-slate-400" />
            <p className="mt-2 text-[12.5px] font-semibold text-slate-800">
              No home collection bookings yet
            </p>
            <p className="mt-1 text-[11.5px] text-slate-500">
              Select a test above and request a home sample collection slot.
            </p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {bookings.map((booking) => {
              const meta = STATUS_META[booking.status] ?? {
                label: booking.status,
                tone: "bg-slate-100 text-slate-600 ring-slate-200",
              };
              const canCancel = booking.status === "requested" || booking.status === "confirmed";
              return (
                <article
                  key={String(booking._id)}
                  className="rounded-2xl border border-sky-100 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-[15px] font-extrabold text-slate-900">
                        {booking.testName}
                      </h3>
                      <p className="mt-0.5 font-mono text-[10.5px] text-slate-500">
                        {booking.reference} · Member ID {booking.memberId}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${meta.tone}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2 rounded-xl bg-sky-50/60 p-3 text-[11.5px] text-slate-700 sm:grid-cols-2">
                    <p className="flex items-center gap-1.5">
                      <CalendarDays className="size-3.5 text-sky-700" /> {formatDay(booking.date)}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Clock3 className="size-3.5 text-sky-700" /> {booking.timeSlot}
                    </p>
                    <p className="flex items-start gap-1.5 sm:col-span-2">
                      <MapPin className="mt-0.5 size-3.5 shrink-0 text-sky-700" />
                      {booking.addressLine}, {booking.city}, {booking.state} — {booking.pincode}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[10.5px] text-slate-500">
                      {booking.status === "requested"
                        ? "The collection team will confirm your home visit slot."
                        : booking.status === "cancelled"
                          ? "This booking was cancelled."
                          : "A qualified phlebotomist or authorised sample-collection professional visits your home."}
                    </p>
                    {canCancel && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1.5 text-[11px]"
                        disabled={cancelling === String(booking._id)}
                        onClick={() => void cancel(booking._id)}
                      >
                        {cancelling === String(booking._id) ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <XCircle className="size-3.5" />
                        )}
                        Cancel booking
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

export default function MemberBloodTestsPage() {
  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <Button asChild variant="ghost" size="sm" className="mb-4 h-9 gap-1.5 text-muted-foreground">
          <Link to="/community/dashboard">
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </Button>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-700">Booking</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900">
          Blood Test Booking
        </h1>
        <p className="mt-1 text-[12px] leading-5 text-slate-600">
          Book a home blood sample collection for laboratory testing. This is not blood donation.
        </p>
        <SectionErrorBoundary label="Blood test booking" scope="MemberBloodTestsPage">
          <BloodTestsContent />
        </SectionErrorBoundary>
      </div>
    </main>
  );
}
