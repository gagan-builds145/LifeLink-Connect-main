import { api } from "@/convex/_generated/api";
import { AuthShell } from "@/components/lifelink/AuthShell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import {
  clearAuthProgress,
  resendSecondsRemaining,
  startAuthProgress,
  readAuthProgress,
} from "@/lib/auth-progress";
import {
  findDistrict,
  findState,
  INDIA_STATES,
  validateGeographySelection,
} from "@/lib/geography";
import {
  validateAadhaar,
  validateDateOfBirth,
  validateEmailFormat,
  validateFullName,
  validatePassword,
  validatePasswordConfirmation,
  validatePhone,
} from "@/lib/memberValidation";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";

type FieldErrors = Partial<
  Record<
    | "fullName"
    | "phone"
    | "aadhaar"
    | "dateOfBirth"
    | "state"
    | "district"
    | "pincode"
    | "password"
    | "passwordConfirm",
    string
  >
>;

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1 text-[10.5px] font-medium leading-4 text-destructive">{message}</p>
  );
}

const FIELD_IDS: Record<keyof FieldErrors, string> = {
  fullName: "member-full-name",
  phone: "member-phone",
  aadhaar: "member-aadhaar",
  dateOfBirth: "member-dob",
  state: "member-state",
  district: "member-district",
  pincode: "member-pincode",
  password: "member-password",
  passwordConfirm: "member-password-confirm",
};

export default function MemberSignup() {
  const { signIn, isAuthenticated, isLoading, user } = useAuth();
  const navigate = useNavigate();
  const registerMember = useMutation(api.members.registerMember);
  const registrationState = useQuery(
    api.members.myRegistrationState,
    isAuthenticated && !isLoading ? {} : "skip",
  );

  const [restored] = useState(() => readAuthProgress());
  const [step, setStep] = useState<"email" | "code" | "details">(
    restored ? "code" : "email",
  );
  const [email, setEmail] = useState(restored?.email ?? "");
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(() =>
    restored ? resendSecondsRemaining(restored) : 0,
  );
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    aadhaar: "",
    dateOfBirth: "",
    state: "",
    district: "",
    pincode: "",
    password: "",
    passwordConfirm: "",
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  // Prevents the registered-account redirect from firing while this tab is
  // moving to the optional profile-photo step right after account creation.
  const justRegistered = useRef(false);
  // Once the email OTP has produced a verified session, show the details form
  // without syncing state inside an effect.
  const stage =
    isAuthenticated && !isLoading && registrationState?.registered === false
      ? "details"
      : step;

  const today = new Date().toISOString().slice(0, 10);
  const selectedState = useMemo(() => findState(form.state), [form.state]);
  const selectedDistrict = useMemo(
    () => (selectedState ? findDistrict(selectedState, form.district) : null),
    [selectedState, form.district],
  );
  const districts = selectedState?.districts ?? [];
  const pincodes = selectedDistrict?.pincodes ?? [];

  useEffect(() => {
    if (!resendIn) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (justRegistered.current) return;
    if (!isLoading && isAuthenticated && registrationState?.registered) {
      navigate("/community/dashboard", { replace: true });
    }
  }, [isLoading, isAuthenticated, registrationState?.registered, navigate]);

  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (key in fieldErrors) {
      setFieldErrors((current) => ({ ...current, [key]: undefined }));
    }
    if (formError) setFormError(null);
  };

  const changeState = (value: string) => {
    setForm((current) => ({
      ...current,
      state: value,
      district: "",
      pincode: "",
    }));
    setFieldErrors((current) => ({
      ...current,
      state: undefined,
      district: undefined,
      pincode: undefined,
    }));
    setFormError(null);
  };

  const requestCode = async (address: string, resend = false) => {
    setOtpError(null);
    const invalid = validateEmailFormat(address);
    if (invalid) {
      setOtpError(invalid);
      return;
    }
    setOtpBusy(true);
    try {
      const data = new FormData();
      data.set("email", address.trim().toLowerCase());
      await signIn("email-otp", data);
      setEmail(address.trim().toLowerCase());
      setStep("code");
      startAuthProgress(address.trim().toLowerCase());
      setResendIn(45);
      toast.success(resend ? "New code requested" : "Verification code sent", {
        description: "Enter the 6-digit code from your email.",
      });
    } catch (error) {
      setOtpError(friendlyError(error, "Could not send the verification code."));
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyCode = async () => {
    setOtpError(null);
    if (code.length !== 6) {
      setOtpError("Enter the 6-digit code from the email.");
      return;
    }
    setOtpBusy(true);
    try {
      const data = new FormData();
      data.set("email", email);
      data.set("code", code);
      await signIn("email-otp", data);
      clearAuthProgress();
      setStep("details");
      toast.success("Email verified");
    } catch (error) {
      setOtpError(
        friendlyError(error, "That code is not correct or has expired. Request a new code."),
      );
      setCode("");
    } finally {
      setOtpBusy(false);
    }
  };

  const validateAll = (): FieldErrors => {
    const errors: FieldErrors = {};
    const fullName = validateFullName(form.fullName);
    if (fullName) errors.fullName = fullName;
    const phone = validatePhone(form.phone);
    if (phone) errors.phone = phone;
    const aadhaar = validateAadhaar(form.aadhaar);
    if (aadhaar) errors.aadhaar = aadhaar;
    const dob = validateDateOfBirth(form.dateOfBirth);
    if (dob) errors.dateOfBirth = dob;
    if (!form.state || !findState(form.state)) errors.state = "Please select your state.";
    const district = selectedState ? findDistrict(selectedState, form.district) : null;
    if (!district) errors.district = "Please select your district.";
    if (!form.pincode) {
      errors.pincode = "Please select a valid PIN code.";
    } else {
      const geo = validateGeographySelection(form.state, form.district, form.pincode);
      if (!geo.ok) errors.pincode = geo.error;
    }
    const password = validatePassword(form.password);
    if (password) errors.password = password;
    const confirm = validatePasswordConfirmation(form.password, form.passwordConfirm);
    if (confirm) {
      errors.passwordConfirm = confirm;
    } else if (!form.passwordConfirm) {
      errors.passwordConfirm = "Please confirm your password.";
    }
    return errors;
  };

  const submitDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const errors = validateAll();
    setFieldErrors(errors);
    const firstKey = Object.keys(errors).find(
      (key) => errors[key as keyof FieldErrors],
    ) as keyof FieldErrors | undefined;
    if (firstKey) {
      const message = errors[firstKey]!;
      setFormError(message);
      const field = document.getElementById(FIELD_IDS[firstKey]);
      field?.focus();
      field?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setBusy(true);
    justRegistered.current = true;
    try {
      const state = findState(form.state);
      const district = state ? findDistrict(state, form.district) : null;
      const result = await registerMember({
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        aadhaar: form.aadhaar.trim(),
        dateOfBirth: form.dateOfBirth,
        state: state?.name ?? form.state,
        district: district?.name ?? form.district,
        pincode: form.pincode,
        password: form.password,
        passwordConfirm: form.passwordConfirm,
      });
      toast.success("Account created", {
        description: `Your Member ID is ${result.memberId}.`,
      });
      navigate("/signup/member/photo", {
        replace: true,
        state: { memberId: result.memberId },
      });
    } catch (error) {
      justRegistered.current = false;
      const message = friendlyError(error, "Could not create your account.");
      setFormError(message);
      toast.error("Could not create account", { description: message });
    } finally {
      setBusy(false);
    }
  };

  const inputClass = (key: keyof FieldErrors) =>
    cn(fieldErrors[key] && "border-destructive focus-visible:ring-destructive/40");

  return (
    <AuthShell
      variant="light"
      eyebrow="Member registration"
      asideTitle="Your health, one identity."
      asideBody="Verify your email, add your details, and get a permanent Member ID that works across every LifeLink service."
    >
      <div className="w-full max-w-xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <Link
            to="/signup"
            className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="size-3.5" /> Back
          </Link>
          <div className="flex items-center gap-1.5" aria-label="Registration progress">
            {["Email", "Details", "Photo"].map((label, index) => {
              const activeStep = stage === "details" ? 2 : 1;
              const current = index + 1 === activeStep;
              const done = index + 1 < activeStep;
              return (
                <span
                  key={label}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em]",
                    current
                      ? "bg-primary text-primary-foreground"
                      : done
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {index + 1}. {label}
                </span>
              );
            })}
          </div>
        </div>

        <div className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
            {stage === "email"
              ? "Step 1 · Verify email"
              : stage === "code"
                ? "Step 1 · Enter code"
                : "Step 2 · Your details"}
          </p>
          <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight sm:text-3xl">
            {stage === "email"
              ? "Create your Member account"
              : stage === "code"
                ? "Check your inbox"
                : "Tell us about yourself"}
          </h1>

          {(stage === "email" || stage === "code") && (
            <div className="mt-5 space-y-5">
              {otpError && (
                <Alert variant="destructive" role="alert">
                  <AlertTriangle className="size-4" />
                  <AlertDescription>{otpError}</AlertDescription>
                </Alert>
              )}
              {stage === "email" ? (
                <form
                  className="space-y-4"
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    void requestCode(email);
                  }}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="member-email">Email address</Label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="member-email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        className="h-11 pl-9"
                        disabled={otpBusy}
                      />
                    </div>
                    <p className="text-[11px] leading-5 text-muted-foreground">
                      We will send a 6-digit code to verify this email.
                    </p>
                  </div>
                  <Button type="submit" className="h-11 w-full gap-2" disabled={otpBusy}>
                    {otpBusy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
                    {otpBusy ? "Sending code…" : "Send verification code"}
                  </Button>
                </form>
              ) : (
                <div className="space-y-4">
                  <p className="text-[12.5px] leading-5 text-muted-foreground">
                    Enter the 6-digit code sent to{" "}
                    <strong className="text-foreground">{email}</strong>.
                  </p>
                  <InputOTP
                    maxLength={6}
                    value={code}
                    onChange={setCode}
                    disabled={otpBusy}
                    aria-label="Email verification code"
                  >
                    <InputOTPGroup className="w-full justify-between">
                      {[0, 1, 2, 3, 4, 5].map((index) => (
                        <InputOTPSlot key={index} index={index} className="size-11 text-base" />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                  <Button
                    type="button"
                    className="h-11 w-full gap-2"
                    disabled={otpBusy || code.length !== 6}
                    onClick={() => void verifyCode()}
                  >
                    {otpBusy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                    Verify email and continue
                  </Button>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <button
                      type="button"
                      className="font-semibold text-muted-foreground hover:text-primary"
                      disabled={otpBusy}
                      onClick={() => {
                        setStep("email");
                        setCode("");
                        setOtpError(null);
                      }}
                    >
                      Change email
                    </button>
                    <button
                      type="button"
                      className="font-semibold text-primary disabled:text-muted-foreground"
                      disabled={otpBusy || resendIn > 0}
                      onClick={() => void requestCode(email, true)}
                    >
                      {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {stage === "details" && isAuthenticated && (
            <form className="mt-5 space-y-4" noValidate onSubmit={(event) => void submitDetails(event)}>
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11.5px] font-medium text-emerald-900">
                <ShieldCheck className="size-4 shrink-0" />
                Email verified: {user?.email ?? email}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={FIELD_IDS.fullName}>Full Name</Label>
                <Input
                  id={FIELD_IDS.fullName}
                  value={form.fullName}
                  onChange={(event) => update("fullName", event.target.value)}
                  placeholder="Your real name"
                  autoComplete="name"
                  className={inputClass("fullName")}
                  aria-invalid={Boolean(fieldErrors.fullName)}
                />
                <FieldError message={fieldErrors.fullName} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={FIELD_IDS.phone}>Phone Number</Label>
                <Input
                  id={FIELD_IDS.phone}
                  type="tel"
                  inputMode="tel"
                  value={form.phone}
                  onChange={(event) => update("phone", event.target.value)}
                  placeholder="+91 98765 43210"
                  autoComplete="tel"
                  className={inputClass("phone")}
                  aria-invalid={Boolean(fieldErrors.phone)}
                />
                <FieldError message={fieldErrors.phone} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={FIELD_IDS.aadhaar}>Aadhaar Number</Label>
                <Input
                  id={FIELD_IDS.aadhaar}
                  inputMode="numeric"
                  value={form.aadhaar}
                  onChange={(event) => update("aadhaar", event.target.value)}
                  placeholder="12-digit Aadhaar number"
                  autoComplete="off"
                  maxLength={14}
                  className={inputClass("aadhaar")}
                  aria-invalid={Boolean(fieldErrors.aadhaar)}
                />
                <FieldError message={fieldErrors.aadhaar} />
                <p className="text-[10.5px] leading-4 text-muted-foreground">
                  We store only a secure token and the last 4 digits. This does not claim UIDAI verification.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={FIELD_IDS.dateOfBirth}>Date of Birth</Label>
                <Input
                  id={FIELD_IDS.dateOfBirth}
                  type="date"
                  max={today}
                  min="1900-01-01"
                  value={form.dateOfBirth}
                  onChange={(event) => update("dateOfBirth", event.target.value)}
                  className={inputClass("dateOfBirth")}
                  aria-invalid={Boolean(fieldErrors.dateOfBirth)}
                />
                <FieldError message={fieldErrors.dateOfBirth} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={FIELD_IDS.state}>State</Label>
                  <Input
                    id={FIELD_IDS.state}
                    list="member-state-options"
                    value={form.state}
                    onChange={(event) => changeState(event.target.value)}
                    placeholder="Search state or UT"
                    autoComplete="address-level1"
                    className={inputClass("state")}
                    aria-invalid={Boolean(fieldErrors.state)}
                  />
                  <FieldError message={fieldErrors.state} />
                  <datalist id="member-state-options">
                    {INDIA_STATES.map((state) => (
                      <option key={state.code} value={state.name} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={FIELD_IDS.district}>District</Label>
                  <Input
                    id={FIELD_IDS.district}
                    list="member-district-options"
                    value={form.district}
                    onChange={(event) => {
                      update("district", event.target.value);
                      setForm((current) => ({ ...current, pincode: "" }));
                    }}
                    placeholder={selectedState ? "Search district" : "Select state first"}
                    disabled={!selectedState}
                    className={inputClass("district")}
                    aria-invalid={Boolean(fieldErrors.district)}
                  />
                  <FieldError message={fieldErrors.district} />
                  <datalist id="member-district-options">
                    {districts.map((district) => (
                      <option key={district.code} value={district.name} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={FIELD_IDS.pincode}>PIN Code</Label>
                <Input
                  id={FIELD_IDS.pincode}
                  list="member-pin-options"
                  value={form.pincode}
                  onChange={(event) => update("pincode", event.target.value)}
                  placeholder={selectedDistrict ? "Search PIN code" : "Select district first"}
                  inputMode="numeric"
                  disabled={!selectedDistrict}
                  className={inputClass("pincode")}
                  aria-invalid={Boolean(fieldErrors.pincode)}
                />
                <FieldError message={fieldErrors.pincode} />
                <datalist id="member-pin-options">
                  {pincodes.map((pincode) => (
                    <option key={pincode} value={pincode} />
                  ))}
                </datalist>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={FIELD_IDS.password}>Set Password</Label>
                  <div className="relative">
                    <Input
                      id={FIELD_IDS.password}
                      type={showPassword ? "text" : "password"}
                      value={form.password}
                      onChange={(event) => update("password", event.target.value)}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                      className={cn("pr-10", inputClass("password"))}
                      aria-invalid={Boolean(fieldErrors.password)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <FieldError message={fieldErrors.password} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={FIELD_IDS.passwordConfirm}>Confirm Password</Label>
                  <div className="relative">
                    <Input
                      id={FIELD_IDS.passwordConfirm}
                      type={showConfirm ? "text" : "password"}
                      value={form.passwordConfirm}
                      onChange={(event) => update("passwordConfirm", event.target.value)}
                      placeholder="Repeat password"
                      autoComplete="new-password"
                      className={cn("pr-10", inputClass("passwordConfirm"))}
                      aria-invalid={Boolean(fieldErrors.passwordConfirm)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((value) => !value)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                      aria-label={showConfirm ? "Hide password" : "Show password"}
                    >
                      {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <FieldError message={fieldErrors.passwordConfirm} />
                </div>
              </div>
              <ul className="grid gap-1 text-[10.5px] leading-4 text-muted-foreground sm:grid-cols-2">
                <li>At least 8 characters</li>
                <li>One uppercase and one lowercase letter</li>
                <li>One number</li>
                <li>One special character such as @, ! or #</li>
              </ul>

              <div aria-live="polite" className="min-h-1">
                {formError && (
                  <Alert variant="destructive" role="alert">
                    <AlertTriangle className="size-4" />
                    <AlertDescription>{formError}</AlertDescription>
                  </Alert>
                )}
              </div>

              <Button type="submit" className="h-11 w-full gap-2" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <UserRound className="size-4" />}
                {busy ? "Creating your account…" : "Create Account"}
              </Button>
              <p className="text-center text-[10.5px] leading-5 text-muted-foreground">
                Your Member ID uses your state and district, never your PIN code. It stays permanent.
              </p>
            </form>
          )}

          {stage === "details" && !isAuthenticated && !isLoading && (
            <div className="mt-5 space-y-3">
              <Alert variant="destructive">
                <AlertTriangle className="size-4" />
                <AlertDescription>
                  Verify your email first to continue. You cannot open this form without a verified email.
                </AlertDescription>
              </Alert>
              <Button className="w-full" onClick={() => setStep("email")}>
                Verify email
              </Button>
            </div>
          )}
        </div>
      </div>
    </AuthShell>
  );
}
