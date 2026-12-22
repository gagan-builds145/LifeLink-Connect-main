import { api } from "@/convex/_generated/api";
import { DashboardShell } from "@/components/lifelink/DashboardShell";
import {
  SectionErrorBoundary,
  SkeletonCards,
  SkeletonPanel,
} from "@/components/lifelink/community/shared";
import { useQuery } from "convex/react";
import {
  Activity,
  Ambulance,
  ClipboardList,
  HeartHandshake,
  HeartPulse,
  Search,
  Settings2,
  CalendarHeart,
  Stethoscope,
  Users,
} from "lucide-react";
import { useSearchParams } from "react-router";
import { COMMUNITY_SIDEBAR_KEYS } from "@/lib/communityNavigation";
import { ActivitySection } from "./community/ActivitySection";
import { DonateSection } from "./community/DonateSection";
import { RequestSection } from "./community/RequestSection";
import { FamilyBillsSection } from "./community/FamilyBillsSection";
import MemberHomePage from "./MemberHomePage";
import MemberSettingsPage from "../MemberSettingsPage";

export type SectionKey =
  | "overview"
  | "family"
  | "donate"
  | "request"
  | "activities"
  | "settings";

const SECTION_KEYS: SectionKey[] = [
  "overview",
  "family",
  "donate",
  "request",
  "activities",
  "settings",
];

const SECTION_LABELS: Record<SectionKey, string> = {
  overview: "Overview",
  family: "Family & bills",
  donate: "Donate Blood",
  request: "Request Blood",
  activities: "My Activities",
  settings: "Settings",
};

const SIDEBAR_META = {
  overview: { label: SECTION_LABELS.overview, icon: HeartPulse },
  family: { label: SECTION_LABELS.family, icon: Users },
  activities: { label: SECTION_LABELS.activities, icon: Activity },
  settings: { label: SECTION_LABELS.settings, icon: Settings2 },
} as const;

/**
 * LifeLink — Unified Community Dashboard.
 *
 * One route, one identity, one sidebar. Donor and requestor capabilities are
 * sections of this page; the legacy `/donor/dashboard` and
 * `/requestor/dashboard` routes redirect into the matching section.
 */
export default function CommunityDashboard() {
  const [params, setParams] = useSearchParams();
  const rawSection = params.get("section") ?? "overview";
  const section: SectionKey = SECTION_KEYS.includes(rawSection as SectionKey)
    ? (rawSection as SectionKey)
    : "overview";

  const me = useQuery(api.profiles.me);
  const overview = useQuery(api.community.overview);
  const staffDuty = useQuery(api.doctorCare.myStaffTasks);

  const go = (next: SectionKey) => {
    const nextParams = new URLSearchParams(params);
    if (next === "overview") nextParams.delete("section");
    else nextParams.set("section", next);
    nextParams.delete("tab");
    nextParams.delete("hospital");
    setParams(nextParams);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // The Member home page has no sidebar. Other sections keep the existing
  // community workspace shell so their functionality is not redesigned.
  if (section === "overview") return <MemberHomePage />;
  if (section === "settings") return <MemberSettingsPage />;

  const navItems = COMMUNITY_SIDEBAR_KEYS.map((key) => ({
    key,
    label: SIDEBAR_META[key].label,
    icon: SIDEBAR_META[key].icon,
    badge:
      key === "overview"
        ? (overview?.invitations.awaiting || undefined)
        : undefined,
  }));

  const loading = me === undefined;
  const hasDonor = Boolean(me?.donor);
  const isDoctor = Boolean(me?.user.roles.includes("doctor"));
  const isGuardian = Boolean(me?.user.roles.includes("guardian"));
  const roleLabel = "Member";
  const roleKey = me?.memberId ? `Member ID ${me.memberId}` : "Member account";
  const dashboardTitle = "Member Dashboard";

  return (
    <DashboardShell
      roleLabel={roleLabel}
      roleKey={roleKey}
      title={dashboardTitle}
      items={navItems}
      active={section}
      onSelect={(key) => go(key as SectionKey)}
      onProfile={() => go("settings")}
      profileLabel="Profile & settings"
      accentIcon={HeartHandshake}
      quickLinks={[
        { label: "Book an ambulance", href: "/ambulance?auto=1", icon: Ambulance },
        // A doctor is added by a hospital, never at sign-up. The Doctor
        // workspace replaces the Guardian entry for a doctor. A donor who is
        // already an approved Guardian gets a switch to that workspace.
        isDoctor
          ? { label: "Doctor workspace", href: "/doctor/dashboard", icon: Stethoscope }
          : isGuardian
            ? { label: "Guardian workspace", href: "/guardian/dashboard", icon: Ambulance }
            : { label: "Register as Guardian", href: "/guardian/onboarding", icon: Ambulance },
        ...(staffDuty && staffDuty.staffRows.length > 0
          ? [{ label: "Staff duty", href: "/staff/dashboard", icon: ClipboardList }]
          : []),
        { label: "Verified blood search", href: "/blood-search", icon: Search },
        { label: "Public donation camps", href: "/donation-camps", icon: CalendarHeart },
        // A member dashboard has no request entry point. A requestor-only
        // account keeps it to reach its own requests.
        ...(hasDonor
          ? []
          : [
              {
                label: "Request records",
                href: "/community/dashboard?section=request",
                icon: ClipboardList,
              },
            ]),
      ]}
    >
      {loading ? (
        <div className="space-y-5">
          <SkeletonPanel className="h-44" />
          <SkeletonCards count={8} />
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonPanel />
            <SkeletonPanel />
          </div>
        </div>
      ) : (
        <section role="region" aria-label={`${SECTION_LABELS[section]} section`}>
          <SectionErrorBoundary label={section} scope="CommunityDashboard">
            {section === "family" && <FamilyBillsSection />}
            {section === "donate" && <DonateSection donor={me?.donor ?? null} onNavigate={go} />}
            {section === "request" && (
              <RequestSection requestor={me?.requestor ?? null} onNavigate={go} />
            )}
            {section === "activities" && <ActivitySection onNavigate={go} />}
          </SectionErrorBoundary>
        </section>
      )}
    </DashboardShell>
  );
}
