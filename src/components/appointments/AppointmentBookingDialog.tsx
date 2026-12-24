import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatYmd } from "@/lib/appointmentDiscovery";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  BadgeCheck,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Loader2,
  MapPin,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/**
 * Member-facing booking step for one verified doctor. Available dates/times
 * come from doctorSchedules and booked doctorAppointments on the server. A
 * booking is created only after the member selects a slot and confirms.
 */
export function AppointmentBookingDialog({
  doctorProfileId,
  doctorNameHint,
  onClose,
}: {
  doctorProfileId: string;
  doctorNameHint?: string;
  onClose: () => void;
}) {
  const availability = useQuery(api.appointmentDiscovery.doctorAvailability, {
    doctorProfileId: doctorProfileId as Id<"doctorProfiles">,
  });
  const bookAppointment = useMutation(api.appointmentDiscovery.bookDoctorAppointment);

  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    appointmentId: string;
    doctorName: string;
    hospitalName: string;
    date: string;
    time: string;
    patientName: string;
  } | null>(null);

  const doctor = availability?.doctor ?? null;
  const dates = availability?.availableDates ?? [];
  const activeDate = dates.some((entry) => entry.date === selectedDate)
    ? selectedDate
    : (dates[0]?.date ?? "");
  const activeEntry = dates.find((entry) => entry.date === activeDate) ?? null;
  const activeTime = activeEntry?.slots.includes(selectedTime) ? selectedTime : "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!doctor || !activeDate || !activeTime) {
      setError("Choose an available date and time slot first.");
      return;
    }
    setBusy(true);
    try {
      const result = await bookAppointment({
        doctorProfileId: doctorProfileId as Id<"doctorProfiles">,
        date: activeDate,
        time: activeTime,
        reason: reason.trim() || undefined,
      });
      setConfirmation({
        appointmentId: String(result.appointmentId),
        doctorName: result.doctorName,
        hospitalName: result.hospitalName,
        date: result.date,
        time: result.time,
        patientName: result.patientName,
      });
    } catch (err) {
      setError(friendlyError(err, "Could not book this appointment. Please try another slot."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-slate-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-dialog-title"
    >
      <div className="relative max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/80 bg-white shadow-2xl sm:rounded-3xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close booking dialog"
          className="sticky right-3 top-3 z-10 ml-auto flex size-9 items-center justify-center rounded-full bg-white/90 text-slate-500 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50"
        >
          <X className="size-4" />
        </button>

        {confirmation ? (
          <div className="px-5 pb-7 pt-1 text-center sm:px-7">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60">
              <CheckCircle2 className="size-8" />
            </div>
            <h2
              id="booking-dialog-title"
              className="mt-4 font-display text-2xl font-extrabold text-slate-900"
            >
              Appointment confirmed
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Your appointment has been booked. Show this confirmation at the hospital reception.
            </p>
            <div className="mt-5 rounded-2xl border border-teal-100 bg-teal-50/50 p-4 text-left">
              <p className="font-display text-lg font-bold text-slate-900">
                {confirmation.doctorName}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-600">
                <Building2 className="size-4 text-teal-600" />
                {confirmation.hospitalName}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold text-teal-800">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-teal-100">
                  <CalendarDays className="size-4" />
                  {formatYmd(confirmation.date)}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-teal-100">
                  <Clock3 className="size-4" />
                  {confirmation.time}
                </span>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Patient: {confirmation.patientName} · Reference:{" "}
                <span className="font-mono text-[11px]">{confirmation.appointmentId.slice(-8)}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="px-5 pb-6 pt-1 sm:px-7">
            <h2
              id="booking-dialog-title"
              className="font-display text-2xl font-extrabold text-slate-900"
            >
              Book appointment
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Choose an available slot. Your booking is confirmed only after you press confirm.
            </p>

            {availability === undefined ? (
              <div className="mt-5 flex items-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-500">
                <Loader2 className="size-4 animate-spin" />
                Loading verified doctor and appointment slots…
              </div>
            ) : !doctor ? (
              <div className="mt-5 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">
                {doctorNameHint ? `${doctorNameHint} is` : "This doctor is"} not available for online
                booking right now. Choose another verified doctor from the list.
              </div>
            ) : (
              <>
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-sky-100 bg-sky-50/40 p-3.5">
                  <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-teal-50 to-sky-100 text-sm font-bold text-teal-700 ring-1 ring-teal-100">
                    {doctor.photoUrl ? (
                      <img
                        src={doctor.photoUrl}
                        alt={`${doctor.fullName} profile`}
                        className="size-full object-cover"
                      />
                    ) : (
                      initials(doctor.fullName) || <UserRound className="size-6" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-base font-extrabold text-slate-900">
                      {doctor.fullName}
                    </p>
                    <p className="text-[13px] font-medium text-slate-600">
                      {doctor.specialty ?? "Specialty not listed"}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="size-3.5 shrink-0" />
                      {doctor.hospitalName}
                      {doctor.hospitalCity ? ` · ${doctor.hospitalCity}` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                      {doctor.qualification ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-100">
                          <GraduationCap className="size-3 text-sky-500" />
                          {doctor.qualification}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-100">
                        <BadgeCheck className="size-3 text-teal-600" />
                        Registration verified
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-100">
                        <ShieldCheck className="size-3 text-teal-600" />
                        Verified hospital
                      </span>
                    </div>
                  </div>
                </div>

                {dates.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">
                    No appointment slots are currently posted for {doctor.fullName}. Please check
                    back later or choose another verified doctor.
                  </div>
                ) : (
                  <>
                    <fieldset className="mt-5 min-w-0">
                      <legend className="text-xs font-bold uppercase tracking-wide text-slate-400">
                        Available dates
                      </legend>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {dates.map((entry) => (
                          <button
                            key={entry.date}
                            type="button"
                            onClick={() => {
                              setSelectedDate(entry.date);
                              setSelectedTime("");
                            }}
                            aria-pressed={activeDate === entry.date}
                            className={`rounded-xl border px-3 py-2 text-left text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 ${
                              activeDate === entry.date
                                ? "border-teal-500 bg-teal-50 text-teal-800"
                                : "border-slate-200 bg-white text-slate-600 hover:border-teal-200 hover:bg-teal-50/40"
                            }`}
                          >
                            <span className="block">{formatYmd(entry.date)}</span>
                            <span className="mt-0.5 block text-[10px] font-medium text-slate-500">
                              {entry.slots.length} {entry.slots.length === 1 ? "slot" : "slots"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </fieldset>

                    <fieldset className="mt-4 min-w-0">
                      <legend className="text-xs font-bold uppercase tracking-wide text-slate-400">
                        Available time slots
                      </legend>
                      {activeEntry ? (
                        <div className="mt-2 grid max-h-44 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                          {activeEntry.slots.map((slot) => (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => setSelectedTime(slot)}
                              aria-pressed={activeTime === slot}
                              className={`rounded-xl border px-2 py-2.5 text-center text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 ${
                                activeTime === slot
                                  ? "border-teal-500 bg-teal-600 text-white"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50"
                              }`}
                            >
                              {slot}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-slate-500">Select a date to see time slots.</p>
                      )}
                    </fieldset>

                    <div className="mt-4">
                      <label
                        htmlFor="booking-reason"
                        className="text-xs font-bold uppercase tracking-wide text-slate-400"
                      >
                        Reason for visit (optional)
                      </label>
                      <textarea
                        id="booking-reason"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        maxLength={200}
                        rows={2}
                        placeholder="Briefly describe the reason for your visit"
                        className="mt-2 w-full resize-none rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-400 focus:ring-4 focus:ring-teal-500/10 sm:text-sm"
                      />
                    </div>

                    {error ? (
                      <p
                        role="alert"
                        className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-[12px] text-rose-700 ring-1 ring-rose-100"
                      >
                        <AlertCircle className="mt-0.5 size-4 shrink-0" />
                        {error}
                      </p>
                    ) : null}

                    <button
                      type="submit"
                      disabled={busy || !activeDate || !activeTime}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                    >
                      {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                      {busy ? "Confirming appointment…" : "Confirm appointment"}
                    </button>
                  </>
                )}
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
