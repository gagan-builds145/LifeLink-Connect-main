/**
 * Shared appointment-discovery metadata and text helpers.
 *
 * These helpers are pure and deliberately transparent: search interpretation
 * uses the same specialty names, spelling variants and fuzzy matching on the
 * server and in the UI. No medical model or external service is involved.
 */

export type SpecialtyKey =
  | "general_physician"
  | "cardiologist"
  | "dermatologist"
  | "neurologist"
  | "orthopedic"
  | "pediatrician"
  | "gynecologist"
  | "ent_specialist"
  | "dentist"
  | "ophthalmologist"
  | "psychiatrist"
  | "pulmonologist";

export type DoctorCategory = {
  key: SpecialtyKey;
  label: string;
  description: string;
  aliases: string[];
};

export const DOCTOR_CATEGORIES: readonly DoctorCategory[] = [
  {
    key: "general_physician",
    label: "General Physician",
    description: "Fever, cough, infections and everyday health",
    aliases: [
      "general physician",
      "general doctor",
      "general medicine",
      "family doctor",
      "family physician",
      "primary care",
      "physician",
      "duty doctor",
    ],
  },
  {
    key: "cardiologist",
    label: "Cardiologist",
    description: "Heart, blood pressure and chest concerns",
    aliases: [
      "cardiologist",
      "cardiology",
      "heart specialist",
      "heart doctor",
      "cardiac specialist",
      "cardiac",
    ],
  },
  {
    key: "dermatologist",
    label: "Dermatologist",
    description: "Skin, hair, acne and rash concerns",
    aliases: [
      "dermatologist",
      "dermatology",
      "skin specialist",
      "skin doctor",
    ],
  },
  {
    key: "neurologist",
    label: "Neurologist",
    description: "Headache, nerve, memory and movement concerns",
    aliases: [
      "neurologist",
      "neurology",
      "brain specialist",
      "nervous system specialist",
    ],
  },
  {
    key: "orthopedic",
    label: "Orthopedic",
    description: "Bone, joint, back and knee concerns",
    aliases: [
      "orthopedic",
      "orthopaedic",
      "orthopedics",
      "orthopaedics",
      "bone specialist",
      "joint specialist",
    ],
  },
  {
    key: "pediatrician",
    label: "Pediatrician",
    description: "Child and baby health concerns",
    aliases: [
      "pediatrician",
      "paediatrician",
      "pediatrics",
      "paediatrics",
      "child specialist",
      "child doctor",
      "kids doctor",
    ],
  },
  {
    key: "gynecologist",
    label: "Gynecologist",
    description: "Women's health, periods and pregnancy concerns",
    aliases: [
      "gynecologist",
      "gynaecologist",
      "gynecology",
      "gynaecology",
      "obstetrician",
      "obg",
      "womens doctor",
      "pregnancy doctor",
    ],
  },
  {
    key: "ent_specialist",
    label: "ENT Specialist",
    description: "Ear, nose and throat concerns",
    aliases: [
      "ent specialist",
      "ent doctor",
      "ent",
      "ear nose throat",
      "ear nose and throat",
      "otolaryngologist",
      "otolaryngology",
    ],
  },
  {
    key: "dentist",
    label: "Dentist",
    description: "Tooth, gum and dental pain concerns",
    aliases: ["dentist", "dental", "dental surgeon", "tooth doctor"],
  },
  {
    key: "ophthalmologist",
    label: "Ophthalmologist",
    description: "Eye pain, vision and eye infection concerns",
    aliases: [
      "ophthalmologist",
      "ophthalmology",
      "eye specialist",
      "eye doctor",
    ],
  },
  {
    key: "psychiatrist",
    label: "Psychiatrist",
    description: "Stress, anxiety, mood and sleep concerns",
    aliases: [
      "psychiatrist",
      "psychiatry",
      "mental health specialist",
      "mental health doctor",
    ],
  },
  {
    key: "pulmonologist",
    label: "Pulmonologist",
    description: "Lung, breathing and persistent cough concerns",
    aliases: [
      "pulmonologist",
      "pulmonology",
      "chest specialist",
      "lung specialist",
      "respiratory specialist",
    ],
  },
] as const;

export const SPECIALTY_KEYS: readonly SpecialtyKey[] = DOCTOR_CATEGORIES.map(
  (category) => category.key,
);

export function categoryForSpecialty(key: SpecialtyKey): DoctorCategory {
  return DOCTOR_CATEGORIES.find((category) => category.key === key) ?? DOCTOR_CATEGORIES[0];
}

export function isSpecialtyKey(value: string): value is SpecialtyKey {
  return (SPECIALTY_KEYS as readonly string[]).includes(value);
}

/* ------------------------------------------------------------------ *
 * Search text helpers
 * ------------------------------------------------------------------ */

/** Lowercase, remove accents/punctuation and collapse whitespace. */
export function normalizeSearchText(value: string): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return b.length;
  if (!b) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? Math.max(a.length, b.length);
}

function allowedDistance(length: number): number {
  if (length >= 9) return 2;
  if (length >= 4) return 1;
  return 0;
}

/** True when two tokens are equal, simple plural variants, or a likely typo. */
export function tokensSimilar(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a === `${b}s` || b === `${a}s` || a === `${b}es` || b === `${a}es`) {
      return true;
    }
  }
  const max = allowedDistance(Math.min(a.length, b.length));
  if (max === 0) return false;
  if (Math.abs(a.length - b.length) > max) return false;
  return levenshtein(a, b) <= max;
}

function aliasTokensMatch(aliasTokens: string[], queryTokens: string[]): boolean {
  const meaningful = aliasTokens.filter((token) => token !== "and" && token !== "the");
  if (meaningful.length === 0) return false;
  let matched = 0;
  for (const aliasToken of meaningful) {
    if (
      queryTokens.some(
        (queryToken) =>
          tokensSimilar(queryToken, aliasToken) ||
          (aliasToken.length >= 6 && queryToken.startsWith(aliasToken)),
      )
    ) {
      matched += 1;
    }
  }
  return matched / meaningful.length >= 0.74;
}

/**
 * Resolve a specialty from free text, including common spelling variants such
 * as "skin specialist", "carddiologist" or "orthopaedic".
 */
export function matchSpecialtyFromText(raw: string): DoctorCategory | null {
  const normalized = normalizeSearchText(raw);
  if (!normalized) return null;
  const queryTokens = normalized.split(" ");
  let best: { category: DoctorCategory; score: number } | null = null;
  for (const category of DOCTOR_CATEGORIES) {
    const candidates = [category.label, ...category.aliases];
    for (const candidate of candidates) {
      const alias = normalizeSearchText(candidate);
      const aliasTokens = alias.split(" ");
      if (` ${normalized} `.includes(` ${alias} `)) {
        return category;
      }
      if (!aliasTokensMatch(aliasTokens, queryTokens)) continue;
      const exactTokenMatches = aliasTokens.filter((token) =>
        queryTokens.some((queryToken) => tokensSimilar(queryToken, token)),
      ).length;
      const score = exactTokenMatches / aliasTokens.length;
      if (!best || score > best.score) best = { category, score };
    }
  }
  return best?.category ?? null;
}

/** Remove a leading doctor title so "Dr. Kumar" can search by name. */
export function stripDoctorTitle(raw: string): string {
  const normalized = normalizeSearchText(raw);
  return normalized.replace(/^(dr|doctor|doc)\s+/, "").trim();
}

/** 0..1 similarity score used for hospital and doctor name searches. */
export function fuzzyTextScore(query: string, target: string): number {
  const q = normalizeSearchText(query);
  const t = normalizeSearchText(target);
  if (!q || !t) return 0;
  if (t === q) return 1;
  if (t.includes(q) || q.includes(t)) return 0.93;
  const queryTokens = q.split(" ").filter((token) => token.length > 0);
  const targetTokens = t.split(" ").filter((token) => token.length > 0);
  if (queryTokens.length === 0 || targetTokens.length === 0) return 0;
  let matched = 0;
  for (const queryToken of queryTokens) {
    if (targetTokens.some((targetToken) => tokensSimilar(queryToken, targetToken))) {
      matched += 1;
    }
  }
  return matched / queryTokens.length;
}

/** Friendly formatting for a YYYY-MM-DD date without timezone surprises. */
export function formatYmd(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [year, month, day] = ymd.split("-").map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  if (Number.isNaN(date.getTime())) return ymd;
  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/* ------------------------------------------------------------------ *
 * Shared result types
 * ------------------------------------------------------------------ */

export type AvailableDate = {
  date: string;
  slots: string[];
};

export type DoctorResult = {
  doctorProfileId: string;
  fullName: string;
  specialty: string | null;
  qualification: string | null;
  experienceYears: number | null;
  photoUrl: string | null;
  fee: number | null;
  registrationStatus: "verified";
  hospitalId: string;
  hospitalName: string;
  hospitalCity: string;
  hospitalArea: string | null;
  hospitalVerificationStatus: "verified";
  availableDates: AvailableDate[];
  nextAvailableDate: string | null;
  totalAvailableSlots: number;
  availabilityNote: string;
  matchScore: number;
  reasons: string[];
};

export type HospitalDoctorSummary = {
  doctorProfileId: string;
  fullName: string;
  specialty: string | null;
  photoUrl: string | null;
};

export type HospitalResult = {
  organizationId: string;
  name: string;
  city: string;
  area: string | null;
  address: string | null;
  verificationStatus: "verified";
  specialties: string[];
  doctors: HospitalDoctorSummary[];
  availableDates: AvailableDate[];
  totalAvailableSlots: number;
  nextAvailableDate: string | null;
  matchScore: number;
  reasons: string[];
};

export type SearchIntent =
  | "empty"
  | "hospital"
  | "doctor"
  | "specialty"
  | "symptom"
  | "ambiguous";

export const DURATION_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "1_2_days", label: "1–2 days" },
  { value: "3_7_days", label: "3–7 days" },
  { value: "1_4_weeks", label: "1–4 weeks" },
  { value: "over_month", label: "More than a month" },
] as const;

export type DurationValue = (typeof DURATION_OPTIONS)[number]["value"];

export const SEVERITY_OPTIONS = [
  { value: "mild", label: "Mild" },
  { value: "moderate", label: "Moderate" },
  { value: "severe", label: "Severe" },
] as const;

export type SeverityValue = (typeof SEVERITY_OPTIONS)[number]["value"];

export const TREND_OPTIONS = [
  { value: "better", label: "Getting better" },
  { value: "same", label: "About the same" },
  { value: "worse", label: "Getting worse" },
] as const;

export type TrendValue = (typeof TREND_OPTIONS)[number]["value"];
