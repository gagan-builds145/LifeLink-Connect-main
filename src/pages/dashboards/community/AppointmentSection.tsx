import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SectionHeading } from "@/components/lifelink/community/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDuration } from "@/lib/appointmentArrival";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  CalendarDays,
  ClipboardCheck,
  Hospital,
  Loader2,
  MapPin,
  Phone,
  Search,
  Ticket,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

const DAY_MS = 86_400_000;
const istToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const plusDays = (iso: string, days: number) =>
  new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);

function formatDay(iso: string): string {
  const [year, month, day] = iso.split("-");
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${Number(day)} ${months[Number(month) - 1]} ${year}`;
}

export function AppointmentSection() {
  const today = istToday();
  const [date, setDate] = useState(today);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // The browser knows where the donor really is; the city is only a fallback.
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoState, setGeoState] = useState<"asking" | "on" | "off">("asking");

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoState("off");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
        setGeoState("on");
      },
      () => setGeoState("off"),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  }, []);

  const board = useQuery(api.appointments.searchHospitals, {
    search,
    date,
    lat: coords?.lat,
    lng: coords?.lng,
  });
  const mine = useQuery(api.appointments.myAppointments);
  const book = useMutation(api.appointments.book);
  const cancel = useMutation(api.appointments.cancel);

  const dates = useMemo(() => Array.from({ length: 15 }, (_, i) => plusDays(today, i)), [today]);
  const upcoming = (mine ?? []).filter((row) => row.upcoming);

  const handleBook = async (organizationId: Id<"organizations">, hospitalName: string) => {
    setBusy(String(organizationId));
    try {
      const result = await book({
        organizationId,
        date,
        lat: coords?.lat,
        lng: coords?.lng,
      });
      toast.success(`${hospitalName}: token ${result.tokenLabel}`, {
        description: `Reach the hospital by ${result.arrival.arriveBy} on ${formatDay(result.date)}. Your turn is ${result.tokenLabel} at about ${result.arrival.turnAt}. ${result.requirements ? `Bring: ${result.requirements}` : ""}`,
      });
    } catch (error) {
      toast.error("Could not book the appointment", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const handleCancel = async (appointmentId: Id<"hospitalAppointments">) => {
    setBusy(String(appointmentId));
    try {
      await cancel({ appointmentId });
      toast("Appointment cancelled", { description: "Your token was released." });
    } catch (error) {
      toast.error("Could not cancel", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeading
        eyebrow="Doctor appointment"
        title="Find a hospital and take a token"
        description="Each hospital sets how many tokens it gives in one day and what you must bring. Your token number is your turn for that day."
      />

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="hospital-search">Search hospital or city</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
              <Input
                id="hospital-search"
                className="pl-8"
                placeholder="For example: Apollo, Bengaluru"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5 sm:w-52">
            <Label htmlFor="hospital-date">Appointment day</Label>
            <select
              id="hospital-date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-2 text-[12px]"
            >
              {dates.map((day) => (
                <option key={day} value={day}>
                  {day === today ? `Today · ${formatDay(day)}` : formatDay(day)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <MapPin className="size-3" />
          {geoState === "on"
            ? "Travel time uses your current location."
            : geoState === "asking"
              ? "Checking your location for a better travel time…"
              : "Location is off, so travel time uses your city."}
        </p>
      </section>

      {upcoming.length > 0 && (
        <section className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4">
          <h3 className="flex items-center gap-2 text-[13px] font-bold text-teal-900">
            <Ticket className="size-4" /> Your booked turns
          </h3>
          <div className="mt-2 space-y-2">
            {upcoming.map((row) => (
              <div
                key={row._id}
                className="flex flex-col gap-2 rounded-xl border border-teal-200 bg-white/70 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-[12px] font-semibold text-teal-950">
                    {row.hospitalName} · {formatDay(row.date)}
                  </p>
                  <p className="text-[10.5px] text-teal-800">
                    Your turn is <strong>{row.tokenLabel}</strong>
                    {row.arrival ? ` · Reach by ${row.arrival.arriveBy}` : ""}
                    {row.arrival?.distanceKm != null ? ` · ${row.arrival.distanceKm} km away` : ""}
                  </p>
                  {row.arrival && (
                    <p className="mt-0.5 text-[10px] text-teal-700">
                      Queue from {row.arrival.turnAt} · about {row.arrival.serviceMinutes} min per patient
                      {row.arrival.serviceFromData ? " (measured here)" : " (hospital default)"}
                    </p>
                  )}
                  {row.requirements ? (
                    <p className="mt-0.5 text-[10px] text-teal-800">Bring: {row.requirements}</p>
                  ) : null}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-[10.5px]"
                  disabled={busy === String(row._id)}
                  onClick={() => void handleCancel(row._id)}
                >
                  {busy === String(row._id) ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <XCircle className="size-3" />
                  )}
                  Cancel token
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {board === undefined ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[12px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading hospitals…
        </div>
      ) : board.hospitals.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
          No verified hospital matches that search. Try another name or city.
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {board.hospitals.map((hospital) => {
            const full = hospital.open && hospital.tokensLeft <= 0;
            const setIsMine = hospital.myTokenNumber != null;
            return (
              <div key={hospital.organizationId} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Hospital className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-[13px] font-bold">{hospital.name}</h3>
                      <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                        <MapPin className="size-3" /> {hospital.city}
                        {hospital.area ? ` · ${hospital.area}` : ""}
                      </p>
                    </div>
                  </div>
                  {setIsMine ? (
                    <Badge className="bg-teal-600 text-white">Turn {hospital.myTokenLabel}</Badge>
                  ) : !hospital.open ? (
                    <Badge variant="outline">Not open</Badge>
                  ) : full ? (
                    <Badge variant="destructive">Full</Badge>
                  ) : (
                    <Badge variant="secondary">{hospital.tokensLeft} left</Badge>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted/25 p-2.5 text-center">
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Total tokens</p>
                    <p className="mt-0.5 text-[15px] font-bold">{hospital.tokensPerDay}</p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Booked</p>
                    <p className="mt-0.5 text-[15px] font-bold">{hospital.tokensBooked}</p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Left</p>
                    <p className="mt-0.5 text-[15px] font-bold text-primary">{hospital.tokensLeft}</p>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-[10.5px] leading-4 text-muted-foreground">
                  <p className="flex items-start gap-1.5">
                    <ClipboardCheck className="mt-0.5 size-3 shrink-0 text-teal-600" />
                    {hospital.requirements
                      ? hospital.requirements
                      : "This hospital has not listed what to bring yet."}
                  </p>
                  <p className="flex items-start gap-1.5">
                    <CalendarDays className="mt-0.5 size-3 shrink-0" />
                    Your turn is {hospital.myTokenLabel ?? "not taken"} for{" "}
                    {formatDay(board.date)}
                  </p>
                  {hospital.myArrival && (
                    <p className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-[10px] font-medium text-teal-900">
                      Reach the hospital by {hospital.myArrival.arriveBy}
                      {hospital.myArrival.distanceKm != null
                        ? ` · ${hospital.myArrival.distanceKm} km, about ${formatDuration(hospital.myArrival.travelMinutes ?? 0)} of travel`
                        : ""}
                      {hospital.usedBrowserLocation ? " (from your location)" : " (from your city)"}
                    </p>
                  )}
                  {hospital.myArrival?.mayBeLate && (
                    <p className="flex items-center gap-1.5 text-amber-700">
                      <TriangleAlert className="size-3" /> Long journey — travel early or the day before to keep your turn.
                    </p>
                  )}
                  {hospital.phone && (
                    <p className="flex items-center gap-1.5">
                      <Phone className="size-3" /> {hospital.phone}
                    </p>
                  )}
                  {!hospital.open && (
                    <p className="flex items-center gap-1.5 text-amber-700">
                      <TriangleAlert className="size-3" /> Tokens are closed for this hospital.
                    </p>
                  )}
                </div>

                <Button
                  size="sm"
                  className="mt-3 h-8 w-full gap-1 text-[11px]"
                  disabled={setIsMine || full || !hospital.open || busy === String(hospital.organizationId)}
                  onClick={() => void handleBook(hospital.organizationId, hospital.name)}
                >
                  {busy === String(hospital.organizationId) ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <Ticket className="size-3" />
                  )}
                  {setIsMine ? `Your turn: ${hospital.myTokenLabel}` : full ? "No tokens left" : hospital.open ? "Book appointment" : "Not open"}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {mine && mine.length > 0 && (
        <p className="text-[10px] leading-4 text-muted-foreground">
          Past appointments stay in this list. A token holds your place in the queue only; the doctor
          decides what care you need at the hospital.
        </p>
      )}
    </div>
  );
}
