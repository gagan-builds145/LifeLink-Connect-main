import { api } from "@/convex/_generated/api";
import { PhotoUpload } from "@/components/lifelink/PhotoUpload";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { Loader2, Save, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminCard } from "./shared";
import { selectClass } from "./sharedUtils";

type StaffRow = NonNullable<FunctionReturnType<typeof api.doctors.hospitalDoctors>>[number];
type EmployeeTypeRow = NonNullable<
  FunctionReturnType<typeof api.hospitalAdmin.listEmployeeTypes>
>[number];

const ROLE_OPTIONS = [
  { value: "doctor", label: "Doctor" },
  { value: "nurse", label: "Nurse" },
  { value: "administrative", label: "Administrative staff" },
  { value: "technical", label: "Technical & support staff" },
  { value: "common", label: "Common staff" },
  { value: "ward_boy", label: "Ward boy" },
  { value: "housekeeping", label: "Housekeeping" },
  { value: "ambulance", label: "Ambulance staff" },
  { value: "other", label: "Other (custom type)" },
] as const;

type StaffRole = (typeof ROLE_OPTIONS)[number]["value"];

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

function roleLabelOf(staff: StaffRow, types: EmployeeTypeRow[]) {
  const role = staff.staffRole ?? "doctor";
  if (role === "other") {
    const type = types.find((row) => row.key === staff.employeeTypeKey);
    return type?.name ?? "Staff";
  }
  return ROLE_LABELS[role] ?? role;
}

function StaffCard({ staff, types }: { staff: StaffRow; types: EmployeeTypeRow[] }) {
  const updateStaff = useMutation(api.hospitalStaff.updateStaffProfile);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const role = staff.staffRole ?? "doctor";
  const roleLabel = roleLabelOf(staff, types);
  const [phone, setPhone] = useState(staff.phone ?? "");
  const [dob, setDob] = useState(staff.dateOfBirth ?? "");
  const [experience, setExperience] = useState(
    staff.experienceYears != null ? String(staff.experienceYears) : "",
  );
  const [operations, setOperations] = useState(
    staff.operationsCount != null ? String(staff.operationsCount) : "",
  );
  const [specialty, setSpecialty] = useState(staff.specialty ?? "");
  const [achievements, setAchievements] = useState(staff.achievements ?? "");
  const [annualSalary, setAnnualSalary] = useState(
    staff.annualSalary != null ? String(staff.annualSalary) : "",
  );
  const [typeKey, setTypeKey] = useState(
    staff.employeeTypeKey ?? (role === "other" ? "" : role),
  );
  const needsRegistration = role === "doctor" || role === "nurse";
  const [registrationNumber, setRegistrationNumber] = useState(
    staff.registrationNumber ?? "",
  );

  const save = async () => {
    setBusy(true);
    try {
      await updateStaff({
        doctorProfileId: staff._id,
        ...(needsRegistration ? { registrationNumber: registrationNumber.trim() } : {}),
        phone: phone.trim(),
        dateOfBirth: dob.trim(),
        experienceYears: experience.trim() === "" ? undefined : Number(experience),
        operationsCount: operations.trim() === "" ? undefined : Number(operations),
        specialty: specialty.trim(),
        achievements: achievements.trim(),
        annualSalary: annualSalary.trim() === "" ? 0 : Number(annualSalary),
        employeeTypeKey: typeKey,
      });
      toast.success(`Details saved for ${staff.fullName}`);
      setOpen(false);
    } catch (error) {
      toast.error("Could not save staff details", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-background p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary">
            {staff.photoUrl ? (
              <img src={staff.photoUrl} alt={`${staff.fullName} photo`} className="size-full object-cover" />
            ) : (
              <Users className="size-4" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold">{staff.fullName}</p>
            <p className="text-[10.5px] text-muted-foreground">
              {staff.email} · donor {staff.donorId} · added {formatDateTime(staff.createdAt)}
            </p>
            <p className="mt-0.5 text-[10.5px] text-muted-foreground">
              {staff.specialty ? `${staff.specialty} · ` : ""}
              {staff.phone ? `${staff.phone} · ` : ""}
              {staff.dateOfBirth ? `DOB ${staff.dateOfBirth} · ` : ""}
              {staff.experienceYears != null ? `${staff.experienceYears} yr exp · ` : ""}
              {role === "doctor" && staff.operationsCount != null
                ? `${staff.operationsCount} operations · `
                : ""}
              {staff.annualSalary != null ? `₹${staff.annualSalary.toLocaleString("en-IN")}/yr` : "Salary not set"}
            </p>
            {[
              staff.qualification,
              staff.designation,
              staff.jobRole,
              staff.staffCategory,
              staff.department,
              staff.registrationNumber ? `Reg. ${staff.registrationNumber}` : null,
              staff.consultationTimings,
              staff.shiftTimings,
              staff.joiningDate ? `Joined ${staff.joiningDate}` : null,
              staff.availabilityStatus,
              staff.shift,
              staff.attendanceStatus,
              staff.leaveStatus,
              staff.gender,
            ].some(Boolean) && (
              <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
                {[
                  staff.qualification,
                  staff.designation,
                  staff.jobRole,
                  staff.staffCategory,
                  staff.department,
                  staff.registrationNumber ? `Reg. ${staff.registrationNumber}` : null,
                  staff.consultationTimings,
                  staff.shiftTimings,
                  staff.joiningDate ? `Joined ${staff.joiningDate}` : null,
                  staff.availabilityStatus,
                  staff.shift,
                  staff.attendanceStatus,
                  staff.leaveStatus,
                  staff.gender,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{roleLabel}</Badge>
          {needsRegistration && (
            <Badge
              variant={staff.verificationStatus === "approved" ? "secondary" : "outline"}
              className="capitalize"
            >
              {staff.verificationStatus ?? "approved"}
            </Badge>
          )}
          <Badge variant="secondary" className="font-mono">
            {staff.doctorId}
          </Badge>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-[11px]"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Close" : "Edit full profile"}
          </Button>
        </div>
      </div>

      <PhotoUpload
        kind="doctor"
        doctorProfileId={staff._id}
        currentUrl={staff.photoUrl}
        name={staff.fullName}
        label="Upload profile photo"
        compact
        className="mt-1.5"
      />

      {open && (
        <div className="mt-3 space-y-3 border-t border-border pt-3">
          <div className="grid gap-3 sm:grid-cols-3">
            {needsRegistration && (
              <div className="space-y-1.5">
                <Label htmlFor={`reg-${staff._id}`}>
                  {role === "doctor" ? "MCR registration number" : "KSNC registration number"}
                </Label>
                <Input
                  id={`reg-${staff._id}`}
                  className="font-mono uppercase"
                  value={registrationNumber}
                  onChange={(event) => setRegistrationNumber(event.target.value.toUpperCase())}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`phone-${staff._id}`}>Phone number</Label>
              <Input
                id={`phone-${staff._id}`}
                placeholder="+91 98765 43210"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`dob-${staff._id}`}>Date of birth</Label>
              <Input
                id={`dob-${staff._id}`}
                type="date"
                value={dob}
                onChange={(event) => setDob(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`salary-${staff._id}`}>Annual salary (₹)</Label>
              <Input
                id={`salary-${staff._id}`}
                type="number"
                min={0}
                inputMode="numeric"
                value={annualSalary}
                onChange={(event) => setAnnualSalary(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`exp-${staff._id}`}>Years of experience</Label>
              <Input
                id={`exp-${staff._id}`}
                type="number"
                min={0}
                max={80}
                value={experience}
                onChange={(event) => setExperience(event.target.value)}
              />
            </div>
            {role === "doctor" && (
              <div className="space-y-1.5">
                <Label htmlFor={`ops-${staff._id}`}>Operations performed</Label>
                <Input
                  id={`ops-${staff._id}`}
                  type="number"
                  min={0}
                  max={100000}
                  value={operations}
                  onChange={(event) => setOperations(event.target.value)}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`type-${staff._id}`}>Employee type (salary rules)</Label>
              <select
                id={`type-${staff._id}`}
                className={selectClass}
                value={typeKey}
                onChange={(event) => setTypeKey(event.target.value)}
              >
                <option value="">Use role default</option>
                {types.map((type) => (
                  <option key={type.key} value={type.key}>
                    {type.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`spec-${staff._id}`}>
                {role === "doctor" ? "Doctor type / specialty" : "Role / duty"}
              </Label>
              <Input
                id={`spec-${staff._id}`}
                placeholder={role === "doctor" ? "Specialist, Duty doctor…" : "Emergency ward, night shift…"}
                value={specialty}
                onChange={(event) => setSpecialty(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ach-${staff._id}`}>Achievements / notes</Label>
              <Textarea
                id={`ach-${staff._id}`}
                rows={2}
                value={achievements}
                onChange={(event) => setAchievements(event.target.value)}
              />
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-[11px]"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
            Save staff details
          </Button>
        </div>
      )}
    </div>
  );
}

export function AdminStaffSection() {
  const staff = useQuery(api.doctors.hospitalDoctors);
  const types = useQuery(api.hospitalAdmin.listEmployeeTypes);
  const addDoctor = useMutation(api.doctors.addDoctor);
  const [email, setEmail] = useState("");
  const [donorId, setDonorId] = useState("");
  const [staffRole, setStaffRole] = useState<StaffRole>("doctor");
  const [customKey, setCustomKey] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [busy, setBusy] = useState(false);

  const typeList = types ?? [];
  const customTypes = typeList.filter((type) => !type.isBuiltIn);
  const selectedCustom = customTypes.find((type) => type.key === customKey);
  const label =
    staffRole === "other"
      ? (selectedCustom?.name ?? "Staff")
      : (ROLE_LABELS[staffRole] ?? staffRole);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (staffRole === "other" && !customKey) {
      toast.error("Choose a custom employee type. Create one in Salary & payroll first.");
      return;
    }
    const needsRegistration = staffRole === "doctor" || staffRole === "nurse";
    if (needsRegistration && !registrationNumber.trim()) {
      toast.error(
        staffRole === "doctor"
          ? "Enter the doctor's MCR registration number."
          : "Enter the nurse's KSNC registration number.",
      );
      return;
    }
    setBusy(true);
    try {
      const result = await addDoctor({
        email: email.trim(),
        donorId: donorId.trim(),
        staffRole,
        ...(needsRegistration ? { registrationNumber: registrationNumber.trim() } : {}),
        employeeTypeKey: staffRole === "other" ? customKey : staffRole,
      });
      toast.success(
        result.alreadyAdded
          ? `${label} ID ${result.doctorId} is already at this hospital`
          : `${label} added with ID ${result.doctorId}`,
        {
          description: needsRegistration
            ? "Pending LifeLink administrator verification of the registration number."
            : `${label} can open Staff duty to see medicine tasks from doctors.`,
        },
      );
      setEmail("");
      setDonorId("");
      setRegistrationNumber("");
    } catch (error) {
      toast.error("Could not add the staff member", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  const doctorsOnly = (staff ?? []).filter((row) => (row.staffRole ?? "doctor") === "doctor");

  return (
    <div className="space-y-4">
      <AdminCard
        title="Add doctors and staff"
        description="Only the hospital admin can create doctor and staff IDs. Add an existing LifeLink account by email and member ID. Donors never see nurses, ward boys, housekeeping or ambulance staff."
      >
        <form onSubmit={(event) => void submit(event)}>
          <Label>Staff type</Label>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Staff type">
            {ROLE_OPTIONS.map((role) => (
              <button
                key={role.value}
                type="button"
                aria-pressed={staffRole === role.value}
                onClick={() => setStaffRole(role.value)}
                className={
                  staffRole === role.value
                    ? "rounded-lg border border-primary bg-primary px-3 py-1.5 text-[11.5px] font-semibold text-primary-foreground"
                    : "rounded-lg border border-border bg-background px-3 py-1.5 text-[11.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                }
              >
                {role.label}
              </button>
            ))}
          </div>
          {staffRole === "other" && (
            <div className="mt-3 max-w-xs space-y-1.5">
              <Label htmlFor="custom-staff-type">Custom employee type</Label>
              <select
                id="custom-staff-type"
                className={selectClass}
                value={customKey}
                onChange={(event) => setCustomKey(event.target.value)}
              >
                <option value="">Choose a custom type</option>
                {customTypes.map((type) => (
                  <option key={type.key} value={type.key}>
                    {type.name}
                  </option>
                ))}
              </select>
              {customTypes.length === 0 && (
                <p className="text-[10.5px] text-muted-foreground">
                  No custom types yet. Create one in the Salary & payroll tab.
                </p>
              )}
            </div>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(staffRole === "doctor" || staffRole === "nurse") && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="staff-registration">
                  {staffRole === "doctor" ? "MCR registration number" : "KSNC registration number"}
                </Label>
                <Input
                  id="staff-registration"
                  className="font-mono uppercase"
                  placeholder={staffRole === "doctor" ? "e.g. MCR-KA-44821" : "e.g. KSNC-77120"}
                  value={registrationNumber}
                  onChange={(event) => setRegistrationNumber(event.target.value.toUpperCase())}
                />
                <p className="text-[10px] text-muted-foreground">
                  Required. A LifeLink administrator verifies it before the workspace is enabled.
                </p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="staff-email">{label}&apos;s email</Label>
              <Input
                id="staff-email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="staff-donor-id">{label}&apos;s member ID</Label>
              <Input
                id="staff-donor-id"
                className="uppercase"
                placeholder="LL-D-0001"
                value={donorId}
                onChange={(event) => setDonorId(event.target.value.toUpperCase())}
              />
            </div>
          </div>
          <Button
            type="submit"
            size="sm"
            className="mt-3 gap-1.5"
            disabled={
              busy ||
              !email.trim() ||
              !donorId.trim() ||
              ((staffRole === "doctor" || staffRole === "nurse") && !registrationNumber.trim())
            }
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
            Add {label.toLowerCase()} and create ID
          </Button>
        </form>
      </AdminCard>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {ROLE_OPTIONS.filter((role) => role.value !== "other").map((role) => {
          const count = (staff ?? []).filter((row) => (row.staffRole ?? "doctor") === role.value).length;
          return (
            <div key={role.value} className="rounded-xl border border-border bg-card px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {role.label}
              </p>
              <p className="font-display text-[20px] font-extrabold">{count}</p>
            </div>
          );
        })}
      </div>

      <AdminCard
        title={`Doctors and staff (${(staff ?? []).length})`}
        description="Profile picture, date of birth, experience, operations, salary, phone number, member ID and staff ID. Use Edit full profile to update them."
      >
        <div className="space-y-2">
          {staff === undefined ? (
            <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading staff…
            </div>
          ) : staff.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
              No doctor or staff member has been added yet.
            </p>
          ) : (
            staff.map((row) => <StaffCard key={row._id} staff={row} types={typeList} />)
          )}
        </div>
        {doctorsOnly.length > 0 && (
          <p className="mt-3 text-[10.5px] text-muted-foreground">
            {doctorsOnly.length} doctor(s) can be shown to donors. Control who donors see in the
            Beds & donor view tab.
          </p>
        )}
      </AdminCard>
    </div>
  );
}
