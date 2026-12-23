import { describe, expect, test } from "bun:test";
import {
  matchSpecialtyFromText,
  fuzzyTextScore,
  stripDoctorTitle,
} from "../src/lib/appointmentDiscovery";
import { analyzeSymptoms, classifyAppointmentQuery } from "../src/convex/lib/symptomTriage";

describe("appointment search interpretation", () => {
  test("recognises hospital, doctor, specialty and symptom queries", () => {
    expect(classifyAppointmentQuery("Apollo Hospital").intent).toBe("hospital");
    expect(classifyAppointmentQuery("Dr. Kumar").intent).toBe("doctor");
    expect(classifyAppointmentQuery("Cardiologist").intent).toBe("specialty");
    expect(classifyAppointmentQuery("Skin specialist").intent).toBe("specialty");
    expect(classifyAppointmentQuery("Fever and headache").intent).toBe("symptom");
    expect(classifyAppointmentQuery("My stomach hurts").intent).toBe("symptom");
    expect(classifyAppointmentQuery("I have been coughing for five days").intent).toBe("symptom");
    expect(classifyAppointmentQuery("I feel dizzy and tired").intent).toBe("symptom");
    expect(classifyAppointmentQuery("My back hurts").intent).toBe("symptom");
    expect(classifyAppointmentQuery("I have a skin rash").intent).toBe("symptom");
    expect(classifyAppointmentQuery("Knee pain").intent).toBe("symptom");
  });

  test("maps common names and spelling variants to specialties", () => {
    expect(matchSpecialtyFromText("Skin specialist")?.key).toBe("dermatologist");
    expect(matchSpecialtyFromText("carddiologist")?.key).toBe("cardiologist");
    expect(matchSpecialtyFromText("orthopaedic")?.key).toBe("orthopedic");
    expect(matchSpecialtyFromText("ENT")?.key).toBe("ent_specialist");
    expect(matchSpecialtyFromText("child specialist")?.key).toBe("pediatrician");
    expect(matchSpecialtyFromText("eye doctor")?.key).toBe("ophthalmologist");
    expect(matchSpecialtyFromText("mental health doctor")?.key).toBe("psychiatrist");
    expect(matchSpecialtyFromText("chest specialist")?.key).toBe("pulmonologist");
    expect(matchSpecialtyFromText("women's doctor")?.key).toBe("gynecologist");
  });

  test("fuzzy text scoring tolerates spelling variations", () => {
    expect(fuzzyTextScore("Apllo", "Apollo City Hospital")).toBeGreaterThanOrEqual(0.5);
    expect(fuzzyTextScore("Kumr", "Dr. Arjun Kumar")).toBeGreaterThanOrEqual(0.5);
    expect(fuzzyTextScore("Meera", "Dr. Meera Rao")).toBeGreaterThanOrEqual(0.5);
    expect(fuzzyTextScore("zzzz", "Apollo City Hospital")).toBe(0);
    expect(stripDoctorTitle("Dr. Kumar")).toBe("kumar");
  });

  test("ambiguous one-word input is not forced into AI mode", () => {
    const result = classifyAppointmentQuery("Kumar");
    expect(result.intent).toBe("ambiguous");
    expect(result.hasEmergency).toBe(false);
  });
});

describe("Lily symptom understanding", () => {
  test("builds a relevant checklist and a navigation specialty", () => {
    const result = analyzeSymptoms({ text: "I have fever and headache" });
    expect(result.emergency).toBe(false);
    expect(result.recognized).toBe(true);
    expect(result.matchedSymptoms).toEqual(expect.arrayContaining(["Fever", "Headache"]));
    expect(result.checklist).toEqual(
      expect.arrayContaining([
        "Body pain",
        "Chills",
        "Fatigue",
        "Nausea",
        "Loss of appetite",
        "Sore throat",
        "Cough",
        "Dizziness",
      ]),
    );
    expect(result.suggestedSpecialty?.key).toBe("general_physician");
    expect(result.readyForRecommendations).toBe(false);
    expect(result.possibleCauses.length).toBeGreaterThan(0);
    expect(result.reply).not.toMatch(/\b\d+\s?mg\b|prescrib/i);
  });

  test("supports multiple selected symptoms, custom symptoms and follow-up context", () => {
    const result = analyzeSymptoms({
      text: "I have a skin rash",
      selectedSymptoms: ["Itching", "Fever"],
      customSymptoms: ["Swelling near the ankle"],
      duration: "3_7_days",
      severity: "moderate",
      trend: "worse",
      hadBefore: false,
    });
    expect(result.recognized).toBe(true);
    expect(result.matchedSymptoms).toEqual(expect.arrayContaining(["Rash", "Itching", "Fever"]));
    expect(result.checklist).toEqual(expect.arrayContaining(["Itching", "Redness", "Swelling"]));
    expect(result.duration).toBe("3_7_days");
    expect(result.severity).toBe("moderate");
    expect(result.trend).toBe("worse");
    expect(result.hadBefore).toBe(false);
    expect(result.readyForRecommendations).toBe(true);
    expect(result.suggestedSpecialty?.key).toBe("dermatologist");
  });

  test("maps specific symptom groups to the expected specialty", () => {
    expect(analyzeSymptoms({ text: "My knee hurts" }).suggestedSpecialty?.key).toBe("orthopedic");
    expect(analyzeSymptoms({ text: "My back hurts" }).suggestedSpecialty?.key).toBe("orthopedic");
    expect(analyzeSymptoms({ text: "I have chest discomfort and palpitations" }).suggestedSpecialty?.key).toBe(
      "cardiologist",
    );
    expect(analyzeSymptoms({ text: "My child has fever" }).suggestedSpecialty?.key).toBe(
      "pediatrician",
    );
    expect(analyzeSymptoms({ text: "My ear hurts and I hear ringing" }).suggestedSpecialty?.key).toBe(
      "ent_specialist",
    );
    expect(analyzeSymptoms({ text: "My tooth hurts" }).suggestedSpecialty?.key).toBe("dentist");
    expect(analyzeSymptoms({ text: "My eye is red and itchy" }).suggestedSpecialty?.key).toBe(
      "ophthalmologist",
    );
    expect(analyzeSymptoms({ text: "I feel anxious and cannot sleep" }).suggestedSpecialty?.key).toBe(
      "psychiatrist",
    );
    expect(analyzeSymptoms({ text: "I am wheezing and coughing" }).suggestedSpecialty?.key).toBe(
      "pulmonologist",
    );
    expect(analyzeSymptoms({ text: "Missed period and stomach cramps" }).suggestedSpecialty?.key).toBe(
      "gynecologist",
    );
    expect(analyzeSymptoms({ text: "Tingling and numbness in my hands" }).suggestedSpecialty?.key).toBe(
      "neurologist",
    );
  });

  test("emergency signs trigger immediate 112 guidance without a checklist", () => {
    const result = analyzeSymptoms({ text: "Chest pain and breathing difficulty" });
    expect(result.emergency).toBe(true);
    expect(result.emergencyNumber).toBe("112");
    expect(result.emergencyMessage).toContain("112");
    expect(result.checklist).toEqual([]);
    expect(result.suggestedSpecialty).toBeNull();
    expect(result.readyForRecommendations).toBe(false);
    expect(result.nextQuestion).toBeNull();
  });

  test("severe chest pain and stroke warning signs are emergencies", () => {
    expect(analyzeSymptoms({ text: "I have severe chest pain" }).emergency).toBe(true);
    expect(analyzeSymptoms({ text: "Sudden slurred speech and weakness on one side" }).emergency).toBe(
      true,
    );
    expect(analyzeSymptoms({ text: "I am vomiting blood" }).emergency).toBe(true);
    expect(analyzeSymptoms({ text: "I feel like ending my life" }).emergency).toBe(true);
    expect(
      analyzeSymptoms({
        text: "I have chest pain",
        selectedSymptoms: ["Chest pain"],
        severity: "severe",
      }).emergency,
    ).toBe(true);
  });

  test("allows a member to correct a symptom with a negation", () => {
    const result = analyzeSymptoms({ text: "I have fever and no cough" });
    expect(result.matchedSymptoms).toContain("Fever");
    expect(result.matchedSymptoms).not.toContain("Cough");
  });

  test("unrecognised symptom text returns a safe fallback question", () => {
    const result = analyzeSymptoms({ text: "something is not right" });
    expect(result.recognized).toBe(false);
    expect(result.suggestedSpecialty).toBeNull();
    expect(result.readyForRecommendations).toBe(false);
    expect(result.reply.toLowerCase()).toContain("couldn’t identify");
    expect(result.nextQuestion?.toLowerCase()).toContain("describe");
  });
});
