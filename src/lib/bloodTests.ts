/**
 * Catalogue for home blood sample collection.
 *
 * This is a diagnostic blood test service. It is separate from blood donation.
 * A qualified phlebotomist or an authorised sample-collection professional
 * visits the Member's home to collect the sample for laboratory testing.
 */
export type BloodTestCatalogItem = {
  id: string;
  name: string;
  kind: "Test" | "Package";
  description: string;
  includes: string[];
  sampleType: string;
  fasting: string;
  reportTime: string;
};

export const HOME_COLLECTION_NOTE =
  "A qualified phlebotomist or authorised sample-collection professional visits your home to collect the blood sample for laboratory testing. This is a blood test, not a blood donation.";

export const BLOOD_TEST_MAX_ADVANCE_DAYS = 14;

export const BLOOD_TEST_TIME_SLOTS = [
  "07:00–09:00",
  "09:00–11:00",
  "11:00–13:00",
  "16:00–18:00",
  "18:00–20:00",
] as const;

export const BLOOD_TEST_CATALOG: BloodTestCatalogItem[] = [
  {
    id: "cbc",
    name: "Complete Blood Count (CBC)",
    kind: "Test",
    description: "Checks red cells, white cells, haemoglobin and platelets.",
    includes: ["Haemoglobin", "Total WBC count", "Platelet count", "RBC indices"],
    sampleType: "Whole blood (EDTA tube)",
    fasting: "No fasting needed",
    reportTime: "Same day",
  },
  {
    id: "fasting-blood-sugar",
    name: "Fasting Blood Sugar",
    kind: "Test",
    description: "Measures blood glucose after an overnight fast.",
    includes: ["Fasting glucose"],
    sampleType: "Plasma (fluoride tube)",
    fasting: "8–10 hours fasting",
    reportTime: "Same day",
  },
  {
    id: "hba1c",
    name: "HbA1c",
    kind: "Test",
    description: "Shows average blood sugar over the last 2–3 months.",
    includes: ["Glycated haemoglobin"],
    sampleType: "Whole blood (EDTA tube)",
    fasting: "No fasting needed",
    reportTime: "Same day",
  },
  {
    id: "lipid-profile",
    name: "Lipid Profile",
    kind: "Test",
    description: "Checks cholesterol and triglyceride levels.",
    includes: ["Total cholesterol", "HDL", "LDL", "Triglycerides"],
    sampleType: "Serum (SST tube)",
    fasting: "9–12 hours fasting",
    reportTime: "Same day",
  },
  {
    id: "thyroid-profile",
    name: "Thyroid Profile",
    kind: "Test",
    description: "Checks thyroid hormone levels.",
    includes: ["T3", "T4", "TSH"],
    sampleType: "Serum (SST tube)",
    fasting: "No fasting needed",
    reportTime: "Same day",
  },
  {
    id: "liver-function",
    name: "Liver Function Test",
    kind: "Test",
    description: "Checks liver enzymes, bilirubin and proteins.",
    includes: ["Bilirubin", "SGOT", "SGPT", "Albumin"],
    sampleType: "Serum (SST tube)",
    fasting: "8 hours fasting preferred",
    reportTime: "Same day",
  },
  {
    id: "kidney-function",
    name: "Kidney Function Test",
    kind: "Test",
    description: "Checks creatinine, urea and kidney filtration.",
    includes: ["Creatinine", "Urea", "eGFR", "Electrolytes"],
    sampleType: "Serum (SST tube)",
    fasting: "No fasting needed",
    reportTime: "Same day",
  },
  {
    id: "vitamin-d",
    name: "Vitamin D",
    kind: "Test",
    description: "Checks vitamin D levels.",
    includes: ["25-OH Vitamin D"],
    sampleType: "Serum (SST tube)",
    fasting: "No fasting needed",
    reportTime: "1–2 days",
  },
  {
    id: "vitamin-b12",
    name: "Vitamin B12",
    kind: "Test",
    description: "Checks vitamin B12 levels.",
    includes: ["Vitamin B12"],
    sampleType: "Serum (SST tube)",
    fasting: "No fasting needed",
    reportTime: "1–2 days",
  },
  {
    id: "full-body-checkup",
    name: "Full Body Health Checkup",
    kind: "Package",
    description: "Combined screening package with common blood tests.",
    includes: ["CBC", "Fasting blood sugar", "Lipid profile", "Liver function", "Kidney function"],
    sampleType: "Whole blood and serum",
    fasting: "9–12 hours fasting",
    reportTime: "1–2 days",
  },
];

export function findBloodTest(id: string): BloodTestCatalogItem | null {
  return BLOOD_TEST_CATALOG.find((item) => item.id === id) ?? null;
}

export function isBloodTestTimeSlot(value: string): boolean {
  return (BLOOD_TEST_TIME_SLOTS as readonly string[]).includes(value);
}
