import { api } from "@/convex/_generated/api";
import { RoleDashboardFrame } from "@/components/lifelink/UnifiedDashboard";
import { formatDateTime } from "@/lib/blood";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { CheckCircle2, ClipboardList, FlaskConical, Hospital, Loader2, Pill, Plus, Send, Stethoscope, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type MedicineRow = { name: string; dose: string; quantity: string; instructions: string };
const emptyMedicine = (): MedicineRow => ({ name: "", dose: "", quantity: "", instructions: "" });

/** Connect with nurse / ward boy IDs and send medicine tasks. */
function DoctorStaffCare() {
  const connected = useQuery(api.doctorCare.myConnectedStaff);
  const connectStaff = useMutation(api.doctorCare.connectStaff);
  const sendInstruction = useMutation(api.doctorCare.sendCareInstruction);
  const [staffId, setStaffId] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState("");
  const [donorId, setDonorId] = useState("");
  const [medicine, setMedicine] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const connect = async (event: React.FormEvent) => {
    event.preventDefault();
    setConnecting(true);
    try {
      const result = await connectStaff({ staffId: staffId.trim() });
      toast.success(
        result.alreadyConnected
          ? `${result.fullName} (${result.staffId}) is already connected`
          : `Connected with ${result.fullName} (${result.staffId})`,
      );
      setStaffId("");
      setSelectedStaff(result.staffId);
    } catch (error) {
      toast.error("Could not connect", { description: friendlyError(error) });
    } finally {
      setConnecting(false);
    }
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      await sendInstruction({
        staffId: selectedStaff,
        donorId: donorId.trim(),
        medicine: medicine.trim(),
        note: note.trim() || undefined,
      });
      toast.success("Medicine task sent", {
        description: `${selectedStaff} will see it in Staff duty and get a notification.`,
      });
      setMedicine("");
      setNote("");
    } catch (error) {
      toast.error("Could not send the task", { description: friendlyError(error) });
    } finally {
      setSending(false);
    }
  };

  const list = connected ?? [];

  return (
    <section className="mt-4 rounded-2xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 text-[14px] font-bold">
        <UserPlus className="size-4 text-primary" /> Connect nurse or ward boy
      </h2>
      <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
        Enter the staff ID (for example SUN-NUR-0001 or SUN-WRD-0001) of the active hospital. Only
        staff of the same hospital can connect with you.
      </p>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => void connect(event)}>
        <div className="min-w-[160px] flex-1 space-y-1.5">
          <Label htmlFor="connect-staff-id">Nurse / ward boy ID</Label>
          <Input
            id="connect-staff-id"
            className="uppercase"
            placeholder="SUN-NUR-0001"
            value={staffId}
            onChange={(event) => setStaffId(event.target.value.toUpperCase())}
          />
        </div>
        <Button
          type="submit"
          size="sm"
          variant="outline"
          className="h-9 gap-1.5 text-[11px]"
          disabled={connecting || !staffId.trim()}
        >
          {connecting ? <Loader2 className="size-3 animate-spin" /> : <UserPlus className="size-3" />}
          Connect
        </Button>
      </form>

      {list.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {list.map((row) => (
            <div
              key={row.connectionId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-[11.5px]"
            >
              <span>
                <span className="font-semibold">{row.fullName}</span> · {row.roleLabel}
              </span>
              <Badge variant="secondary" className="font-mono">
                {row.staffId}
              </Badge>
            </div>
          ))}
        </div>
      )}

      <form className="mt-4 space-y-2.5 border-t border-border pt-3" onSubmit={(event) => void send(event)}>
        <h3 className="flex items-center gap-2 text-[13px] font-bold">
          <Send className="size-3.5 text-primary" /> Ask staff to give medicine
        </h3>
        {list.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Connect with a nurse or ward boy first using their staff ID.
          </p>
        ) : (
          <>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="care-staff">Staff member</Label>
                <select
                  id="care-staff"
                  className="h-9 w-full rounded-lg border border-border bg-background px-2 text-[12px]"
                  value={selectedStaff}
                  onChange={(event) => setSelectedStaff(event.target.value)}
                >
                  <option value="">Choose connected staff</option>
                  {list.map((row) => (
                    <option key={row.staffId} value={row.staffId}>
                      {row.fullName} ({row.staffId})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="care-donor">Donor LifeLink ID</Label>
                <Input
                  id="care-donor"
                  className="uppercase"
                  placeholder="LL-D-0001"
                  value={donorId}
                  onChange={(event) => setDonorId(event.target.value.toUpperCase())}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="care-medicine">Medicine instruction</Label>
              <Input
                id="care-medicine"
                placeholder="Paracetamol 500 mg, 1 tablet after food"
                value={medicine}
                onChange={(event) => setMedicine(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="care-note">Note (optional)</Label>
              <Input
                id="care-note"
                placeholder="Give with warm water, check after 1 hour"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-8 gap-1.5 text-[11px]"
              disabled={sending || !selectedStaff || !donorId.trim() || !medicine.trim()}
            >
              {sending ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />}
              Send to staff
            </Button>
          </>
        )}
      </form>
    </section>
  );
}

/**
 * Doctor workspace. A doctor is added by a hospital, never at sign-up. The page
 * shows the doctor ID, lets a doctor who works at more than one hospital switch
 * between them, and lets the doctor prescribe medicine for a donor.
 */
const DOCTOR_FEATURES = [
  { key: "hospitals", label: "My Hospitals", icon: Hospital },
  { key: "care", label: "Care Team", icon: UserPlus },
  { key: "prescribe", label: "Prescribe", icon: Pill },
  { key: "issued", label: "Prescriptions", icon: ClipboardList },
  { key: "reports", label: "Lab Reports", icon: FlaskConical },
];

export default function DoctorDashboard() {
  const [activeFeature, setActiveFeature] = useState("hospitals");
  const data = useQuery(api.doctors.myDoctors);
  const receipts = useQuery(api.pharmacy.myIssuedReceipts);
  const switchHospital = useMutation(api.doctors.switchHospital);
  const issueReceipt = useMutation(api.pharmacy.issueReceipt);
  const [busy, setBusy] = useState<string | null>(null);
  const [donorId, setDonorId] = useState("");
  const [medicines, setMedicines] = useState<MedicineRow[]>([emptyMedicine()]);
  const [prescribeBusy, setPrescribeBusy] = useState(false);
  const [labDonorId, setLabDonorId] = useState("");
  const labLookup = useQuery(
    api.hospitalDepartments.labReportsForDoctor,
    labDonorId.trim().length >= 3 ? { donorId: labDonorId.trim() } : "skip",
  );

  const choose = async (doctorProfileId: string, hospitalName: string) => {
    setBusy(doctorProfileId);
    try {
      await switchHospital({
        doctorProfileId: doctorProfileId as Parameters<typeof switchHospital>[0]["doctorProfileId"],
      });
      toast.success(`Now working at ${hospitalName}`);
    } catch (error) {
      toast.error("Could not switch hospital", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const prescribe = async () => {
    if (!donorId.trim()) return;
    const items = medicines
      .filter((m) => m.name.trim() && m.dose.trim() && m.quantity.trim())
      .map((m) => ({
        name: m.name.trim(),
        dose: m.dose.trim(),
        quantity: m.quantity.trim(),
        instructions: m.instructions.trim() || undefined,
      }));
    if (items.length === 0) {
      toast.error("Add at least one medicine with name, dose and quantity");
      return;
    }
    setPrescribeBusy(true);
    try {
      const result = await issueReceipt({ donorId: donorId.trim(), items });
      toast.success("Prescription sent", {
        description: `${result.items} medicine(s) sent for ${donorId.trim()}. The pharmacy can open it by this member ID.`,
      });
      setMedicines([emptyMedicine()]);
    } catch (error) {
      toast.error("Could not send the prescription", { description: friendlyError(error) });
    } finally {
      setPrescribeBusy(false);
    }
  };

  const jump = (key: string) => {
    setActiveFeature(key);
    document.getElementById(`doctor-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <RoleDashboardFrame
      roleLabel="Doctor"
      roleKey={data?.activeDoctorId}
      title="Doctor workspace"
      items={DOCTOR_FEATURES}
      active={activeFeature}
      onSelect={jump}
    >
      <div className="space-y-4">
        {data === undefined ? (
          <div className="mt-6 flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading your hospitals…
          </div>
        ) : data.hospitals.length === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
            No hospital has added you as a doctor yet.
          </p>
        ) : (
          <div id="doctor-hospitals" className="scroll-mt-4 space-y-4">
            <section className="rounded-2xl border border-border bg-card p-5">
              <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                Your doctor ID
              </p>
              <p className="mt-1 flex items-center gap-2 font-mono text-[20px] font-bold">
                <Stethoscope className="size-4 text-primary" /> {data.activeDoctorId}
              </p>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-bold">
                <Hospital className="size-4 text-primary" /> Your hospitals
              </h2>
              <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
                Switch to the hospital you are working in now. Prescriptions use the active hospital.
              </p>
              <div className="mt-3 space-y-2">
                {data.hospitals.map((row) => (
                  <div
                    key={row._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3"
                  >
                    <div>
                      <p className="text-[12.5px] font-semibold">{row.hospitalName}</p>
                      <p className="font-mono text-[10.5px] text-muted-foreground">{row.doctorId}</p>
                    </div>
                    {row.active ? (
                      <Badge variant="secondary">Working here now</Badge>
                    ) : (
                      <button
                        type="button"
                        disabled={busy != null}
                        onClick={() => void choose(row._id, row.hospitalName)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:bg-muted disabled:opacity-60"
                      >
                        {busy === row._id && <Loader2 className="size-3 animate-spin" />}
                        Switch to this hospital
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <div id="doctor-care" className="scroll-mt-4">
              <DoctorStaffCare />
            </div>

            <section id="doctor-prescribe" className="scroll-mt-4 rounded-2xl border border-border bg-card p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-bold">
                <Pill className="size-4 text-primary" /> Prescribe medicine
              </h2>
              <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
                Enter the donor's LifeLink ID and the medicine list. The pharmacy opens the
                prescription by that member ID and sees only this list.
              </p>
              <div className="mt-3 space-y-1.5 sm:max-w-xs">
                <Label htmlFor="prescribe-donor-id">Donor LifeLink ID</Label>
                <Input
                  id="prescribe-donor-id"
                  className="uppercase"
                  placeholder="LL-D-0001"
                  value={donorId}
                  onChange={(event) => setDonorId(event.target.value.toUpperCase())}
                />
              </div>
              <div className="mt-3 space-y-2">
                {medicines.map((medicine, index) => (
                  <div key={index} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_0.8fr_0.7fr_1.4fr]">
                    <Input
                      className="col-span-2 sm:col-span-1"
                      placeholder="Medicine"
                      value={medicine.name}
                      onChange={(event) =>
                        setMedicines((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, name: event.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Input
                      placeholder="Dose"
                      value={medicine.dose}
                      onChange={(event) =>
                        setMedicines((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, dose: event.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Input
                      placeholder="Qty"
                      value={medicine.quantity}
                      onChange={(event) =>
                        setMedicines((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, quantity: event.target.value } : row,
                          ),
                        )
                      }
                    />
                    <Input
                      className="col-span-2 sm:col-span-1"
                      placeholder="Instructions"
                      value={medicine.instructions}
                      onChange={(event) =>
                        setMedicines((rows) =>
                          rows.map((row, i) =>
                            i === index ? { ...row, instructions: event.target.value } : row,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-[11px]"
                  disabled={medicines.length >= 6}
                  onClick={() => setMedicines((rows) => [...rows, emptyMedicine()])}
                >
                  <Plus className="mr-1 size-3" /> Add medicine
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 gap-1.5 text-[11px]"
                  disabled={prescribeBusy || !donorId.trim()}
                  onClick={() => void prescribe()}
                >
                  {prescribeBusy ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="size-3" />
                  )}
                  Send prescription
                </Button>
              </div>
            </section>
          </div>
        )}

        <section id="doctor-issued" className="scroll-mt-4 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-[14px] font-bold">Prescriptions you issued</h2>
          {receipts === undefined ? (
            <p className="mt-3 flex items-center gap-2 text-[11.5px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading prescriptions…
            </p>
          ) : receipts.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-border px-3 py-5 text-center text-[11.5px] text-muted-foreground">
              No prescription issued yet.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {receipts.map((receipt) => (
                <div key={receipt._id} className="rounded-xl border border-border bg-background p-3 text-[11.5px]">
                  <p className="font-semibold">
                    {receipt.donorId} · {receipt.doctorId ?? "—"}
                  </p>
                  <p className="text-muted-foreground">
                    {receipt.hospitalName}
                    {receipt.hospitalCity ? ` · ${receipt.hospitalCity}` : ""} ·{" "}
                    {formatDateTime(receipt.createdAt)} · {receipt.items.length} medicine(s)
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section id="doctor-reports" className="scroll-mt-4 rounded-2xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 text-[14px] font-bold">
            <FlaskConical className="size-4 text-primary" /> Laboratory reports by member ID
          </h2>
          <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
            Enter the donor's LifeLink ID to see laboratory reports saved for your active
            hospital. Reports are returned only when you provide the member ID.
          </p>
          <div className="mt-3 max-w-xs space-y-1.5">
            <Label htmlFor="doctor-lab-donor-id">Donor LifeLink ID</Label>
            <Input
              id="doctor-lab-donor-id"
              className="uppercase font-mono"
              placeholder="LL-D-0001"
              value={labDonorId}
              onChange={(event) => setLabDonorId(event.target.value.toUpperCase())}
            />
          </div>
          <div className="mt-3">
            {labDonorId.trim().length < 3 ? (
              <p className="text-[11px] text-muted-foreground">
                Type a member ID to look up reports.
              </p>
            ) : labLookup === undefined ? (
              <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Loading reports…
              </div>
            ) : !labLookup.found ? (
              <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                No laboratory report for that member ID at your hospital.
              </p>
            ) : (
              <div className="space-y-2">
                {labLookup.donor && (
                  <div className="rounded-xl border border-border bg-background px-3 py-2 text-[11.5px]">
                    <p className="font-semibold">
                      {labLookup.donor.fullName} · {labLookup.donor.donorId}
                    </p>
                    <p className="text-[10.5px] text-muted-foreground">
                      {labLookup.donor.bloodGroup ? `Blood group ${labLookup.donor.bloodGroup} · ` : ""}
                      {labLookup.donor.gender ? `${labLookup.donor.gender} · ` : ""}
                      {labLookup.donor.dateOfBirth ? `DOB ${labLookup.donor.dateOfBirth}` : ""}
                    </p>
                  </div>
                )}
                {labLookup.reports.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-[11.5px] text-muted-foreground">
                    No laboratory report for this donor at {labLookup.hospitalName ?? "your hospital"} yet.
                  </p>
                ) : (
                  labLookup.reports.map((report) => (
                    <div key={report._id} className="rounded-xl border border-border bg-background p-3 text-[11.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">{report.testName}</span>
                        <Badge variant="secondary">{report.reportDate}</Badge>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{report.summary}</p>
                      {report.resultStatus && (
                        <p className="mt-1 text-[10.5px] text-muted-foreground">Status: {report.resultStatus}</p>
                      )}
                      {report.fileUrl && (
                        <a href={report.fileUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[10.5px] font-semibold text-primary underline">
                          Open {report.fileName ?? "report file"}
                        </a>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>

      </div>
    </RoleDashboardFrame>
  );
}
