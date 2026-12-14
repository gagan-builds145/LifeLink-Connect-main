import { RequestForm } from "@/components/lifelink/RequestForm";
import { StatusBadge } from "@/components/lifelink/ui-bits";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle2, ShieldCheck, Stethoscope } from "lucide-react";
import type { HospitalOrg, HospitalUser, NavigateHospital } from "./shared";

export function NewRequestSection({
  org,
  user,
  onNavigate,
}: {
  org: HospitalOrg;
  user: HospitalUser | null | undefined;
  onNavigate: NavigateHospital;
}) {
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[1.35fr_0.65fr] lg:items-start">
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h2 className="font-display text-xl font-extrabold">Submit a hospital blood request</h2>
        <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
          The request is created against your verified hospital organization. It enters the common
          verification queue and can be tracked by the requestor and Red Cross.
        </p>
        {org ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-[11px] text-teal-900">
            <ShieldCheck className="size-4 shrink-0" />
            Submitting as <strong>{org.name}</strong> ({org.orgId}) · {org.city}
          </div>
        ) : (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>
              No verified hospital organization is linked. Finish hospital registration first.
            </AlertDescription>
          </Alert>
        )}
        <div className="mt-5">
          <RequestForm
            source="hospital"
            defaultHospitalName={org?.name ?? ""}
            defaultCity={org?.city ?? "Pune"}
            defaultRequestorName={org?.contactPerson ?? user?.name ?? ""}
            defaultPhone={org?.phone ?? ""}
            defaultEmail={org?.email ?? user?.email ?? ""}
            onCreated={() => onNavigate("requests")}
          />
        </div>
      </section>

      <aside className="space-y-3">
        <div className="rounded-2xl border border-border bg-card p-4">
          <h3 className="flex items-center gap-1.5 text-[12.5px] font-bold">
            <Stethoscope className="size-3.5 text-primary" /> Required before submission
          </h3>
          <ul className="mt-2.5 space-y-2">
            {[
              "Patient ID / hospital reference",
              "Requesting doctor and ward contact",
              "Component, units and required time",
              "Prescription or hospital request document if available",
            ].map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-[11px] leading-5 text-muted-foreground"
              >
                <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-teal-600" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <h3 className="text-[12.5px] font-bold">Statuses you will see</h3>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[
              "pending",
              "under_verification",
              "approved",
              "dispatched",
              "partially_fulfilled",
              "received",
              "rejected",
            ].map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
          </div>
          <p className="mt-2.5 text-[10.5px] leading-5 text-muted-foreground">
            Receipt is only possible after Red Cross records dispatch to your hospital.
          </p>
        </div>
      </aside>
    </div>
  );
}
