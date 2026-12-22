import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { audit, notifyUser, requireText, requireUser } from "./lib/helpers";
import { requireHospitalAdmin } from "./lib/hospitalAdmin";
import { resolveAccountByLifeLinkId } from "./lib/family";
import { normalizeStaffRole, STAFF_ROLE_LABELS } from "./lib/staff";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_TAGS = 20;

type AchievementTag = {
  id: string;
  name: string;
  kind: "donor" | "staff" | "account";
  label: string;
  userId?: Id<"users">;
};

function validYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Resolve one tag typed by the hospital admin or reception desk.
 *
 * A tag accepts the person's own ID:
 * - staff ID of this hospital (for example SUN-DOC-0001, SUN-NUR-0001)
 * - member ID or any LifeLink ID (for example LL-D-0004)
 */
async function resolveTag(
  ctx: Parameters<typeof requireHospitalAdmin>[0],
  organizationId: Id<"organizations">,
  rawId: string,
): Promise<AchievementTag> {
  const id = rawId.trim().toUpperCase();
  if (id.length < 3) {
    throw new Error("Enter a valid member ID, LifeLink ID or staff ID.");
  }

  const staffRows = await ctx.db
    .query("doctorProfiles")
    .withIndex("by_doctor_id", (q) => q.eq("doctorId", id))
    .collect();
  if (staffRows.length > 0) {
    const ownStaff = staffRows.find((row) => row.hospitalOrgId === organizationId);
    if (!ownStaff) {
      throw new Error(`Staff ID ${id} belongs to another hospital.`);
    }
    const role = normalizeStaffRole(ownStaff.staffRole ?? "doctor");
    return {
      id,
      name: ownStaff.fullName,
      kind: "staff",
      label: STAFF_ROLE_LABELS[role],
      userId: ownStaff.userId,
    };
  }

  const account = await resolveAccountByLifeLinkId(ctx, id);
  if (account) {
    const label = account.donorProfile ? "Donor" : "LifeLink user";
    return {
      id,
      name: account.name,
      kind: account.donorProfile ? "donor" : "account",
      label,
      userId: account.userId,
    };
  }

  throw new Error(`No donor, staff or LifeLink account was found for ID ${id}.`);
}

/** Admin or reception desk uploads an achievement and tags people by ID. */
export const createAchievement = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    achievedOn: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    tagIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const title = requireText(args.title, "Achievement title", 2, 120);
    const description = requireText(args.description, "Achievement details", 2, 1200);
    let achievedOn: string | undefined;
    if (args.achievedOn) {
      if (!validYmd(args.achievedOn.trim())) {
        throw new Error("Achievement date must be a valid date (YYYY-MM-DD).");
      }
      achievedOn = args.achievedOn.trim();
    }
    if (args.tagIds.length > MAX_TAGS) {
      throw new Error(`You can tag up to ${MAX_TAGS} people in one achievement.`);
    }
    const uniqueIds: string[] = [];
    const seenIds = new Set<string>();
    for (const raw of args.tagIds) {
      const id = raw.trim().toUpperCase();
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      uniqueIds.push(id);
    }
    const tags: AchievementTag[] = [];
    for (const id of uniqueIds) {
      tags.push(await resolveTag(ctx, org._id, id));
    }

    let imageContentType: string | undefined;
    if (args.imageStorageId) {
      const stored = await ctx.storage.get(args.imageStorageId);
      if (!stored) throw new Error("The uploaded photo could not be found. Upload it again.");
      if (stored.size <= 0 || stored.size > MAX_IMAGE_BYTES) {
        throw new Error("Achievement photos must be under 5 MB.");
      }
      const type = (stored.type || "").toLowerCase();
      if (!IMAGE_TYPES.includes(type)) {
        throw new Error("Only JPEG, PNG or WebP photos are accepted.");
      }
      imageContentType = type;
    }

    const now = Date.now();
    const createdByName = user.name ?? "Hospital admin";
    const achievementId = await ctx.db.insert("hospitalAchievements", {
      organizationId: org._id,
      title,
      description,
      achievedOn,
      imageStorageId: args.imageStorageId,
      imageContentType,
      tags,
      createdByUserId: user._id,
      createdByName,
      createdAt: now,
    });

    const notified = new Set<string>();
    for (const tag of tags) {
      if (!tag.userId || notified.has(String(tag.userId))) continue;
      notified.add(String(tag.userId));
      await notifyUser(ctx, tag.userId, {
        title: "You were tagged in a hospital achievement",
        body: `${org.name} tagged you as ${tag.label} (${tag.id}) in the achievement "${title}".`,
        kind: "system",
        link: "/",
      });
    }

    await audit(ctx, {
      actor: user,
      action: "achievement.created",
      entityType: "hospitalAchievements",
      entityId: String(achievementId),
      detail: `${org.name} uploaded achievement "${title}"${
        tags.length > 0 ? ` and tagged ${tags.map((tag) => `${tag.name} (${tag.id})`).join(", ")}` : ""
      }.`,
      organizationId: org._id,
    });

    return { achievementId, tags };
  },
});

/** Achievements of the signed-in hospital admin / reception workspace. */
export const listHospitalAchievements = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalAdmin(ctx);
    const rows = await ctx.db
      .query("hospitalAchievements")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const out = [];
    for (const row of rows.sort((a, b) => b.createdAt - a.createdAt)) {
      out.push({
        _id: row._id,
        title: row.title,
        description: row.description,
        achievedOn: row.achievedOn ?? null,
        imageUrl: row.imageStorageId ? await ctx.storage.getUrl(row.imageStorageId) : null,
        tags: row.tags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          kind: tag.kind,
          label: tag.label,
        })),
        createdByName: row.createdByName,
        createdAt: row.createdAt,
      });
    }
    return out;
  },
});

/** Recent verified hospital achievements shown on the member dashboard. */
export const recentAchievements = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const take = Math.max(1, Math.min(12, Math.floor(args.limit ?? 4)));
    const rows = await ctx.db
      .query("hospitalAchievements")
      .withIndex("by_created")
      .order("desc")
      .take(60);
    const orgCache = new Map<string, { name: string; visible: boolean }>();
    const out = [];
    for (const row of rows) {
      const key = String(row.organizationId);
      let orgInfo = orgCache.get(key);
      if (!orgInfo) {
        const org = await ctx.db.get(row.organizationId);
        orgInfo = {
          name: org?.name ?? "Hospital",
          visible: Boolean(org && org.type === "hospital" && org.status === "verified"),
        };
        orgCache.set(key, orgInfo);
      }
      if (!orgInfo.visible) continue;
      out.push({
        _id: row._id,
        organizationName: orgInfo.name,
        title: row.title,
        description: row.description,
        achievedOn: row.achievedOn ?? null,
        imageUrl: row.imageStorageId ? await ctx.storage.getUrl(row.imageStorageId) : null,
        tags: row.tags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          kind: tag.kind,
          label: tag.label,
        })),
        createdAt: row.createdAt,
      });
      if (out.length >= take) break;
    }
    return out;
  },
});

/** Removes an achievement of the same hospital and deletes its photo. */
export const deleteAchievement = mutation({
  args: { achievementId: v.id("hospitalAchievements") },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const row = await ctx.db.get(args.achievementId);
    if (!row || row.organizationId !== org._id) {
      throw new Error("That achievement is not from this hospital.");
    }
    if (row.imageStorageId) {
      await ctx.storage.delete(row.imageStorageId);
    }
    await ctx.db.delete(row._id);
    await audit(ctx, {
      actor: user,
      action: "achievement.deleted",
      entityType: "hospitalAchievements",
      entityId: String(row._id),
      detail: `${org.name} deleted achievement "${row.title}".`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});
