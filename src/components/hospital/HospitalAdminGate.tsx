import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@/lib/utils";
import { useMutation } from "convex/react";
import { AlertTriangle, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

export type HospitalAdminStatus = {
  configured: boolean;
  unlocked: boolean;
  expiresAt: number | null;
  email: string | null;
  organizationName: string;
};

/** Password + email OTP gate shared by the hospital admin tabs and command centre. */
export function HospitalAdminGate({
  status,
  notice,
}: {
  status: HospitalAdminStatus;
  notice?: string | null;
}) {
  const requestOtp = useMutation(api.hospitalAdmin.requestOtp);
  const setupPassword = useMutation(api.hospitalAdmin.setupPassword);
  const unlock = useMutation(api.hospitalAdmin.unlock);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otp, setOtp] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState<"code" | "submit" | null>(null);

  const sendCode = async () => {
    setBusy("code");
    try {
      await requestOtp({});
      setCodeSent(true);
      toast.success("Code sent", {
        description: `We emailed a 6-digit code to ${status.email ?? "your account email"}.`,
      });
    } catch (error) {
      toast.error("Could not send the code", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!status.configured && password !== confirm) {
      toast.error("The two passwords do not match.");
      return;
    }
    setBusy("submit");
    try {
      if (status.configured) {
        await unlock({ password, otp });
      } else {
        await setupPassword({ password, otp });
      }
      toast.success("Hospital admin unlocked");
      setPassword("");
      setConfirm("");
      setOtp("");
    } catch (error) {
      toast.error("Could not unlock hospital admin", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(160deg,#f5fafd_0%,#ffffff_50%,#eef9f7_100%)] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_32px_80px_-52px_rgba(8,26,48,0.5)] sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
            <Lock className="size-5" />
          </div>
          <Link
            to="/hospital/command-center"
            className="rounded-lg px-2 py-1 text-[10.5px] font-semibold text-slate-500 transition-colors hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            Hospital command centre
          </Link>
        </div>
        <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.2em] text-sky-700">
          {status.organizationName}
        </p>
        <h1 className="mt-1 font-display text-[22px] font-extrabold text-[#0b1f3a]">
          {status.configured ? "Unlock hospital admin" : "Set up hospital admin"}
        </h1>
        <p className="mt-1.5 text-[11.5px] leading-5 text-slate-500">
          {status.configured
            ? "The command centre needs both the admin password and a 6-digit code sent to your email."
            : "Create the admin password for this hospital. After that, sign in with the password and a 6-digit email code every time."}
        </p>

        {notice ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[10.5px] leading-4 text-amber-950"
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        ) : null}

        <form className="mt-5 space-y-3" onSubmit={(event) => void submit(event)}>
          <div className="space-y-1.5">
            <Label htmlFor="admin-password">Admin password</Label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters with a number"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          {!status.configured && (
            <div className="space-y-1.5">
              <Label htmlFor="admin-password-confirm">Confirm password</Label>
              <Input
                id="admin-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[140px] flex-1 space-y-1.5">
              <Label htmlFor="admin-otp">Email code</Label>
              <Input
                id="admin-otp"
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit code"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-9 text-[11.5px]"
              disabled={busy != null}
              onClick={() => void sendCode()}
            >
              {busy === "code" && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Send code
            </Button>
          </div>
          {codeSent && (
            <p className="text-[10.5px] text-slate-500">
              Code sent to {status.email ?? "your email"}. It expires in 10 minutes. Check spam if
              you do not see it.
            </p>
          )}
          <Button
            type="submit"
            className="h-10 w-full gap-2 bg-sky-700 text-white hover:bg-sky-600"
            disabled={busy != null || !password || !otp.trim() || (!status.configured && !confirm)}
          >
            {busy === "submit" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ShieldCheck className="size-4" />
            )}
            {status.configured ? "Unlock hospital admin" : "Set password and unlock"}
          </Button>
        </form>
        <p className="mt-4 text-[10.5px] leading-5 text-slate-500">
          This admin lock protects hospital operations and billing data. The rest of the hospital
          dashboard keeps working as before.
        </p>
      </div>
    </div>
  );
}
