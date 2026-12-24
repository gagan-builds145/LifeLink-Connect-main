import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  Loader2,
  Power,
  PowerOff,
  Search,
  UserRound,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

function formatDate(value?: number | null) {
  if (!value) return "Not recorded";
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AdminMembersSection() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "suspended">("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const members = useQuery(api.adminManagement.listMembers, {
    search: search.trim() || undefined,
    status,
  });
  const setMemberActive = useMutation(api.adminManagement.setMemberActive);

  const toggleMember = async (
    row: NonNullable<typeof members>[number],
  ) => {
    const deactivating = row.status === "active";
    if (
      deactivating &&
      !window.confirm(
        `Deactivate ${row.fullName}${row.memberId ? ` (${row.memberId})` : ""}? The account will be blocked from signing in. No records or Member ID are deleted.`,
      )
    ) {
      return;
    }
    setBusyId(String(row.userId));
    try {
      await setMemberActive({ userId: row.userId, active: !deactivating });
      toast.success(
        deactivating
          ? `${row.fullName} deactivated. The Member ID and records are unchanged.`
          : `${row.fullName} activated.`,
      );
    } catch (error) {
      toast.error("Could not change the member account status.", {
        description: friendlyError(error),
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-primary">
              Administrator directory
            </p>
            <h2 className="mt-0.5 flex items-center gap-1.5 text-[13px] font-bold">
              <Users className="size-4" /> Member management
            </h2>
          </div>
          <span className="rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
            {members === undefined ? "Loading…" : `${members.length} account${members.length === 1 ? "" : "s"}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <div className="relative min-w-[230px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search Member ID, name, email or phone"
              aria-label="Search members"
              className="h-8 pl-8 text-[11px]"
            />
          </div>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as "all" | "active" | "suspended")}
            aria-label="Filter member account status"
            className="h-8 rounded-lg border border-border bg-background px-2 text-[11px]"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Deactivated</option>
          </select>
        </div>

        <div className="p-4">
          {members === undefined ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[11px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading members…
            </div>
          ) : members.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-10 text-center text-[11.5px] text-muted-foreground">
              No members match this search or filter.
            </p>
          ) : (
            <div className="space-y-2.5">
              {members.map((member) => {
                const key = String(member.userId);
                const busy = busyId === key;
                const active = member.status === "active";
                return (
                  <div key={key} className="rounded-xl border border-border bg-background p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                          <UserRound className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold">
                            {member.fullName}
                            {member.memberId && (
                              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                                {member.memberId}
                              </span>
                            )}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                            {member.email ?? "No email"} · {member.phone ?? "No phone"}
                          </p>
                          <p className="text-[10.5px] text-muted-foreground">
                            {[member.city, member.district, member.state].filter(Boolean).join(", ") ||
                              "Location not recorded"}
                            {" · "}Registered {formatDate(member.createdAt)}
                            {" · "}Password {member.hasPassword ? "set" : "not set"}
                            {" · "}Roles: {member.roles.join(", ") || "none"}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide",
                            active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-rose-200 bg-rose-50 text-rose-700",
                          )}
                        >
                          {active ? "Active" : "Deactivated"}
                        </span>
                        {member.suspicious && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-800">
                            <AlertTriangle className="size-3" /> Review
                          </span>
                        )}
                      </div>
                    </div>

                    {member.flags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {member.flags.map((flag) => (
                          <span
                            key={flag}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[9.5px] text-amber-900"
                          >
                            <AlertTriangle className="size-3 shrink-0" />
                            {flag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <p className="text-[9.5px] leading-4 text-muted-foreground">
                        Activation controls sign-in only. Member IDs, donations, bills, reports and
                        prescriptions stay preserved.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant={active ? "outline" : "default"}
                        className={cn(
                          "h-8 gap-1.5 text-[10.5px]",
                          active && "text-rose-700",
                        )}
                        disabled={busy}
                        onClick={() => void toggleMember(member)}
                      >
                        {busy ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : active ? (
                          <PowerOff className="size-3" />
                        ) : (
                          <Power className="size-3" />
                        )}
                        {active ? "Deactivate account" : "Activate account"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
      <p className="text-[9.5px] leading-4 text-muted-foreground">
        Member management is restricted to administrators and enforced on every backend query and
        mutation. Passwords, authentication tokens and full Aadhaar numbers are never returned.
        Duplicate phone, email, Aadhaar-last-4 or Member ID matches are flagged for review.
      </p>
    </div>
  );
}
