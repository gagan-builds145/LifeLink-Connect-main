/**
 * Provider search and recommendation helpers for appointment discovery.
 *
 * Every result comes from an organization and doctor profile in LifeLink's
 * database. A doctor is eligible only when their registration is approved,
 * their profile is public and active, and their hospital is verified and
 * publicly listed. No doctor, hospital, fee or slot is invented here.
 */

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import {
  categoryForSpecialty,
  fuzzyTextScore,
  formatYmd,
  matchSpecialtyFromText,
  normalizeSearchText,
  stripDoctorTitle,
  type AvailableDate,
  type DoctorResult,
  type HospitalDoctorSummary,
  type HospitalResult,
  type SpecialtyKey,
} from "../../lib/appointmentDiscovery";
import { effectiveVerificationStatus } from "../../lib/verification";
import { staffRoleOf } from "./staff";

const IST_OFFSET_MS = 5.5 * 3_600_000;
export const DEFAULT_AVAILABILITY_DAYS = 14;

export function istToday(now = Date.now()): string {
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDaysYmd(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days))
    .toISOString()
    .slice(0, 10);
}

function istNowMinutes(now = Date.now()): number {
  const date = new Date(now + IST_OFFSET_MS);
  return date.getUTCHours() * 60 + date.getUTCMinutes();
}

export function hmToMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return (hour ?? 0) * 60 + (minute ?? 0);
}

export function minutesToHm(total: number): string {
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function validYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === (month ?? 1) - 1 &&
    date.getUTCDate() === day
  );
}

export function validHm(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export type ProviderDirectory = {
  hospitals: Map<string, Doc<"organizations">>;
  doctors: ApprovedDoctor[];
};

type ApprovedDoctor = {
  doctor: Doc<"doctorProfiles">;
  org: Doc<"organizations">;
  specialtyKey: SpecialtyKey | null;
  photoUrl: string | null;
  availableDates: AvailableDate[];
  nextAvailableDate: string | null;
  totalAvailableSlots: number;
  locationMatch: boolean;
};

function doctorSpecialtyKey(doctor: Doc<"doctorProfiles">): SpecialtyKey | null {
  const labelText = [doctor.specialty, doctor.department, doctor.designation]
    .filter(Boolean)
    .join(" ");
  const matchedLabel = matchSpecialtyKey(labelText);
  if (matchedLabel) return matchedLabel;
  const allText = [labelText, doctor.qualification, doctor.achievements]
    .filter(Boolean)
    .join(" ");
  return matchSpecialtyKey(allText);
}

function matchSpecialtyKey(raw: string): SpecialtyKey | null {
  const normalized = normalizeSearchText(raw);
  if (!normalized) return null;
  // Reuse the shared specialty matcher without importing the symptom lexicon.
  // Kept local so provider matching stays purely about profile labels.
  const cat = matchSpecialtyLabel(normalized);
  return cat;
}

function matchSpecialtyLabel(raw: string): SpecialtyKey | null {
  return matchSpecialtyFromText(raw)?.key ?? null;
}

function locationMatches(org: Doc<"organizations">, location: string | undefined): boolean {
  const place = normalizeSearchText(location ?? "");
  if (!place) return false;
  const target = normalizeSearchText(
    [org.city, org.area, org.state, org.pincode].filter(Boolean).join(" "),
  );
  if (!target) return false;
  if (` ${target} `.includes(` ${place} `)) return true;
  return fuzzyTextScore(place, target) >= 0.6;
}

export async function loadProviderDirectory(
  ctx: QueryCtx,
  location?: string,
): Promise<ProviderDirectory> {
  const now = Date.now();
  const today = istToday(now);
  const nowMinutes = istNowMinutes(now);
  const endDate = addDaysYmd(today, DEFAULT_AVAILABILITY_DAYS);

  const publicSettings = await ctx.db.query("hospitalPublicSettings").collect();
  const hiddenOrgs = new Set(
    publicSettings.filter((row) => row.listed === false).map((row) => String(row.organizationId)),
  );

  const orgs = (await ctx.db.query("organizations").collect()).filter(
    (org) =>
      org.type === "hospital" &&
      org.status === "verified" &&
      !hiddenOrgs.has(String(org._id)),
  );
  const hospitals = new Map<string, Doc<"organizations">>(orgs.map((org) => [String(org._id), org]));

  const doctorRows = (await ctx.db.query("doctorProfiles").collect()).filter((row) => {
    if (staffRoleOf(row) !== "doctor") return false;
    if (row.active === false) return false;
    if (row.publicVisible === false) return false;
    if (effectiveVerificationStatus(row) !== "approved") return false;
    return hospitals.has(String(row.hospitalOrgId));
  });

  const doctors: ApprovedDoctor[] = [];
  for (const doctor of doctorRows) {
    const org = hospitals.get(String(doctor.hospitalOrgId));
    if (!org) continue;

    const schedules = await ctx.db
      .query("doctorSchedules")
      .withIndex("by_doctor_date", (q) =>
        q
          .eq("doctorProfileId", doctor._id)
          .gte("date", today)
          .lte("date", endDate),
      )
      .collect();
    const appointments = await ctx.db
      .query("doctorAppointments")
      .withIndex("by_doctor_date", (q) =>
        q
          .eq("doctorProfileId", doctor._id)
          .gte("date", today)
          .lte("date", endDate),
      )
      .collect();
    const bookedByDate = new Map<string, Set<string>>();
    for (const appointment of appointments) {
      if (appointment.status !== "booked") continue;
      const set = bookedByDate.get(appointment.date) ?? new Set<string>();
      set.add(appointment.time);
      bookedByDate.set(appointment.date, set);
    }

    const availableDates: AvailableDate[] = [];
    for (const schedule of schedules.sort((a, b) => a.date.localeCompare(b.date))) {
      if (!validYmd(schedule.date) || !validHm(schedule.startTime) || !validHm(schedule.endTime)) {
        continue;
      }
      const start = hmToMinutes(schedule.startTime);
      const end = hmToMinutes(schedule.endTime);
      const slotMinutes = Number.isFinite(schedule.slotMinutes)
        ? Math.max(1, Math.floor(schedule.slotMinutes))
        : 0;
      if (slotMinutes <= 0 || end <= start) continue;
      const capacity = Math.floor((end - start) / slotMinutes);
      const booked = bookedByDate.get(schedule.date) ?? new Set<string>();
      const slots: string[] = [];
      for (let index = 0; index < capacity; index += 1) {
        const slot = minutesToHm(start + index * slotMinutes);
        if (booked.has(slot)) continue;
        if (schedule.date === today && start + index * slotMinutes <= nowMinutes) continue;
        slots.push(slot);
      }
      if (slots.length > 0) availableDates.push({ date: schedule.date, slots });
    }

    const account = await ctx.db.get(doctor.userId);
    const photoId = doctor.photoStorageId ?? account?.avatarStorageId;
    const photoUrl = photoId ? await ctx.storage.getUrl(photoId) : null;

    doctors.push({
      doctor,
      org,
      specialtyKey: doctorSpecialtyKey(doctor),
      photoUrl,
      availableDates,
      nextAvailableDate: availableDates[0]?.date ?? null,
      totalAvailableSlots: availableDates.reduce((sum, entry) => sum + entry.slots.length, 0),
      locationMatch: locationMatches(org, location),
    });
  }

  return { hospitals, doctors };
}

function doctorDisplaySpecialty(doctor: Doc<"doctorProfiles">): string | null {
  const value = doctor.specialty?.trim() || doctor.department?.trim() || doctor.designation?.trim();
  return value || null;
}

function doctorReasons(input: {
  entry: ApprovedDoctor;
  specialtyFilter?: SpecialtyKey;
  nameQuery?: string;
  location?: string;
}): string[] {
  const reasons: string[] = [];
  if (input.specialtyFilter) {
    reasons.push(`Matches ${categoryForSpecialty(input.specialtyFilter).label}`);
  }
  if (input.nameQuery) reasons.push("Matches your doctor name search");
  reasons.push("Doctor registration verified");
  reasons.push("Verified hospital");
  if (input.location && input.entry.locationMatch) reasons.push("In your service area");
  if (input.entry.totalAvailableSlots > 0) {
    reasons.push(
      `Slots available from ${formatYmd(input.entry.nextAvailableDate ?? "")}`,
    );
  } else {
    reasons.push("No appointment slots posted yet");
  }
  return reasons;
}

function toDoctorResult(input: {
  entry: ApprovedDoctor;
  baseScore: number;
  specialtyFilter?: SpecialtyKey;
  nameQuery?: string;
  location?: string;
}): DoctorResult {
  const { entry } = input;
  const reasons = doctorReasons(input);
  let score = input.baseScore + 10; // verified doctor and hospital
  if (entry.totalAvailableSlots > 0) score += 20;
  if (entry.locationMatch) score += 15;
  if (entry.specialtyKey) score += 5;
  return {
    doctorProfileId: String(entry.doctor._id),
    fullName: entry.doctor.fullName,
    specialty: doctorDisplaySpecialty(entry.doctor),
    qualification: entry.doctor.qualification?.trim() || null,
    experienceYears:
      typeof entry.doctor.experienceYears === "number" ? entry.doctor.experienceYears : null,
    photoUrl: entry.photoUrl,
    // LifeLink's current doctor profile schema has no consultation fee field.
    fee: null,
    registrationStatus: "verified",
    hospitalId: String(entry.org._id),
    hospitalName: entry.org.name,
    hospitalCity: entry.org.city,
    hospitalArea: entry.org.area?.trim() || null,
    hospitalVerificationStatus: "verified",
    availableDates: entry.availableDates,
    nextAvailableDate: entry.nextAvailableDate,
    totalAvailableSlots: entry.totalAvailableSlots,
    availabilityNote:
      entry.totalAvailableSlots > 0
        ? "Open appointment slots"
        : "No appointment slots posted yet",
    matchScore: score,
    reasons,
  };
}

function mergeHospitalAvailability(doctors: ApprovedDoctor[]): {
  availableDates: AvailableDate[];
  totalAvailableSlots: number;
  nextAvailableDate: string | null;
} {
  const slotsByDate = new Map<string, Set<string>>();
  let totalAvailableSlots = 0;
  for (const doctor of doctors) {
    totalAvailableSlots += doctor.totalAvailableSlots;
    for (const entry of doctor.availableDates) {
      const set = slotsByDate.get(entry.date) ?? new Set<string>();
      for (const slot of entry.slots) set.add(slot);
      slotsByDate.set(entry.date, set);
    }
  }
  const availableDates = Array.from(slotsByDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, slots]) => ({ date, slots: Array.from(slots).sort() }));
  return {
    availableDates,
    totalAvailableSlots,
    nextAvailableDate: availableDates[0]?.date ?? null,
  };
}

function toHospitalResult(input: {
  org: Doc<"organizations">;
  doctors: ApprovedDoctor[];
  baseScore: number;
  specialtyFilter?: SpecialtyKey;
  hospitalQuery?: string;
  location?: string;
}): HospitalResult {
  const { org, doctors } = input;
  const { availableDates, totalAvailableSlots, nextAvailableDate } =
    mergeHospitalAvailability(doctors);
  const specialties = Array.from(
    new Set(
      [
        ...doctors
          .map((entry) => doctorDisplaySpecialty(entry.doctor))
          .filter((value): value is string => Boolean(value)),
        ...(org.departments ?? []).map((dept) => dept.trim()).filter(Boolean),
      ].filter(Boolean),
    ),
  );
  const doctorSummaries: HospitalDoctorSummary[] = doctors
    .slice()
    .sort((a, b) => a.doctor.fullName.localeCompare(b.doctor.fullName))
    .map((entry) => ({
      doctorProfileId: String(entry.doctor._id),
      fullName: entry.doctor.fullName,
      specialty: doctorDisplaySpecialty(entry.doctor),
      photoUrl: entry.photoUrl,
    }));

  const locationMatch = locationMatches(org, input.location);
  const reasons: string[] = ["Hospital verified"];
  if (input.specialtyFilter) {
    reasons.push(`Has ${categoryForSpecialty(input.specialtyFilter).label} doctors`);
  }
  if (input.hospitalQuery) reasons.push("Matches your hospital search");
  if (input.location && locationMatch) reasons.push("In your service area");
  if (totalAvailableSlots > 0) {
    reasons.push(`Slots available from ${formatYmd(nextAvailableDate ?? "")}`);
  } else {
    reasons.push("No appointment slots posted yet");
  }

  let score = input.baseScore + 10;
  if (totalAvailableSlots > 0) score += 20;
  if (locationMatch) score += 15;
  if (doctors.length > 0) score += 5;

  return {
    organizationId: String(org._id),
    name: org.name,
    city: org.city,
    area: org.area?.trim() || null,
    address: org.address?.trim() || null,
    verificationStatus: "verified",
    specialties,
    doctors: doctorSummaries,
    availableDates,
    totalAvailableSlots,
    nextAvailableDate,
    matchScore: score,
    reasons,
  };
}

export type ProviderQueryOptions = {
  specialtyKey?: SpecialtyKey;
  doctorProfileId?: string;
  doctorNameQuery?: string;
  hospitalNameQuery?: string;
  location?: string;
  /** When true, hospitals must have at least one matching approved doctor. */
  requireDoctorForHospital?: boolean;
  /** When true, doctors must satisfy the specialty filter (used for search and recommendation). */
  strictSpecialty?: boolean;
  limitDoctors?: number;
  limitHospitals?: number;
};

export async function searchProviderDirectory(
  ctx: QueryCtx,
  options: ProviderQueryOptions,
): Promise<{ doctors: DoctorResult[]; hospitals: HospitalResult[] }> {
  const directory = await loadProviderDirectory(ctx, options.location);
  const doctorName = options.doctorNameQuery
    ? stripDoctorTitle(options.doctorNameQuery)
    : undefined;
  const hospitalName = options.hospitalNameQuery
    ? normalizeSearchText(options.hospitalNameQuery)
        .replace(/\b(hospital|hospitals|clinic|medical|centre|center|nursing|home|healthcare)\b/g, "")
        .trim() || normalizeSearchText(options.hospitalNameQuery)
    : undefined;

  let matched = directory.doctors;
  if (options.doctorProfileId) {
    matched = matched.filter((entry) => String(entry.doctor._id) === options.doctorProfileId);
  }
  if (options.specialtyKey) {
    matched = matched.filter((entry) =>
      options.strictSpecialty === false
        ? entry.specialtyKey === options.specialtyKey || entry.specialtyKey === null
        : entry.specialtyKey === options.specialtyKey,
    );
  }

  const doctorScores = new Map<string, number>();
  if (doctorName) {
    matched = matched.filter((entry) => {
      const score = fuzzyTextScore(doctorName, entry.doctor.fullName);
      if (score < 0.5) return false;
      doctorScores.set(String(entry.doctor._id), Math.round(score * 50));
      return true;
    });
  }
  if (options.hospitalNameQuery) {
    // Doctor-name search is separate from hospital search; when a hospital query
    // is used we only return hospitals, with their approved doctors attached.
    matched = [];
  }

  const doctorResults = matched.map((entry) =>
    toDoctorResult({
      entry,
      baseScore: doctorScores.get(String(entry.doctor._id)) ?? 0,
      specialtyFilter: options.specialtyKey,
      nameQuery: doctorName,
      location: options.location,
    }),
  );
  doctorResults.sort(
    (a, b) =>
      b.matchScore - a.matchScore ||
      b.totalAvailableSlots - a.totalAvailableSlots ||
      a.fullName.localeCompare(b.fullName),
  );

  // Build hospital candidates. With a hospital-name query we search all
  // verified hospitals by name; otherwise hospitals come from the matched
  // doctors (or the specialty department when no doctor matches).
  const hospitalCandidates = new Map<string, { org: Doc<"organizations">; entries: ApprovedDoctor[]; score: number }>();

  if (options.hospitalNameQuery) {
    for (const [id, org] of directory.hospitals.entries()) {
      const haystack = [org.name, org.city, org.area].filter(Boolean).join(" ");
      const score = Math.max(fuzzyTextScore(hospitalName ?? "", org.name), fuzzyTextScore(hospitalName ?? "", haystack));
      if (score < 0.5) continue;
      const entriesForOrg = directory.doctors.filter(
        (entry) =>
          String(entry.org._id) === id &&
          (!options.specialtyKey || entry.specialtyKey === options.specialtyKey),
      );
      if (options.requireDoctorForHospital && entriesForOrg.length === 0) continue;
      hospitalCandidates.set(id, {
        org,
        entries: entriesForOrg,
        score: Math.round(score * 50),
      });
    }
  } else {
    for (const entry of matched) {
      const id = String(entry.org._id);
      const existing = hospitalCandidates.get(id);
      if (existing) existing.entries.push(entry);
      else {
        hospitalCandidates.set(id, {
          org: entry.org,
          entries: [entry],
          score: 0,
        });
      }
    }
    if (options.specialtyKey) {
      for (const [id, org] of directory.hospitals.entries()) {
        if (hospitalCandidates.has(id)) continue;
        const departmentText = (org.departments ?? []).join(" ");
        if (!departmentText) continue;
        const category = categoryForSpecialty(options.specialtyKey);
        const matches = [
          category.label,
          category.key,
          ...category.aliases,
          ...(options.specialtyKey === "ent_specialist" ? ["ent"] : []),
        ].some((alias) => normalizeSearchText(departmentText).includes(normalizeSearchText(alias)));
        if (!matches) continue;
        if (options.requireDoctorForHospital) continue;
        hospitalCandidates.set(id, { org, entries: [], score: 0 });
      }
    }
  }

  const hospitalResults = Array.from(hospitalCandidates.values()).map((candidate) =>
    toHospitalResult({
      org: candidate.org,
      doctors: candidate.entries,
      baseScore: candidate.score,
      specialtyFilter: options.specialtyKey,
      hospitalQuery: options.hospitalNameQuery,
      location: options.location,
    }),
  );
  hospitalResults.sort(
    (a, b) =>
      b.matchScore - a.matchScore ||
      b.totalAvailableSlots - a.totalAvailableSlots ||
      a.name.localeCompare(b.name),
  );

  return {
    doctors: doctorResults.slice(0, options.limitDoctors ?? 12),
    hospitals: hospitalResults.slice(0, options.limitHospitals ?? 8),
  };
}

export async function getDoctorAvailability(
  ctx: QueryCtx,
  doctorProfileId: Id<"doctorProfiles">,
  location?: string,
): Promise<{ doctor: DoctorResult | null; availableDates: AvailableDate[] }> {
  const results = await searchProviderDirectory(ctx, {
    doctorProfileId: String(doctorProfileId),
    location,
    limitDoctors: 1,
    limitHospitals: 0,
  });
  const doctor = results.doctors[0] ?? null;
  return { doctor, availableDates: doctor?.availableDates ?? [] };
}
