/**
 * Hospital onboarding model and mapping to the live `profiles.registerHospital`
 * backend mutation.
 *
 * Values stay in browser state until the administrator confirms the final
 * registration. Nothing is written to browser storage.
 */
import {
  HOSPITAL_TYPE_VALUES,
  PIN_CODE_PATTERN,
  type HospitalType,
  type TriState,
} from "./hospitalSignup";
import { validateKpmeNumber, validateStaffRegistrationNumber } from "./verification";

export type StaffCategoryKey =
  | "doctor"
  | "nurse"
  | "ward_boy"
  | "receptionist"
  | "other";

export type StaffCategoryMeta = {
  key: StaffCategoryKey;
  label: string;
  singular: string;
  description: string;
  credentialLabel?: string;
  credentialHint?: string;
  accent: string;
};

export const STAFF_CATEGORIES: readonly StaffCategoryMeta[] = [
  {
    key: "doctor",
    label: "Doctors",
    singular: "Doctor",
    description: "Medical officers and specialists. MCR number is required.",
    credentialLabel: "Medical Council Registration Number (MCR)",
    credentialHint: "Required professional credential for every doctor.",
    accent: "bg-sky-50 text-sky-700 border-sky-200",
  },
  {
    key: "nurse",
    label: "Nurses",
    singular: "Nurse",
    description: "Nursing staff. KSNC registration number is required.",
    credentialLabel: "KSNC registration number",
    credentialHint: "Karnataka State Nursing Council certificate or registration number.",
    accent: "bg-teal-50 text-teal-700 border-teal-200",
  },
  {
    key: "ward_boy",
    label: "Ward Boys",
    singular: "Ward Boy",
    description: "Ward support staff. No medical certificate is needed.",
    accent: "bg-amber-50 text-amber-700 border-amber-200",
  },
  {
    key: "receptionist",
    label: "Administration / Receptionist",
    singular: "Administrative staff",
    description: "Front desk and administration. No medical certificate is needed.",
    accent: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  {
    key: "other",
    label: "Other Hospital Staff",
    singular: "Other staff member",
    description: "Technicians, pharmacists, housekeeping and other roles.",
    accent: "bg-slate-100 text-slate-700 border-slate-200",
  },
] as const;

export function getStaffCategory(key: StaffCategoryKey): StaffCategoryMeta {
  return STAFF_CATEGORIES.find((category) => category.key === key) ?? STAFF_CATEGORIES[0];
}

export type EmploymentType = "Full-time" | "Part-time" | "Contract" | "Visiting";

export const EMPLOYMENT_TYPES: readonly EmploymentType[] = [
  "Full-time",
  "Part-time",
  "Contract",
  "Visiting",
];

export type PaymentFrequency = "Monthly" | "Weekly" | "Daily";

export const PAYMENT_FREQUENCIES: readonly PaymentFrequency[] = [
  "Monthly",
  "Weekly",
  "Daily",
];

export type SalaryDraft = {
  basic: string;
  allowances: string;
  pf: string;
  df: string;
  otherDeductions: string;
  frequency: PaymentFrequency;
};

export const emptySalary = (): SalaryDraft => ({
  basic: "",
  allowances: "",
  pf: "",
  df: "",
  otherDeductions: "",
  frequency: "Monthly",
});

export type StaffDraft = {
  id: string;
  category: StaffCategoryKey;
  fullName: string;
  email: string;
  phone: string;
  donorId: string;
  credentialNumber: string;
  specialization: string;
  experienceYears: string;
  department: string;
  designation: string;
  employmentType: EmploymentType | "";
  salary: SalaryDraft;
};

export function createStaffDraft(category: StaffCategoryKey): StaffDraft {
  return {
    id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    category,
    fullName: "",
    email: "",
    phone: "",
    donorId: "",
    credentialNumber: "",
    specialization: "",
    experienceYears: "",
    department: "",
    designation: "",
    employmentType: "",
    salary: emptySalary(),
  };
}

export function parseAmount(value: string): number {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export type SalarySummary = {
  gross: number;
  deductions: number;
  net: number;
};

export type SalaryFieldKey = "basic" | "allowances" | "pf" | "df" | "otherDeductions";

export const SALARY_FIELD_LABELS: Record<SalaryFieldKey, string> = {
  basic: "Basic salary",
  allowances: "Allowances",
  pf: "PF employee deduction",
  df: "DF employee deduction",
  otherDeductions: "Other deductions",
};

/** Gross salary minus the employee deductions entered by the hospital. */
export function salarySummary(salary: SalaryDraft): SalarySummary {
  const gross = parseAmount(salary.basic) + parseAmount(salary.allowances);
  const deductions =
    parseAmount(salary.pf) + parseAmount(salary.df) + parseAmount(salary.otherDeductions);
  return { gross, deductions, net: Math.max(0, gross - deductions) };
}

/** Experience must be a whole number of years from 0 to 60. */
export function isValidExperienceYears(value: string): boolean {
  const raw = value.trim();
  if (!/^\d+$/.test(raw)) return false;
  const years = Number(raw);
  return Number.isInteger(years) && years >= 0 && years <= 60;
}

/**
 * Validates administrator-entered salary amounts. PF and DF are employee
 * deductions. Employer contributions and statutory rates are not assumed.
 */
export function validateSalary(salary: SalaryDraft): {
  fieldErrors: Partial<Record<SalaryFieldKey, string>>;
  totalError: string | null;
  errors: string[];
} {
  const fieldErrors: Partial<Record<SalaryFieldKey, string>> = {};
  const keys = Object.keys(SALARY_FIELD_LABELS) as SalaryFieldKey[];

  for (const key of keys) {
    const raw = salary[key].trim();
    if (!raw) continue;
    if (raw.startsWith("-")) {
      fieldErrors[key] = `${SALARY_FIELD_LABELS[key]} cannot be negative.`;
    } else if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
      fieldErrors[key] = `${SALARY_FIELD_LABELS[key]} must be a valid amount with up to 2 decimals.`;
    }
  }

  const safeAmount = (key: SalaryFieldKey) =>
    fieldErrors[key] ? 0 : parseAmount(salary[key]);
  const gross = safeAmount("basic") + safeAmount("allowances");
  const deductions =
    safeAmount("pf") + safeAmount("df") + safeAmount("otherDeductions");
  const totalError =
    gross > 0 && deductions > gross
      ? "PF, DF and other deductions cannot exceed gross salary."
      : null;
  const errors = [
    ...Object.values(fieldErrors).filter((message): message is string => Boolean(message)),
    ...(totalError ? [totalError] : []),
  ];

  return { fieldErrors, totalError, errors };
}

export function formatMoney(value: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)}`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

/** Accepts a LifeLink member ID such as LL-D-0003 (case-insensitive). */
export function isValidDonorId(value: string): boolean {
  return /^LL-[A-Z]-\d{3,6}$/i.test(value.trim());
}

/** Human-readable list of the fields a staff record still needs. */
export function missingStaffFields(staff: StaffDraft): string[] {
  const missing: string[] = [];
  if (!staff.fullName.trim()) missing.push("Full name");
  if (!staff.email.trim()) missing.push("Email address");
  else if (!isValidEmail(staff.email)) missing.push("Valid email address");
  if (staff.phone.replace(/\D/g, "").length < 10) missing.push("Phone number");
  if (!staff.donorId.trim()) missing.push("LifeLink Member ID");
  else if (!isValidDonorId(staff.donorId)) missing.push("Member ID in the LL-D-0000 format");
  if (!staff.department.trim()) missing.push("Department");
  if (!staff.designation.trim()) missing.push("Designation");
  if (!staff.employmentType) missing.push("Employment type");

  const salaryCheck = validateSalary(staff.salary);
  if (!salaryCheck.fieldErrors.basic) {
    if (!staff.salary.basic.trim()) missing.push("Basic salary");
    else if (parseAmount(staff.salary.basic) <= 0) {
      missing.push("Basic salary must be more than 0");
    }
  }
  missing.push(...salaryCheck.errors);

  if (staff.category === "doctor") {
    const credential = validateStaffRegistrationNumber("doctor", staff.credentialNumber);
    if (!credential.ok) missing.push(credential.error);
    if (!staff.specialization.trim()) missing.push("Medical specialization");
    if (!staff.experienceYears.trim()) missing.push("Years of experience");
    else if (!isValidExperienceYears(staff.experienceYears)) {
      missing.push("Years of experience must be a whole number from 0 to 60");
    }
  }
  if (staff.category === "nurse") {
    const credential = validateStaffRegistrationNumber("nurse", staff.credentialNumber);
    if (!credential.ok) missing.push(credential.error);
    if (!staff.experienceYears.trim()) missing.push("Years of experience");
    else if (!isValidExperienceYears(staff.experienceYears)) {
      missing.push("Years of experience must be a whole number from 0 to 60");
    }
  }
  return missing;
}

export type HospitalDetailsDraft = {
  adminName: string;
  email: string;
  name: string;
  kpmeNumber: string;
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

export const emptyHospitalDetails = (): HospitalDetailsDraft => ({
  adminName: "",
  email: "",
  name: "",
  kpmeNumber: "",
  hospitalType: "",
  logoStorageId: undefined,
  logoPreviewUrl: null,
  address: "",
  city: "",
  state: "",
  pincode: "",
  phone: "",
  emergencyPhone: "",
  yearEstablished: "",
  googleMapsUrl: "",
  parking: "",
  cafeteria: "",
  open24x7: "",
});

export type HospitalDetailsErrors = Partial<Record<keyof HospitalDetailsDraft, string>>;

export function validateHospitalDetails(details: HospitalDetailsDraft): HospitalDetailsErrors {
  const errors: HospitalDetailsErrors = {};
  const currentYear = new Date().getFullYear();

  if (!details.adminName.trim()) {
    errors.adminName = "Enter the name of the hospital representative.";
  }
  if (!details.email.trim()) {
    errors.email = "Verify your email address.";
  } else if (!isValidEmail(details.email)) {
    errors.email = "Enter a valid email address, for example hospital@gmail.com.";
  }
  if (!details.name.trim()) {
    errors.name = "Enter the hospital name.";
  } else if (details.name.trim().length < 3) {
    errors.name = "The hospital name is too short.";
  } else if (details.name.trim().length > 160) {
    errors.name = "The hospital name must be under 160 characters.";
  }
  const kpme = validateKpmeNumber(details.kpmeNumber);
  if (!kpme.ok) {
    errors.kpmeNumber = kpme.error;
  }
  if (!details.hospitalType) {
    errors.hospitalType = "Select the hospital type.";
  } else if (!HOSPITAL_TYPE_VALUES.includes(details.hospitalType)) {
    errors.hospitalType = "Select a valid hospital type.";
  }
  if (!details.logoStorageId) {
    errors.logoStorageId = "Upload the hospital logo.";
  }
  if (!details.address.trim()) {
    errors.address = "Enter the full address.";
  } else if (details.address.trim().length < 5) {
    errors.address = "The address is too short.";
  } else if (details.address.trim().length > 300) {
    errors.address = "The address must be under 300 characters.";
  }
  if (!details.city.trim()) {
    errors.city = "Enter the city.";
  } else if (details.city.trim().length < 2) {
    errors.city = "The city name is too short.";
  }
  if (!details.state.trim()) {
    errors.state = "Enter the state.";
  }
  if (!details.pincode.trim()) {
    errors.pincode = "Enter the PIN code.";
  } else if (!PIN_CODE_PATTERN.test(details.pincode.trim())) {
    errors.pincode = "Enter a valid 6-digit PIN code.";
  }
  const phoneDigits = (value: string) => value.replace(/[^0-9]/g, "");
  if (!details.phone.trim()) {
    errors.phone = "Enter the hospital phone number.";
  } else if (phoneDigits(details.phone).length < 10 || phoneDigits(details.phone).length > 15) {
    errors.phone = "Enter a valid phone number (10 to 15 digits).";
  }
  if (!details.emergencyPhone.trim()) {
    errors.emergencyPhone = "Enter the emergency phone number.";
  } else if (
    phoneDigits(details.emergencyPhone).length < 10 ||
    phoneDigits(details.emergencyPhone).length > 15
  ) {
    errors.emergencyPhone = "Enter a valid emergency phone number (10 to 15 digits).";
  }
  const year = Number(details.yearEstablished);
  if (!details.yearEstablished.trim()) {
    errors.yearEstablished = "Enter the year of establishment.";
  } else if (!/^\d{4}$/.test(details.yearEstablished.trim()) || year < 1800 || year > currentYear) {
    errors.yearEstablished = `Enter a year between 1800 and ${currentYear}.`;
  }
  if (!details.googleMapsUrl.trim()) {
    errors.googleMapsUrl = "Paste the Google Maps location link.";
  } else if (details.googleMapsUrl.trim().length > 500) {
    errors.googleMapsUrl = "The Google Maps link must be under 500 characters.";
  }
  if (!details.parking) errors.parking = "Select parking availability.";
  if (!details.cafeteria) errors.cafeteria = "Select cafeteria availability.";
  if (!details.open24x7) errors.open24x7 = "Select 24x7 availability.";
  return errors;
}

export type BedCategoryDraft = {
  id: string;
  name: string;
  department: string;
  total: string;
  occupied: string;
  unavailable: string;
  costPerDay: string;
};

export function createBedCategory(name = "", department = ""): BedCategoryDraft {
  return {
    id: `bed-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    department,
    total: "",
    occupied: "",
    unavailable: "",
    costPerDay: "",
  };
}

export function defaultBedCategories(): BedCategoryDraft[] {
  return [
    { id: "bed-general", name: "General Ward", department: "General Medicine", total: "120", occupied: "86", unavailable: "4", costPerDay: "1500" },
    { id: "bed-private", name: "Private Room", department: "Inpatient", total: "40", occupied: "27", unavailable: "1", costPerDay: "4500" },
    { id: "bed-semi", name: "Semi-Private Room", department: "Inpatient", total: "30", occupied: "19", unavailable: "0", costPerDay: "3000" },
    { id: "bed-icu", name: "ICU", department: "Critical Care", total: "24", occupied: "18", unavailable: "2", costPerDay: "9000" },
    { id: "bed-nicu", name: "NICU", department: "Neonatology", total: "12", occupied: "7", unavailable: "1", costPerDay: "8000" },
    { id: "bed-picu", name: "PICU", department: "Paediatrics", total: "8", occupied: "4", unavailable: "0", costPerDay: "7500" },
    { id: "bed-emergency", name: "Emergency", department: "Emergency", total: "16", occupied: "12", unavailable: "0", costPerDay: "2500" },
  ];
}

export type BedSummary = {
  total: number;
  occupied: number;
  unavailable: number;
  available: number;
};

export function bedCategoryAvailable(category: BedCategoryDraft): number {
  return Math.max(
    0,
    parseAmount(category.total) - parseAmount(category.occupied) - parseAmount(category.unavailable),
  );
}

export function bedSummary(categories: BedCategoryDraft[]): BedSummary {
  return categories.reduce<BedSummary>(
    (summary, category) => {
      const total = parseAmount(category.total);
      const occupied = parseAmount(category.occupied);
      const unavailable = parseAmount(category.unavailable);
      return {
        total: summary.total + total,
        occupied: summary.occupied + occupied,
        unavailable: summary.unavailable + unavailable,
        available: summary.available + bedCategoryAvailable(category),
      };
    },
    { total: 0, occupied: 0, unavailable: 0, available: 0 },
  );
}

export function validateBedSetup(
  capacity: string,
  categories: BedCategoryDraft[],
): string[] {
  const errors: string[] = [];
  const capacityValue = parseAmount(capacity);

  if (capacityValue <= 0) {
    errors.push("Enter the hospital's total bed capacity.");
  }
  if (categories.length === 0) {
    errors.push("Add at least one bed category.");
  }

  const seen = new Set<string>();
  let categoryTotal = 0;

  for (const category of categories) {
    const label = category.name.trim() || "Unnamed category";
    if (!category.name.trim()) {
      errors.push("Every bed category needs a name.");
    } else if (seen.has(category.name.trim().toLowerCase())) {
      errors.push(`Bed category "${label}" appears more than once.`);
    }
    seen.add(category.name.trim().toLowerCase());

    const total = parseAmount(category.total);
    const occupied = parseAmount(category.occupied);
    const unavailable = parseAmount(category.unavailable);
    categoryTotal += total;

    if (total <= 0) {
      errors.push(`${label}: total beds must be more than 0.`);
    }
    if (occupied > total) {
      errors.push(`${label}: occupied beds cannot exceed total beds.`);
    }
    if (unavailable > total) {
      errors.push(`${label}: unavailable beds cannot exceed total beds.`);
    }
    if (occupied + unavailable > total) {
      errors.push(`${label}: occupied and unavailable beds exceed the total.`);
    }
    if ([category.total, category.occupied, category.unavailable].some((value) => Number(value) < 0)) {
      errors.push(`${label}: bed numbers cannot be negative.`);
    }
  }

  if (capacityValue > 0 && categoryTotal > capacityValue) {
    errors.push(
      `Bed categories add up to ${categoryTotal} beds, more than the hospital capacity of ${capacityValue}. Lower the category totals or raise the capacity.`,
    );
  } else if (capacityValue > 0 && categoryTotal < capacityValue) {
    errors.push(
      `Bed categories add up to ${categoryTotal} beds, ${capacityValue - categoryTotal} short of the hospital capacity of ${capacityValue}. Add the missing beds to categories or lower the capacity.`,
    );
  }

  return errors;
}

export type OxygenDraft = {
  available: TriState;
  cylinders: string;
  concentrators: string;
  notes: string;
};

export const emptyOxygen = (): OxygenDraft => ({
  available: "",
  cylinders: "",
  concentrators: "",
  notes: "",
});

export function validateOxygenDraft(oxygen: OxygenDraft): string[] {
  const errors: string[] = [];
  if (!oxygen.available) errors.push("Select whether oxygen supply is available.");
  const count = (raw: string, label: string) => {
    const value = raw.trim();
    if (!value) return;
    if (!/^\d+$/.test(value) || Number(value) > 100_000) {
      errors.push(`${label} must be between 0 and 100000.`);
    }
  };
  count(oxygen.cylinders, "Number of oxygen cylinders");
  count(oxygen.concentrators, "Number of oxygen concentrators");
  if (oxygen.notes.trim().length > 500) {
    errors.push("Oxygen notes must be under 500 characters.");
  }
  return errors;
}

export type OnboardingSummary = {
  hospitalName: string;
  adminName: string;
  email: string;
  kpmeNumber: string;
  staffCounts: Record<StaffCategoryKey, number>;
  bedSummary: BedSummary;
};

export function buildSummary(
  details: HospitalDetailsDraft,
  staff: StaffDraft[],
  categories: BedCategoryDraft[],
): OnboardingSummary {
  const staffCounts = {
    doctor: 0,
    nurse: 0,
    ward_boy: 0,
    receptionist: 0,
    other: 0,
  } satisfies Record<StaffCategoryKey, number>;

  for (const member of staff) staffCounts[member.category] += 1;

  return {
    hospitalName: details.name.trim(),
    adminName: details.adminName.trim(),
    email: details.email.trim(),
    kpmeNumber: details.kpmeNumber.trim(),
    staffCounts,
    bedSummary: bedSummary(categories),
  };
}

/* ----------------------- Backend registration mapping ---------------------- */

export type RegisterHospitalStaff = {
  staffRole: "doctor" | "nurse" | "administrative" | "technical" | "common";
  donorId: string;
  fullName: string;
  registrationNumber?: string;
  specialty?: string;
  experienceYears?: number;
  department?: string;
  designation?: string;
  employmentType?: string;
  staffCategory?: string;
  jobRole?: string;
};

export type RegisterHospitalPayload = {
  name: string;
  kpmeNumber: string;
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
  beds: { name: string; count: number; costPerDay: number }[];
  oxygen: {
    available: boolean;
    cylinders?: number;
    concentrators?: number;
    notes?: string;
  };
  staff: RegisterHospitalStaff[];
  consent: boolean;
};

export function staffRoleForCategory(
  category: StaffCategoryKey,
): RegisterHospitalStaff["staffRole"] {
  switch (category) {
    case "doctor":
      return "doctor";
    case "nurse":
      return "nurse";
    case "ward_boy":
      return "common";
    case "receptionist":
      return "administrative";
    default:
      return "technical";
  }
}

export function toRegisterHospitalStaff(member: StaffDraft): RegisterHospitalStaff {
  const role = staffRoleForCategory(member.category);
  const row: RegisterHospitalStaff = {
    staffRole: role,
    donorId: member.donorId.trim().toUpperCase(),
    fullName: member.fullName.trim(),
  };

  if (member.credentialNumber.trim()) {
    row.registrationNumber = member.credentialNumber.trim().toUpperCase();
  }
  if (member.category === "doctor" && member.specialization.trim()) {
    row.specialty = member.specialization.trim();
  }
  if (isValidExperienceYears(member.experienceYears)) {
    row.experienceYears = Number(member.experienceYears);
  }
  if (member.department.trim()) row.department = member.department.trim();
  if (member.designation.trim()) row.designation = member.designation.trim();
  if (member.employmentType) row.employmentType = member.employmentType;
  if (member.category === "ward_boy") row.staffCategory = "Ward staff";
  if (member.category === "other" && member.designation.trim()) {
    row.jobRole = member.designation.trim();
  }
  return row;
}

export function buildRegistrationPayload(
  details: HospitalDetailsDraft,
  staff: StaffDraft[],
  categories: BedCategoryDraft[],
  oxygen: OxygenDraft,
  consent: boolean,
): RegisterHospitalPayload | null {
  if (!details.logoStorageId || !details.hospitalType) return null;

  return {
    name: details.name.trim(),
    kpmeNumber: details.kpmeNumber.trim().toUpperCase(),
    hospitalType: details.hospitalType,
    logoStorageId: details.logoStorageId,
    address: details.address.trim(),
    city: details.city.trim(),
    state: details.state.trim(),
    pincode: details.pincode.trim(),
    phone: details.phone.trim(),
    emergencyPhone: details.emergencyPhone.trim(),
    yearEstablished: Number(details.yearEstablished),
    googleMapsUrl: details.googleMapsUrl.trim(),
    parking: details.parking === "yes",
    cafeteria: details.cafeteria === "yes",
    open24x7: details.open24x7 === "yes",
    beds: categories.map((category) => ({
      name: category.name.trim(),
      count: parseAmount(category.total),
      costPerDay: Number(category.costPerDay) || 0,
    })),
    oxygen: {
      available: oxygen.available === "yes",
      ...(oxygen.cylinders.trim() ? { cylinders: Number(oxygen.cylinders) } : {}),
      ...(oxygen.concentrators.trim() ? { concentrators: Number(oxygen.concentrators) } : {}),
      ...(oxygen.notes.trim() ? { notes: oxygen.notes.trim() } : {}),
    },
    staff: staff.map(toRegisterHospitalStaff),
    consent,
  };
}
