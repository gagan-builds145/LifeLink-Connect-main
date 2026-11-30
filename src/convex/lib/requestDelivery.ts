import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { locationRule } from "../../lib/blood";
import { evaluateCandidate } from "../../lib/supply";
import { notifyUser } from "./helpers";

/**
 * Institutional request delivery.
 *
 * A hospital-created request is an *institutional supply* request: it is
 * delivered to verified Blood Banks that can actually serve it. It is never
 * delivered to a Red Cross branch, which has no stock and cannot create or
 * receive these requests.
 *
 * What counts as delivery here:
 *  - a persisted `requestDeliveries` row for the recipient organization, with
 *    the eligible units calculated from that bank's authenticated inventory at
 *    delivery time, and
 *  - an in-app notification for every authorized staff member of that bank.
 *
 * A row is written even when the bank cannot serve the request, with the
 * machine-readable reason, so "did not receive it" is auditable rather than
 * inferred from silence. A delivery row is never duplicated for the same
 * request and organization.
 */

export type DeliveryOutcome = "delivered" | "skipped";

export type DeliverySummary = {
  delivered: number;
  skipped: number;
  recipients: string[];
};

export const DELIVERY_SKIP_REASONS = {
  outsideServiceArea: "outside_service_area",
  noEligibleStock: "no_eligible_stock",
  notVerified: "organization_not_verified",
} as const;

function todayIso(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Eligible units a bank can release for this need, using the same deterministic
 * rules as allocation: verified, screened, released, unexpired, minus reserved
 * and protected units, compatible ABO/Rh only.
 */
export function eligibleUnitsForBank(
  batches: Doc<"inventory">[],
  need: {
    bloodGroup: Doc<"bloodRequests">["bloodGroup"];
    component: Doc<"bloodRequests">["component"];
    units: number;
    city: string;
    urgency: Doc<"bloodRequests">["urgency"];
    point: { lat: number; lng: number } | null;
  },
  now: number,
): number {
  const today = todayIso(now);
  let total = 0;
  for (const batch of batches) {
    if (batch.bloodGroup !== need.bloodGroup || batch.component !== need.component) {
      continue;
    }
    const result = evaluateCandidate(
      {
        id: String(batch._id),
        organizationId: String(batch.organizationId),
        organizationName: "",
        city: need.city,
        point: need.point,
        bloodGroup: batch.bloodGroup,
        component: batch.component,
        unitsAvailable: batch.unitsAvailable,
        unitsReserved: batch.unitsReserved,
        protectedReserve: batch.protectedReserve ?? 0,
        expiryDate: batch.expiryDate,
        verified: batch.verified,
        screened: batch.screened === true,
        released: batch.released === true,
        isDemo: batch.isDemo === true,
      },
      {
        bloodGroup: need.bloodGroup,
        component: need.component,
        units: need.units,
        city: need.city,
        urgency: need.urgency,
        scope: "city",
      },
      { today, needPoint: need.point },
    );
    if (result.eligible) total += result.usableUnits;
  }
  return total;
}

/** Authorized staff accounts for a blood bank organization. */
async function bankStaff(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
): Promise<Doc<"users">[]> {
  const users = await ctx.db
    .query("users")
    .withIndex("by_organization", (q) => q.eq("organizationId", organizationId))
    .collect();
  return users.filter((user) => {
    const role = user.role ?? "user";
    return role === "blood_bank" || role === "red_cross";
  });
}

export async function deliverInstitutionalRequestToBloodBanks(
  ctx: MutationCtx,
  request: Doc<"bloodRequests">,
  now: number = Date.now(),
): Promise<DeliverySummary> {
  const summary: DeliverySummary = { delivered: 0, skipped: 0, recipients: [] };

  // Only hospital-created requests are institutional supply requests. A
  // blood-bank-created request is a donation recruitment request and goes to
  // donors through the invitation pipeline, never to other institutions.
  if (request.requestingInstitutionType !== "hospital") return summary;

  const organizations = await ctx.db.query("organizations").collect();
  const banks = organizations.filter(
    (org) =>
      org.type === "blood_bank" &&
      org.status === "verified" &&
      org._id !== request.hospitalOrgId,
  );
  if (banks.length === 0) return summary;

  const existing = await ctx.db
    .query("requestDeliveries")
    .withIndex("by_request", (q) => q.eq("requestId", request._id))
    .collect();
  const alreadyDelivered = new Set(existing.map((row) => String(row.organizationId)));

  for (const bank of banks) {
    if (alreadyDelivered.has(String(bank._id))) continue;

    const location = locationRule(bank.city, request.city, request.urgency);
    const batches = await ctx.db
      .query("inventory")
      .withIndex("by_organization", (q) => q.eq("organizationId", bank._id))
      .collect();
    const needPoint =
      bank.latitude != null &&
      bank.longitude != null &&
      Number.isFinite(bank.latitude) &&
      Number.isFinite(bank.longitude)
        ? { lat: bank.latitude, lng: bank.longitude }
        : null;
    const eligibleUnits = location.ok
      ? eligibleUnitsForBank(
          batches,
          {
            bloodGroup: request.bloodGroup,
            component: request.component,
            units: request.units,
            city: bank.city,
            urgency: request.urgency,
            point: needPoint,
          },
          now,
        )
      : 0;

    const outcome: DeliveryOutcome =
      location.ok && eligibleUnits > 0 ? "delivered" : "skipped";
    const skipReason = location.ok
      ? eligibleUnits > 0
        ? undefined
        : DELIVERY_SKIP_REASONS.noEligibleStock
      : DELIVERY_SKIP_REASONS.outsideServiceArea;

    const staff = outcome === "delivered" ? await bankStaff(ctx, bank._id) : [];

    await ctx.db.insert("requestDeliveries", {
      requestId: request._id,
      organizationId: bank._id,
      organizationName: bank.name,
      organizationType: "blood_bank",
      bloodGroup: request.bloodGroup,
      component: request.component,
      requestedUnits: request.units,
      eligibleUnits,
      shortfallUnits: Math.max(0, request.units - eligibleUnits),
      outcome,
      skipReason,
      notifiedUserIds: staff.map((user) => user._id),
      deliveredAt: now,
      createdAt: now,
    });

    if (outcome === "delivered") {
      summary.delivered += 1;
      for (const user of staff) {
        await notifyUser(ctx, user._id, {
          title:
            request.urgency === "emergency"
              ? "Emergency blood request for your blood bank"
              : "New blood request for your blood bank",
          body: `${request.requestId}: ${request.units} unit(s) of ${request.bloodGroup} ${request.component} requested by ${request.requestingInstitutionName ?? request.hospitalName} in ${request.city}. Your latest inventory reports ${eligibleUnits} eligible unit(s). A staff member must confirm before any stock is reserved.`,
          kind: "request",
          requestId: request._id,
          link: "/blood-bank/dashboard",
        });
        summary.recipients.push(String(user._id));
      }
    } else {
      summary.skipped += 1;
    }
  }

  return summary;
}

/**
 * Freshness/readiness note kept next to the delivery rules: a bank with no
 * authenticated inventory batch is skipped with `no_eligible_stock`, never
 * assumed to hold stock.
 */
export function describeDeliverySkip(reason: string | undefined): string {
  switch (reason) {
    case DELIVERY_SKIP_REASONS.outsideServiceArea:
      return "Outside this request's service area.";
    case DELIVERY_SKIP_REASONS.noEligibleStock:
      return "No eligible, released stock recorded for this group and component.";
    case DELIVERY_SKIP_REASONS.notVerified:
      return "The organization is not verified.";
    default:
      return "Delivered to the blood bank.";
  }
}
