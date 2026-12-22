import { AuthCard } from "@/components/lifelink/AuthCard";
import { AuthShell } from "@/components/lifelink/AuthShell";
import { EmailOtpForm } from "@/components/lifelink/EmailOtpForm";
import { useAuth } from "@/hooks/use-auth";
import { hasDashboardRole } from "@/lib/roles";
import { Loader2 } from "lucide-react";
import { Suspense, useEffect } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";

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
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirect = resolveRedirectAfterAuth(
    searchParams.get("returnTo"),
    redirectAfterAuth ?? "/dashboard",
  );
  // Hospital onboarding is a sign-up path: a new hospital user must be able to
  // create an account here and still return to onboarding after verification.
  // The onboarding return path is kept on both /auth and /login.
  const isOnboardingReturn =
    redirect === "/hospital/onboarding" || redirect.startsWith("/hospital/onboarding?");
  const isOnboardingSignUp = isOnboardingReturn && location.pathname !== "/login";

  // Only an account that can open the requested page is sent away from here. An
  // anonymous session or a signed-in account that has not finished role setup
  // used to be bounced to /dashboard and then on to /signup, so clicking "Sign
  // In" landed on role selection instead of the sign-in form. Onboarding only
  // needs a signed-in account, so a new hospital user goes straight back there
  // after verification instead of to /dashboard.
  const canOpenWorkspace =
    isAuthenticated &&
    user?.isAnonymous !== true &&
    (hasDashboardRole(user?.role) || isOnboardingReturn);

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
        <EmailOtpForm
          redirectTo={redirect}
          mode={isOnboardingSignUp ? "signup" : "signin"}
        />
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
