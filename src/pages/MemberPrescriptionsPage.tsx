import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { useQuery } from "convex/react";
import { ArrowLeft, FileHeart, Loader2, Printer, Stethoscope } from "lucide-react";
import { Link } from "react-router";

export default function MemberPrescriptionsPage() {
  const prescriptions = useQuery(api.members.myPrescriptions);

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <Button asChild variant="ghost" size="sm" className="mb-4 h-9 gap-1.5 text-muted-foreground">
          <Link to="/community/dashboard">
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </Button>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-700">
          History
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900">
          Prescriptions
        </h1>
        <p className="mt-1 text-[12px] leading-5 text-slate-600">
          Only prescriptions linked to your own Member account are shown here.
        </p>

        {prescriptions === undefined ? (
          <div className="mt-6 flex items-center gap-2 rounded-2xl border border-sky-100 bg-white p-5 text-[12px] text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading your prescriptions…
          </div>
        ) : prescriptions.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-sky-200 bg-white p-8 text-center">
            <FileHeart className="mx-auto size-8 text-slate-400" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
              No prescriptions yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-slate-500">
              When a doctor issues a prescription for your Member ID, it appears here for you.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {prescriptions.map((prescription) => (
              <article
                key={String(prescription._id)}
                className="rounded-2xl border border-sky-100 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <Stethoscope className="size-4" />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-bold text-slate-900">
                        {prescription.hospitalName}
                      </p>
                      <p className="text-[10.5px] text-slate-500">
                        Prescribed by {prescription.doctorName}
                      </p>
                    </div>
                  </div>
                  <time className="text-[10.5px] text-slate-500">
                    {new Date(prescription.createdAt).toLocaleDateString("en-IN")}
                  </time>
                </div>
                <ul className="mt-4 divide-y divide-sky-50 rounded-xl border border-sky-100">
                  {prescription.items.map((item, index) => (
                    <li key={`${item.name}-${index}`} className="px-3 py-2.5 text-[11.5px]">
                      <span className="font-semibold text-slate-900">{item.name}</span>
                      <span className="text-slate-500">
                        {" "}
                        · {item.dose} · {item.quantity}
                      </span>
                      {item.instructions && (
                        <span className="mt-0.5 block text-[10.5px] text-slate-500">
                          {item.instructions}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-[11px]"
                    onClick={() => window.print()}
                  >
                    <Printer className="size-3.5" /> Print / save PDF
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
