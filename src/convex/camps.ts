import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  audit,
  getDonorProfile,
  hasAnyRole,
  notifyUser,
  requireOrganization,
  requirePhone,
  requireRole,
  requireStaff,
  requireText,
  requireUser,
  roleOf,
} from "./lib/helpers";
import { campStatusValidator, componentValidator } from "./validators";
import { daysSince, HOME_VISIT_SLOTS } from "../lib/blood";
import { locationForPincode } from "../lib/geography";
import { queueNotification } from "./lib/messaging";

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Validates optional camp location detail. When a valid PIN Code is given
 * without coordinates, known PIN coordinates are stored so both the public
 * list and the client use the same precise point.
 */
function parseCampLocation(args: {
  pincode?: string;
  latitude?: number;
  longitude?: number;
}): { pincode?: string; latitude?: number; longitude?: number } {
  const pincode = args.pincode?.trim() || undefined;
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) {
    throw new Error("Enter a valid 6-digit PIN code for the camp, or leave it empty.");
  }
  const hasLatitude = args.latitude !== undefined;
  const hasLongitude = args.longitude !== undefined;
  if (hasLatitude !== hasLongitude) {
    throw new Error("Enter both latitude and longitude, or leave both empty.");
  }
  if (hasLatitude && hasLongitude) {
    const latitude = args.latitude as number;
    const longitude = args.longitude as number;
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new Error("Camp latitude must be between -90 and 90.");
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new Error("Camp longitude must be between -180 and 180.");
    }
    return {
      pincode,
      latitude: Math.round(latitude * 1e6) / 1e6,
      longitude: Math.round(longitude * 1e6) / 1e6,
    };
  }
  if (pincode) {
    const derived = locationForPincode(pincode)?.coords;
    if (derived) return { pincode, latitude: derived.lat, longitude: derived.lng };
  }
  return { pincode };
}

export const listPublic = query({
  args: { city: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const camps = await ctx.db.query("bloodCamps").collect();
    const orgs = await ctx.db.query("organizations").collect();
    const orgMap = new Map(orgs.filter((o) => o.status === "verified").map((o) => [o._id, o]));
    const regs = await ctx.db.query("campRegistrations").collect();
    const counts = new Map<string, number>();
    for (const r of regs) {
      if (r.status === "cancelled") continue;
      counts.set(String(r.campId), (counts.get(String(r.campId)) ?? 0) + 1);
    }
    return camps
      .filter((c) => orgMap.has(c.organizationId))
      .filter((c) => c.status !== "cancelled")
      .filter((c) => (args.city ? c.city === args.city : true))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((c) => ({
        _id: c._id,
        title: c.title,
        description: c.description,
        venue: c.venue,
        city: c.city,
        pincode: c.pincode ?? null,
        latitude: c.latitude ?? null,
        longitude: c.longitude ?? null,
        date: c.date,
        startTime: c.startTime,
        endTime: c.endTime,
        capacity: c.capacity,
        registered: counts.get(String(c._id)) ?? 0,
        organizer: c.organizer,
        status: c.status,
        organizationName: orgMap.get(c.organizationId)?.name ?? "",
        isDemo: c.isDemo ?? false,
      }));
  },
});

export const listForOrg = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireStaff(ctx);
    if (!user.organizationId) return [];
    const camps = await ctx.db
      .query("bloodCamps")
      .withIndex("by_organization", (q) => q.eq("organizationId", user.organizationId!))
      .collect();
    const regs = await ctx.db.query("campRegistrations").collect();
    return camps
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((c) => ({
        _id: c._id,
        title: c.title,
        description: c.description,
        venue: c.venue,
        city: c.city,
        pincode: c.pincode ?? null,
        latitude: c.latitude ?? null,
        longitude: c.longitude ?? null,
        date: c.date,
        startTime: c.startTime,
        endTime: c.endTime,
        capacity: c.capacity,
        organizer: c.organizer,
        status: c.status,
        registered: regs.filter(
          (r) => r.campId === c._id && r.status !== "cancelled",
        ).length,
        isDemo: c.isDemo ?? false,
      }));
  },
});

export const createCamp = mutation({
  args: {
    title: v.string(),
    description: v.string(),
    venue: v.string(),
    city: v.string(),
    pincode: v.optional(v.string()),
    latitude: v.optional(v.number()),
    longitude: v.optional(v.number()),
    date: v.string(),
    startTime: v.string(),
    endTime: v.string(),
    capacity: v.number(),
    organizer: v.string(),
  },
  handler: async (ctx, args) => {
    // Blood banks run their own camps, so the facility role is accepted here
    // alongside Red Cross oversight. The organization type is still enforced.
    const user = await requireRole(ctx, ["red_cross", "blood_bank", "admin"]);
    const org = await requireOrganization(ctx, user, ["red_cross", "blood_bank"]);
    const date = new Date(args.date);
    if (Number.isNaN(date.getTime())) throw new Error("Camp date is invalid.");
    if (date.toISOString().slice(0, 10) < todayIso()) {
      throw new Error("Camp date cannot be in the past.");
    }
    if (!Number.isFinite(args.capacity) || args.capacity < 5 || args.capacity > 1000) {
      throw new Error("Capacity must be between 5 and 1000.");
    }
    if (!/^\d{1,2}:\d{2}$/.test(args.startTime) || !/^\d{1,2}:\d{2}$/.test(args.endTime)) {
      throw new Error("Start and end times must use HH:MM.");
    }
    const now = Date.now();
    const campCity = requireText(args.city, "City", 2, 80);
    const location = parseCampLocation(args);
    const campId = await ctx.db.insert("bloodCamps", {
      organizationId: org._id,
      title: requireText(args.title, "Camp title", 3, 140),
      description: requireText(args.description, "Description", 10, 600),
      venue: requireText(args.venue, "Venue", 3, 200),
      city: campCity,
      pincode: location.pincode,
      latitude: location.latitude,
      longitude: location.longitude,
      date: date.toISOString().slice(0, 10),
      startTime: args.startTime,
      endTime: args.endTime,
      capacity: Math.round(args.capacity),
      organizer: requireText(args.organizer, "Organizer", 2, 140),
      status: "upcoming",
      createdAt: now,
      updatedAt: now,
    });
    // Announce the camp by email to donors registered in the camp's own city.
    // The camp location is what counts here, never the donor's live location.
    const city = campCity;
    const donors = await ctx.db
      .query("donorProfiles")
      .withIndex("by_city_blood", (q) => q.eq("city", city))
      .collect();
    let announced = 0;
    for (const donor of donors) {
      if (donor.available !== true) continue;
      if (announced >= 100) break;
      await queueNotification(ctx, {
        userId: donor.userId,
        title: `Donation camp in ${city}`,
        body: `${args.title} on ${args.date}, ${args.startTime}–${args.endTime} at ${args.venue}, ${city}. Register from LifeLink to hold your place. Final eligibility is checked on site.`,
        kind: "camp",
        dedupeKey: `camp-announce:${campId}:${donor._id}`,
        link: "/donation-camps",
        emailSubject: `Donation camp on ${args.date} in ${city}`,
        emailTemplate: "camp",
      });
      announced += 1;
    }

    await audit(ctx, {
      actor: user,
      action: "camp.created",
      entityType: "bloodCamp",
      entityId: String(campId),
      detail: `${args.title} on ${args.date} in ${args.city}.`,
      organizationId: org._id,
    });
    return { campId };
  },
});

export const updateCampStatus = mutation({
  args: { campId: v.id("bloodCamps"), status: campStatusValidator },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["red_cross", "blood_bank", "admin"]);
    const org = await requireOrganization(ctx, user, ["red_cross", "blood_bank"]);
    const camp = await ctx.db.get(args.campId);
    if (!camp || camp.organizationId !== org._id) {
      throw new Error("Camp not found for your organization.");
    }
    await ctx.db.patch(camp._id, { status: args.status, updatedAt: Date.now() });
    await audit(ctx, {
      actor: user,
      action: "camp.status",
      entityType: "bloodCamp",
      entityId: String(camp._id),
      detail: `Camp status set to ${args.status}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/**
 * Adds, updates or clears a published camp's PIN Code and map coordinates.
 * Uses the same validation and PIN-to-coordinate logic as createCamp. Only a
 * staff account of the camp's own organization can edit it.
 */
export const updateCampLocation = mutation({
  args: {
    campId: v.id("bloodCamps"),
    pincode: v.optional(v.union(v.string(), v.null())),
    latitude: v.optional(v.union(v.number(), v.null())),
    longitude: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["red_cross", "blood_bank", "admin"]);
    const org = await requireOrganization(ctx, user, ["red_cross", "blood_bank"]);
    const camp = await ctx.db.get(args.campId);
    if (!camp || camp.organizationId !== org._id) {
      throw new Error("Camp not found for your organization.");
    }
    const location = parseCampLocation({
      pincode: args.pincode ?? undefined,
      latitude: args.latitude ?? undefined,
      longitude: args.longitude ?? undefined,
    });
    await ctx.db.patch(camp._id, {
      // undefined removes an optional field, so cleared inputs fall back to the
      // city centre in the distance calculation.
      pincode: location.pincode,
      latitude: location.latitude,
      longitude: location.longitude,
      updatedAt: Date.now(),
    });
    const locationText = [
      location.pincode ? `PIN ${location.pincode}` : null,
      location.latitude !== undefined && location.longitude !== undefined
        ? `coordinates ${location.latitude}, ${location.longitude}`
        : null,
    ]
      .filter(Boolean)
      .join(", ");
    await audit(ctx, {
      actor: user,
      action: "camp.location_updated",
      entityType: "bloodCamp",
      entityId: String(camp._id),
      detail: locationText
        ? `Camp location updated: ${locationText}.`
        : "Camp PIN Code and map coordinates cleared; city centre is used.",
      organizationId: org._id,
    });
    return {
      ok: true,
      pincode: location.pincode ?? null,
      latitude: location.latitude ?? null,
      longitude: location.longitude ?? null,
    };
  },
});

export const registrationsForCamp = query({
  args: { campId: v.id("bloodCamps") },
  handler: async (ctx, args) => {
    const user = await requireStaff(ctx);
    if (!user.organizationId) return [];
    const camp = await ctx.db.get(args.campId);
    if (!camp || camp.organizationId !== user.organizationId) {
      throw new Error("Camp not found for your organization.");
    }
    const regs = await ctx.db
      .query("campRegistrations")
      .withIndex("by_camp", (q) => q.eq("campId", args.campId))
      .collect();
    const out = [];
    for (const r of regs) {
      const profile = await getDonorProfile(ctx, r.userId);
      const account = await ctx.db.get(r.userId);
      out.push({
        _id: r._id,
        status: r.status,
        createdAt: r.createdAt,
        name: profile?.fullName ?? account?.name ?? "Registered user",
        donorId: profile?.donorId ?? null,
        bloodGroup: profile?.bloodGroup ?? null,
        phone: profile?.shareContact ? profile?.phone ?? null : null,
      });
    }
    return out;
  },
});

export const register = mutation({
  args: { campId: v.id("bloodCamps") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    // Staff and organization accounts cannot register themselves as camp donors.
    if (!hasAnyRole(user, ["community", "donor", "member", "guardian"])) {
      throw new Error("Only member accounts can register for a blood donation camp.");
    }
    const camp = await ctx.db.get(args.campId);
    if (!camp) throw new Error("Camp not found.");
    if (camp.status === "cancelled" || camp.status === "completed") {
      throw new Error("Registration is closed for this camp.");
    }
    const existing = await ctx.db
      .query("campRegistrations")
      .withIndex("by_camp", (q) => q.eq("campId", camp._id))
      .filter((q) => q.eq(q.field("userId"), user._id))
      .first();
    if (existing && existing.status !== "cancelled") {
      throw new Error("You are already registered for this camp.");
    }
    const regs = await ctx.db
      .query("campRegistrations")
      .withIndex("by_camp", (q) => q.eq("campId", camp._id))
      .collect();
    const active = regs.filter((r) => r.status !== "cancelled").length;
    if (active >= camp.capacity) throw new Error("This camp is full.");

    if (existing) {
      await ctx.db.patch(existing._id, { status: "registered" });
    } else {
      await ctx.db.insert("campRegistrations", {
        campId: camp._id,
        userId: user._id,
        status: "registered",
        createdAt: Date.now(),
      });
    }
    await ctx.db.insert("notifications", {
      userId: user._id,
      title: "Camp registration confirmed",
      body: `You are registered for ${camp.title} on ${camp.date}. Bring a photo ID; final eligibility is assessed on site.`,
      kind: "camp",
      link: "/donation-camps",
      read: false,
      createdAt: Date.now(),
    });
    return { ok: true };
  },
});

export const cancelRegistration = mutation({
  args: { campId: v.id("bloodCamps") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const reg = await ctx.db
      .query("campRegistrations")
      .withIndex("by_camp", (q) => q.eq("campId", args.campId))
      .filter((q) => q.eq(q.field("userId"), user._id))
      .first();
    if (!reg || reg.status === "cancelled") throw new Error("No active registration found.");
    await ctx.db.patch(reg._id, { status: "cancelled" });
    return { ok: true };
  },
});

export const myRegistrations = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query("campRegistrations")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const camps = await ctx.db.query("bloodCamps").collect();
    const map = new Map(camps.map((c) => [c._id, c]));
    return rows
      .filter((r) => map.has(r.campId))
      .map((r) => {
        const camp = map.get(r.campId)!;
        return {
          _id: r._id,
          campId: r.campId,
          status: r.status,
          title: camp.title,
          date: camp.date,
          startTime: camp.startTime,
          venue: camp.venue,
          city: camp.city,
        };
      });
  },
});

export const requestHomeDonation = mutation({
  args: {
    fullName: v.string(),
    phone: v.string(),
    address: v.string(),
    city: v.string(),
    pincode: v.string(),
    preferredDate: v.string(),
    timeSlot: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (!hasAnyRole(user, ["community", "donor", "member", "guardian"])) {
      throw new Error("Only member accounts can request a home blood donation visit.");
    }
    const fullName = requireText(args.fullName, "Full name", 2, 100);
    const phone = requirePhone(args.phone);
    const address = requireText(args.address, "Address", 5, 300);
    const city = requireText(args.city, "City", 2, 80);
    const pincode = args.pincode.trim();
    if (!/^[1-9]\d{5}$/.test(pincode)) throw new Error("Enter a valid 6-digit PIN code.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.preferredDate)) {
      throw new Error("Choose a preferred date for the home visit.");
    }
    if (args.preferredDate < todayIso()) throw new Error("Preferred date cannot be in the past.");
    if (!(HOME_VISIT_SLOTS as readonly string[]).includes(args.timeSlot)) {
      throw new Error("Choose a valid time slot.");
    }
    const note = args.note?.trim() ? requireText(args.note, "Note", 1, 400) : undefined;
    const existing = await ctx.db
      .query("homeDonationRequests")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    if (
      existing.some(
        (row) =>
          row.status === "requested" &&
          row.preferredDate === args.preferredDate &&
          row.timeSlot === args.timeSlot,
      )
    ) {
      throw new Error("You already requested a home visit for this date and time slot.");
    }
    const now = Date.now();
    const requestId = await ctx.db.insert("homeDonationRequests", {
      userId: user._id,
      fullName,
      phone,
      address,
      city,
      pincode,
      preferredDate: args.preferredDate,
      timeSlot: args.timeSlot,
      note,
      status: "requested",
      createdAt: now,
      updatedAt: now,
    });
    await notifyUser(ctx, user._id, {
      title: "Home donation request received",
      body: `Your home blood donation visit request for ${args.preferredDate} (${args.timeSlot}) was sent to coordinators. They will contact you to confirm.`,
      kind: "camp",
      link: "/community/dashboard?section=donate",
    });
    await audit(ctx, {
      actor: user,
      action: "camp.home.requested",
      entityType: "homeDonationRequest",
      entityId: String(requestId),
      detail: `Home donation visit requested for ${args.preferredDate} (${args.timeSlot}) in ${city} (${pincode}).`,
    });
    return { requestId };
  },
});

export const myHomeDonationRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query("homeDonationRequests")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const recordCampDonation = mutation({
  args: {
    campId: v.id("bloodCamps"),
    registrationId: v.id("campRegistrations"),
    component: componentValidator,
    units: v.number(),
    overrideInterval: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["red_cross", "blood_bank", "admin"]);
    const org = await requireOrganization(ctx, user, ["red_cross", "blood_bank"]);
    const camp = await ctx.db.get(args.campId);
    if (!camp || camp.organizationId !== org._id) {
      throw new Error("Camp not found for your organization.");
    }
    const registration = await ctx.db.get(args.registrationId);
    if (!registration || registration.campId !== camp._id) {
      throw new Error("Registration not found for this camp.");
    }
    if (registration.status === "donated") {
      throw new Error("A donation is already recorded for this registration.");
    }
    const donor = await getDonorProfile(ctx, registration.userId);
    if (!donor) throw new Error("This attendee does not have a donor profile.");
    const sinceLast = daysSince(donor.lastDonationDate);
    if (sinceLast != null && sinceLast < 90 && !args.overrideInterval) {
      throw new Error(
        `Only ${sinceLast} day(s) since the last recorded donation. A clinician must explicitly override the 90-day advisory interval.`,
      );
    }
    if (!Number.isFinite(args.units) || args.units < 1 || args.units > 2) {
      throw new Error("Record 1–2 units for a donation.");
    }
    const today = todayIso();
    const donationId = await ctx.db.insert("donations", {
      donorProfileId: donor._id,
      donorUserId: donor.userId,
      organizationId: org._id,
      campId: camp._id,
      donationDate: today,
      component: args.component,
      units: Math.round(args.units),
      recordedByUserId: user._id,
      createdAt: Date.now(),
    });
    await ctx.db.patch(registration._id, { status: "donated" });
    await ctx.db.patch(donor._id, { lastDonationDate: today, updatedAt: Date.now() });
    await notifyUser(ctx, donor.userId, {
      title: "Donation recorded",
      body: `Thank you — ${org.name} recorded your donation at ${camp.title}.`,
      kind: "camp",
      link: "/donor/dashboard",
    });
    await audit(ctx, {
      actor: user,
      action: "camp.donation.recorded",
      entityType: "donation",
      entityId: String(donationId),
      detail: `${args.units} unit(s) recorded for ${donor.donorId} at ${camp.title}.`,
      organizationId: org._id,
    });
    return { donationId };
  },
});

export const campForReceipt = query({
  args: { campId: v.id("bloodCamps") },
  handler: async (ctx, args) => {
    const camp = await ctx.db.get(args.campId);
    if (!camp) return null;
    const org = await ctx.db.get(camp.organizationId);
    return {
      _id: camp._id,
      title: camp.title,
      date: camp.date,
      venue: camp.venue,
      city: camp.city,
      organizer: camp.organizer,
      organizationName: org?.name ?? "",
      role: roleOf(await requireUser(ctx)),
    };
  },
});
