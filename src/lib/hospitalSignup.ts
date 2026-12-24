/**
 * Shared rules for the hospital sign-up wizard.
 *
 * This module is free of React/DOM imports so the Convex backend and the
 * browser validate the exact same fields with the same plain-language errors.
 */
import { BED_FIELDS, type BedKey } from "./hospitalBeds";
import { validateStaffRegistrationNumber } from "./verification";

export const HOSPITAL_TYPE_VALUES = ["private", "government", "multispeciality"] as const;
export type HospitalType = (typeof HOSPITAL_TYPE_VALUES)[number];

export const HOSPITAL_TYPES: { value: HospitalType; label: string }[] = [
  { value: "private", label: "Private" },
  { value: "government", label: "Government" },
  { value: "multispeciality", label: "Multispeciality" },
];

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

export const PIN_CODE_PATTERN = /^[1-9]\d{5}$/;
export const PHONE_PATTERN = /^\+?\d{10,15}$/;
export const STAFF_EXPERIENCE_MAX = 70;
export const BED_COUNT_MAX = 100000;
export const BED_COST_MAX = 1000000;

export type TriState = "" | "yes" | "no";

export const GOOGLE_MAPS_ERROR =
  "Enter a valid Google Maps link or coordinates (for example 18.5204, 73.8567).";

export function normalizePhoneInput(value: string) {
  return (value ?? "").trim().replace(/[\s()-]/g, "");
}

export function isValidPhoneInput(value: string) {
  return PHONE_PATTERN.test(normalizePhoneInput(value));
}

function parseCoordinatePair(latRaw: string, lngRaw: string) {
  const latitude = Number(latRaw);
  const longitude = Number(lngRaw);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

/**
 * Accepts a Google Maps link (including short share links) or a plain
 * "latitude,longitude" pair. Coordinates are extracted when the link contains
 * them, so the hospital can appear on LifeLink maps.
 */
export function parseGoogleMapsLocation(raw: string): {
  ok: boolean;
  latitude?: number;
  longitude?: number;
} {
  const input = (raw ?? "").trim();
  if (!input) return { ok: false };

  const plain = input.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (plain) {
    const coords = parseCoordinatePair(plain[1], plain[2]);
    return coords ? { ok: true, ...coords } : { ok: false };
  }

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false };
  const host = url.hostname.toLowerCase();
  const isGoogleHost =
    host === "google.com" ||
    host.endsWith(".google.com") ||
    host === "google.co.in" ||
    host.endsWith(".google.co.in") ||
    host === "goo.gl" ||
    host === "maps.app.goo.gl" ||
    host === "g.co";
  if (!isGoogleHost) return { ok: false };

  let decoded = `${url.pathname}${url.search}`;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep the undecoded value; the patterns below still run.
  }
  const haystack = `${decoded} ${input}`;
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|sll|destination|center)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i,
    /\/maps\/search\/(-?\d+(?:\.\d+)?)[,+\s]+(-?\d+(?:\.\d+)?)/,
  ];
  for (const pattern of patterns) {
    const match = haystack.match(pattern);
    if (!match) continue;
    const coords = parseCoordinatePair(match[1], match[2]);
    if (coords) return { ok: true, ...coords };
  }
  return { ok: true };
}

/* ----------------------------- Basic details ----------------------------- */

export type BasicDetailsDraft = {
  name: string;
  hospitalType: HospitalType | "";
  logoStorageId?: string;
  logoPreviewUrl?: string | null;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  emergencyPhone: string;
  yearEstablished: string;
  googleMapsUrl: string;
  parking: TriState;
  cafeteria: TriState;
  open24x7: TriState;
};

export type HospitalBasicDetailsInput = {
  name: string;
  hospitalType: HospitalType;
  logoStorageId: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  emergencyPhone: string;
  yearEstablished: number;
  googleMapsUrl: string;
  parking: boolean;
  cafeteria: boolean;
  open24x7: boolean;
};

export function validateBasicDetails(
  draft: BasicDetailsDraft,
  currentYear = new Date().getFullYear(),
): { errors: string[]; values: HospitalBasicDetailsInput | null } {
  const errors: string[] = [];

  const name = draft.name.trim();
  if (!name) errors.push("Hospital name is required.");
  else if (name.length < 3) errors.push("Hospital name must be at least 3 characters.");
  else if (name.length > 160) errors.push("Hospital name must be under 160 characters.");

  const hospitalType = draft.hospitalType;
  if (!HOSPITAL_TYPE_VALUES.includes(hospitalType as HospitalType)) {
    errors.push("Select the hospital type (Private, Government or Multispeciality).");
  }

  if (!draft.logoStorageId) errors.push("Upload the hospital logo.");

  const address = draft.address.trim();
  if (!address) errors.push("Full address is required.");
  else if (address.length < 5) errors.push("Full address must be at least 5 characters.");
  else if (address.length > 300) errors.push("Full address must be under 300 characters.");

  const city = draft.city.trim();
  if (!city) errors.push("City is required.");
  else if (city.length < 2) errors.push("City must be at least 2 characters.");
  else if (city.length > 80) errors.push("City must be under 80 characters.");

  const state = draft.state.trim();
  if (!state) errors.push("State is required.");
  else if (state.length < 2) errors.push("State must be at least 2 characters.");
  else if (state.length > 60) errors.push("State must be under 60 characters.");

  const pincode = draft.pincode.trim();
  if (!pincode) errors.push("PIN code is required.");
  else if (!PIN_CODE_PATTERN.test(pincode)) errors.push("Enter a valid 6-digit PIN code.");

  const phoneRaw = draft.phone.trim();
  if (!phoneRaw) errors.push("Contact number is required.");
  else if (!isValidPhoneInput(phoneRaw)) {
    errors.push("Enter a valid contact number (10–15 digits).");
  }

  const emergencyRaw = draft.emergencyPhone.trim();
  if (!emergencyRaw) errors.push("Emergency contact number is required.");
  else if (!isValidPhoneInput(emergencyRaw)) {
    errors.push("Enter a valid emergency contact number (10–15 digits).");
  }

  const yearRaw = draft.yearEstablished.trim();
  const year = Number(yearRaw);
  if (!yearRaw) errors.push("Year of establishment is required.");
  else if (!/^\d{4}$/.test(yearRaw)) {
    errors.push("Enter a valid 4-digit year of establishment.");
  } else if (!Number.isInteger(year) || year < 1800 || year > currentYear) {
    errors.push(`Year of establishment must be between 1800 and ${currentYear}.`);
  }

  const mapsRaw = draft.googleMapsUrl.trim();
  if (!mapsRaw) errors.push("Google Maps location is required.");
  else if (mapsRaw.length > 500) errors.push("Google Maps location must be under 500 characters.");
  else if (!parseGoogleMapsLocation(mapsRaw).ok) errors.push(GOOGLE_MAPS_ERROR);

  if (!draft.parking) errors.push("Select whether parking facilities are available.");
  if (!draft.cafeteria) errors.push("Select whether a cafeteria is available.");
  if (!draft.open24x7) errors.push("Select whether 24/7 service is available.");

  if (errors.length > 0) return { errors, values: null };

  return {
    errors: [],
    values: {
      name,
      hospitalType: hospitalType as HospitalType,
      logoStorageId: draft.logoStorageId!,
      address,
      city,
      state,
      pincode,
      phone: normalizePhoneInput(phoneRaw),
      emergencyPhone: normalizePhoneInput(emergencyRaw),
      yearEstablished: year,
      googleMapsUrl: mapsRaw,
      parking: draft.parking === "yes",
      cafeteria: draft.cafeteria === "yes",
      open24x7: draft.open24x7 === "yes",
    },
  };
}

/* ----------------------------- Hospital staff ---------------------------- */

export type StaffCategoryKey = "doctor" | "nurse" | "administrative" | "technical" | "common";

export type StaffFieldKey =
  | "donorId"
  | "fullName"
  | "qualification"
  | "specialty"
  | "registrationNumber"
  | "experienceYears"
  | "department"
  | "consultationTimings"
  | "shiftTimings"
  | "employmentType"
  | "joiningDate"
  | "availabilityStatus"
  | "designation"
  | "staffCategory"
  | "jobRole"
  | "gender"
  | "dateOfBirth"
  | "shift"
  | "attendanceStatus"
  | "leaveStatus";

export type StaffFieldType = "text" | "number" | "date" | "select";

export type StaffFieldDef = {
  key: StaffFieldKey;
  label: string;
  type: StaffFieldType;
  placeholder?: string;
  options?: readonly string[];
  required?: boolean;
};

export type StaffCategoryDef = {
  key: StaffCategoryKey;
  label: string;
  singular: string;
  description: string;
  fields: StaffFieldDef[];
};

export const EMPLOYMENT_TYPES = [
  "Full-time",
  "Part-time",
  "Contract",
  "Visiting",
  "Consultant",
  "Temporary",
] as const;

export const AVAILABILITY_STATUSES = [
  "Available",
  "On duty",
  "On leave",
  "Unavailable",
] as const;

export const ATTENDANCE_STATUSES = ["Present", "Absent", "On leave", "Half day"] as const;

export const LEAVE_STATUSES = ["No leave", "On leave", "Approved leave", "Pending leave"] as const;

export const GENDER_OPTIONS = ["Female", "Male", "Other", "Prefer not to say"] as const;

const textField = (
  key: StaffFieldKey,
  label: string,
  placeholder?: string,
  required = false,
): StaffFieldDef => ({ key, label, type: "text", placeholder, required });

const numberField = (key: StaffFieldKey, label: string, placeholder?: string): StaffFieldDef => ({
  key,
  label,
  type: "number",
  placeholder,
});

const dateField = (key: StaffFieldKey, label: string): StaffFieldDef => ({
  key,
  label,
  type: "date",
});

const selectField = (
  key: StaffFieldKey,
  label: string,
  options: readonly string[],
  placeholder = "Select…",
): StaffFieldDef => ({ key, label, type: "select", options, placeholder });

const donorIdField = textField("donorId", "Member ID", "e.g. LL-D-0001", true);
const fullNameField = textField("fullName", "Full Name", "Staff member's full name", true);

const employmentTypeField = selectField(
  "employmentType",
  "Employment Type",
  EMPLOYMENT_TYPES,
  "Select employment type",
);
const joiningDateField = dateField("joiningDate", "Joining Date");
const availabilityField = selectField(
  "availabilityStatus",
  "Availability Status",
  AVAILABILITY_STATUSES,
  "Select availability",
);

export const STAFF_CATEGORIES: StaffCategoryDef[] = [
  {
    key: "doctor",
    label: "Doctors",
    singular: "Doctor",
    description: "Qualification, specialisation, medical registration and consultation timings.",
    fields: [
      donorIdField,
      fullNameField,
      textField("qualification", "Qualification", "e.g. MBBS, MD"),
      textField("specialty", "Specialisation", "e.g. Cardiology"),
      textField("registrationNumber", "Medical Registration Number", "State medical council number"),
      numberField("experienceYears", "Years of Experience", "e.g. 8"),
      textField("department", "Department", "e.g. Cardiology"),
      textField("consultationTimings", "Consultation Timings", "e.g. Mon–Sat, 10:00 AM – 2:00 PM"),
      employmentTypeField,
      joiningDateField,
      availabilityField,
    ],
  },
  {
    key: "nurse",
    label: "Nursing Staff",
    singular: "Nursing staff",
    description: "Qualification, nursing registration, department and shift timings.",
    fields: [
      donorIdField,
      fullNameField,
      textField("qualification", "Qualification", "e.g. B.Sc. Nursing, GNM"),
      textField("registrationNumber", "Nursing Registration Number", "State nursing council number"),
      textField("department", "Department", "e.g. ICU, Emergency"),
      numberField("experienceYears", "Years of Experience", "e.g. 5"),
      textField("shiftTimings", "Shift Timings", "e.g. Morning, 8:00 AM – 4:00 PM"),
      employmentTypeField,
      joiningDateField,
      availabilityField,
    ],
  },
  {
    key: "administrative",
    label: "Administrative Staff",
    singular: "Administrative staff",
    description: "Designation, department, qualification and shift timings.",
    fields: [
      donorIdField,
      fullNameField,
      textField("designation", "Designation", "e.g. Front Desk Executive"),
      textField("department", "Department", "e.g. Administration"),
      textField("qualification", "Qualification", "e.g. BBA, MBA"),
      employmentTypeField,
      joiningDateField,
      textField("shiftTimings", "Shift Timings", "e.g. General shift, 9:00 AM – 5:00 PM"),
      availabilityField,
    ],
  },
  {
    key: "technical",
    label: "Technical & Support Staff",
    singular: "Technical & support staff",
    description: "Job role, department, certification and shift timings.",
    fields: [
      donorIdField,
      fullNameField,
      textField("jobRole", "Job Role", "e.g. Radiographer, Lab Technician"),
      textField("department", "Department", "e.g. Radiology"),
      textField("qualification", "Qualification / Certification", "e.g. B.Sc. Radiology, DMLT"),
      numberField("experienceYears", "Years of Experience", "e.g. 4"),
      employmentTypeField,
      joiningDateField,
      textField("shiftTimings", "Shift Timings", "e.g. Night shift, 8:00 PM – 8:00 AM"),
      availabilityField,
    ],
  },
  {
    key: "common",
    label: "Common Staff",
    singular: "Common staff",
    description: "Category, designation, personal details and attendance status.",
    fields: [
      donorIdField,
      fullNameField,
      textField("staffCategory", "Staff Category", "e.g. Support staff, Ward staff"),
      textField("designation", "Designation", "e.g. Ward boy, Housekeeping"),
      textField("department", "Department", "e.g. General ward"),
      dateField("dateOfBirth", "Date of Birth"),
      selectField("gender", "Gender (Optional)", GENDER_OPTIONS, "Select gender"),
      textField("qualification", "Qualification", "e.g. 10th pass, Diploma"),
      dateField("joiningDate", "Date of Joining"),
      selectField("employmentType", "Employment Type", EMPLOYMENT_TYPES, "Select employment type"),
      textField("shift", "Shift", "e.g. Morning / Evening / Night"),
      selectField("attendanceStatus", "Attendance Status", ATTENDANCE_STATUSES, "Select attendance"),
      selectField("leaveStatus", "Leave Status", LEAVE_STATUSES, "Select leave status"),
    ],
  },
];

export function getStaffCategory(key: StaffCategoryKey): StaffCategoryDef {
  return STAFF_CATEGORIES.find((category) => category.key === key) ?? STAFF_CATEGORIES[0];
}

export const STAFF_FIELD_LABELS: Record<string, string> = Object.fromEntries(
  STAFF_CATEGORIES.flatMap((category) => category.fields.map((field) => [field.key, field.label])),
);

export const STAFF_TEXT_LIMITS: Record<string, number> = {
  donorId: 40,
  fullName: 120,
  qualification: 120,
  specialty: 80,
  registrationNumber: 60,
  department: 80,
  consultationTimings: 100,
  shiftTimings: 100,
  employmentType: 60,
  availabilityStatus: 60,
  designation: 100,
  staffCategory: 80,
  jobRole: 100,
  gender: 30,
  shift: 60,
  attendanceStatus: 60,
  leaveStatus: 60,
};

export type StaffRowDraft = {
  key: string;
  photoStorageId?: string;
  photoPreviewUrl?: string | null;
} & Record<StaffFieldKey, string>;

export type StaffInput = {
  staffRole: StaffCategoryKey;
  donorId: string;
  fullName: string;
  photoStorageId?: string;
  qualification?: string;
  specialty?: string;
  registrationNumber?: string;
  experienceYears?: number;
  department?: string;
  consultationTimings?: string;
  shiftTimings?: string;
  employmentType?: string;
  joiningDate?: string;
  availabilityStatus?: string;
  designation?: string;
  staffCategory?: string;
  jobRole?: string;
  gender?: string;
  dateOfBirth?: string;
  shift?: string;
  attendanceStatus?: string;
  leaveStatus?: string;
  /** Form row number, used only to number client-side errors. */
  rowNumber?: number;
};

export { validateStaffRegistrationNumber } from "./verification";

export const OPTIONAL_STAFF_TEXT_FIELDS = [
  "qualification",
  "specialty",
  "registrationNumber",
  "department",
  "consultationTimings",
  "shiftTimings",
  "employmentType",
  "availabilityStatus",
  "designation",
  "staffCategory",
  "jobRole",
  "gender",
  "shift",
  "attendanceStatus",
  "leaveStatus",
] as const;

export function createRowKey(prefix = "row") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyStaffRow(category: StaffCategoryKey): StaffRowDraft {
  const def = getStaffCategory(category);
  const values = Object.fromEntries(def.fields.map((field) => [field.key, ""])) as Record<
    StaffFieldKey,
    string
  >;
  return { key: createRowKey(category), ...values };
}

export function isValidDateInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Validates and normalizes staff rows from the browser or a direct API call. */
export function validateStaffInputs(rows: StaffInput[]): {
  errors: string[];
  rows: StaffInput[];
} {
  const errors: string[] = [];
  const out: StaffInput[] = [];
  const counters: Record<string, number> = {};
  const seenDonorIds = new Set<string>();
  const seenRegistrations = new Set<string>();
  const duplicateReported = new Set<string>();
  const today = new Date().toISOString().slice(0, 10);

  for (const row of rows) {
    const meta = getStaffCategory(row.staffRole);
    counters[row.staffRole] = (counters[row.staffRole] ?? 0) + 1;
    const rowNumber = row.rowNumber ?? counters[row.staffRole];
    const label = `${meta.singular} row ${rowNumber}`;

    const donorId = (row.donorId ?? "").trim().toUpperCase();
    const fullName = (row.fullName ?? "").trim();

    if (!donorId) errors.push(`${label}: Member ID is required.`);
    else if (donorId.length < 4) errors.push(`${label}: Member ID must be at least 4 characters.`);
    else if (donorId.length > 40) errors.push(`${label}: Member ID must be under 40 characters.`);

    if (!fullName) errors.push(`${label}: Full Name is required.`);
    else if (fullName.length < 2) errors.push(`${label}: Full Name must be at least 2 characters.`);
    else if (fullName.length > 120) errors.push(`${label}: Full Name must be under 120 characters.`);

    if (donorId) {
      if (seenDonorIds.has(donorId)) {
        if (!duplicateReported.has(donorId)) {
          errors.push(
            `Member ID ${donorId} is added more than once. Each staff member can be added only once.`,
          );
          duplicateReported.add(donorId);
        }
      } else {
        seenDonorIds.add(donorId);
      }
    }

    const cleaned: StaffInput = { staffRole: row.staffRole, donorId, fullName };

    const needsRegistration = row.staffRole === "doctor" || row.staffRole === "nurse";
    for (const field of OPTIONAL_STAFF_TEXT_FIELDS) {
      if (needsRegistration && field === "registrationNumber") continue;
      const raw = row[field];
      if (typeof raw !== "string") continue;
      const value = raw.trim();
      if (!value) continue;
      const limit = STAFF_TEXT_LIMITS[field] ?? 120;
      if (value.length > limit) {
        errors.push(
          `${label}: ${STAFF_FIELD_LABELS[field] ?? field} must be under ${limit} characters.`,
        );
        continue;
      }
      cleaned[field] = value;
    }

    if (row.staffRole === "doctor" || row.staffRole === "nurse") {
      const credential = validateStaffRegistrationNumber(row.staffRole, row.registrationNumber);
      if (!credential.ok) {
        errors.push(`${label}: ${credential.error}`);
      } else {
        cleaned.registrationNumber = credential.value;
        const key = `${row.staffRole}:${credential.normalized}`;
        if (seenRegistrations.has(key)) {
          const code = row.staffRole === "doctor" ? "MCR" : "KSNC";
          errors.push(
            `${label}: This ${code} registration number is already used by another staff row.`,
          );
        } else {
          seenRegistrations.add(key);
        }
      }
    }

    if (row.experienceYears !== undefined) {
      const years = row.experienceYears;
      if (!Number.isInteger(years) || years < 0 || years > STAFF_EXPERIENCE_MAX) {
        errors.push(
          `${label}: Years of Experience must be between 0 and ${STAFF_EXPERIENCE_MAX}.`,
        );
      } else {
        cleaned.experienceYears = years;
      }
    }

    const joiningDate = (row.joiningDate ?? "").trim();
    if (joiningDate) {
      if (!isValidDateInput(joiningDate)) {
        errors.push(`${label}: Joining Date must be a valid date.`);
      } else {
        cleaned.joiningDate = joiningDate;
      }
    }

    const dateOfBirth = (row.dateOfBirth ?? "").trim();
    if (dateOfBirth) {
      if (!isValidDateInput(dateOfBirth)) {
        errors.push(`${label}: Date of Birth must be a valid date.`);
      } else if (dateOfBirth > today) {
        errors.push(`${label}: Date of Birth cannot be in the future.`);
      } else {
        cleaned.dateOfBirth = dateOfBirth;
      }
    }

    if (row.photoStorageId) cleaned.photoStorageId = row.photoStorageId;

    out.push(cleaned);
  }

  return { errors, rows: out };
}

export function validateStaffRows(
  categories: Record<StaffCategoryKey, StaffRowDraft[]>,
): { errors: string[]; rows: StaffInput[] } {
  const errors: string[] = [];
  const inputs: StaffInput[] = [];

  for (const meta of STAFF_CATEGORIES) {
    const rows = categories[meta.key] ?? [];
    rows.forEach((row, index) => {
      const hasAny =
        Boolean(row.photoStorageId) ||
        meta.fields.some((field) => (row[field.key] ?? "").trim() !== "");
      if (!hasAny) return;

      const input: StaffInput = {
        staffRole: meta.key,
        donorId: row.donorId ?? "",
        fullName: row.fullName ?? "",
        photoStorageId: row.photoStorageId,
        rowNumber: index + 1,
      };
      for (const field of meta.fields) {
        if (field.key === "donorId" || field.key === "fullName") continue;
        const raw = (row[field.key] ?? "").trim();
        if (!raw) continue;
        if (field.key === "experienceYears") {
          if (!/^\d+$/.test(raw)) {
            errors.push(
              `${meta.singular} row ${index + 1}: Years of Experience must be between 0 and ${STAFF_EXPERIENCE_MAX}.`,
            );
            continue;
          }
          input.experienceYears = Number(raw);
          continue;
        }
        (input as Record<string, unknown>)[field.key] = raw;
      }
      inputs.push(input);
    });
  }

  const checked = validateStaffInputs(inputs);
  return { errors: [...errors, ...checked.errors], rows: checked.rows };
}

/* -------------------------------- Bed types ------------------------------ */

export type BedRow = { name: string; count: number; costPerDay: number };
export type BedRowDraft = { key: string; name: string; count: string; costPerDay: string };

export const DEFAULT_BED_TYPES: string[] = BED_FIELDS.map((field) => field.label);

export function emptyBedRow(name = ""): BedRowDraft {
  return { key: createRowKey("bed"), name, count: "", costPerDay: "" };
}

export function initialBedRows(): BedRowDraft[] {
  return DEFAULT_BED_TYPES.map((name) => emptyBedRow(name));
}

/** Maps a bed type name to the legacy fixed bed-count key, when it matches. */
export function bedLegacyKey(name: string): BedKey | null {
  const compact = name.toLowerCase().replace(/[^a-z]/g, "");
  if (["general", "generalward", "generalbeds", "generalbed"].includes(compact)) return "general";
  if (
    ["icu", "intensivecare", "intensivecareunit", "intensivecareward", "intensivecarebeds"].includes(
      compact,
    )
  ) {
    return "icu";
  }
  if (["emergency", "emergencyward", "emergencybeds", "casualty"].includes(compact)) {
    return "emergency";
  }
  if (["maternity", "maternityward", "maternitybeds"].includes(compact)) return "maternity";
  if (
    ["pediatric", "pediatrics", "paediatric", "paediatrics", "pediatricward", "paediatricward"].includes(
      compact,
    )
  ) {
    return "pediatric";
  }
  if (["private", "privateroom", "privaterooms", "privateward"].includes(compact)) return "private";
  return null;
}

/** Server-side validation for normalized bed rows. */
export function validateBedPayloads(rows: BedRow[]): { errors: string[]; rows: BedRow[] } {
  const errors: string[] = [];
  const out: BedRow[] = [];
  const seen = new Set<string>();

  if (rows.length === 0) {
    return {
      errors: ["Add at least one bed type with the number of beds and cost per day."],
      rows: [],
    };
  }

  rows.forEach((row, index) => {
    const label = `Bed row ${index + 1}`;
    const name = (row.name ?? "").trim();
    if (name.length < 2) errors.push(`${label}: enter the bed type name.`);
    else if (name.length > 60) {
      errors.push(`${label}: bed type name must be under 60 characters.`);
    }
    if (name) {
      const key = name.toLowerCase();
      if (seen.has(key)) errors.push(`Bed type "${name}" is listed more than once.`);
      else seen.add(key);
    }

    const countValid =
      Number.isInteger(row.count) && row.count >= 1 && row.count <= BED_COUNT_MAX;
    if (!countValid) {
      errors.push(`${label}: number of beds must be between 1 and ${BED_COUNT_MAX}.`);
    }

    const costValid =
      typeof row.costPerDay === "number" &&
      Number.isFinite(row.costPerDay) &&
      row.costPerDay >= 0 &&
      row.costPerDay <= BED_COST_MAX &&
      Math.abs(row.costPerDay * 100 - Math.round(row.costPerDay * 100)) < 1e-6;
    if (!costValid) {
      errors.push(`${label}: cost per day must be between ₹0 and ₹10,00,000.`);
    }

    out.push({
      name,
      count: Math.round(row.count),
      costPerDay: Math.round(row.costPerDay * 100) / 100,
    });
  });

  return { errors, rows: out };
}

/** Client-side validation for editable bed rows (blank default rows are ignored). */
export function validateBedRows(rows: BedRowDraft[]): { errors: string[]; rows: BedRow[] } {
  const errors: string[] = [];
  const out: BedRow[] = [];
  const seen = new Set<string>();
  let filled = 0;

  rows.forEach((row, index) => {
    const label = `Bed row ${index + 1}`;
    const name = row.name.trim();
    const countRaw = row.count.trim();
    const costRaw = row.costPerDay.trim();
    // A default row left untouched (its name with no numbers) is ignored.
    if (!countRaw && !costRaw && (!name || DEFAULT_BED_TYPES.includes(name))) return;
    filled += 1;
    let ok = true;

    if (name.length < 2) {
      errors.push(`${label}: enter the bed type name.`);
      ok = false;
    } else if (name.length > 60) {
      errors.push(`${label}: bed type name must be under 60 characters.`);
      ok = false;
    }
    if (name) {
      const key = name.toLowerCase();
      if (seen.has(key)) {
        errors.push(`Bed type "${name}" is listed more than once.`);
        ok = false;
      } else {
        seen.add(key);
      }
    }

    let count = 0;
    if (!/^\d+$/.test(countRaw) || Number(countRaw) < 1 || Number(countRaw) > BED_COUNT_MAX) {
      errors.push(`${label}: number of beds must be between 1 and ${BED_COUNT_MAX}.`);
      ok = false;
    } else {
      count = Number(countRaw);
    }

    let cost = 0;
    const costNumber = Number(costRaw);
    if (
      !/^\d+(\.\d{1,2})?$/.test(costRaw) ||
      !Number.isFinite(costNumber) ||
      costNumber < 0 ||
      costNumber > BED_COST_MAX
    ) {
      errors.push(`${label}: cost per day must be between ₹0 and ₹10,00,000.`);
      ok = false;
    } else {
      cost = Math.round(costNumber * 100) / 100;
    }

    if (ok) out.push({ name, count, costPerDay: cost });
  });

  if (filled === 0) {
    errors.push("Add at least one bed type with the number of beds and cost per day.");
  }

  return { errors, rows: out };
}

/* ------------------------------ Oxygen supply ---------------------------- */

export type OxygenDraft = {
  available: TriState;
  cylinders: string;
  concentrators: string;
  notes: string;
};

export type OxygenInput = {
  available: boolean;
  cylinders?: number;
  concentrators?: number;
  notes?: string;
};

const OXYGEN_COUNT_MAX = 100000;

/** Server-side validation for the oxygen payload. */
export function validateOxygenInput(input: OxygenInput): {
  error: string | null;
  value: OxygenInput;
} {
  const value: OxygenInput = { available: input.available };
  if (input.cylinders !== undefined) {
    if (!Number.isInteger(input.cylinders) || input.cylinders < 0 || input.cylinders > OXYGEN_COUNT_MAX) {
      return {
        error: `Number of oxygen cylinders must be between 0 and ${OXYGEN_COUNT_MAX}.`,
        value,
      };
    }
    value.cylinders = input.cylinders;
  }
  if (input.concentrators !== undefined) {
    if (
      !Number.isInteger(input.concentrators) ||
      input.concentrators < 0 ||
      input.concentrators > OXYGEN_COUNT_MAX
    ) {
      return {
        error: `Number of oxygen concentrators must be between 0 and ${OXYGEN_COUNT_MAX}.`,
        value,
      };
    }
    value.concentrators = input.concentrators;
  }
  if (input.notes !== undefined) {
    const notes = input.notes.trim();
    if (notes.length > 500) {
      return { error: "Oxygen notes must be under 500 characters.", value };
    }
    if (notes) value.notes = notes;
  }
  return { error: null, value };
}

/** Client-side validation for the oxygen supply page. */
export function validateOxygenDraft(draft: OxygenDraft): {
  errors: string[];
  value: OxygenInput;
} {
  const errors: string[] = [];
  const value: OxygenInput = { available: draft.available === "yes" };

  if (!draft.available) errors.push("Select whether oxygen supply is available.");

  const parseCount = (raw: string, label: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (!/^\d+$/.test(trimmed) || Number(trimmed) > OXYGEN_COUNT_MAX) {
      errors.push(`${label} must be between 0 and ${OXYGEN_COUNT_MAX}.`);
      return undefined;
    }
    return Number(trimmed);
  };

  const cylinders = parseCount(draft.cylinders, "Number of oxygen cylinders");
  if (cylinders !== undefined) value.cylinders = cylinders;
  const concentrators = parseCount(draft.concentrators, "Number of oxygen concentrators");
  if (concentrators !== undefined) value.concentrators = concentrators;

  const notes = draft.notes.trim();
  if (notes.length > 500) errors.push("Oxygen notes must be under 500 characters.");
  else if (notes) value.notes = notes;

  return { errors, value };
}
