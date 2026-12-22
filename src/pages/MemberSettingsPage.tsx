import { api } from "@/convex/_generated/api";
import { LogoutDialog } from "@/components/lifelink/LogoutConfirmation";
import { Button } from "@/components/ui/button";
import { useLogoutConfirmation } from "@/hooks/use-logout-confirmation";
import { dashboardPathForRole, type AppRole } from "@/lib/roles";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  BellRing,
  ChevronRight,
  FileText,
  HelpCircle,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";

function initials(name?: string | null) {
  if (!name) return "M";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

const OPTIONS: Array<{
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
  destructive?: boolean;
}> = [
  { key: "password", label: "Change Password", icon: KeyRound, to: "/settings/password" },
  { key: "email", label: "Change Email", icon: Mail, to: "/settings/email" },
  { key: "profile", label: "Edit Profile", icon: UserRound, to: "/settings/profile" },
  { key: "notifications", label: "Notifications", icon: BellRing, to: "/settings/notifications" },
  { key: "help", label: "Help & Support", icon: HelpCircle, to: "/settings/help" },
  { key: "about", label: "About LifeLink", icon: Info, to: "/settings/about" },
  { key: "terms", label: "Terms and Conditions", icon: FileText, to: "/terms" },
  { key: "logout", label: "Log Out", icon: LogOut, to: "", destructive: true },
];

export default function MemberSettingsPage() {
  const navigate = useNavigate();
  const logout = useLogoutConfirmation();
  const settings = useQuery(api.members.mySettings);
  const switchRole = useMutation(api.profiles.switchRole);

  const [roleBusy, setRoleBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const chooseRole = async (option: {
    role: AppRole;
    label: string;
    authorized: boolean;
    active: boolean;
    action: string;
  }) => {
    setError(null);
    if (!option.authorized) {
      navigate("/guardian/onboarding");
      return;
    }
    if (option.active) return;
    setRoleBusy(option.role);
    try {
      await switchRole({
        role: option.role as Parameters<typeof switchRole>[0]["role"],
      });
      toast.success(`Switched to ${option.label}`);
      navigate(dashboardPathForRole(option.role));
    } catch (err) {
      setError(friendlyError(err, "Could not switch role."));
    } finally {
      setRoleBusy(null);
    }
  };

  if (settings === undefined) {
    return (
      <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
        <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
          <div className="h-8 w-32 animate-pulse rounded-lg bg-muted" />
          <div className="mt-5 h-44 animate-pulse rounded-3xl bg-muted" />
          <div className="mt-4 h-96 animate-pulse rounded-3xl bg-muted" />
        </div>
      </main>
    );
  }

  const displayName = settings.user.name ?? "Member";

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
      <div className="mx-auto w-full max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            Settings
          </h1>
          <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground">
            <Link to="/community/dashboard">
              Back to home <ChevronRight className="size-3.5" />
            </Link>
          </Button>
        </div>

        {/* ONE unified identity block. */}
        <section className="mt-5 rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
          <div className="flex items-center gap-4">
            <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-primary/10 text-[16px] font-bold text-primary sm:size-20">
              {settings.user.avatarUrl ? (
                <img
                  src={settings.user.avatarUrl}
                  alt="Member profile photo"
                  className="size-full object-cover"
                />
              ) : (
                initials(displayName)
              )}
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-xl font-extrabold leading-tight sm:text-2xl">
                {displayName}
              </h2>
              <p className="mt-1 font-mono text-[12px] font-bold text-primary sm:text-[13px]">
                {settings.memberId ?? "Member ID not assigned"}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {settings.roleOptions.map((option) => (
                  <Button
                    key={option.role}
                    type="button"
                    size="sm"
                    variant={option.authorized && option.active ? "default" : "outline"}
                    className="h-8 gap-1.5 rounded-full text-[11px]"
                    disabled={roleBusy != null}
                    onClick={() => void chooseRole(option)}
                  >
                    {roleBusy === option.role ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <ShieldCheck className="size-3.5" />
                    )}
                    {option.label}
                    {option.authorized && option.active && (
                      <span className="rounded-full bg-white/20 px-1.5 text-[9px] font-bold">
                        Active
                      </span>
                    )}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {error && (
          <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[11.5px] font-medium text-destructive">
            {error}
          </div>
        )}

        {/* Separate account settings card, in the required order. */}
        <section className="mt-4 overflow-hidden rounded-3xl border border-sky-100 bg-card shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
          <ul className="divide-y divide-border">
            {OPTIONS.map((option) => {
              const Icon = option.icon;
              if (option.key === "logout") {
                return (
                  <li key={option.key}>
                    <button
                      type="button"
                      onClick={logout.requestLogout}
                      disabled={logout.pending}
                      className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-rose-50/60 sm:px-5"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                        <Icon className="size-4" />
                      </span>
                      <span className="flex-1 text-[13px] font-semibold text-rose-700">
                        {option.label}
                      </span>
                      <ChevronRight className="size-4 text-rose-400" />
                    </button>
                  </li>
                );
              }
              return (
                <li key={option.key}>
                  <Link
                    to={option.to}
                    className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:px-5"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                      <Icon className="size-4" />
                    </span>
                    <span className="flex-1 text-[13px] font-semibold">{option.label}</span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <LogoutDialog
        open={logout.open}
        onOpenChange={logout.onOpenChange}
        pending={logout.pending}
        onConfirm={() => void logout.confirmLogout()}
      />
    </main>
  );
}
