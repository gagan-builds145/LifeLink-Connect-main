import { api } from "@/convex/_generated/api";
import { formatRupees } from "@/lib/payroll";
import { useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { AdminCard, BarChart, PeriodTable, StatTile } from "./shared";

export function AdminOverviewSection() {
  const data = useQuery(api.hospitalOps.adminOverview);
  const departments = useQuery(api.hospitalDepartments.adminSummary);
  if (!data) {
    return (
      <div className="flex items-center gap-2 py-8 text-[12px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading hospital data…
      </div>
    );
  }

  const staffLabels = data.staffCounts.labels as Record<string, string>;
  const staffRows = Object.entries(data.staffCounts).filter(
    ([key]) => key !== "total" && key !== "labels",
  ) as Array<[string, number]>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile
          label="Patients in hospital now"
          value={data.patients.currentAdmitted}
          hint={`${data.patients.totalAdmissions} total admissions`}
        />
        <StatTile
          label="Beds occupied"
          value={`${data.beds.occupied}/${data.beds.total}`}
          hint={`${data.beds.remaining} beds remaining`}
        />
        <StatTile
          label="Insured patients"
          value={data.insurance.insuredPatients}
          hint={`${data.insurance.currentAdmittedInsured} admitted now`}
        />
        <StatTile
          label="Bills this month"
          value={data.bills.month}
          hint={`${formatRupees(data.bills.revenueMonth)} this month`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard title="Patients admitted per month" description="Last 6 months">
          <BarChart
            data={data.patients.admissionsByMonth.map((row) => ({
              label: row.label,
              value: row.count,
            }))}
          />
        </AdminCard>

        <AdminCard title="Beds: total, occupied and remaining">
          <div className="grid grid-cols-3 gap-2">
            <StatTile label="Total" value={data.beds.total} />
            <StatTile label="Occupied" value={data.beds.occupied} />
            <StatTile label="Remaining" value={data.beds.remaining} />
          </div>
          <div className="mt-3 space-y-2">
            {data.beds.categories
              .filter((row) => row.total > 0)
              .map((row) => {
                const pct = row.total > 0 ? Math.round((row.occupied / row.total) * 100) : 0;
                return (
                  <div key={row.key} className="text-[11px]">
                    <div className="flex justify-between">
                      <span className="font-medium">{row.label}</span>
                      <span className="text-muted-foreground">
                        {row.occupied} occupied · {row.remaining} left · {row.total} total
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            {data.beds.total === 0 && (
              <p className="text-[11px] text-muted-foreground">
                No beds added yet. Add them in the Beds & donor view tab.
              </p>
            )}
          </div>
        </AdminCard>
      </div>

      {departments && (
        <div className="grid gap-4 lg:grid-cols-2">
          <AdminCard
            title="Department dashboard data"
            description="Live data sent from the Administration & Billing, Laboratory, Pharmacy and Reception dashboards."
          >
            <div className="grid grid-cols-2 gap-2">
              <StatTile
                label="Lab reports today"
                value={departments.labReports.today}
                hint={`${departments.labReports.overall} overall · ${departments.labReports.uniqueDonors} donors`}
              />
              <StatTile
                label="Department dashboards ready"
                value={`${departments.dashboards.configured}/${departments.dashboards.total}`}
                hint="Set a password for each on the Department dashboards tab"
              />
            </div>
            <p className="mt-2 text-[10.5px] leading-5 text-muted-foreground">
              Admissions, bed allotments, operations and daily bills are shown above from the same
              hospital records used by the Administration & Billing dashboard.
            </p>
          </AdminCard>

          <AdminCard
            title="Medicines sold (pharmacy dashboard)"
            description="Medicine units recorded by the hospital pharmacy dashboard."
          >
            <PeriodTable title="Units sold" rows={[{ label: "Medicine units", ...departments.pharmacySales.units }]} />
            <p className="mt-2 text-[10.5px] text-muted-foreground">
              Dispense records: {departments.pharmacySales.records.day} today,{" "}
              {departments.pharmacySales.records.month} this month, {" "}
              {departments.pharmacySales.records.year} this year,{" "}
              {departments.pharmacySales.records.overall} overall.
            </p>
          </AdminCard>
        </div>
      )}

      <AdminCard title="Number of staff working here">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {staffRows.map(([role, count]) => (
            <StatTile key={role} label={staffLabels[role] ?? role} value={count} />
          ))}
        </div>
      </AdminCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard title="Clinical counts: today, month, year and overall">
          <PeriodTable
            title="Count"
            rows={[
              { label: "Operations performed", ...data.operations },
              { label: "Births", ...data.births },
              { label: "Patients cured", ...data.cured },
              { label: "Deaths", ...data.deaths },
              { label: "Bills generated", ...data.bills },
            ]}
          />
          <p className="mt-2 text-[10.5px] text-muted-foreground">
            Bill value: {formatRupees(data.bills.revenueOverall)} overall. Operations and births
            are recorded in Equipment & records. Cured and deaths come from patient discharge.
          </p>
        </AdminCard>

        <AdminCard title="Equipment bought this month">
          <div className="grid grid-cols-2 gap-2">
            <StatTile label="Items bought" value={data.equipment.monthCount} />
            <StatTile label="Amount spent" value={formatRupees(data.equipment.monthCost)} />
          </div>
          <div className="mt-3 space-y-1.5">
            {data.equipment.thisMonth.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                No equipment was bought this month.
              </p>
            ) : (
              data.equipment.thisMonth.map((item) => (
                <div
                  key={item._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-medium">
                    {item.name} × {item.quantity}
                  </span>
                  <span className="text-muted-foreground">
                    {item.purchasedAt} · {formatRupees(item.cost)}
                  </span>
                </div>
              ))
            )}
          </div>
        </AdminCard>
      </div>

      <AdminCard
        title="Admitted patients by disease"
        description="Grouped from admissions for this month, this year and overall."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ["This month", data.diseases.month],
            ["This year", data.diseases.year],
            ["Overall", data.diseases.overall],
          ].map(([label, list]) => (
            <div key={label as string}>
              <p className="text-[11px] font-semibold">{label as string}</p>
              <div className="mt-1.5 space-y-1">
                {(list as Array<{ disease: string; count: number }>).length === 0 ? (
                  <p className="text-[10.5px] text-muted-foreground">No admissions yet.</p>
                ) : (
                  (list as Array<{ disease: string; count: number }>).map((row) => (
                    <div
                      key={row.disease}
                      className="flex items-center justify-between rounded-lg bg-muted/40 px-2 py-1 text-[11px]"
                    >
                      <span className="capitalize">{row.disease}</span>
                      <span className="font-semibold">{row.count}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </AdminCard>

      {data.recentEvents.length > 0 && (
        <AdminCard title="Recent clinical records">
          <div className="space-y-1.5">
            {data.recentEvents.map((event) => (
              <div
                key={event._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
              >
                <span className="font-medium capitalize">
                  {event.kind}
                  {event.patientName ? ` · ${event.patientName}` : ""}
                </span>
                <span className="text-muted-foreground">
                  {event.date}
                  {event.doctorName ? ` · ${event.doctorName}` : ""}
                </span>
              </div>
            ))}
          </div>
        </AdminCard>
      )}
      <p className="text-[10px] text-muted-foreground">
        Data shown for this hospital only. Today is {data.today}.
      </p>
    </div>
  );
}
