import { api } from "@/convex/_generated/api";
import { HospitalAdminGate } from "@/components/hospital/HospitalAdminGate";
import { HospitalLoadingScreen } from "@/components/hospital/command/HospitalLoadingScreen";
import { DashboardShell } from "@/components/lifelink/DashboardShell";
import { SectionErrorBoundary } from "@/components/lifelink/SectionErrorBoundary";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  Bed,
  CalendarDays,
  FileText,
  FolderOpen,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  Package,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { AdminAchievementsSection } from "./hospital/admin/AdminAchievementsSection";
import { AdminAdmissionsSection } from "./hospital/admin/AdminAdmissionsSection";
import { AdminBedsPublicSection } from "./hospital/admin/AdminBedsPublicSection";
import { AdminDepartmentsSection } from "./hospital/admin/AdminDepartmentsSection";
import { AdminOverviewSection } from "./hospital/admin/AdminOverviewSection";
import { AdminPatientsSection } from "./hospital/admin/AdminPatientsSection";
import { AdminPayrollSection } from "./hospital/admin/AdminPayrollSection";
import { AdminReceptionSection } from "./hospital/admin/AdminReceptionSection";
import { AdminRecordsSection } from "./hospital/admin/AdminRecordsSection";
import { AdminStaffSection } from "./hospital/admin/AdminStaffSection";

type AdminTab =
  | "overview"
  | "staff"
  | "reception"
  | "admissions"
  | "patients"
  | "beds"
  | "payroll"
  | "records"
  | "achievements"
  | "departments";

const ADMIN_TABS: AdminTab[] = [
  "overview",
  "staff",
  "reception",
  "admissions",
  "patients",
  "beds",
  "payroll",
  "records",
  "achievements",
  "departments",
];

function tabFromQuery(value: string | null): AdminTab {
  return value && (ADMIN_TABS as string[]).includes(value) ? (value as AdminTab) : "overview";
}

export default function HospitalAdminDashboard() {
  const status = useQuery(api.hospitalAdmin.status);
  const lock = useMutation(api.hospitalAdmin.lock);
  const ensureDashboards = useMutation(api.hospitalDepartments.ensureDashboards);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<AdminTab>(() => tabFromQuery(searchParams.get("tab")));
  const [locking, setLocking] = useState(false);

  useEffect(() => {
    if (status?.configured && status.unlocked) {
      void ensureDashboards({}).catch(() => {});
    }
  }, [status?.configured, status?.unlocked, ensureDashboards]);

  if (status === undefined) {
    return (
      <HospitalLoadingScreen messages={["Verifying your hospital account", "Loading hospital admin settings"]} />
    );
  }
  if (!status.configured || !status.unlocked) {
    return <HospitalAdminGate status={status} />;
  }

  const navItems = [
    { key: "overview", label: "Overview & graphs", icon: LayoutDashboard },
    { key: "staff", label: "Doctors & staff", icon: Users },
    { key: "reception", label: "Reception desk", icon: CalendarDays },
    { key: "admissions", label: "Admission & billing", icon: FileText },
    { key: "patients", label: "Patient data", icon: FolderOpen },
    { key: "beds", label: "Beds & donor view", icon: Bed },
    { key: "payroll", label: "Salary & payroll", icon: Wallet },
    { key: "records", label: "Equipment & records", icon: Package },
    { key: "achievements", label: "Achievements", icon: Trophy },
    { key: "departments", label: "Department dashboards", icon: KeyRound },
  ];

  const doLock = async () => {
    setLocking(true);
    try {
      await lock({});
      toast.success("Hospital admin locked");
      setTab("overview");
    } catch (error) {
      toast.error("Could not lock", { description: friendlyError(error) });
    } finally {
      setLocking(false);
    }
  };

  return (
    <DashboardShell
      roleLabel="Hospital admin"
      roleKey={status.organizationName}
      title="Hospital admin dashboard"
      items={navItems}
      active={tab}
      onSelect={(key) => setTab(key as AdminTab)}
      accentIcon={ShieldCheck}
      quickLinks={[
        { label: "Command centre", href: "/hospital/command-center", icon: LayoutDashboard },
        { label: "Department login", href: "/department/login", icon: KeyRound },
        { label: "LifeLink Payroll", href: "/payroll", icon: Wallet },
      ]}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3 py-2.5 sm:mb-4 sm:px-4">
        <p className="text-[11px] leading-5 text-muted-foreground">
          Unlocked for {status.email ?? "hospital account"}. Controls apply only to{" "}
          {status.organizationName}.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-[11px]"
          disabled={locking}
          onClick={() => void doLock()}
        >
          {locking ? <Loader2 className="size-3 animate-spin" /> : <Lock className="size-3" />}
          Lock admin
        </Button>
      </div>
      <SectionErrorBoundary key={tab} label={tab} scope="HospitalAdmin">
        {tab === "overview" && <AdminOverviewSection />}
        {tab === "staff" && <AdminStaffSection />}
        {tab === "reception" && <AdminReceptionSection />}
        {tab === "admissions" && <AdminAdmissionsSection />}
        {tab === "patients" && <AdminPatientsSection />}
        {tab === "beds" && <AdminBedsPublicSection />}
        {tab === "payroll" && <AdminPayrollSection />}
        {tab === "records" && <AdminRecordsSection />}
        {tab === "achievements" && <AdminAchievementsSection />}
        {tab === "departments" && <AdminDepartmentsSection />}
      </SectionErrorBoundary>
    </DashboardShell>
  );
}
