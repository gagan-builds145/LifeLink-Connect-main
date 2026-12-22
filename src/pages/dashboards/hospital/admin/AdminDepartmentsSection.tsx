import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { Check, Copy, KeyRound, Loader2, Settings, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { AdminCard } from "./shared";

type DashboardRow = NonNullable<
  FunctionReturnType<typeof api.hospitalDepartments.listDashboards>
>[number];
type DepartmentKey = "administration_billing" | "laboratory" | "pharmacy" | "reception";

function DashboardCard({ row }: { row: DashboardRow }) {
  const savePasswordMutation = useMutation(api.hospitalDepartments.setDashboardPassword);
  const updateSettingsMutation = useMutation(api.hospitalDepartments.updateDashboardSettings);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [dataScope, setDataScope] = useState(row.dataScope);
  const [dataTypes, setDataTypes] = useState(row.dataTypes.join(", "));
  const [busy, setBusy] = useState<"password" | "settings" | null>(null);
  const [copied, setCopied] = useState(false);

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      toast.error("The two passwords do not match.");
      return;
    }
    setBusy("password");
    try {
      await savePasswordMutation({ key: row.key as DepartmentKey, password });
      toast.success(`Password set for ${row.name}`);
      setPassword("");
      setConfirm("");
    } catch (error) {
      toast.error("Could not set the password", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const saveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("settings");
    try {
      await updateSettingsMutation({
        key: row.key as DepartmentKey,
        dataScope,
        dataTypes: dataTypes.split(",").map((item) => item.trim()).filter(Boolean),
      });
      toast.success(`Settings saved for ${row.name}`);
    } catch (error) {
      toast.error("Could not save the settings", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(row.dashboardId);
      setCopied(true);
      toast.success("Dashboard ID copied");
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy. Select the ID and copy it.");
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[13.5px] font-bold">{row.name}</h3>
          <p className="text-[10.5px] text-muted-foreground">
            Department dashboard ID. Show this ID only to the staff who use this dashboard.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
            row.passwordConfigured
              ? "bg-teal-50 text-teal-700"
              : "bg-amber-50 text-amber-700"
          }`}
        >
          <ShieldCheck className="size-3" />
          {row.passwordConfigured ? "Password set" : "Password not set"}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-2">
        <KeyRound className="size-3.5 text-sky-700" />
        <span className="font-mono text-[13px] font-bold tracking-wide text-sky-900">
          {row.dashboardId}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="ml-auto h-7 gap-1 text-[10px]"
          onClick={() => void copyId()}
        >
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
          {copied ? "Copied" : "Copy ID"}
        </Button>
      </div>

      <form className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(event) => void savePassword(event)}>
        <div className="space-y-1">
          <Label htmlFor={`pw-${row.key}`} className="text-[10.5px]">
            {row.passwordConfigured ? "New password" : "Set password"}
          </Label>
          <Input
            id={`pw-${row.key}`}
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters with a number"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="h-9 text-[11.5px]"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`pw2-${row.key}`} className="text-[10.5px]">
            Confirm password
          </Label>
          <Input
            id={`pw2-${row.key}`}
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            className="h-9 text-[11.5px]"
          />
        </div>
        <Button
          type="submit"
          size="sm"
          className="h-9 text-[11px]"
          disabled={busy != null || password.length < 8 || !confirm}
        >
          {busy === "password" && <Loader2 className="mr-1 size-3 animate-spin" />}
          {row.passwordConfigured ? "Reset password" : "Set password"}
        </Button>
      </form>

      <form className="mt-3 space-y-2 border-t border-border pt-3" onSubmit={(event) => void saveSettings(event)}>
        <p className="flex items-center gap-1.5 text-[11px] font-semibold">
          <Settings className="size-3.5" /> Data connection notes
        </p>
        <p className="text-[10px] leading-4 text-muted-foreground">
          Informational settings only. These notes are shown to the department dashboard and do not
          restrict or change what data the dashboard can access. Hospital session scope is enforced
          by the backend.
        </p>
        <div className="space-y-1">
          <Label htmlFor={`scope-${row.key}`} className="text-[10.5px]">
            Data connection note (who the data is for)
          </Label>
          <Input
            id={`scope-${row.key}`}
            value={dataScope}
            onChange={(event) => setDataScope(event.target.value)}
            className="h-9 text-[11.5px]"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`types-${row.key}`} className="text-[10.5px]">
            Data types note (separate with commas)
          </Label>
          <Input
            id={`types-${row.key}`}
            value={dataTypes}
            onChange={(event) => setDataTypes(event.target.value)}
            className="h-9 text-[11.5px]"
          />
        </div>
        <Button
          type="submit"
          size="sm"
          variant="outline"
          className="h-8 text-[10.5px]"
          disabled={busy != null || !dataScope.trim()}
        >
          {busy === "settings" && <Loader2 className="mr-1 size-3 animate-spin" />}
          Save settings
        </Button>
      </form>
    </div>
  );
}

export function AdminDepartmentsSection() {
  const rows = useQuery(api.hospitalDepartments.listDashboards);

  if (rows === undefined) {
    return (
      <div className="flex items-center gap-2 py-8 text-[12px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading department dashboards…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <AdminCard
        title="Department dashboard IDs and passwords"
        description="Only this hospital admin page shows each dashboard ID, password setting and data note. The department dashboards themselves open from the common login page with the dashboard ID and password."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline" className="h-8 text-[11px]">
            <Link to="/department/login">Open common department login</Link>
          </Button>
          <p className="text-[10.5px] text-muted-foreground">
            Administration and Billing, Laboratory, Pharmacy and Reception each sign in separately.
          </p>
        </div>
      </AdminCard>

      {rows.length === 0 ? (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-4 text-[11.5px] text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Creating the default department dashboards…
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((row) => (
            <DashboardCard key={`${row.key}-${row.dashboardId}`} row={row} />
          ))}
        </div>
      )}
    </div>
  );
}
