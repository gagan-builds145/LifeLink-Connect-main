import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  EMPLOYMENT_TYPES,
  PAYMENT_FREQUENCIES,
  formatMoney,
  getStaffCategory,
  isValidDonorId,
  isValidEmail,
  isValidExperienceYears,
  missingStaffFields,
  salarySummary,
  validateSalary,
  type EmploymentType,
  type PaymentFrequency,
  type SalaryDraft,
  type StaffDraft,
} from "@/lib/hospitalOnboarding";
import { cn } from "@/lib/utils";
import { AlertTriangle, Link2, ShieldCheck, Wallet } from "lucide-react";
import { useState } from "react";
import { FormError } from "./OnboardingShell";

function FieldLabel({
  htmlFor,
  children,
  required,
  hint,
}: {
  htmlFor: string;
  children: React.ReactNode;
  required?: boolean;
  hint?: string;
}) {
  return (
    <div className="mb-1.5">
      <Label htmlFor={htmlFor} className="text-[11px] font-semibold">
        {children}
        {required ? <span className="ml-0.5 text-destructive">*</span> : null}
      </Label>
      {hint ? <p className="mt-0.5 text-[9.5px] leading-4 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function StaffFormDialog({
  initial,
  isEditing,
  onClose,
  onSave,
}: {
  initial: StaffDraft;
  isEditing: boolean;
  onClose: () => void;
  onSave: (staff: StaffDraft, asDraft: boolean) => void;
}) {
  const category = initial.category;
  const meta = getStaffCategory(category);
  const [value, setValue] = useState<StaffDraft>(initial);
  const [errors, setErrors] = useState<string[]>([]);
  const summary = salarySummary(value.salary);
  const salaryCheck = validateSalary(value.salary);

  const set = <K extends keyof StaffDraft>(key: K, next: StaffDraft[K]) => {
    setValue((prev) => ({ ...prev, [key]: next }));
  };
  const setSalary = <K extends keyof SalaryDraft>(key: K, next: SalaryDraft[K]) => {
    setValue((prev) => ({ ...prev, salary: { ...prev.salary, [key]: next } }));
  };

  const submit = (asDraft: boolean) => {
    const missing = missingStaffFields(value);
    if (!asDraft && missing.length > 0) {
      setErrors(missing);
      return;
    }
    setErrors([]);
    onSave(value, asDraft);
  };

  return (
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl gap-0 overflow-y-auto p-0">
        <DialogHeader className="sticky top-0 z-10 border-b border-border bg-white/95 px-5 py-4 text-left backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("rounded-full border px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em]", meta.accent)}>
              {meta.singular}
            </span>
            <DialogTitle className="font-display text-[19px] font-extrabold text-[#0b1f3a]">
              {isEditing ? "Edit staff details" : "Add staff member"}
            </DialogTitle>
          </div>
          <p className="text-[10.5px] leading-5 text-muted-foreground">
            The LifeLink Member ID links this staff member to an existing LifeLink account. The
            account and staff role are linked when hospital registration finishes.
          </p>
        </DialogHeader>

        <div className="space-y-5 px-5 py-4">
          <section className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3.5">
            <div className="flex items-center gap-2">
              <Link2 className="size-3.5 text-sky-700" />
              <h3 className="text-[12px] font-bold text-[#0b1f3a]">LifeLink account association</h3>
              <Badge variant="outline" className="ml-auto border-amber-200 bg-amber-50 text-[9px] font-bold text-amber-700">
                Linked on finish
              </Badge>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="staff-donor-id" required hint="Existing account ID, for example LL-D-0003.">
                  LifeLink Member ID
                </FieldLabel>
                <Input
                  id="staff-donor-id"
                  value={value.donorId}
                  onChange={(event) => set("donorId", event.target.value.toUpperCase())}
                  placeholder="LL-D-0003"
                  className={cn("font-mono uppercase", value.donorId && !isValidDonorId(value.donorId) && "border-destructive/60")}
                />
                {value.donorId && !isValidDonorId(value.donorId) ? (
                  <FormError message="Use the format LL-D-0000." />
                ) : null}
              </div>
              <div>
                <FieldLabel htmlFor="staff-role" required>Staff role being assigned</FieldLabel>
                <Input id="staff-role" value={meta.label} readOnly className="bg-muted/40" />
                <p className="mt-1 text-[9.5px] leading-4 text-muted-foreground">
                  The role is linked when hospital registration finishes.
                </p>
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-[12px] font-bold text-[#0b1f3a]">Personal details</h3>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="staff-name" required>Full name</FieldLabel>
                <Input
                  id="staff-name"
                  value={value.fullName}
                  onChange={(event) => set("fullName", event.target.value)}
                  placeholder="Full name"
                />
              </div>
              <div>
                <FieldLabel htmlFor="staff-email" required>Email address</FieldLabel>
                <Input
                  id="staff-email"
                  type="email"
                  value={value.email}
                  onChange={(event) => set("email", event.target.value)}
                  placeholder="name@example.com"
                  className={cn(value.email && !isValidEmail(value.email) && "border-destructive/60")}
                />
                {value.email && !isValidEmail(value.email) ? (
                  <FormError message="Enter a valid email address." />
                ) : null}
              </div>
              <div>
                <FieldLabel htmlFor="staff-phone" required>Phone number</FieldLabel>
                <Input
                  id="staff-phone"
                  type="tel"
                  inputMode="tel"
                  value={value.phone}
                  onChange={(event) => set("phone", event.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-[12px] font-bold text-[#0b1f3a]">Professional details</h3>
            {category === "doctor" || category === "nurse" ? (
              <div className="mt-2.5 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5 text-teal-700" />
                  <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-teal-800">
                    Required professional credential
                  </p>
                </div>
                <div className="mt-2">
                  <FieldLabel
                    htmlFor="staff-credential"
                    required
                    hint={meta.credentialHint}
                  >
                    {meta.credentialLabel}
                  </FieldLabel>
                  <Input
                    id="staff-credential"
                    value={value.credentialNumber}
                    onChange={(event) => set("credentialNumber", event.target.value)}
                    placeholder={category === "doctor" ? "e.g. MCR-KA-44821" : "e.g. KSNC-77120"}
                    className="font-mono"
                  />
                </div>
              </div>
            ) : (
              <p className="mt-1.5 rounded-lg border border-border bg-muted/30 px-2.5 py-2 text-[10px] leading-4 text-muted-foreground">
                No medical or nursing certificate is required for this category.
              </p>
            )}

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {category === "doctor" ? (
                <div>
                  <FieldLabel htmlFor="staff-specialization" required>Medical specialization</FieldLabel>
                  <Input
                    id="staff-specialization"
                    value={value.specialization}
                    onChange={(event) => set("specialization", event.target.value)}
                    placeholder="e.g. Cardiology"
                  />
                </div>
              ) : null}
              {category === "doctor" || category === "nurse" ? (
                <div>
                  <FieldLabel htmlFor="staff-experience" required hint="Whole years from 0 to 60.">
                    Years of professional experience
                  </FieldLabel>
                  <Input
                    id="staff-experience"
                    type="number"
                    min={0}
                    max={60}
                    step={1}
                    inputMode="numeric"
                    value={value.experienceYears}
                    onChange={(event) => set("experienceYears", event.target.value)}
                    placeholder="e.g. 8"
                    className={cn(
                      value.experienceYears.trim() &&
                        !isValidExperienceYears(value.experienceYears) &&
                        "border-destructive/60",
                    )}
                  />
                  {value.experienceYears.trim() && !isValidExperienceYears(value.experienceYears) ? (
                    <FormError message="Enter a whole number from 0 to 60." />
                  ) : null}
                </div>
              ) : null}
              <div>
                <FieldLabel
                  htmlFor="staff-department"
                  required
                  hint={category === "ward_boy" ? "Department or ward assignment." : undefined}
                >
                  {category === "ward_boy" ? "Department / ward" : "Department"}
                </FieldLabel>
                <Input
                  id="staff-department"
                  value={value.department}
                  onChange={(event) => set("department", event.target.value)}
                  placeholder="e.g. ICU"
                />
              </div>
              <div>
                <FieldLabel htmlFor="staff-designation" required>Designation</FieldLabel>
                <Input
                  id="staff-designation"
                  value={value.designation}
                  onChange={(event) => set("designation", event.target.value)}
                  placeholder={
                    category === "doctor"
                      ? "e.g. Senior Consultant"
                      : category === "other"
                        ? "e.g. Lab Technician"
                        : "e.g. Staff Nurse"
                  }
                />
              </div>
              <div>
                <FieldLabel htmlFor="staff-employment" required>Employment type</FieldLabel>
                <Select
                  value={value.employmentType || undefined}
                  onValueChange={(next) => set("employmentType", next as EmploymentType)}
                >
                  <SelectTrigger id="staff-employment" className="h-10 w-full">
                    <SelectValue placeholder="Select employment type" />
                  </SelectTrigger>
                  <SelectContent>
                    {EMPLOYMENT_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>{type}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="size-3.5 text-sky-700" />
                <h3 className="text-[12px] font-bold text-[#0b1f3a]">Salary and employment details</h3>
              </div>
              <Badge variant="outline" className="text-[9px] font-bold">Frontend calculation</Badge>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  { key: "basic", label: "Basic salary", required: true },
                  { key: "allowances", label: "Allowances" },
                  { key: "pf", label: "PF — employee deduction" },
                  { key: "df", label: "DF — employee deduction" },
                  { key: "otherDeductions", label: "Other deductions" },
                ] as {
                  key: "basic" | "allowances" | "pf" | "df" | "otherDeductions";
                  label: string;
                  required?: boolean;
                }[]
              ).map((field) => (
                <div key={field.key}>
                  <FieldLabel htmlFor={`salary-${field.key}`} required={field.required}>
                    {field.label} (₹)
                  </FieldLabel>
                  <Input
                    id={`salary-${field.key}`}
                    type="number"
                    min={0}
                    step="0.01"
                    inputMode="decimal"
                    value={value.salary[field.key]}
                    onChange={(event) => setSalary(field.key, event.target.value)}
                    placeholder="0"
                    className={cn(salaryCheck.fieldErrors[field.key] && "border-destructive/60")}
                    aria-invalid={Boolean(salaryCheck.fieldErrors[field.key])}
                  />
                  <FormError message={salaryCheck.fieldErrors[field.key]} />
                </div>
              ))}
              <div>
                <FieldLabel
                  htmlFor="salary-frequency"
                  hint="Display label only. Amounts are not converted to weekly or daily pay."
                >
                  Payment frequency
                </FieldLabel>
                <Select
                  value={value.salary.frequency}
                  onValueChange={(next) => setSalary("frequency", next as PaymentFrequency)}
                >
                  <SelectTrigger id="salary-frequency" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_FREQUENCIES.map((frequency) => (
                      <SelectItem key={frequency} value={frequency}>{frequency}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-border bg-white p-2.5">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Gross</p>
                <p className="mt-0.5 text-[13px] font-extrabold tabular-nums text-[#0b1f3a]">{formatMoney(summary.gross)}</p>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Deductions</p>
                <p className="mt-0.5 text-[13px] font-extrabold tabular-nums text-rose-600">−{formatMoney(summary.deductions)}</p>
              </div>
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Net salary</p>
                <p className="mt-0.5 text-[13px] font-extrabold tabular-nums text-teal-700">{formatMoney(summary.net)}</p>
                <p className="text-[8.5px] leading-3 text-muted-foreground">
                  {value.salary.frequency} label only · not converted
                </p>
              </div>
            </div>
            {salaryCheck.totalError ? (
              <p role="alert" className="mt-2 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-[10px] font-medium text-destructive">
                {salaryCheck.totalError}
              </p>
            ) : null}
            <p className="mt-2 text-[9.5px] leading-4 text-muted-foreground">
              PF and DF are employee deductions entered by the hospital. Employer contributions and
              statutory rates are not calculated here. Nothing is assumed.
            </p>
          </section>

          {errors.length > 0 ? (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-destructive">
                <AlertTriangle className="size-3.5" />
                Missing required information
              </p>
              <ul className="mt-1.5 grid gap-1 pl-4 text-[10.5px] leading-4 text-destructive sm:grid-cols-2">
                {errors.map((error) => (
                  <li key={error} className="list-disc">{error}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <DialogFooter className="sticky bottom-0 z-10 flex-row items-center justify-between gap-2 border-t border-border bg-white/95 px-5 py-3 backdrop-blur">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="text-[11px]">
            Cancel
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-[11px]"
              onClick={() => submit(true)}
            >
              Save draft
            </Button>
            <Button type="button" size="sm" className="bg-sky-700 text-[11px] hover:bg-sky-600" onClick={() => submit(false)}>
              {isEditing ? "Save changes" : `Add ${meta.singular.toLowerCase()}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
