import {
  formatYmd,
  type DoctorResult,
  type HospitalResult,
} from "@/lib/appointmentDiscovery";
import { cn } from "@/lib/utils";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  Clock3,
  GraduationCap,
  MapPin,
  ShieldCheck,
  UserRound,
} from "lucide-react";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function AvailabilitySummary({ item }: { item: DoctorResult | HospitalResult }) {
  if (item.totalAvailableSlots === 0) {
    return (
      <div className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-100">
        <CalendarDays className="size-3.5 shrink-0" />
        No appointment slots posted yet
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-100">
        <CalendarDays className="size-3.5" />
        Next: {formatYmd(item.nextAvailableDate ?? item.availableDates[0]?.date ?? "")}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-100">
        <Clock3 className="size-3.5" />
        {item.totalAvailableSlots} open {item.totalAvailableSlots === 1 ? "slot" : "slots"}
      </span>
    </div>
  );
}

export function DoctorCard({
  doctor,
  onBook,
  compact = false,
}: {
  doctor: DoctorResult;
  onBook?: (doctor: DoctorResult) => void;
  compact?: boolean;
}) {
  return (
    <article className="flex h-full min-w-0 flex-col rounded-3xl border border-sky-100/90 bg-white p-4 shadow-[0_2px_12px_rgba(14,116,144,0.05)] transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-[0_12px_30px_rgba(13,148,136,0.1)] sm:p-5">
      <div className="flex items-start gap-3.5">
        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-teal-50 to-sky-100 text-sm font-bold text-teal-700 ring-1 ring-teal-100">
          {doctor.photoUrl ? (
            <img
              src={doctor.photoUrl}
              alt={`${doctor.fullName} profile`}
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            initials(doctor.fullName) || <UserRound className="size-6" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-[16px] font-extrabold leading-snug text-slate-900">
              {doctor.fullName}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-700 ring-1 ring-teal-100">
              <BadgeCheck className="size-3" />
              Verified
            </span>
          </div>
          <p className="mt-0.5 text-[13px] font-medium text-slate-600">
            {doctor.specialty ?? "Specialty not listed"}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-500">
            <Building2 className="size-3.5 shrink-0" />
            <span className="truncate">
              {doctor.hospitalName}
              {doctor.hospitalCity ? ` · ${doctor.hospitalCity}` : ""}
            </span>
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap gap-x-3 gap-y-1.5 text-[12px] text-slate-600">
        {doctor.qualification ? (
          <span className="inline-flex items-center gap-1.5">
            <GraduationCap className="size-3.5 text-sky-500" />
            {doctor.qualification}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <GraduationCap className="size-3.5" />
            Qualification not listed
          </span>
        )}
        {doctor.experienceYears !== null ? (
          <span>{doctor.experienceYears} yrs experience</span>
        ) : null}
        <span className="inline-flex items-center gap-1 text-slate-600">
          <ShieldCheck className="size-3.5 text-teal-600" />
          {doctor.registrationStatus === "verified" ? "Registration verified" : "Registration not verified"}
        </span>
        <span className="inline-flex items-center gap-1 text-slate-600">
          {doctor.fee !== null ? `Fee: ₹${doctor.fee}` : "Fee not listed"}
        </span>
      </div>

      {!compact ? (
        <div className="mt-3.5">
          <AvailabilitySummary item={doctor} />
        </div>
      ) : null}

      <div className="mt-4 flex items-end justify-between gap-3 border-t border-slate-100 pt-3.5">
        <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-slate-500">
          {doctor.availabilityNote}
          {doctor.hospitalVerificationStatus === "verified" ? " · Verified hospital" : ""}
        </p>
        {onBook ? (
          <button
            type="button"
            onClick={() => onBook(doctor)}
            disabled={doctor.totalAvailableSlots === 0}
            className={cn(
              "shrink-0 rounded-xl px-3.5 py-2 text-[12px] font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-teal-500/50 focus-visible:ring-offset-2",
              doctor.totalAvailableSlots > 0
                ? "bg-teal-600 text-white shadow-sm hover:bg-teal-700"
                : "cursor-not-allowed bg-slate-100 text-slate-400",
            )}
          >
            {doctor.totalAvailableSlots > 0 ? "Book appointment" : "No slots posted"}
          </button>
        ) : null}
      </div>
    </article>
  );
}

export function HospitalCard({
  hospital,
  onChooseDoctor,
}: {
  hospital: HospitalResult;
  onChooseDoctor?: (doctorProfileId: string, doctorName: string) => void;
}) {
  return (
    <article className="flex h-full min-w-0 flex-col rounded-3xl border border-sky-100/90 bg-white p-4 shadow-[0_2px_12px_rgba(14,116,144,0.05)] transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-[0_12px_30px_rgba(13,148,136,0.1)] sm:p-5">
      <div className="flex items-start gap-3.5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-100 to-teal-50 text-sky-700 ring-1 ring-sky-100">
          <Building2 className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-[16px] font-extrabold leading-snug text-slate-900">
              {hospital.name}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-700 ring-1 ring-teal-100">
              <ShieldCheck className="size-3" />
              Verified hospital
            </span>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-500">
            <MapPin className="size-3.5 shrink-0" />
            <span className="truncate">
              {[hospital.area, hospital.city].filter(Boolean).join(", ") || "Location not listed"}
            </span>
          </p>
        </div>
      </div>

      {hospital.specialties.length > 0 ? (
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {hospital.specialties.slice(0, 6).map((specialty) => (
            <span
              key={specialty}
              className="rounded-full bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 ring-1 ring-slate-100"
            >
              {specialty}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3.5">
        <AvailabilitySummary item={hospital} />
      </div>

      <div className="mt-4 border-t border-slate-100 pt-3.5">
        {hospital.doctors.length > 0 ? (
          <>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Associated doctors
            </p>
            <ul className="mt-2 space-y-2">
              {hospital.doctors.slice(0, 4).map((doctor) => (
                <li key={doctor.doctorProfileId} className="flex items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-teal-50 text-[10px] font-bold text-teal-700 ring-1 ring-teal-100">
                    {doctor.photoUrl ? (
                      <img
                        src={doctor.photoUrl}
                        alt=""
                        className="size-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      initials(doctor.fullName) || <UserRound className="size-3.5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-semibold text-slate-800">
                      {doctor.fullName}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {doctor.specialty ?? "Specialty not listed"}
                    </span>
                  </span>
                  {onChooseDoctor ? (
                    <button
                      type="button"
                      onClick={() => onChooseDoctor(doctor.doctorProfileId, doctor.fullName)}
                      className="shrink-0 rounded-lg border border-teal-200 px-2.5 py-1.5 text-[11px] font-semibold text-teal-700 transition hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50"
                    >
                      View slots
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {hospital.doctors.length > 4 ? (
              <p className="mt-2 text-[11px] text-slate-500">
                +{hospital.doctors.length - 4} more associated doctor
                {hospital.doctors.length - 4 === 1 ? "" : "s"}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-[12px] text-slate-500">
            No approved doctor profile is listed for this hospital yet.
          </p>
        )}
      </div>
    </article>
  );
}
