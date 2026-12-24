import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { COMPONENT_LABELS, type Component } from "@/lib/blood";
import { useQuery } from "convex/react";
import { ArrowLeft, CalendarHeart, Droplets, HeartPulse, Loader2, MapPin } from "lucide-react";
import { Link } from "react-router";

function formatDay(value: string) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return value;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export default function MemberDonationsPage() {
  const donations = useQuery(api.donors.myDonations);
  const registrations = useQuery(api.camps.myRegistrations);
  const loading = donations === undefined || registrations === undefined;

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <Button asChild variant="ghost" size="sm" className="mb-4 h-9 gap-1.5 text-muted-foreground">
          <Link to="/community/dashboard">
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </Button>

        <div className="relative overflow-hidden rounded-3xl border border-rose-100 bg-gradient-to-br from-rose-50 via-white to-sky-50 p-5 shadow-[0_18px_55px_rgba(13,116,144,0.08)] sm:p-7">
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-rose-100/40 blur-3xl" />
          <div className="relative">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-rose-700">History</p>
            <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Donation History
            </h1>
            <p className="mt-1 text-[12px] leading-5 text-slate-600">
              Blood donations recorded for your account by authorised blood banks and camps.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="mt-6 flex items-center gap-2 rounded-2xl border border-sky-100 bg-white p-5 text-[12px] text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading donation history…
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <section aria-label="Recorded donations">
              {donations.donations.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-rose-200 bg-white p-8 text-center shadow-sm">
                  <HeartPulse className="mx-auto size-8 text-rose-400" />
                  <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
                    No blood donations recorded yet
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-slate-500">
                    A donation appears here only after authorised staff record it. Reserve a slot at a
                    verified donation camp to donate.
                  </p>
                  <Button asChild size="sm" className="mt-4 gap-1.5">
                    <Link to="/community/dashboard?section=donate&tab=camps">
                      <Droplets className="size-3.5" /> Book a donation slot
                    </Link>
                  </Button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
                    <div className="rounded-2xl border border-rose-100 bg-white p-3 shadow-sm">
                      <p className="text-[10.5px] text-slate-500">Recorded donations</p>
                      <p className="mt-0.5 text-[18px] font-extrabold text-slate-900">
                        {donations.donations.length}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-rose-100 bg-white p-3 shadow-sm">
                      <p className="text-[10.5px] text-slate-500">Total units</p>
                      <p className="mt-0.5 text-[18px] font-extrabold text-slate-900">
                        {donations.totalUnits}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {donations.donations.map((donation) => (
                      <article
                        key={String(donation._id)}
                        className="rounded-2xl border border-sky-100 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] transition hover:shadow-[0_8px_24px_rgba(14,116,144,0.08)]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h2 className="font-display text-[15px] font-extrabold text-slate-900">
                              {formatDay(donation.donationDate)}
                            </h2>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-slate-600">
                              <MapPin className="size-3.5" /> {donation.organizationName}
                            </p>
                          </div>
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                            {donation.statusLabel}
                          </span>
                        </div>
                        <p className="mt-3 text-[11.5px] text-slate-600">
                          {COMPONENT_LABELS[donation.component as Component] ?? donation.component} ·{" "}
                          {donation.units} unit{donation.units === 1 ? "" : "s"}
                          {donation.note ? ` · ${donation.note}` : ""}
                        </p>
                      </article>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section aria-label="Donation camp slots">
              <h2 className="font-display text-lg font-extrabold text-slate-900">
                Donation slot registrations
              </h2>
              {registrations.length === 0 ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-sky-200 bg-white p-4">
                  <p className="flex items-center gap-2 text-[12px] text-slate-500">
                    <CalendarHeart className="size-4 text-rose-500" /> No camp slot registrations yet.
                  </p>
                  <Button asChild size="sm" variant="outline" className="h-8 text-[11px]">
                    <Link to="/community/dashboard?section=donate&tab=camps">
                      View donation camps
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {registrations.map((registration) => (
                    <article
                      key={String(registration._id)}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-sky-100 bg-white p-4 shadow-sm transition hover:shadow-md"
                    >
                      <div>
                        <h3 className="text-[13px] font-bold text-slate-900">{registration.title}</h3>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatDay(registration.date)} · {registration.startTime} ·{" "}
                          {registration.venue}, {registration.city}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${
                          registration.status === "cancelled"
                            ? "bg-slate-50 text-slate-600 ring-slate-200"
                            : registration.status === "donated"
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                              : "bg-sky-50 text-sky-700 ring-sky-200"
                        }`}
                      >
                        {registration.status === "registered"
                          ? "Slot reserved"
                          : registration.status === "donated"
                            ? "Donation recorded"
                            : "Cancelled"}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
