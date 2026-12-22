import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SectionHeading } from "@/components/lifelink/community/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDuration } from "@/lib/appointmentArrival";
import { bedEntries } from "@/lib/hospitalBeds";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  CalendarDays,
  ClipboardCheck,
  Hospital,
  Loader2,
  MapPin,
  Phone,
  Search,
  Stethoscope,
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

function Photo({
  url,
  name,
  size = "size-10",
}: {
  url?: string | null;
  name: string;
  size?: string;
}) {
  return (
    <span
      className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/10 text-primary`}
    >
      {url ? (
        <img src={url} alt={`${name} photo`} className="size-full object-cover" />
      ) : (
        <Hospital className="size-4" />
      )}
    </span>
  );
}

/** Convex document IDs are 32 lowercase alphanumeric characters. */
function validHospitalId(value?: string): Id<"organizations"> | null {
  return value && /^[a-z0-9]{32}$/.test(value) ? (value as Id<"organizations">) : null;
}

export function AppointmentSection({ initialHospitalId }: { initialHospitalId?: string }) {
  const today = istToday();
  const [date, setDate] = useState(today);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [selectedId, setSelectedId] = useState<Id<"organizations"> | null>(() =>
    validHospitalId(initialHospitalId),
  );
  const [busy, setBusy] = useState<string | null>(null);
  // The browser knows where the donor really is; the city is only a fallback.
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoState, setGeoState] = useState<"asking" | "on" | "off">(() =>
    typeof navigator === "undefined" || !navigator.geolocation ? "off" : "asking",
  );

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
        setGeoState("on");
      },
      () => setGeoState("off"),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  }, []);

  const suggestions = useQuery(
    api.appointments.suggestHospitals,
    selectedId ? "skip" : { search: query },
  );
  const profile = useQuery(
    api.doctors.publicHospitalProfile,
    selectedId ? { organizationId: selectedId } : "skip",
  );
  const board = useQuery(
    api.appointments.hospitalDayBoard,
    selectedId
      ? { organizationId: selectedId, date, lat: coords?.lat, lng: coords?.lng }
      : "skip",
  );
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

  const selectHospital = (id: Id<"organizations">) => {
    setSelectedId(id);
    setFocused(false);
    setQuery("");
  };

  return (
    <div className="space-y-4">
      <SectionHeading
        eyebrow="Doctor appointment"
        title="Find a hospital and take a token"
        description="Search for a hospital by name and open it to see its doctors, beds and appointment tokens. Each hospital sets how many tokens it gives in one day and what you must bring."
      />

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

      {!selectedId ? (
        <section className="rounded-2xl border border-border bg-card p-4">
          <Label htmlFor="hospital-search">Search hospital by name</Label>
          <div className="relative mt-1.5">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
            <Input
              id="hospital-search"
              className="pl-8"
              placeholder="Start typing a hospital name, city or area…"
              value={query}
              autoComplete="off"
              onChange={(event) => {
                setQuery(event.target.value);
                setFocused(true);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            />
          </div>

          {focused && query.trim().length > 0 && (
            <ul
              className="mt-2 overflow-hidden rounded-xl border border-border bg-background shadow-sm"
              role="listbox"
              aria-label="Hospital suggestions"
            >
              {suggestions === undefined ? (
                <li className="flex items-center gap-2 px-3 py-3 text-[11.5px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" /> Searching…
                </li>
              ) : suggestions.length === 0 ? (
                <li className="px-3 py-3 text-[11.5px] text-muted-foreground">
                  No hospital matches “{query.trim()}”.
                </li>
              ) : (
                suggestions.map((item) => (
                  <li key={item.organizationId}>
                    <button
                      type="button"
                      role="option"
                      className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => selectHospital(item.organizationId)}
                    >
                      <Photo url={item.photoUrl} name={item.name} size="size-8" />
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-semibold">{item.name}</span>
                        <span className="block text-[10px] text-muted-foreground">
                          {item.city}
                          {item.area ? ` · ${item.area}` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}

          <p className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <MapPin className="size-3" />
            {geoState === "on"
              ? "Travel time uses your current location."
              : geoState === "asking"
                ? "Checking your location for a better travel time…"
                : "Location is off, so travel time uses your city."}
          </p>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1 px-2 text-[11.5px]"
              onClick={() => {
                setSelectedId(null);
                setFocused(false);
              }}
            >
              <ArrowLeft className="size-3.5" /> Change hospital
            </Button>
            <div className="flex items-center gap-2">
              <Label htmlFor="hospital-date" className="text-[11px]">
                Appointment day
              </Label>
              <select
                id="hospital-date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="h-8 rounded-md border border-border bg-background px-2 text-[11.5px]"
              >
                {dates.map((day) => (
                  <option key={day} value={day}>
                    {day === today ? `Today · ${formatDay(day)}` : formatDay(day)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {profile === undefined ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[12px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading hospital…
            </div>
          ) : profile === null ? (
            <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
              This hospital is not available.
            </p>
          ) : (
            <div className="space-y-3">
              <section className="rounded-2xl border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-primary/10 text-primary">
                    {profile.photoUrl ? (
                      <img
                        src={profile.photoUrl}
                        alt={`${profile.name} photo`}
                        className="size-full object-cover"
                      />
                    ) : (
                      <Hospital className="size-6" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold">{profile.name}</h3>
                    <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                      <MapPin className="size-3" /> {profile.city}
                      {profile.area ? ` · ${profile.area}` : ""}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-muted-foreground">{profile.address}</p>
                    {profile.phone && (
                      <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                        <Phone className="size-3" /> {profile.phone}
                      </p>
                    )}
                  </div>
                </div>

                {profile.departments.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {profile.departments.map((department) => (
                      <Badge key={department} variant="secondary" className="text-[10px]">
                        {department}
                      </Badge>
                    ))}
                  </div>
                )}
                {profile.doctorTypes.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      Doctor types:
                    </span>
                    {profile.doctorTypes.map((type) => (
                      <span
                        key={type.type}
                        className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-semibold"
                      >
                        {type.type} · {type.count}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Hospital at a glance
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <span className="rounded-full border border-primary/20 bg-primary/[0.06] px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                      Doctors · {profile.doctorCount ?? profile.doctors.length}
                    </span>
                    {bedEntries(profile.beds).map((bed) => (
                      <span
                        key={bed.key}
                        className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] font-semibold"
                      >
                        {bed.label} · {bed.count} {bed.count === 1 ? "bed" : "beds"}
                      </span>
                    ))}
                  </div>
                  {bedEntries(profile.beds).length === 0 && (
                    <p className="mt-1 text-[10.5px] text-muted-foreground">
                      Bed details not listed yet.
                    </p>
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-border bg-card p-4">
                <h3 className="flex items-center gap-2 text-[13px] font-bold">
                  <Ticket className="size-4 text-primary" /> Appointment tokens
                </h3>
                {board === undefined ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Loading tokens…
                  </div>
                ) : board === null ? (
                  <p className="mt-2 text-[11.5px] text-muted-foreground">Hospital not available.</p>
                ) : (
                  (() => {
                    const full = board.open && board.tokensLeft <= 0;
                    const setIsMine = board.myTokenNumber != null;
                    return (
                      <>
                        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted/25 p-2.5 text-center">
                          <div>
                            <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Total tokens</p>
                            <p className="mt-0.5 text-[15px] font-bold">{board.tokensPerDay}</p>
                          </div>
                          <div>
                            <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Booked</p>
                            <p className="mt-0.5 text-[15px] font-bold">{board.tokensBooked}</p>
                          </div>
                          <div>
                            <p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">Left</p>
                            <p className="mt-0.5 text-[15px] font-bold text-primary">{board.tokensLeft}</p>
                          </div>
                        </div>

                        <div className="mt-3 space-y-1.5 text-[10.5px] leading-4 text-muted-foreground">
                          <p className="flex items-start gap-1.5">
                            <ClipboardCheck className="mt-0.5 size-3 shrink-0 text-teal-600" />
                            {board.requirements
                              ? board.requirements
                              : "This hospital has not listed what to bring yet."}
                          </p>
                          <p className="flex items-start gap-1.5">
                            <CalendarDays className="mt-0.5 size-3 shrink-0" />
                            Your turn is {board.myTokenLabel ?? "not taken"} for {formatDay(board.date)}
                          </p>
                          {board.myArrival && (
                            <p className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-[10px] font-medium text-teal-900">
                              Reach the hospital by {board.myArrival.arriveBy}
                              {board.myArrival.distanceKm != null
                                ? ` · ${board.myArrival.distanceKm} km, about ${formatDuration(board.myArrival.travelMinutes ?? 0)} of travel`
                                : ""}
                              {board.usedBrowserLocation ? " (from your location)" : " (from your city)"}
                            </p>
                          )}
                          {board.myArrival?.mayBeLate && (
                            <p className="flex items-center gap-1.5 text-amber-700">
                              <TriangleAlert className="size-3" /> Long journey — travel early or the day before to keep your turn.
                            </p>
                          )}
                          {!board.open && (
                            <p className="flex items-center gap-1.5 text-amber-700">
                              <TriangleAlert className="size-3" /> Tokens are closed for this hospital.
                            </p>
                          )}
                        </div>

                        <Button
                          size="sm"
                          className="mt-3 h-9 w-full gap-1 text-[11.5px]"
                          disabled={
                            setIsMine || full || !board.open || busy === String(board.organizationId)
                          }
                          onClick={() => void handleBook(board.organizationId, board.name)}
                        >
                          {busy === String(board.organizationId) ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Ticket className="size-3" />
                          )}
                          {setIsMine
                            ? `Your turn: ${board.myTokenLabel}`
                            : full
                              ? "No tokens left"
                              : board.open
                                ? "Book appointment"
                                : "Not open"}
                        </Button>
                      </>
                    );
                  })()
                )}
              </section>

              <section className="rounded-2xl border border-border bg-card p-4">
                <h3 className="flex items-center gap-2 text-[13px] font-bold">
                  <Stethoscope className="size-4 text-primary" /> Doctors at this hospital
                </h3>
                {profile.doctors.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center text-[11.5px] text-muted-foreground">
                    This hospital has not listed its doctors yet.
                  </p>
                ) : (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {profile.doctors.map((doctor) => (
                      <article
                        key={doctor._id}
                        className="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3"
                      >
                        <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary">
                          {doctor.photoUrl ? (
                            <img
                              src={doctor.photoUrl}
                              alt={`${doctor.fullName} photo`}
                              className="size-full object-cover"
                            />
                          ) : (
                            <Stethoscope className="size-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold">{doctor.fullName}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {doctor.specialty ?? "Duty doctor"}
                            {doctor.experienceYears != null
                              ? ` · ${doctor.experienceYears} yr exp`
                              : ""}
                            {doctor.operationsCount != null
                              ? ` · ${doctor.operationsCount} operations`
                              : ""}
                          </p>
                          {doctor.achievements && (
                            <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
                              {doctor.achievements}
                            </p>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
