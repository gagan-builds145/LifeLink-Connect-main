import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BloodGroupChip, EmptyState, StatusBadge, UrgencyBadge } from "@/components/lifelink/ui-bits";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { COMPONENT_LABELS, formatDateTime, type Component } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { ClipboardList, Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import type { NavigateHospital } from "./shared";

export function RequestsSection({ onNavigate }: { onNavigate: NavigateHospital }) {
  const requests = useQuery(api.requests.mine);
  const updateStatus = useMutation(api.requests.updateStatus);
  const [cancelBusy, setCancelBusy] = useState<string | null>(null);

  const cancel = async (id: Id<"bloodRequests">, requestId: string) => {
    setCancelBusy(id);
    try {
      await updateStatus({ id, status: "cancelled", note: "Cancelled by hospital staff." });
      toast("Hospital request cancelled", { description: `${requestId} is closed.` });
    } catch (err) {
      toast.error("Could not cancel request", { description: friendlyError(err) });
    } finally {
      setCancelBusy(null);
    }
  };

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14px] font-bold">Hospital request history</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            Each status change is attributed to an authorized actor. Confirm receipt from the
            request page when dispatched.
          </p>
        </div>
        <Button size="sm" className="w-fit gap-1.5" onClick={() => onNavigate("new")}>
          <Plus className="size-3.5" /> New request
        </Button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {requests === undefined ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading requests…
          </div>
        ) : requests.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No requests match your hospital"
            description="Submit a hospital request to start a verified workflow."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Patient ref</TableHead>
                  <TableHead>Requirement</TableHead>
                  <TableHead>Needed by</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r._id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <BloodGroupChip group={r.bloodGroup} size="sm" />
                        <div>
                          <p className="text-[11.5px] font-semibold">{r.requestId}</p>
                          <p className="text-[9.5px] text-muted-foreground">
                            {r.isDemo ? "Demo Data" : r.source}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-[10.5px] text-muted-foreground">
                      {r.patientRef}
                    </TableCell>
                    <TableCell>
                      <p className="text-[11px]">{COMPONENT_LABELS[r.component as Component]}</p>
                      <p className="text-[9.5px] text-muted-foreground">{r.units} unit(s)</p>
                    </TableCell>
                    <TableCell className="text-[10.5px] text-muted-foreground">
                      {formatDateTime(r.requiredBy)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <StatusBadge status={r.status} />
                        <UrgencyBadge urgency={r.urgency} />
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px]"
                        >
                          <Link to={`/requests/${r._id}`}>Open</Link>
                        </Button>
                        {(r.status === "pending" || r.status === "under_verification") && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-[10px] text-muted-foreground hover:text-primary"
                            disabled={cancelBusy === r._id}
                            onClick={() =>
                              void cancel(r._id as Id<"bloodRequests">, r.requestId)
                            }
                          >
                            {cancelBusy === r._id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              "Cancel"
                            )}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
