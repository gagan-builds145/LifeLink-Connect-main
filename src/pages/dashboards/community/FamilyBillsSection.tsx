import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/blood";
import { FAMILY_RELATIONS, relationLabelForValue, type FamilyRelation } from "@/lib/family";
import { formatRupees } from "@/lib/payroll";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import {
  Check,
  Clock3,
  Eye,
  FileText,
  GitBranch,
  HeartHandshake,
  IndianRupee,
  Loader2,
  Lock,
  Receipt,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FamilyTreeChart, type FamilyTreeNodeView } from "./FamilyTreeChart";

type BillsData = NonNullable<FunctionReturnType<typeof api.family.sharedBills>>;
type BillRow = BillsData["bills"][number];
type ReportsData = NonNullable<FunctionReturnType<typeof api.family.sharedReports>>;

function BillCard({ bill }: { bill: BillRow }) {
  const pay = useMutation(api.family.payBillLifeLink);
  const [amount, setAmount] = useState(bill.remaining > 0 ? String(bill.remaining) : "");
  const [busy, setBusy] = useState(false);

  const entered = Number(amount);
  const valid =
    Number.isFinite(entered) && entered > 0 && entered <= bill.remaining + 0.005;
  const remaining = bill.remaining > 0.005;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const result = await pay({ billId: bill._id, amount: entered });
      toast.success(
        result.remaining > 0.005
          ? `Paid ${formatRupees(entered)} via LifeLink Pay`
          : `Paid ${formatRupees(entered)} via LifeLink Pay. Bill fully paid.`,
        {
          description:
            result.remaining > 0.005
              ? `Remaining to pay: ${formatRupees(result.remaining)}`
              : undefined,
        },
      );
    } catch (error) {
      toast.error("Could not pay the bill", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-background p-3 text-[11.5px]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12.5px] font-bold">{bill.hospitalName}</p>
          <p className="font-mono text-[10.5px] text-muted-foreground">
            {bill.billNumber} · {formatDateTime(bill.createdAt)}
          </p>
          <p className="mt-0.5 text-muted-foreground">
            Patient {bill.patientName} · Member ID {bill.donorId}
          </p>
        </div>
        {bill.status === "paid" ? (
          <Badge variant="secondary">Paid in full</Badge>
        ) : bill.status === "partial" ? (
          <Badge variant="default">{formatRupees(bill.remaining)} remaining</Badge>
        ) : (
          <Badge variant="outline">Unpaid</Badge>
        )}
      </div>

      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[300px] text-left text-[10.5px]">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="py-1 pr-2 font-semibold">Service</th>
              <th className="py-1 pr-2 text-right font-semibold">Qty</th>
              <th className="py-1 pr-2 text-right font-semibold">Rate</th>
              <th className="py-1 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((item, index) => (
              <tr key={index} className="border-b border-border/50 last:border-0">
                <td className="py-1 pr-2">{item.service}</td>
                <td className="py-1 pr-2 text-right">{item.quantity}</td>
                <td className="py-1 pr-2 text-right">{formatRupees(item.rate)}</td>
                <td className="py-1 text-right">{formatRupees(item.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-2 ml-auto w-full max-w-[260px] space-y-1">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatRupees(bill.subtotal)}</span>
        </div>
        <div className="flex justify-between">
          <span>Discount</span>
          <span>- {formatRupees(bill.discount)}</span>
        </div>
        <div className="flex justify-between">
          <span>Tax ({bill.taxPercent}%)</span>
          <span>{formatRupees(bill.tax)}</span>
        </div>
        {Math.abs(bill.adjustment) > 0.005 && (
          <div className="flex justify-between">
            <span>Edited payable adjustment</span>
            <span>
              {bill.adjustment > 0 ? "+ " : "- "}
              {formatRupees(Math.abs(bill.adjustment))}
            </span>
          </div>
        )}
        <div className="flex justify-between border-t border-border pt-1 font-bold">
          <span>Total payable</span>
          <span>{formatRupees(bill.total)}</span>
        </div>
        <div className="flex justify-between">
          <span>Paid</span>
          <span>{formatRupees(bill.paidTotal)}</span>
        </div>
        <div className="flex justify-between border-t border-border pt-1 text-[12.5px] font-extrabold">
          <span>{remaining ? "Remaining to pay" : "Status"}</span>
          <span className={remaining ? "text-primary" : "text-emerald-700"}>
            {remaining ? formatRupees(bill.remaining) : "Paid in full"}
          </span>
        </div>
        {bill.overpaid > 0.005 && (
          <p className="text-[10px] text-muted-foreground">
            Extra paid: {formatRupees(bill.overpaid)} (more than the current payable amount).
          </p>
        )}
      </div>

      {bill.notes && <p className="mt-2 text-muted-foreground">Note: {bill.notes}</p>}

      {bill.payments.length > 0 && (
        <div className="mt-3 border-t border-border pt-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Payments
          </p>
          <div className="mt-1.5 space-y-1">
            {bill.payments.map((payment) => (
              <div
                key={payment._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-2 py-1.5 text-[10.5px]"
              >
                <span className="min-w-0">
                  <span className="font-semibold">{formatRupees(payment.amount)}</span> ·{" "}
                  {payment.methodLabel} · {payment.paidByName}
                  {payment.payerRelation
                    ? ` (${payment.payerRelationLabel ?? relationLabelForValue(payment.payerRelation)})`
                    : ""}
                </span>
                <span className="text-muted-foreground">{formatDateTime(payment.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {remaining && (
        <form
          className="mt-3 border-t border-border pt-3"
          onSubmit={(event) => void submit(event)}
        >
          <p className="text-[11px] font-semibold">Pay by LifeLink Pay</p>
          <div className="mt-1.5 flex flex-wrap items-end gap-2">
            <div className="w-[150px] space-y-1">
              <Label htmlFor={`pay-${bill._id}`} className="text-[10px]">
                Amount (₹)
              </Label>
              <Input
                id={`pay-${bill._id}`}
                type="number"
                min={0}
                step="0.01"
                className="h-8 text-[11px]"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-8 gap-1.5 text-[11px]"
              disabled={busy || !valid}
            >
              {busy ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <IndianRupee className="size-3" />
              )}
              Pay {formatRupees(valid ? entered : bill.remaining)} by LifeLink Pay
            </Button>
          </div>
          <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">
            LifeLink Pay records this payment inside LifeLink. It is not a bank transfer. Cash
            payments are entered by the hospital billing department.
          </p>
        </form>
      )}
    </div>
  );
}

function ReportsPanel({
  reports,
  name,
}: {
  reports: ReportsData | undefined;
  name: string;
}) {
  if (reports === undefined) {
    return (
      <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Loading reports…
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-1.5 text-[12px] font-bold">
          <Stethoscope className="size-3.5 text-primary" /> Hospital admissions
        </h3>
        {reports.admissions.length === 0 ? (
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            No hospital admission for {name} yet.
          </p>
        ) : (
          <div className="mt-1.5 space-y-1.5">
            {reports.admissions.map((row) => (
              <div
                key={row._id}
                className="rounded-lg border border-border bg-background px-2.5 py-2 text-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{row.hospitalName}</span>
                  <Badge variant={row.status === "admitted" ? "default" : "secondary"}>
                    {row.status === "admitted"
                      ? "Admitted"
                      : `Discharged${row.outcome ? ` · ${row.outcome}` : ""}`}
                  </Badge>
                </div>
                <p className="mt-1">
                  Room {row.roomNumber}
                  {row.ward ? ` · ${row.ward}` : ""} · {row.disease}
                  {row.doctorName ? ` · Dr ${row.doctorName}` : ""}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  Admitted {formatDateTime(row.admittedAt)}
                  {row.dischargedAt ? ` · Discharged ${formatDateTime(row.dischargedAt)}` : ""}
                </p>
                {row.dischargeNotes && (
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    Discharge note: {row.dischargeNotes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="flex items-center gap-1.5 text-[12px] font-bold">
          <FileText className="size-3.5 text-primary" /> Documents uploaded by hospitals
        </h3>
        {reports.documents.length === 0 ? (
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            No hospital document for {name} yet.
          </p>
        ) : (
          <div className="mt-1.5 space-y-1.5">
            {reports.documents.map((doc) => (
              <div
                key={doc._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{doc.fileName}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {doc.hospitalName} · {doc.kind === "medical" ? "Medical report" : "General document"} ·{" "}
                    {formatDateTime(doc.createdAt)}
                  </span>
                </span>
                {doc.url ? (
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-[10.5px] font-semibold hover:bg-muted"
                  >
                    Open
                  </a>
                ) : (
                  <span className="text-[10px] text-muted-foreground">Not available</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="flex items-center gap-1.5 text-[12px] font-bold">
          <Receipt className="size-3.5 text-primary" /> Medical records
        </h3>
        {reports.medicalRecords.length === 0 ? (
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            No medical record for {name} yet.
          </p>
        ) : (
          <div className="mt-1.5 space-y-1.5">
            {reports.medicalRecords.map((rec) => (
              <div
                key={rec._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{rec.fileName}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {rec.hospitalName} · uploaded {formatDateTime(rec.uploadedAt)}
                  </span>
                </span>
                {rec.url ? (
                  <a
                    href={rec.url}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-[10.5px] font-semibold hover:bg-muted"
                  >
                    Open report
                  </a>
                ) : (
                  <Badge variant="outline">Scan pending</Badge>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function InfoRequestActions({
  busyId,
  requestId,
  onAnswer,
}: {
  busyId: string | null;
  requestId: string;
  onAnswer: (requestId: string, accept: boolean) => void;
}) {
  return (
    <span className="flex shrink-0 gap-1.5">
      <Button
        type="button"
        size="sm"
        className="h-7 gap-1 text-[10.5px]"
        disabled={busyId === requestId}
        onClick={() => onAnswer(requestId, true)}
      >
        <Check className="size-3" /> Accept
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-[10.5px]"
        disabled={busyId === requestId}
        onClick={() => onAnswer(requestId, false)}
      >
        <X className="size-3" /> Decline
      </Button>
    </span>
  );
}

/**
 * Family, private info requests and shared bills.
 *
 * 1. Connect family by member ID / LifeLink ID and relation.
 * 2. Family tree shows direct links and automatic grandparent links.
 * 3. Info requests work like an Instagram private account: a family member
 *    asks to see your bills and reports, and only you can accept or decline.
 * 4. Bills are paid only by LifeLink Pay here; cash is recorded by hospital billing.
 */
export function FamilyBillsSection() {
  const family = useQuery(api.family.myFamily);
  const [selected, setSelected] = useState<string | null>(null);
  const [linkId, setLinkId] = useState("");
  const [relation, setRelation] = useState<FamilyRelation>("mother");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const treeNodes = family?.tree.nodes ?? [];
  const activeNode: FamilyTreeNodeView | null =
    selected && family
      ? (treeNodes.find(
          (node) => String(node.userId) === selected && !node.isMe,
        ) ?? null)
      : null;
  const canViewSelected = !activeNode || activeNode.infoAccess === "granted";
  const bills = useQuery(
    api.family.sharedBills,
    activeNode
      ? canViewSelected
        ? { memberUserId: activeNode.userId }
        : "skip"
      : {},
  );
  const reports = useQuery(
    api.family.sharedReports,
    activeNode
      ? canViewSelected
        ? { memberUserId: activeNode.userId }
        : "skip"
      : {},
  );

  const addMember = useMutation(api.family.addFamilyMember);
  const respondFamily = useMutation(api.family.respondFamilyRequest);
  const removeConnection = useMutation(api.family.removeFamilyConnection);
  const requestInfo = useMutation(api.family.requestInfoAccess);
  const respondInfo = useMutation(api.family.respondInfoAccess);
  const removeInfo = useMutation(api.family.removeInfoAccess);

  const submitAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setAdding(true);
    try {
      const result = await addMember({ lifeLinkId: linkId.trim(), relation });
      toast.success(`Request sent to ${result.memberName}`, {
        description:
          "They must accept it to join your family tree. Bills and reports stay private until an info request is accepted.",
      });
      setLinkId("");
    } catch (error) {
      toast.error("Could not send the family request", { description: friendlyError(error) });
    } finally {
      setAdding(false);
    }
  };

  const answerFamily = async (connectionId: string, accept: boolean) => {
    setBusyId(connectionId);
    try {
      await respondFamily({
        connectionId: connectionId as Id<"familyConnections">,
        accept,
      });
      toast.success(accept ? "Family connection accepted" : "Family request declined", {
        description: accept
          ? "You are connected in the family tree. Share bills and reports only after accepting an info request."
          : undefined,
      });
    } catch (error) {
      toast.error("Could not answer the request", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const removeConnectionAction = async (connectionId: string) => {
    setBusyId(connectionId);
    try {
      await removeConnection({
        connectionId: connectionId as Id<"familyConnections">,
      });
      const linked = family?.connected.find((row) => row.connectionId === connectionId);
      if (linked && selected === String(linked.userId)) setSelected(null);
      toast.success("Family connection removed");
    } catch (error) {
      toast.error("Could not remove the connection", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const askInfo = async (node: FamilyTreeNodeView) => {
    const key = `info-${node.userId}`;
    setBusyId(key);
    try {
      await requestInfo({ targetUserId: node.userId });
      toast.success(`Info request sent to ${node.name}`, {
        description:
          "They must accept it before you can see their hospital bills and reports.",
      });
    } catch (error) {
      toast.error("Could not send the info request", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const answerInfo = async (requestId: string, accept: boolean) => {
    setBusyId(requestId);
    try {
      await respondInfo({
        requestId: requestId as Id<"familyInfoRequests">,
        accept,
      });
      toast.success(
        accept ? "Information request accepted" : "Information request declined",
        {
          description: accept
            ? "They can now see your hospital bills and reports. You can stop sharing at any time."
            : "Your information stays private.",
        },
      );
    } catch (error) {
      toast.error("Could not answer the info request", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const removeInfoAction = async (requestId: string, message: string) => {
    setBusyId(requestId);
    try {
      await removeInfo({ requestId: requestId as Id<"familyInfoRequests"> });
      toast.success(message);
    } catch (error) {
      toast.error("Could not update the info access", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const selectNode = (node: FamilyTreeNodeView) => {
    if (node.isMe) {
      setSelected(null);
    } else {
      setSelected(String(node.userId));
      window.setTimeout(() => {
        document
          .getElementById("family-bills-reports")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  };

  const memberNodes = [...treeNodes]
    .filter((node) => !node.isMe)
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        Number(a.auto) - Number(b.auto) ||
        a.name.localeCompare(b.name),
    );
  const targetName = activeNode ? activeNode.name : "you";
  const infoRequests = family?.infoRequests;
  const hasAnyInfoActivity = Boolean(
    infoRequests &&
      (infoRequests.incoming.length > 0 ||
        infoRequests.outgoing.length > 0 ||
        infoRequests.sharedWithMe.length > 0 ||
        infoRequests.sharedByMe.length > 0),
  );

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-bold">
          <Users className="size-4 text-primary" /> Connect family
        </h2>
        <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
          Connect your mother, father, son, daughter, brother, sister, grandfather, grandmother,
          grandson, granddaughter, husband, wife, guardian or other family member with their
          LifeLink ID (or member ID). They must accept to join your family tree. Bills and reports
          stay private until you accept an info request. Bills are paid by LifeLink Pay only.
        </p>
        <form
          className="mt-3 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end"
          onSubmit={(event) => void submitAdd(event)}
        >
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="family-life-link-id">Family member&apos;s LifeLink ID / member ID</Label>
            <Input
              id="family-life-link-id"
              className="uppercase"
              placeholder="LL-D-0001"
              value={linkId}
              onChange={(event) => setLinkId(event.target.value.toUpperCase())}
            />
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="family-relation">They are my</Label>
            <select
              id="family-relation"
              className="h-9 w-full rounded-lg border border-border bg-background px-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              value={relation}
              onChange={(event) => setRelation(event.target.value as FamilyRelation)}
            >
              {FAMILY_RELATIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="submit"
            size="sm"
            className="h-9 gap-1.5 text-[11.5px]"
            disabled={adding || linkId.trim().length < 4}
          >
            {adding ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <UserPlus className="size-3.5" />
            )}
            Send request
          </Button>
        </form>

        {family === undefined ? (
          <div className="mt-3 flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading family…
          </div>
        ) : (
          <>
            {family.incoming.length > 0 && (
              <div className="mt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  Family requests for you
                </p>
                <div className="mt-1.5 space-y-1.5">
                  {family.incoming.map((row) => (
                    <div
                      key={row.connectionId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/[0.04] px-3 py-2 text-[11.5px]"
                    >
                      <span className="min-w-0">
                        <span className="font-semibold">{row.name}</span> ({row.lifeLinkId}) wants
                        to connect you as their {row.relationLabel}.
                      </span>
                      <span className="flex shrink-0 gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 gap-1 text-[10.5px]"
                          disabled={busyId === row.connectionId}
                          onClick={() => void answerFamily(row.connectionId, true)}
                        >
                          <Check className="size-3" /> Accept
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 text-[10.5px]"
                          disabled={busyId === row.connectionId}
                          onClick={() => void answerFamily(row.connectionId, false)}
                        >
                          <X className="size-3" /> Decline
                        </Button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {family.outgoing.length > 0 && (
              <div className="mt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  Waiting for acceptance
                </p>
                <div className="mt-1.5 space-y-1.5">
                  {family.outgoing.map((row) => (
                    <div
                      key={row.connectionId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-[11.5px]"
                    >
                      <span className="min-w-0">
                        <span className="font-semibold">{row.name}</span> ({row.lifeLinkId}) · They
                        are your {row.relationLabel.toLowerCase()}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 text-[10.5px] text-destructive"
                        disabled={busyId === row.connectionId}
                        onClick={() =>
                          void removeConnectionAction(String(row.connectionId))
                        }
                      >
                        <Trash2 className="size-3" /> Cancel
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Connected family
              </p>
              {family.connected.length === 0 ? (
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  No family member connected yet. Send a request above.
                </p>
              ) : (
                <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                  {family.connected.map((row) => (
                    <div
                      key={String(row.connectionId)}
                      className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-[11.5px]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          {row.name}{" "}
                          <span className="font-normal text-muted-foreground">
                            · {row.relationLabel} · {row.lifeLinkId}
                          </span>
                        </span>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 shrink-0 gap-1 text-[10.5px] text-destructive"
                        disabled={busyId === row.connectionId}
                        onClick={() =>
                          void removeConnectionAction(String(row.connectionId))
                        }
                      >
                        <Trash2 className="size-3" /> Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {family && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[14px] font-bold">
              <GitBranch className="size-4 text-primary" /> Family tree
            </h2>
            <span className="rounded-full border border-border bg-background px-2.5 py-1 font-mono text-[10px] text-muted-foreground">
              Your ID: {family.me.lifeLinkId ?? family.me.donorId ?? "—"}
            </span>
          </div>
          <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
            Tap a person to see their bills and reports or to send an info request. If a
            grandparent connects a parent and that parent connects a child, the grandparent and
            grandchild are linked automatically (dashed line).
          </p>
          <div className="mt-3">
            <FamilyTreeChart
              nodes={treeNodes}
              edges={family.tree.edges}
              selectedUserId={activeNode ? String(activeNode.userId) : null}
              onSelect={selectNode}
            />
          </div>
        </section>
      )}

      {family && (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-[14px] font-bold">
            <ShieldCheck className="size-4 text-primary" /> Private info requests
          </h2>
          <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
            Family members cannot see your bills or reports automatically. First they send a
            request. You accept only if you want to share, just like an Instagram private account.
            You can stop sharing at any time.
          </p>

          {infoRequests && infoRequests.incoming.length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-primary">
                Requests for you
              </p>
              <div className="mt-1.5 space-y-1.5">
                {infoRequests.incoming.map((row) => (
                  <div
                    key={row.requestId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/[0.04] px-3 py-2 text-[11.5px]"
                  >
                    <span className="min-w-0">
                      <span className="font-semibold">{row.name}</span> ({row.relationLabel} ·{" "}
                      {row.lifeLinkId}) wants to see your hospital bills and reports.
                    </span>
                    <InfoRequestActions
                      busyId={busyId}
                      requestId={row.requestId}
                      onAnswer={(requestId, accept) => void answerInfo(requestId, accept)}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {infoRequests && infoRequests.outgoing.length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                Waiting for acceptance
              </p>
              <div className="mt-1.5 space-y-1.5">
                {infoRequests.outgoing.map((row) => (
                  <div
                    key={row.requestId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-[11.5px]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
                      <span>
                        Waiting for <span className="font-semibold">{row.name}</span> (
                        {row.lifeLinkId}) to accept your info request.
                      </span>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10.5px]"
                      disabled={busyId === row.requestId}
                      onClick={() =>
                        void removeInfoAction(row.requestId, "Info request cancelled")
                      }
                    >
                      Cancel
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {infoRequests && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-background p-3">
                <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  <Eye className="size-3.5 text-emerald-600" /> People who can see your info
                </p>
                {infoRequests.sharedByMe.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    No one can see your bills or reports yet.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {infoRequests.sharedByMe.map((row) => (
                      <div
                        key={row.requestId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="min-w-0">
                          <span className="font-semibold">{row.name}</span> ({row.relationLabel})
                          <span className="block truncate text-[10px] text-muted-foreground">
                            {row.lifeLinkId}
                          </span>
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px]"
                          disabled={busyId === row.requestId}
                          onClick={() =>
                            void removeInfoAction(
                              row.requestId,
                              `Stopped sharing your information with ${row.name}`,
                            )
                          }
                        >
                          Stop sharing
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border bg-background p-3">
                <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  <Lock className="size-3.5 text-primary" /> Info you can see
                </p>
                {infoRequests.sharedWithMe.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    You cannot see any family member&apos;s bills or reports yet.
                  </p>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {infoRequests.sharedWithMe.map((row) => (
                      <div
                        key={row.requestId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="min-w-0">
                          <span className="font-semibold">{row.name}</span> ({row.relationLabel})
                          <span className="block truncate text-[10px] text-muted-foreground">
                            {row.lifeLinkId}
                          </span>
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px]"
                          disabled={busyId === row.requestId}
                          onClick={() =>
                            void removeInfoAction(
                              row.requestId,
                              `Removed access to ${row.name}'s information`,
                            )
                          }
                        >
                          Stop viewing
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {family && !hasAnyInfoActivity && (
            <p className="mt-3 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-2.5 text-[11px] text-muted-foreground">
              No info requests yet. Select a family member in the tree or below to send one.
            </p>
          )}
        </section>
      )}

      <section
        id="family-bills-reports"
        className="scroll-mt-20 rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <h2 className="flex items-center gap-2 text-[14px] font-bold">
          <Receipt className="size-4 text-primary" /> Hospital bills & reports for {targetName}
        </h2>

        {family && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className={
                activeNode === null
                  ? "rounded-lg border border-primary bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground"
                  : "rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-medium hover:bg-muted"
              }
            >
              Me ({family.me.lifeLinkId ?? family.me.donorId ?? "my account"})
            </button>
            {memberNodes.map((node) => {
              const active = activeNode?.userId === node.userId;
              return (
                <button
                  key={node.userId}
                  type="button"
                  onClick={() => setSelected(String(node.userId))}
                  className={
                    active
                      ? "inline-flex items-center gap-1 rounded-lg border border-primary bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground"
                      : "inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-medium hover:bg-muted"
                  }
                >
                  {node.infoAccess === "granted" ? (
                    <Eye className="size-3 text-emerald-600" />
                  ) : node.infoAccess === "pending" ? (
                    <Clock3 className="size-3 text-muted-foreground" />
                  ) : (
                    <Lock className="size-3 text-muted-foreground" />
                  )}
                  {node.name} · {node.relationLabel}
                  {node.auto && (
                    <span className="rounded-full bg-amber-100 px-1.5 text-[8px] font-bold uppercase text-amber-800">
                      Auto
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {family === undefined ? (
          <div className="mt-3 flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading family…
          </div>
        ) : activeNode ? (
          <>
            <p className="mt-2 text-[11.5px] leading-5 text-muted-foreground">
              {activeNode.name} is your {activeNode.relationLabel.toLowerCase()} in the family
              tree ({activeNode.lifeLinkId}).{" "}
              {activeNode.auto
                ? "This link was added automatically through parents."
                : "This is a direct family connection."}
            </p>

            {canViewSelected ? (
              <>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-900">
                  <span className="flex min-w-0 items-start gap-1.5">
                    <Eye className="mt-0.5 size-3.5 shrink-0" />
                    <span>
                      {activeNode.name} accepted your info request. You can see their hospital
                      bills and reports.
                    </span>
                  </span>
                  {activeNode.infoRequestId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[10.5px]"
                      disabled={busyId === activeNode.infoRequestId}
                      onClick={() =>
                        void removeInfoAction(
                          String(activeNode.infoRequestId),
                          `Stopped viewing ${activeNode.name}'s information`,
                        )
                      }
                    >
                      Stop viewing
                    </Button>
                  )}
                </div>
                <BillsAndReports
                  bills={bills}
                  reports={reports}
                  targetName={activeNode.name}
                  donorId={bills?.target.donorId ?? activeNode.lifeLinkId}
                />
              </>
            ) : (
              <div className="mt-3 rounded-xl border border-dashed border-border bg-muted/20 p-4 text-center">
                <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Lock className="size-4.5" />
                </span>
                <h3 className="mt-2 text-[12.5px] font-bold">
                  {activeNode.name}&apos;s information is private
                </h3>
                <p className="mx-auto mt-1 max-w-md text-[11px] leading-5 text-muted-foreground">
                  {activeNode.infoAccess === "pending"
                    ? `Your info request is waiting for ${activeNode.name} to accept. You can see their bills and reports after they accept.`
                    : `Send ${activeNode.name} an information request. They must accept it before you can see their hospital bills and reports.`}
                </p>

                {activeNode.incomingRequestId && (
                  <div className="mx-auto mt-3 max-w-md rounded-xl border border-primary/25 bg-primary/[0.04] px-3 py-2.5 text-left text-[11px]">
                    <p>
                      <span className="font-semibold">{activeNode.name}</span> asked to see your
                      hospital bills and reports first. Accepting only shares your information;
                      your own request is separate.
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <InfoRequestActions
                        busyId={busyId}
                        requestId={String(activeNode.incomingRequestId)}
                        onAnswer={(requestId, accept) => void answerInfo(requestId, accept)}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  {activeNode.infoAccess === "pending" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1.5 text-[11px]"
                      disabled={busyId === `info-${activeNode.userId}`}
                      onClick={() => void askInfo(activeNode)}
                    >
                      <Clock3 className="size-3.5" /> Request pending
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 gap-1.5 text-[11px]"
                      disabled={busyId === `info-${activeNode.userId}`}
                      onClick={() => void askInfo(activeNode)}
                    >
                      {busyId === `info-${activeNode.userId}` ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="size-3.5" />
                      )}
                      Request info access
                    </Button>
                  )}
                  {activeNode.pendingInfoRequestId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-[11px]"
                      disabled={busyId === activeNode.pendingInfoRequestId}
                      onClick={() =>
                        void removeInfoAction(
                          String(activeNode.pendingInfoRequestId),
                          "Info request cancelled",
                        )
                      }
                    >
                      Cancel request
                    </Button>
                  )}
                  {activeNode.infoAccess === "none" && (
                    <span className="text-[10.5px] text-muted-foreground">
                      {activeNode.name} gets a request notification.
                    </span>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="mt-0.5 text-[11.5px] leading-5 text-muted-foreground">
              Bills sent by hospitals to member ID {bills?.target.donorId ?? "—"}. A bill shows the
              remaining amount until it is fully paid. If the hospital edits the payable amount
              after a payment, the new remaining amount is shown here.
            </p>
            <BillsAndReports
              bills={bills}
              reports={reports}
              targetName="you"
              donorId={bills?.target.donorId ?? family.me.donorId ?? "—"}
            />
          </>
        )}

        <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-4 text-muted-foreground">
          <HeartHandshake className="mt-0.5 size-3 shrink-0 text-primary" />
          Only you and family members whose info request you accepted can see these bills and
          reports. You can stop sharing at any time. Pay by LifeLink Pay only; cash is recorded by
          the hospital billing department.
        </p>
      </section>
    </div>
  );
}

function BillsAndReports({
  bills,
  reports,
  targetName,
  donorId,
}: {
  bills: BillsData | undefined;
  reports: ReportsData | undefined;
  targetName: string;
  donorId: string;
}) {
  return (
    <>
      <div className="mt-3 space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-[12px] font-bold">
          <Receipt className="size-3.5 text-primary" /> Hospital bills
        </h3>
        {bills === undefined ? (
          <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading bills…
          </div>
        ) : bills.bills.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-5 text-center text-[11.5px] text-muted-foreground">
            No hospital bill for {targetName} yet.
          </p>
        ) : (
          bills.bills.map((bill) => (
            <BillCard
              key={`${bill._id}-${bill.total}-${bill.remaining}`}
              bill={bill}
            />
          ))
        )}
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <h3 className="flex items-center gap-1.5 text-[12px] font-bold">
          <FileText className="size-3.5 text-primary" /> Hospital reports
        </h3>
        <p className="mt-0.5 text-[10.5px] text-muted-foreground">
          Admissions, hospital documents and medical records for member ID {donorId}.
        </p>
        <div className="mt-2.5">
          <ReportsPanel reports={reports} name={targetName} />
        </div>
      </div>
    </>
  );
}
