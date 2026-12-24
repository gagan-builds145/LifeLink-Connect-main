import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import { useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";

const MEMBER_ROLES = ["community", "donor", "requestor", "member"];

/**
 * Redirects an eligible legacy Member to the mandatory completion screen
 * before any route renders. The backend status query is the source of truth,
 * so refresh, direct links, logout/login and other devices behave the same.
 * Staff, hospital, doctor, nurse and admin workspaces pass through unchanged.
 */
export function MemberCompletionGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated, user } = useAuth();
  const location = useLocation();
  const activeRole = user?.role ?? "user";
  const isMemberAccount = MEMBER_ROLES.includes(activeRole);
  const status = useQuery(
    api.members.memberCompletionStatus,
    isAuthenticated && !isLoading && isMemberAccount ? {} : "skip",
  );

  if (isLoading || !isAuthenticated || !isMemberAccount) {
    return <>{children}</>;
  }

  if (status === undefined) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" />
          Checking your Member ID…
        </div>
      </main>
    );
  }

  if (status.required && location.pathname !== "/complete-profile") {
    return <Navigate to="/complete-profile" replace />;
  }

  return <>{children}</>;
}
