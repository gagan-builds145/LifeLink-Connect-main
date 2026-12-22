import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, CheckCircle2, Loader2, Mail, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { validateEmailFormat } from "@/lib/memberValidation";
import { friendlyError } from "@/lib/utils";

export default function MemberChangeEmailPage() {
  const settings = useQuery(api.members.mySettings);
  const requestEmailChange = useMutation(api.members.requestEmailChange);
  const confirmEmailChange = useMutation(api.members.confirmEmailChange);

  const [newEmail, setNewEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailStep, setEmailStep] = useState<"request" | "verify">("request");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const resetMessages = () => {
    setError(null);
    setNotice(null);
  };

  const submitEmailRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    resetMessages();
    const emailError = validateEmailFormat(newEmail);
    if (emailError) {
      setError(emailError);
      return;
    }
    setBusy("email-request");
    try {
      await requestEmailChange({ newEmail });
      setEmailStep("verify");
      setEmailCode("");
      setNotice("Verification code sent to the new email address.");
      toast.success("Verification code sent");
    } catch (err) {
      setError(friendlyError(err, "Could not send verification code."));
    } finally {
      setBusy(null);
    }
  };

  const submitEmailConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    resetMessages();
    if (!/^\d{6}$/.test(emailCode.trim())) {
      setError("Enter the 6-digit code sent to the new email.");
      return;
    }
    setBusy("email-confirm");
    try {
      const result = await confirmEmailChange({ newEmail, code: emailCode });
      setNotice(`Email updated to ${result.email}. Your Member ID is unchanged.`);
      setEmailStep("request");
      setNewEmail("");
      setEmailCode("");
      toast.success("Email updated");
    } catch (err) {
      setError(friendlyError(err, "Could not verify the new email."));
    } finally {
      setBusy(null);
    }
  };

  if (settings === undefined) {
    return (
      <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
        <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
          <div className="h-8 w-32 animate-pulse rounded-lg bg-muted" />
          <div className="mt-5 h-44 animate-pulse rounded-3xl bg-muted" />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
      <div className="mx-auto w-full max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            Change Email
          </h1>
          <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground">
            <Link to="/settings">
              <ArrowLeft className="size-3.5" /> Back to settings
            </Link>
          </Button>
        </div>

        <section className="mt-5 rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
          <p className="text-[11.5px] leading-5 text-muted-foreground">
            Current email: <strong className="text-foreground">{settings.user.email ?? "Not set"}</strong>.
            We verify the new address with an OTP. Your Member ID stays the same.
          </p>

          {error && (
            <Alert variant="destructive" role="alert" className="mb-4 mt-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {notice && (
            <div className="mb-4 mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11.5px] leading-5 text-emerald-900">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <form className="mt-4 space-y-3" noValidate onSubmit={(event) => void submitEmailRequest(event)}>
            <div className="space-y-1.5">
              <Label htmlFor="settings-new-email">New email address</Label>
              <Input
                id="settings-new-email"
                type="email"
                autoComplete="email"
                value={newEmail}
                onChange={(event) => {
                  setNewEmail(event.target.value);
                  if (emailStep === "verify") setEmailStep("request");
                }}
              />
            </div>
            {emailStep === "request" ? (
              <Button type="submit" className="h-10 gap-2" disabled={busy === "email-request"}>
                {busy === "email-request" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Mail className="size-4" />
                )}
                Send verification code
              </Button>
            ) : null}
          </form>

          {emailStep === "verify" && (
            <form className="mt-4 space-y-3" noValidate onSubmit={(event) => void submitEmailConfirm(event)}>
              <div className="space-y-1.5">
                <Label htmlFor="settings-email-code">Verification code</Label>
                <Input
                  id="settings-email-code"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit code"
                  value={emailCode}
                  onChange={(event) => setEmailCode(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="h-10 gap-2" disabled={busy === "email-confirm"}>
                  {busy === "email-confirm" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="size-4" />
                  )}
                  Verify and update email
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={busy === "email-request"}
                  onClick={() => void submitEmailRequest({ preventDefault: () => undefined } as React.FormEvent)}
                >
                  Resend code
                </Button>
              </div>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
