import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { RoleDashboardFrame, type UnifiedFeature } from "@/components/lifelink/UnifiedDashboard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { clearDepartmentToken, readDepartmentToken } from "@/lib/departmentSession";
import { formatRupees } from "@/lib/payroll";
import { friendlyError } from "@/lib/utils";
import {
  AdminCard,
  PeriodTable,
  StatTile,
} from "@/pages/dashboards/hospital/admin/shared";
import { istToday } from "@/pages/dashboards/hospital/admin/sharedUtils";
import { useMutation, useQuery } from "convex/react";
import {
  Activity,
  BedDouble,
  CalendarDays,
  ClipboardList,
  FileUp,
  FolderOpen,
  Loader2,
  Package,
  ReceiptText,
  Search,
  Stethoscope,
  Users,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";

function formatDateTime(ms: number) {
  return new Date(ms).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* ------------------------------------------------------------------ *
 * Administration and Billing dashboard
 * ------------------------------------------------------------------ */

function AdmissionBillingPanel({ token }: { token: string }) {
  const [date, setDate] = useState(istToday());
  const data = useQuery(api.hospitalDepartments.admissionBillingBoard, { token, date });

  if (data === undefined) {
    return <div className="flex items-center gap-2 py-8 text-[12px] text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading administration and billing data…</div>;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="Patients admitted now" value={data.admittedCount} hint="Currently in the hospital" />
        <StatTile label="Operations today" value={data.operations.day} hint={`${data.operations.month} this month`} />
        <StatTile label="Bills for the day" value={data.dailyBilling.billCount} hint={date} />
        <StatTile label="Total bill for the day" value={formatRupees(data.dailyBilling.total)} hint="All patients" />
      </div>

      <AdminCard id="dept-operations" title="Operations performed" description="Today, this month, this year and overall.">
        <PeriodTable title="Operations" rows={[{ label: "Operations", ...data.operations }]} />
      </AdminCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard id="dept-admissions" title="Bed allotted to each admitted patient" description={`${data.admittedCount} patient(s) admitted now.`}>
          {data.bedAllotments.length === 0 ? (
            <p className="text-[11.5px] text-muted-foreground">No patient is admitted right now.</p>
          ) : (
            <div className="space-y-1.5">
              {data.bedAllotments.map((row) => (
                <div key={row.admissionId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]">
                  <span className="font-semibold">{row.patientName} · {row.donorId}</span>
                  <span className="text-muted-foreground">
                    Bed / room {row.roomNumber}
                    {row.ward ? ` · ${row.ward}` : ""}
                    {row.doctorName ? ` · ${row.doctorName}` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
        </AdminCard>

        <AdminCard id="dept-billing" title="All patient bills for one day">
          <div className="max-w-[200px] space-y-1">
            <Label htmlFor="billing-date" className="text-[10.5px]">Choose day</Label>
            <Input
              id="billing-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value || istToday())}
              className="h-9 text-[11.5px]"
            />
          </div>
          <p className="mt-3 text-[11.5px] font-semibold">
            {data.dailyBilling.billCount} bill(s) on {data.dailyBilling.date} · {formatRupees(data.dailyBilling.total)}
          </p>
          <div className="mt-2 space-y-1.5">
            {data.dailyBilling.bills.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">No bill was created on this day.</p>
            ) : (
              data.dailyBilling.bills.map((bill) => (
                <div key={bill.billId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]">
                  <span className="font-semibold">{bill.billNumber} · {bill.patientName}</span>
                  <span className="text-muted-foreground">{bill.donorId} · {formatRupees(bill.total)}</span>
                </div>
              ))
            )}
          </div>
        </AdminCard>
      </div>
      <p className="text-[10px] text-muted-foreground">
        Data shown for {data.hospitalName} only. Same hospital records appear on the hospital admin dashboard.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Laboratory dashboard
 * ------------------------------------------------------------------ */

function LaboratoryPanel({ token }: { token: string }) {
  const [donorFilter, setDonorFilter] = useState("");
  const [donorId, setDonorId] = useState("");
  const [testName, setTestName] = useState("");
  const [reportDate, setReportDate] = useState(istToday());
  const [summary, setSummary] = useState("");
  const [resultStatus, setResultStatus] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const reports = useQuery(
    api.hospitalDepartments.labReports,
    donorFilter.trim()
      ? { token, donorId: donorFilter.trim().toUpperCase() }
      : { token },
  );
  const labUploadUrl = useMutation(api.hospitalDepartments.labUploadUrl);
  const uploadLabReport = useMutation(api.hospitalDepartments.uploadLabReport);

  const upload = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      let storageId: Id<"_storage"> | undefined;
      let uploadToken: string | undefined;
      if (file) {
        if (file.size > 5 * 1024 * 1024) {
          throw new Error("Report files must be under 5 MB.");
        }
        if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
          throw new Error("Upload a PDF, JPEG or PNG report file.");
        }
        const rawTicket = (await labUploadUrl({ token })) as
          | string
          | { uploadUrl: string; uploadToken: string };
        const uploadUrl = typeof rawTicket === "string" ? rawTicket : rawTicket.uploadUrl;
        uploadToken = typeof rawTicket === "string" ? undefined : rawTicket.uploadToken;
        const response = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!response.ok) throw new Error("The report file upload failed.");
        const body = (await response.json()) as { storageId: Id<"_storage"> };
        storageId = body.storageId;
      }
      const saved = await uploadLabReport({
        token,
        donorId: donorId.trim().toUpperCase(),
        testName: testName.trim(),
        reportDate,
        summary: summary.trim(),
        resultStatus: resultStatus.trim() || undefined,
        uploadToken,
        storageId,
        fileName: file?.name,
        contentType: file?.type || undefined,
      });
      if (saved.ok === false) {
        throw new Error(saved.error);
      }
      toast.success("Laboratory report saved under the member ID");
      setDonorId("");
      setTestName("");
      setSummary("");
      setResultStatus("");
      setFile(null);
    } catch (error) {
      toast.error("Could not save the report", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminCard
        id="dept-upload"
        title="Upload a laboratory report"
        description="The report is stored in the hospital database with the donor LifeLink ID. Doctors can open it only by entering the same member ID."
      >
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void upload(event)}>
          <div className="space-y-1">
            <Label htmlFor="lab-donor" className="text-[10.5px]">Donor LifeLink ID</Label>
            <Input id="lab-donor" className="h-9 uppercase font-mono text-[11.5px]" placeholder="LL-D-0001" value={donorId} onChange={(event) => setDonorId(event.target.value.toUpperCase())} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lab-test" className="text-[10.5px]">Test / report name</Label>
            <Input id="lab-test" className="h-9 text-[11.5px]" placeholder="Complete blood count" value={testName} onChange={(event) => setTestName(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lab-date" className="text-[10.5px]">Report date</Label>
            <Input id="lab-date" type="date" className="h-9 text-[11.5px]" value={reportDate} onChange={(event) => setReportDate(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lab-status" className="text-[10.5px]">Result status (optional)</Label>
            <Input id="lab-status" className="h-9 text-[11.5px]" placeholder="Normal / Abnormal" value={resultStatus} onChange={(event) => setResultStatus(event.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="lab-summary" className="text-[10.5px]">Report details</Label>
            <Textarea id="lab-summary" rows={3} placeholder="Enter the report findings and values" value={summary} onChange={(event) => setSummary(event.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="lab-file" className="text-[10.5px]">Report file (optional PDF, JPEG or PNG, under 5 MB)</Label>
            <Input id="lab-file" type="file" accept="application/pdf,image/jpeg,image/png" className="h-9 text-[11px]" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" className="h-9 gap-1.5 text-[11px]" disabled={busy || !donorId.trim() || !testName.trim() || !summary.trim()}>
              {busy ? <Loader2 className="size-3 animate-spin" /> : <FileUp className="size-3" />}
              Save laboratory report
            </Button>
          </div>
        </form>
      </AdminCard>

      <AdminCard id="dept-reports" title="Stored laboratory reports" description="Filter by member ID, or leave empty to see every report saved by this hospital.">
        <div className="max-w-xs space-y-1">
          <Label htmlFor="lab-filter" className="text-[10.5px]">Find by member ID</Label>
          <Input id="lab-filter" className="h-9 uppercase font-mono text-[11.5px]" placeholder="LL-D-0001" value={donorFilter} onChange={(event) => setDonorFilter(event.target.value.toUpperCase())} />
        </div>
        {reports === undefined ? (
          <div className="mt-4 flex items-center gap-2 text-[11.5px] text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Loading reports…</div>
        ) : reports.reports.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-border px-3 py-6 text-center text-[11.5px] text-muted-foreground">No laboratory report found.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {reports.reports.map((report) => (
              <div key={report._id} className="rounded-xl border border-border bg-background p-3 text-[11.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{report.testName} · {report.donorId} ({report.patientName})</span>
                  <Badge variant="secondary">{report.reportDate}</Badge>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{report.summary}</p>
                <p className="mt-1 text-[10.5px] text-muted-foreground">
                  {report.resultStatus ? `Status: ${report.resultStatus} · ` : ""}
                  Saved {formatDateTime(report.createdAt)}
                </p>
                {report.fileUrl && (
                  <a href={report.fileUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10.5px] font-semibold text-sky-700 underline">
                    Open {report.fileName ?? "report file"}
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </AdminCard>
      <p className="text-[10px] text-muted-foreground">
        Reports are visible only inside {reports?.hospitalName ?? "this hospital"} and only by member ID.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Pharmacy dashboard
 * ------------------------------------------------------------------ */

type PharmacyReceipt = {
  _id: string;
  doctorName: string;
  doctorId: string | null;
  createdAt: number;
  items: Array<{ name: string; dose: string; quantity: string; instructions?: string }>;
};

function DispenseForm({
  token,
  donorId,
  receipt,
}: {
  token: string;
  donorId: string;
  receipt: PharmacyReceipt;
}) {
  const recordSale = useMutation(api.hospitalDepartments.recordPharmacySale);
  const [quantities, setQuantities] = useState<number[]>(() =>
    receipt.items.map((item) => {
      const parsed = Number((item.quantity.match(/\d+/) ?? ["1"])[0]);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    }),
  );
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const saved = await recordSale({
        token,
        donorId,
        receiptId: receipt._id as Id<"medicineReceipts">,
        items: receipt.items.map((item, index) => ({
          name: item.name,
          quantity: quantities[index] ?? 1,
        })),
      });
      if (saved.alreadyRecorded) {
        toast.info("This prescription sale was already recorded");
      } else {
        toast.success("Medicine sale recorded for this hospital");
      }
    } catch (error) {
      toast.error("Could not record the sale", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mt-2 rounded-lg border border-teal-200 bg-teal-50/50 p-2.5" onSubmit={(event) => void submit(event)}>
      <p className="text-[10.5px] font-bold text-teal-900">Record medicines sold for this prescription</p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        {receipt.items.map((item, index) => (
          <div key={`${receipt._id}-qty-${index}`} className="space-y-0.5">
            <Label className="text-[9.5px]">{item.name} qty</Label>
            <Input
              type="number"
              min={1}
              className="h-8 w-20 text-[11px]"
              value={quantities[index] ?? 1}
              onChange={(event) =>
                setQuantities((rows) =>
                  rows.map((value, i) => (i === index ? Math.max(1, Number(event.target.value) || 1) : value)),
                )
              }
            />
          </div>
        ))}
        <Button type="submit" size="sm" className="h-8 text-[10.5px]" disabled={busy}>
          {busy && <Loader2 className="mr-1 size-3 animate-spin" />}
          Mark as sold
        </Button>
      </div>
    </form>
  );
}

function PharmacyPanel({ token }: { token: string }) {
  const [donorId, setDonorId] = useState("");
  const activeDonor = donorId.trim().toUpperCase();
  const lookup = useQuery(
    api.hospitalDepartments.pharmacyLookup,
    activeDonor.length >= 3 ? { token, donorId: activeDonor } : "skip",
  );
  const sales = useQuery(api.hospitalDepartments.pharmacySales, { token });

  return (
    <div className="space-y-4">
      <AdminCard
        id="dept-medicines"
        title="Prescribed medicines"
        description="Type the donor LifeLink ID. Only prescriptions written by doctors of this hospital are shown."
      >
        <div className="max-w-sm space-y-1.5">
          <Label htmlFor="pharmacy-donor-id">Donor LifeLink ID</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
            <Input
              id="pharmacy-donor-id"
              className="pl-8 uppercase font-mono"
              placeholder="LL-D-0001"
              value={donorId}
              onChange={(event) => setDonorId(event.target.value.toUpperCase())}
            />
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {!activeDonor || activeDonor.length < 3 ? (
            <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[11.5px] text-muted-foreground">
              Enter a member ID to see the prescribed medicines.
            </p>
          ) : lookup === undefined ? (
            <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Loading prescriptions…</div>
          ) : lookup.receipts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[11.5px] text-muted-foreground">
              No prescription from this hospital for {activeDonor}.
            </p>
          ) : (
            lookup.receipts.map((receipt) => (
              <article key={receipt._id} className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[12.5px] font-bold">{receipt.doctorName}</p>
                    <p className="text-[10.5px] text-muted-foreground">
                      {receipt.doctorId ? `${receipt.doctorId} · ` : ""}
                      {formatDateTime(receipt.createdAt)}
                    </p>
                  </div>
                  <Badge variant="secondary">{receipt.items.length} medicine(s)</Badge>
                </div>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[380px] text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-border text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                        <th className="pb-1.5 pr-3">Medicine</th>
                        <th className="pb-1.5 pr-3">Dose</th>
                        <th className="pb-1.5 pr-3">Quantity</th>
                        <th className="pb-1.5">Instructions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receipt.items.map((item, index) => (
                        <tr key={index} className="border-b border-border/60">
                          <td className="py-1.5 pr-3 font-semibold">{item.name}</td>
                          <td className="py-1.5 pr-3">{item.dose}</td>
                          <td className="py-1.5 pr-3">{item.quantity}</td>
                          <td className="py-1.5 text-muted-foreground">{item.instructions ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <DispenseForm token={token} donorId={activeDonor} receipt={receipt as PharmacyReceipt} />
              </article>
            ))
          )}
        </div>
      </AdminCard>

      {sales && (
        <AdminCard id="dept-sales" title="Medicines sold" description="Totals are sent to the hospital admin dashboard.">
          <PeriodTable title="Units sold" rows={[{ label: "Medicine units", ...sales.units }]} />
          <p className="mt-2 text-[10.5px] text-muted-foreground">
            Dispense records: {sales.records.day} today, {sales.records.month} this month,{" "}
            {sales.records.year} this year, {sales.records.overall} overall.
          </p>
        </AdminCard>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Reception dashboard
 * ------------------------------------------------------------------ */

function ReceptionPanel({ token }: { token: string }) {
  const [date, setDate] = useState(istToday());
  const [doctorQuery, setDoctorQuery] = useState("");
  const board = useQuery(api.hospitalDepartments.receptionBoard, { token, date });
  const presence = useQuery(
    api.hospitalDepartments.doctorPresence,
    doctorQuery.trim().length >= 3 ? { token, doctorId: doctorQuery.trim(), date } : "skip",
  );

  if (board === undefined) {
    return <div className="flex items-center gap-2 py-8 text-[12px] text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading reception data…</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-[200px] space-y-1">
          <Label htmlFor="reception-date" className="text-[10.5px]">Reception date</Label>
          <Input id="reception-date" type="date" value={date} onChange={(event) => setDate(event.target.value || istToday())} className="h-9 text-[11.5px]" />
        </div>
        <p className="text-[10px] text-muted-foreground">Data for {board.hospitalName} only.</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="Active appointments" value={board.activeAppointments.length} hint={board.date} />
        <StatTile label="Beds available" value={board.beds.available} hint={`${board.beds.occupied} occupied · ${board.beds.total} total`} />
        <StatTile label="Doctors and staff" value={board.staff.total} hint={`${board.staff.doctors} doctors · ${board.staff.nurses} nurses`} />
        <StatTile label="Ward boys" value={board.staff.wardBoys} hint={`${board.staff.other} other staff`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard id="dept-appointments" title="Active appointments" description="Booked by the hospital admin reception desk for this date.">
          {board.activeAppointments.length === 0 ? (
            <p className="text-[11.5px] text-muted-foreground">No active appointment for this date.</p>
          ) : (
            <div className="space-y-1.5">
              {board.activeAppointments.map((row) => (
                <div key={row._id} className="rounded-lg border border-border bg-background px-2.5 py-2 text-[11px]">
                  <p className="font-semibold">{row.time} · {row.patientName}{row.donorId ? ` · ${row.donorId}` : ""}</p>
                  <p className="text-muted-foreground">Doctor {row.doctorName} ({row.doctorId}){row.reason ? ` · ${row.reason}` : ""}</p>
                </div>
              ))}
            </div>
          )}
        </AdminCard>

        <AdminCard id="dept-presence" title="Check doctor presence" description="Search by doctor ID to see if the doctor is present today.">
          <div className="max-w-xs space-y-1">
            <Label htmlFor="doctor-presence" className="text-[10.5px]">Doctor ID</Label>
            <Input id="doctor-presence" className="h-9 uppercase font-mono text-[11.5px]" placeholder="SUN-DOC-0001" value={doctorQuery} onChange={(event) => setDoctorQuery(event.target.value.toUpperCase())} />
          </div>
          {doctorQuery.trim().length < 3 ? (
            <p className="mt-3 text-[11px] text-muted-foreground">Type a doctor ID to check presence.</p>
          ) : presence === undefined ? (
            <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Checking…</div>
          ) : !presence.found ? (
            <p className="mt-3 rounded-lg border border-dashed border-border px-3 py-3 text-[11.5px] text-muted-foreground">No doctor with that ID works at this hospital.</p>
          ) : (
            <div className="mt-3 rounded-xl border border-border bg-background p-3 text-[11.5px]">
              <p className="font-semibold">{presence.doctor?.fullName} · {presence.doctorId}</p>
              <p className="text-[10.5px] text-muted-foreground">{presence.doctor?.specialty ?? "Doctor"}{presence.doctor?.department ? ` · ${presence.doctor.department}` : ""}</p>
              <div className="mt-2">
                <Badge variant={presence.present ? "default" : "secondary"}>
                  {presence.present ? "Present today" : presence.marked ? "Absent today" : "Not marked yet"}
                </Badge>
              </div>
            </div>
          )}
        </AdminCard>
      </div>

      <AdminCard id="dept-staff" title="Staff available in the hospital" description="Total staff by role.">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Doctors" value={board.staff.doctors} />
          <StatTile label="Nurses" value={board.staff.nurses} />
          <StatTile label="Ward boys" value={board.staff.wardBoys} />
          <StatTile label="Total staff" value={board.staff.total} />
        </div>
      </AdminCard>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Shared shell and routing by department
 * ------------------------------------------------------------------ */

const DEPT_ROLE_LABELS: Record<string, string> = {
  administration_billing: "Admission & Billing",
  laboratory: "Laboratory",
  pharmacy: "Pharmacist",
  reception: "Hospital Receptionist",
};

const DEPT_FEATURES: Record<string, UnifiedFeature[]> = {
  administration_billing: [
    { key: "admissions", label: "Admissions", icon: BedDouble },
    { key: "billing", label: "Billing", icon: ReceiptText },
    { key: "operations", label: "Operations", icon: Activity },
  ],
  laboratory: [
    { key: "upload", label: "Upload Report", icon: FileUp },
    { key: "reports", label: "Stored Reports", icon: FolderOpen },
  ],
  pharmacy: [
    { key: "medicines", label: "Prescribed Medicines", icon: ClipboardList },
    { key: "sales", label: "Medicines Sold", icon: Package },
  ],
  reception: [
    { key: "appointments", label: "Appointments", icon: CalendarDays },
    { key: "presence", label: "Doctor Presence", icon: Stethoscope },
    { key: "staff", label: "Staff Available", icon: Users },
  ],
};

export default function DepartmentDashboardPage() {
  const navigate = useNavigate();
  const [activeFeature, setActiveFeature] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(() => readDepartmentToken());
  const session = useQuery(
    api.hospitalDepartments.session,
    token ? { token } : "skip",
  );
  const logout = useMutation(api.hospitalDepartments.logout);

  const signOut = async () => {
    try {
      if (token) await logout({ token });
    } catch {
      // The local token is still removed below.
    }
    clearDepartmentToken();
    setToken(null);
    navigate("/department/login", { replace: true });
  };

  if (!token || session === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 text-center">
          <h1 className="font-display text-[20px] font-extrabold">Department sign in required</h1>
          <p className="mt-1.5 text-[11.5px] leading-5 text-muted-foreground">
            {token ? "Your dashboard session expired. Sign in again with the dashboard ID and password." : "Open the common department login page and enter the dashboard ID and password from your hospital admin."}
          </p>
          <Button asChild className="mt-4 h-9">
            <Link to="/department/login">Go to department login</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (session === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Opening department dashboard…</div>
      </div>
    );
  }

  const roleLabel = DEPT_ROLE_LABELS[session.key] ?? "Department";
  const features = DEPT_FEATURES[session.key] ?? [];
  const jump = (key: string) => {
    setActiveFeature(key);
    document.getElementById(`dept-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <RoleDashboardFrame
      mode="session"
      roleLabel={roleLabel}
      roleKey={session.organizationName}
      title={`${session.name} dashboard`}
      items={features}
      active={activeFeature ?? features[0]?.key}
      onSelect={(key) => jump(key)}
      sessionUser={{ name: session.name, detail: `${session.organizationName} · ${roleLabel}` }}
      onSessionSignOut={() => void signOut()}
    >
      <div className="mb-4 rounded-2xl border border-sky-100 bg-white/80 px-4 py-3 text-[10.5px] leading-5 text-slate-600">
        Data connection note (informational only, does not restrict access): {session.dataScope} Data
        types: {session.dataTypes.join(", ") || "Default hospital records"}. Access limits are enforced
        by the hospital session scope.
      </div>

      {session.key === "administration_billing" && <AdmissionBillingPanel token={token} />}
      {session.key === "laboratory" && <LaboratoryPanel token={token} />}
      {session.key === "pharmacy" && <PharmacyPanel token={token} />}
      {session.key === "reception" && <ReceptionPanel token={token} />}
    </RoleDashboardFrame>
  );
}
