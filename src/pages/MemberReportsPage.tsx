import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router";

function formatReportDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export default function MemberReportsPage() {
  const reports = useQuery(api.memberRecords.myHospitalReports);

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <Button asChild variant="ghost" size="sm" className="mb-4 h-9 gap-1.5 text-muted-foreground">
          <Link to="/community/dashboard">
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </Button>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-700">History</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900">
          Hospital Reports
        </h1>
        <p className="mt-1 flex items-start gap-1.5 text-[12px] leading-5 text-slate-600">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-teal-600" />
          Only you and authorised healthcare staff can access these reports.
        </p>

        {reports === undefined ? (
          <div className="mt-6 flex items-center gap-2 rounded-2xl border border-sky-100 bg-white p-5 text-[12px] text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading your reports…
          </div>
        ) : reports.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-sky-200 bg-white p-8 text-center">
            <FileText className="mx-auto size-8 text-slate-400" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
              No hospital reports yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-slate-500">
              Laboratory reports and hospital documents saved under your Member ID appear here.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {reports.map((report) => (
              <article
                key={report._id}
                className="rounded-2xl border border-sky-100 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-teal-700">
                      {report.category}
                    </p>
                    <h2 className="mt-0.5 font-display text-[16px] font-extrabold text-slate-900">
                      {report.title}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {report.hospitalName} · {formatReportDate(report.reportDate)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${
                      report.fileUrl
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                        : "bg-amber-50 text-amber-700 ring-amber-200"
                    }`}
                  >
                    {report.status}
                  </span>
                </div>

                {report.summary && (
                  <p className="mt-3 whitespace-pre-wrap rounded-xl bg-sky-50/60 p-3 text-[11.5px] leading-5 text-slate-700">
                    {report.summary}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {report.fileUrl ? (
                    <>
                      <Button asChild size="sm" className="h-8 gap-1.5 text-[11px]">
                        <a href={report.fileUrl} target="_blank" rel="noreferrer noopener">
                          <ExternalLink className="size-3.5" /> View report
                        </a>
                      </Button>
                      <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-[11px]">
                        <a
                          href={report.fileUrl}
                          download={report.fileName ?? "report"}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          <Download className="size-3.5" /> Download
                        </a>
                      </Button>
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      {report.status === "Processing"
                        ? "The report file is still being checked. It will open here once ready."
                        : "No report file is attached. Details are shown above."}
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
