import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { HospitalSignupImageUpload } from "@/components/lifelink/HospitalSignupImageUpload";
import type { HospitalDetailsDraft, HospitalDetailsErrors } from "@/lib/hospitalOnboarding";
import { HOSPITAL_TYPES, INDIAN_STATES } from "@/lib/hospitalSignup";
import { cn } from "@/lib/utils";
import { Building2, Mail, ShieldCheck, UserRound } from "lucide-react";
import { FormError, SectionHeading } from "./OnboardingShell";

type DetailValue = string | undefined | null;

function fieldClass(error?: string) {
  return error ? "border-destructive/60 focus-visible:ring-destructive/25" : "";
}

const selectClass =
  "mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export function StepHospitalRegistration({
  details,
  errors,
  onChange,
}: {
  details: HospitalDetailsDraft;
  errors: HospitalDetailsErrors;
  onChange: (key: keyof HospitalDetailsDraft, value: DetailValue) => void;
}) {
  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Stage 1 · Hospital identity"
        title="Register your hospital"
        description="These details identify the hospital on LifeLink. The hospital account, staff and beds are saved when you complete all three stages."
        aside={
          <div className="hidden min-w-[180px] items-center gap-2 rounded-xl border border-sky-200 bg-white px-3 py-2 text-[10.5px] text-slate-600 sm:flex">
            <span className="flex size-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Building2 className="size-4" />
            </span>
            <span>
              <span className="block font-bold text-[#0b1f3a]">Hospital account</span>
              <span>Stage 1 of 3</span>
            </span>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                <Building2 className="size-4" />
              </span>
              <h3 className="text-[13px] font-bold text-[#0b1f3a]">Hospital details</h3>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="hospital-name" className="text-[11px] font-semibold">
                  Hospital name
                </Label>
                <Input
                  id="hospital-name"
                  value={details.name}
                  onChange={(event) => onChange("name", event.target.value)}
                  placeholder="e.g. Sunrise Multispeciality Hospital"
                  className={cn("mt-1.5 h-11 font-display text-[15px] font-bold", fieldClass(errors.name))}
                />
                <FormError message={errors.name} />
              </div>

              <div>
                <Label htmlFor="hospital-type" className="text-[11px] font-semibold">
                  Hospital type
                </Label>
                <select
                  id="hospital-type"
                  value={details.hospitalType}
                  onChange={(event) => onChange("hospitalType", event.target.value)}
                  className={cn(selectClass, fieldClass(errors.hospitalType))}
                >
                  <option value="">Select hospital type</option>
                  {HOSPITAL_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
                <FormError message={errors.hospitalType} />
              </div>

              <div>
                <Label htmlFor="hospital-year" className="text-[11px] font-semibold">
                  Year established
                </Label>
                <Input
                  id="hospital-year"
                  inputMode="numeric"
                  value={details.yearEstablished}
                  onChange={(event) => onChange("yearEstablished", event.target.value)}
                  placeholder="e.g. 2004"
                  className={cn(fieldClass(errors.yearEstablished))}
                />
                <FormError message={errors.yearEstablished} />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="hospital-logo" className="text-[11px] font-semibold">
                  Hospital logo
                </Label>
                <div className={cn("mt-1.5 rounded-xl border p-3", errors.logoStorageId ? "border-destructive/50" : "border-border")}>
                  <HospitalSignupImageUpload
                    id="hospital-logo"
                    label="Upload logo"
                    helper="JPEG, PNG or WebP · up to 2 MB"
                    value={details.logoStorageId}
                    previewUrl={details.logoPreviewUrl ?? null}
                    onChange={(photo) => {
                      onChange("logoStorageId", photo.storageId);
                      onChange("logoPreviewUrl", photo.previewUrl ?? null);
                    }}
                  />
                </div>
                <FormError message={errors.logoStorageId} />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="hospital-address" className="text-[11px] font-semibold">
                  Full address
                </Label>
                <Textarea
                  id="hospital-address"
                  rows={2}
                  maxLength={300}
                  value={details.address}
                  onChange={(event) => onChange("address", event.target.value)}
                  placeholder="Building, street, area, landmark"
                  className={cn("mt-1.5", fieldClass(errors.address))}
                />
                <FormError message={errors.address} />
              </div>

              <div>
                <Label htmlFor="hospital-city" className="text-[11px] font-semibold">
                  City
                </Label>
                <Input
                  id="hospital-city"
                  value={details.city}
                  onChange={(event) => onChange("city", event.target.value)}
                  placeholder="e.g. Pune"
                  className={cn(fieldClass(errors.city))}
                />
                <FormError message={errors.city} />
              </div>

              <div>
                <Label htmlFor="hospital-state" className="text-[11px] font-semibold">
                  State
                </Label>
                <select
                  id="hospital-state"
                  value={details.state}
                  onChange={(event) => onChange("state", event.target.value)}
                  className={cn(selectClass, fieldClass(errors.state))}
                >
                  <option value="">Select state</option>
                  {INDIAN_STATES.map((state) => (
                    <option key={state} value={state}>
                      {state}
                    </option>
                  ))}
                </select>
                <FormError message={errors.state} />
              </div>

              <div>
                <Label htmlFor="hospital-pincode" className="text-[11px] font-semibold">
                  PIN code
                </Label>
                <Input
                  id="hospital-pincode"
                  inputMode="numeric"
                  maxLength={6}
                  value={details.pincode}
                  onChange={(event) => onChange("pincode", event.target.value)}
                  placeholder="411005"
                  className={cn(fieldClass(errors.pincode))}
                />
                <FormError message={errors.pincode} />
              </div>

              <div>
                <Label htmlFor="hospital-phone" className="text-[11px] font-semibold">
                  Hospital phone
                </Label>
                <Input
                  id="hospital-phone"
                  value={details.phone}
                  onChange={(event) => onChange("phone", event.target.value)}
                  placeholder="+91 20 2550 1000"
                  className={cn(fieldClass(errors.phone))}
                />
                <FormError message={errors.phone} />
              </div>

              <div>
                <Label htmlFor="hospital-emergency" className="text-[11px] font-semibold">
                  Emergency phone
                </Label>
                <Input
                  id="hospital-emergency"
                  value={details.emergencyPhone}
                  onChange={(event) => onChange("emergencyPhone", event.target.value)}
                  placeholder="+91 98765 43210"
                  className={cn(fieldClass(errors.emergencyPhone))}
                />
                <FormError message={errors.emergencyPhone} />
              </div>

              <div>
                <Label htmlFor="hospital-maps" className="text-[11px] font-semibold">
                  Google Maps location
                </Label>
                <Input
                  id="hospital-maps"
                  value={details.googleMapsUrl}
                  onChange={(event) => onChange("googleMapsUrl", event.target.value)}
                  placeholder="https://maps.google.com/..."
                  className={cn(fieldClass(errors.googleMapsUrl))}
                />
                <FormError message={errors.googleMapsUrl} />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-white p-4 sm:p-5">
            <h3 className="text-[13px] font-bold text-[#0b1f3a]">Representative and contact</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="hospital-admin" className="text-[11px] font-semibold">
                  Representative / administrator name
                </Label>
                <div className="relative mt-1.5">
                  <UserRound className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="hospital-admin"
                    value={details.adminName}
                    onChange={(event) => onChange("adminName", event.target.value)}
                    placeholder="Full name"
                    className={cn("pl-9", fieldClass(errors.adminName))}
                  />
                </div>
                <FormError message={errors.adminName} />
              </div>
              <div>
                <Label htmlFor="hospital-email" className="text-[11px] font-semibold">
                  Hospital email address
                </Label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="hospital-email"
                    type="email"
                    autoComplete="email"
                    value={details.email}
                    onChange={(event) => onChange("email", event.target.value)}
                    placeholder="hospital@gmail.com"
                    className={cn("pl-9", fieldClass(errors.email))}
                  />
                </div>
                <FormError message={errors.email} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="hospital-kpme" className="text-[11px] font-semibold">
                  KPME certificate number
                </Label>
                <Input
                  id="hospital-kpme"
                  value={details.kpmeNumber}
                  onChange={(event) => onChange("kpmeNumber", event.target.value)}
                  placeholder="e.g. KPME/KA/2026/004512"
                  className={cn("mt-1.5 font-mono text-[12.5px] tracking-wide", fieldClass(errors.kpmeNumber))}
                />
                <FormError message={errors.kpmeNumber} />
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-border bg-white p-4 sm:p-5">
            <h3 className="text-[12.5px] font-bold text-[#0b1f3a]">Facilities</h3>
            {(
              [
                { key: "parking", label: "Parking" },
                { key: "cafeteria", label: "Cafeteria" },
                { key: "open24x7", label: "Open 24x7" },
              ] as const
            ).map((field) => (
              <div key={field.key} className="mt-3">
                <Label htmlFor={`hospital-${field.key}`} className="text-[11px] font-semibold">
                  {field.label}
                </Label>
                <select
                  id={`hospital-${field.key}`}
                  value={details[field.key]}
                  onChange={(event) => onChange(field.key, event.target.value)}
                  className={cn(selectClass, fieldClass(errors[field.key]))}
                >
                  <option value="">Select</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
                <FormError message={errors[field.key]} />
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-[10.5px] leading-5 text-sky-900">
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold">
              <ShieldCheck className="size-3.5 text-sky-700" />
              What happens next
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-4">
              <li>Add doctors, nurses and support staff in stage 2.</li>
              <li>Set bed categories in stage 3.</li>
              <li>Complete registration to save the hospital account.</li>
              <li>
                Four department dashboards (administration and billing, laboratory, pharmacy,
                reception) are created for the hospital admin page.
              </li>
            </ul>
          </div>

          <div className="flex items-start gap-2 rounded-2xl border border-border bg-white p-3.5 text-[10.5px] leading-5 text-muted-foreground">
            <Badge variant="outline" className="shrink-0 text-[9px]">
              Saved on finish
            </Badge>
            <p>
              Your entries are sent to LifeLink only when you complete all three stages. No data
              is saved before that.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
