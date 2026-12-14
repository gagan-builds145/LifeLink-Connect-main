import { api } from "@/convex/_generated/api";
import { DemoBadge, EmptyState } from "@/components/lifelink/ui-bits";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDateTime } from "@/lib/blood";
import { useQuery } from "convex/react";
import { FileClock, History, Loader2 } from "lucide-react";

export function AuditSection({ isOversight }: { isOversight: boolean }) {
  const audit = useQuery(api.stats.auditTrail, isOversight ? { limit: 60 } : "skip");

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4">
        <h2 className="text-[14px] font-bold">Audit trail</h2>
        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
          Inventory, request, organization and donation changes. Actor roles are recorded;
          sensitive medical details are intentionally not duplicated here.
        </p>
      </div>
      <div className="rounded-2xl border border-border bg-card">
        {!isOversight ? (
          <EmptyState
            icon={FileClock}
            title="Red Cross oversight only"
            description="The network audit trail is visible to Red Cross and admin accounts."
          />
        ) : audit === undefined ? (
          <div className="flex items-center justify-center gap-2 py-14 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading audit log…
          </div>
        ) : audit.length === 0 ? (
          <EmptyState
            icon={FileClock}
            title="No audit events yet"
            description="Status changes and inventory movements will appear here with their actor role and timestamp."
          />
        ) : (
          <ScrollArea className="max-h-[560px]">
            <ol className="divide-y divide-border">
              {audit.map((entry) => (
                <li key={entry._id} className="flex gap-3 p-4">
                  <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary">
                    <History className="size-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[11.5px] font-semibold">{entry.action}</p>
                      <span className="rounded-full bg-muted px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                        {entry.actorRole}
                      </span>
                      {entry.isDemo && <DemoBadge />}
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-5 text-muted-foreground">
                      {entry.detail}
                    </p>
                    <p className="mt-0.5 text-[9.5px] text-muted-foreground/70">
                      {entry.entityType} · {entry.entityId} · {formatDateTime(entry.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </ScrollArea>
        )}
      </div>
    </div>
  );
}
