import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/blood";
import {
  findEmployeeType,
  formatRupees,
  salaryBreakdown,
  type PayrollFeatures,
} from "@/lib/payroll";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import {
  Calculator,
  Loader2,
  Save,
  Trash2,
  UserMinus,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminCard, istMonth, selectClass, StatTile } from "./shared";

type EmployeeTypeRow = NonNullable<
  FunctionReturnType<typeof api.hospitalAdmin.listEmployeeTypes>
>[number];
type StaffRow = NonNullable<FunctionReturnType<typeof api.doctors.hospitalDoctors>>[number];
type Schedule = NonNullable<FunctionReturnType<typeof api.hospitalAdmin.getPayrollSchedule>>;

const ROLE_LABELS: Record<string, string> = {
  doctor: "Doctor",
  nurse: "Nurse",
  administrative: "Administrative staff",
  technical: "Technical & support staff",
  common: "Common staff",
  ward_boy: "Ward boy",
  housekeeping: "Housekeeping",
  ambulance: "Ambulance staff",
  other: "Staff",
};

function splitLeaveTypes(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function TypeEditor({ type }: { type: EmployeeTypeRow }) {
  const upsertType = useMutation(api.hospitalAdmin.upsertEmployeeType);
  const deleteType = useMutation(api.hospitalAdmin.deleteEmployeeType);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(type.name);
  const [pf, setPf] = useState(String(type.pfPercent));
  const [insurance, setInsurance] = useState(String(type.insurancePercent));
  const [other, setOther] = useState(String(type.otherPercent));
  const [holidays, setHolidays] = useState(String(type.paidHolidaysPerYear));
  const [leaves, setLeaves] = useState(String(type.paidLeavesPerYear));
  const [leaveTypes, setLeaveTypes] = useState(type.paidLeaveTypes.join(", "));
  const [salary, setSalary] = useState(
    type.defaultAnnualSalary != null ? String(type.defaultAnnualSalary) : "",
  );
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await upsertType({
        key: type.key,
        name: name.trim(),
        pfPercent: Number(pf) || 0,
        insurancePercent: Number(insurance) || 0,
        otherPercent: Number(other) || 0,
        paidHolidaysPerYear: Number(holidays) || 0,
        paidLeavesPerYear: Number(leaves) || 0,
        paidLeaveTypes: splitLeaveTypes(leaveTypes),
        defaultAnnualSalary: salary.trim() === "" ? undefined : Number(salary),
      });
      toast.success(`${name.trim()} rules saved`);
      setOpen(false);
    } catch (error) {
      toast.error("Could not save the employee type", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteType({ key: type.key });
      toast.success(`${type.name} deleted`);
    } catch (error) {
      toast.error("Could not delete", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-background p-3 text-[11.5px]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[12.5px] font-semibold">{type.name}</p>
          <p className="mt-0.5 text-[10.5px] text-muted-foreground">
            PF {type.pfPercent}% · Insurance {type.insurancePercent}% · Other{" "}
            {type.otherPercent}% · {type.paidHolidaysPerYear} paid holidays ·{" "}
            {type.paidLeavesPerYear} paid leave days ({type.paidLeaveTypes.join(", ") || "none"})
            {type.defaultAnnualSalary != null
              ? ` · default salary ${formatRupees(type.defaultAnnualSalary)}`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {!type.isBuiltIn && <Badge variant="outline">Custom</Badge>}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-[10.5px]"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Close" : "Edit rules"}
          </Button>
        </div>
      </div>
      {open && (
        <div className="mt-3 grid gap-2.5 border-t border-border pt-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-3">
            <Label className="text-[10px]">Type name</Label>
            <Input className="h-8 text-[11.5px]" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {[
            ["PF %", pf, setPf],
            ["Insurance %", insurance, setInsurance],
            ["Other deduction %", other, setOther],
            ["Paid holidays / year", holidays, setHolidays],
            ["Paid leave days / year", leaves, setLeaves],
          ].map(([label, value, setter]) => (
            <div key={label as string} className="space-y-1">
              <Label className="text-[10px]">{label as string}</Label>
              <Input
                type="number"
                min={0}
                className="h-8 text-[11.5px]"
                value={value as string}
                onChange={(event) => (setter as (value: string) => void)(event.target.value)}
              />
            </div>
          ))}
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-[10px]">Leaves that do not cut salary (comma separated)</Label>
            <Input
              className="h-8 text-[11.5px]"
              placeholder="Sick leave, Casual leave"
              value={leaveTypes}
              onChange={(event) => setLeaveTypes(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[10px]">Default annual salary (₹, optional)</Label>
            <Input
              type="number"
              min={0}
              className="h-8 text-[11.5px]"
              value={salary}
              onChange={(event) => setSalary(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-[11px]"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
              Save rules
            </Button>
            {!type.isBuiltIn && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 gap-1 text-[11px] text-destructive"
                disabled={busy}
                onClick={() => void remove()}
              >
                <Trash2 className="size-3" /> Delete type
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function CreateTypeForm() {
  const upsertType = useMutation(api.hospitalAdmin.upsertEmployeeType);
  const [name, setName] = useState("");
  const [pf, setPf] = useState("12");
  const [insurance, setInsurance] = useState("2");
  const [other, setOther] = useState("0");
  const [holidays, setHolidays] = useState("8");
  const [leaves, setLeaves] = useState("10");
  const [leaveTypes, setLeaveTypes] = useState("Sick leave");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await upsertType({
        name: name.trim(),
        pfPercent: Number(pf) || 0,
        insurancePercent: Number(insurance) || 0,
        otherPercent: Number(other) || 0,
        paidHolidaysPerYear: Number(holidays) || 0,
        paidLeavesPerYear: Number(leaves) || 0,
        paidLeaveTypes: splitLeaveTypes(leaveTypes),
      });
      toast.success(`Employee type ${name.trim()} created`);
      setName("");
      setLeaveTypes("Sick leave");
    } catch (error) {
      toast.error("Could not create the employee type", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="rounded-xl border border-dashed border-border p-3"
      onSubmit={(event) => void submit(event)}
    >
      <p className="text-[12px] font-semibold">Create a new employee type</p>
      <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
        <div className="space-y-1 sm:col-span-3">
          <Label className="text-[10px]">Type name</Label>
          <Input
            className="h-8 text-[11.5px]"
            placeholder="Lab technician, Security, Pharmacist…"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        {[
          ["PF %", pf, setPf],
          ["Insurance %", insurance, setInsurance],
          ["Other deduction %", other, setOther],
          ["Paid holidays / year", holidays, setHolidays],
          ["Paid leave days / year", leaves, setLeaves],
        ].map(([label, value, setter]) => (
          <div key={label as string} className="space-y-1">
            <Label className="text-[10px]">{label as string}</Label>
            <Input
              type="number"
              min={0}
              className="h-8 text-[11.5px]"
              value={value as string}
              onChange={(event) => (setter as (value: string) => void)(event.target.value)}
            />
          </div>
        ))}
        <div className="space-y-1 sm:col-span-3">
          <Label className="text-[10px]">Leaves that do not cut salary (comma separated)</Label>
          <Input
            className="h-8 text-[11.5px]"
            placeholder="Sick leave, Casual leave"
            value={leaveTypes}
            onChange={(event) => setLeaveTypes(event.target.value)}
          />
        </div>
      </div>
      <Button
        type="submit"
        size="sm"
        className="mt-2.5 h-8 text-[11px]"
        disabled={busy || name.trim().length < 2}
      >
        {busy && <Loader2 className="mr-1 size-3 animate-spin" />}
        Create employee type
      </Button>
    </form>
  );
}

function ScheduleForm({ schedule }: { schedule: Schedule }) {
  return (
    <div className="space-y-2.5">
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[10.5px] leading-5 text-amber-900">
        <span className="font-semibold">Legacy auto-debit is disabled.</span> LifeLink does
        not run automatic salary payments or send salary-paid messages without a verified
        payment provider.
      </div>
      <p className="text-[10.5px] leading-5 text-muted-foreground">
        Saved legacy schedule:{" "}
        {schedule.dayOfMonth
          ? `day ${schedule.dayOfMonth} at ${schedule.time ?? "—"}`
          : "not saved"}
        . {schedule.enabled ? "It was marked enabled, but it will not run." : "Auto debit is off."}{" "}
        Last legacy run: {schedule.lastRunMonth ?? "not run"}.
      </p>
    </div>
  );
}

export function AdminPayrollSection() {
  const types = useQuery(api.hospitalAdmin.listEmployeeTypes);
  const staff = useQuery(api.doctors.hospitalDoctors);
  const schedule = useQuery(api.hospitalAdmin.getPayrollSchedule);
  const [month, setMonth] = useState(istMonth());
  const payments = useQuery(api.hospitalStaff.listSalaryPayments, { month });
  const leaves = useQuery(api.hospitalStaff.listStaffLeaves, {});
  const addLeave = useMutation(api.hospitalStaff.addStaffLeave);
  const typeList: PayrollFeatures[] = (types ?? []).map((type) => ({
    ...type,
    defaultAnnualSalary: type.defaultAnnualSalary ?? undefined,
  }));

  // Salary calculator
  const [calcSalary, setCalcSalary] = useState("");
  const [calcType, setCalcType] = useState("doctor");
  const [calcUnpaidDays, setCalcUnpaidDays] = useState("0");
  const calcFeatures = findEmployeeType(typeList, calcType);
  const calc = salaryBreakdown({
    annualSalary: Number(calcSalary) || 0,
    features: calcFeatures,
    unpaidLeaveDays: Number(calcUnpaidDays) || 0,
  });

  // Leave form
  const [leaveStaffId, setLeaveStaffId] = useState("");
  const [leaveType, setLeaveType] = useState("Sick leave");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [leaveReason, setLeaveReason] = useState("");
  const [leaveBusy, setLeaveBusy] = useState(false);

  const recordLeave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!leaveStaffId) return;
    setLeaveBusy(true);
    try {
      const result = await addLeave({
        staffProfileId: leaveStaffId as Parameters<typeof addLeave>[0]["staffProfileId"],
        leaveType: leaveType.trim(),
        fromDate,
        toDate,
        reason: leaveReason.trim() || undefined,
      });
      toast.success(`Leave recorded: ${result.days} day(s)`, {
        description: `${result.paidDays} paid day(s), ${result.unpaidDays} unpaid day(s). Unpaid days cut this month's salary.`,
      });
      setFromDate("");
      setToDate("");
      setLeaveReason("");
    } catch (error) {
      toast.error("Could not record leave", { description: friendlyError(error) });
    } finally {
      setLeaveBusy(false);
    }
  };

  const monthPayments = payments ?? [];
  const monthTotal = monthPayments.reduce((sum, row) => sum + row.net, 0);

  return (
    <div className="space-y-4">
      <AdminCard
        title="Employee types and their features"
        description="For every employee type, set PF %, insurance %, other deductions, paid holidays per year and the paid leave days that do not cut salary. A leave beyond the paid leave days cuts the salary."
      >
        <div className="space-y-2">
          {(types ?? []).map((type) => (
            <TypeEditor key={type.key} type={type} />
          ))}
        </div>
        <div className="mt-3">
          <CreateTypeForm />
        </div>
      </AdminCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard
          title="Salary calculator"
          description="Enter the annual salary. You can also enter unpaid leave days to see the cut."
        >
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="calc-annual">Annual salary (₹)</Label>
              <Input
                id="calc-annual"
                type="number"
                min={0}
                placeholder="600000"
                value={calcSalary}
                onChange={(event) => setCalcSalary(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="calc-type">Employee type</Label>
              <select
                id="calc-type"
                className={selectClass}
                value={calcType}
                onChange={(event) => setCalcType(event.target.value)}
              >
                {(types ?? []).map((type) => (
                  <option key={type.key} value={type.key}>
                    {type.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="calc-unpaid">Unpaid leave days</Label>
              <Input
                id="calc-unpaid"
                type="number"
                min={0}
                max={30}
                value={calcUnpaidDays}
                onChange={(event) => setCalcUnpaidDays(event.target.value)}
              />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
            <StatTile label="Monthly gross" value={formatRupees(calc.monthlyGross)} />
            <StatTile label="PF" value={formatRupees(calc.pf)} hint={`${calcFeatures?.pfPercent ?? 0}%`} />
            <StatTile
              label="Insurance"
              value={formatRupees(calc.insurance)}
              hint={`${calcFeatures?.insurancePercent ?? 0}%`}
            />
            <StatTile
              label="Other deductions"
              value={formatRupees(calc.other)}
              hint={`${calcFeatures?.otherPercent ?? 0}%`}
            />
            <StatTile
              label="Unpaid leave cut"
              value={formatRupees(calc.unpaidLeaveDeduction)}
              hint={`${calc.unpaidLeaveDays} day(s) of 30`}
            />
            <StatTile label="Net monthly salary" value={formatRupees(calc.net)} />
          </div>
          <p className="mt-2 flex items-center gap-1 text-[10.5px] text-muted-foreground">
            <Calculator className="size-3" /> Paid leave types for this type:{" "}
            {calcFeatures?.paidLeaveTypes.join(", ") || "none"} ({
              calcFeatures?.paidLeavesPerYear ?? 0
            }{" "}
            days a year). Paid holidays: {calcFeatures?.paidHolidaysPerYear ?? 0} days a year.
          </p>
        </AdminCard>

        <AdminCard
          title="Salary auto debit (legacy, disabled)"
          description="Automatic salary payment is disabled in this phase. No auto-debit will run."
        >
          {schedule === undefined ? (
            <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading schedule…
            </div>
          ) : (
            <ScheduleForm schedule={schedule} />
          )}
        </AdminCard>
      </div>

      <AdminCard
        title="Legacy salary ledger"
        description="These are legacy records only. LifeLink did not verify or send an external payment for them. New salary payments are disabled in this phase."
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="salary-month">Salary month</Label>
            <Input
              id="salary-month"
              type="month"
              className="h-9 w-[160px] text-[12px]"
              value={month}
              onChange={(event) => setMonth(event.target.value || istMonth())}
            />
          </div>
          <div className="rounded-xl border border-border bg-background px-3 py-2 text-[11px]">
            <p className="text-muted-foreground">Legacy records · {month}</p>
            <p className="font-display text-[16px] font-bold">
              {formatRupees(monthTotal)}{" "}
              <span className="text-[10px] font-normal text-muted-foreground">
                ({monthPayments.length} staff)
              </span>
            </p>
          </div>
        </div>
        <div className="mt-3 space-y-2">
          {staff === undefined ? (
            <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading staff…
            </div>
          ) : staff.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">No staff added yet.</p>
          ) : (
            staff.map((row) => {
              const role = row.staffRole ?? "doctor";
              const features = findEmployeeType(
                typeList,
                row.employeeTypeKey ?? role,
              );
              const preview = salaryBreakdown({
                annualSalary: row.annualSalary ?? 0,
                features,
              });
              const paidRow = monthPayments.find(
                (payment) => payment.staffProfileId === row._id,
              );
              return (
                <div
                  key={row._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-[11.5px]"
                >
                  <div>
                    <p className="font-semibold">
                      {row.fullName}{" "}
                      <span className="font-mono text-[10.5px] font-normal text-muted-foreground">
                        {row.doctorId}
                      </span>
                    </p>
                    <p className="text-[10.5px] text-muted-foreground">
                      {ROLE_LABELS[role] ?? role}
                      {features ? ` · ${features.name}` : ""} ·{" "}
                      {row.annualSalary
                        ? `${formatRupees(row.annualSalary)}/year · net ${formatRupees(preview.net)}/month`
                        : "Annual salary not set"}
                    </p>
                  </div>
                  {paidRow ? (
                    <Badge
                      variant="outline"
                      className="max-w-full border-amber-200 bg-amber-50 text-[10px] text-amber-900"
                    >
                      Legacy record · payment not verified · {formatRupees(paidRow.net)} ·{" "}
                      {formatDateTime(paidRow.paidAt)}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px]">
                      No record for {month}
                    </Badge>
                  )}
                </div>
              );
            })
          )}
        </div>
        {monthPayments.length > 0 && (
          <>
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[560px] text-left text-[11px]">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                  <th className="py-1.5 pr-2 font-semibold">Staff</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Gross</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">PF</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Insurance</th>
                  <th className="py-1.5 pr-2 text-right font-semibold">Unpaid leave</th>
                  <th className="py-1.5 text-right font-semibold">Legacy net (unverified)</th>
                </tr>
              </thead>
              <tbody>
                {monthPayments.map((payment) => (
                  <tr key={payment._id} className="border-b border-border/60 last:border-0">
                    <td className="py-1.5 pr-2">
                      {payment.staffName}{" "}
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {payment.staffId}
                      </span>
                    </td>
                    <td className="py-1.5 pr-2 text-right">{formatRupees(payment.gross)}</td>
                    <td className="py-1.5 pr-2 text-right">{formatRupees(payment.pf)}</td>
                    <td className="py-1.5 pr-2 text-right">{formatRupees(payment.insurance)}</td>
                    <td className="py-1.5 pr-2 text-right">
                      {formatRupees(payment.unpaidLeaveDeduction)}
                    </td>
                    <td className="py-1.5 text-right font-semibold">
                      {formatRupees(payment.net)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 space-y-2 sm:hidden">
            {monthPayments.map((payment) => (
              <div key={payment._id} className="rounded-xl border border-border bg-background p-2.5 text-[11px]">
                <p className="font-semibold">
                  {payment.staffName}{" "}
                  <span className="font-mono text-[10px] font-normal text-muted-foreground">
                    {payment.staffId}
                  </span>
                </p>
                <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Gross</span>
                    <span className="tabular-nums">{formatRupees(payment.gross)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">PF</span>
                    <span className="tabular-nums">{formatRupees(payment.pf)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Insurance</span>
                    <span className="tabular-nums">{formatRupees(payment.insurance)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Unpaid leave</span>
                    <span className="tabular-nums">{formatRupees(payment.unpaidLeaveDeduction)}</span>
                  </div>
                  <div className="col-span-2 flex justify-between gap-2 border-t border-border/60 pt-1">
                    <span className="text-muted-foreground">Legacy net (unverified)</span>
                    <span className="font-semibold tabular-nums">{formatRupees(payment.net)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          </>
        )}
      </AdminCard>

      <AdminCard
        title="Staff leave"
        description="Paid leave types (like sick leave) do not cut salary while the yearly paid days last. Leave beyond that cuts the salary for those days."
      >
        <form
          className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6"
          onSubmit={(event) => void recordLeave(event)}
        >
          <div className="space-y-1 lg:col-span-2">
            <Label htmlFor="leave-staff" className="text-[10px]">
              Staff member
            </Label>
            <select
              id="leave-staff"
              className={selectClass}
              value={leaveStaffId}
              onChange={(event) => setLeaveStaffId(event.target.value)}
            >
              <option value="">Choose staff</option>
              {(staff ?? []).map((row) => (
                <option key={row._id} value={row._id}>
                  {row.fullName} ({row.doctorId})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="leave-type" className="text-[10px]">
              Leave type
            </Label>
            <Input
              id="leave-type"
              list="paid-leave-type-options"
              className="h-9 text-[12px]"
              value={leaveType}
              onChange={(event) => setLeaveType(event.target.value)}
            />
            <datalist id="paid-leave-type-options">
              {Array.from(
                new Set((types ?? []).flatMap((type) => type.paidLeaveTypes)),
              ).map((type) => (
                <option key={type} value={type} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <Label htmlFor="leave-from" className="text-[10px]">
              From
            </Label>
            <Input
              id="leave-from"
              type="date"
              className="h-9 text-[12px]"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="leave-to" className="text-[10px]">
              To
            </Label>
            <Input
              id="leave-to"
              type="date"
              className="h-9 text-[12px]"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full gap-1.5 text-[11px]"
              disabled={leaveBusy || !leaveStaffId || !fromDate || !toDate}
            >
              {leaveBusy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <UserMinus className="size-3.5" />
              )}
              Record leave
            </Button>
          </div>
          <div className="space-y-1 sm:col-span-2 lg:col-span-6">
            <Label htmlFor="leave-reason" className="text-[10px]">
              Reason (optional)
            </Label>
            <Input
              id="leave-reason"
              className="h-9 text-[12px]"
              value={leaveReason}
              onChange={(event) => setLeaveReason(event.target.value)}
            />
          </div>
        </form>

        <div className="mt-3 space-y-1.5">
          {(leaves ?? []).length === 0 ? (
            <p className="text-[11px] text-muted-foreground">No leave recorded yet.</p>
          ) : (
            (leaves ?? []).slice(0, 20).map((leave) => (
              <div
                key={leave._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
              >
                <span>
                  <span className="font-semibold">{leave.staffName}</span> · {leave.leaveType} ·{" "}
                  {leave.fromDate} to {leave.toDate} ({leave.days} day{leave.days === 1 ? "" : "s"})
                </span>
                <span className="flex items-center gap-1.5">
                  {leave.paidDays > 0 && <Badge variant="secondary">{leave.paidDays} paid</Badge>}
                  {leave.unpaidDays > 0 && (
                    <Badge variant="outline">{leave.unpaidDays} unpaid (salary cut)</Badge>
                  )}
                </span>
              </div>
            ))
          )}
        </div>
      </AdminCard>
    </div>
  );
}
