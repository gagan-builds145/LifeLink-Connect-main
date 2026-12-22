import { api } from "@/convex/_generated/api";
import { RoleDashboardFrame } from "@/components/lifelink/UnifiedDashboard";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/blood";
import { formatRupees } from "@/lib/payroll";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  BadgeCheck,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const STAFF_FEATURES = [
  { key: "duty", label: "Staff Duty", icon: ClipboardList },
  { key: "ids", label: "Staff IDs", icon: BadgeCheck },
  { key: "payslips", label: "Payslips", icon: Wallet },
];

/**
 * Nurse / ward boy workspace: medicine tasks sent by doctors of the same
 * hospital, plus salary payments made through LifeLink Pay.
 */
export default function StaffDashboard() {
  const { user } = useAuth();
  const data = useQuery(api.doctorCare.myStaffTasks);
  const payslips = useQuery(api.hospitalStaff.myStaffPayslips);
  const complete = useMutation(api.doctorCare.completeStaffTask);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeFeature, setActiveFeature] = useState("duty");

  const roleLabel =
    user?.role === "nurse" ? "Nurse" : user?.role === "ward_boy" ? "Ward Boy" : "Staff";

  const jump = (key: string) => {
    setActiveFeature(key);
    document.getElementById(`staff-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const given = async (taskId: string) => {
    setBusyId(taskId);
    try {
      await complete({
        taskId: taskId as Parameters<typeof complete>[0]["taskId"],
      });
      toast.success("Marked as given");
    } catch (error) {
      toast.error("Could not update the task", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <RoleDashboardFrame
      roleLabel={roleLabel}
      roleKey={data?.staffRows[0]?.hospitalName}
      title="Staff workspace"
      items={STAFF_FEATURES}
      active={activeFeature}
      onSelect={jump}
    >
      <div className="space-y-4">
        {data === undefined ? (
          <div className="flex items-center gap-2 text-[12px] text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading your staff profile…
          </div>
        ) : data.staffRows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-sky-200 bg-white px-3 py-8 text-center text-[11.5px] text-slate-500">
            No hospital has added this account as staff yet.
          </p>
        ) : (
          <>
            <section id="staff-ids" className="scroll-mt-4 rounded-2xl border border-sky-100 bg-white p-5">
              <h2 className="text-[13px] font-bold text-slate-900">Your staff IDs</h2>
              <div className="mt-2 space-y-1.5">
                {data.staffRows.map((row) => (
                  <div
                    key={row.profileId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[11.5px]"
                  >
                    <span>
                      <span className="font-semibold">{row.hospitalName}</span> · {row.roleLabel}
                    </span>
                    <Badge variant="secondary" className="font-mono">
                      {row.staffId}
                    </Badge>
                  </div>
                ))}
              </div>
            </section>

            <section id="staff-duty" className="scroll-mt-4 rounded-2xl border border-sky-100 bg-white p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-bold text-slate-900">
                <ClipboardList className="size-4 text-teal-700" /> Medicine tasks from doctors
              </h2>
              <div className="mt-3 space-y-2">
                {data.tasks.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-sky-200 px-3 py-6 text-center text-[11.5px] text-slate-500">
                    No medicine task yet.
                  </p>
                ) : (
                  data.tasks.map((task) => (
                    <div
                      key={task._id}
                      className="rounded-xl border border-sky-100 bg-sky-50/40 p-3 text-[11.5px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">
                          {task.doctorName} ({task.doctorId}) · {task.hospitalName}
                        </p>
                        <Badge variant={task.status === "given" ? "secondary" : "default"}>
                          {task.status === "given" ? "Given" : "To give"}
                        </Badge>
                      </div>
                      <p className="mt-1.5">
                        Give <span className="font-semibold">{task.medicine}</span> to donor{" "}
                        <span className="font-mono font-semibold">{task.donorId}</span> (
                        {task.patientName}).
                      </p>
                      {task.note && <p className="mt-1 text-muted-foreground">Note: {task.note}</p>}
                      <p className="mt-1 text-[10.5px] text-muted-foreground">
                        Sent {formatDateTime(task.createdAt)}
                        {task.completedAt ? ` · given ${formatDateTime(task.completedAt)}` : ""}
                      </p>
                      {task.status === "pending" && (
                        <Button
                          type="button"
                          size="sm"
                          className="mt-2 h-8 gap-1.5 text-[11px]"
                          disabled={busyId === task._id}
                          onClick={() => void given(task._id)}
                        >
                          {busyId === task._id ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="size-3" />
                          )}
                          Mark as given
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}

        <section id="staff-payslips" className="scroll-mt-4 rounded-2xl border border-sky-100 bg-white p-5">
          <h2 className="flex items-center gap-2 text-[14px] font-bold text-slate-900">
            <Wallet className="size-4 text-teal-700" /> Legacy salary records
          </h2>
          {payslips && payslips.payments.length > 0 ? (
            <>
              <p className="mt-1 text-[10.5px] leading-5 text-slate-500">
                These records were saved by the hospital before LifeLink Payroll. They are not
                verified bank payments and do not prove that money was sent.
              </p>
              <div className="mt-3 space-y-1.5">
                {payslips.payments.map((payment) => (
                  <div
                    key={payment._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[11.5px]"
                  >
                    <span>
                      <span className="font-semibold">{payment.month}</span> · {payment.hospitalName}{" "}
                      · {payment.staffId}
                    </span>
                    <span className="font-semibold">{formatRupees(payment.net)}</span>
                    <span className="w-full text-[10px] text-slate-500 sm:w-auto">
                      Legacy record · payment not verified
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-3 rounded-xl border border-dashed border-sky-200 px-3 py-6 text-center text-[11.5px] text-slate-500">
              No legacy salary records found.
            </p>
          )}
        </section>
      </div>
    </RoleDashboardFrame>
  );
}
