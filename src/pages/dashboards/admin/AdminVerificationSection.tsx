import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  Building2,
  CheckCircle2,
  Loader2,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type QueueKind = "hospitals" | "doctors" | "nurses";
type StatusFilter = "pending" | "approved" | "verified" | "rejected" | "suspended" | "all";

const KIND_META: Record<
  QueueKind,
  { label: string; short: string; icon: typeof Building2 }
> = {
  hospitals: { label: "Hospitals", short: "Hospital", icon: Building2 },
  doctors: { label: "Doctors", short: "Doctor", icon: Stethoscope },
  nurses: { label: "Nurses", short: "Nurse", icon: UserRound },
};

function statusTone(status: string) {
  if (status === "verified" || status === "approved") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (status === "rejected") return "bg-rose-50 text-rose-700 border-rose-200";
  if (status === "pending") return "bg-amber-50 text-amber-800 border-amber-200";
  return "bg-muted text-muted-foreground border-border";
}

function statusLabel(status: string) {
  if (status === "verified") return "Approved";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function formatDate(value?: number | null) {
  if (!value) return "Not recorded";
  return new Date(value).toLocaleString();
}

function ReviewActions({
  id,
  status,
  reason,
  onReason,
  onApprove,
  onReject,
  busy,
}: {
  id: string;
  status: string;
  reason: string;
  onReason: (value: string) => void;
  onApprove: () => void;
  onReject: () => void;
  busy: boolean;
}) {
  const decided = status === "verified" || status === "approved";
  const rejected = status === "rejected";
  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      <Input
        value={reason}
        onChange={(event) => onReason(event.target.value)}
        placeholder="Rejection reason (required to reject)"
        aria-label={`Rejection reason for ${id}`}
        className="h-8 text-[11px]"
      />
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          className="h-7 gap-1 text-[10px]"
          disabled={busy}
          onClick={onApprove}
        >
          {busy ? <Loader2 className="size-3 animate-spin" /> : <CheckCircle2 className="size-3" />}
          {decided ? "Re-approve" : "Approve"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-[10px] text-rose-700"
          disabled={busy}
          onClick={onReject}
        >
          <XCircle className="size-3" />
          {rejected ? "Reject again" : "Reject"}
        </Button>
      </div>
    </div>
  );
}

export default function AdminVerificationSection() {
  const [kind, setKind] = useState<QueueKind>("hospitals");
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [search, setSearch] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useQuery(api.adminManagement.verificationCounts);
  const term = search.trim() || undefined;
  const hospitals = useQuery(
    api.adminManagement.listHospitals,
    kind === "hospitals"
      ? {
          search: term,
          status: status as "all" | "pending" | "verified" | "rejected" | "suspended",
        }
      : "skip",
  );
  const doctors = useQuery(
    api.adminManagement.listStaffApplications,
    kind === "doctors"
      ? {
          role: "doctor" as const,
          search: term,
          status: status as "all" | "pending" | "approved" | "rejected",
        }
      : "skip",
  );
  const nurses = useQuery(
    api.adminManagement.listStaffApplications,
    kind === "nurses"
      ? {
          role: "nurse" as const,
          search: term,
          status: status as "all" | "pending" | "approved" | "rejected",
        }
      : "skip",
  );
  const reviewHospital = useMutation(api.adminManagement.reviewHospital);
  const reviewStaff = useMutation(api.adminManagement.reviewStaffApplication);

  const rows = kind === "hospitals" ? hospitals : kind === "doctors" ? doctors : nurses;
  const loading = rows === undefined;
  const meta = KIND_META[kind];

  const changeKind = (next: QueueKind) => {
    setKind(next);
    setStatus("pending");
    setSearch("");
    setReasons({});
  };

  const approveHospital = async (organizationId: Parameters<typeof reviewHospital>[0]["organizationId"], key: string) => {
    setBusyId(key);
    try {
      await reviewHospital({ organizationId, decision: "approve" });
      toast.success("Hospital approved and verified.");
    } catch (error) {
      toast.error("Could not approve the hospital.", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const rejectHospital = async (organizationId: Parameters<typeof reviewHospital>[0]["organizationId"], key: string) => {
    const reason = (reasons[key] ?? "").trim();
    if (reason.length < 3) {
      toast.error("Enter a rejection reason (at least 3 characters).");
      return;
    }
    setBusyId(key);
    try {
      await reviewHospital({ organizationId, decision: "reject", reason });
      toast.success("Hospital rejected and reason recorded.");
    } catch (error) {
      toast.error("Could not reject the hospital.", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const approveStaff = async (
    doctorProfileId: Parameters<typeof reviewStaff>[0]["doctorProfileId"],
    key: string,
  ) => {
    setBusyId(key);
    try {
      await reviewStaff({ doctorProfileId, decision: "approve" });
      toast.success(`${meta.short} approved.`);
    } catch (error) {
      toast.error(`Could not approve the ${meta.short.toLowerCase()}.`, {
        description: friendlyError(error),
      });
    } finally {
      setBusyId(null);
    }
  };

  const rejectStaff = async (
    doctorProfileId: Parameters<typeof reviewStaff>[0]["doctorProfileId"],
    key: string,
  ) => {
    const reason = (reasons[key] ?? "").trim();
    if (reason.length < 3) {
      toast.error("Enter a rejection reason (at least 3 characters).");
      return;
    }
    setBusyId(key);
    try {
      await reviewStaff({ doctorProfileId, decision: "reject", reason });
      toast.success(`${meta.short} rejected and reason recorded.`);
    } catch (error) {
      toast.error(`Could not reject the ${meta.short.toLowerCase()}.`, {
        description: friendlyError(error),
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5">
        {(
          [
            ["hospitals", counts?.pendingHospitals ?? 0, "pending hospitals"],
            ["doctors", counts?.pendingDoctors ?? 0, "pending doctors"],
            ["nurses", counts?.pendingNurses ?? 0, "pending nurses"],
          ] as const
        ).map(([key, value, label]) => (
          <div key={key} className="rounded-xl border border-border bg-card px-3 py-2">
            <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              {label}
            </p>
            <p className="font-display text-[22px] font-extrabold">{value}</p>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-primary">
              Administrator review
            </p>
            <h2 className="mt-0.5 text-[13px] font-bold">Hospital and staff verification</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Verification type">
            {(Object.keys(KIND_META) as QueueKind[]).map((key) => {
              const Icon = KIND_META[key].icon;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={kind === key}
                  onClick={() => changeKind(key)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[10.5px] font-semibold",
                    kind === key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" />
                  {KIND_META[key].label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={
                kind === "hospitals"
                  ? "Search hospital, KPME number, city or email"
                  : `Search ${meta.short.toLowerCase()} name, ID, MCR/KSNC or hospital`
              }
              aria-label={`Search ${meta.label.toLowerCase()}`}
              className="h-8 pl-8 text-[11px]"
            />
          </div>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusFilter)}
            aria-label="Filter verification status"
            className="h-8 rounded-lg border border-border bg-background px-2 text-[11px]"
          >
            <option value="pending">Pending</option>
            <option value="all">All statuses</option>
            {kind === "hospitals" ? (
              <>
                <option value="verified">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </>
            ) : (
              <>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </>
            )}
          </select>
        </div>

        <div className="p-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[11px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading applications…
            </div>
          ) : rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-10 text-center text-[11.5px] text-muted-foreground">
              No {meta.label.toLowerCase()} match this search or status.
            </p>
          ) : (
            <div className="space-y-2.5">
              {rows.map((row) => {
                const key = String(row._id);
                const busy = busyId === key;
                const isHospital = kind === "hospitals";
                const rowStatus = isHospital
                  ? (row as typeof hospitals extends undefined ? never : NonNullable<typeof hospitals>[number]).status
                  : (row as NonNullable<typeof doctors>[number]).verificationStatus;
                if (isHospital) {
                  const hospital = row as NonNullable<typeof hospitals>[number];
                  return (
                    <div key={key} className="rounded-xl border border-border bg-background p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold">
                            <Building2 className="size-3.5 text-primary" />
                            {hospital.name}
                            <span className="font-mono text-[10px] font-normal text-muted-foreground">
                              {hospital.orgId}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                            {hospital.contactPerson} · {hospital.email} · {hospital.phone}
                          </p>
                          <p className="text-[10.5px] text-muted-foreground">
                            {hospital.address}, {hospital.city}
                            {hospital.state ? `, ${hospital.state}` : ""}
                            {hospital.pincode ? ` - ${hospital.pincode}` : ""}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide",
                            statusTone(rowStatus),
                          )}
                        >
                          {statusLabel(rowStatus)}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
                        <span className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 font-mono font-semibold text-sky-900">
                          KPME: {hospital.kpmeNumber ?? "Not provided"}
                        </span>
                        <span className="rounded-lg border border-border px-2 py-1 text-muted-foreground">
                          Submitted {formatDate(hospital.createdAt)}
                        </span>
                        {hospital.reviewedAt && (
                          <span className="rounded-lg border border-border px-2 py-1 text-muted-foreground">
                            Reviewed {formatDate(hospital.reviewedAt)}
                            {hospital.reviewedBy ? ` by ${hospital.reviewedBy}` : ""}
                          </span>
                        )}
                      </div>
                      {hospital.rejectionReason && (
                        <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10px] text-rose-800">
                          Rejection reason: {hospital.rejectionReason}
                        </p>
                      )}
                      <ReviewActions
                        id={hospital.orgId}
                        status={rowStatus}
                        reason={reasons[key] ?? ""}
                        onReason={(value) => setReasons((prev) => ({ ...prev, [key]: value }))}
                        onApprove={() => void approveHospital(hospital._id, key)}
                        onReject={() => void rejectHospital(hospital._id, key)}
                        busy={busy}
                      />
                    </div>
                  );
                }
                const staff = row as NonNullable<typeof doctors>[number];
                return (
                  <div key={key} className="rounded-xl border border-border bg-background p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold">
                          <ShieldCheck className="size-3.5 text-primary" />
                          {staff.fullName}
                          <span className="font-mono text-[10px] font-normal text-muted-foreground">
                            {staff.doctorId}
                          </span>
                        </p>
                        <p className="mt-1 text-[10.5px] text-muted-foreground">
                          {staff.hospitalName} · {staff.email} · donor {staff.donorId}
                        </p>
                        {staff.qualification || staff.specialty || staff.department ? (
                          <p className="text-[10.5px] text-muted-foreground">
                            {[staff.qualification, staff.specialty, staff.department]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide",
                          statusTone(rowStatus),
                        )}
                      >
                        {statusLabel(rowStatus)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
                      <span className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 font-mono font-semibold text-teal-900">
                        {staff.staffRole === "doctor" ? "MCR" : "KSNC"}:{" "}
                        {staff.registrationNumber ?? "Not provided"}
                      </span>
                      <span className="rounded-lg border border-border px-2 py-1 text-muted-foreground">
                        Submitted {formatDate(staff.createdAt)}
                      </span>
                      {staff.reviewedAt && (
                        <span className="rounded-lg border border-border px-2 py-1 text-muted-foreground">
                          Reviewed {formatDate(staff.reviewedAt)}
                          {staff.reviewedBy ? ` by ${staff.reviewedBy}` : ""}
                        </span>
                      )}
                    </div>
                    {staff.rejectionReason && (
                      <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10px] text-rose-800">
                        Rejection reason: {staff.rejectionReason}
                      </p>
                    )}
                    <ReviewActions
                      id={staff.doctorId}
                      status={rowStatus}
                      reason={reasons[key] ?? ""}
                      onReason={(value) => setReasons((prev) => ({ ...prev, [key]: value }))}
                      onApprove={() => void approveStaff(staff._id, key)}
                      onReject={() => void rejectStaff(staff._id, key)}
                      busy={busy}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
      <p className="text-[9.5px] leading-4 text-muted-foreground">
        New hospitals, doctors and nurses start as Pending. Approval verifies the KPME, MCR or KSNC
        registration and records the administrator, time and decision in the audit trail. Rejected
        accounts cannot use verified workspaces; a hospital admin can correct a rejected doctor or
        nurse registration number to return it to Pending.
      </p>
    </div>
  );
}
