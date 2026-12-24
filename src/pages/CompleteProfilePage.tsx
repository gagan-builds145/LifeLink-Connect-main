import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import {
  districtsForState,
  INDIA_STATES,
  validateGeographySelection,
} from "@/lib/geography";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  HeartPulse,
  Loader2,
  LogOut,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Option = { label: string; value: string };

type CompletionResult = {
  memberId: string;
  stateCode: string;
  districtCode: string;
  completedAt: number;
  alreadyCompleted: boolean;
};

function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  disabled,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
  options: Option[];
  placeholder: string;
  searchPlaceholder: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          disabled={disabled}
          className={cn(
            "h-11 w-full justify-between gap-2 px-3 text-left text-[13px] font-medium",
            !value && "font-normal text-muted-foreground",
            invalid && "border-destructive focus-visible:ring-destructive/40",
          )}
        >
          <span className="truncate">{value || placeholder}</span>
          <ChevronDown className="size-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[240px] p-0"
      >
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList className="max-h-64">
            <CommandEmpty>No matches found.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.label}
                  onSelect={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "size-4",
                      value === option.value ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="truncate">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-[11.5px] font-medium leading-5 text-destructive">
      {message}
    </p>
  );
}

function BrandHeader() {
  return (
    <div className="text-center">
      <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
        <HeartPulse className="size-7" />
      </div>
      <p className="mt-3 font-display text-[15px] font-extrabold tracking-tight">
        Life<span className="text-primary">Link</span>
      </p>
      <h1 className="mt-4 font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
        Complete Your Profile
      </h1>
      <p className="mx-auto mt-2 max-w-md text-[13px] leading-6 text-muted-foreground">
        Please provide your location details to generate your LifeLink Member ID and continue.
      </p>
    </div>
  );
}

function ScreenShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)] px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-xl rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_8px_30px_rgba(15,23,42,0.06)] sm:p-8">
        {children}
      </div>
      <div className="mx-auto mt-5 flex max-w-xl items-start justify-center gap-2 px-2 text-center text-[11px] leading-5 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
        Your existing health records, bookings and donation history stay linked to your account.
      </div>
    </main>
  );
}

function CompletionForm({
  prefill,
  onStarted,
  onCompleted,
}: {
  prefill: { state: string; district: string; pincode: string } | null;
  onStarted: (started: boolean) => void;
  onCompleted: (result: CompletionResult) => void;
}) {
  const completeProfile = useMutation(api.members.completeLegacyMemberProfile);
  const [stateName, setStateName] = useState(prefill?.state ?? "");
  const [districtName, setDistrictName] = useState(prefill?.district ?? "");
  const [pincode, setPincode] = useState(prefill?.pincode ?? "");
  const [errors, setErrors] = useState<{
    state?: string;
    district?: string;
    pincode?: string;
    form?: string;
  }>({});
  const [busy, setBusy] = useState(false);

  const stateOptions = useMemo<Option[]>(
    () => INDIA_STATES.map((state) => ({ label: state.name, value: state.name })),
    [],
  );
  const districtOptions = useMemo<Option[]>(
    () =>
      districtsForState(stateName)
        .map((district) => ({ label: district.name, value: district.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [stateName],
  );

  const chooseState = (next: string) => {
    setStateName(next);
    // A district belongs to one state only, so a state change clears it.
    setDistrictName("");
    setErrors((current) => ({ ...current, state: undefined, district: undefined, form: undefined }));
  };

  const validate = () => {
    const next: typeof errors = {};
    if (!stateName) next.state = "Please select a State or Union Territory.";
    if (!districtName) next.district = "Please select a District.";
    if (!pincode) next.pincode = "Please enter your 6-digit PIN Code.";
    else if (!/^\d{6}$/.test(pincode)) next.pincode = "PIN Code must contain exactly 6 digits.";
    else if (!next.state && !next.district) {
      const check = validateGeographySelection(stateName, districtName, pincode);
      if (!check.ok) next.pincode = check.error;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!validate()) return;
    setBusy(true);
    onStarted(true);
    try {
      const result = await completeProfile({
        state: stateName,
        district: districtName,
        pincode,
      });
      onCompleted(result as CompletionResult);
    } catch (error) {
      onStarted(false);
      setBusy(false);
      setErrors({ form: friendlyError(error, "Could not generate your Member ID. Please try again.") });
    }
  };

  return (
    <ScreenShell>
      <BrandHeader />

      <div className="mt-5 flex items-center justify-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-100 bg-sky-50 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-sky-800">
          <MapPin className="size-3.5" /> One-time Member ID setup
        </span>
      </div>

      {errors.form && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[12px] font-medium leading-5 text-destructive"
        >
          {errors.form}
        </div>
      )}

      <form className="mt-6 space-y-5" noValidate onSubmit={(event) => void submit(event)}>
        <div className="space-y-1.5">
          <Label htmlFor="completion-state">State</Label>
          <SearchableSelect
            id="completion-state"
            value={stateName}
            onChange={chooseState}
            options={stateOptions}
            placeholder="Select your State or Union Territory"
            searchPlaceholder="Search states and Union Territories…"
            disabled={busy}
            invalid={Boolean(errors.state)}
          />
          <FieldError id="completion-state-error" message={errors.state} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="completion-district">District</Label>
          <SearchableSelect
            id="completion-district"
            value={districtName}
            onChange={(next) => {
              setDistrictName(next);
              setErrors((current) => ({ ...current, district: undefined, form: undefined }));
            }}
            options={districtOptions}
            placeholder={stateName ? "Select your District" : "Select a State first"}
            searchPlaceholder="Search districts…"
            disabled={busy || !stateName}
            invalid={Boolean(errors.district)}
          />
          <FieldError id="completion-district-error" message={errors.district} />
          <p className="text-[10.5px] leading-4 text-muted-foreground">
            Districts shown belong to the selected State.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="completion-pincode">PIN Code</Label>
          <Input
            id="completion-pincode"
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="6-digit PIN Code"
            value={pincode}
            maxLength={6}
            disabled={busy}
            aria-invalid={Boolean(errors.pincode)}
            aria-describedby="completion-pincode-error"
            className={cn(
              "h-11 text-[13px] tracking-wide",
              errors.pincode && "border-destructive focus-visible:ring-destructive/40",
            )}
            onChange={(event) => {
              setPincode(event.target.value.replace(/\D/g, "").slice(0, 6));
              setErrors((current) => ({ ...current, pincode: undefined, form: undefined }));
            }}
          />
          <FieldError id="completion-pincode-error" message={errors.pincode} />
          <p className="text-[10.5px] leading-4 text-muted-foreground">
            Enter the 6-digit postal PIN Code of your selected District.
          </p>
        </div>

        <Button type="submit" className="h-11 w-full gap-2 text-[13px]" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
          {busy ? "Generating your Member ID…" : "Generate My Member ID"}
        </Button>
      </form>
    </ScreenShell>
  );
}

function CompletionSuccess({ result }: { result: CompletionResult }) {
  const navigate = useNavigate();
  return (
    <ScreenShell>
      <div className="text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="size-9" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
          Profile completed
        </h1>
        <p role="status" className="mt-2 text-[13px] leading-6 text-muted-foreground">
          Your LifeLink Member ID has been generated successfully. Your records stay linked to this account.
        </p>
        <div className="mx-auto mt-5 w-full max-w-sm rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-800">
            Your LifeLink Member ID
          </p>
          <p
            id="generated-member-id"
            className="mt-1.5 font-mono text-lg font-extrabold tracking-wide text-emerald-950 sm:text-xl"
          >
            {result.memberId}
          </p>
        </div>
        <p className="mt-4 text-[11.5px] text-muted-foreground">
          Taking you to your Member home page…
        </p>
        <Button
          type="button"
          className="mt-4 h-11 w-full gap-2 text-[13px] sm:w-auto sm:px-8"
          onClick={() => navigate("/community/dashboard", { replace: true })}
        >
          Go to Member home
        </Button>
      </div>
    </ScreenShell>
  );
}

export default function CompleteProfilePage() {
  const status = useQuery(api.members.memberCompletionStatus, {});
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [result, setResult] = useState<CompletionResult | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => {
      navigate("/community/dashboard", { replace: true });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [result, navigate]);

  // If the backend finishes while a client response is still in flight, do not
  // leave the member stuck on a loader.
  useEffect(() => {
    if (!started || result || status === undefined || status.required) return;
    const timer = window.setTimeout(() => {
      navigate("/community/dashboard", { replace: true });
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [started, result, status, navigate]);

  if (status === undefined) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" />
          Loading your profile…
        </div>
      </main>
    );
  }

  if (result) return <CompletionSuccess result={result} />;

  if (!status.required) {
    if (started) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-background">
          <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" />
            Opening your Member home…
          </div>
        </main>
      );
    }
    // A member with a valid Member ID never sees the mandatory screen.
    return <Navigate to="/community/dashboard" replace />;
  }

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth", { replace: true });
  };

  return (
    <>
      <CompletionForm
        prefill={status.prefill}
        onStarted={setStarted}
        onCompleted={setResult}
      />
      <div className="fixed inset-x-0 bottom-4 flex justify-center px-4">
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-[11px] font-semibold text-muted-foreground shadow-sm transition-colors hover:text-primary"
        >
          <LogOut className="size-3.5" />
          Sign out{user?.email ? ` (${user.email})` : ""}
        </button>
      </div>
    </>
  );
}
