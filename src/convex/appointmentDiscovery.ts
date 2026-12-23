/**
 * Smart appointment discovery, Lily symptom understanding, and member doctor
 * booking.
 *
 * Provider data is read from the same verified doctor and hospital records
 * used by the rest of LifeLink. Lily's symptom conversation is processed on
 * the server per request and is not stored, so no sensitive symptom history is
 * retained. Member appointment history is always scoped to the signed-in user.
 */

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  audit,
  getDonorProfile,
  notifyOrganization,
  requireText,
  requireUser,
} from "./lib/helpers";
import { queueNotification } from "./lib/messaging";
import { staffRoleOf } from "./lib/staff";
import { effectiveVerificationStatus } from "../lib/verification";
import {
  categoryForSpecialty,
  isSpecialtyKey,
  type DoctorResult,
  type HospitalResult,
  type SearchIntent,
  type SpecialtyKey,
} from "../lib/appointmentDiscovery";
import { analyzeSymptoms, classifyAppointmentQuery } from "./lib/symptomTriage";
import {
  addDaysYmd,
  getDoctorAvailability,
  hmToMinutes,
  istToday,
  searchProviderDirectory,
  validHm,
  validYmd,
} from "./lib/appointmentProviders";

const MAX_QUERY_CHARS = 200;
const MAX_SYMPTOM_TEXT_CHARS = 4_000;
const MAX_SYMPTOM_ITEMS = 30;
const BOOKING_WINDOW_DAYS = 14;

const durationValidator = v.union(
  v.literal("today"),
  v.literal("1_2_days"),
  v.literal("3_7_days"),
  v.literal("1_4_weeks"),
  v.literal("over_month"),
);
const severityValidator = v.union(v.literal("mild"), v.literal("moderate"), v.literal("severe"));
const trendValidator = v.union(v.literal("better"), v.literal("same"), v.literal("worse"));

async function resolveServiceArea(
  ctx: QueryCtx,
  user: Doc<"users">,
  explicit?: string,
): Promise<string | undefined> {
  const given = explicit?.trim().slice(0, 80);
  if (given) return given;
  if (user.city?.trim()) return user.city.trim();
  const memberProfile = await ctx.db
    .query("memberProfiles")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .unique();
  if (memberProfile?.district?.trim()) return memberProfile.district.trim();
  return undefined;
}

function cleanSymptomList(values: string[] | undefined): string[] {
  return (values ?? [])
    .map((value) => value.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, MAX_SYMPTOM_ITEMS);
}

/* ------------------------------------------------------------------ *
 * Search bar
 * ------------------------------------------------------------------ */

export const search = query({
  args: {
    query: v.string(),
    /** Optional refinement chosen by the member when the input is ambiguous. */
    mode: v.optional(v.union(v.literal("doctor"), v.literal("hospital"))),
    location: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const raw = args.query.trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_CHARS);
    const location = await resolveServiceArea(ctx, user, args.location);

    if (!raw) {
      return {
        query: "",
        intent: "empty" as SearchIntent,
        specialty: null as { key: SpecialtyKey; label: string } | null,
        emergency: false,
        doctors: [] as DoctorResult[],
        hospitals: [] as HospitalResult[],
        message: null as string | null,
        prompt: null as string | null,
      };
    }

    const classified = classifyAppointmentQuery(raw);
    let intent: SearchIntent = args.mode ?? classified.intent;
    let specialtyKey: SpecialtyKey | null =
      args.mode ? null : classified.specialtyKey;

    if (args.mode === "doctor" || args.mode === "hospital") {
      intent = args.mode;
      specialtyKey = null;
    }

    if (intent === "symptom") {
      return {
        query: raw,
        intent,
        specialty: null,
        emergency: classified.hasEmergency,
        doctors: [],
        hospitals: [],
        message: null,
        prompt: null,
      };
    }

    if (intent === "doctor") {
      const stripped = raw.replace(/^(dr|doctor|doc)\b\.?\s*/i, "").trim();
      if (!stripped) {
        return {
          query: raw,
          intent: "ambiguous" as SearchIntent,
          specialty: null,
          emergency: false,
          doctors: [],
          hospitals: [],
          message: null,
          prompt: "Enter a doctor's name, or choose a specialty below.",
        };
      }
      const results = await searchProviderDirectory(ctx, {
        doctorNameQuery: raw,
        location,
      });
      return {
        query: raw,
        intent,
        specialty: null,
        emergency: false,
        doctors: results.doctors,
        hospitals: [],
        message:
          results.doctors.length === 0
            ? `No verified doctor matches “${raw}” yet. Try another spelling, choose a specialty, or describe your symptoms.`
            : null,
        prompt: null,
      };
    }

    if (intent === "hospital") {
      const results = await searchProviderDirectory(ctx, {
        hospitalNameQuery: raw,
        location,
      });
      return {
        query: raw,
        intent,
        specialty: null,
        emergency: false,
        doctors: [],
        hospitals: results.hospitals,
        message:
          results.hospitals.length === 0
            ? `No verified hospital matches “${raw}” yet. Try another spelling or choose a specialty.`
            : null,
        prompt: null,
      };
    }

    if (intent === "specialty" && specialtyKey && isSpecialtyKey(specialtyKey)) {
      const category = categoryForSpecialty(specialtyKey);
      const results = await searchProviderDirectory(ctx, {
        specialtyKey,
        location,
      });
      const hasResults = results.doctors.length > 0 || results.hospitals.length > 0;
      return {
        query: raw,
        intent,
        specialty: { key: category.key, label: category.label },
        emergency: false,
        doctors: results.doctors,
        hospitals: results.hospitals,
        message: hasResults
          ? null
          : `No verified ${category.label} doctors or hospitals are listed in LifeLink yet. Try another specialty or describe your symptoms.`,
        prompt: null,
      };
    }

    // Ambiguous input: check real database names before asking the member what
    // they meant. This also supports a single surname or hospital nickname.
    if (intent === "ambiguous") {
      const doctorResults = await searchProviderDirectory(ctx, {
        doctorNameQuery: raw,
        location,
        limitDoctors: 12,
        limitHospitals: 0,
      });
      if (doctorResults.doctors.length > 0) {
        return {
          query: raw,
          intent: "doctor" as SearchIntent,
          specialty: null,
          emergency: false,
          doctors: doctorResults.doctors,
          hospitals: [],
          message: null,
          prompt: null,
        };
      }
      const hospitalResults = await searchProviderDirectory(ctx, {
        hospitalNameQuery: raw,
        location,
        limitHospitals: 8,
      });
      if (hospitalResults.hospitals.length > 0) {
        return {
          query: raw,
          intent: "hospital" as SearchIntent,
          specialty: null,
          emergency: false,
          doctors: [],
          hospitals: hospitalResults.hospitals,
          message: null,
          prompt: null,
        };
      }
      return {
        query: raw,
        intent: "ambiguous" as SearchIntent,
        specialty: null,
        emergency: false,
        doctors: [],
        hospitals: [],
        message: null,
        prompt:
          "Would you like to search for a doctor or hospital, or describe your symptoms to Lily?",
      };
    }

    return {
      query: raw,
      intent: "ambiguous" as SearchIntent,
      specialty: null,
      emergency: false,
      doctors: [],
      hospitals: [],
      message: null,
      prompt: "Choose a specialty below, or describe the symptoms you are feeling.",
    };
  },
});

/* ------------------------------------------------------------------ *
 * Lily symptom understanding
 * ------------------------------------------------------------------ */

export const analyze = query({
  args: {
    text: v.string(),
    latestMessage: v.optional(v.string()),
    selectedSymptoms: v.optional(v.array(v.string())),
    customSymptoms: v.optional(v.array(v.string())),
    duration: v.optional(durationValidator),
    severity: v.optional(severityValidator),
    trend: v.optional(trendValidator),
    hadBefore: v.optional(v.boolean()),
    location: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const location = await resolveServiceArea(ctx, user, args.location);
    const text = args.text.trim().slice(0, MAX_SYMPTOM_TEXT_CHARS);
    const selectedSymptoms = cleanSymptomList(args.selectedSymptoms);
    const customSymptoms = cleanSymptomList(args.customSymptoms);
    const latestMessage = args.latestMessage?.trim().slice(0, 600) || undefined;

    const triage = analyzeSymptoms({
      text,
      latestMessage,
      selectedSymptoms,
      customSymptoms,
      duration: args.duration,
      severity: args.severity,
      trend: args.trend,
      hadBefore: args.hadBefore,
    });

    if (triage.emergency) {
      return {
        ...triage,
        doctors: [] as DoctorResult[],
        hospitals: [] as HospitalResult[],
        providersMessage: null as string | null,
      };
    }

    let doctors: DoctorResult[] = [];
    let hospitals: HospitalResult[] = [];
    let providersMessage: string | null = null;
    let reply = triage.reply;

    if (triage.readyForRecommendations && triage.suggestedSpecialty) {
      const results = await searchProviderDirectory(ctx, {
        specialtyKey: triage.suggestedSpecialty.key,
        location,
        requireDoctorForHospital: true,
      });
      doctors = results.doctors;
      hospitals = results.hospitals;
      if (doctors.length === 0) {
        providersMessage = `I could not find a verified ${triage.suggestedSpecialty.label} doctor listed in LifeLink right now. Please do not wait if your symptoms are severe — seek care from a qualified doctor.`;
        reply = `${triage.reply} ${providersMessage}`;
      } else if (doctors.every((doctor) => doctor.totalAvailableSlots === 0)) {
        providersMessage =
          "Verified doctors are listed below, but no appointment slots are posted yet. You can check again later or choose another specialty.";
      }
    }

    return {
      ...triage,
      reply,
      doctors,
      hospitals,
      providersMessage,
    };
  },
});

/* ------------------------------------------------------------------ *
 * Doctor availability and member booking
 * ------------------------------------------------------------------ */

export const doctorAvailability = query({
  args: {
    doctorProfileId: v.id("doctorProfiles"),
    location: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const location = await resolveServiceArea(ctx, user, args.location);
    const result = await getDoctorAvailability(ctx, args.doctorProfileId, location);
    return result;
  },
});

async function ownMemberIdentifiers(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<string[]> {
  const ids = new Set<string>();
  const donor = await getDonorProfile(ctx, userId);
  if (donor?.donorId) ids.add(donor.donorId.trim().toUpperCase());
  const memberIds = await ctx.db
    .query("memberIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of memberIds) ids.add(row.memberId.trim().toUpperCase());
  return Array.from(ids).filter(Boolean);
}

async function doctorBookable(
  ctx: QueryCtx,
  doctorProfileId: Id<"doctorProfiles">,
): Promise<{ doctor: Doc<"doctorProfiles">; org: Doc<"organizations"> } | null> {
  const doctor = await ctx.db.get(doctorProfileId);
  if (!doctor) return null;
  if (staffRoleOf(doctor) !== "doctor") return null;
  if (doctor.active === false || doctor.publicVisible === false) return null;
  if (effectiveVerificationStatus(doctor) !== "approved") return null;
  const org = await ctx.db.get(doctor.hospitalOrgId);
  if (!org || org.type !== "hospital" || org.status !== "verified") return null;
  const publicSettings = await ctx.db
    .query("hospitalPublicSettings")
    .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
    .first();
  if (publicSettings && publicSettings.listed === false) return null;
  return { doctor, org };
}

export const myDoctorAppointments = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rowsById = new Map<string, Doc<"doctorAppointments">>();

    // New bookings carry userId. Reception-created rows can be linked through
    // the signed-in member's own LifeLink/donor IDs, without ever reading
    // another member's records.
    const ownRows = await ctx.db
      .query("doctorAppointments")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    for (const row of ownRows) rowsById.set(String(row._id), row);

    const identifiers = await ownMemberIdentifiers(ctx, user._id);
    for (const identifier of identifiers) {
      const legacyRows = await ctx.db
        .query("doctorAppointments")
        .withIndex("by_donor_id", (q) => q.eq("donorId", identifier))
        .collect();
      for (const row of legacyRows) {
        if (row.userId && row.userId !== user._id) continue;
        rowsById.set(String(row._id), row);
      }
    }

    const rows = Array.from(rowsById.values()).sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.time.localeCompare(a.time) ||
        b.createdAt - a.createdAt,
    );

    const out = [];
    for (const row of rows.slice(0, 100)) {
      const profile = await ctx.db.get(row.doctorProfileId);
      const org = await ctx.db.get(row.organizationId);
      let photoUrl: string | null = null;
      if (profile) {
        const account = await ctx.db.get(profile.userId);
        const photoId = profile.photoStorageId ?? account?.avatarStorageId;
        if (photoId) photoUrl = await ctx.storage.getUrl(photoId);
      }
      const eligible = await doctorBookable(ctx, row.doctorProfileId);
      out.push({
        appointmentId: String(row._id),
        doctorProfileId: String(row.doctorProfileId),
        doctorName: row.doctorName,
        specialty:
          profile?.specialty?.trim() ||
          profile?.department?.trim() ||
          profile?.designation?.trim() ||
          null,
        qualification: profile?.qualification?.trim() || null,
        photoUrl,
        hospitalName: org?.name ?? profile?.hospitalName ?? "Hospital",
        hospitalCity: org?.city ?? null,
        date: row.date,
        time: row.time,
        status: row.status,
        canBookAgain: Boolean(eligible),
        createdAt: row.createdAt,
      });
    }
    return out;
  },
});

export const bookDoctorAppointment = mutation({
  args: {
    doctorProfileId: v.id("doctorProfiles"),
    date: v.string(),
    time: v.string(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    const today = istToday(now);
    const date = args.date.trim();
    if (!validYmd(date)) throw new Error("Pick a valid appointment date.");
    if (date < today) throw new Error("Appointment date cannot be in the past.");
    if (date > addDaysYmd(today, BOOKING_WINDOW_DAYS)) {
      throw new Error(`Appointments can be booked up to ${BOOKING_WINDOW_DAYS} days ahead.`);
    }
    const time = args.time.trim();
    if (!validHm(time)) throw new Error("Pick a valid appointment time.");

    const donor = await getDonorProfile(ctx, user._id);
    const memberProfile = donor
      ? null
      : await ctx.db
          .query("memberProfiles")
          .withIndex("by_user", (q) => q.eq("userId", user._id))
          .unique();
    if (!donor && !memberProfile) {
      throw new Error("Complete your Member profile before booking a doctor appointment.");
    }
    const patientName = requireText(
      donor?.fullName ?? memberProfile?.fullName ?? user.name ?? "",
      "Patient name",
      2,
      100,
    );
    const phone = (donor?.phone ?? memberProfile?.phone ?? user.phone ?? "").trim().slice(0, 20);
    const reason = args.reason?.trim().slice(0, 200) || undefined;

    const bookable = await doctorBookable(ctx, args.doctorProfileId);
    if (!bookable) {
      throw new Error("This doctor is not available for online booking right now.");
    }
    const { doctor, org } = bookable;

    if (date === today) {
      const nowIst = new Date(now + 5.5 * 3_600_000);
      const nowMinutes = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();
      if (hmToMinutes(time) <= nowMinutes) {
        throw new Error("That time has already passed. Choose a later slot.");
      }
    }

    const schedule = await ctx.db
      .query("doctorSchedules")
      .withIndex("by_doctor_date", (q) =>
        q.eq("doctorProfileId", doctor._id).eq("date", date),
      )
      .first();
    if (!schedule) {
      throw new Error("This doctor has no schedule posted for the selected date.");
    }
    if (!validHm(schedule.startTime) || !validHm(schedule.endTime)) {
      throw new Error("This doctor's schedule is not valid for booking.");
    }
    const start = hmToMinutes(schedule.startTime);
    const end = hmToMinutes(schedule.endTime);
    const slotMinutes = Math.max(1, Math.floor(schedule.slotMinutes));
    const timeMinutes = hmToMinutes(time);
    if (
      timeMinutes < start ||
      timeMinutes + slotMinutes > end ||
      (timeMinutes - start) % slotMinutes !== 0
    ) {
      throw new Error("Choose an available time slot inside the doctor's schedule.");
    }

    const existing = await ctx.db
      .query("doctorAppointments")
      .withIndex("by_doctor_date", (q) =>
        q.eq("doctorProfileId", doctor._id).eq("date", date),
      )
      .collect();
    const booked = existing.filter((row) => row.status === "booked");
    if (booked.some((row) => row.time === time)) {
      throw new Error("That time slot was just booked. Please choose another available slot.");
    }
    const capacity = Math.floor((end - start) / slotMinutes);
    if (booked.length >= capacity) {
      throw new Error("No appointment slots are available for this doctor on this date.");
    }

    const identifiers = await ownMemberIdentifiers(ctx, user._id);
    const donorId = donor?.donorId?.trim().toUpperCase() || identifiers[0] || undefined;
    const appointmentId = await ctx.db.insert("doctorAppointments", {
      organizationId: org._id,
      doctorProfileId: doctor._id,
      doctorId: doctor.doctorId,
      doctorName: doctor.fullName,
      date,
      time,
      patientName,
      donorId,
      phone: phone || undefined,
      reason,
      status: "booked",
      userId: user._id,
      createdByUserId: user._id,
      createdAt: now,
      updatedAt: now,
    });

    await queueNotification(ctx, {
      userId: user._id,
      title: `Appointment booked with ${doctor.fullName}`,
      body: `Your appointment with ${doctor.fullName} at ${org.name} is booked for ${date} at ${time}. Show this confirmation at the hospital reception. You can view it in Book Appointment.`,
      kind: "match",
      dedupeKey: `doctor-appointment:${appointmentId}`,
      link: "/appointments",
      emailSubject: `Your appointment with ${doctor.fullName} is booked`,
      emailTemplate: "appointment",
    });

    await notifyOrganization(ctx, org._id, {
      title: "Doctor appointment booked online",
      body: `${patientName} booked ${doctor.fullName} on ${date} at ${time} through LifeLink.`,
      kind: "system",
      link: "/hospital/dashboard",
    });

    await audit(ctx, {
      actor: user,
      action: "doctorAppointment.booked",
      entityType: "doctorAppointments",
      entityId: String(appointmentId),
      detail: `${patientName} booked with ${doctor.fullName} on ${date} at ${time}.`,
      organizationId: org._id,
    });

    return {
      appointmentId,
      doctorProfileId: doctor._id,
      doctorName: doctor.fullName,
      hospitalName: org.name,
      date,
      time,
      status: "booked" as const,
      patientName,
      createdAt: now,
    };
  },
});
