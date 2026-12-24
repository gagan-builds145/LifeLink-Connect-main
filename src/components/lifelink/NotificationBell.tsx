import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatDateTime, formatRelative } from "@/lib/blood";
import { notificationKindLabel } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  Bell,
  BellRing,
  CalendarHeart,
  CheckCheck,
  Droplets,
  ExternalLink,
  HeartHandshake,
  Loader2,
  Megaphone,
  PackageCheck,
  ShieldCheck,
  Siren,
  type LucideIcon,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

const KIND_ICONS: Record<string, LucideIcon> = {
  request: Droplets,
  match: HeartHandshake,
  inventory: PackageCheck,
  camp: CalendarHeart,
  ambulance: Siren,
  system: ShieldCheck,
  promotion: Megaphone,
};

/**
 * One place for every in-app notification. The Convex query is scoped to the
 * signed-in user, and both mutations re-check ownership server-side.
 *
 * The list sits inside a fixed, clipped panel: the header stays put and only
 * the card list scrolls. Desktop shows a bounded dropdown; mobile shows a
 * full-screen drawer so nothing can escape the viewport.
 */
export function NotificationBell() {
  const notifications = useQuery(api.notifications.listMine);
  const unread = useQuery(api.notifications.unreadCount) ?? 0;
  const markRead = useMutation(api.notifications.markRead);
  const markAllRead = useMutation(api.notifications.markAllRead);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"all" | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  const listRef = useRef<HTMLDivElement>(null);
  const scrollSnapshot = useRef<{
    count: number;
    height: number;
    top: number;
  } | null>(null);

  // New notifications arrive at the top of the list. When the user has
  // scrolled down, shift the scroll position by the added height so the cards
  // they were reading stay in view instead of jumping.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || !list || !notifications) {
      scrollSnapshot.current = null;
      return;
    }
    const next = {
      count: notifications.length,
      height: list.scrollHeight,
      top: list.scrollTop,
    };
    const prev = scrollSnapshot.current;
    if (prev && next.count > prev.count && prev.top > 0) {
      const added = Math.max(0, next.height - prev.height);
      if (added > 0) {
        list.scrollTop = prev.top + added;
        next.top = list.scrollTop;
      }
    }
    scrollSnapshot.current = next;
  }, [notifications, open]);

  const openNotification = async (notification: NonNullable<typeof notifications>[number]) => {
    setError(null);
    setBusy(notification._id);
    try {
      if (!notification.read) {
        await markRead({ notificationId: notification._id });
      }
      setOpen(false);
      if (notification.link) navigate(notification.link);
    } catch {
      setError("Could not update that notification. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const markEverything = async () => {
    setError(null);
    setBusy("all");
    try {
      await markAllRead({});
    } catch {
      setError("Could not mark notifications as read.");
    } finally {
      setBusy(null);
    }
  };

  const trigger = (
    <Button
      variant="outline"
      size="icon"
      className="relative size-9 rounded-full border-border bg-card"
      aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
    >
      <Bell className="size-4" />
      {unread > 0 && (
        <>
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-primary ring-2 ring-card"
          />
          <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold leading-4 text-primary-foreground">
            {unread > 99 ? "99+" : unread > 9 ? "9+" : unread}
          </span>
        </>
      )}
    </Button>
  );

  const panel = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div
        className={cn(
          "flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3",
          isMobile && "pr-12",
        )}
      >
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">Notifications</p>
          <p className="text-[10.5px] text-muted-foreground" aria-live="polite">
            {unread
              ? `${unread} unread update${unread === 1 ? "" : "s"}`
              : "You are up to date"}
          </p>
        </div>
        {unread > 0 && (
          <button
            type="button"
            onClick={() => void markEverything()}
            disabled={busy !== null}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-primary hover:underline disabled:opacity-60"
          >
            {busy === "all" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <CheckCheck className="size-3.5" />
            )}
            Mark all read
          </button>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="shrink-0 border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-[11px] text-destructive"
        >
          {error}
        </p>
      )}

      <div
        ref={listRef}
        data-testid="notification-scroll"
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 py-2 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
      >
        {notifications === undefined ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading updates…
          </div>
        ) : notifications.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <BellRing className="mx-auto size-6 text-muted-foreground/60" />
            <p className="mt-3 text-[13px] font-medium">No notifications yet</p>
            <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
              Blood requests, donor invitations, allocations, ambulance updates and
              account alerts will appear here.
            </p>
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-2">
            {notifications.map((notification) => {
              const Icon = KIND_ICONS[notification.kind] ?? BellRing;
              const isBusy = busy === notification._id;
              return (
                <button
                  key={notification._id}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void openNotification(notification)}
                  className={cn(
                    "flex w-full min-w-0 items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-70",
                    notification.read
                      ? "border-border bg-card hover:bg-muted/50"
                      : "border-primary/25 bg-primary/[0.04] hover:bg-primary/[0.08]",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg",
                      notification.read
                        ? "bg-muted text-muted-foreground"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    {isBusy ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Icon className="size-3.5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-start gap-2">
                      <span className="min-w-0 flex-1 break-words text-[12.5px] font-semibold leading-5 [overflow-wrap:anywhere]">
                        {notification.title}
                      </span>
                      {!notification.read && (
                        <span
                          aria-hidden
                          className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                        />
                      )}
                    </span>
                    <span className="mt-0.5 block break-words text-[11.5px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                      {notification.body}
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-muted-foreground/80">
                      <span className="rounded-full bg-muted px-1.5 py-0.5 font-semibold tracking-[0.06em]">
                        {notificationKindLabel(notification.kind)}
                      </span>
                      <time
                        dateTime={new Date(notification.createdAt).toISOString()}
                        title={formatDateTime(notification.createdAt)}
                        className="font-semibold"
                      >
                        {formatRelative(notification.createdAt)}
                      </time>
                      {!notification.read && (
                        <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-primary">
                          New
                        </span>
                      )}
                      {notification.link && (
                        <>
                          <ExternalLink aria-hidden className="size-2.5" />
                          <span className="sr-only">Opens the linked page</span>
                        </>
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="right"
          data-testid="notification-panel"
          className="flex h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden border-l-0 bg-background p-0"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Notifications</SheetTitle>
            <SheetDescription>Your latest LifeLink updates.</SheetDescription>
          </SheetHeader>
          {panel}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        data-testid="notification-panel"
        className="flex max-h-[min(600px,var(--radix-popover-content-available-height))] w-[min(92vw,390px)] flex-col overflow-hidden rounded-2xl border-border bg-popover p-0 shadow-xl"
      >
        {panel}
      </PopoverContent>
    </Popover>
  );
}
