import type { MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { randomHex } from "./hash";

export const DEPARTMENT_DEFINITIONS = [
  {
    key: "administration_billing",
    name: "Administration and Billing",
    idCode: "ADM",
    dataScope: "Admitted patients, bed allotments, operations and bills of this hospital only.",
    dataTypes: ["admitted patients", "bed allotment", "operations", "daily bills"],
  },
  {
    key: "laboratory",
    name: "Laboratory",
    idCode: "LAB",
    dataScope: "Laboratory reports for this hospital, stored under each donor LifeLink ID.",
    dataTypes: ["laboratory reports", "member ID", "report date", "result summary"],
  },
  {
    key: "pharmacy",
    name: "Pharmacy",
    idCode: "PHR",
    dataScope: "Prescriptions issued by doctors of this hospital and medicines sold here.",
    dataTypes: ["prescribed medicines", "member ID", "medicine sales"],
  },
  {
    key: "reception",
    name: "Reception",
    idCode: "REC",
    dataScope: "Appointments, available beds, staff counts and doctor presence of this hospital.",
    dataTypes: ["active appointments", "available beds", "staff counts", "doctor presence"],
  },
] as const;

export type DepartmentKey = (typeof DEPARTMENT_DEFINITIONS)[number]["key"];

type OrgRef = Pick<Doc<"organizations">, "_id" | "orgId">;

/**
 * Creates the four default department dashboards for a hospital when missing.
 * Existing dashboard IDs and passwords are never replaced. Safe to repeat.
 */
export async function ensureDepartmentDashboards(
  ctx: MutationCtx,
  org: OrgRef,
): Promise<Doc<"hospitalDepartmentDashboards">[]> {
  const existing = await ctx.db
    .query("hospitalDepartmentDashboards")
    .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
    .collect();
  const rows: Doc<"hospitalDepartmentDashboards">[] = [];

  for (const def of DEPARTMENT_DEFINITIONS) {
    const found = existing.find((row) => row.key === def.key);
    if (found) {
      rows.push(found);
      continue;
    }
    let dashboardId = "";
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const candidate = `${org.orgId}-${def.idCode}-${randomHex(2).toUpperCase()}`;
      const clash = await ctx.db
        .query("hospitalDepartmentDashboards")
        .withIndex("by_dashboard_id", (q) => q.eq("dashboardId", candidate))
        .first();
      if (!clash) {
        dashboardId = candidate;
        break;
      }
    }
    if (!dashboardId) {
      throw new Error("Could not generate a unique dashboard ID. Try again.");
    }
    const now = Date.now();
    const id = await ctx.db.insert("hospitalDepartmentDashboards", {
      organizationId: org._id,
      key: def.key,
      name: def.name,
      dashboardId,
      dataScope: def.dataScope,
      dataTypes: [...def.dataTypes],
      createdAt: now,
      updatedAt: now,
    });
    const row = await ctx.db.get(id);
    if (row) rows.push(row);
  }

  return rows;
}
