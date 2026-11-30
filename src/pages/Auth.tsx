import { AuthCard } from "@/components/lifelink/AuthCard";
import { AuthShell } from "@/components/lifelink/AuthShell";
import { EmailOtpForm } from "@/components/lifelink/EmailOtpForm";
import { useAuth } from "@/hooks/use-auth";
import { hasDashboardRole } from "@/lib/roles";
import { Loader2 } from "lucide-react";
import { Suspense, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

interface AuthProps {
  redirectAfterAuth?: string;
}

function resolveRedirectAfterAuth(returnTo: string | null, fallback = "/dashboard") {
  if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) return returnTo;
  return fallback;
}

function Auth({ redirectAfterAuth }: AuthProps = {}) {
  const { isLoading, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = resolveRedirectAfterAuth(
    searchParams.get("returnTo"),
    redirectAfterAuth ?? "/dashboard",
  );

  // Only an account that can actually open a workspace is sent away from this
  // page. An anonymous session or a signed-in account that has not finished
  // role selection used to be bounced to /dashboard and then on to /signup, so
  // clicking "Sign In" landed on role selection instead of the sign-in form.
  const canOpenWorkspace =
    isAuthenticated && user?.isAnonymous !== true && hasDashboardRole(user?.role);

  useEffect(() => {
    if (!isLoading && canOpenWorkspace) navigate(redirect, { replace: true });
  }, [isLoading, canOpenWorkspace, navigate, redirect]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <AuthShell variant="light">
      <AuthCard>
        <EmailOtpForm redirectTo={redirect} />
        <div className="mt-6 grid gap-2 border-t border-border pt-4 text-center text-[12px] text-muted-foreground">
          <p>
            Trouble accessing your account?{" "}
            <Link to="/forgot-password" className="font-medium text-foreground hover:text-primary">
              Recover access
            </Link>
          </p>
        </div>
      </AuthCard>
    </AuthShell>
  );
}

export default function AuthPage(props: AuthProps) {
  return (
    <Suspense>
      <Auth {...props} />
    </Suspense>
  );
}
