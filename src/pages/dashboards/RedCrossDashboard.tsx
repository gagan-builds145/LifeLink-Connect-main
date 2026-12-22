import { api } from "@/convex/_generated/api";
import { DashboardShell } from "@/components/lifelink/DashboardShell";
import { SectionErrorBoundary } from "@/components/lifelink/SectionErrorBoundary";
import { useAuth } from "@/hooks/use-auth";
import { hasAnyRole } from "@/lib/roles";
import { useQuery } from "convex/react";
import {
  Ambulance,
  BarChart3,
  Building2,
  CalendarHeart,
  ClipboardCheck,
  Droplets,
  FileClock,
  MapPin,
  Search,
  ShieldCheck,
  Siren,
  Users,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { AuditSection } from "./bloodbank/AuditSection";
import { CampsSection } from "./bloodbank/CampsSection";
import { DonorsSection } from "./bloodbank/DonorsSection";
import { InventorySection } from "./bloodbank/InventorySection";
import { NewRequestSection } from "./bloodbank/NewRequestSection";
import { OverviewSection } from "./bloodbank/OverviewSection";
import { RequestsSection } from "./bloodbank/RequestsSection";
import type { BloodBankTab } from "./bloodbank/shared";

/**
 * Blood bank workspace shell.
 *
 * The shell only reads the signed-in profile (workspace identity, role and
 * organization type). Each tab's Convex queries live in `bloodbank/*`, inside
 * this boundary, so one rejected subscription blanks that panel alone.
 */
export default function RedCrossDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<BloodBankTab>("overview");
  const me = useQuery(api.profiles.me);
  const org = me?.organization;

  // The audit trail is a network-oversight read model. A blood bank workspace
  // must not subscribe to it: the query rejects a non-oversight role, and a
  // rejected subscription would break the whole dashboard.
  // Both /red-cross/dashboard and /blood-bank/dashboard admit by granted role;
  // audit visibility must follow those grants, not the active workspace.
  const isOversight = hasAnyRole(me?.user, ["red_cross", "admin"]);

  // Only a verified blood bank raises its own requests. A Red Cross branch is
  // oversight and cannot create one.
  const isBloodBank = org?.type === "blood_bank";

  const navItems = [
    { key: "overview", label: "Overview & analytics", icon: BarChart3 },
    { key: "requests", label: "Request verification", icon: ClipboardCheck },
    ...(isBloodBank
      ? [{ key: "new", label: "New blood request", icon: ClipboardCheck }]
      : []),
    { key: "inventory", label: "Blood inventory", icon: Droplets },
    { key: "camps", label: "Donation camps", icon: CalendarHeart },
    { key: "donors", label: "Donors & donations", icon: Users },
    ...(isOversight ? [{ key: "audit", label: "Audit trail", icon: FileClock }] : []),
    { key: "payroll", label: "Payroll", icon: Wallet },
  ];

  return (
    <DashboardShell
      roleLabel="Blood Bank"
      roleKey={org?.orgId ?? "Staff workspace"}
      title="Blood bank dashboard"
      items={navItems}
      active={tab}
      onSelect={(key) => {
        if (key === "payroll") {
          navigate("/payroll");
          return;
        }
        setTab(key as BloodBankTab);
      }}
      accentIcon={Building2}
      quickLinks={[
        { label: "Book an ambulance", href: "/ambulance", icon: Ambulance },
        { label: "Supply command", href: "/supply", icon: Siren },
        { label: "Drone operations", href: "/drones", icon: MapPin },
        { label: "Public blood search", href: "/blood-search", icon: Search },
        { label: "Public camps page", href: "/donation-camps", icon: CalendarHeart },
        ...(hasAnyRole(user, ["admin"])
          ? [{ label: "Admin console", href: "/admin/dashboard", icon: ShieldCheck }]
          : []),
      ]}
    >
      <SectionErrorBoundary key={tab} label={tab} scope="BloodBankDashboard">
        {tab === "overview" && (
          <OverviewSection org={org} isOversight={isOversight} onNavigate={setTab} />
        )}
        {tab === "requests" && <RequestsSection isBloodBank={isBloodBank} />}
        {tab === "new" && isBloodBank && (
          <NewRequestSection org={org} user={me?.user} onNavigate={setTab} />
        )}
        {tab === "inventory" && <InventorySection org={org} />}
        {tab === "camps" && <CampsSection />}
        {tab === "donors" && <DonorsSection isBloodBank={isBloodBank} />}
        {tab === "audit" && <AuditSection isOversight={isOversight} />}
      </SectionErrorBoundary>
    </DashboardShell>
  );
}
