import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  BloodGroupChip,
  DemoBadge,
  EmptyState,
  StatusBadge,
  UrgencyBadge,
} from "@/components/lifelink/ui-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  COMPONENT_LABELS,
  STATUS_LABELS,
  URGENCIES,
  URGENCY_LABELS,
  formatDateTime,
  formatRelative,
  type Component,
  type RequestStatus,
} from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { ClipboardCheck, FileClock, Loader2, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

export function RequestsSection({ isBloodBank }: { isBloodBank: boolean }) {
  const requests = useQuery(api.requests.listForStaff, {});
  const updateStatus = useMutation(api.requests.updateStatus);

  const [requestFilter, setRequestFilter] = useState("all");
  const [urgencyFilter, setUrgencyFilter] = useState("all");
  const [requestSearch, setRequestSearch] = useState("");
  const [verifyBusy, setVerifyBusy] = useState<string | null>(null);

  const filteredRequests = useMemo(() => {
    const search = requestSearch.trim().toLowerCase();
    return (requests ?? [])
      .filter((r) => (requestFilter === "all" ? true : r.status === requestFilter))
      .filter((r) => (urgencyFilter === "all" ? true : r.urgency === urgencyFilter))
      .filter((r) =>
        search
          ? [r.requestId, r.hospitalName, r.city, r.patientRef]
              .join(" ")
              .toLowerCase()
              .includes(search)
          : true,
      );
  }, [requests, requestFilter, urgencyFilter, requestSearch]);

  const startReview = async (id: Id<"bloodRequests">, requestId: string) => {
    setVerifyBusy(id);
    try {
      await updateStatus({
        id,
        status: "under_verification",
        note: "Document review started by Red Cross staff.",
      });
      toast.success(`Request ${requestId} moved to verification`);
    } catch (err) {
      toast.error("Could not update request", { description: friendlyError(err) });
    } finally {
      setVerifyBusy(null);
    }
  };

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-[14px] font-bold">Request verification queue</h2>
            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
              Shared hospital and requestor requests. Review the document, then verify, reject with
              a reason, reserve stock and dispatch from the request page.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={requestSearch}
                onChange={(e) => setRequestSearch(e.target.value)}
                placeholder="Search ID, hospital, city"
                className="h-9 w-[200px] pl-8 text-[11.5px]"
              />
            </div>
            <Select value={requestFilter} onValueChange={setRequestFilter}>
              <SelectTrigger className="h-9 w-[150px] text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {[
                  "pending",
                  "under_verification",
                  "approved",
                  "dispatched",
                  "partially_fulfilled",
                  "received",
                  "fulfilled",
                  "rejected",
                  "cancelled",
                ].map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABELS[s as RequestStatus]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={urgencyFilter} onValueChange={setUrgencyFilter}>
              <SelectTrigger className="h-9 w-[130px] text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All urgency</SelectItem>
                {URGENCIES.map((u) => (
                  <SelectItem key={u} value={u}>
                    {URGENCY_LABELS[u]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {requests === undefined ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading requests…
          </div>
        ) : filteredRequests.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No requests in this view"
            description="Adjust the filters, or wait for a new verified request to arrive."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Requirement</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Needed by</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Next action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRequests.map((r) => (
                  <TableRow key={r._id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <BloodGroupChip group={r.bloodGroup} size="sm" />
                        <div>
                          <p className="text-[11.5px] font-semibold">{r.requestId}</p>
                          <p className="flex items-center gap-1 text-[9.5px] text-muted-foreground">
                            {r.isDemo && <DemoBadge className="scale-90" />}
                            {formatRelative(r.createdAt)}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-[11px] font-medium">
                        {COMPONENT_LABELS[r.component as Component]}
                      </p>
                      <p className="text-[9.5px] text-muted-foreground">{r.units} unit(s)</p>
                    </TableCell>
                    <TableCell>
                      <p className="text-[11px]">{r.hospitalName}</p>
                      <p className="text-[9.5px] text-muted-foreground">
                        {r.city} · {r.source}
                      </p>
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
                        {r.status === "pending" && !isBloodBank && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            disabled={verifyBusy === r._id}
                            onClick={() =>
                              void startReview(r._id as Id<"bloodRequests">, r.requestId)
                            }
                          >
                            {verifyBusy === r._id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <FileClock className="size-3" />
                            )}
                            Review
                          </Button>
                        )}
                        <Button
                          asChild
                          size="sm"
                          variant={r.status === "pending" ? "ghost" : "default"}
                          className="h-7 text-[10px]"
                        >
                          <Link to={`/requests/${r._id}`}>Open</Link>
                        </Button>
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
