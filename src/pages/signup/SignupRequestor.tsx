import { SignupFrame } from "@/components/lifelink/SignupFrame";
import { Button } from "@/components/ui/button";
import { Building2, Droplets, ShieldCheck } from "lucide-react";
import { Link } from "react-router";

/**
 * Requestor self-registration is closed.
 *
 * Blood requests may only be created by a verified hospital account, so there is
 * no capability left for a standalone requestor profile to unlock. This route is
 * kept (rather than deleted) so existing links resolve to a truthful explanation
 * instead of a 404, and so donors who land here are pointed at what they can
 * actually do. The backend refuses the same request independently.
 */
export default function SignupRequestor() {
  return (
    <SignupFrame
      eyebrow="Community registration"
      title="Requestor registration is closed"
      description="LifeLink now accepts patient blood requests only from verified hospitals. There is nothing to register here."
      asideTitle="Clinical requests need a clinical account."
      asideBody="A patient blood request names a patient, a ward and a clinician. To keep that record accurate and accountable, only a hospital account that an administrator has verified can create and submit one."
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 text-[11px] leading-5 text-teal-900">
          <span className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="size-3.5" />
            Why this changed
          </span>
          <p className="mt-1 text-teal-800/80">
            Requests submitted outside a hospital could not be verified against a real
            patient record. Restricting creation to verified hospitals keeps patient
            data accurate and keeps the audit trail attributable.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-semibold text-foreground">
            If you need blood for a patient
          </p>
          <p className="text-[11px] leading-5 text-muted-foreground">
            Ask the treating hospital to raise the request from its LifeLink hospital
            workspace. You can still search public stock and find donation camps without
            an account.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild className="h-11 flex-1 gap-2">
            <Link to="/hospital/onboarding">
              <Building2 className="size-4" />
              Hospital registration
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 flex-1 gap-2">
            <Link to="/blood-search">
              <Droplets className="size-4" />
              Public blood search
            </Link>
          </Button>
        </div>

        <p className="text-center text-[10px] leading-5 text-muted-foreground">
          Already have a donor account? Open{" "}
          <Link to="/community/dashboard" className="underline hover:text-foreground">
            your community dashboard
          </Link>
          . Donation remains available to you; request creation does not.
        </p>
      </div>
    </SignupFrame>
  );
}
