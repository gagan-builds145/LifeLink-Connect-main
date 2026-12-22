import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { audit } from "./lib/helpers";
import { requireHospitalAdmin } from "./lib/hospitalAdmin";
import { bedCountsValidator } from "./validators";

const BED_KEYS = ["general", "icu", "emergency", "maternity", "pediatric", "private"] as const;
type BedKey = (typeof BED_KEYS)[number];

const BED_LABELS: Record<BedKey, string> = {
  general: "General ward",
  icu: "ICU",
  emergency: "Emergency",
  maternity: "Maternity",
  pediatric: "Pediatric",
  private: "Private room",
};

function cleanCount(value: number | undefined, label: string) {
  if (value === undefined) return undefined;
  if (!Number.isFinite(value) || value < 0 || value > 100000) {
    throw new Error(`${label} beds must be between 0 and 100000.`);
  }
  return Math.round(value);
}

/**
 * Hospital admin sets total and occupied bed counts. Donors see only the total
 * counts and the number of doctors when they enquire about the hospital.
 */
export const updateHospitalBeds = mutation({
  args: {
    beds: bedCountsValidator,
    occupied: v.optional(bedCountsValidator),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const beds: Partial<Record<BedKey, number>> = {};
    for (const key of BED_KEYS) {
      const value = cleanCount(args.beds[key], BED_LABELS[key]);
      if (value !== undefined) beds[key] = value;
    }

    let occupied: Partial<Record<BedKey, number>> | undefined;
    if (args.occupied !== undefined) {
      occupied = {};
      for (const key of BED_KEYS) {
        const value = cleanCount(args.occupied[key], `${BED_LABELS[key]} occupied`);
        if (value === undefined) continue;
        const total = beds[key];
        if (total === undefined) {
          throw new Error(`Add total ${BED_LABELS[key]} beds before occupied beds.`);
        }
        if (value > total) {
          throw new Error(`${BED_LABELS[key]} occupied beds cannot be more than total beds.`);
        }
        occupied[key] = value;
      }
    }

    const hasBeds = Object.keys(beds).length > 0;
    const patch: Record<string, unknown> = {
      beds: hasBeds ? beds : undefined,
      updatedAt: Date.now(),
    };
    if (occupied !== undefined) {
      patch.bedsOccupied = Object.keys(occupied).length > 0 ? occupied : undefined;
    }
    await ctx.db.patch(org._id, patch);
    await audit(ctx, {
      actor: user,
      action: "organization.beds_updated",
      entityType: "organization",
      entityId: org.orgId,
      detail: `Bed counts updated for ${org.name}.`,
      organizationId: org._id,
    });
    return {
      ok: true,
      beds: hasBeds ? beds : null,
      occupied: occupied !== undefined ? (Object.keys(occupied).length > 0 ? occupied : null) : null,
    };
  },
});
