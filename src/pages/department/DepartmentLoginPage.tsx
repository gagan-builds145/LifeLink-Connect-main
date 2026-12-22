import { api } from "@/convex/_generated/api";
import { LifeLinkMark } from "@/components/lifelink/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveDepartmentToken } from "@/lib/departmentSession";
import { friendlyError } from "@/lib/utils";
import { useMutation } from "convex/react";
import { ArrowRight, KeyRound, Loader2, Lock } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";

/**
 * Common sign-in page for every hospital department dashboard. Each department
 * has its own dashboard ID (shown only on the hospital admin page) and its own
 * password set by the hospital admin.
 */
export default function DepartmentLoginPage() {
  const navigate = useNavigate();
  const login = useMutation(api.hospitalDepartments.login);
  const [dashboardId, setDashboardId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await login({ dashboardId: dashboardId.trim(), password });
      if (result.ok === false) {
        toast.error("Could not sign in", { description: result.error });
        return;
      }
      saveDepartmentToken(result.token);
      toast.success(`Signed in to ${result.name}`);
      navigate("/department/dashboard", { replace: true });
    } catch (error) {
      toast.error("Could not sign in", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(160deg,#f5fafd_0%,#ffffff_50%,#eef9f7_100%)] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_32px_80px_-52px_rgba(8,26,48,0.5)] sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-11 items-center justify-center rounded-2xl border border-sky-100 bg-sky-50/70">
            <LifeLinkMark className="size-7" />
          </span>
          <Link
            to="/login"
            className="rounded-lg px-2 py-1 text-[10.5px] font-semibold text-slate-500 transition-colors hover:text-sky-800"
          >
            Hospital account login
          </Link>
        </div>
        <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.2em] text-sky-700">
          Hospital department dashboards
        </p>
        <h1 className="mt-1 font-display text-[22px] font-extrabold text-[#0b1f3a]">
          Department sign in
        </h1>
        <p className="mt-1.5 text-[11.5px] leading-5 text-slate-500">
          Use the dashboard ID and password from your hospital admin. Each department
          (Administration and Billing, Laboratory, Pharmacy, Reception) has its own ID and
          password.
        </p>

        <form className="mt-5 space-y-3" onSubmit={(event) => void submit(event)}>
          <div className="space-y-1.5">
            <Label htmlFor="department-id">Dashboard ID</Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                id="department-id"
                className="pl-9 font-mono uppercase"
                autoComplete="off"
                placeholder="HOSP-0001-ADM-AB12"
                value={dashboardId}
                onChange={(event) => setDashboardId(event.target.value.toUpperCase())}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="department-password">Dashboard password</Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                id="department-password"
                type="password"
                autoComplete="current-password"
                className="pl-9"
                placeholder="Password set by your hospital admin"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          </div>
          <Button
            type="submit"
            className="h-10 w-full gap-2 bg-sky-700 text-white hover:bg-sky-600"
            disabled={busy || !dashboardId.trim() || !password}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
            Open department dashboard
          </Button>
        </form>

        <p className="mt-4 text-[10.5px] leading-5 text-slate-500">
          Do not have a dashboard ID? Ask your hospital administrator. Only the hospital admin page
          shows the dashboard IDs and can set or reset these passwords.
        </p>
      </div>
    </div>
  );
}
