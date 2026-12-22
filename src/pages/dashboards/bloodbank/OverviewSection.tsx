import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BloodTypeCoverage } from "@/components/lifelink/StockWatchPanels";
import {
  BloodGroupChip,
  DemoDataBanner,
  StatCard,
} from "@/components/lifelink/ui-bits";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COMPONENT_LABELS,
  STATUS_LABELS,
  formatDate,
  formatRelative,
  type Component,
  type RequestStatus,
} from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  CalendarHeart,
  CheckCircle2,
  Clock3,
  Droplets,
  HeartHandshake,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import type { BloodBankOrg, NavigateBloodBank } from "./shared";

export function OverviewSection({
  org,
  isOversight,
  onNavigate,
}: {
  org: BloodBankOrg;
  isOversight: boolean;
  onNavigate: NavigateBloodBank;
}) {
  const [windowDays, setWindowDays] = useState(30);
  const [helpBusy, setHelpBusy] = useState<string | null>(null);

  const analytics = useQuery(api.stats.staffAnalytics, { windowDays });
  const alerts = useQuery(api.inventory.alerts);
  const autoAlerts = useQuery(api.inventory.openStockAlerts);
  const inboundAlerts = useQuery(api.inventory.inboundStockAlerts);
  const coverage = useQuery(api.inventory.typeCoverage, {});
  const audit = useQuery(api.stats.auditTrail, isOversight ? { limit: 60 } : "skip");
  const offerStockHelp = useMutation(api.inventory.offerStockHelp);

  const offerHelpOnAlert = async (alertId: Id<"stockAlerts">) => {
    setHelpBusy(alertId);
    try {
      await offerStockHelp({ alertId });
      toast.success("Offer sent", {
        description:
          "The requesting organization has your branch's contact details, and theirs is unlocked for you here.",
      });
    } catch (err) {
      toast.error("Could not send your offer", {
        description: friendlyError(err),
      });
    } finally {
      setHelpBusy(null);
    }
  };

  return (
    <div className="mt-4 space-y-5">
      {analytics?.demoDataPresent && <DemoDataBanner />}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3">
        <StatCard
          label="Registered donors"
          value={analytics?.kpis.donors ?? "—"}
          hint="Network-wide donor profiles"
          icon={Users}
        />
        <StatCard
          label="Verified available units"
          value={analytics?.kpis.verifiedUnits ?? "—"}
          hint="Unexpired, unreserved, verified batches"
          icon={Droplets}
          tone="teal"
        />
        <StatCard
          label="Pending verification"
          value={analytics?.kpis.pendingVerification ?? "—"}
          hint="Requests waiting for review"
          icon={Clock3}
          tone="amber"
        />
        <StatCard
          label="Approved"
          value={analytics?.kpis.approved ?? "—"}
          hint="Reserved or ready to dispatch"
          icon={CheckCircle2}
        />
        <StatCard
          label="Fulfilled"
          value={analytics?.kpis.fulfilled ?? "—"}
          hint="Completed across the network"
          icon={ShieldCheck}
          tone="primary"
        />
        <StatCard
          label="Upcoming camps"
          value={analytics?.kpis.upcomingCamps ?? "—"}
          hint="Published and open"
          icon={CalendarHeart}
        />
      </div>

      {alerts && (alerts.lowStock.length > 0 || alerts.expiring.length > 0) && (
        <div className="grid gap-3 lg:grid-cols-2">
          <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
            <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.1em] text-amber-900">
              <AlertTriangle className="size-3.5" /> Low-stock alerts
            </h2>
            <div className="mt-2.5 space-y-1.5">
              {alerts.lowStock.slice(0, 4).map((item) => (
                <p
                  key={item._id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/60 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-semibold text-amber-950">
                    {item.bloodGroup} · {COMPONENT_LABELS[item.component as Component]}
                  </span>
                  <span className="text-amber-800">
                    {item.free} free / threshold {item.lowStockThreshold}
                  </span>
                </p>
              ))}
              {alerts.lowStock.length === 0 && (
                <p className="text-[11px] text-amber-800">No low-stock batches.</p>
              )}
            </div>
            {(autoAlerts ?? []).filter((a) => a.status === "open").length > 0 && (
              <div className="mt-2 space-y-1 border-t border-amber-200/70 pt-2">
                {(autoAlerts ?? [])
                  .filter((a) => a.status === "open")
                  .slice(0, 3)
                  .map((a) => (
                    <p key={a._id} className="text-[10.5px] leading-4 text-amber-900/80">
                      <span className="font-semibold">
                        {a.bloodGroup} · {COMPONENT_LABELS[a.component as Component]}
                      </span>
                      {a.reason === "deadline"
                        ? " passed its storage deadline"
                        : " is low"}
                      : automatic request sent to {a.donorsNotified} compatible donor(s). Red Cross
                      shortfalls are never routed to hospitals.
                    </p>
                  ))}
              </div>
            )}
          </section>
          <section className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
            <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.1em] text-rose-900">
              <Clock3 className="size-3.5" /> Expiring within 10 days
            </h2>
            <div className="mt-2.5 space-y-1.5">
              {alerts.expiring.slice(0, 4).map((item) => (
                <p
                  key={item._id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/60 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-semibold text-rose-950">
                    {item.bloodGroup} · {COMPONENT_LABELS[item.component as Component]}
                  </span>
                  <span className="text-rose-800">expires {formatDate(item.expiryDate)}</span>
                </p>
              ))}
              {alerts.expiring.length === 0 && (
                <p className="text-[11px] text-rose-800">No batches near expiry.</p>
              )}
            </div>
          </section>
        </div>
      )}

      <BloodTypeCoverage coverage={coverage} city={org?.city} roleLabel="Blood Bank" />

      {(inboundAlerts ?? []).length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            <RefreshCw className="size-3.5 text-primary" /> Hospital requests for this branch
          </h2>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
            Hospitals in your region dropped to their low-stock threshold. The network request was
            raised automatically — this branch can reserve compatible stock for them.
          </p>
          <div className="mt-2.5 space-y-2">
            {(inboundAlerts ?? []).slice(0, 4).map((a) => (
              <div key={a._id} className="rounded-xl border border-border bg-background p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <BloodGroupChip group={a.bloodGroup} size="sm" />
                    <div>
                      <p className="text-[12px] font-semibold">{a.organizationName}</p>
                      <p className="text-[10.5px] text-muted-foreground">
                        {COMPONENT_LABELS[a.component as Component]} · {a.freeUnits} free · needs
                        about {a.requestedUnits} unit(s) · {a.city}
                      </p>
                    </div>
                  </div>
                  <span className="w-fit rounded-full bg-amber-100 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-800">
                    {a.level === "out" ? "Stock-out" : a.level}
                  </span>
                </div>
                {a.offeredHelp ? (
                  <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-2 text-[10.5px] leading-5 text-teal-900">
                    <p className="font-semibold">You offered to help · coordinating contact</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <UserRound className="size-3" />
                        {a.contactPerson ?? "Contact person not listed"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="size-3" />
                        {a.phone ? (
                          <a className="hover:underline" href={`tel:${a.phone}`}>
                            {a.phone}
                          </a>
                        ) : (
                          "Phone not listed"
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" />
                        {a.address ?? "Address not listed"}, {a.city}
                      </span>
                    </p>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 h-7 w-fit gap-1 text-[10px]"
                    disabled={helpBusy === a._id}
                    onClick={() => void offerHelpOnAlert(a._id)}
                  >
                    {helpBusy === a._id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <HeartHandshake className="size-3" />
                    )}
                    Offer help
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[14px] font-bold">Request &amp; donation trend</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Shared database activity, last {windowDays} days.
              </p>
            </div>
            <Select value={String(windowDays)} onValueChange={(v) => setWindowDays(Number(v))}>
              <SelectTrigger className="h-8 w-[130px] text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="14">Last 14 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="60">Last 60 days</SelectItem>
                <SelectItem value="90">Last 90 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="mt-4 h-[220px] w-full">
            {analytics ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.trend} barGap={2}>
                  <CartesianGrid
                    vertical={false}
                    stroke="oklch(0.9 0.01 250)"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                    width={24}
                  />
                  <ChartTooltip
                    contentStyle={{
                      fontSize: 11,
                      borderRadius: 10,
                      border: "1px solid oklch(0.9 0.01 250)",
                    }}
                    labelStyle={{ fontWeight: 700 }}
                  />
                  <Bar
                    dataKey="requests"
                    name="Requests"
                    fill="oklch(0.525 0.205 24)"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="donations"
                    name="Donations"
                    fill="oklch(0.38 0.07 255)"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center gap-2 text-[12px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading analytics…
              </div>
            )}
          </div>
          <div className="mt-2 flex items-center gap-4 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-primary" /> Requests created
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-[oklch(0.38_0.07_255)]" /> Donations recorded
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-[14px] font-bold">Request status mix</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            All shared requests in scope.
          </p>
          <div className="mt-3 space-y-2.5">
            {analytics?.statusCounts.map((item) => {
              const total = analytics.statusCounts.reduce((s, x) => s + x.count, 0) || 1;
              return (
                <div key={item.status}>
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-muted-foreground">
                      {STATUS_LABELS[item.status as RequestStatus]}
                    </span>
                    <span className="font-semibold">{item.count}</span>
                  </div>
                  <Progress value={(item.count / total) * 100} className="mt-1 h-1.5" />
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[1fr_1fr]">
        <section className="min-w-0 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-[14px] font-bold">Verified stock by group</h2>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {analytics?.groupStock.map((item) => (
              <div
                key={item.bloodGroup}
                className="rounded-xl border border-border bg-background p-2.5 text-center"
              >
                <p className="font-display text-[13px] font-extrabold text-primary">
                  {item.bloodGroup}
                </p>
                <p className="mt-0.5 text-[15px] font-bold">{item.units}</p>
                <p className="text-[8.5px] uppercase tracking-[0.1em] text-muted-foreground">
                  units
                </p>
              </div>
            ))}
          </div>
        </section>
        {isOversight && (
          <section className="min-w-0 rounded-2xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-bold">Recent audit events</h2>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-[10.5px]"
                onClick={() => onNavigate("audit")}
              >
                View trail
              </Button>
            </div>
            <div className="mt-3 space-y-2">
              {(audit ?? []).slice(0, 5).map((entry) => (
                <div
                  key={entry._id}
                  className="flex items-start gap-2 border-b border-border pb-2 last:border-0 last:pb-0"
                >
                  <span className="mt-1 size-1.5 shrink-0 rounded-full bg-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold">{entry.action}</p>
                    <p className="truncate text-[10px] text-muted-foreground">{entry.detail}</p>
                  </div>
                  <span className="shrink-0 text-[9px] text-muted-foreground">
                    {formatRelative(entry.createdAt)}
                  </span>
                </div>
              ))}
              {audit && audit.length === 0 && (
                <p className="py-4 text-center text-[11px] text-muted-foreground">
                  No audit entries yet.
                </p>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
