import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/blood";
import { formatRupees } from "@/lib/payroll";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import {
  FileText,
  Loader2,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  UserPlus,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AdminCard } from "./shared";
import { selectClass } from "./sharedUtils";

type AdmissionRow = NonNullable<
  FunctionReturnType<typeof api.hospitalOps.listAdmissions>
>[number];
type BillRow = NonNullable<FunctionReturnType<typeof api.hospitalOps.listBills>>[number];

function DischargeRow({ admission }: { admission: AdmissionRow }) {
  const discharge = useMutation(api.hospitalOps.dischargePatient);
  const [outcome, setOutcome] = useState<"cured" | "deceased" | "transferred">("cured");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await discharge({
        admissionId: admission._id,
        outcome,
        dischargeNotes: notes.trim() || undefined,
      });
      toast.success(`${admission.patientName} discharged (${outcome})`);
    } catch (error) {
      toast.error("Could not discharge the patient", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-background px-2.5 py-2 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">
            {admission.patientName} ({admission.donorId})
          </p>
          <p className="text-muted-foreground">
            Room {admission.roomNumber}
            {admission.ward ? ` · ${admission.ward}` : ""} · {admission.disease} · admitted{" "}
            {formatDateTime(admission.admittedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            className="h-8 rounded-lg border border-border bg-background px-2 text-[11px]"
            value={outcome}
            onChange={(event) =>
              setOutcome(event.target.value as "cured" | "deceased" | "transferred")
            }
          >
            <option value="cured">Cured</option>
            <option value="deceased">Deceased</option>
            <option value="transferred">Transferred</option>
          </select>
          <Input
            className="h-8 w-[150px] text-[11px]"
            placeholder="Discharge note"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-[10.5px]"
            disabled={busy}
            onClick={() => void submit()}
          >
            {busy && <Loader2 className="mr-1 size-3 animate-spin" />}
            Discharge
          </Button>
        </div>
      </div>
    </div>
  );
}

function BillPrintCard({ bill, hospitalName }: { bill: BillRow; hospitalName: string }) {
  return (
    <div className="mt-2 rounded-xl border border-border bg-white p-4 text-[11px] text-black">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-black/20 pb-2">
        <div>
          <p className="text-[14px] font-extrabold">{hospitalName}</p>
          <p className="text-muted-foreground">Patient bill</p>
        </div>
        <div className="text-right">
          <p className="font-mono font-bold">{bill.billNumber}</p>
          <p>{formatDateTime(bill.createdAt)}</p>
        </div>
      </div>
      <p className="mt-2">
        <strong>Patient:</strong> {bill.patientName} · <strong>Member ID:</strong> {bill.donorId}
      </p>
      <table className="mt-2 w-full text-left">
        <thead>
          <tr className="border-b border-black/20">
            <th className="py-1">Service</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">Rate</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, index) => (
            <tr key={index} className="border-b border-black/10">
              <td className="py-1">{item.service}</td>
              <td className="py-1 text-right">{item.quantity}</td>
              <td className="py-1 text-right">{formatRupees(item.rate)}</td>
              <td className="py-1 text-right">{formatRupees(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 ml-auto w-full max-w-[240px] space-y-1">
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
            <span>Edited adjustment</span>
            <span>
              {bill.adjustment > 0 ? "+ " : "- "}
              {formatRupees(Math.abs(bill.adjustment))}
            </span>
          </div>
        )}
        <div className="flex justify-between border-t border-black/30 pt-1 text-[13px] font-extrabold">
          <span>Total payable</span>
          <span>{formatRupees(bill.total)}</span>
        </div>
        <div className="flex justify-between">
          <span>Paid</span>
          <span>{formatRupees(bill.paidTotal)}</span>
        </div>
        <div className="flex justify-between border-t border-black/20 pt-1 font-bold">
          <span>{bill.remaining > 0.005 ? "Remaining to pay" : "Status"}</span>
          <span>{bill.remaining > 0.005 ? formatRupees(bill.remaining) : "Paid in full"}</span>
        </div>
      </div>
      {bill.notes && <p className="mt-2 text-muted-foreground">{bill.notes}</p>}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-3 h-8 gap-1.5 text-[10.5px] text-black"
        onClick={() => window.print()}
      >
        <Printer className="size-3" /> Print bill
      </Button>
    </div>
  );
}

function BillAdminActions({ bill }: { bill: BillRow }) {
  const updateBill = useMutation(api.hospitalOps.updateBill);
  const recordCash = useMutation(api.hospitalOps.recordCashPayment);
  const [payable, setPayable] = useState(String(bill.total));
  const [cash, setCash] = useState(bill.remaining > 0 ? String(bill.remaining) : "0");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"edit" | "cash" | null>(null);
  const remaining = bill.remaining > 0.005;

  const savePayable = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(payable);
    if (!Number.isFinite(value) || value < 0) {
      toast.error("Enter a valid payable amount.");
      return;
    }
    setBusy("edit");
    try {
      const result = await updateBill({
        billId: bill._id,
        payableAmount: value,
        notes: note.trim() || undefined,
      });
      toast.success(`Payable amount updated to ${formatRupees(result.total)}`, {
        description:
          result.remaining > 0.005
            ? `Remaining to pay: ${formatRupees(result.remaining)}`
            : "The bill is fully paid.",
      });
      setNote("");
    } catch (error) {
      toast.error("Could not update the bill", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const submitCash = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(cash);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("Enter the cash amount received.");
      return;
    }
    setBusy("cash");
    try {
      const result = await recordCash({
        billId: bill._id,
        amount: value,
        note: note.trim() || undefined,
      });
      toast.success(`Paid through cash: ${formatRupees(value)}`, {
        description:
          result.remaining > 0.005
            ? `Remaining to pay: ${formatRupees(result.remaining)}`
            : "The bill is fully paid.",
      });
      setNote("");
    } catch (error) {
      toast.error("Could not record the cash payment", {
        description: friendlyError(error),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-2 rounded-xl border border-border bg-card p-3 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12px] font-semibold">Billing actions</p>
          <p className="text-[10.5px] text-muted-foreground">
            Total payable {formatRupees(bill.total)} · Paid {formatRupees(bill.paidTotal)} ·{" "}
            {remaining ? `Remaining to pay ${formatRupees(bill.remaining)}` : "Fully paid"}
          </p>
        </div>
        {remaining ? (
          <Badge variant={bill.status === "partial" ? "default" : "outline"}>
            {formatRupees(bill.remaining)} remaining
          </Badge>
        ) : (
          <Badge variant="secondary">Fully paid</Badge>
        )}
      </div>

      {bill.payments.length > 0 && (
        <div className="mt-2 space-y-1">
          {bill.payments.map((payment) => (
            <div
              key={payment._id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2 py-1 text-[10.5px]"
            >
              <span>
                <span className="font-semibold">{formatRupees(payment.amount)}</span> ·{" "}
                {payment.methodLabel} · {payment.paidByName}
              </span>
              <span className="text-muted-foreground">{formatDateTime(payment.createdAt)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <form
          className="space-y-1.5 rounded-lg border border-border bg-background p-2.5"
          onSubmit={(event) => void savePayable(event)}
        >
          <p className="text-[11px] font-semibold">Edit payable amount</p>
          <p className="text-[10px] leading-4 text-muted-foreground">
            You can edit even after payment. If the new amount is more than what was paid, the
            bill shows the remaining amount to pay, not fully paid.
          </p>
          <div className="flex flex-wrap items-end gap-1.5">
            <div className="w-[140px] space-y-1">
              <Label htmlFor={`payable-${bill._id}`} className="text-[10px]">
                New payable amount (₹)
              </Label>
              <Input
                id={`payable-${bill._id}`}
                type="number"
                min={0}
                step="0.01"
                className="h-8 text-[11px]"
                value={payable}
                onChange={(event) => setPayable(event.target.value)}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="h-8 text-[10.5px]"
              disabled={busy != null || payable.trim() === ""}
            >
              {busy === "edit" && <Loader2 className="mr-1 size-3 animate-spin" />}
              Update bill
            </Button>
          </div>
        </form>

        <form
          className="space-y-1.5 rounded-lg border border-border bg-background p-2.5"
          onSubmit={(event) => void submitCash(event)}
        >
          <p className="text-[11px] font-semibold">Payment through cash</p>
          <p className="text-[10px] leading-4 text-muted-foreground">
            Enter the cash received. It is recorded as paid through cash. Any amount left stays as
            remaining to pay.
          </p>
          <div className="flex flex-wrap items-end gap-1.5">
            <div className="w-[140px] space-y-1">
              <Label htmlFor={`cash-${bill._id}`} className="text-[10px]">
                Cash received (₹)
              </Label>
              <Input
                id={`cash-${bill._id}`}
                type="number"
                min={0}
                step="0.01"
                className="h-8 text-[11px]"
                value={cash}
                onChange={(event) => setCash(event.target.value)}
                disabled={!remaining}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-8 text-[10.5px]"
              disabled={busy != null || !remaining || cash.trim() === ""}
            >
              {busy === "cash" && <Loader2 className="size-3 animate-spin" />}
              Payment through cash
            </Button>
          </div>
        </form>
      </div>

      <div className="mt-2 max-w-xs space-y-1">
        <Label htmlFor={`bill-note-${bill._id}`} className="text-[10px]"
        >
          Note for donor / family (optional)
        </Label>
        <Input
          id={`bill-note-${bill._id}`}
          className="h-8 text-[11px]"
          placeholder="Edit reason or payment note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </div>
  );
}

export function AdminAdmissionsSection() {
  const [lookupInput, setLookupInput] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const donorResult = useQuery(
    api.hospitalOps.lookupDonorForAdmission,
    submitted ? { donorId: submitted } : "skip",
  );
  const documents = useQuery(
    api.hospitalOps.listPatientDocuments,
    submitted ? { donorId: submitted } : "skip",
  );
  const staff = useQuery(api.doctors.hospitalDoctors);
  const admitted = useQuery(api.hospitalOps.listAdmissions, { status: "admitted" });
  const bills = useQuery(api.hospitalOps.listBills, {});
  const billingSettings = useQuery(api.hospitalAdmin.getBillingSettings);
  const me = useQuery(api.profiles.me);

  const admitPatient = useMutation(api.hospitalOps.admitPatient);
  const uploadDocument = useMutation(api.hospitalOps.uploadPatientDocument);
  const createBill = useMutation(api.hospitalOps.createBill);
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const [roomNumber, setRoomNumber] = useState("");
  const [ward, setWard] = useState("");
  const [disease, setDisease] = useState("");
  const [doctorProfileId, setDoctorProfileId] = useState("");
  const [hasInsurance, setHasInsurance] = useState(false);
  const [insurerName, setInsurerName] = useState("");
  const [notes, setNotes] = useState("");
  const [admitting, setAdmitting] = useState(false);

  const [items, setItems] = useState([{ service: "", quantity: "1", rate: "" }]);
  const [discount, setDiscount] = useState("");
  const [billNotes, setBillNotes] = useState("");
  const [billing, setBilling] = useState(false);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);

  const doctors = (staff ?? []).filter((row) => (row.staffRole ?? "doctor") === "doctor");

  const search = (event: React.FormEvent) => {
    event.preventDefault();
    const id = lookupInput.trim().toUpperCase();
    if (!id) return;
    setSubmitted(id);
    setSelectedBillId(null);
  };

  const admit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!donorResult?.donor) return;
    setAdmitting(true);
    try {
      await admitPatient({
        donorId: donorResult.donor.donorId,
        roomNumber: roomNumber.trim(),
        ward: ward.trim() || undefined,
        disease: disease.trim(),
        doctorProfileId: doctorProfileId
          ? (doctorProfileId as Id<"doctorProfiles">)
          : undefined,
        hasInsurance,
        insurerName: hasInsurance ? insurerName.trim() || undefined : undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(`${donorResult.donor.fullName} admitted to room ${roomNumber.trim()}`);
      setRoomNumber("");
      setWard("");
      setDisease("");
      setDoctorProfileId("");
      setHasInsurance(false);
      setInsurerName("");
      setNotes("");
    } catch (error) {
      toast.error("Could not admit the patient", { description: friendlyError(error) });
    } finally {
      setAdmitting(false);
    }
  };

  const upload = async (file: File) => {
    if (!donorResult?.donor) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
      toast.error("Upload a PDF, JPEG or PNG file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("The file must be under 5 MB.");
      return;
    }
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({});
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload failed.");
      const result = (await response.json()) as { storageId: Id<"_storage"> };
      await uploadDocument({
        donorId: donorResult.donor.donorId,
        admissionId: donorResult.activeAdmission?._id,
        storageId: result.storageId,
        fileName: file.name,
        contentType: file.type,
        kind: "general",
      });
      toast.success("General document uploaded");
    } catch (error) {
      toast.error("Could not upload the document", { description: friendlyError(error) });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const addItemRow = () =>
    setItems((rows) => [...rows, { service: "", quantity: "1", rate: "" }]);

  const submitBill = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!donorResult?.donor) return;
    const billItems = items
      .filter((item) => item.service.trim() && item.rate.trim() !== "")
      .map((item) => ({
        service: item.service.trim(),
        quantity: Number(item.quantity) || 1,
        rate: Number(item.rate) || 0,
      }));
    if (billItems.length === 0) {
      toast.error("Add at least one service with a rate.");
      return;
    }
    setBilling(true);
    try {
      const result = await createBill({
        admissionId: donorResult.activeAdmission?._id,
        donorId: donorResult.donor.donorId,
        patientName: donorResult.donor.fullName,
        items: billItems,
        discount: discount.trim() === "" ? 0 : Number(discount),
        notes: billNotes.trim() || undefined,
      });
      toast.success(`Bill ${result.billNumber} created: ${formatRupees(result.total)}`);
      setItems([{ service: "", quantity: "1", rate: "" }]);
      setDiscount("");
      setBillNotes("");
    } catch (error) {
      toast.error("Could not create the bill", { description: friendlyError(error) });
    } finally {
      setBilling(false);
    }
  };

  const donor = donorResult?.donor ?? null;
  const generalDocs = (documents ?? []).filter((row) => row.kind === "general");
  const selectedBill = (bills ?? []).find((bill) => bill._id === selectedBillId) ?? null;

  return (
    <div className="space-y-4">
      <AdminCard
        title="Admit a donor"
        description="Enter the donor's LifeLink ID. Name, address, blood group, gender, phone, email and the general documents uploaded by this hospital are fetched. Medical reports and the donor's other hospital history are not fetched."
      >
        <form className="flex flex-wrap items-end gap-2" onSubmit={search}>
          <div className="min-w-[200px] flex-1 space-y-1.5">
            <Label htmlFor="admission-donor-id">Donor LifeLink ID</Label>
            <Input
              id="admission-donor-id"
              className="uppercase"
              placeholder="LL-D-0001"
              value={lookupInput}
              onChange={(event) => setLookupInput(event.target.value.toUpperCase())}
            />
          </div>
          <Button type="submit" className="h-9 gap-1.5 text-[11.5px]" disabled={!lookupInput.trim()}>
            <Search className="size-3.5" /> Find donor
          </Button>
        </form>

        {submitted && donorResult === null && (
          <p className="mt-3 rounded-lg border border-dashed border-border px-3 py-4 text-center text-[11.5px] text-muted-foreground">
            No donor has the LifeLink ID {submitted}.
          </p>
        )}
        {submitted && donorResult === undefined && (
          <div className="mt-3 flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Looking up donor…
          </div>
        )}

        {donor && (
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-background p-3 text-[11.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-bold">{donor.fullName}</p>
                <Badge variant="secondary" className="font-mono">
                  {donor.donorId}
                </Badge>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                <div>
                  <dt className="text-[10px] text-muted-foreground">Blood group</dt>
                  <dd className="font-semibold">{donor.bloodGroup}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Gender</dt>
                  <dd className="font-semibold">{donor.gender ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Date of birth</dt>
                  <dd className="font-semibold">{donor.dateOfBirth}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Phone</dt>
                  <dd className="font-semibold">{donor.phone}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] text-muted-foreground">Email</dt>
                  <dd className="font-semibold">{donor.email ?? "—"}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] text-muted-foreground">Address</dt>
                  <dd className="font-semibold">
                    {donor.address}, {donor.city}
                  </dd>
                </div>
              </dl>
              {donorResult?.activeAdmission && (
                <p className="mt-2 rounded-lg bg-primary/5 px-2 py-1.5 text-[11px] text-primary">
                  Already admitted in room {donorResult.activeAdmission.roomNumber}
                  {donorResult.activeAdmission.ward
                    ? ` (${donorResult.activeAdmission.ward})`
                    : ""}{" "}
                  since {formatDateTime(donorResult.activeAdmission.admittedAt)}.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[12px] font-semibold">General documents (uploaded by this hospital)</p>
              <div className="mt-2 space-y-1.5">
                {generalDocs.length === 0 ? (
                  <p className="text-[10.5px] text-muted-foreground">
                    No general document uploaded by this hospital for this donor yet.
                  </p>
                ) : (
                  generalDocs.map((doc) => (
                    <a
                      key={doc._id}
                      href={doc.url ?? "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-lg border border-border px-2 py-1.5 text-[11px] hover:bg-muted"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <FileText className="size-3 shrink-0 text-primary" />
                        <span className="truncate">{doc.fileName}</span>
                      </span>
                      <span className="shrink-0 text-[10px] text-muted-foreground">Open</span>
                    </a>
                  ))
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void upload(file);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2 h-8 gap-1.5 text-[10.5px]"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Upload className="size-3" />
                )}
                Upload general document
              </Button>
            </div>

            {!donorResult?.activeAdmission && (
              <form
                className="rounded-xl border border-border bg-background p-3 lg:col-span-2"
                onSubmit={(event) => void admit(event)}
              >
                <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                  <UserPlus className="size-3.5 text-primary" /> Admission details
                </p>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor="admit-room">Room number</Label>
                    <Input
                      id="admit-room"
                      value={roomNumber}
                      onChange={(event) => setRoomNumber(event.target.value)}
                      placeholder="204"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="admit-ward">Ward</Label>
                    <Input
                      id="admit-ward"
                      value={ward}
                      onChange={(event) => setWard(event.target.value)}
                      placeholder="General ward"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="admit-disease">Disease / reason</Label>
                    <Input
                      id="admit-disease"
                      value={disease}
                      onChange={(event) => setDisease(event.target.value)}
                      placeholder="Fever, surgery…"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="admit-doctor">Doctor</Label>
                    <select
                      id="admit-doctor"
                      className={selectClass}
                      value={doctorProfileId}
                      onChange={(event) => setDoctorProfileId(event.target.value)}
                    >
                      <option value="">Not assigned</option>
                      {doctors.map((row) => (
                        <option key={row._id} value={row._id}>
                          {row.fullName} ({row.doctorId})
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-[11.5px] sm:col-span-1">
                    <input
                      type="checkbox"
                      checked={hasInsurance}
                      onChange={(event) => setHasInsurance(event.target.checked)}
                    />
                    Patient has insurance
                  </label>
                  {hasInsurance && (
                    <div className="space-y-1">
                      <Label htmlFor="admit-insurer">Insurance company</Label>
                      <Input
                        id="admit-insurer"
                        value={insurerName}
                        onChange={(event) => setInsurerName(event.target.value)}
                      />
                    </div>
                  )}
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="admit-notes">Notes</Label>
                    <Input
                      id="admit-notes"
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  size="sm"
                  className="mt-2.5 gap-1.5"
                  disabled={admitting || !roomNumber.trim() || !disease.trim()}
                >
                  {admitting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="size-3.5" />
                  )}
                  Admit patient
                </Button>
              </form>
            )}

            <form
              className="rounded-xl border border-border bg-background p-3 lg:col-span-2"
              onSubmit={(event) => void submitBill(event)}
            >
              <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                <FileText className="size-3.5 text-primary" /> Make a bill
              </p>
              <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                The bill is sent to the donor&apos;s LifeLink ID. The donor and accepted family
                members can see it and pay by LifeLink Pay. Bill prefix and tax come from
                Equipment & records (bill format).{" "}
                {billingSettings?.templateUrl && (
                  <a
                    className="text-primary underline"
                    href={billingSettings.templateUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Hospital bill format file
                  </a>
                )}
              </p>
              <div className="mt-2 space-y-2">
                {items.map((item, index) => (
                  <div key={index} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.6fr_0.5fr_0.7fr_auto]">
                    <Input
                      className="col-span-2 sm:col-span-1"
                      placeholder="Service provided"
                      value={item.service}
                      onChange={(event) =>
                        setItems((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, service: event.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Input
                      type="number"
                      min={1}
                      placeholder="Qty"
                      value={item.quantity}
                      onChange={(event) =>
                        setItems((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, quantity: event.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Input
                      type="number"
                      min={0}
                      placeholder="Rate ₹"
                      value={item.rate}
                      onChange={(event) =>
                        setItems((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, rate: event.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-9 px-2 text-destructive"
                      disabled={items.length === 1}
                      onClick={() => setItems((rows) => rows.filter((_, i) => i !== index))}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-[10.5px]"
                  disabled={items.length >= 20}
                  onClick={addItemRow}
                >
                  <Plus className="size-3" /> Add service
                </Button>
                <div className="w-[120px] space-y-1">
                  <Label htmlFor="bill-discount" className="text-[10px]">
                    Discount (₹)
                  </Label>
                  <Input
                    id="bill-discount"
                    type="number"
                    min={0}
                    className="h-8 text-[11px]"
                    value={discount}
                    onChange={(event) => setDiscount(event.target.value)}
                  />
                </div>
                <div className="min-w-[160px] flex-1 space-y-1">
                  <Label htmlFor="bill-notes" className="text-[10px]">
                    Bill notes
                  </Label>
                  <Input
                    id="bill-notes"
                    className="h-8 text-[11px]"
                    value={billNotes}
                    onChange={(event) => setBillNotes(event.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  className="h-8 gap-1.5 text-[11px]"
                  disabled={billing}
                >
                  {billing && <Loader2 className="size-3 animate-spin" />}
                  Create bill
                </Button>
              </div>
            </form>
          </div>
        )}
      </AdminCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard
          title={`Currently admitted (${(admitted ?? []).length})`}
          description="Discharge sets the outcome used in cured and death counts."
        >
          <div className="space-y-2">
            {admitted === undefined ? (
              <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Loading…
              </div>
            ) : admitted.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">No admitted patients.</p>
            ) : (
              admitted.map((row) => <DischargeRow key={row._id} admission={row} />)
            )}
          </div>
        </AdminCard>

        <AdminCard
          title={`Bills (${(bills ?? []).length})`}
          description="Latest first. Click a bill to see and print it."
        >
          <div className="space-y-1.5">
            {bills === undefined ? (
              <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Loading…
              </div>
            ) : bills.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">No bills created yet.</p>
            ) : (
              <>
                {bills.slice(0, 20).map((bill) => (
                  <button
                    key={bill._id}
                    type="button"
                    onClick={() =>
                      setSelectedBillId(selectedBillId === bill._id ? null : bill._id)
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-left text-[11px] hover:bg-muted"
                  >
                    <span className="font-mono font-semibold">{bill.billNumber}</span>
                    <span className="text-muted-foreground">
                      {bill.patientName} · {formatRupees(bill.total)} ·{" "}
                      {bill.remaining > 0.005
                        ? `${formatRupees(bill.remaining)} remaining`
                        : "Paid in full"}
                    </span>
                  </button>
                ))}
                {selectedBill && (
                  <>
                    <BillPrintCard
                      bill={selectedBill}
                      hospitalName={me?.organization?.name ?? "Hospital"}
                    />
                    <BillAdminActions
                      key={`${selectedBill._id}-${selectedBill.total}-${selectedBill.remaining}`}
                      bill={selectedBill}
                    />
                  </>
                )}
              </>
            )}
          </div>
        </AdminCard>
      </div>
    </div>
  );
}
