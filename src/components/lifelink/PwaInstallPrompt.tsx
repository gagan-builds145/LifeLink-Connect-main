import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  dismissInstallPrompt,
  getInstallSnapshot,
  initPwaInstallCapture,
  promptInstall,
  registerServiceWorker,
  subscribeInstallState,
  type InstallSnapshot,
} from "@/lib/pwa";
import { Download, Share, Smartphone, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

function useInstallSnapshot(): InstallSnapshot {
  useEffect(() => {
    initPwaInstallCapture();
    void registerServiceWorker();
  }, []);
  return useSyncExternalStore(subscribeInstallState, getInstallSnapshot, getInstallSnapshot);
}

function IOSInstallSteps() {
  return (
    <ol className="space-y-3 text-[12.5px] leading-5 text-slate-700">
      <li className="flex gap-2.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-rose-100 text-[11px] font-bold text-rose-700">
          1
        </span>
        <span className="flex items-start gap-1.5">
          <Share className="mt-0.5 size-4 shrink-0 text-sky-700" />
          Tap the Share button in Safari.
        </span>
      </li>
      <li className="flex gap-2.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-rose-100 text-[11px] font-bold text-rose-700">
          2
        </span>
        <span>
          Scroll the menu and tap <strong>Add to Home Screen</strong>.
        </span>
      </li>
      <li className="flex gap-2.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-rose-100 text-[11px] font-bold text-rose-700">
          3
        </span>
        <span>
          Tap <strong>Add</strong>. LifeLink opens as a full-screen app from your Home Screen.
        </span>
      </li>
      <li className="flex gap-2.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[11px] font-bold text-sky-700">
          4
        </span>
        <span>
          Notifications on iPhone need the installed app. After installing, open LifeLink from your
          Home Screen, then open <strong>Settings → Notifications</strong> to enable them.
        </span>
      </li>
    </ol>
  );
}

/**
 * Global install prompt. It appears only when the browser can install LifeLink
 * right now (or on iPhone/iPad, where Add to Home Screen is used). A dismissal
 * is stored so it is not shown again.
 */
export default function PwaInstallPrompt() {
  const snapshot = useInstallSnapshot();
  const [iosDialogOpen, setIosDialogOpen] = useState(false);

  if (snapshot.installed || snapshot.dismissed) return null;
  if (!snapshot.canPrompt && !snapshot.canUseIOSInstall) return null;

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      toast.success("LifeLink installed");
    } else if (outcome === "unavailable" && snapshot.canUseIOSInstall) {
      setIosDialogOpen(true);
    }
  };

  return (
    <>
      <aside
        aria-label="Install LifeLink"
        className="fixed bottom-4 right-4 z-40 w-[calc(100%-2rem)] max-w-[330px] rounded-2xl border border-sky-100 bg-white p-3.5 shadow-[0_12px_40px_rgba(15,23,42,0.16)]"
      >
        <div className="flex items-start gap-3">
          <img
            src="/icons/icon-192.png"
            alt=""
            className="size-11 shrink-0 rounded-2xl border border-sky-100"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-extrabold text-slate-900">Install LifeLink</p>
            <p className="mt-0.5 text-[10.5px] leading-4 text-slate-600">
              Open LifeLink from your home screen or desktop and get notifications outside the
              browser.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {snapshot.canPrompt ? (
                <Button size="sm" className="h-8 gap-1.5 text-[11px]" onClick={() => void handleInstall()}>
                  <Download className="size-3.5" /> Install
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="h-8 gap-1.5 text-[11px]"
                  onClick={() => setIosDialogOpen(true)}
                >
                  <Smartphone className="size-3.5" /> How to install
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-[11px]"
                onClick={() => dismissInstallPrompt()}
              >
                Not now
              </Button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss install prompt"
            onClick={() => dismissInstallPrompt()}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </aside>

      <Dialog open={iosDialogOpen} onOpenChange={setIosDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install LifeLink on your iPhone or iPad</DialogTitle>
            <DialogDescription>
              iPhone and iPad need LifeLink on the Home Screen for push notifications.
            </DialogDescription>
          </DialogHeader>
          <IOSInstallSteps />
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setIosDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Explicit Install LifeLink option for notification settings. Hidden after the
 * application is installed.
 */
export function InstallLifeLinkButton({
  size = "sm",
  variant = "outline",
  className,
}: {
  size?: "sm" | "default";
  variant?: "outline" | "default" | "ghost";
  className?: string;
}) {
  const snapshot = useInstallSnapshot();
  const [dialogOpen, setDialogOpen] = useState(false);

  if (snapshot.installed) return null;

  const openInstructions = () => {
    if (snapshot.canPrompt) {
      void promptInstall().then((outcome) => {
        if (outcome === "accepted") toast.success("LifeLink installed");
        else if (outcome === "unavailable") setDialogOpen(true);
      });
      return;
    }
    setDialogOpen(true);
  };

  return (
    <>
      <Button
        type="button"
        size={size}
        variant={variant}
        className={className ?? "gap-1.5 text-[11.5px]"}
        onClick={openInstructions}
      >
        <Download className="size-3.5" /> Install LifeLink
      </Button>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install LifeLink</DialogTitle>
            <DialogDescription>
              {snapshot.isIOS
                ? "Use the browser Share menu to add LifeLink to your Home Screen."
                : "Use your browser menu to install LifeLink as an app."}
            </DialogDescription>
          </DialogHeader>
          {snapshot.isIOS ? (
            <IOSInstallSteps />
          ) : (
            <div className="space-y-2 text-[12.5px] leading-5 text-slate-700">
              <p>
                Open your browser menu and choose <strong>Install app</strong> or{" "}
                <strong>Install LifeLink</strong>.
              </p>
              <p>
                If your browser does not offer installation, it does not support installing this
                site as an app. LifeLink still works in the browser.
              </p>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/settings/notifications">Notification settings</Link>
            </Button>
            <Button type="button" size="sm" onClick={() => setDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
