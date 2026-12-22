import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import {
  PayrollAccessDenied,
  PayrollLoadingState,
  PayrollSelectOrganisation,
  PayrollUnavailableState,
} from "@/components/payroll/PayrollStates";
import {
  PAYROLL_PERMISSIONS,
  type OrganisationRole,
  type PayrollPermission,
} from "@/lib/payrollFoundation";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

export type PayrollOrganisationContext = {
  organizationId: Id<"organizations">;
  organizationName: string;
  organizationCode: string;
  organizationType: string;
  membershipId: Id<"organizationMembers">;
  role: OrganisationRole;
  roleLabel: string;
  permissions: PayrollPermission[];
  countryCode: string;
  jurisdiction: string;
  currency: string;
  moneyScale: number;
};

const PayrollAccessContext = createContext<PayrollOrganisationContext | null>(null);

export function usePayrollAccess(): PayrollOrganisationContext {
  const value = useContext(PayrollAccessContext);
  if (!value) {
    throw new Error("usePayrollAccess must be used inside RequireOrgPermission.");
  }
  return value;
}

/**
 * Frontend route guard for payroll. It mirrors the backend guard for UX, but
 * the backend still checks membership, active status, permission and payroll
 * activation on every call.
 */
export function RequireOrgPermission({
  permission = "payroll.view",
  organizationId,
  children,
}: {
  permission?: PayrollPermission;
  organizationId?: Id<"organizations">;
  children: ReactNode;
}) {
  const [selectedOrgId, setSelectedOrgId] = useState<Id<"organizations"> | undefined>(
    organizationId,
  );
  const [activating, setActivating] = useState(false);
  const effectiveOrgId = organizationId ?? selectedOrgId;
  const access = useQuery(
    api.organizationMembers.payrollContext,
    effectiveOrgId ? { organizationId: effectiveOrgId } : {},
  );
  const activate = useMutation(api.organizationMembers.activatePayrollOrganisation);

  if (access === undefined) {
    return <PayrollLoadingState />;
  }

  if (access.state === "denied") {
    return <PayrollAccessDenied />;
  }

  if (access.state === "select_organisation") {
    return (
      <PayrollSelectOrganisation
        organisations={access.organisations}
        onSelect={(id) => setSelectedOrgId(id as Id<"organizations">)}
      />
    );
  }

  const context = access.context as PayrollOrganisationContext;

  if (access.state === "unavailable") {
    const reason = "reason" in access ? access.reason : undefined;
    const title =
      reason === "payroll_suspended"
        ? "Payroll is suspended"
        : "Payroll is unavailable for this organisation";
    const description =
      reason === "payroll_suspended"
        ? `Payroll access for ${context.organizationName} is suspended. Contact your organisation owner or LifeLink support.`
        : reason === "organisation_not_verified"
          ? `${context.organizationName} is not verified yet. Payroll cannot be used until verification is complete.`
          : `${context.organizationName} is not an eligible payroll organisation yet.`;
    return <PayrollUnavailableState title={title} description={description} />;
  }

  if (access.state === "not_activated") {
    const canActivate =
      context.permissions.includes("payroll.settings.manage") &&
      PAYROLL_PERMISSIONS.includes("payroll.settings.manage");
    const onActivate = async () => {
      setActivating(true);
      try {
        await activate({ organizationId: context.organizationId });
        toast.success(`Payroll activated for ${context.organizationName}`);
      } catch (error) {
        toast.error("Could not activate payroll", {
          description: friendlyError(error),
        });
      } finally {
        setActivating(false);
      }
    };
    return (
      <PayrollUnavailableState
        title="Payroll is not activated yet"
        description={`${context.organizationName} has not activated LifeLink Payroll. Only an eligible organisation with an authorised payroll administrator can activate it. No salary can be processed here yet.`}
        action={
          canActivate ? (
            <Button
              type="button"
              onClick={() => void onActivate()}
              disabled={activating}
              className="gap-1.5"
            >
              {activating && <Loader2 className="size-4 animate-spin" />}
              Activate LifeLink Payroll
            </Button>
          ) : undefined
        }
      />
    );
  }

  if (!context.permissions.includes(permission)) {
    return <PayrollAccessDenied />;
  }

  return (
    <PayrollAccessContext.Provider value={context}>
      {children}
    </PayrollAccessContext.Provider>
  );
}
