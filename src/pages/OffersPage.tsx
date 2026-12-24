import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { useQuery } from "convex/react";
import { ArrowLeft, CalendarDays, Info, Loader2, Megaphone } from "lucide-react";
import { Link, useSearchParams } from "react-router";

const INTEREST_LABELS: Record<string, string> = {
  insurance: "Financial protection awareness",
  preventive_checkups: "Preventive health checkups",
  dental_care: "Dental care",
  health_packages: "Health checkup packages",
  health_coverage: "Healthcare coverage awareness",
};

function formatDay(value: number) {
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function OffersPage() {
  const promos = useQuery(api.push.listActivePromos);
  const [searchParams] = useSearchParams();
  const selectedId = searchParams.get("campaign");

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <Button asChild variant="ghost" size="sm" className="mb-4 h-9 gap-1.5 text-muted-foreground">
          <Link to="/community/dashboard">
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </Button>
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-violet-700">
          <Megaphone className="size-3.5" /> Promotional content
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900">
          Offers and well-being information
        </h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-5 text-slate-600">
          These are sponsored promotional messages about health and well-being services. They are
          separate from your medical care and are never clinical advice or emergency alerts.
          LifeLink does not sell, book or enrol you in anything from this page.
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-violet-200 bg-violet-50/70 p-3.5 text-[11px] leading-5 text-violet-900">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong>Sponsored content.</strong> Each item below names the advertiser or service
            provider and shows its terms and eligibility. Always check the provider&apos;s own
            documents before making any decision.
          </p>
        </div>

        {promos === undefined ? (
          <div className="mt-6 flex items-center gap-2 rounded-2xl border border-sky-100 bg-white p-5 text-[12px] text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading offers…
          </div>
        ) : promos.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-sky-200 bg-white p-8 text-center">
            <Megaphone className="mx-auto size-7 text-violet-400" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
              No active offers right now
            </h2>
            <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-slate-500">
              Approved promotional information appears here only while its campaign is active and
              while you have enabled promotional notifications in Settings.
            </p>
            <Button asChild size="sm" variant="outline" className="mt-4">
              <Link to="/settings/notifications">Notification settings</Link>
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {promos.map((promo) => {
              const highlighted = selectedId === String(promo._id);
              return (
                <article
                  key={String(promo._id)}
                  className={`rounded-2xl border bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] ${
                    highlighted ? "border-violet-400 ring-2 ring-violet-100" : "border-sky-100"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.08em] text-violet-800 ring-1 ring-violet-200">
                      Sponsored · Promotional
                    </span>
                    <span className="rounded-full border border-sky-100 bg-sky-50 px-2.5 py-1 text-[9.5px] font-semibold text-sky-800">
                      {INTEREST_LABELS[promo.interest] ?? promo.interest}
                    </span>
                  </div>
                  <h2 className="mt-3 font-display text-[17px] font-extrabold leading-6 text-slate-900">
                    {promo.title}
                  </h2>
                  <p className="mt-1.5 text-[12.5px] leading-6 text-slate-700">{promo.body}</p>
                  <dl className="mt-4 grid gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-[11px] leading-5 sm:grid-cols-2">
                    <div>
                      <dt className="font-bold uppercase tracking-[0.06em] text-slate-500">
                        Advertiser / provider
                      </dt>
                      <dd className="mt-1 font-semibold text-slate-900">{promo.advertiserName}</dd>
                    </div>
                    <div>
                      <dt className="font-bold uppercase tracking-[0.06em] text-slate-500">
                        Campaign period
                      </dt>
                      <dd className="mt-1 flex items-center gap-1.5 font-semibold text-slate-900">
                        <CalendarDays className="size-3.5" /> {formatDay(promo.startAt)} –{" "}
                        {formatDay(promo.endAt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-bold uppercase tracking-[0.06em] text-slate-500">
                        Eligibility
                      </dt>
                      <dd className="mt-1 text-slate-700">{promo.eligibility}</dd>
                    </div>
                    <div>
                      <dt className="font-bold uppercase tracking-[0.06em] text-slate-500">
                        Terms
                      </dt>
                      <dd className="mt-1 text-slate-700">{promo.terms}</dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-[10px] leading-4 text-slate-500">
                    Promotional content is not medical advice. It is never based on your symptoms,
                    diagnoses, prescriptions, medical reports or appointment history. You can turn
                    promotional notifications off at any time in Settings.
                  </p>
                </article>
              );
            })}
          </div>
        )}
        <p className="mt-6 text-center text-[10.5px] leading-4 text-slate-500">
          Manage what you receive in{" "}
          <Link to="/settings/notifications" className="font-semibold text-sky-700 underline">
            Settings → Notifications
          </Link>
          . Check whether promotional notifications are enabled for your account before expecting
          these updates.
        </p>
      </div>
    </main>
  );
}
