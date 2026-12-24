/**
 * Transparent symptom understanding and safety triage for Lily.
 *
 * This is a reviewed rule and knowledge layer, not a trained machine-learning
 * model. It recognises symptoms from natural-language text, checks emergency
 * red flags first, builds a relevant checklist, maps symptoms to a navigation
 * specialty, and leaves all provider facts to the database layer. It never
 * diagnoses, prescribes or doses medicine.
 */

import {
  DOCTOR_CATEGORIES,
  categoryForSpecialty,
  levenshtein,
  matchSpecialtyFromText,
  normalizeSearchText,
  tokensSimilar,
  type DurationValue,
  type SeverityValue,
  type SpecialtyKey,
  type TrendValue,
} from "../../lib/appointmentDiscovery";

type SymptomRule = {
  id: string;
  label: string;
  keywords: string[];
  associated: string[];
  specialties: Partial<Record<SpecialtyKey, number>>;
  explanation: string;
};

const SYMPTOM_RULES: readonly SymptomRule[] = [
  {
    id: "fever",
    label: "Fever",
    keywords: [
      "fever",
      "feverish",
      "high temperature",
      "temperature",
      "high fever",
      "burning up",
      "viral fever",
      "dengue",
      "malaria",
      "typhoid",
      "hot and cold",
    ],
    associated: [
      "Body pain",
      "Chills",
      "Fatigue",
      "Nausea",
      "Loss of appetite",
      "Sore throat",
      "Cough",
      "Dizziness",
    ],
    specialties: { general_physician: 3 },
    explanation: "Fever is often seen with common infections, but other conditions can also raise body temperature.",
  },
  {
    id: "headache",
    label: "Headache",
    keywords: [
      "headache",
      "headaches",
      "head pain",
      "head hurts",
      "pain in head",
      "head is pounding",
      "head pounding",
      "my head hurts",
      "throbbing head",
      "throbbing headache",
    ],
    associated: ["Nausea", "Dizziness", "Sensitivity to light", "Fatigue", "Neck stiffness"],
    specialties: { general_physician: 2, neurologist: 1 },
    explanation: "Headaches can have many causes, including strain, dehydration, migraine or infection.",
  },
  {
    id: "migraine",
    label: "Migraine",
    keywords: ["migraine", "migraines", "severe headache", "recurrent headache"],
    associated: ["Nausea", "Sensitivity to light", "Blurred vision", "Dizziness", "Fatigue"],
    specialties: { neurologist: 3, general_physician: 1 },
    explanation: "Recurring or severe headaches can be migraine or another condition that a doctor should assess.",
  },
  {
    id: "cough",
    label: "Cough",
    keywords: [
      "cough",
      "coughing",
      "coughs",
      "dry cough",
      "wet cough",
      "phlegm",
      "persistent cough",
      "coughing badly",
      "coughing at night",
      "chesty cough",
    ],
    associated: ["Sore throat", "Fever", "Runny nose", "Shortness of breath", "Chest discomfort", "Fatigue"],
    specialties: { general_physician: 2, pulmonologist: 1 },
    explanation: "Cough commonly accompanies colds or throat irritation, but a persistent cough needs medical review.",
  },
  {
    id: "sore_throat",
    label: "Sore throat",
    keywords: [
      "sore throat",
      "throat pain",
      "throat hurts",
      "my throat hurts",
      "throat is sore",
      "scratchy throat",
      "painful swallowing",
      "hurt to swallow",
      "pain when swallowing",
    ],
    associated: ["Fever", "Cough", "Runny nose", "Swollen glands", "Difficulty swallowing"],
    specialties: { general_physician: 2, ent_specialist: 1 },
    explanation: "A sore throat is often linked to a cold or throat irritation, but other causes are possible.",
  },
  {
    id: "breathing_difficulty",
    label: "Breathing difficulty",
    keywords: [
      "shortness of breath",
      "breathing difficulty",
      "difficulty breathing",
      "trouble breathing",
      "breathless",
      "wheezing",
      "wheeze",
      "asthma",
      "hard to breathe",
      "cannot breathe",
      "can t breathe",
      "short of breath",
      "out of breath",
      "breathlessness",
      "cannot catch my breath",
    ],
    associated: ["Chest discomfort", "Cough", "Wheezing", "Fatigue", "Dizziness", "Fast heartbeat"],
    specialties: { pulmonologist: 3, general_physician: 1 },
    explanation: "Breathing changes can have several causes, including infection or asthma. Severe breathing difficulty needs emergency care.",
  },
  {
    id: "chest_pain",
    label: "Chest pain",
    keywords: [
      "chest pain",
      "chest hurts",
      "chest tightness",
      "chest pressure",
      "pressure in chest",
      "pain in chest",
      "heart pain",
      "chest discomfort",
      "chest feels tight",
      "tight chest",
      "chest is tight",
      "pressure on chest",
      "squeezing in chest",
    ],
    associated: ["Breathing difficulty", "Sweating", "Nausea", "Dizziness", "Pain spreading to arm or jaw", "Fast heartbeat"],
    specialties: { cardiologist: 3, general_physician: 1 },
    explanation: "Chest pain can be serious. Seek urgent medical help if it is severe, sudden, or comes with breathing difficulty or sweating.",
  },
  {
    id: "palpitations",
    label: "Palpitations",
    keywords: [
      "palpitations",
      "heart racing",
      "fast heartbeat",
      "irregular heartbeat",
      "heart flutter",
      "heart is racing",
      "heart is pounding",
      "heart beating fast",
      "racing heart",
      "fast heart rate",
    ],
    associated: ["Chest discomfort", "Breathing difficulty", "Dizziness", "Sweating", "Fatigue"],
    specialties: { cardiologist: 3 },
    explanation: "A racing or irregular heartbeat can have several causes and should be checked by a doctor.",
  },
  {
    id: "dizziness",
    label: "Dizziness",
    keywords: [
      "dizzy",
      "dizziness",
      "lightheaded",
      "light headed",
      "feeling light headed",
      "vertigo",
      "feeling faint",
      "feel faint",
      "might faint",
      "spinning sensation",
    ],
    associated: ["Nausea", "Headache", "Fatigue", "Blurred vision", "Palpitations", "Sweating"],
    specialties: { general_physician: 2, neurologist: 1 },
    explanation: "Dizziness can be linked to dehydration, infection, inner-ear issues or other conditions.",
  },
  {
    id: "fatigue",
    label: "Fatigue",
    keywords: [
      "tired",
      "tiredness",
      "fatigue",
      "exhausted",
      "weakness",
      "weak",
      "low energy",
      "no energy",
      "always tired",
      "worn out",
      "lethargic",
      "lethargy",
      "feeling weak",
      "feeling tired",
    ],
    associated: ["Fever", "Dizziness", "Body pain", "Loss of appetite", "Shortness of breath", "Sleep problems"],
    specialties: { general_physician: 2 },
    explanation: "Tiredness has many possible causes, including infection, poor sleep, stress or nutritional issues.",
  },
  {
    id: "body_pain",
    label: "Body pain",
    keywords: [
      "body pain",
      "body ache",
      "body aches",
      "muscle pain",
      "muscle ache",
      "aches",
      "aching",
      "body is aching",
      "body feels heavy",
      "muscle cramps",
    ],
    associated: ["Fever", "Chills", "Fatigue", "Joint pain", "Headache"],
    specialties: { general_physician: 2 },
    explanation: "Body aches often occur with viral infections, strain or other conditions.",
  },
  {
    id: "chills",
    label: "Chills",
    keywords: ["chills", "shivering", "rigors"],
    associated: ["Fever", "Body pain", "Fatigue", "Sweating"],
    specialties: { general_physician: 2 },
    explanation: "Chills can accompany fever or infection and should be considered with your other symptoms.",
  },
  {
    id: "nausea",
    label: "Nausea",
    keywords: [
      "nausea",
      "nauseous",
      "feeling nauseous",
      "vomiting",
      "vomit",
      "vomited",
      "throwing up",
      "thrown up",
      "puking",
      "puked",
      "feeling sick",
      "sick to my stomach",
      "feel like vomiting",
    ],
    associated: ["Stomach pain", "Loss of appetite", "Dizziness", "Fever", "Diarrhea"],
    specialties: { general_physician: 2 },
    explanation: "Nausea and vomiting can come from stomach upset, infection or other causes.",
  },
  {
    id: "diarrhea",
    label: "Diarrhea",
    keywords: [
      "diarrhea",
      "diarrhoea",
      "loose motions",
      "loose motion",
      "loose stools",
      "watery stool",
      "watery motions",
      "runny tummy",
      "frequent loose stools",
      "food poisoning",
    ],
    associated: ["Stomach pain", "Nausea", "Fever", "Weakness", "Loss of appetite"],
    specialties: { general_physician: 2 },
    explanation: "Loose motions are often linked to infection or food irritation; hydration matters.",
  },
  {
    id: "constipation",
    label: "Constipation",
    keywords: ["constipation", "hard stool", "difficulty passing stool"],
    associated: ["Stomach pain", "Bloating", "Loss of appetite"],
    specialties: { general_physician: 2 },
    explanation: "Constipation can be related to diet, hydration, activity or other conditions.",
  },
  {
    id: "stomach_pain",
    label: "Stomach pain",
    keywords: [
      "stomach pain",
      "stomach hurts",
      "stomach ache",
      "abdominal pain",
      "belly pain",
      "tummy pain",
      "stomach cramps",
      "stomach cramp",
      "pain in stomach",
      "tummy hurts",
      "belly hurts",
      "stomach is upset",
      "stomach upset",
      "abdomen pain",
      "pain in abdomen",
      "abdominal cramps",
    ],
    associated: ["Nausea", "Vomiting", "Diarrhea", "Loss of appetite", "Bloating", "Fever"],
    specialties: { general_physician: 2 },
    explanation: "Stomach pain can be caused by indigestion, infection or other conditions.",
  },
  {
    id: "heartburn",
    label: "Heartburn",
    keywords: [
      "heartburn",
      "acid reflux",
      "reflux",
      "acid in throat",
      "sour taste",
      "burning in chest after eating",
      "burning after eating",
    ],
    associated: ["Stomach pain", "Nausea", "Bloating", "Difficulty swallowing"],
    specialties: { general_physician: 2 },
    explanation: "Burning after meals can be reflux or another condition. New or severe chest pain needs urgent review.",
  },
  {
    id: "loss_of_appetite",
    label: "Loss of appetite",
    keywords: [
      "loss of appetite",
      "no appetite",
      "not hungry",
      "poor appetite",
      "don t feel like eating",
      "not eating",
      "skipping meals",
    ],
    associated: ["Fever", "Nausea", "Stomach pain", "Fatigue", "Weight loss"],
    specialties: { general_physician: 2 },
    explanation: "Appetite changes can happen with infection, stress or other health issues.",
  },
  {
    id: "runny_nose",
    label: "Runny nose",
    keywords: [
      "runny nose",
      "nose is runny",
      "blocked nose",
      "nose is blocked",
      "stuffy nose",
      "nasal congestion",
      "sneezing",
      "sinus",
    ],
    associated: ["Sore throat", "Cough", "Fever", "Headache", "Itching"],
    specialties: { general_physician: 2, ent_specialist: 1 },
    explanation: "Nasal symptoms are common with colds, allergies or sinus irritation.",
  },
  {
    id: "rash",
    label: "Rash",
    keywords: [
      "rash",
      "rashes",
      "skin rash",
      "red spots",
      "red patches",
      "skin bumps",
      "hives",
      "skin irritation",
      "skin problem",
      "allergic rash",
    ],
    associated: ["Itching", "Redness", "Swelling", "Dry skin", "Fever"],
    specialties: { dermatologist: 4, general_physician: 1 },
    explanation: "Skin rashes can come from irritation, allergy or infection and usually need a visual check.",
  },
  {
    id: "itching",
    label: "Itching",
    keywords: ["itching", "itchy", "itch", "itchy skin", "skin is itchy", "skin feels itchy"],
    associated: ["Redness", "Rash", "Dry skin", "Swelling"],
    specialties: { dermatologist: 2, general_physician: 1 },
    explanation: "Itching can be linked to dry skin, allergy or skin irritation.",
  },
  {
    id: "acne",
    label: "Acne",
    keywords: ["acne", "pimples", "breakouts"],
    associated: ["Oily skin", "Itching", "Redness", "Scarring"],
    specialties: { dermatologist: 3 },
    explanation: "Acne is a common skin condition that a dermatologist can assess and manage.",
  },
  {
    id: "hair_loss",
    label: "Hair loss",
    keywords: ["hair loss", "hair fall", "hair thinning", "losing hair", "bald patches"],
    associated: ["Itching", "Dry skin", "Fatigue"],
    specialties: { dermatologist: 3 },
    explanation: "Hair changes can have several causes, including skin, hormonal or nutritional factors.",
  },
  {
    id: "joint_pain",
    label: "Joint pain",
    keywords: ["joint pain", "joints hurt", "joint ache", "arthritis", "swollen joint", "stiff joint"],
    associated: ["Knee pain", "Back pain", "Swelling", "Stiffness", "Limited movement"],
    specialties: { orthopedic: 3 },
    explanation: "Joint pain can follow injury, strain or inflammation and may need a physical examination.",
  },
  {
    id: "knee_pain",
    label: "Knee pain",
    keywords: ["knee pain", "knee hurts", "knee ache", "knee injury", "knee swelling", "pain in knee"],
    associated: ["Joint pain", "Swelling", "Stiffness", "Difficulty walking", "Back pain"],
    specialties: { orthopedic: 3 },
    explanation: "Knee pain can come from strain, injury or joint conditions.",
  },
  {
    id: "back_pain",
    label: "Back pain",
    keywords: [
      "back pain",
      "back hurts",
      "back is hurting",
      "backache",
      "lower back pain",
      "lower back hurts",
      "back injury",
      "pain in back",
      "back stiffness",
    ],
    associated: ["Joint pain", "Muscle stiffness", "Numbness", "Tingling", "Difficulty moving"],
    specialties: { orthopedic: 2, neurologist: 1 },
    explanation: "Back pain is often related to strain, but nerve symptoms need medical review.",
  },
  {
    id: "neck_pain",
    label: "Neck pain",
    keywords: ["neck pain", "neck hurts", "neck aches", "neck is stiff", "stiff neck", "neck stiffness"],
    associated: ["Headache", "Shoulder pain", "Muscle stiffness", "Numbness"],
    specialties: { orthopedic: 2, general_physician: 1 },
    explanation: "Neck pain can follow strain or injury. Fever with a stiff neck needs urgent medical advice.",
  },
  {
    id: "numbness",
    label: "Numbness or tingling",
    keywords: [
      "numbness",
      "tingling",
      "pins and needles",
      "pricking sensation",
      "numb fingers",
      "numb toes",
      "numb hands",
      "numb feet",
      "hands go numb",
      "feet go numb",
      "loss of sensation",
    ],
    associated: ["Weakness", "Back pain", "Neck pain", "Dizziness", "Difficulty walking"],
    specialties: { neurologist: 3 },
    explanation: "Numbness or tingling can be related to nerve irritation or other conditions.",
  },
  {
    id: "tremor",
    label: "Tremor",
    keywords: ["tremor", "shaking hands", "uncontrollable shaking", "hand shaking"],
    associated: ["Weakness", "Stiffness", "Difficulty walking", "Dizziness"],
    specialties: { neurologist: 3 },
    explanation: "Shaking or tremor has several possible causes, including neurological conditions.",
  },
  {
    id: "memory_change",
    label: "Memory or confusion",
    keywords: [
      "memory loss",
      "forgetfulness",
      "forgetful",
      "cannot remember",
      "can t remember",
      "confusion",
      "confused",
      "disoriented",
      "brain fog",
    ],
    associated: ["Dizziness", "Headache", "Weakness", "Sleep problems"],
    specialties: { neurologist: 3, general_physician: 1 },
    explanation: "Changes in memory or alertness need medical assessment, and sudden confusion is an emergency.",
  },
  {
    id: "ear_pain",
    label: "Ear pain",
    keywords: [
      "ear pain",
      "earache",
      "ear hurts",
      "ear discharge",
      "ringing in ear",
      "ear is ringing",
      "ringing sound",
      "hearing loss",
      "blocked ear",
      "ear blocked",
      "ear fullness",
      "hard of hearing",
    ],
    associated: ["Hearing difficulty", "Fever", "Headache", "Sore throat", "Dizziness"],
    specialties: { ent_specialist: 3 },
    explanation: "Ear pain or hearing changes can be linked to infection, wax or other ear conditions.",
  },
  {
    id: "eye_problem",
    label: "Eye problem",
    keywords: [
      "eye pain",
      "eye hurts",
      "red eye",
      "eye redness",
      "eye is red",
      "eye itchy",
      "eye irritation",
      "watery eyes",
      "blurred vision",
      "itchy eyes",
      "eye discharge",
      "eyes are red",
      "eyes hurt",
      "eye swelling",
      "vision is blurry",
      "blurry vision",
      "poor vision",
    ],
    associated: ["Eye discharge", "Light sensitivity", "Headache", "Itching", "Blurred vision"],
    specialties: { ophthalmologist: 4 },
    explanation: "Eye symptoms can come from infection, allergy, strain or other conditions.",
  },
  {
    id: "dental_pain",
    label: "Dental pain",
    keywords: [
      "tooth pain",
      "toothache",
      "tooth hurts",
      "my tooth hurts",
      "tooth is hurting",
      "teeth hurt",
      "gum pain",
      "gum swelling",
      "bleeding gums",
      "dental pain",
      "mouth ulcer",
      "canker sore",
      "wisdom tooth",
    ],
    associated: ["Swelling", "Sensitivity to hot or cold", "Bad breath", "Difficulty chewing"],
    specialties: { dentist: 3 },
    explanation: "Tooth or gum pain is usually best assessed by a dentist.",
  },
  {
    id: "anxiety",
    label: "Anxiety or stress",
    keywords: [
      "anxiety",
      "anxious",
      "panic",
      "panic attack",
      "stress",
      "stressed",
      "worry",
      "worried",
      "nervous",
      "overthinking",
      "racing thoughts",
      "on edge",
      "tense",
      "restless",
      "cannot relax",
      "can t relax",
    ],
    associated: ["Fast heartbeat", "Breathing difficulty", "Sleep problems", "Fatigue", "Difficulty concentrating", "Restlessness"],
    specialties: { psychiatrist: 3, general_physician: 1 },
    explanation: "Anxiety and stress can cause physical symptoms too. A qualified professional can help assess them.",
  },
  {
    id: "low_mood",
    label: "Low mood",
    keywords: [
      "depressed",
      "depression",
      "sad",
      "feeling sad",
      "unhappy",
      "low mood",
      "feeling low",
      "feeling down",
      "hopeless",
      "worthless",
      "no interest",
      "lost interest",
      "no motivation",
      "crying",
      "crying a lot",
      "empty inside",
    ],
    associated: ["Sleep problems", "Fatigue", "Loss of appetite", "Difficulty concentrating", "Restlessness"],
    specialties: { psychiatrist: 3, general_physician: 1 },
    explanation: "Low mood can have several causes and is best discussed with a qualified mental-health professional.",
  },
  {
    id: "emotional_distress",
    label: "Emotional distress",
    keywords: [
      "going through a lot",
      "going through something",
      "going through a hard time",
      "having a hard time",
      "hard time coping",
      "overwhelmed",
      "emotionally drained",
      "emotionally exhausted",
      "cannot cope",
      "can t cope",
      "cant cope",
      "not coping",
      "burnt out",
      "burnout",
      "grief",
      "grieving",
      "lost someone",
      "lost my father",
      "lost my mother",
      "lost my loved one",
      "passed away",
      "death in family",
      "lonely",
      "feel alone",
      "feeling alone",
      "heartbroken",
      "breakup",
      "broke up",
      "divorce",
      "abuse",
      "abused",
      "trauma",
      "ptsd",
      "lost my job",
      "job loss",
      "failed exam",
      "exam stress",
      "work pressure",
      "office pressure",
      "family pressure",
      "too much pressure",
    ],
    associated: [
      "Anxiety or stress",
      "Low mood",
      "Sleep problems",
      "Fatigue",
      "Difficulty concentrating",
    ],
    specialties: { psychiatrist: 3, general_physician: 1 },
    explanation: "Going through a hard time can affect sleep, energy and mood. Talking to a mental-health professional can help.",
  },
  {
    id: "sleep_problem",
    label: "Sleep problems",
    keywords: [
      "insomnia",
      "cannot sleep",
      "can t sleep",
      "cant sleep",
      "not sleeping",
      "no sleep",
      "sleepless",
      "trouble sleeping",
      "sleep problems",
      "poor sleep",
      "waking up at night",
      "wake up early",
      "sleep is broken",
    ],
    associated: ["Fatigue", "Anxiety or stress", "Low mood", "Difficulty concentrating", "Headache"],
    specialties: { psychiatrist: 2, general_physician: 1 },
    explanation: "Sleep changes can be linked to stress, mood, routine or other health conditions.",
  },
  {
    id: "urinary",
    label: "Urinary symptoms",
    keywords: [
      "burning urination",
      "painful urination",
      "burning while peeing",
      "burning when peeing",
      "burning when i pee",
      "pain while peeing",
      "pain when peeing",
      "pain when i pee",
      "hurts when i pee",
      "urine infection",
      "urinary tract infection",
      "uti",
      "frequent urination",
      "peeing frequently",
      "peeing a lot",
      "frequent urge to pee",
      "blood in urine",
      "urine smells",
      "smelly urine",
      "urinary",
    ],
    associated: ["Stomach pain", "Fever", "Back pain", "Nausea"],
    specialties: { general_physician: 2 },
    explanation: "Urinary symptoms can be linked to infection or irritation and may need a urine test.",
  },
  {
    id: "womens_health",
    label: "Women's health concern",
    keywords: [
      "period pain",
      "period cramps",
      "cramps during periods",
      "missed period",
      "irregular periods",
      "heavy periods",
      "pregnancy",
      "pregnant",
      "positive pregnancy test",
      "pregnancy symptoms",
      "pcos",
      "pcod",
      "vaginal discharge",
      "white discharge",
      "breast lump",
      "lump in breast",
    ],
    associated: ["Stomach pain", "Back pain", "Fatigue", "Nausea", "Dizziness"],
    specialties: { gynecologist: 3 },
    explanation: "Period and pregnancy-related symptoms can have several causes and are best assessed by a gynecologist.",
  },
  {
    id: "blood_pressure",
    label: "Blood pressure concern",
    keywords: [
      "blood pressure",
      "blood pressure is high",
      "blood pressure is low",
      "high blood pressure",
      "low blood pressure",
      "high bp",
      "bp high",
      "bp is high",
      "low bp",
      "bp is low",
      "hypertension",
      "hypotension",
    ],
    associated: ["Headache", "Dizziness", "Chest discomfort", "Shortness of breath", "Blurred vision"],
    specialties: { cardiologist: 2, general_physician: 2 },
    explanation: "Blood pressure changes should be measured and reviewed by a qualified doctor.",
  },
  {
    id: "child_unwell",
    label: "Child unwell",
    keywords: [
      "child unwell",
      "child is sick",
      "baby is sick",
      "baby unwell",
      "my child",
      "my baby",
      "my son",
      "my daughter",
      "my kid",
      "infant",
      "toddler",
      "newborn",
      "not feeding",
      "poor feeding",
    ],
    associated: ["Fever", "Cough", "Runny nose", "Vomiting", "Diarrhea", "Rash", "Poor feeding", "Irritability"],
    specialties: { pediatrician: 4 },
    explanation: "For a child or baby, a pediatrician can assess the symptoms safely.",
  },
  {
    id: "injury",
    label: "Injury or wound",
    keywords: [
      "injury",
      "injured",
      "sprain",
      "sprained",
      "fracture",
      "broken bone",
      "wound",
      "cut",
      "gash",
      "fell down",
      "had a fall",
      "twisted ankle",
      "twisted my ankle",
      "twisted knee",
      "twisted my knee",
      "bruise",
      "bruising",
    ],
    associated: ["Swelling", "Bruising", "Difficulty moving", "Pain at the injury site", "Stiffness"],
    specialties: { orthopedic: 3, general_physician: 1 },
    explanation: "Injuries and wounds need a physical check when pain, swelling or difficulty moving is present.",
  },
  {
    id: "burns",
    label: "Burn",
    keywords: [
      "burn",
      "burned",
      "burnt",
      "scald",
      "scalded",
      "hot water spill",
      "chemical burn",
      "electrical burn",
      "sunburn",
    ],
    associated: ["Redness", "Blisters", "Swelling", "Pain", "Skin peeling"],
    specialties: { dermatologist: 2, general_physician: 2 },
    explanation: "Burns can worsen over time. Large, deep, chemical or electrical burns need urgent medical care.",
  },
  {
    id: "allergy",
    label: "Allergy",
    keywords: [
      "allergy",
      "allergic",
      "allergic reaction",
      "dust allergy",
      "food allergy",
      "seasonal allergy",
      "hay fever",
    ],
    associated: ["Sneezing", "Itching", "Rash", "Watery eyes", "Runny nose", "Swelling"],
    specialties: { general_physician: 2, dermatologist: 1 },
    explanation: "Allergies can affect the nose, skin, eyes or breathing. Swelling of the lips, tongue or throat needs emergency care.",
  },
  {
    id: "dehydration",
    label: "Dehydration",
    keywords: [
      "dehydration",
      "dehydrated",
      "very thirsty",
      "dry mouth",
      "dark urine",
      "not peeing",
      "dizzy when standing",
    ],
    associated: ["Dizziness", "Fatigue", "Dry mouth", "Dark urine", "Fast heartbeat"],
    specialties: { general_physician: 2 },
    explanation: "Dehydration can follow vomiting, diarrhea, fever or low fluid intake and may need medical advice.",
  },
];

const CHILD_CONTEXT = /\b(child|children|baby|infant|toddler|newborn|kid|kids|son|daughter)\b/;
const QUESTION_CONTEXT = /\b(what|why|could|might|does|is|are|should|can|how|tell me)\b/;

type EmergencyPattern = {
  label: string;
  pattern: RegExp;
};

const EMERGENCY_PATTERNS: readonly EmergencyPattern[] = [
  {
    label: "severe chest pain",
    pattern:
      /\b(severe|crushing|sudden|unbearable|heavy|worst)\b.*\b(chest pain|chest pressure|chest tightness|pain in chest)\b|\b(chest pain|chest pressure|chest tightness)\b.*\b(severe|crushing|sudden|unbearable|spreading)\b/,
  },
  {
    label: "chest pain with breathing difficulty",
    pattern:
      /\b(chest pain|chest pressure|chest tightness)\b.*\b(breathing difficulty|difficulty breathing|trouble breathing|shortness of breath|cannot breathe|can t breathe|breathless|gasping)\b|\b(breathing difficulty|difficulty breathing|trouble breathing|shortness of breath|cannot breathe|can t breathe|breathless)\b.*\b(chest pain|chest pressure|chest tightness)\b/,
  },
  {
    label: "significant breathing difficulty",
    pattern:
      /\b(severe|cannot|can t|unable to|struggling to|gasping|choking|at rest)\b.*\b(breathe|breathing|breath)\b|\b(severe shortness of breath|gasping for air|blue lips|choking)\b/,
  },
  {
    label: "stroke warning signs",
    pattern:
      /\b(face droop|face dropping|drooping face|slurred speech|difficulty speaking|cannot speak|sudden weakness|weakness on one side|numbness on one side|sudden confusion|sudden vision loss)\b/,
  },
  {
    label: "unconsciousness or seizure",
    pattern: /\b(unconscious|unresponsive|passed out|fainted|fainting|seizure|seizures|convulsion)\b/,
  },
  {
    label: "severe bleeding",
    pattern:
      /\b(severe bleeding|heavy bleeding|bleeding heavily|vomiting blood|blood in vomit|coughing blood|blood in stool|heavy vaginal bleeding)\b/,
  },
  {
    label: "severe allergic reaction",
    pattern: /\b(throat swelling|swollen throat|swollen lips|swollen tongue|face swelling|difficulty swallowing)\b/,
  },
  {
    label: "self-harm risk",
    pattern: /\b(suicide|suicidal|kill myself|ending my life|end my life|ending it all|self harm|hurt myself)\b/,
  },
];

const DURATION_FROM_TEXT: Array<{ re: RegExp; value: DurationValue }> = [
  { re: /\b(today|just now|since morning|this morning|few hours|few hours ago)\b/, value: "today" },
  { re: /\b(one|two|1|2)\s*(day|days)\b/, value: "1_2_days" },
  { re: /\b(three|four|five|six|seven|3|4|5|6|7)\s*(day|days)\b/, value: "3_7_days" },
  { re: /\b(one|two|three|four|1|2|3|4)\s*(week|weeks)\b/, value: "1_4_weeks" },
  { re: /\b(over a month|more than a month|months|month)\b/, value: "over_month" },
];

function tokensForMatch(text: string): string[] {
  return normalizeSearchText(text).split(" ").filter(Boolean);
}

function tokenMatchesKeyword(token: string, keywordToken: string): boolean {
  if (tokensSimilar(token, keywordToken)) return true;
  if (keywordToken.length >= 6 && token.startsWith(keywordToken)) return true;
  return (
    Math.min(token.length, keywordToken.length) >= 5 &&
    Math.abs(token.length - keywordToken.length) <= 1 &&
    levenshtein(token, keywordToken) <= 1
  );
}

function textHasKeyword(text: string, keyword: string): boolean {
  const normalizedText = normalizeSearchText(text);
  const normalizedKeyword = normalizeSearchText(keyword);
  if (!normalizedText || !normalizedKeyword) return false;
  if (` ${normalizedText} `.includes(` ${normalizedKeyword} `)) return true;
  const textTokens = tokensForMatch(normalizedText);
  const keywordTokens = normalizedKeyword.split(" ").filter(Boolean);
  if (keywordTokens.length === 0) return false;
  return keywordTokens.every((keywordToken) =>
    textTokens.some((textToken) => tokenMatchesKeyword(textToken, keywordToken)),
  );
}

function ruleForLabel(label: string): SymptomRule | undefined {
  const normalized = normalizeSearchText(label);
  return SYMPTOM_RULES.find((rule) => normalizeSearchText(rule.label) === normalized);
}

function isNegatedKeyword(normalizedText: string, keyword: string): boolean {
  const textTokens = normalizedText.split(" ").filter(Boolean);
  const keywordTokens = normalizeSearchText(keyword).split(" ").filter(Boolean);
  if (keywordTokens.length === 0) return false;
  for (let start = 0; start < textTokens.length; start += 1) {
    let cursor = start;
    let matched = true;
    for (const keywordToken of keywordTokens) {
      let found = -1;
      for (let index = cursor; index < textTokens.length; index += 1) {
        if (tokenMatchesKeyword(textTokens[index] ?? "", keywordToken)) {
          found = index;
          break;
        }
      }
      if (found === -1) {
        matched = false;
        break;
      }
      cursor = found + 1;
    }
    if (!matched) continue;
    const before = textTokens.slice(Math.max(0, start - 3), start);
    const immediate = before[before.length - 1] ?? "";
    if (["no", "without", "never", "not"].includes(immediate)) return true;
    const phrase = before.join(" ");
    const blocked = [
      "don t have",
      "do not have",
      "doesn t have",
      "does not have",
      "never had",
      "not having",
    ];
    if (blocked.some((entry) => phrase.endsWith(entry))) return true;
  }
  return false;
}

function findMatchedRules(text: string): SymptomRule[] {
  const matched: SymptomRule[] = [];
  const normalizedText = normalizeSearchText(text);
  for (const rule of SYMPTOM_RULES) {
    const hit = rule.keywords.some(
      (keyword) =>
        textHasKeyword(text, keyword) && !isNegatedKeyword(normalizedText, keyword),
    );
    if (hit) {
      matched.push(rule);
      continue;
    }
    if (rule.id === "child_unwell" && CHILD_CONTEXT.test(normalizedText)) {
      matched.push(rule);
    }
  }
  return matched;
}

function extractDuration(text: string): DurationValue | undefined {
  const normalized = normalizeSearchText(text);
  for (const entry of DURATION_FROM_TEXT) {
    if (entry.re.test(normalized)) return entry.value;
  }
  return undefined;
}

function extractSeverity(text: string): SeverityValue | undefined {
  const normalized = normalizeSearchText(text);
  if (/\b(severe|very bad|unbearable|intense|worst)\b/.test(normalized)) return "severe";
  if (/\b(moderate|medium|quite bad)\b/.test(normalized)) return "moderate";
  if (/\b(mild|slight|a little)\b/.test(normalized)) return "mild";
  return undefined;
}

function extractTrend(text: string): TrendValue | undefined {
  const normalized = normalizeSearchText(text);
  if (/\b(getting worse|worse|increasing|worsening)\b/.test(normalized)) return "worse";
  if (/\b(getting better|better|improving)\b/.test(normalized)) return "better";
  if (/\b(same|unchanged|about the same|not changing)\b/.test(normalized)) return "same";
  return undefined;
}

export type TriageInput = {
  text: string;
  latestMessage?: string;
  selectedSymptoms?: string[];
  customSymptoms?: string[];
  duration?: DurationValue;
  severity?: SeverityValue;
  trend?: TrendValue;
  hadBefore?: boolean;
};

export type TriageResult = {
  intent: "greeting" | "general_question" | "symptom" | "unclear" | "followup";
  urgency: "emergency" | "prompt" | "routine" | "self_care";
  emergency: boolean;
  emergencyReasons: string[];
  emergencyMessage: string | null;
  emergencyNumber: "112";
  recognized: boolean;
  matchedSymptoms: string[];
  checklist: string[];
  suggestedSpecialty: { key: SpecialtyKey; label: string } | null;
  possibleCauses: string[];
  caution: string;
  reply: string;
  duration: DurationValue | null;
  severity: SeverityValue | null;
  trend: TrendValue | null;
  hadBefore: boolean | null;
  readyForRecommendations: boolean;
  nextQuestion: string | null;
};

const CAUTION_TEXT =
  "This is general information, not a diagnosis. Lily is an AI assistant, not a doctor, and cannot rule out serious illness. A qualified doctor should evaluate your symptoms.";

function emergencyMessageFor(reasons: string[]): string {
  const reasonText = reasons.length > 0 ? ` You mentioned: ${reasons.join(", ")}.` : "";
  return `This may be a medical emergency.${reasonText} Call 112 now or go to the nearest emergency department immediately. Do not wait for an appointment. Lily is an AI assistant and cannot rule out an emergency.`;
}

function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

/**
 * Analyse the conversation context. Emergency red flags run before any
 * checklist, specialty suggestion or provider lookup.
 */
export function analyzeSymptoms(input: TriageInput): TriageResult {
  const selected = (input.selectedSymptoms ?? []).map((item) => item.trim()).filter(Boolean);
  const custom = (input.customSymptoms ?? []).map((item) => item.trim()).filter(Boolean);
  const combinedText = [input.text, ...selected, ...custom].filter(Boolean).join(" ").trim();
  const normalizedCombined = normalizeSearchText(combinedText);

  // Greeting detection: never treat a greeting as a symptom.
  const isGreeting = /^(hi|hello|hey|namaste|good morning|good afternoon|good evening|how are you|what s up|whats up|hello lily|hi lily|hey lily)\b/.test(
    normalizedCombined,
  );
  if (isGreeting) {
    const name = "Lily";
    let reply: string;
    if (/^how are you/.test(normalizedCombined)) {
      reply = "I'm doing well, thank you for asking! 😊 How are you feeling today? Is there anything I can help you with?";
    } else {
      reply = `Hello! 😊 I'm ${name}, your LifeLink AI health assistant. How are you doing today? You can ask me health-related questions, tell me how you're feeling, share your medical reports, or ask me to help you find a suitable doctor.`;
    }
    return {
      intent: "greeting",
      urgency: "self_care",
      emergency: false,
      emergencyReasons: [],
      emergencyMessage: null,
      emergencyNumber: "112",
      recognized: false,
      matchedSymptoms: [],
      checklist: [],
      suggestedSpecialty: null,
      possibleCauses: [],
      caution: CAUTION_TEXT,
      reply,
      duration: null,
      severity: null,
      trend: null,
      hadBefore: null,
      readyForRecommendations: false,
      nextQuestion: null,
    };
  }

  const emergencyReasons = EMERGENCY_PATTERNS.filter((entry) =>
    entry.pattern.test(normalizedCombined),
  ).map((entry) => entry.label);

  const matchedRules = findMatchedRules(input.text);
  for (const label of [...selected, ...custom]) {
    const rule = ruleForLabel(label);
    if (rule) {
      if (!matchedRules.some((existing) => existing.id === rule.id)) matchedRules.push(rule);
    } else {
      // A custom symptom may still be a known symptom phrase ("knee pain").
      const fromText = findMatchedRules(label);
      for (const rule of fromText) {
        if (!matchedRules.some((existing) => existing.id === rule.id)) matchedRules.push(rule);
      }
    }
  }

  const duration = input.duration ?? extractDuration(input.text);
  const severity = input.severity ?? extractSeverity(input.text);
  const trend = input.trend ?? extractTrend(input.text);
  const hadBefore = typeof input.hadBefore === "boolean" ? input.hadBefore : undefined;

  const severeReported =
    severity === "severe" || /\b(severe|very bad|unbearable|crushing)\b/.test(normalizedCombined);
  if (severeReported) {
    if (matchedRules.some((rule) => rule.id === "chest_pain")) {
      emergencyReasons.push("severe chest pain");
    }
    if (matchedRules.some((rule) => rule.id === "breathing_difficulty")) {
      emergencyReasons.push("significant breathing difficulty");
    }
  }
  // A stiff neck together with fever needs urgent assessment.
  if (
    (matchedRules.some((rule) => rule.id === "fever") && /\bstiff neck\b|\bneck stiffness\b/.test(normalizedCombined)) ||
    (matchedRules.some((rule) => rule.id === "neck_pain") && matchedRules.some((rule) => rule.id === "fever"))
  ) {
    emergencyReasons.push("fever with neck stiffness");
  }

  const uniqueReasons = unique(emergencyReasons);
  if (uniqueReasons.length > 0) {
    const emergencyMessage = emergencyMessageFor(uniqueReasons);
    return {
      intent: "symptom",
      urgency: "emergency",
      emergency: true,
      emergencyReasons: uniqueReasons,
      emergencyMessage,
      emergencyNumber: "112",
      recognized: true,
      matchedSymptoms: matchedRules.map((rule) => rule.label),
      checklist: [],
      suggestedSpecialty: null,
      possibleCauses: [],
      caution: CAUTION_TEXT,
      reply: emergencyMessage,
      duration: duration ?? null,
      severity: severity ?? null,
      trend: trend ?? null,
      hadBefore: hadBefore ?? null,
      readyForRecommendations: false,
      nextQuestion: null,
    };
  }

  const matchedLabels = unique([
    ...matchedRules.map((rule) => rule.label),
    ...selected.filter((label) => !ruleForLabel(label)),
    ...custom,
  ]);
  const recognized = matchedLabels.length > 0 || matchedRules.length > 0;

  // Build a relevant checklist from the associated symptoms of matched rules.
  const checklist = unique(
    matchedRules.flatMap((rule) => rule.associated).filter((label) => !matchedLabels.includes(label)),
  ).slice(0, 12);
  const checklistWithSelected = unique([...selected, ...checklist]);

  // Specialty scoring: transparent weights per symptom, no diagnosis claim.
  const scores = new Map<SpecialtyKey, number>();
  for (const rule of matchedRules) {
    for (const [key, weight] of Object.entries(rule.specialties)) {
      const specialty = key as SpecialtyKey;
      scores.set(specialty, (scores.get(specialty) ?? 0) + (weight ?? 0));
    }
  }
  const childContext = CHILD_CONTEXT.test(normalizedCombined);
  if (childContext) {
    scores.set("pediatrician", (scores.get("pediatrician") ?? 0) + 4);
  }
  for (const label of [...selected, ...custom]) {
    const specialty = matchSpecialtyFromText(label);
    if (specialty) {
      scores.set(specialty.key, (scores.get(specialty.key) ?? 0) + 1);
    }
  }

  let suggestedSpecialty: TriageResult["suggestedSpecialty"] = null;
  if (recognized) {
    let bestKey: SpecialtyKey = "general_physician";
    let bestScore = -1;
    for (const category of DOCTOR_CATEGORIES) {
      const score = scores.get(category.key) ?? 0;
      if (score > bestScore) {
        bestScore = score;
        bestKey = category.key;
      }
    }
    if (bestScore <= 0) {
      bestKey = childContext ? "pediatrician" : "general_physician";
    }
    const category = categoryForSpecialty(bestKey);
    suggestedSpecialty = { key: category.key, label: category.label };
  }

  const possibleCauses = unique(matchedRules.map((rule) => rule.explanation)).slice(0, 3);
  const readyForRecommendations = Boolean(recognized && duration && severity && trend);

  let nextQuestion: string | null = null;
  if (!recognized) {
    nextQuestion = "Could you describe the symptom that is bothering you, and when it started?";
  } else if (!duration) {
    nextQuestion = "When did your symptoms begin?";
  } else if (!severity) {
    nextQuestion = "How severe are your symptoms?";
  } else if (!trend) {
    nextQuestion = "Are your symptoms getting better or worse?";
  } else if (hadBefore === undefined) {
    nextQuestion = "Have you experienced these symptoms before?";
  }

  const latest = input.latestMessage ?? "";
  const normalizedLatest = normalizeSearchText(latest);
  const isQuestion = QUESTION_CONTEXT.test(normalizedLatest);
  let reply: string;
  let intent: TriageResult["intent"] = recognized ? "symptom" : "unclear";
  if (!recognized) {
    const isGenQuestion = /\b(what|how|why|when|who|which|can you|do you)\b/.test(normalizedCombined);
    if (isGenQuestion) {
      intent = "general_question";
      reply = "I'm Lily, your LifeLink AI health assistant. I can help with health questions, symptom understanding, medical report explanations and finding verified doctors. Could you tell me more about what you'd like to know?";
    } else {
      intent = "unclear";
      reply = "I'm not sure I understood that yet. Could you rephrase, or tell me how you're feeling in your own words? I can help with symptoms, health questions, reports and finding a doctor.";
    }
  } else if (readyForRecommendations) {
    reply = `Thank you for sharing these details. Based on the symptoms you described, a ${suggestedSpecialty?.label ?? "General Physician"} may be a suitable starting point. This is a navigation suggestion, not a diagnosis. I can show verified LifeLink doctors and hospitals for this specialty below.`;
    if (isQuestion) {
      reply = `I can’t diagnose you, but symptoms like these can have more than one possible cause. ${possibleCauses[0] ?? "A qualified doctor can assess them properly."} A ${suggestedSpecialty?.label ?? "General Physician"} may be a suitable starting point.`;
    }
  } else if (isQuestion && possibleCauses.length > 0) {
    reply = `I can’t diagnose you, but here is a cautious general view: ${possibleCauses.join(" ")} Selecting any related symptoms and sharing a little more will help me suggest a suitable specialty.`;
  } else {
    reply = "Sorry you’re not feeling well. Let’s understand what you’re experiencing. I’ve noted the symptoms I could identify — please select any related symptoms that apply and add anything I missed.";
  }

  const urgency: TriageResult["urgency"] =
    severity === "severe" || trend === "worse"
      ? "prompt"
      : readyForRecommendations
        ? "routine"
        : "self_care";

  return {
    intent,
    urgency,
    emergency: false,
    emergencyReasons: [],
    emergencyMessage: null,
    emergencyNumber: "112",
    recognized,
    matchedSymptoms: matchedLabels,
    checklist: checklistWithSelected,
    suggestedSpecialty,
    possibleCauses,
    caution: CAUTION_TEXT,
    reply,
    duration: duration ?? null,
    severity: severity ?? null,
    trend: trend ?? null,
    hadBefore: hadBefore ?? null,
    readyForRecommendations,
    nextQuestion,
  };
}

/**
 * Classify what the search bar contains before provider lookup. Provider
 * lookup can still refine an ambiguous query using real database records.
 */
export function classifyAppointmentQuery(raw: string): {
  intent: "empty" | "hospital" | "doctor" | "specialty" | "symptom" | "ambiguous";
  specialtyKey: SpecialtyKey | null;
  hasEmergency: boolean;
} {
  const normalized = normalizeSearchText(raw);
  if (!normalized) return { intent: "empty", specialtyKey: null, hasEmergency: false };

  const emergency = EMERGENCY_PATTERNS.some((entry) => entry.pattern.test(normalized));
  if (emergency) return { intent: "symptom", specialtyKey: null, hasEmergency: true };

  const specialty = matchSpecialtyFromText(raw);
  if (specialty) return { intent: "specialty", specialtyKey: specialty.key, hasEmergency: false };

  const tokens = normalized.split(" ");
  const doctorIndicator = /^(dr|doctor|doc)\b/.test(normalized);
  const hospitalIndicator =
    /\b(hospital|hospitals|clinic|medical center|medical centre|nursing home|healthcare)\b/.test(
      normalized,
    );

  // Symptom wording wins over a bare "doctor" phrase such as "I need a doctor".
  const triage = analyzeSymptoms({ text: raw });
  if (triage.recognized) return { intent: "symptom", specialtyKey: null, hasEmergency: false };

  if (doctorIndicator) return { intent: "doctor", specialtyKey: null, hasEmergency: false };
  if (hospitalIndicator) return { intent: "hospital", specialtyKey: null, hasEmergency: false };

  if (tokens.length === 1 && /^[a-z]{2,}$/.test(tokens[0] ?? "")) {
    return { intent: "ambiguous", specialtyKey: null, hasEmergency: false };
  }
  return { intent: "ambiguous", specialtyKey: null, hasEmergency: false };
}
