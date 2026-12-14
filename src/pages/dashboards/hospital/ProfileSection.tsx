import { api } from "@/convex/_generated/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { CITIES } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation } from "convex/react";
import { Clock3, Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { HospitalOrg } from "./shared";

export function ProfileSection({ org }: { org: HospitalOrg }) {
  const { user } = useAuth();
  const updateOrganization = useMutation(api.profiles.updateMyOrganization);

  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState<{
    contactPerson: string;
    phone: string;
    address: string;
    city: string;
    area: string;
  } | null>(null);

  const profileForm = profileDraft ?? {
    contactPerson: org?.contactPerson ?? "",
    phone: org?.phone ?? "",
    address: org?.address ?? "",
    city: org?.city ?? "Pune",
    area: org?.area ?? "",
  };
  const updateProfileForm = (patch: Partial<typeof profileForm>) =>
    setProfileDraft((current) => ({ ...(current ?? profileForm), ...patch }));

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-[14px] font-bold">Hospital profile</h2>
        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
          Organization ID and verification status are server-controlled. Contact the LifeLink
          administrator to change legal identity details.
        </p>
        {profileError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>{profileError}</AlertDescription>
          </Alert>
        )}
        <form
          className="mt-4 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setProfileError(null);
            setProfileBusy(true);
            try {
              await updateOrganization(profileForm);
              setProfileDraft(null);
              toast.success("Hospital profile updated");
            } catch (err) {
              setProfileError(friendlyError(err, "Could not save profile."));
            } finally {
              setProfileBusy(false);
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Hospital ID</Label>
              <Input value={org?.orgId ?? "—"} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Verification</Label>
              <Input value={org ? "Verified organization" : "Pending"} disabled />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hosp-contact">Contact person</Label>
              <Input
                id="hosp-contact"
                value={profileForm.contactPerson}
                onChange={(e) => updateProfileForm({ contactPerson: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hosp-phone">Phone</Label>
              <Input
                id="hosp-phone"
                value={profileForm.phone}
                onChange={(e) => updateProfileForm({ phone: e.target.value })}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="hosp-address">Address</Label>
              <Input
                id="hosp-address"
                value={profileForm.address}
                onChange={(e) => updateProfileForm({ address: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hosp-city">City</Label>
              <Select
                value={profileForm.city}
                onValueChange={(v) => updateProfileForm({ city: v })}
              >
                <SelectTrigger id="hosp-city" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CITIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hosp-area">Area</Label>
              <Input
                id="hosp-area"
                value={profileForm.area}
                onChange={(e) => updateProfileForm({ area: e.target.value })}
              />
            </div>
          </div>
          <Button type="submit" className="h-10" disabled={profileBusy}>
            {profileBusy && <Loader2 className="mr-2 size-4 animate-spin" />}
            Save profile
          </Button>
        </form>
      </section>

      <section className="space-y-3">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-[14px] font-bold">Account</h2>
          <dl className="mt-3 space-y-2.5 text-[11.5px]">
            {[
              ["Hospital", org?.name ?? "—"],
              ["Official email", org?.email ?? "—"],
              ["Role", "Hospital (server verified)"],
              ["Sign-in", user?.email ?? "Verified account"],
              ["Data access", "Own + assigned requests only"],
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3 border-b border-border pb-2 last:border-0 last:pb-0"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="max-w-[60%] truncate text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-primary">
            <ShieldCheck className="size-3.5" /> Shared record
          </p>
          <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
            Your requests and receipt confirmations update the same request record used by Red Cross
            and the requestor. There is no separate hospital stock copy.
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-muted-foreground">
            <Clock3 className="size-3.5" /> Demo records
          </p>
          <p className="mt-1.5 text-[10.5px] leading-5 text-muted-foreground">
            Public demo inventory is labelled. It never counts as this hospital's stock or as a
            confirmed reservation.
          </p>
        </div>
      </section>
    </div>
  );
}
