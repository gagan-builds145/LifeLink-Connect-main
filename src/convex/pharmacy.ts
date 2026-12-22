import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  audit,
  getDonorProfile,
  notifyUser,
  requireRole,
  requireText,
  requireUser,
  rolesOf,
} from "./lib/helpers";
import { resolveAccountByIdentifier } from "./lib/memberIdentity";

const MAX_ITEMS = 20;

const medicineItemValidator = v.object({
  name: v.string(),
  dose: v.string(),
  quantity: v.string(),
  instructions: v.optional(v.string()),
});

/** Registers a pharmacy account. The role is server-assigned here. */
export const registerPharmacy = mutation({
  args: {
    name: v.string(),
    licenceNumber: v.string(),
    phone: v.string(),
    city: v.string(),
    address: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (["admin", "red_cross", "blood_bank", "hospital", "drone_ops"].includes(user.role ?? "user")) {
      throw new Error("Staff accounts cannot register as a pharmacy.");
    }
    const existing = await ctx.db
      .query("pharmacyProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (existing) throw new Error("A pharmacy profile already exists for this account.");

    const now = Date.now();
    const profileId = await ctx.db.insert("pharmacyProfiles", {
      userId: user._id,
      name: requireText(args.name, "Pharmacy name", 2, 120),
      licenceNumber: requireText(args.licenceNumber, "Licence number", 3, 60),
      phone: requireText(args.phone, "Phone", 7, 20),
      city: requireText(args.city, "City", 2, 80),
      address: requireText(args.address, "Address", 5, 300),
      createdAt: now,
      updatedAt: now,
    });
    const roles = rolesOf(user);
    if (!roles.includes("pharmacy")) roles.push("pharmacy");
    await ctx.db.patch(user._id, {
      roles,
      role: user.role === "user" || user.role === "member" || !user.role ? "pharmacy" : user.role,
      profileCompleted: true,
      city: args.city,
    });
    await audit(ctx, {
      actor: user,
      action: "pharmacy.registered",
      entityType: "pharmacyProfile",
      entityId: String(profileId),
      detail: `Pharmacy registered in ${args.city}.`,
    });
    return { profileId };
  },
});

export const myProfile = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const profile = await ctx.db
      .query("pharmacyProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .first();
    if (!profile) return null;
    return {
      _id: profile._id,
      name: profile.name,
      licenceNumber: profile.licenceNumber,
      phone: profile.phone,
      city: profile.city,
      address: profile.address,
    };
  },
});

/**
 * The pharmacy lookup. Typing a member ID returns only the medicine receipts a
 * doctor sent for that donor: the medicine lines, the doctor, the hospital and
 * the date. No other donor record is read or returned.
 */
export const lookupReceipts = query({
  args: { donorId: v.string() },
  handler: async (ctx, args) => {
    await requireRole(ctx, ["pharmacy", "admin"]);
    const donorId = args.donorId.trim().toUpperCase();
    if (donorId.length < 3) return { donorId, receipts: [] };
    const resolved = await resolveAccountByIdentifier(ctx, donorId);
    const donor = resolved ? await getDonorProfile(ctx, resolved.userId) : null;
    const lookupIds = new Set(
      [donorId, resolved?.matchedId, resolved?.memberId, resolved?.legacyId, donor?.donorId].filter(
        (value): value is string => Boolean(value),
      ),
    );
    const receipts = [];
    const seenReceipts = new Set<string>();
    for (const id of lookupIds) {
      const found = await ctx.db
        .query("medicineReceipts")
        .withIndex("by_donor_id", (q) => q.eq("donorId", id))
        .collect();
      for (const row of found) {
        if (seenReceipts.has(String(row._id))) continue;
        seenReceipts.add(String(row._id));
        receipts.push(row);
      }
    }
    const sorted = receipts.sort((a, b) => b.createdAt - a.createdAt);
    const rows = [];
    for (const receipt of sorted) {
      const hospital = await ctx.db.get(receipt.hospitalOrgId);
      rows.push({
        _id: receipt._id,
        doctorId: receipt.doctorId ?? null,
        doctorName: receipt.doctorName,
        hospitalName: hospital?.name ?? "Hospital",
        hospitalCity: hospital?.city ?? null,
        createdAt: receipt.createdAt,
        items: receipt.items,
      });
    }
    return { donorId, receipts: rows };
  },
});

/**
 * A doctor sends a medicine prescription (receipt) for a donor.
 *
 * Only a doctor account can prescribe. The hospital cannot issue a medicine
 * receipt; it only adds doctors and hospital-side details. The doctor's
 * identity and active hospital come from their server-held doctor profile.
 */
export const issueReceipt = mutation({
  args: {
    donorId: v.string(),
    doctorName: v.optional(v.string()),
    doctorId: v.optional(v.string()),
    items: v.array(medicineItemValidator),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["doctor"]);
    const profiles = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const active = profiles.find((row) => row.active) ?? profiles[0];
    if (!active) {
      throw new Error("No hospital has added you as a doctor yet.");
    }
    const org = await ctx.db.get(active.hospitalOrgId);
    if (!org || org.type !== "hospital") {
      throw new Error("Your active hospital is not available.");
    }
    const donorId = args.donorId.trim().toUpperCase();
    const resolved = await resolveAccountByIdentifier(ctx, donorId);
    const donor = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    const target = resolved ?? donor;
    if (!target) throw new Error("No Member has that Member ID.");
    const targetUserId = resolved?.userId ?? donor!.userId;
    const storedDonorId = donor?.donorId ?? resolved?.memberId ?? donorId;
    if (args.items.length < 1 || args.items.length > MAX_ITEMS) {
      throw new Error(`Add between 1 and ${MAX_ITEMS} medicines.`);
    }
    const items = args.items.map((item) => ({
      name: requireText(item.name, "Medicine name", 2, 80),
      dose: requireText(item.dose, "Dose", 1, 60),
      quantity: requireText(item.quantity, "Quantity", 1, 40),
      instructions: item.instructions?.trim() ? item.instructions.trim().slice(0, 200) : undefined,
    }));
    const now = Date.now();
    const receiptId = await ctx.db.insert("medicineReceipts", {
      donorId: storedDonorId,
      hospitalOrgId: org._id,
      issuedByUserId: user._id,
      doctorId: active.doctorId,
      doctorName: active.fullName,
      items,
      createdAt: now,
    });
    await notifyUser(ctx, targetUserId, {
      title: "Doctor sent a medicine prescription to your pharmacy",
      body: `${active.fullName} at ${org.name} sent a medicine prescription for ${items.length} medicine(s). Your pharmacy can open it with your LifeLink ID.`,
      kind: "system",
      link: "/community/dashboard",
    });
    await audit(ctx, {
      actor: user,
      action: "medicine.receipt.issued",
      entityType: "medicineReceipt",
      entityId: String(receiptId),
      detail: `Doctor ${active.doctorId} issued a medicine prescription for ${donorId} with ${items.length} item(s).`,
      organizationId: org._id,
    });
    return { receiptId, items: items.length };
  },
});

/** Receipts a doctor issued, grouped by their doctor ID. */
export const myIssuedReceipts = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, ["doctor"]);
    const profiles = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const rows: Array<{
      _id: string;
      doctorId: string | null;
      doctorName: string;
      hospitalName: string;
      hospitalCity: string | null;
      donorId: string;
      createdAt: number;
      items: Array<{ name: string; dose: string; quantity: string; instructions?: string }>;
    }> = [];
    for (const profile of profiles) {
      const receipts = await ctx.db
        .query("medicineReceipts")
        .withIndex("by_doctor_id", (q) => q.eq("doctorId", profile.doctorId))
        .collect();
      for (const receipt of receipts) {
        const hospital = await ctx.db.get(receipt.hospitalOrgId);
        rows.push({
          _id: String(receipt._id),
          doctorId: receipt.doctorId ?? null,
          doctorName: receipt.doctorName,
          hospitalName: hospital?.name ?? "Hospital",
          hospitalCity: hospital?.city ?? null,
          donorId: receipt.donorId,
          createdAt: receipt.createdAt,
          items: receipt.items,
        });
      }
    }
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  },
});
