import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { HospitalSetupBar, StageProgress } from "@/components/hospital/onboarding/OnboardingShell";
import { RegistrationComplete } from "@/components/hospital/onboarding/RegistrationComplete";
import { StepBedConfiguration } from "@/components/hospital/onboarding/StepBedConfiguration";
import { StepHospitalRegistration } from "@/components/hospital/onboarding/StepHospitalRegistration";
import { StepStaffRegistration } from "@/components/hospital/onboarding/StepStaffRegistration";
import { useAuth } from "@/hooks/use-auth";
import {
  buildRegistrationPayload,
  buildSummary,
  defaultBedCategories,
  emptyHospitalDetails,
  emptyOxygen,
  missingStaffFields,
  validateBedSetup,
  validateHospitalDetails,
  type BedCategoryDraft,
  type HospitalDetailsDraft,
  type HospitalDetailsErrors,
  type OnboardingSummary,
  type StaffDraft,
} from "@/lib/hospitalOnboarding";
import { friendlyError } from "@/lib/utils";
import { useMutation } from "convex/react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

function ErrorSummary({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <div role="alert" className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
      <p className="flex items-center gap-2 text-[12px] font-bold text-destructive">
        <AlertTriangle className="size-4 shrink-0" />
        Please fix these details before you continue
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-5 text-destructive">
        {errors.map((error, index) => (
          <li key={`${index}-${error}`}>{error}</li>
        ))}
      </ul>
    </div>
  );
}

export default function HospitalOnboardingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const registerHospital = useMutation(api.profiles.registerHospital);
  const [stage, setStage] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [details, setDetails] = useState<HospitalDetailsDraft>(emptyHospitalDetails);
  const [touchedDetails, setTouchedDetails] = useState<
    Partial<Record<keyof HospitalDetailsDraft, boolean>>
  >({});
  const [detailErrors, setDetailErrors] = useState<HospitalDetailsErrors>({});
  const [staff, setStaff] = useState<StaffDraft[]>([]);
  const [capacity, setCapacity] = useState("250");
  const [beds, setBeds] = useState<BedCategoryDraft[]>(defaultBedCategories);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [result, setResult] = useState<{ orgId: string; lifeLinkId: string } | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [stage, completed]);

  const emailEdited = Boolean(touchedDetails.email || details.email);
  const adminNameEdited = Boolean(touchedDetails.adminName || details.adminName);
  const resolvedDetails: HospitalDetailsDraft = {
    ...details,
    email: emailEdited ? details.email : (user?.email ?? ""),
    adminName: adminNameEdited ? details.adminName : (user?.name ?? ""),
  };

  const summary = buildSummary(resolvedDetails, staff, beds);

  const updateDetails = (key: keyof HospitalDetailsDraft, value: string | undefined | null) => {
    setDetails((prev) => ({ ...prev, [key]: value }));
    setTouchedDetails((prev) => ({ ...prev, [key]: true }));
    setDetailErrors((prev) => ({ ...prev, [key]: undefined }));
    setErrors([]);
  };

  const goNext = async () => {
    if (stage === 0) {
      const nextErrors = validateHospitalDetails(resolvedDetails);
      setDetailErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        setErrors(Object.values(nextErrors).filter((message): message is string => Boolean(message)));
        return;
      }
      setErrors([]);
      setStage(1);
      return;
    }

    if (stage === 1) {
      const incomplete = staff.flatMap((member) =>
        missingStaffFields(member).map(
          (field) => `${member.fullName.trim() || "Unnamed staff member"}: ${field}`,
        ),
      );
      if (incomplete.length > 0) {
        setErrors([
          ...incomplete.slice(0, 8),
          ...(incomplete.length > 8 ? [`And ${incomplete.length - 8} more missing fields.`] : []),
        ]);
        return;
      }
      setErrors([]);
      setStage(2);
      return;
    }

    const bedErrors = validateBedSetup(capacity, beds);
    if (bedErrors.length > 0) {
      setErrors(bedErrors);
      return;
    }
    if (!consent) {
      setErrors(["Confirm that you are authorised to register this hospital."]);
      return;
    }

    const payload = buildRegistrationPayload(resolvedDetails, staff, beds, emptyOxygen(), consent);
    if (!payload) {
      setErrors(["Upload the hospital logo and select the hospital type before finishing."]);
      return;
    }

    setErrors([]);
    setSubmitting(true);
    try {
      const created = await registerHospital({
        ...payload,
        logoStorageId: payload.logoStorageId as Id<"_storage">,
      });
      setResult({ orgId: created.orgId, lifeLinkId: created.lifeLinkId });
      setCompleted(true);
      toast.success("Hospital registration submitted", {
        description: `${resolvedDetails.name.trim()} is saved and pending LifeLink administrator verification.`,
      });
    } catch (error) {
      setErrors([friendlyError(error, "Could not register the hospital. Check the details and try again.")]);
    } finally {
      setSubmitting(false);
    }
  };

  const goBack = () => {
    setErrors([]);
    if (completed) {
      setCompleted(false);
      return;
    }
    setStage((current) => Math.max(0, current - 1));
  };

  const continueToHome = () => {
    const completedSummary: OnboardingSummary = buildSummary(resolvedDetails, staff, beds);
    // A newly registered hospital is Pending until an administrator approves
    // it, so the command centre is not available yet.
    navigate("/", { state: { summary: completedSummary } });
  };

  return (
    <div className="min-h-screen bg-[#f3f7fb] text-foreground">
      <HospitalSetupBar />

      <main className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        {!completed ? (
          <>
            <div className="relative overflow-hidden rounded-3xl border border-sky-200/60 bg-gradient-to-br from-[#081a30] via-[#0b2b4a] to-[#0c3f55] px-5 py-5 text-white shadow-[0_28px_65px_-45px_rgba(8,26,48,0.95)] sm:px-6 sm:py-6">
              <div aria-hidden className="absolute -right-16 -top-20 size-56 rounded-full bg-sky-400/10 blur-2xl" />
              <div className="relative flex flex-wrap items-end justify-between gap-4">
                <div className="max-w-2xl">
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.22em] text-sky-300/80">
                    Hospital registration · live onboarding
                  </p>
                  <h1 className="mt-2 font-display text-[26px] font-extrabold leading-[1.1] sm:text-[34px]">
                    Set up your hospital on LifeLink
                  </h1>
                  <p className="mt-2 max-w-xl text-[11.5px] leading-5 text-sky-100/75">
                    Register the hospital, add staff with member IDs, then configure beds. The
                    hospital account is saved when you finish the last stage.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[9.5px] font-semibold text-sky-100/80">
                    {["Identity & KPME", "Staff & roles", "Bed capacity"].map((item) => (
                      <span key={item} className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1">
                        <Check className="size-2.5 text-teal-300" />
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="hidden rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3 text-[10px] text-sky-100/75 sm:block">
                  <p className="font-bold text-white">Current hospital</p>
                  <p className="mt-0.5 max-w-[190px] truncate">{resolvedDetails.name.trim() || "Not entered yet"}</p>
                  <p className="mt-2 border-t border-white/10 pt-2">
                    {staff.length} staff · {beds.length} bed categories
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-border bg-white/85 p-3 backdrop-blur sm:p-4">
              <StageProgress current={stage} />
            </div>

            <div className="mt-4">
              {stage === 0 ? (
                <StepHospitalRegistration
                  details={resolvedDetails}
                  errors={detailErrors}
                  onChange={updateDetails}
                />
              ) : null}
              {stage === 1 ? <StepStaffRegistration staff={staff} onChange={setStaff} /> : null}
              {stage === 2 ? (
                <>
                  <StepBedConfiguration
                    capacity={capacity}
                    categories={beds}
                    onCapacityChange={(value) => { setCapacity(value); setErrors([]); }}
                    onChange={(next) => { setBeds(next); setErrors([]); }}
                  />
                  <label className="mt-4 flex items-start gap-2.5 rounded-2xl border border-border bg-white px-4 py-3 text-[11px] leading-5">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4"
                      checked={consent}
                      onChange={(event) => { setConsent(event.target.checked); setErrors([]); }}
                    />
                    <span>
                      I confirm that I am authorised to register this hospital on LifeLink and the
                      details entered are correct.
                    </span>
                  </label>
                </>
              ) : null}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-white px-4 py-3">
              <Button
                type="button"
                variant="outline"
                onClick={goBack}
                disabled={stage === 0 || submitting}
                className="h-10 gap-1.5 text-[11.5px]"
              >
                <ArrowLeft className="size-3.5" />
                Previous
              </Button>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  onClick={() => void goNext()}
                  disabled={submitting}
                  className="h-10 min-w-[120px] gap-1.5 bg-sky-700 text-[11.5px] font-bold hover:bg-sky-600"
                >
                  {submitting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : null}
                  {stage === 2 ? "Complete registration" : "Next"}
                  {!submitting && <ArrowRight className="size-3.5" />}
                </Button>
              </div>
            </div>

            <ErrorSummary errors={errors} />

            <p className="mt-3 text-center text-[9.5px] leading-4 text-muted-foreground">
              Your entries stay on this page until you complete registration. On finish, the
              hospital account, staff roles, beds and four department dashboards are created.
            </p>
          </>
        ) : (
          <RegistrationComplete
            summary={summary}
            registeredOrgId={result?.orgId ?? null}
            lifeLinkId={result?.lifeLinkId ?? null}
            onContinue={continueToHome}
            onEditStage={(nextStage) => {
              setCompleted(false);
              setStage(nextStage);
              setErrors([]);
            }}
          />
        )}
      </main>
    </div>
  );
}
