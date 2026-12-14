import { api } from "@/convex/_generated/api";
import { DashboardShell } from "@/components/lifelink/DashboardShell";
import { SectionErrorBoundary } from "@/components/lifelink/SectionErrorBoundary";
import HospitalPatientRecords from "@/pages/HospitalPatientRecords";
import { useQuery } from "convex/react";
import {
  Ambulance,
  Building2,
  CalendarPlus,
  ClipboardList,
  Droplets,
  FolderOpen,
  Hospital,
  MapPin,
  Plus,
  Search,
  Siren,
  Stethoscope,
} from "lucide-react";
import { useState } from "react";
import { AvailabilitySection } from "./hospital/AvailabilitySection";
import { DoctorsSection } from "./hospital/DoctorsSection";
import { NewRequestSection } from "./hospital/NewRequestSection";
import { OverviewSection } from "./hospital/OverviewSection";
import { ProfileSection } from "./hospital/ProfileSection";
import { RequestsSection } from "./hospital/RequestsSection";
import { StorageSection } from "./hospital/StorageSection";
import { TokenSection } from "./hospital/TokenSection";
import type { HospitalTab } from "./hospital/shared";

/**
 * Hospital workspace shell.
 *
 * Only the shell-level profile read lives here. Every tab owns its own Convex
 * queries inside `hospital/*`, so a rejected subscription blanks that panel and
 * leaves the rest of the dashboard usable.
 */
export default function HospitalDashboard() {
  const [tab, setTab] = useState<HospitalTab>("overview");
  const me = useQuery(api.profiles.me);
  const org = me?.organization;

  const navItems = [
    { key: "overview", label: "Overview", icon: Hospital },
    { key: "requests", label: "Hospital requests", icon: ClipboardList },
    { key: "new", label: "New request", icon: Plus },
    { key: "storage", label: "Blood storage", icon: Droplets },
    { key: "availability", label: "Partner availability", icon: Search },
    { key: "tokens", label: "Appointment tokens", icon: CalendarPlus },
    { key: "doctors", label: "Doctors", icon: Stethoscope },
    { key: "patient-records", label: "Patient records", icon: FolderOpen },
  ];

  return (
    <DashboardShell
      roleLabel="Hospital"
      roleKey={org?.orgId ?? "Hospital workspace"}
      title="Hospital dashboard"
      items={navItems}
      active={tab}
      onSelect={(key) => setTab(key as HospitalTab)}
      onProfile={() => setTab("profile")}
      profileLabel="Hospital profile"
      accentIcon={Building2}
      quickLinks={[
        { label: "Book an ambulance", href: "/ambulance", icon: Ambulance },
        { label: "Supply command", href: "/supply", icon: Siren },
        { label: "Drone operations", href: "/drones", icon: MapPin },
        { label: "Public blood search", href: "/blood-search", icon: Droplets },
        { label: "Donation camps", href: "/donation-camps", icon: CalendarPlus },
      ]}
    >
      <SectionErrorBoundary key={tab} label={tab} scope="HospitalDashboard">
        {tab === "overview" && <OverviewSection org={org} onNavigate={setTab} />}
        {tab === "requests" && <RequestsSection onNavigate={setTab} />}
        {tab === "new" && (
          <NewRequestSection org={org} user={me?.user} onNavigate={setTab} />
        )}
        {tab === "storage" && <StorageSection org={org} />}
        {tab === "availability" && <AvailabilitySection />}
        {tab === "tokens" && <TokenSection />}
        {tab === "doctors" && <DoctorsSection />}
        {tab === "patient-records" && <HospitalPatientRecords />}
        {tab === "profile" && <ProfileSection org={org} />}
      </SectionErrorBoundary>
    </DashboardShell>
  );
}
