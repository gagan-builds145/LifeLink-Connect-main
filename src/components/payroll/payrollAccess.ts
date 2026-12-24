import type { Id } from "@/convex/_generated/dataModel";
import type {
  OrganisationRole,
  PayrollPermission,
} from "@/lib/payrollFoundation";
import { createContext, useContext } from "react";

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

export const PayrollAccessContext =
  createContext<PayrollOrganisationContext | null>(null);

export function usePayrollAccess(): PayrollOrganisationContext {
  const value = useContext(PayrollAccessContext);
  if (!value) {
    throw new Error("usePayrollAccess must be used inside RequireOrgPermission.");
  }
  return value;
}
