import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  audit,
  getDonorProfile,
  notifyOrganization,
  notifyUser,
  requireOrganization,
  requireRole,
  requireText,
  requireUser,
} from "./lib/helpers";
import { queueNotification } from "./lib/messaging";
import { cityCoords, haversineKm } from "../lib/blood";
import {
  averageServiceMinutes,
  estimateArrival,
  formatDuration,
} from "../lib/appointmentArrival";

const IST_OFFSET_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;
const MAX_DAYS_AHEAD = 14;
const MAX_TOKENS_PER_DAY = 500;

/** Today's date in IST, which is the day the hospital's token list uses. */
function istToday(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  return new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** 1 -> "1st", 2 -> "2nd", 3 -> "3rd", 11 -> "11th". */
export function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function formatIstDay(iso: string): string {
  const [year, month, day] = iso.split("-");
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${Number(day)} ${months[Number(month) - 1] ?? month} ${year}`;
}

function validDateOrThrow(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Pick a valid appointment date.");
  }
  const today = istToday();
  if (date < today) throw new Error("That date is already past.");
  if (date > addDays(today, MAX_DAYS_AHEAD)) {
    throw new Error(`Appointments can be booked up to ${MAX_DAYS_AHEAD} days ahead.`);
  }
  return date;
}

async function rowsForDay(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  date: string,
) {
  return await ctx.db
    .query("hospitalAppointments")
    .withIndex("by_organization_date", (q) =>
      q.eq("organizationId", organizationId).eq("date", date),
    )
    .collect();
}

async function bookedCount(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  date: string,
): Promise<number> {
  const rows = await rowsForDay(ctx, organizationId, date);
  return rows.filter((r) => r.status === "booked").length;
}

/** Minutes per patient from the real donor-ID lookups at this hospital. */
async function serviceTime(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
  date: string,
) {
  const rows = await rowsForDay(ctx, organizationId, date);
  const lookups = rows
    .map((r) => r.servedAt)
    .filter((value): value is number => value != null);
  return averageServiceMinutes(lookups);
}

function hospitalPoint(org: Doc<"organizations">) {
  if (org.latitude != null && org.longitude != null) {
    return { lat: org.latitude, lng: org.longitude };
  }
  return cityCoords(org.city);
}

/** A validated browser location, or null. */
function browserPoint(lat?: number | null, lng?: number | null) {
  if (lat == null || lng == null) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/**
 * Straight-line distance to the hospital, in km. The browser's own location is
 * used first because it is the real starting point; the donor's city is only a
 * fallback when the browser has no fix or the donor blocks it.
 */
function donorDistanceKm(
  donorCity: string | null | undefined,
  org: Doc<"organizations">,
  coords?: { lat?: number | null; lng?: number | null } | null,
) {
  const donor = browserPoint(coords?.lat, coords?.lng) ?? cityCoords(donorCity ?? null);
  const target = hospitalPoint(org);
  if (!donor || !target) return null;
  return Math.round(haversineKm(donor, target) * 10) / 10;
}

type ArrivalInfo = {
  arriveBy: string;
  turnAt: string;
  distanceKm: number | null;
  travelMinutes: number | null;
  serviceMinutes: number;
  serviceFromData: boolean;
  mayBeLate: boolean;
};

function arrivalFor(args: {
  tokenNumber: number;
  startTime?: string | null;
  service: { minutes: number; samples: number; fromData: boolean };
  distanceKm: number | null;
}): ArrivalInfo {
  const estimate = estimateArrival({
    startTime: args.startTime,
    tokenNumber: args.tokenNumber,
    serviceMinutes: args.service.minutes,
    distanceKm: args.distanceKm,
  });
  return {
    arriveBy: estimate.arriveByLabel,
    turnAt: estimate.turnLabel,
    distanceKm: args.distanceKm,
    travelMinutes: estimate.travelMinutes,
    serviceMinutes: estimate.serviceMinutes,
    serviceFromData: args.service.fromData,
    mayBeLate: estimate.mayBeLate,
  };
}

/** One arrival line for the confirmation email. */
function arrivalSentence(info: ArrivalInfo): string {
  const parts = [`Be at the hospital by ${info.arriveBy}.`];
  if (info.distanceKm != null && info.travelMinutes != null) {
    parts.push(
      `You are about ${info.distanceKm} km away (about ${formatDuration(info.travelMinutes)} of travel).`,
    );
  }
  parts.push(
    `Your turn is ${info.turnAt}; recent patients took about ${info.serviceMinutes} min each.`,
  );
  return parts.join(" ");
}

/**
 * Lightweight hospital name suggestions for the donor search bar. Returns
 * only verified hospitals that match the typed text (name, city or area).
 */
export const suggestHospitals = query({
  args: { search: v.string() },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const term = args.search.trim().toLowerCase();
    const publicSettings = await ctx.db.query("hospitalPublicSettings").collect();
    const hiddenOrgs = new Set(
      publicSettings.filter((row) => row.listed === false).map((row) => String(row.organizationId)),
    );
    const rows = (await ctx.db.query("organizations").collect())
      .filter((o) => o.type === "hospital" && o.status === "verified")
      .filter((o) => !hiddenOrgs.has(String(o._id)))
      .filter((o) =>
        term.length === 0
          ? true
          : o.name.toLowerCase().includes(term) ||
            o.city.toLowerCase().includes(term) ||
            (o.area ?? "").toLowerCase().includes(term),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 8);
    const out = [];
    for (const org of rows) {
      out.push({
        organizationId: org._id,
        name: org.name,
        city: org.city,
        area: org.area ?? null,
        photoUrl: org.photoStorageId ? await ctx.storage.getUrl(org.photoStorageId) : null,
      });
    }
    return out;
  },
});

/**
 * Verified hospitals with their day's token numbers and the donor's own turn,
 * for the donor search.
 */
export const searchHospitals = query({
  args: {
    search: v.optional(v.string()),
    date: v.optional(v.string()),
    /** Browser location of the donor, when the page has it. */
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const donor = await getDonorProfile(ctx, user._id);
    const date = args.date && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : istToday();
    const term = (args.search ?? "").trim().toLowerCase();
    const publicSettings = await ctx.db.query("hospitalPublicSettings").collect();
    const hiddenOrgs = new Set(
      publicSettings.filter((row) => row.listed === false).map((row) => String(row.organizationId)),
    );
    const hospitals = (await ctx.db.query("organizations").collect())
      .filter((o) => o.type === "hospital" && o.status === "verified")
      .filter((o) => !hiddenOrgs.has(String(o._id)))
      .filter((o) =>
        term
          ? o.name.toLowerCase().includes(term) ||
            o.city.toLowerCase().includes(term) ||
            (o.area ?? "").toLowerCase().includes(term)
          : true,
      )
      .sort((a, b) => a.name.localeCompare(b.name));

    const settings = await ctx.db.query("hospitalTokenSettings").collect();
    const settingsByOrg = new Map(settings.map((s) => [String(s.organizationId), s]));
    const mine = await ctx.db
      .query("hospitalAppointments")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    const out = [];
    for (const hospital of hospitals.slice(0, 30)) {
      const setting = settingsByOrg.get(String(hospital._id));
      const total = setting?.tokensPerDay ?? 0;
      const booked = await bookedCount(ctx, hospital._id, date);
      const active = mine.find(
        (a) => a.organizationId === hospital._id && a.date === date && a.status === "booked",
      );
      const service = await serviceTime(ctx, hospital._id, date);
      const live = browserPoint(args.lat, args.lng);
      const distanceKm = donorDistanceKm(donor?.city, hospital, live);
      out.push({
        organizationId: hospital._id,
        name: hospital.name,
        city: hospital.city,
        area: hospital.area ?? null,
        phone: hospital.phone,
        tokensPerDay: total,
        tokensBooked: booked,
        tokensLeft: Math.max(0, total - booked),
        requirements: setting?.requirements ?? null,
        myTokenNumber: active?.tokenNumber ?? null,
        myTokenLabel: active ? ordinal(active.tokenNumber) : null,
        myArrival: active
          ? arrivalFor({
              tokenNumber: active.tokenNumber,
              startTime: setting?.startTime,
              service,
              distanceKm,
            })
          : null,
        distanceKm,
        usedBrowserLocation: live != null,
        serviceMinutes: service.minutes,
        serviceFromData: service.fromData,
        open: total > 0,
      });
    }
    return { date, hospitals: out };
  },
});

/** One hospital's token board for a day, used by the hospital page after search. */
export const hospitalDayBoard = query({
  args: {
    organizationId: v.id("organizations"),
    date: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const donor = await getDonorProfile(ctx, user._id);
    const hospital = await ctx.db.get(args.organizationId);
    if (!hospital || hospital.type !== "hospital" || hospital.status !== "verified") {
      return null;
    }
    const publicSettings = await ctx.db
      .query("hospitalPublicSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", hospital._id))
      .first();
    if (publicSettings && publicSettings.listed === false) return null;
    const date = args.date && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : istToday();
    const setting = await ctx.db
      .query("hospitalTokenSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", hospital._id))
      .first();
    const total = setting?.tokensPerDay ?? 0;
    const booked = await bookedCount(ctx, hospital._id, date);
    const mine = await ctx.db
      .query("hospitalAppointments")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const active = mine.find(
      (a) => a.organizationId === hospital._id && a.date === date && a.status === "booked",
    );
    const service = await serviceTime(ctx, hospital._id, date);
    const live = browserPoint(args.lat, args.lng);
    const distanceKm = donorDistanceKm(donor?.city, hospital, live);
    return {
      date,
      organizationId: hospital._id,
      name: hospital.name,
      city: hospital.city,
      area: hospital.area ?? null,
      phone: hospital.phone,
      tokensPerDay: total,
      tokensBooked: booked,
      tokensLeft: Math.max(0, total - booked),
      requirements: setting?.requirements ?? null,
      myTokenNumber: active?.tokenNumber ?? null,
      myTokenLabel: active ? ordinal(active.tokenNumber) : null,
      myArrival: active
        ? arrivalFor({
            tokenNumber: active.tokenNumber,
            startTime: setting?.startTime,
            service,
            distanceKm,
          })
        : null,
      distanceKm,
      usedBrowserLocation: live != null,
      serviceMinutes: service.minutes,
      serviceFromData: service.fromData,
      open: total > 0,
    };
  },
});

export const myAppointments = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const donor = await getDonorProfile(ctx, user._id);
    const memberProfile = donor
      ? null
      : await ctx.db
          .query("memberProfiles")
          .withIndex("by_user", (q) => q.eq("userId", user._id))
          .unique();
    const patientCity = donor?.city ?? memberProfile?.district ?? user.city;
    const rows = await ctx.db
      .query("hospitalAppointments")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const orgs = await ctx.db.query("organizations").collect();
    const settings = await ctx.db.query("hospitalTokenSettings").collect();
    const orgMap = new Map(orgs.map((o) => [String(o._id), o]));
    const settingsByOrg = new Map(settings.map((s) => [String(s.organizationId), s]));

    const out = [];
    for (const row of rows.sort((a, b) => b.createdAt - a.createdAt)) {
      const org = orgMap.get(String(row.organizationId));
      const setting = settingsByOrg.get(String(row.organizationId));
      const service = org ? await serviceTime(ctx, row.organizationId, row.date) : null;
      out.push({
        _id: row._id,
        date: row.date,
        status: row.status,
        tokenNumber: row.tokenNumber,
        tokenLabel: ordinal(row.tokenNumber),
        requirements: row.requirements,
        hospitalName: org?.name ?? "Hospital",
        hospitalCity: org?.city ?? null,
        hospitalAddress: org?.address ?? null,
        hospitalPhone: org?.phone ?? null,
        upcoming: row.status === "booked" && row.date >= istToday(),
        arrival:
          org && service
            ? arrivalFor({
                tokenNumber: row.tokenNumber,
                startTime: setting?.startTime,
                service,
                distanceKm: row.distanceKm ?? donorDistanceKm(patientCity, org),
              })
            : null,
      });
    }
    return out;
  },
});

/**
 * Books one doctor-appointment token. The token number is the donor's queue
 * position for that day, and the reply carries the time the donor must be at
 * the hospital.
 */
export const book = mutation({
  args: {
    organizationId: v.id("organizations"),
    date: v.string(),
    /** Browser location of the donor, when the page has it. */
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const donor = await getDonorProfile(ctx, user._id);
    const memberProfile = donor
      ? null
      : await ctx.db
          .query("memberProfiles")
          .withIndex("by_user", (q) => q.eq("userId", user._id))
          .unique();
    if (!donor && !memberProfile) {
      throw new Error("Complete your Member profile before you book a hospital appointment.");
    }
    const patientName = donor?.fullName ?? memberProfile?.fullName ?? user.name ?? "Member";
    const patientCity = donor?.city ?? memberProfile?.district ?? user.city;
    const hospital = await ctx.db.get(args.organizationId);
    if (!hospital || hospital.type !== "hospital" || hospital.status !== "verified") {
      throw new Error("That hospital is not available for appointments.");
    }
    const date = validDateOrThrow(args.date);

    const setting = await ctx.db
      .query("hospitalTokenSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", hospital._id))
      .first();
    if (!setting || setting.tokensPerDay < 1) {
      throw new Error("This hospital has not opened appointment tokens yet.");
    }

    const existing = (await rowsForDay(ctx, hospital._id, date)).filter(
      (a) => a.status === "booked",
    );
    if (existing.some((a) => a.userId === user._id)) {
      throw new Error("You already hold a token for this hospital on that day.");
    }
    if (existing.length >= setting.tokensPerDay) {
      throw new Error("All tokens for that day are taken. Try another date.");
    }

    const tokenNumber = existing.length + 1;
    const now = Date.now();
    const live = browserPoint(args.lat, args.lng);
    // The point is used here only. What is stored is the distance it gives, so
    // no precise location data reaches the database.
    const distanceKm = donorDistanceKm(patientCity, hospital, live);
    const appointmentId = await ctx.db.insert("hospitalAppointments", {
      organizationId: hospital._id,
      userId: user._id,
      donorProfileId: donor?._id,
      date,
      tokenNumber,
      status: "booked",
      requirements: setting.requirements,
      distanceKm: distanceKm ?? undefined,
      createdAt: now,
      updatedAt: now,
    });

    const service = await serviceTime(ctx, hospital._id, date);
    const arrival = arrivalFor({
      tokenNumber,
      startTime: setting.startTime,
      service,
      distanceKm,
    });

    const label = ordinal(tokenNumber);
    const requirementsLine = setting.requirements
      ? ` What to bring: ${setting.requirements}`
      : " Bring a photo ID.";
    await queueNotification(ctx, {
      userId: user._id,
      title: `Doctor appointment booked · token ${label}`,
      body: `Your token for ${hospital.name} on ${formatIstDay(date)} is ${label}. ${arrivalSentence(arrival)}${requirementsLine} Show this token at the hospital reception.`,
      kind: "match",
      dedupeKey: `hospital-appointment:${appointmentId}`,
      link: "/community/dashboard?section=donate",
      emailSubject: `Your appointment at ${hospital.name} is booked · token ${label}`,
      emailTemplate: "appointment",
    });

    await notifyOrganization(ctx, hospital._id, {
      title: `Appointment token ${label} booked`,
      body: `${patientName} booked token ${label} for ${formatIstDay(date)}. Expected turn ${arrival.turnAt}.`,
      kind: "system",
      link: "/hospital/dashboard",
    });

    await audit(ctx, {
      actor: user,
      action: "appointment.booked",
      entityType: "hospitalAppointment",
      entityId: String(appointmentId),
      detail: `Token ${tokenNumber} for ${formatIstDay(date)} at ${hospital.name}. Arrival by ${arrival.arriveBy}.`,
      organizationId: hospital._id,
    });

    return {
      appointmentId,
      tokenNumber,
      tokenLabel: label,
      date,
      requirements: setting.requirements,
      arrival,
    };
  },
});

export const cancel = mutation({
  args: { appointmentId: v.id("hospitalAppointments") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const appointment = await ctx.db.get(args.appointmentId);
    if (!appointment || appointment.userId !== user._id) {
      throw new Error("That appointment could not be found for your account.");
    }
    if (appointment.status !== "booked") {
      throw new Error("Only a booked appointment can be cancelled.");
    }
    await ctx.db.patch(appointment._id, { status: "cancelled", updatedAt: Date.now() });
    const hospital = await ctx.db.get(appointment.organizationId);
    await notifyUser(ctx, user._id, {
      title: "Appointment cancelled",
      body: `Your appointment at ${hospital?.name ?? "the hospital"} on ${formatIstDay(appointment.date)} was cancelled.`,
      kind: "system",
      category: "appointments",
      link: "/community/dashboard?section=donate&tab=appointments",
      pushTitle: "Appointment cancelled",
      pushBody: `Your appointment at ${hospital?.name ?? "the hospital"} on ${formatIstDay(appointment.date)} was cancelled.`,
    });
    return { ok: true };
  },
});

export const saveSettings = mutation({
  args: {
    tokensPerDay: v.number(),
    requirements: v.string(),
    startTime: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["hospital", "admin"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    if (
      !Number.isFinite(args.tokensPerDay) ||
      args.tokensPerDay < 0 ||
      args.tokensPerDay > MAX_TOKENS_PER_DAY
    ) {
      throw new Error(`Tokens per day must be between 0 and ${MAX_TOKENS_PER_DAY}.`);
    }
    const startTime = args.startTime ?? "09:00";
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(startTime)) {
      throw new Error("Start time must use HH:MM.");
    }
    const tokensPerDay = Math.round(args.tokensPerDay);
    const requirements = requireText(args.requirements, "Requirements", 5, 500);
    const existing = await ctx.db
      .query("hospitalTokenSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        tokensPerDay,
        requirements,
        startTime,
        updatedByUserId: user._id,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("hospitalTokenSettings", {
        organizationId: org._id,
        tokensPerDay,
        requirements,
        startTime,
        updatedByUserId: user._id,
        updatedAt: now,
      });
    }
    await audit(ctx, {
      actor: user,
      action: "appointment.settings",
      entityType: "organization",
      entityId: org.orgId,
      detail: `Token limit set to ${tokensPerDay} per day from ${startTime}.`,
      organizationId: org._id,
    });
    return { ok: true, tokensPerDay, startTime };
  },
});

/** The hospital's token list for one day, with each donor's arrival time. */
export const bookingsForDate = query({
  args: { date: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (!user.organizationId) return { date: istToday(), bookings: [], settings: null, service: null };
    const org = await ctx.db.get(user.organizationId);
    if (!org || org.type !== "hospital") {
      return { date: istToday(), bookings: [], settings: null, service: null };
    }
    const date = args.date && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : istToday();
    const setting = await ctx.db
      .query("hospitalTokenSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    const rows = await rowsForDay(ctx, org._id, date);
    const users = await ctx.db.query("users").collect();
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const profiles = await ctx.db.query("donorProfiles").collect();
    const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));
    const service = await serviceTime(ctx, org._id, date);

    return {
      date,
      settings: setting
        ? {
            tokensPerDay: setting.tokensPerDay,
            requirements: setting.requirements,
            startTime: setting.startTime ?? "09:00",
          }
        : null,
      service: {
        minutes: service.minutes,
        samples: service.samples,
        fromData: service.fromData,
      },
      bookings: rows
        .sort((a, b) => a.tokenNumber - b.tokenNumber)
        .map((row) => {
          const profile = profileMap.get(String(row.userId));
          const account = userMap.get(String(row.userId));
          return {
            _id: row._id,
            tokenNumber: row.tokenNumber,
            tokenLabel: ordinal(row.tokenNumber),
            status: row.status,
            donorId: profile?.donorId ?? null,
            donorName: profile?.fullName ?? account?.name ?? "Donor",
            bloodGroup: profile?.bloodGroup ?? null,
            phone: profile?.phone ?? null,
            city: profile?.city ?? null,
            servedAt: row.servedAt ?? null,
            arrival: arrivalFor({
              tokenNumber: row.tokenNumber,
              startTime: setting?.startTime,
              service,
              distanceKm: row.distanceKm ?? donorDistanceKm(profile?.city, org),
            }),
          };
        }),
    };
  },
});

/**
 * The desk lookup. Hospital staff type the donor's LifeLink ID; this returns
 * that donor's token for the day. Calling `serveDonor` with the same ID records
 * the moment the doctor opened the record, which is the input for the
 * minutes-per-patient part of the arrival model.
 */
export const lookupDonor = query({
  args: { donorId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (!user.organizationId) return null;
    const org = await ctx.db.get(user.organizationId);
    if (!org || org.type !== "hospital") return null;
    const donorId = args.donorId.trim().toUpperCase();
    if (!donorId) return null;
    const profile = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    if (!profile) return null;
    const today = istToday();
    const rows = await rowsForDay(ctx, org._id, today);
    const appointment = rows.find((r) => r.userId === profile.userId && r.status === "booked");
    const setting = await ctx.db
      .query("hospitalTokenSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    const service = await serviceTime(ctx, org._id, today);
    return {
      donorId: profile.donorId,
      name: profile.fullName,
      bloodGroup: profile.bloodGroup,
      appointmentId: appointment?._id ?? null,
      tokenNumber: appointment?.tokenNumber ?? null,
      tokenLabel: appointment ? ordinal(appointment.tokenNumber) : null,
      requirements: appointment?.requirements ?? setting?.requirements ?? null,
      servedAt: appointment?.servedAt ?? null,
      arrival: appointment
        ? arrivalFor({
            tokenNumber: appointment.tokenNumber,
            startTime: setting?.startTime,
            service,
            distanceKm: appointment.distanceKm ?? donorDistanceKm(profile.city, org),
          })
        : null,
    };
  },
});

/** Marks a booked donor as seen now, feeding the minutes-per-patient model. */
export const serveDonor = mutation({
  args: { donorId: v.string() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["hospital", "admin"]);
    const org = await requireOrganization(ctx, user, ["hospital"]);
    const donorId = args.donorId.trim().toUpperCase();
    const profile = await ctx.db
      .query("donorProfiles")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .first();
    if (!profile) throw new Error("No donor has that LifeLink ID.");
    const today = istToday();
    const rows = await rowsForDay(ctx, org._id, today);
    const appointment = rows.find((r) => r.userId === profile.userId && r.status === "booked");
    if (!appointment) {
      throw new Error("That donor has no booked token for today at this hospital.");
    }
    const now = Date.now();
    await ctx.db.patch(appointment._id, { servedAt: now, updatedAt: now });
    await audit(ctx, {
      actor: user,
      action: "appointment.served",
      entityType: "hospitalAppointment",
      entityId: String(appointment._id),
      detail: `Donor ${profile.donorId} recorded at the desk (token ${appointment.tokenNumber}).`,
      organizationId: org._id,
    });
    const service = await serviceTime(ctx, org._id, today);
    return {
      ok: true,
      tokenLabel: ordinal(appointment.tokenNumber),
      servedAt: now,
      serviceMinutes: service.minutes,
      serviceSamples: service.samples,
      serviceFromData: service.fromData,
    };
  },
});
