import { api } from "@/convex/_generated/api";
import { PushNotificationSettings } from "@/components/lifelink/PushNotificationSettings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { friendlyError } from "@/lib/utils";

export default function MemberNotificationsPage() {
  const settings = useQuery(api.members.mySettings);
  const updatePrefs = useMutation(api.members.updateNotificationPrefs);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetMessages = () => setError(null);

  const togglePref = async (
    key: "emailUpdates" | "appointmentReminders" | "bloodDonationInvites",
    value: boolean,
  ) => {
    resetMessages();
    setBusy(key);
    try {
      await updatePrefs({ [key]: value });
      toast.success("Notification preference saved");
    } catch (err) {
      setError(friendlyError(err, "Could not save preference."));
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
            Notifications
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
          <div className="space-y-3">
            {[
              {
                key: "emailUpdates" as const,
                label: "Email updates",
                detail: "Account, request and service updates by email.",
              },
              {
                key: "appointmentReminders" as const,
                label: "Appointment reminders",
                detail: "Reminders for upcoming hospital appointments.",
              },
              {
                key: "bloodDonationInvites" as const,
                label: "Blood donation invitations",
                detail: "Invitations from verified blood donation centres.",
              },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-muted/20 p-3.5"
              >
                <div>
                  <p className="text-[12.5px] font-semibold">{item.label}</p>
                  <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
                    {item.detail}
                  </p>
                </div>
                <Switch
                  checked={settings.notificationPrefs[item.key]}
                  disabled={busy === item.key}
                  onCheckedChange={(value) => void togglePref(item.key, value)}
                  aria-label={item.label}
                />
              </div>
            ))}
          </div>
        </section>

        <PushNotificationSettings />
      </div>
    </main>
  );
}
