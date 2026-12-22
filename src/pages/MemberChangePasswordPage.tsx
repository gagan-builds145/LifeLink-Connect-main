import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Lock } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { validatePassword, validatePasswordConfirmation } from "@/lib/memberValidation";
import { cn, friendlyError } from "@/lib/utils";

export default function MemberChangePasswordPage() {
  const settings = useQuery(api.members.mySettings);
  const changePassword = useMutation(api.members.changePassword);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const resetMessages = () => {
    setError(null);
    setNotice(null);
  };

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    resetMessages();
    if (!currentPassword) {
      setError("Please enter your current password.");
      return;
    }
    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    const confirmError = validatePasswordConfirmation(newPassword, confirmPassword);
    if (confirmError) {
      setError(confirmError);
      return;
    }
    setBusy(true);
    try {
      await changePassword({ currentPassword, newPassword, confirmPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice("Password updated successfully.");
      toast.success("Password updated");
    } catch (err) {
      setError(friendlyError(err, "Could not update password."));
    } finally {
      setBusy(false);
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
            Change Password
          </h1>
          <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground">
            <Link to="/settings">
              <ArrowLeft className="size-3.5" /> Back to settings
            </Link>
          </Button>
        </div>

        <section className="mt-5 rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
          {error && (
            <Alert variant="destructive" role="alert" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {notice && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11.5px] leading-5 text-emerald-900">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <form className="space-y-4" noValidate onSubmit={(event) => void submitPassword(event)}>
            <div className="space-y-1.5">
              <Label htmlFor="settings-current-password">Current password</Label>
              <div className="relative">
                <Input
                  id="settings-current-password"
                  type={showCurrentPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                  aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                >
                  {showCurrentPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="settings-new-password">New password</Label>
              <div className="relative">
                <Input
                  id="settings-new-password"
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                  aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                >
                  {showNewPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <p className="text-[10.5px] leading-4 text-muted-foreground">
                At least 8 characters with uppercase, lowercase, number and special character.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="settings-confirm-password">Confirm new password</Label>
              <div className="relative">
                <Input
                  id="settings-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                >
                  {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>
            <Button type="submit" className="h-10 gap-2" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
              Update password
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}

