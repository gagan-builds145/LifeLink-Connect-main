import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { CalendarDays, Check, Loader2, Trash2, UserCheck, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminCard } from "./shared";
import { istToday } from "./sharedUtils";

type Board = NonNullable<FunctionReturnType<typeof api.hospitalOps.receptionBoard>>;
type DoctorBoard = Board["doctors"][number];
type AppointmentRow = DoctorBoard["appointments"][number];

function AppointmentLine({
  appointment,
  date,
}: {
  appointment: AppointmentRow;
  date: string;
}) {
  const reschedule = useMutation(api.hospitalOps.rescheduleDoctorAppointment);
  const removeAppointment = useMutation(api.hospitalOps.deleteDoctorAppointment);
  const [time, setTime] = useState(appointment.time);
  const [busy, setBusy] = useState<"move" | "delete" | null>(null);

  const move = async () => {
    setBusy("move");
    try {
      await reschedule({ appointmentId: appointment._id, date, time });
      toast.success(`${appointment.patientName} moved to ${time}`);
    } catch (error) {
      toast.error("Could not move the appointment", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    try {
      await removeAppointment({ appointmentId: appointment._id });
      toast.success("Appointment deleted");
    } catch (error) {
      toast.error("Could not delete the appointment", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-background px-2.5 py-2 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">
            {appointment.time} · {appointment.patientName}
            {appointment.donorId ? ` · ${appointment.donorId}` : ""}
          </p>
          <p className="text-muted-foreground">
            {appointment.phone ? `${appointment.phone} · ` : ""}
            {appointment.reason ?? "No reason given"}
          </p>
        </div>
        {appointment.status === "booked" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              type="time"
              className="h-8 w-[112px] text-[11px]"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              aria-label="New appointment time"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-[10.5px]"
              disabled={busy != null || !time}
              onClick={() => void move()}
            >
              {busy === "move" && <Loader2 className="mr-1 size-3 animate-spin" />}
              Move time
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-[10.5px] text-destructive"
              disabled={busy != null}
              onClick={() => void remove()}
            >
              {busy === "delete" ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Trash2 className="size-3" />
              )}
              Delete
            </Button>
          </div>
        ) : (
          <Badge variant="secondary">Cancelled</Badge>
        )}
      </div>
    </div>
  );
}

function DoctorReceptionCard({ doctor, date }: { doctor: DoctorBoard; date: string }) {
  const saveSchedule = useMutation(api.hospitalOps.saveDoctorSchedule);
  const createAppointment = useMutation(api.hospitalOps.createDoctorAppointment);
  const [start, setStart] = useState(doctor.schedule?.startTime ?? "09:00");
  const [end, setEnd] = useState(doctor.schedule?.endTime ?? "17:00");
  const [slot, setSlot] = useState(String(doctor.schedule?.slotMinutes ?? 15));
  const [saving, setSaving] = useState(false);
  const [patientName, setPatientName] = useState("");
  const [donorId, setDonorId] = useState("");
  const [phone, setPhone] = useState("");
  const [time, setTime] = useState("");
  const [adding, setAdding] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const result = await saveSchedule({
        doctorProfileId: doctor.doctorProfileId,
        date,
        startTime: start,
        endTime: end,
        slotMinutes: Number(slot),
      });
      toast.success(
        `Schedule saved for ${doctor.fullName}: ${result.available} of ${result.capacity} slots free`,
      );
    } catch (error) {
      toast.error("Could not save the schedule", { description: friendlyError(error) });
    } finally {
      setSaving(false);
    }
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setAdding(true);
    try {
      await createAppointment({
        doctorProfileId: doctor.doctorProfileId,
        date,
        time,
        patientName: patientName.trim(),
        donorId: donorId.trim() || undefined,
        phone: phone.trim() || undefined,
      });
      toast.success(`Appointment booked for ${patientName.trim()} at ${time}`);
      setPatientName("");
      setDonorId("");
      setPhone("");
      setTime("");
    } catch (error) {
      toast.error("Could not create the appointment", { description: friendlyError(error) });
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-background p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[12.5px] font-semibold">{doctor.fullName}</p>
          <p className="font-mono text-[10.5px] text-muted-foreground">
            {doctor.doctorId}
            {doctor.specialty ? ` · ${doctor.specialty}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="secondary">{doctor.capacity} slots</Badge>
          <Badge variant="outline">{doctor.booked} booked</Badge>
          <Badge variant={doctor.available > 0 ? "default" : "outline"}>
            {doctor.available} available
          </Badge>
        </div>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor={`start-${doctor.doctorProfileId}`} className="text-[10px]">
            Start time
          </Label>
          <Input
            id={`start-${doctor.doctorProfileId}`}
            type="time"
            className="h-8 text-[11px]"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`end-${doctor.doctorProfileId}`} className="text-[10px]">
            End time
          </Label>
          <Input
            id={`end-${doctor.doctorProfileId}`}
            type="time"
            className="h-8 text-[11px]"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`slot-${doctor.doctorProfileId}`} className="text-[10px]">
            Slot (minutes)
          </Label>
          <Input
            id={`slot-${doctor.doctorProfileId}`}
            type="number"
            min={5}
            max={240}
            className="h-8 text-[11px]"
            value={slot}
            onChange={(event) => setSlot(event.target.value)}
          />
        </div>
        <div className="flex items-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 w-full text-[11px]"
            disabled={saving}
            onClick={() => void save()}
          >
            {saving && <Loader2 className="mr-1 size-3 animate-spin" />}
            Save schedule
          </Button>
        </div>
      </div>

      {doctor.schedule ? (
        <div className="mt-3 space-y-1.5">
          {doctor.appointments.filter((row) => row.status === "booked").length === 0 ? (
            <p className="text-[10.5px] text-muted-foreground">
              No appointments booked for this doctor on this date.
            </p>
          ) : (
            doctor.appointments
              .filter((row) => row.status === "booked")
              .map((row) => <AppointmentLine key={row._id} appointment={row} date={date} />)
          )}
          <form
            className="mt-2 grid gap-2 rounded-lg border border-dashed border-border p-2.5 sm:grid-cols-2 lg:grid-cols-5"
            onSubmit={(event) => void add(event)}
          >
            <Input
              className="h-8 text-[11px]"
              placeholder="Patient name"
              value={patientName}
              onChange={(event) => setPatientName(event.target.value)}
            />
            <Input
              className="h-8 text-[11px] uppercase"
              placeholder="Member ID (optional)"
              value={donorId}
              onChange={(event) => setDonorId(event.target.value.toUpperCase())}
            />
            <Input
              className="h-8 text-[11px]"
              placeholder="Phone (optional)"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
            <Input
              type="time"
              className="h-8 text-[11px]"
              aria-label="Appointment time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
            <Button
              type="submit"
              size="sm"
              className="h-8 text-[11px]"
              disabled={adding || !patientName.trim() || !time}
            >
              {adding && <Loader2 className="mr-1 size-3 animate-spin" />}
              Add appointment
            </Button>
          </form>
        </div>
      ) : (
        <p className="mt-2 text-[10.5px] text-muted-foreground">
          Set the doctor&apos;s hours for this date to open appointment slots.
        </p>
      )}
    </div>
  );
}

export function AdminReceptionSection() {
  const [date, setDate] = useState(istToday());
  const board = useQuery(api.hospitalOps.receptionBoard, { date });
  const setAttendance = useMutation(api.hospitalOps.setStaffAttendance);
  const [busyStaff, setBusyStaff] = useState<string | null>(null);

  const toggle = async (staffProfileId: string, fullName: string, next: boolean) => {
    setBusyStaff(staffProfileId);
    try {
      await setAttendance({
        staffProfileId: staffProfileId as Parameters<typeof setAttendance>[0]["staffProfileId"],
        date,
        present: next,
      });
      toast.success(`${fullName} marked ${next ? "present" : "absent"} for ${date}`);
    } catch (error) {
      toast.error("Could not mark attendance", { description: friendlyError(error) });
    } finally {
      setBusyStaff(null);
    }
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title="Reception desk"
        description="Manage doctor appointments, see who is present today and view admitted patients with their rooms."
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="reception-date">Date</Label>
            <Input
              id="reception-date"
              type="date"
              className="h-9 w-[160px] text-[12px]"
              value={date}
              onChange={(event) => setDate(event.target.value || istToday())}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Appointments, schedules and attendance are for this date.
          </p>
        </div>
      </AdminCard>

      {board === undefined ? (
        <div className="flex items-center gap-2 py-8 text-[12px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading reception desk…
        </div>
      ) : (
        <>
          <AdminCard
            title={`Doctor appointments (${board.doctors.length} doctors)`}
            description="Available slots = schedule slots minus booked appointments. You can change the time or delete any appointment."
          >
            <div className="space-y-3">
              {board.doctors.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[11.5px] text-muted-foreground">
                  No doctors added yet. Add them in Doctors & staff.
                </p>
              ) : (
                board.doctors.map((doctor) => (
                  <DoctorReceptionCard key={doctor.doctorProfileId} doctor={doctor} date={date} />
                ))
              )}
            </div>
          </AdminCard>

          <div className="grid gap-4 lg:grid-cols-2">
            <AdminCard
              title={`Staff present (${board.staff.filter((row) => row.present).length}/${board.staff.length})`}
              description="Doctors, nurses, ward boys, housekeeping, ambulance and other staff."
            >
              <div className="space-y-1.5">
                {board.staff.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No staff added yet.</p>
                ) : (
                  board.staff.map((member) => (
                    <div
                      key={member.staffProfileId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex size-6 items-center justify-center rounded-full ${
                            member.present
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {member.present ? <Check className="size-3" /> : <X className="size-3" />}
                        </span>
                        <div>
                          <p className="font-semibold">{member.fullName}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {member.roleLabel} · {member.staffId}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-[10.5px]"
                        disabled={busyStaff === member.staffProfileId}
                        onClick={() =>
                          void toggle(member.staffProfileId, member.fullName, !member.present)
                        }
                      >
                        {busyStaff === member.staffProfileId ? (
                          <Loader2 className="mr-1 size-3 animate-spin" />
                        ) : (
                          <UserCheck className="mr-1 size-3" />
                        )}
                        {member.present ? "Mark absent" : "Mark present"}
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </AdminCard>

            <AdminCard
              title={`Admitted patients (${board.admittedPatients.length})`}
              description="Name, room, disease, doctor and contact details."
            >
              <div className="space-y-2">
                {board.admittedPatients.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No patients are admitted now.</p>
                ) : (
                  board.admittedPatients.map((patient) => (
                    <div
                      key={patient._id}
                      className="rounded-lg border border-border bg-background p-2.5 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">
                          {patient.patientName}{" "}
                          <span className="font-normal text-muted-foreground">
                            ({patient.donorId})
                          </span>
                        </p>
                        <Badge variant="outline">
                          Room {patient.roomNumber}
                          {patient.ward ? ` · ${patient.ward}` : ""}
                        </Badge>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {patient.disease} · {patient.bloodGroup}
                        {patient.gender ? ` · ${patient.gender}` : ""}
                        {patient.doctorName ? ` · Dr ${patient.doctorName}` : ""}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {patient.phone}
                        {patient.email ? ` · ${patient.email}` : ""} · admitted{" "}
                        {formatDateTime(patient.admittedAt)}
                      </p>
                      <p className="mt-0.5 text-muted-foreground">
                        {patient.address}, {patient.city}
                        {patient.hasInsurance
                          ? ` · Insurance${patient.insurerName ? `: ${patient.insurerName}` : ""}`
                          : " · No insurance"}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </AdminCard>
          </div>
        </>
      )}
      <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
        <CalendarDays className="size-3" /> Reception changes apply to this hospital only.
      </p>
    </div>
  );
}
