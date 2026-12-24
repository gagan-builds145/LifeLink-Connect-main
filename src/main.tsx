import '@vly-ai/integrations';
import { Toaster } from "@/components/ui/sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { SectionErrorBoundary } from "@/components/lifelink/SectionErrorBoundary";
import PwaInstallPrompt from "@/components/lifelink/PwaInstallPrompt";
import { initPwaInstallCapture, registerServiceWorker } from "@/lib/pwa";
import { RequireRole } from "@/components/lifelink/RequireRole";
import { RequireOrgPermission } from "@/components/RequireOrgPermission";
import { MemberCompletionGate } from "@/components/lifelink/MemberCompletionGate";
import { VlyToolbar } from "../vly-toolbar-readonly.tsx";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { useAuth } from "@/hooks/use-auth";
import { readLandingIntent, resolveHomeRoute } from "@/lib/home-routing";
import { isAuthInProgress } from "@/lib/auth-progress";
import React, { StrictMode, createContext, useContext, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import "./index.css";

// PWA capture and service worker registration start before React renders, so
// an early install prompt event is not missed and push clicks can open routes.
initPwaInstallCapture();
void registerServiceWorker();

// Lazy load route components for better code splitting
const Landing = lazy(() => import("./pages/Landing.tsx"));
const AuthPage = lazy(() => import("./pages/Auth.tsx"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword.tsx"));
const SignupRole = lazy(() => import("./pages/SignupRole.tsx"));
const SignupDonor = lazy(() => import("./pages/signup/SignupDonor.tsx"));
const MemberPhotoPage = lazy(() => import("./pages/signup/MemberPhotoPage.tsx"));
const CompleteProfilePage = lazy(() => import("./pages/CompleteProfilePage.tsx"));
const MemberSettingsPage = lazy(() => import("./pages/MemberSettingsPage.tsx"));
const MemberChangePasswordPage = lazy(() => import("./pages/MemberChangePasswordPage.tsx"));
const MemberChangeEmailPage = lazy(() => import("./pages/MemberChangeEmailPage.tsx"));
const MemberEditProfilePage = lazy(() => import("./pages/MemberEditProfilePage.tsx"));
const MemberNotificationsPage = lazy(() => import("./pages/MemberNotificationsPage.tsx"));
const MemberHelpSupportPage = lazy(() => import("./pages/MemberHelpSupportPage.tsx"));
const MemberAboutLifeLinkPage = lazy(() => import("./pages/MemberAboutLifeLinkPage.tsx"));
const MemberPrescriptionsPage = lazy(() => import("./pages/MemberPrescriptionsPage.tsx"));
const MemberBillsPage = lazy(() => import("./pages/MemberBillsPage.tsx"));
const MemberReportsPage = lazy(() => import("./pages/MemberReportsPage.tsx"));
const MemberDonationsPage = lazy(() => import("./pages/MemberDonationsPage.tsx"));
const MemberBloodTestsPage = lazy(() => import("./pages/MemberBloodTestsPage.tsx"));
const AppointmentDiscoveryPage = lazy(() => import("./pages/AppointmentDiscoveryPage.tsx"));
const LilyPage = lazy(() => import("./pages/LilyPage.tsx"));
const SignupRequestor = lazy(() => import("./pages/signup/SignupRequestor.tsx"));
const SignupRedCross = lazy(() => import("./pages/signup/SignupRedCross.tsx"));
const SignupGuardian = lazy(() => import("./pages/signup/SignupGuardian.tsx"));
const GuardianDashboard = lazy(() => import("./pages/GuardianDashboard.tsx"));
const SignupPharmacy = lazy(() => import("./pages/signup/SignupPharmacy.tsx"));
const PharmacyDashboard = lazy(() => import("./pages/PharmacyDashboard.tsx"));
const DoctorDashboard = lazy(() => import("./pages/DoctorDashboard.tsx"));
const StaffDashboard = lazy(() => import("./pages/StaffDashboard.tsx"));
const FamilyPage = lazy(() => import("./pages/FamilyPage.tsx"));
const HospitalAdminDashboard = lazy(() => import("./pages/dashboards/HospitalAdminDashboard.tsx"));
const HospitalOnboardingPage = lazy(() => import("./pages/hospital/HospitalOnboardingPage.tsx"));
const HospitalCommandCenterPage = lazy(() => import("./pages/hospital/HospitalCommandCenterPage.tsx"));
const DepartmentLoginPage = lazy(() => import("./pages/department/DepartmentLoginPage.tsx"));
const DepartmentDashboardPage = lazy(() => import("./pages/department/DepartmentDashboardPage.tsx"));
const PayrollEntryPage = lazy(() => import("./pages/PayrollEntryPage.tsx"));
const GuardianOnboarding = lazy(() => import("./pages/GuardianOnboarding.tsx"));
const AmbulanceBooking = lazy(() => import("./pages/AmbulanceBooking.tsx"));
const DashboardRedirect = lazy(() => import("./pages/DashboardRedirect.tsx"));
const CommunityDashboard = lazy(() => import("./pages/dashboards/CommunityDashboard.tsx"));
const DonorDashboard = lazy(() => import("./pages/dashboards/DonorDashboard.tsx"));
const RequestorDashboard = lazy(() => import("./pages/dashboards/RequestorDashboard.tsx"));
const RedCrossDashboard = lazy(() => import("./pages/dashboards/RedCrossDashboard.tsx"));
const RequestDetail = lazy(() => import("./pages/RequestDetail.tsx"));
const SupplyCommand = lazy(() => import("./pages/SupplyCommand.tsx"));
const DroneOps = lazy(() => import("./pages/DroneOps.tsx"));
const AdminConsole = lazy(() => import("./pages/AdminConsole.tsx"));
const AdminPromotionsPage = lazy(() => import("./pages/AdminPromotionsPage.tsx"));
const OffersPage = lazy(() => import("./pages/OffersPage.tsx"));
const BloodSearch = lazy(() => import("./pages/BloodSearch.tsx"));
const DonationCamps = lazy(() => import("./pages/DonationCamps.tsx"));
const Privacy = lazy(() => import("./pages/Privacy.tsx"));
const Terms = lazy(() => import("./pages/Terms.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

/**
 * Catches a rejected subscription thrown while a workspace page renders.
 *
 * A dashboard reads its queries at the top of the page component, so a panel
 * boundary inside it cannot catch that throw — it happens before the panels
 * exist. This boundary keeps the failure on the standard "section could not
 * load" card, with a retry, instead of the global error screen, and starts
 * fresh whenever the route changes.
 */
export function WorkspaceBoundary({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const location = useLocation();
  return (
    <SectionErrorBoundary
      key={`${location.pathname}${location.search}`}
      label={label}
      scope="Workspace"
    >
      {children}
    </SectionErrorBoundary>
  );
}

/**
 * Root is the public landing page for visitors without a workspace.
 *
 * While Convex Auth restores the session, render the loading screen — never the
 * landing page, so an authenticated user does not see a flash of public content
 * before being redirected. An account with a dashboard role goes straight to it;
 * everyone else, including a sign-up that has not chosen a role yet, sees the
 * public page.
 */
export function HomeRoute() {
  const { isLoading, isAuthenticated, user } = useAuth();
  const location = useLocation();
  const decision = resolveHomeRoute({
    isLoading,
    isAuthenticated,
    role: user?.role,
    isAnonymous: user?.isAnonymous === true,
    authInProgress: isAuthInProgress(),
    landingIntent: readLandingIntent(location.state),
  });
  // An account with a workspace is sent to it; everyone else — signed out,
  // guest, or signed in with role setup unfinished — sees the public page.
  if (decision.type === "loading") return <RouteLoading />;
  if (decision.type === "landing") return <Landing />;
  return <Navigate to={decision.to} replace />;
}

export function RouteLoading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background">
      <div
        className="relative flex flex-col items-center gap-6 px-6"
        role="status"
        aria-live="polite"
      >
        {/* Emblem — static gradients and transform-only motion, so it stays smooth */}
        <div className="relative flex size-28 items-center justify-center">
          <span aria-hidden className="loader-halo absolute size-28 rounded-full" />
          <span aria-hidden className="absolute size-28 rounded-full border border-primary/10" />
          <span
            aria-hidden
            className="animate-loader-orbit absolute size-24 rounded-full border-2 border-transparent border-t-primary/45 border-r-primary/20"
          />
          <span
            aria-hidden
            className="animate-loader-orbit-slow absolute size-[104px] rounded-full border border-transparent border-b-primary/25 border-l-primary/10"
          />
          <span aria-hidden className="pulse-ring absolute size-14 rounded-full" />
          <svg viewBox="0 0 48 48" aria-hidden className="animate-heartbeat relative size-12">
            <defs>
              <linearGradient
                id="route-loader-drop"
                x1="8"
                y1="6"
                x2="40"
                y2="44"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#d4293f" />
                <stop offset="1" stopColor="#8d1024" />
              </linearGradient>
            </defs>
            <path
              d="M24 4.5c5.6 8.1 14.5 17.3 14.5 26.1a14.5 14.5 0 1 1-29 0C9.5 21.8 18.4 12.6 24 4.5Z"
              fill="url(#route-loader-drop)"
            />
            <path
              d="M20.4 26.2h2.6v-2.6h2.6v2.6h2.6v2.6h-2.6v2.6h-2.6v-2.6h-2.6v-2.6Z"
              fill="#fff"
            />
          </svg>
        </div>

        <div className="flex flex-col items-center gap-3">
          <p className="font-display text-[17px] font-extrabold leading-none tracking-tight text-foreground">
            Life<span className="text-primary">Link</span>
          </p>
          <div className="relative h-1 w-40 overflow-hidden rounded-full bg-primary/10">
            <span className="animate-loader-slide absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-primary/0 via-primary to-primary/0" />
          </div>
          <p className="text-[9.5px] font-bold uppercase tracking-[0.24em] text-muted-foreground">
            Connecting the network
          </p>
        </div>

        <p className="sr-only">Loading LifeLink</p>
      </div>
    </div>
  );
}

/** Silent error boundary — if VlyToolbar crashes it renders nothing instead of
 *  crashing the whole app (e.g. hook errors in the browser runtime). */
class ToolbarErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err: Error) {
    console.warn("[VlyToolbar] Caught error, toolbar disabled:", err.message);
  }
  render() {
    return this.state.hasError ? null : this.props.children;
  }
}

/**
 * Lets the error boundary soft-reset when the route changes (see
 * BoundaryRouteWatcher) so one transient failure — e.g. a lazy chunk that
 * failed to load while the dev server was restarting — cannot wedge every
 * later navigation onto the error screen.
 */
const BoundaryResetContext = createContext<() => void>(() => {});

/** Hard guard so runtime errors never leave the preview as a blank page. */
class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string; stack: string }
> {
  state = { hasError: false, message: "", stack: "" };
  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error.message || "Unknown runtime error",
      stack: error.stack || "",
    };
  }
  componentDidCatch(err: Error) {
    console.error("[Preview] Root crash:", err);
  }
  /** Soft recovery: clear the error state and re-render the current route. */
  handleReset = () => {
    if (this.state.hasError) {
      this.setState({ hasError: false, message: "", stack: "" });
    }
  };
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
          <div className="max-w-lg text-center">
            <p className="text-sm font-semibold">LifeLink hit a runtime error</p>
            <p className="mt-2 break-words text-xs text-muted-foreground">
              {this.state.message}
            </p>
            {this.state.stack && (
              <pre className="mt-3 max-h-40 overflow-auto rounded-lg border border-border p-2 text-left text-[10px] leading-4 text-muted-foreground/80">
                {this.state.stack}
              </pre>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Try again
              </button>
              <a
                href="/"
                className="inline-flex rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                Return to home
              </a>
            </div>
            <p className="mt-3 text-[11px] leading-5 text-muted-foreground/80">
              Try again re-opens the page you were on. If the error keeps coming
              back, use Return to home for a full reload.
            </p>
          </div>
        </div>
      );
    }
    return (
      <BoundaryResetContext.Provider value={this.handleReset}>
        {this.props.children}
      </BoundaryResetContext.Provider>
    );
  }
}

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

export function RouteSyncer() {
  const location = useLocation();

  useEffect(() => {
    window.parent.postMessage(
      { type: "iframe-route-change", path: location.pathname },
      "*",
    );
  }, [location.pathname]);

  useEffect(() => {
    if (!location.hash) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname, location.hash]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.data?.type === "navigate") {
        if (event.data.direction === "back") window.history.back();
        if (event.data.direction === "forward") window.history.forward();
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return null;
}

/**
 * Resets the root error boundary after in-app navigation so a failure on one
 * route (or a one-off load glitch) does not block every other page.
 */
export function BoundaryRouteWatcher() {
  const location = useLocation();
  const resetBoundary = useContext(BoundaryResetContext);
  useEffect(() => {
    resetBoundary();
  }, [location.pathname, resetBoundary]);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RootErrorBoundary>
      <ToolbarErrorBoundary>
        <VlyToolbar />
      </ToolbarErrorBoundary>
      <ConvexAuthProvider client={convex}>
        <BrowserRouter>
          <RouteSyncer />
          <BoundaryRouteWatcher />
          <MemberCompletionGate>
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              <Route path="/" element={<HomeRoute />} />

              {/* Authentication */}
              <Route path="/auth" element={<AuthPage redirectAfterAuth="/dashboard" />} />
              <Route path="/login" element={<AuthPage redirectAfterAuth="/dashboard" />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/signup" element={<SignupRole />} />
              {/* Member registration starts with email OTP verification. */}
              <Route path="/signup/community" element={<Navigate to="/signup/member" replace />} />
              <Route path="/signup/donor" element={<Navigate to="/signup/member" replace />} />
              <Route path="/signup/member" element={<SignupDonor />} />
              <Route path="/signup/member/photo" element={<MemberPhotoPage />} />
              {/* Mandatory one-time location setup for eligible legacy Members. */}
              <Route
                path="/complete-profile"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to complete your Member profile"
                    description="Please provide your location details to generate your LifeLink Member ID and continue."
                  >
                    <RequireRole roles={["community", "donor", "requestor", "member"]}>
                      <CompleteProfilePage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/settings"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Member Settings"
                    description="Manage your Member Profile, password, email and role options."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "administrative_staff",
                        "technical_staff",
                        "common_staff",
                        "guardian",
                      ]}
                    >
                      <MemberSettingsPage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/settings/password"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Member Settings"
                    description="Manage your Member Profile, password, email and role options."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "administrative_staff",
                        "technical_staff",
                        "common_staff",
                        "guardian",
                      ]}
                    >
                      <MemberChangePasswordPage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/settings/email"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Member Settings"
                    description="Manage your Member Profile, password, email and role options."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "administrative_staff",
                        "technical_staff",
                        "common_staff",
                        "guardian",
                      ]}
                    >
                      <MemberChangeEmailPage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/settings/profile"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Member Settings"
                    description="Manage your Member Profile, password, email and role options."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "administrative_staff",
                        "technical_staff",
                        "common_staff",
                        "guardian",
                      ]}
                    >
                      <MemberEditProfilePage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/settings/notifications"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Member Settings"
                    description="Manage your Member Profile, password, email and role options."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "administrative_staff",
                        "technical_staff",
                        "common_staff",
                        "guardian",
                      ]}
                    >
                      <MemberNotificationsPage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/settings/help"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Member Settings"
                    description="Manage your Member Profile, password, email and role options."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "administrative_staff",
                        "technical_staff",
                        "common_staff",
                        "guardian",
                      ]}
                    >
                      <MemberHelpSupportPage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/settings/about"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Member Settings"
                    description="Manage your Member Profile, password, email and role options."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "administrative_staff",
                        "technical_staff",
                        "common_staff",
                        "guardian",
                      ]}
                    >
                      <MemberAboutLifeLinkPage />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/prescriptions"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to view prescriptions"
                    description="Prescriptions are visible only to the Member they belong to."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "guardian",
                      ]}
                    >
                      <WorkspaceBoundary label="Prescriptions">
                        <MemberPrescriptionsPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/bills"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to view hospital bills"
                    description="Hospital bills are visible only to the Member they belong to."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "guardian",
                      ]}
                    >
                      <WorkspaceBoundary label="Hospital bills">
                        <MemberBillsPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/reports"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to view hospital reports"
                    description="Medical reports are visible only to the authorised Member and authorised healthcare staff."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "guardian",
                      ]}
                    >
                      <WorkspaceBoundary label="Hospital reports">
                        <MemberReportsPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/donations"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to view donation history"
                    description="Donation records are visible only to the account they belong to."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "guardian",
                      ]}
                    >
                      <WorkspaceBoundary label="Donation history">
                        <MemberDonationsPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/blood-tests"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to book a blood test"
                    description="Home blood sample collection is available to signed-in Members."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "guardian",
                      ]}
                    >
                      <WorkspaceBoundary label="Blood test booking">
                        <MemberBloodTestsPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
                            <Route
                path="/lily"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Lily"
                    description="Lily AI assistant is available to signed-in Members."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "guardian",
                      ]}
                    >
                      <WorkspaceBoundary label="Lily assistant">
                        <LilyPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route path="/appointments" element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to book an appointment"
                    description="Smart appointment discovery and Lily are available to signed-in Members."
                  >
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "requestor",
                        "member",
                        "doctor",
                        "nurse",
                        "ward_boy",
                        "guardian",
                      ]}
                    >
                      <WorkspaceBoundary label="Appointment discovery">
                        <AppointmentDiscoveryPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route path="/signup/requestor" element={<SignupRequestor />} />
              <Route path="/signup/red-cross" element={<SignupRedCross />} />
              <Route path="/signup/hospital" element={<Navigate to="/hospital/onboarding" replace />} />
              {/* Live hospital registration and onboarding, saved to the backend. */}
              <Route
                path="/hospital/onboarding"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to register your hospital"
                    description="Hospital registration saves a verified hospital account, staff and beds to LifeLink. Sign in first."
                  >
                    <HospitalOnboardingPage />
                  </RequireAuth>
                }
              />
              {/* Common login page for department dashboards (dashboard ID + password). */}
              <Route path="/department/login" element={<DepartmentLoginPage />} />
              <Route path="/department/dashboard" element={<DepartmentDashboardPage />} />

              {/* Role-aware entry + dashboards */}
              <Route
                path="/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open your workspace"
                    description="Your community, Red Cross or hospital dashboard is tied to your verified role."
                  >
                    <DashboardRedirect />
                  </RequireAuth>
                }
              />
              <Route
                path="/community/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to your community dashboard"
                    description="Donor and blood requestor profiles share one verified community account."
                  >
                    <RequireRole roles={["community", "donor", "requestor"]}>
                      <CommunityDashboard />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/donor/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to your donor workspace"
                    description="Availability, compatible verified requests, camps and donation history live here."
                  >
                    <RequireRole roles={["community", "donor"]}>
                      <DonorDashboard />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/requestor/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to your request workspace"
                    description="Submit a blood request and track its verification, reservation and dispatch status."
                  >
                    <RequireRole roles={["community", "requestor"]}>
                      <RequestorDashboard />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/red-cross/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Authorized Red Cross staff only"
                    description="Verification, inventory, camps, donor records and the audit trail require a verified Red Cross account."
                  >
                    <RequireRole roles={["blood_bank", "red_cross", "admin"]}>
                      <WorkspaceBoundary label="Red Cross dashboard">
                        <RedCrossDashboard />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/blood-bank/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to your blood bank workspace"
                    description="Request confirmation, inventory, camps and the audit trail require a verified Blood Bank account."
                  >
                    <RequireRole roles={["blood_bank"]}>
                      <WorkspaceBoundary label="Blood bank dashboard">
                        <RedCrossDashboard />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/hospital/dashboard"
                element={<Navigate to="/hospital/command-center" replace />}
              />

              {/* Shared ambulance dispatch */}
              <Route
                path="/ambulance"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to book an ambulance"
                    description="Donors, guardians, hospitals and blood banks can book and track an ambulance from one shared dispatch system."
                  >
                    {/* Admin is deliberately excluded: oversight only. The retired
                        requestor role is excluded too: the booking queries reject it,
                        so the page must not mount for it. */}
                    <RequireRole
                      roles={[
                        "community",
                        "donor",
                        "hospital",
                        "blood_bank",
                        "guardian",
                      ]}
                    >
                      <AmbulanceBooking />
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route path="/guardian/onboarding" element={<GuardianOnboarding />} />
              <Route
                path="/guardian/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Guardian sign-in required"
                    description="Ambulance availability, driver details, incoming bookings and live journeys require a verified Guardian account."
                  >
                    <RequireRole roles={["guardian"]}>
                      <GuardianDashboard />
                    </RequireRole>
                  </RequireAuth>
                }
              />

              {/* Autonomous supply chain operations */}
              <Route
                path="/supply"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open the supply command"
                    description="Autonomous allocation, transfers and donor fallback require verified hospital, blood-bank or Red Cross access."
                  >
                    <RequireRole roles={["hospital", "blood_bank", "red_cross", "admin"]}>
                      <WorkspaceBoundary label="Supply command">
                        <SupplyCommand />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/drones"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to view drone operations"
                    description="Simulated mission control is available to verified facility staff and drone operations managers."
                  >
                    <RequireRole roles={["drone_ops", "admin", "hospital", "blood_bank", "red_cross"]}>
                      <WorkspaceBoundary label="Drone operations">
                        <DroneOps />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/promotions"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Administrator sign-in required"
                    description="Promotional notification campaigns are managed only by system administrators."
                  >
                    <RequireRole roles={["admin"]}>
                      <WorkspaceBoundary label="Promotional campaigns">
                        <AdminPromotionsPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Administrator sign-in required"
                    description="Network health, integrations, AI metrics, safety events and audit logs are restricted to system administrators."
                  >
                    <RequireRole roles={["admin"]}>
                      <WorkspaceBoundary label="Admin console">
                        <AdminConsole />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />

              <Route path="/signup/guardian" element={<SignupGuardian />} />
              <Route path="/signup/pharmacy" element={<SignupPharmacy />} />
              <Route
                path="/pharmacy/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Pharmacy sign-in required"
                    description="A pharmacy account can open the medicine receipt a hospital doctor sent, by member ID."
                  >
                    <RequireRole roles={["pharmacy"]}>
                      <PharmacyDashboard />
                    </RequireRole>
                  </RequireAuth>
                }
              />

              <Route
                path="/doctor/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Doctor sign-in required"
                    description="A hospital adds a doctor by email and member ID. Only an added doctor can open this workspace."
                  >
                    <RequireRole roles={["doctor"]}>
                      <WorkspaceBoundary label="Doctor workspace">
                        <DoctorDashboard />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />

              <Route
                path="/hospital/command-center"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Hospital sign-in required"
                    description="The Hospital Command Centre loads the signed-in hospital's own beds, staff, patients, billing and equipment records."
                  >
                    <RequireRole roles={["hospital"]}>
                      <WorkspaceBoundary label="Hospital command centre">
                        <HospitalCommandCenterPage />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />
              <Route
                path="/hospital/admin"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Hospital admin sign-in required"
                    description="The hospital admin page needs the hospital account, admin password and an email code."
                  >
                    <RequireRole roles={["hospital"]}>
                      <WorkspaceBoundary label="Hospital admin">
                        <HospitalAdminDashboard />
                      </WorkspaceBoundary>
                    </RequireRole>
                  </RequireAuth>
                }
              />

              <Route
                path="/payroll"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open LifeLink Payroll"
                    description="LifeLink Payroll is available only to active members of an authorised organisation."
                  >
                    <RequireOrgPermission>
                      <WorkspaceBoundary label="Payroll">
                        <PayrollEntryPage />
                      </WorkspaceBoundary>
                    </RequireOrgPermission>
                  </RequireAuth>
                }
              />

              <Route
                path="/staff/dashboard"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Staff sign-in required"
                    description="Nurses and ward boys open the medicine tasks sent by doctors of their hospital here."
                  >
                    <WorkspaceBoundary label="Staff workspace">
                      <StaffDashboard />
                    </WorkspaceBoundary>
                  </RequireAuth>
                }
              />

              <Route
                path="/family"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to open Family & bills"
                    description="Connect family by LifeLink ID to share hospital bills and reports."
                  >
                    <WorkspaceBoundary label="Family bills and reports">
                      <FamilyPage />
                    </WorkspaceBoundary>
                  </RequireAuth>
                }
              />

              {/* Protected records */}
              <Route
                path="/requests/:id"
                element={
                  <RequireAuth
                    redirectImmediately
                    title="Sign in to view this request"
                    description="Request records are restricted to the owner, authorized Red Cross staff and the hospital involved."
                  >
                    <RequestDetail />
                  </RequireAuth>
                }
              />

              {/* Public-safe pages */}
              <Route path="/blood-search" element={<BloodSearch />} />
              <Route path="/donation-camps" element={<DonationCamps />} />
              <Route path="/offers" element={<OffersPage />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          </MemberCompletionGate>
        </BrowserRouter>
        <PwaInstallPrompt />
        <Toaster position="top-right" richColors closeButton />
      </ConvexAuthProvider>
    </RootErrorBoundary>
  </StrictMode>,
);
