import { api } from "@/convex/_generated/api";
import { RoleSwitcher } from "@/components/lifelink/RoleSwitcher";
import { LifeLinkLogo } from "@/components/lifelink/Logo";
import { LogoutDialog } from "@/components/lifelink/LogoutConfirmation";
import { NotificationBell } from "@/components/lifelink/NotificationBell";
import { PhotoUpload } from "@/components/lifelink/PhotoUpload";
import { LocationPermissionPrompt } from "@/components/lifelink/LocationPermissionPrompt";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/hooks/use-auth";
import { useLogoutConfirmation } from "@/hooks/use-logout-confirmation";
import { useLocationPermission } from "@/hooks/use-location-permission";
import { cn } from "@/lib/utils";
import { useQuery } from "convex/react";
import {
  ChevronRight,
  LocateFixed,
  LogOut,
  Search,
  Settings2,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";

export type UnifiedFeature = {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
};

export type UnifiedQuickLink = {
  label: string;
  href: string;
  icon?: LucideIcon;
};

function initials(name?: string | null) {
  if (!name) return "LL";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/**
 * One horizontal row of icon-and-name-only feature cards. The row scrolls
 * horizontally when the viewport cannot fit every card, never wrapping.
 */
export function FeatureCardRow({
  items,
  activeKey,
  onSelect,
  ariaLabel,
  className,
}: {
  items: UnifiedFeature[];
  activeKey?: string;
  onSelect?: (item: UnifiedFeature) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="list"
      aria-label={ariaLabel}
      className={cn(
        "flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:thin] sm:gap-4",
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeKey === item.key;
        const classes = cn(
          "group flex min-h-[120px] min-w-[140px] flex-1 basis-0 shrink-0 snap-start flex-col items-center justify-center gap-2.5 rounded-2xl border bg-white p-3.5 text-center shadow-[0_2px_10px_rgba(15,23,42,0.05)] outline-none transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-[0_8px_22px_rgba(13,148,136,0.12)] focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-[0.985] sm:min-h-[128px] sm:min-w-0 sm:p-4",
          active
            ? "border-teal-300 bg-teal-50/50 shadow-[0_6px_18px_rgba(13,148,136,0.12)]"
            : "border-sky-100/90",
        );
        const inner = (
          <>
            <span
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-xl ring-1 sm:size-12",
                active
                  ? "bg-teal-600 text-white ring-teal-600"
                  : "bg-sky-50 text-sky-700 ring-sky-100",
              )}
            >
              <Icon className="size-5 sm:size-6" />
            </span>
            <span className="block max-w-full break-words text-[12px] font-bold leading-snug text-slate-900 sm:text-[13px]">
              {item.label}
            </span>
          </>
        );
        if (item.href) {
          return (
            <Link
              key={item.key}
              role="listitem"
              to={item.href}
              className={classes}
            >
              {inner}
            </Link>
          );
        }
        return (
          <button
            key={item.key}
            role="listitem"
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => onSelect?.(item)}
            className={classes}
          >
            {inner}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Shared dashboard frame for every role. The header, background, typography,
 * search and icon-card rows match the Member dashboard. Only the feature
 * items and the content below change with the authorized role.
 */
export function RoleDashboardFrame({
  roleLabel,
  roleKey,
  title,
  items,
  active,
  onSelect,
  quickLinks = [],
  onProfile,
  profileLabel = "Profile & settings",
  demoData = false,
  children,
  mode = "auth",
  sessionUser,
  onSessionSignOut,
}: {
  roleLabel: string;
  roleKey?: string;
  title: string;
  items: UnifiedFeature[];
  active?: string;
  onSelect?: (key: string) => void;
  quickLinks?: UnifiedQuickLink[];
  onProfile?: () => void;
  profileLabel?: string;
  demoData?: boolean;
  children: ReactNode;
  /** Department dashboards use their own session instead of a Convex account. */
  mode?: "auth" | "session";
  sessionUser?: { name: string; detail?: string };
  onSessionSignOut?: () => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const sessionMode = mode === "session";
  const me = useQuery(api.profiles.me, sessionMode ? "skip" : {});
  const logout = useLogoutConfirmation();
  const location = useLocationPermission(sessionMode ? undefined : user?._id);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) window.setTimeout(() => searchRef.current?.focus(), 180);
  }, [searchOpen]);

  const displayName = sessionMode
    ? (sessionUser?.name ?? roleLabel)
    : (me?.user.name ?? user?.name ?? "LifeLink account");
  const displayEmail = sessionMode
    ? (sessionUser?.detail ?? roleKey ?? "")
    : (me?.user.email ?? user?.email ?? roleKey ?? "");
  const avatarUrl = sessionMode ? null : (me?.user.avatarUrl ?? null);
  const identityId = sessionMode ? null : (me?.memberId ?? me?.lifeLinkId ?? null);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const featureMatches = items
      .filter((item) => item.label.toLowerCase().includes(term))
      .map((item) => ({
        key: `feature-${item.key}`,
        title: item.label,
        subtitle: roleLabel,
        icon: item.icon,
        action: () => {
          if (item.href) navigate(item.href);
          else onSelect?.(item.key);
          setSearchOpen(false);
          setQuery("");
        },
      }));
    const linkMatches = quickLinks
      .filter((link) => link.label.toLowerCase().includes(term))
      .map((link) => ({
        key: `link-${link.href}-${link.label}`,
        title: link.label,
        subtitle: "Quick access",
        icon: link.icon ?? Search,
        action: () => {
          navigate(link.href);
          setSearchOpen(false);
          setQuery("");
        },
      }));
    return [...featureMatches, ...linkMatches].slice(0, 10);
  }, [query, items, quickLinks, onSelect, navigate, roleLabel]);

  const signOut = () => {
    setAccountOpen(false);
    if (sessionMode) onSessionSignOut?.();
    else logout.requestLogout();
  };

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between gap-2 sm:gap-3">
          <span
            className={cn(
              "shrink-0 transition-all duration-300 ease-out",
              searchOpen && "max-sm:w-0 max-sm:overflow-hidden max-sm:opacity-0",
            )}
          >
            <LifeLinkLogo compact />
          </span>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <div
              className={cn(
                "flex items-center overflow-hidden rounded-full border border-sky-100 bg-white shadow-sm transition-[width,opacity] duration-300 ease-out",
                searchOpen
                  ? "min-w-0 flex-1 opacity-100 sm:flex-none sm:w-[min(55vw,330px)]"
                  : "w-11 shrink-0 opacity-100",
              )}
            >
              <button
                type="button"
                aria-label={searchOpen ? "Search dashboard" : "Open search"}
                onClick={() => {
                  if (!searchOpen) setSearchOpen(true);
                }}
                className="flex size-11 shrink-0 items-center justify-center text-foreground transition-colors hover:text-primary"
              >
                <Search className="size-[18px]" />
              </button>
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search features…"
                aria-label={`Search ${roleLabel} features`}
                tabIndex={searchOpen ? 0 : -1}
                className={cn(
                  "min-w-0 flex-1 bg-transparent pr-1 text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground",
                  !searchOpen && "pointer-events-none opacity-0",
                )}
              />
              {searchOpen && (
                <button
                  type="button"
                  aria-label="Close search"
                  onClick={() => {
                    setSearchOpen(false);
                    setQuery("");
                  }}
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            {!sessionMode && <NotificationBell />}

            <Popover open={accountOpen} onOpenChange={setAccountOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-sky-100 bg-foreground text-[11px] font-bold text-background shadow-sm outline-none transition-transform hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt="Your profile photo"
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center bg-primary/10 text-primary">
                      {initials(displayName) || <UserRound className="size-5" />}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(92vw,264px)] p-0">
                <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
                  <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground text-[10px] font-bold text-background">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="" className="size-full object-cover" />
                    ) : (
                      initials(displayName)
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold">{displayName}</p>
                    <p className="truncate text-[10.5px] text-muted-foreground">{displayEmail}</p>
                    <p className="mt-0.5 truncate text-[10px] font-semibold text-teal-700">
                      {roleLabel}
                      {identityId ? (
                        <span className="ml-1 font-mono text-primary">{identityId}</span>
                      ) : null}
                    </p>
                  </div>
                </div>
                {!sessionMode && (
                  <div className="border-b border-border p-1.5">
                    <PhotoUpload
                      kind="user"
                      currentUrl={avatarUrl}
                      name={displayName}
                      compact
                      label="Change profile photo"
                    />
                  </div>
                )}
                {!sessionMode && onProfile && (
                  <div className="border-b border-border p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onProfile();
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium transition-colors hover:bg-muted"
                    >
                      <Settings2 className="size-4 opacity-70" />
                      {profileLabel}
                    </button>
                  </div>
                )}
                {!sessionMode && (
                  <div className="border-b border-border p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        location.openPrompt();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium transition-colors hover:bg-muted"
                    >
                      <LocateFixed className="size-4 opacity-70" />
                      <span className="flex-1">Location services</span>
                      <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                        {location.choice === "enabled"
                          ? "On"
                          : location.choice === "denied"
                            ? "Blocked"
                            : "Off"}
                      </span>
                    </button>
                  </div>
                )}
                <div className="p-1.5">
                  <button
                    type="button"
                    onClick={signOut}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <LogOut className="size-4 opacity-70" />
                    Sign out
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </header>

        {searchOpen && query.trim() && (
          <section
            aria-label="Search results"
            className="mt-3 overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-lg"
          >
            {results.length === 0 ? (
              <p className="px-4 py-4 text-[12px] text-slate-500">
                No feature matches “{query.trim()}”.
              </p>
            ) : (
              <ul className="divide-y divide-sky-50">
                {results.map((result) => {
                  const Icon = result.icon;
                  return (
                    <li key={result.key}>
                      <button
                        type="button"
                        onClick={result.action}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sky-50/60"
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-700">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold">
                            {result.title}
                          </span>
                          <span className="block truncate text-[10.5px] text-slate-500">
                            {result.subtitle}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-slate-400" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        <div className="mt-5 flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-teal-700">
              {roleLabel}
            </p>
            <h1 className="mt-0.5 font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              {title}
            </h1>
            {roleKey && (
              <p className="mt-0.5 truncate text-[11px] text-slate-500">{roleKey}</p>
            )}
          </div>
          {demoData && (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-amber-700">
              Demo data present
            </span>
          )}
        </div>

        <FeatureCardRow
          items={items}
          activeKey={active}
          onSelect={(item) => {
            if (onSelect) onSelect(item.key);
            else if (item.href) navigate(item.href);
          }}
          ariaLabel={`${roleLabel} features`}
          className="mt-3"
        />

        {quickLinks.length > 0 && (
          <div className="mt-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
              Quick access
            </p>
            <div
              role="list"
              aria-label={`${roleLabel} quick links`}
              className="mt-2 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]"
            >
              {quickLinks.map((link) => {
                const Icon = link.icon ?? ChevronRight;
                return (
                  <Link
                    key={`${link.href}-${link.label}`}
                    role="listitem"
                    to={link.href}
                    className="flex min-h-[76px] min-w-[140px] flex-1 basis-0 shrink-0 snap-start flex-col items-center justify-center gap-1.5 rounded-2xl border border-sky-100/90 bg-white/80 px-3 py-2.5 text-center shadow-[0_1px_6px_rgba(15,23,42,0.04)] outline-none transition-all hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring/60 sm:min-w-0"
                  >
                    <Icon className="size-4 text-teal-700" />
                    <span className="break-words text-[11px] font-bold leading-snug text-slate-800">
                      {link.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {!sessionMode && (
          <RoleSwitcher className="mt-3 rounded-2xl border border-sky-100 bg-white/80 px-3 py-2.5" />
        )}

        <main className="mt-4">{children}</main>
      </div>

      {!sessionMode && (
        <>
          <LogoutDialog
            open={logout.open}
            onOpenChange={logout.onOpenChange}
            pending={logout.pending}
            onConfirm={() => void logout.confirmLogout()}
          />
          <LocationPermissionPrompt location={location} />
        </>
      )}
    </div>
  );
}
