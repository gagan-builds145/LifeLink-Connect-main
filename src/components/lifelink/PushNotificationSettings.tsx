import { api } from "@/convex/_generated/api";
import { InstallLifeLinkButton } from "@/components/lifelink/PwaInstallPrompt";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  PROMO_FREQUENCY_OPTIONS,
  PROMO_INTEREST_OPTIONS,
  PUSH_CATEGORY_OPTIONS,
  detectPlatform,
  endpointTail,
  getCurrentPushSubscription,
  getNotificationPermission,
  getPushSupportState,
  isStandaloneApp,
  subscribeToPush,
  subscriptionToPayload,
  unsubscribeCurrentDevice,
} from "@/lib/pwa";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  BellRing,
  CheckCircle2,
  Loader2,
  Megaphone,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

function platformName(platform: string | null, userAgent: string | null) {
  if (platform === "ios") return "iPhone / iPad";
  if (platform === "android") return "Android";
  if (platform === "windows") return "Windows PC";
  if (platform === "macos") return "Mac";
  if (platform === "linux") return "Linux device";
  if (userAgent) {
    if (/iPhone|iPad|iPod/i.test(userAgent)) return "iPhone / iPad";
    if (/Android/i.test(userAgent)) return "Android";
    if (/Windows/i.test(userAgent)) return "Windows PC";
    if (/Macintosh/i.test(userAgent)) return "Mac";
    if (/Linux/i.test(userAgent)) return "Linux device";
  }
  return "Device";
}

function formatWhen(value: number | null | undefined) {
  if (!value) return "Not yet";
  return new Date(value).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function PushNotificationSettings() {
  const settings = useQuery(api.push.getSettings);
  const devices = useQuery(api.push.mySubscriptions);
  const serverPublicKey = useQuery(api.push.getPublicKey);

  const updateSettings = useMutation(api.push.updateSettings);
  const registerSubscription = useMutation(api.push.registerSubscription);
  const removeSubscription = useMutation(api.push.removeSubscription);
  const removeSubscriptionByEndpoint = useMutation(api.push.removeSubscriptionByEndpoint);
  const requestTestNotification = useMutation(api.push.requestTestNotification);

  const [support, setSupport] = useState(() => getPushSupportState());
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    getNotificationPermission(),
  );
  const [localSubscribed, setLocalSubscribed] = useState(false);
  const [localEndpointTail, setLocalEndpointTail] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getCurrentPushSubscription().then((subscription) => {
      if (!active) return;
      if (subscription) {
        setLocalSubscribed(true);
        setLocalEndpointTail(endpointTail(subscription.endpoint));
      } else {
        setLocalSubscribed(false);
        setLocalEndpointTail(null);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const activeDevices = (devices ?? []).filter((device) => device.active);
  const expiredDevices = (devices ?? []).filter((device) => !device.active);
  const currentDeviceRegistered =
    localEndpointTail != null &&
    activeDevices.some((device) => device.endpointTail === localEndpointTail);
  const masterEnabled = settings?.enabled ?? true;

  const statusLabel = (() => {
    if (support === "unsupported") return "Unsupported browser";
    if (support === "needs-install") return "Install required";
    if (permission === "denied") return "Permission denied";
    if (!masterEnabled) return "Paused";
    if (permission === "granted" && localSubscribed && currentDeviceRegistered) return "Enabled";
    if (expiredDevices.length > 0 && activeDevices.length === 0) return "Subscription expired";
    return "Not enabled";
  })();

  const statusTone =
    statusLabel === "Enabled"
      ? "border-teal-200 bg-teal-50 text-teal-800"
      : statusLabel === "Not enabled"
        ? "border-sky-200 bg-sky-50 text-sky-800"
        : "border-amber-200 bg-amber-50 text-amber-800";

  const enableThisDevice = async () => {
    setError(null);
    const supportNow = getPushSupportState();
    setSupport(supportNow);
    if (supportNow === "unsupported") {
      setError("This browser does not support Web Push notifications.");
      return;
    }
    if (supportNow === "needs-install") {
      setError(
        "Install LifeLink on your Home Screen first. Then open the installed app and enable notifications here.",
      );
      return;
    }
    setBusy("enable");
    try {
      // Must stay tied to the button click for browser permission prompts.
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);
      if (nextPermission !== "granted") {
        if (nextPermission === "denied") {
          setError(
            "Notifications are blocked for LifeLink. Open your browser site settings and allow notifications, then try again.",
          );
        }
        return;
      }
      const publicKey =
        ((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? "").trim() ||
        serverPublicKey ||
        "";
      if (!publicKey) {
        setError(
          "Push notifications are not configured yet. Add VAPID keys to the deployment to enable them.",
        );
        return;
      }
      const subscription = await subscribeToPush(publicKey);
      if (!subscription) {
        setError("This browser could not create a push subscription for this device.");
        return;
      }
      const payload = subscriptionToPayload(subscription);
      await registerSubscription({
        endpoint: payload.endpoint,
        p256dh: payload.p256dh,
        auth: payload.auth,
        userAgent: navigator.userAgent.slice(0, 300),
        platform: detectPlatform(),
        installed: isStandaloneApp(),
      });
      await updateSettings({ enabled: true });
      setLocalSubscribed(true);
      setLocalEndpointTail(endpointTail(subscription.endpoint));
      toast.success("Notifications enabled", {
        description: "This device is registered for LifeLink notifications.",
      });
    } catch (err) {
      const message = friendlyError(err, "Could not enable notifications.");
      setError(message);
      toast.error("Could not enable notifications", { description: message });
    } finally {
      setBusy(null);
    }
  };

  const disableThisDevice = async () => {
    setError(null);
    setBusy("disable");
    try {
      const subscription = await getCurrentPushSubscription();
      if (subscription) {
        await removeSubscriptionByEndpoint({ endpoint: subscription.endpoint });
      }
      await unsubscribeCurrentDevice();
      setLocalSubscribed(false);
      setLocalEndpointTail(null);
      toast("Notifications disabled on this device");
    } catch (err) {
      setError(friendlyError(err, "Could not disable notifications on this device."));
    } finally {
      setBusy(null);
    }
  };

  const toggleMaster = async (value: boolean) => {
    setError(null);
    setBusy("master");
    try {
      await updateSettings({ enabled: value });
      toast.success(value ? "Notifications allowed" : "Notifications paused on all devices");
    } catch (err) {
      setError(friendlyError(err, "Could not save notification setting."));
    } finally {
      setBusy(null);
    }
  };

  const removeDevice = async (subscriptionId: string, tail: string, active: boolean) => {
    setError(null);
    setBusy(`device-${subscriptionId}`);
    try {
      await removeSubscription({
        subscriptionId: subscriptionId as Parameters<typeof removeSubscription>[0]["subscriptionId"],
      });
      if (localEndpointTail && tail === localEndpointTail) {
        await unsubscribeCurrentDevice();
        setLocalSubscribed(false);
        setLocalEndpointTail(null);
      }
      toast(active ? "Device removed" : "Expired device removed");
    } catch (err) {
      setError(friendlyError(err, "Could not remove this device."));
    } finally {
      setBusy(null);
    }
  };

  const toggleCategory = async (key: string, value: boolean) => {
    setError(null);
    setBusy(`category-${key}`);
    try {
      await updateSettings({
        categories: { [key]: value } as Parameters<typeof updateSettings>[0]["categories"],
      });
    } catch (err) {
      setError(friendlyError(err, "Could not save notification category."));
    } finally {
      setBusy(null);
    }
  };

  const savePromo = async (patch: {
    promotionalEnabled?: boolean;
    promotionalInterests?: string[];
    promotionalFrequency?: "paused" | "weekly_one" | "weekly_two";
  }) => {
    setError(null);
    setBusy("promo");
    try {
      await updateSettings(patch as Parameters<typeof updateSettings>[0]);
    } catch (err) {
      setError(friendlyError(err, "Could not save promotional notification settings."));
    } finally {
      setBusy(null);
    }
  };

  const sendTest = async () => {
    setError(null);
    setBusy("test");
    try {
      const result = await requestTestNotification({});
      toast.success("Test notification queued", {
        description: `${result.queued} device(s). Delivery can take up to a minute. Keep the app installed to receive it outside the browser.`,
      });
    } catch (err) {
      setError(friendlyError(err, "Could not send the test notification."));
    } finally {
      setBusy(null);
    }
  };

  const serviceCategories = settings?.categories;
  const promoEnabled = settings?.promotionalEnabled ?? false;
  const promoInterests = settings?.promotionalInterests ?? [];
  const promoFrequency = settings?.promotionalFrequency ?? "weekly_two";

  return (
    <div className="mt-5 space-y-5">
      <section className="rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 ring-1 ring-rose-200">
              <BellRing className="size-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-900">
                Device notifications (Web Push)
              </h2>
              <p className="mt-0.5 text-[11.5px] leading-5 text-slate-600">
                Receive appointment, ambulance, lab report, donation and account alerts even when
                the LifeLink website is closed. Push works without email or SMS.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] ${statusTone}`}
          >
            {statusLabel}
          </span>
        </div>

        {error && (
          <Alert variant="destructive" role="alert" className="mt-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {support === "unsupported" && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-[11.5px] leading-5 text-amber-900">
            This browser does not support Web Push notifications. Use a current version of Chrome or
            Edge on Android, Windows, macOS or Linux, Safari on macOS, or an installed LifeLink app
            on iPhone/iPad (iOS/iPadOS 16.4+). LifeLink never claims push support where the browser
            does not provide it.
          </div>
        )}

        {support === "needs-install" && (
          <div className="mt-4 space-y-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-[11.5px] leading-5 text-sky-900">
            <p className="font-semibold">
              On iPhone and iPad, notifications work only in the installed LifeLink app.
            </p>
            <p>
              Install LifeLink first: tap the Share button in Safari, choose{" "}
              <strong>Add to Home Screen</strong>, then open LifeLink from the Home Screen. After
              that, come back to this screen inside the installed app and enable notifications.
            </p>
            <InstallLifeLinkButton />
          </div>
        )}

        {support === "ready" && permission === "denied" && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-[11.5px] leading-5 text-amber-900">
            Notifications are blocked for LifeLink in this browser. Open the site settings (the lock
            or tune icon near the address bar), set Notifications to <strong>Allow</strong>, then
            reload this page. LifeLink will not ask again while permission is blocked.
          </div>
        )}

        {support === "ready" && permission !== "denied" && (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-[linear-gradient(120deg,#fff1f2_0%,#ffffff_55%,#f0f9ff_100%)] p-4 sm:p-5">
            {permission === "granted" && localSubscribed && currentDeviceRegistered ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-teal-600" />
                  <div>
                    <p className="text-[12.5px] font-bold text-slate-900">
                      Notifications are enabled on this device
                    </p>
                    <p className="mt-0.5 text-[10.5px] leading-4 text-slate-600">
                      {masterEnabled
                        ? "LifeLink can send alerts to this device. Use the test button to confirm delivery."
                        : "Notifications are paused on all devices. Turn them back on below."}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 text-[11px]"
                    disabled={busy != null || !masterEnabled}
                    onClick={() => void sendTest()}
                  >
                    {busy === "test" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <BellRing className="size-3.5" />
                    )}
                    Send test notification
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-[11px]"
                    disabled={busy != null}
                    onClick={() => void disableThisDevice()}
                  >
                    Disable on this device
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-display text-[16px] font-extrabold text-slate-900">
                    Stay connected with LifeLink!
                  </p>
                  <p className="mt-1 max-w-xl text-[11.5px] leading-5 text-slate-600">
                    Receive appointment confirmations, lab report updates, ambulance status and
                    important healthcare notifications directly on your device.
                  </p>
                  {permission === "granted" && localSubscribed && !currentDeviceRegistered && (
                    <p className="mt-1 text-[10.5px] font-medium text-amber-700">
                      This browser is subscribed, but the device is not registered on your account.
                      Select Enable Notifications to register it again.
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-9 w-fit shrink-0 gap-1.5"
                  disabled={busy != null}
                  onClick={() => void enableThisDevice()}
                >
                  {busy === "enable" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <BellRing className="size-3.5" />
                  )}
                  Enable Notifications
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-border bg-muted/20 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[12px] font-semibold">Allow notifications on all my devices</p>
            <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
              When paused, LifeLink stops sending push notifications to every registered device,
              without removing them.
            </p>
          </div>
          <Switch
            checked={masterEnabled}
            disabled={busy === "master" || settings === undefined}
            onCheckedChange={(value) => void toggleMaster(value)}
            aria-label="Allow notifications on all my devices"
          />
        </div>
      </section>

      <section className="rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[15px] font-extrabold text-slate-900">
              Registered devices
            </h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              One account can receive notifications on several devices. Remove a device to stop its
              notifications immediately.
            </p>
          </div>
          <Smartphone className="size-4 shrink-0 text-sky-700" />
        </div>
        {devices === undefined ? (
          <div className="mt-4 flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading devices…
          </div>
        ) : devices.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-muted/20 px-3 py-5 text-center text-[11.5px] text-muted-foreground">
            No devices registered yet.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {devices.map((device) => {
              const isCurrent =
                localEndpointTail != null && device.endpointTail === localEndpointTail;
              return (
                <li
                  key={String(device._id)}
                  className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/20 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold">
                      {platformName(device.platform, device.userAgent)}
                      {isCurrent && (
                        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-teal-800 ring-1 ring-teal-200">
                          This device
                        </span>
                      )}
                      {device.installed && (
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-sky-800 ring-1 ring-sky-200">
                          Installed app
                        </span>
                      )}
                      {!device.active && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-amber-800 ring-1 ring-amber-200">
                          Expired
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      Added {formatWhen(device.createdAt)} · Last delivery accepted{" "}
                      {formatWhen(device.lastSuccessAt)}
                      {!device.active && device.deactivatedReason
                        ? ` · ${device.deactivatedReason.replace(/_/g, " ")}`
                        : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 w-fit gap-1.5 text-[10.5px] text-rose-700"
                    disabled={busy != null}
                    onClick={() =>
                      void removeDevice(String(device._id), device.endpointTail, device.active)
                    }
                  >
                    {busy === `device-${String(device._id)}` ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Trash2 className="size-3" />
                    )}
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {expiredDevices.length > 0 && (
          <p className="mt-3 text-[10.5px] leading-4 text-amber-700">
            Expired devices can no longer receive notifications. Remove them and enable
            notifications again on that device.
          </p>
        )}
      </section>

      <section className="rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
        <h2 className="font-display text-[15px] font-extrabold text-slate-900">
          Notification categories
        </h2>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          Choose which service updates can be pushed to your devices. Medical details are never
          shown on the lock screen.
        </p>
        <div className="mt-3 space-y-2.5">
          {PUSH_CATEGORY_OPTIONS.map((option) => (
            <div
              key={option.key}
              className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-muted/20 p-3.5"
            >
              <div>
                <p className="text-[12px] font-semibold">{option.label}</p>
                <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
                  {option.detail}
                </p>
              </div>
              <Switch
                checked={serviceCategories?.[option.key] ?? true}
                disabled={busy != null || settings === undefined}
                onCheckedChange={(value) => void toggleCategory(option.key, value)}
                aria-label={option.label}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <Megaphone className="size-4" />
          </span>
          <div>
            <h2 className="font-display text-[15px] font-extrabold text-slate-900">
              Promotional notifications (optional)
            </h2>
            <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
              Helpful, indirect awareness about health checkups, dental care, health packages and
              financial protection options. Off by default. At most two per week. Never based on
              your symptoms, prescriptions, diagnoses, medical reports or appointment history.
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-4 rounded-2xl border border-border bg-muted/20 p-3.5">
          <div>
            <p className="text-[12px] font-semibold">Enable promotional notifications</p>
            <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
              Sponsored content is always labelled as promotional and identifies the provider when
              opened.
            </p>
          </div>
          <Switch
            checked={promoEnabled}
            disabled={busy != null || settings === undefined}
            onCheckedChange={(value) => void savePromo({ promotionalEnabled: value })}
            aria-label="Enable promotional notifications"
          />
        </div>
        {promoEnabled && (
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-[11.5px] font-semibold">Interests</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {PROMO_INTEREST_OPTIONS.map((interest) => {
                  const checked = promoInterests.includes(interest.key);
                  return (
                    <label
                      key={interest.key}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5 text-[11.5px]"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-rose-600"
                        checked={checked}
                        disabled={busy != null}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...promoInterests, interest.key]
                            : promoInterests.filter((item) => item !== interest.key);
                          void savePromo({ promotionalInterests: next });
                        }}
                      />
                      {interest.label}
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11.5px] font-semibold">Frequency</p>
                <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                  Maximum two promotional notifications per week.
                </p>
              </div>
              <Select
                value={promoFrequency}
                onValueChange={(value) =>
                  void savePromo({
                    promotionalFrequency: value as "paused" | "weekly_one" | "weekly_two",
                  })
                }
              >
                <SelectTrigger className="h-9 w-full text-[11.5px] sm:w-48" aria-label="Promotional frequency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROMO_FREQUENCY_OPTIONS.map((option) => (
                    <SelectItem key={option.key} value={option.key}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        <Button asChild size="sm" variant="ghost" className="mt-3 h-8 text-[11px] text-sky-700">
          <Link to="/offers">View offers and well-being information</Link>
        </Button>
      </section>
    </div>
  );
}
