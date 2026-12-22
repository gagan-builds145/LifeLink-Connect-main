import { RequestForm } from "@/components/lifelink/RequestForm";
import { Building2 } from "lucide-react";
import type { BloodBankOrg, BloodBankUser, NavigateBloodBank } from "./shared";

export function NewRequestSection({
  org,
  user,
  onNavigate,
}: {
  org: BloodBankOrg;
  user: BloodBankUser | null | undefined;
  onNavigate: NavigateBloodBank;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="font-display text-xl font-extrabold">Submit a blood bank request</h2>
      <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
        The request is created against your verified blood bank organization and enters the common
        verification queue. Donors are invited through the same workflow hospitals use.
      </p>
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-[11px] text-teal-900">
        <Building2 className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0">
          Submitting as <strong>{org?.name}</strong> ({org?.orgId}) · {org?.city}
        </span>
      </div>
      <div className="mt-5">
        <RequestForm
          source="blood_bank"
          defaultHospitalName={org?.name ?? ""}
          defaultCity={org?.city ?? "Pune"}
          defaultRequestorName={org?.contactPerson ?? user?.name ?? ""}
          defaultPhone={org?.phone ?? ""}
          defaultEmail={org?.email ?? user?.email ?? ""}
          onCreated={() => onNavigate("requests")}
        />
      </div>
    </section>
  );
}
