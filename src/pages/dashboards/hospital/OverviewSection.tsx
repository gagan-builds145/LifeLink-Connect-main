import { api } from "@/convex/_generated/api";
import {
  BloodGroupChip,
  DemoDataBanner,
  EmptyState,
  StatCard,
  StatusBadge,
  UrgencyBadge,
} from "@/components/lifelink/ui-bits";
import { BloodTypeCoverage } from "@/components/lifelink/StockWatchPanels";
import { Button } from "@/components/ui/button";
import { COMPONENT_LABELS, formatDateTime, type Component } from "@/lib/blood";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  Hospital,
  Loader2,
  MapPin,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  Siren,
  Truck,
} from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import type { HospitalOrg, NavigateHospital } from "./shared";

export function OverviewSection({
  org,
  onNavigate,
}: {
  org: HospitalOrg;
  onNavigate: NavigateHospital;
}) {
  // The overview only subscribes to what it draws. A rejected query now blanks
  // this panel instead of the whole dashboard, because the boundary sits above
  // this component in HospitalDashboard.
  const requests = useQuery(api.requests.mine);
  const stockAlerts = useQuery(api.inventory.openStockAlerts, {});
  const coverage = useQuery(api.inventory.typeCoverage, {});

  const demoPresent = (requests ?? []).some((r) => r.isDemo);

  const stats = useMemo(() => {
    const rows = requests ?? [];
    return {
      current: rows.filter((r) =>
        ["pending", "under_verification", "approved", "dispatched", "partially_fulfilled"].includes(
          r.status,
        ),
      ).length,
      emergency: rows.filter(
        (r) =>
          r.urgency === "emergency" &&
          !["received", "fulfilled", "rejected", "cancelled"].includes(r.status),
      ).length,
      pending: rows.filter((r) => r.status === "pending" || r.status === "under_verification")
        .length,
      approved: rows.filter((r) => r.status === "approved").length,
      dispatched: rows.filter((r) => r.status === "dispatched").length,
      received: rows.filter((r) => r.status === "received" || r.status === "fulfilled").length,
    };
  }, [requests]);

  const openAlerts = useMemo(
    () => (stockAlerts ?? []).filter((a) => a.status === "open"),
    [stockAlerts],
  );

  return (
    <div className="mt-4 space-y-5">
      {demoPresent && <DemoDataBanner />}

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-primary/8 text-primary">
              <Hospital className="size-5" />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                Verified hospital
              </p>
              <h2 className="mt-0.5 font-display text-xl font-extrabold">
                {org?.name ?? "Hospital profile"}
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <MapPin className="size-3" />
                  {org?.city ?? "—"}
                </span>
                <span className="flex items-center gap-1">
                  <ShieldCheck className="size-3 text-teal-600" />
                  Verified organization
                </span>
                <span className="flex items-center gap-1">
                  <RefreshCw className="size-3" />
                  Shared ledger
                </span>
              </p>
            </div>
          </div>
          <Button className="w-fit gap-2" onClick={() => onNavigate("new")}>
            <Siren className="size-4" /> Submit hospital request
          </Button>
        </div>
      </section>

      <BloodTypeCoverage coverage={coverage} city={org?.city} roleLabel="Hospital" />

      {openAlerts.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.1em] text-amber-900">
              <AlertTriangle className="size-3.5" /> Automatic stock alerts
            </h2>
            <Button
              size="sm"
              variant="outline"
              className="h-7 w-fit gap-1 border-amber-300 bg-white/60 text-[10.5px] text-amber-900"
              onClick={() => onNavigate("storage")}
            >
              Open blood storage <ArrowRight className="size-3" />
            </Button>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {openAlerts.slice(0, 3).map((a) => (
              <p
                key={a._id}
                className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-2.5 py-1.5 text-[11px]"
              >
                <BloodGroupChip group={a.bloodGroup} size="sm" />
                <span className="font-semibold text-amber-950">
                  {COMPONENT_LABELS[a.component as Component]}
                </span>
                <span className="text-amber-800">
                  {a.freeUnits} free / threshold {a.threshold}
                </span>{" "}
                <span className="text-amber-900/70">
                  · request sent to {a.hospitalsRequested} hospital(s), {a.redCrossRequested} Red
                  Cross source(s), {a.donorsNotified} donor(s)
                </span>
                {a.reason === "deadline" && (
                  <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-rose-800">
                    deadline
                  </span>
                )}
              </p>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Current requests"
          value={stats.current}
          hint="Pending through dispatched"
          icon={ClipboardList}
          tone="primary"
        />
        <StatCard
          label="Emergencies"
          value={stats.emergency}
          hint="Active emergency requests"
          icon={Siren}
        />
        <StatCard
          label="Dispatched"
          value={stats.dispatched}
          hint="Awaiting your receipt confirmation"
          icon={Truck}
          tone="amber"
        />
        <StatCard
          label="Received / fulfilled"
          value={stats.received}
          hint="Closed in the shared ledger"
          icon={PackageCheck}
          tone="teal"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-bold">Active hospital requests</h2>
              <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                Only your hospital's requests and requests assigned to you.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 text-[11px]"
              onClick={() => onNavigate("requests")}
            >
              All requests <ArrowRight className="size-3" />
            </Button>
          </div>
          <div className="mt-3 space-y-2.5">
            {requests === undefined ? (
              <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading requests…
              </div>
            ) : requests.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No hospital requests yet"
                description="Submit a request with patient ID, component and units. Red Cross staff verify and reserve stock before dispatch."
                action={
                  <Button size="sm" onClick={() => onNavigate("new")}>
                    Create hospital request
                  </Button>
                }
              />
            ) : (
              requests.slice(0, 3).map((r) => (
                <div
                  key={r._id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3">
                    <BloodGroupChip group={r.bloodGroup} size="sm" />
                    <div>
                      <p className="text-[12px] font-semibold">
                        {r.requestId} · {COMPONENT_LABELS[r.component as Component]}
                      </p>
                      <p className="text-[10.5px] text-muted-foreground">
                        Patient ref {r.patientRef} · {r.units} unit(s) · needed{" "}
                        {formatDateTime(r.requiredBy)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <UrgencyBadge urgency={r.urgency} />
                    <StatusBadge status={r.status} />
                    <Button asChild size="sm" variant="outline" className="h-8 text-[11px]">
                      <Link to={`/requests/${r._id}`}>Open</Link>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="space-y-3">
          <div className="rounded-2xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-1.5 text-[14px] font-bold">
              <PackageCheck className="size-4 text-teal-600" />
              Receipt workflow
            </h2>
            <ol className="mt-3 space-y-2.5">
              {[
                "Red Cross verifies and reserves compatible stock.",
                "Dispatch is recorded; the batch leaves the branch ledger.",
                "Only this hospital can confirm receipt.",
                "Requestor and Red Cross are notified of each update.",
              ].map((step, i) => (
                <li key={step} className="flex gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                    {i + 1}
                  </span>
                  <p className="text-[11px] leading-5 text-muted-foreground">{step}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-amber-800">
              <ShieldCheck className="size-3.5" /> Clinical responsibility
            </p>
            <p className="mt-1.5 text-[11px] leading-5 text-amber-900/80">
              Reported availability is advisory. Cross-matching, screening and final transfusion
              decisions remain with your clinical team.
            </p>
          </div>
          <Button asChild variant="outline" className="w-full gap-1.5 text-[11.5px]">
            <Link to="/blood-search">
              <Search className="size-3.5" /> Search partner availability
            </Link>
          </Button>
        </section>
      </div>
    </div>
  );
}
