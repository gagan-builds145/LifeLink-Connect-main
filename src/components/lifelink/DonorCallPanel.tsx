import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { Info, Loader2, PhoneCall, PhoneOff } from "lucide-react";
import { formatDateTime } from "@/lib/blood";

const STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  initiated: "Call initiated",
  ringing: "Ringing",
  answered: "Answered",
  completed: "Completed",
  failed: "Failed",
  no_answer: "No answer",
  busy: "Busy",
  suppressed: "Not called",
  opted_out: "Opted out",
};

const STATUS_STYLES: Record<string, string> = {
  answered: "bg-teal-50 text-teal-800",
  completed: "bg-teal-50 text-teal-800",
  initiated: "bg-primary/10 text-primary",
  ringing: "bg-primary/10 text-primary",
  queued: "bg-muted text-muted-foreground",
  suppressed: "bg-amber-50 text-amber-800",
  opted_out: "bg-muted text-muted-foreground",
  failed: "bg-red-50 text-red-700",
  no_answer: "bg-amber-50 text-amber-800",
  busy: "bg-amber-50 text-amber-800",
};

/**
 * Automated donor call status for the requesting institution. Shows the verified
 * institution name that was used in the spoken script, plus delivery state. A
 * placed or answered call is never treated as blood supply.
 */
export function DonorCallPanel({ requestId }: { requestId: Id<"bloodRequests"> }) {
  const data = useQuery(api.donorCalls.callStatusForRequest, { requestId });

  if (data === undefined) {
    return (
      <section className="flex items-center gap-2 rounded-2xl border border-border bg-card p-4 text-[12px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading call status…
      </section>
    );
  }
  if (!data.allowed || data.calls.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-start gap-2.5 border-b border-border p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <PhoneCall className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[14px] font-bold">Automated donor calls</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Only donors who consented are called. The donor accepts or declines on the LifeLink
            website — no keypad response.
          </p>
        </div>
      </div>

      {data.summary && (
        <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
          {[
            { label: "Invited calls", value: data.summary.total },
            { label: "Placed", value: data.summary.placed },
            { label: "Answered", value: data.summary.answered },
            { label: "Not called", value: data.summary.suppressed + data.summary.optedOut },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl border border-border bg-muted/25 p-2.5">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                {stat.label}
              </p>
              <p className="mt-0.5 font-display text-[15px] font-extrabold">{stat.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="max-h-64 space-y-2 overflow-y-auto px-4 pb-4">
        {data.calls.map((call) => (
          <div key={call._id} className="rounded-xl border border-border p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[11.5px] font-semibold">{call.institutionName}</p>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                  STATUS_STYLES[call.status] ?? "bg-muted text-muted-foreground"
                }`}
              >
                {STATUS_LABELS[call.status] ?? call.status}
              </span>
              <span className="ml-auto text-[9.5px] text-muted-foreground">
                {call.donorMasked}
              </span>
            </div>
            {call.suppressionReason ? (
              <p className="mt-1 flex items-start gap-1 text-[10px] leading-4 text-amber-800">
                <PhoneOff className="mt-0.5 size-2.5 shrink-0" />
                {call.suppressionReason}
              </p>
            ) : (
              <p className="mt-1 text-[10px] text-muted-foreground">
                Attempt {call.attempt} · {call.provider.replace(/_/g, " ")}
                {call.initiatedAt ? ` · placed ${formatDateTime(call.initiatedAt)}` : ""}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-border px-4 py-3">
        <p className="flex items-start gap-1.5 text-[10px] leading-4 text-muted-foreground">
          <Info className="mt-0.5 size-3 shrink-0 text-primary" />
          A call, an answered call and a donor acceptance are invitations only. Blood is counted
          as available after collection, screening, processing and authorised release.
        </p>
      </div>
    </section>
  );
}
