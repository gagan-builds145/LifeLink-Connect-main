import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import { addDaysYmd, istToday } from "../src/convex/lib/appointmentProviders";

/**
 * Appointment discovery, Lily triage and member doctor booking.
 *
 * These tests use real organization, doctor, schedule and appointment tables
 * through convex-test. They verify verification filtering, search, Lily
 * emergency handling, provider recommendations, ownership isolation and slot
 * validation.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./appointmentDiscovery.ts": () => import("../src/convex/appointmentDiscovery"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./lib/symptomTriage.ts": () => import("../src/convex/lib/symptomTriage"),
  "./lib/appointmentProviders.ts": () => import("../src/convex/lib/appointmentProviders"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const TODAY = istToday();
const TOMORROW = addDaysYmd(TODAY, 1);
const DAY_AFTER = addDaysYmd(TODAY, 2);

async function seedMember(t: TestApp, key: string, city = "Pune") {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: `Member ${key}`,
      email: `${key}@appointments.test`,
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city,
      profileCompleted: true,
      createdAt: NOW,
    });
    const donorId = `LL-D-${key.toUpperCase()}`;
    await ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName: `Member ${key}`,
      bloodGroup: "O+",
      dateOfBirth: "1992-05-10",
      phone: "+919876543210",
      email: `${key}@appointments.test`,
      address: "12 Test Road",
      city,
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { userId, donorId };
  });
}

async function seedHospital(
  t: TestApp,
  name: string,
  orgId: string,
  options: { status?: "verified" | "pending"; city?: string; area?: string; departments?: string[]; listed?: boolean } = {},
) {
  return await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      orgId,
      type: "hospital",
      name,
      contactPerson: "Hospital Admin",
      phone: "+911234567890",
      email: `${orgId.toLowerCase()}@appointments.test`,
      address: "1 Hospital Road",
      city: options.city ?? "Pune",
      area: options.area ?? "Kothrud",
      status: options.status ?? "verified",
      departments: options.departments ?? [],
      createdAt: NOW,
      updatedAt: NOW,
    });
    if (options.listed === false) {
      await ctx.db.insert("hospitalPublicSettings", {
        organizationId,
        listed: false,
        showBeds: true,
        showDoctors: true,
        showPhone: true,
        showAddress: true,
        updatedAt: NOW,
      });
    }
    return organizationId;
  });
}

async function seedDoctor(
  t: TestApp,
  hospital: { organizationId: Awaited<ReturnType<typeof seedHospital>>; name: string },
  key: string,
  fullName: string,
  options: {
    specialty?: string;
    qualification?: string;
    verificationStatus?: "approved" | "pending" | "rejected";
    publicVisible?: boolean;
    active?: boolean;
    doctorId?: string;
  } = {},
) {
  return await t.run(async (ctx) => {
    const doctorUserId = await ctx.db.insert("users", {
      name: fullName,
      email: `doctor-${key}@appointments.test`,
      role: "doctor",
      roles: ["doctor"],
      phone: "+919800000000",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const doctorProfileId = await ctx.db.insert("doctorProfiles", {
      userId: doctorUserId,
      doctorId: options.doctorId ?? `DOC-${key.toUpperCase()}`,
      hospitalOrgId: hospital.organizationId,
      hospitalName: hospital.name,
      donorId: `LL-D-DOC-${key.toUpperCase()}`,
      fullName,
      email: `doctor-${key}@appointments.test`,
      active: options.active ?? true,
      staffRole: "doctor",
      publicVisible: options.publicVisible ?? true,
      specialty: options.specialty,
      qualification: options.qualification,
      verificationStatus: options.verificationStatus ?? "approved",
      createdAt: NOW,
    });
    return { doctorProfileId, doctorUserId };
  });
}

async function seedSchedule(
  t: TestApp,
  hospitalId: Awaited<ReturnType<typeof seedHospital>>,
  doctor: { doctorProfileId: Awaited<ReturnType<typeof seedDoctor>>["doctorProfileId"] },
  doctorName: string,
  options: { date?: string; startTime?: string; endTime?: string; slotMinutes?: number } = {},
) {
  const staff = await t.run(async (ctx) => {
    const user = await ctx.db.insert("users", {
      name: "Reception Staff",
      email: `reception-${Math.random().toString(36).slice(2, 8)}@appointments.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId: hospitalId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const doctorProfile = await ctx.db.get(doctor.doctorProfileId);
    await ctx.db.insert("doctorSchedules", {
      organizationId: hospitalId,
      doctorProfileId: doctor.doctorProfileId,
      doctorId: doctorProfile?.doctorId ?? "DOC",
      doctorName,
      date: options.date ?? TOMORROW,
      startTime: options.startTime ?? "09:00",
      endTime: options.endTime ?? "10:00",
      slotMinutes: options.slotMinutes ?? 30,
      updatedByUserId: user,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { staffId: user };
  });
  return staff;
}

async function seedHospitalWithDoctor(
  t: TestApp,
  options: {
    hospitalName?: string;
    orgId?: string;
    hospitalStatus?: "verified" | "pending";
    listed?: boolean;
    doctorName: string;
    specialty: string;
    qualification?: string;
    doctorStatus?: "approved" | "pending" | "rejected";
    publicVisible?: boolean;
    active?: boolean;
    schedule?: boolean;
    scheduleDate?: string;
    startTime?: string;
    endTime?: string;
    slotMinutes?: number;
  },
) {
  const hospitalId = await seedHospital(
    t,
    options.hospitalName ?? "Apollo City Hospital",
    options.orgId ?? `ORG-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    {
      status: options.hospitalStatus ?? "verified",
      listed: options.listed,
    },
  );
  const doctor = await seedDoctor(
    t,
    { organizationId: hospitalId, name: options.hospitalName ?? "Apollo City Hospital" },
    Math.random().toString(36).slice(2, 8),
    options.doctorName,
    {
      specialty: options.specialty,
      qualification: options.qualification,
      verificationStatus: options.doctorStatus ?? "approved",
      publicVisible: options.publicVisible,
      active: options.active,
    },
  );
  if (options.schedule !== false) {
    await seedSchedule(t, hospitalId, doctor, options.doctorName, {
      date: options.scheduleDate ?? TOMORROW,
      startTime: options.startTime,
      endTime: options.endTime,
      slotMinutes: options.slotMinutes,
    });
  }
  return { hospitalId, ...doctor };
}

describe("appointment search and provider verification", () => {
  test("searches real verified hospitals, doctors and specialties with spelling variations", async () => {
    const t = convexTest(schema, modules);
    const member = await seedMember(t, "search");
    const asMember = t.withIdentity({ subject: member.userId });

    const cardio = await seedHospitalWithDoctor(t, {
      hospitalName: "Apollo City Hospital",
      orgId: "ORG-APOLLO",
      doctorName: "Dr. Meera Rao",
      specialty: "Cardiologist",
      qualification: "MBBS, MD (Cardiology)",
    });
    await seedDoctor(
      t,
      { organizationId: cardio.hospitalId, name: "Apollo City Hospital" },
      "kumar",
      "Dr. Arjun Kumar",
      { specialty: "Dermatologist", qualification: "MBBS, MD (Dermatology)" },
    );

    // A second verified hospital and an unverified hospital are seeded to check filtering.
    await seedHospitalWithDoctor(t, {
      hospitalName: "Sunrise Multispeciality",
      orgId: "ORG-SUNRISE",
      doctorName: "Dr. Nisha Shah",
      specialty: "General Physician",
      qualification: "MBBS",
    });
    await seedHospitalWithDoctor(t, {
      hospitalName: "Unverified Care Clinic",
      orgId: "ORG-PENDING",
      hospitalStatus: "pending",
      doctorName: "Dr. Pending Person",
      specialty: "Cardiologist",
    });
    // Pending and hidden doctors at the verified hospital must not appear.
    await seedDoctor(
      t,
      { organizationId: cardio.hospitalId, name: "Apollo City Hospital" },
      "pending",
      "Dr. Pending Doc",
      { specialty: "Cardiologist", verificationStatus: "pending" },
    );
    await seedDoctor(
      t,
      { organizationId: cardio.hospitalId, name: "Apollo City Hospital" },
      "hidden",
      "Dr. Hidden Doc",
      { specialty: "Cardiologist", publicVisible: false },
    );
    // A hidden verified hospital must not appear in hospital search.
    const hiddenHospital = await seedHospital(t, "Hidden Hill Hospital", "ORG-HIDDEN", {
      listed: false,
    });
    await seedDoctor(
      t,
      { organizationId: hiddenHospital, name: "Hidden Hill Hospital" },
      "hidden-hosp-doc",
      "Dr. Hidden Hospital Doc",
      { specialty: "Cardiologist" },
    );

    // Hospital name search with a typo.
    const hospitalSearch = await asMember.query(api.appointmentDiscovery.search, {
      query: "Apllo Hospital",
    });
    expect(hospitalSearch.intent).toBe("hospital");
    expect(hospitalSearch.hospitals.map((row) => row.name)).toEqual(["Apollo City Hospital"]);
    const apollo = hospitalSearch.hospitals[0]!;
    expect(apollo.verificationStatus).toBe("verified");
    expect(apollo.doctors.map((doc) => doc.fullName)).toEqual(
      expect.arrayContaining(["Dr. Meera Rao", "Dr. Arjun Kumar"]),
    );
    expect(apollo.doctors.map((doc) => doc.fullName)).not.toContain("Dr. Pending Doc");
    expect(apollo.doctors.map((doc) => doc.fullName)).not.toContain("Dr. Hidden Doc");
    expect(apollo.doctors.map((doc) => doc.fullName)).not.toContain("Dr. Pending Person");
    expect(apollo.specialties).toEqual(expect.arrayContaining(["Cardiologist", "Dermatologist"]));
    expect(apollo.totalAvailableSlots).toBe(2);
    expect(apollo.nextAvailableDate).toBe(TOMORROW);

    // Doctor name search with a typo and a title.
    const doctorSearch = await asMember.query(api.appointmentDiscovery.search, {
      query: "Dr. Kumr",
    });
    expect(doctorSearch.intent).toBe("doctor");
    expect(doctorSearch.doctors.length).toBeGreaterThan(0);
    expect(doctorSearch.doctors.every((doc) => doc.fullName === "Dr. Arjun Kumar")).toBe(true);
    expect(doctorSearch.doctors[0]!.qualification).toBe("MBBS, MD (Dermatology)");
    expect(doctorSearch.doctors[0]!.registrationStatus).toBe("verified");
    expect(doctorSearch.doctors[0]!.hospitalVerificationStatus).toBe("verified");
    expect(doctorSearch.doctors[0]!.hospitalName).toBe("Apollo City Hospital");
    expect(doctorSearch.doctors[0]!.fee).toBeNull();
    expect(doctorSearch.doctors[0]!.availableDates).toEqual([]);
    expect(doctorSearch.doctors[0]!.totalAvailableSlots).toBe(0);

    // Specialty search via a common synonym.
    const specialtySearch = await asMember.query(api.appointmentDiscovery.search, {
      query: "Skin specialist",
    });
    expect(specialtySearch.intent).toBe("specialty");
    expect(specialtySearch.specialty?.key).toBe("dermatologist");
    expect(specialtySearch.doctors.every((doc) => doc.specialty === "Dermatologist")).toBe(true);
    expect(specialtySearch.doctors.every((doc) => doc.fullName !== "Dr. Pending Doc")).toBe(true);
    expect(specialtySearch.hospitals.map((row) => row.name)).toEqual(["Apollo City Hospital"]);

    // A hospital query must not match a hospital that requested delisting.
    expect(JSON.stringify(hospitalSearch)).not.toContain("Hidden Hill Hospital");
    expect(JSON.stringify(specialtySearch)).not.toContain("Hidden Hill Hospital");

    // A single-word ambiguous query is resolved through real doctor records.
    const surname = await asMember.query(api.appointmentDiscovery.search, { query: "Kumar" });
    expect(surname.intent).toBe("doctor");
    expect(surname.doctors.length).toBeGreaterThan(0);

    // Unknown input asks the member what they meant instead of opening Lily.
    const unclear = await asMember.query(api.appointmentDiscovery.search, { query: "Zzzqq" });
    expect(unclear.intent).toBe("ambiguous");
    expect(unclear.doctors).toEqual([]);
    expect(unclear.hospitals).toEqual([]);
    expect(unclear.prompt).toContain("doctor or hospital");

    // No verified provider for a specialty returns a clear no-results message.
    const none = await asMember.query(api.appointmentDiscovery.search, { query: "Dentist" });
    expect(none.intent).toBe("specialty");
    expect(none.doctors).toEqual([]);
    expect(none.hospitals).toEqual([]);
    expect(none.message).toContain("No verified Dentist");
  });

  test("returns symptom intent and emergency flag without returning providers", async () => {
    const t = convexTest(schema, modules);
    const member = await seedMember(t, "intent");
    const asMember = t.withIdentity({ subject: member.userId });
    await seedHospitalWithDoctor(t, {
      doctorName: "Dr. Meera Rao",
      specialty: "Cardiologist",
    });

    const symptoms = await asMember.query(api.appointmentDiscovery.search, {
      query: "I have fever and headache",
    });
    expect(symptoms.intent).toBe("symptom");
    expect(symptoms.emergency).toBe(false);
    expect(symptoms.doctors).toEqual([]);

    const emergency = await asMember.query(api.appointmentDiscovery.search, {
      query: "Chest pain and breathing difficulty",
    });
    expect(emergency.intent).toBe("symptom");
    expect(emergency.emergency).toBe(true);

    const ambiguousDoctorMode = await asMember.query(api.appointmentDiscovery.search, {
      query: "Unknownname",
      mode: "doctor",
    });
    expect(ambiguousDoctorMode.intent).toBe("doctor");
    expect(ambiguousDoctorMode.message).toContain("No verified doctor");
  });
});

describe("Lily symptom analysis and recommendations", () => {
  test("builds checklist, maps specialty, and recommends only verified available doctors", async () => {
    const t = convexTest(schema, modules);
    const member = await seedMember(t, "lily");
    const asMember = t.withIdentity({ subject: member.userId });

    const apollo = await seedHospitalWithDoctor(t, {
      hospitalName: "Apollo City Hospital",
      orgId: "ORG-APOLLO",
      doctorName: "Dr. Nisha Shah",
      specialty: "General Physician",
      qualification: "MBBS, MD (General Medicine)",
      scheduleDate: TOMORROW,
    });
    const pendingGp = await seedDoctor(
      t,
      { organizationId: apollo.hospitalId, name: "Apollo City Hospital" },
      "pending-gp",
      "Dr. Pending GP",
      { specialty: "General Physician", verificationStatus: "pending" },
    );
    await seedSchedule(t, apollo.hospitalId, pendingGp, "Dr. Pending GP");
    await seedHospitalWithDoctor(t, {
      hospitalName: "Sunrise Multispeciality",
      orgId: "ORG-SUNRISE",
      doctorName: "Dr. Meera Rao",
      specialty: "Cardiologist",
      scheduleDate: DAY_AFTER,
    });
    // A general physician at an unverified hospital must not be recommended.
    await seedHospitalWithDoctor(t, {
      hospitalName: "Pending Hospital",
      orgId: "ORG-PENDING-GP",
      hospitalStatus: "pending",
      doctorName: "Dr. Unverified GP",
      specialty: "General Physician",
    });

    const initial = await asMember.query(api.appointmentDiscovery.analyze, {
      text: "I have fever and headache",
      latestMessage: "I have fever and headache",
    });
    expect(initial.emergency).toBe(false);
    expect(initial.recognized).toBe(true);
    expect(initial.checklist).toEqual(
      expect.arrayContaining(["Body pain", "Chills", "Fatigue", "Nausea", "Cough", "Dizziness"]),
    );
    expect(initial.suggestedSpecialty?.key).toBe("general_physician");
    expect(initial.readyForRecommendations).toBe(false);
    expect(initial.doctors).toEqual([]);
    expect(initial.hospitals).toEqual([]);
    expect(initial.nextQuestion).toContain("When did");

    const withFollowUp = await asMember.query(api.appointmentDiscovery.analyze, {
      text: "I have fever and headache",
      latestMessage: "I have fever and headache",
      selectedSymptoms: ["Body pain"],
      duration: "3_7_days",
      severity: "moderate",
      trend: "same",
      hadBefore: false,
    });
    expect(withFollowUp.readyForRecommendations).toBe(true);
    expect(withFollowUp.doctors.length).toBeGreaterThan(0);
    expect(withFollowUp.doctors.every((doc) => doc.fullName === "Dr. Nisha Shah")).toBe(true);
    expect(withFollowUp.doctors[0]!.hospitalName).toBe("Apollo City Hospital");
    expect(withFollowUp.doctors[0]!.qualification).toBe("MBBS, MD (General Medicine)");
    expect(withFollowUp.doctors[0]!.availableDates[0]?.date).toBe(TOMORROW);
    expect(withFollowUp.doctors[0]!.availableDates[0]?.slots).toEqual(["09:00", "09:30"]);
    expect(withFollowUp.hospitals.map((row) => row.name)).toEqual(["Apollo City Hospital"]);
    expect(withFollowUp.hospitals[0]!.verificationStatus).toBe("verified");
    expect(withFollowUp.hospitals[0]!.totalAvailableSlots).toBe(2);
    expect(withFollowUp.doctors[0]!.reasons).toEqual(
      expect.arrayContaining(["Doctor registration verified", "Verified hospital"]),
    );
    expect(JSON.stringify(withFollowUp)).not.toContain("Pending GP");
    expect(JSON.stringify(withFollowUp)).not.toContain("Unverified GP");
    expect(withFollowUp.caution).toContain("not a diagnosis");
    expect(withFollowUp.reply).not.toMatch(/\b\d+\s?mg\b|prescrib/i);

    // A specialty with no listed verified doctor gets a clear message.
    const noProvider = await asMember.query(api.appointmentDiscovery.analyze, {
      text: "I have a toothache",
      duration: "1_2_days",
      severity: "mild",
      trend: "same",
    });
    expect(noProvider.suggestedSpecialty?.key).toBe("dentist");
    expect(noProvider.readyForRecommendations).toBe(true);
    expect(noProvider.doctors).toEqual([]);
    expect(noProvider.hospitals).toEqual([]);
    expect(noProvider.providersMessage).toContain("verified Dentist");
  });

  test("emergency symptoms stop ordinary questions and provider lookup", async () => {
    const t = convexTest(schema, modules);
    const member = await seedMember(t, "urgent");
    const asMember = t.withIdentity({ subject: member.userId });

    const emergency = await asMember.query(api.appointmentDiscovery.analyze, {
      text: "Chest pain and breathing difficulty",
      latestMessage: "Chest pain and breathing difficulty",
    });
    expect(emergency.emergency).toBe(true);
    expect(emergency.emergencyNumber).toBe("112");
    expect(emergency.emergencyMessage).toContain("112");
    expect(emergency.emergencyMessage).toContain("Do not wait for an appointment");
    expect(emergency.checklist).toEqual([]);
    expect(emergency.suggestedSpecialty).toBeNull();
    expect(emergency.nextQuestion).toBeNull();
    expect(emergency.doctors).toEqual([]);
    expect(emergency.hospitals).toEqual([]);
    expect(emergency.readyForRecommendations).toBe(false);

    const severe = await asMember.query(api.appointmentDiscovery.analyze, {
      text: "I have chest pain",
      selectedSymptoms: ["Chest pain"],
      severity: "severe",
    });
    expect(severe.emergency).toBe(true);
  });
});

describe("member doctor appointments and booking", () => {
  test("books available slots, updates own history, and isolates members", async () => {
    const t = convexTest(schema, modules);
    const memberA = await seedMember(t, "alpha");
    const memberB = await seedMember(t, "beta");
    const asA = t.withIdentity({ subject: memberA.userId });
    const asB = t.withIdentity({ subject: memberB.userId });

    const doctor = await seedHospitalWithDoctor(t, {
      hospitalName: "Apollo City Hospital",
      orgId: "ORG-APOLLO",
      doctorName: "Dr. Meera Rao",
      specialty: "Cardiologist",
      qualification: "MBBS, MD (Cardiology)",
      scheduleDate: TOMORROW,
      startTime: "09:00",
      endTime: "10:00",
      slotMinutes: 30,
    });

    // Empty history state for a new member.
    expect(await asA.query(api.appointmentDiscovery.myDoctorAppointments, {})).toEqual([]);
    expect(await asB.query(api.appointmentDiscovery.myDoctorAppointments, {})).toEqual([]);

    const availabilityBefore = await asA.query(api.appointmentDiscovery.doctorAvailability, {
      doctorProfileId: doctor.doctorProfileId,
    });
    expect(availabilityBefore.doctor?.fullName).toBe("Dr. Meera Rao");
    expect(availabilityBefore.availableDates).toEqual([
      { date: TOMORROW, slots: ["09:00", "09:30"] },
    ]);

    const confirmation = await asA.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
      doctorProfileId: doctor.doctorProfileId,
      date: TOMORROW,
      time: "09:00",
      reason: "Follow-up visit",
    });
    expect(confirmation.status).toBe("booked");
    expect(confirmation.doctorName).toBe("Dr. Meera Rao");
    expect(confirmation.hospitalName).toBe("Apollo City Hospital");
    expect(confirmation.date).toBe(TOMORROW);
    expect(confirmation.time).toBe("09:00");

    // No duplicate appointment row: one slot was booked once.
    const rows = await t.run(async (ctx) => await ctx.db.query("doctorAppointments").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(memberA.userId);
    expect(rows[0]?.status).toBe("booked");

    // In-app notification and audit row are preserved through existing helpers.
    const notifications = await t.run(async (ctx) => await ctx.db.query("notifications").collect());
    expect(
      notifications.some(
        (row) =>
          row.userId === memberA.userId &&
          row.title === "Appointment booked with Dr. Meera Rao" &&
          row.link === "/appointments",
      ),
    ).toBe(true);
    const audits = await t.run(async (ctx) => await ctx.db.query("auditLogs").collect());
    expect(audits.some((row) => row.action === "doctorAppointment.booked")).toBe(true);

    // Slot disappears from availability; the remaining slot stays bookable.
    const availabilityAfter = await asA.query(api.appointmentDiscovery.doctorAvailability, {
      doctorProfileId: doctor.doctorProfileId,
    });
    expect(availabilityAfter.availableDates).toEqual([
      { date: TOMORROW, slots: ["09:30"] },
    ]);

    // Member A sees the appointment with doctor and hospital details.
    const historyA = await asA.query(api.appointmentDiscovery.myDoctorAppointments, {});
    expect(historyA).toHaveLength(1);
    expect(historyA[0]).toMatchObject({
      doctorName: "Dr. Meera Rao",
      specialty: "Cardiologist",
      qualification: "MBBS, MD (Cardiology)",
      hospitalName: "Apollo City Hospital",
      date: TOMORROW,
      time: "09:00",
      status: "booked",
      canBookAgain: true,
    });

    // Member B cannot see or modify member A's appointment history.
    expect(await asB.query(api.appointmentDiscovery.myDoctorAppointments, {})).toEqual([]);
    expect(JSON.stringify(await asB.query(api.appointmentDiscovery.myDoctorAppointments, {}))).not.toContain(
      "Member alpha",
    );

    // Duplicate slot booking is rejected.
    await expect(
      asB.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: doctor.doctorProfileId,
        date: TOMORROW,
        time: "09:00",
      }),
    ).rejects.toThrow(/just booked|already taken|No appointment slots/i);

    // Another member can book the remaining slot; history updates independently.
    const second = await asB.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
      doctorProfileId: doctor.doctorProfileId,
      date: TOMORROW,
      time: "09:30",
    });
    expect(second.status).toBe("booked");
    const historyB = await asB.query(api.appointmentDiscovery.myDoctorAppointments, {});
    expect(historyB).toHaveLength(1);
    expect(historyB[0]!.appointmentId).not.toBe(historyA[0]!.appointmentId);
    expect(historyB[0]!.time).toBe("09:30");

    // Both slots are now taken.
    await expect(
      asA.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: doctor.doctorProfileId,
        date: TOMORROW,
        time: "09:30",
      }),
    ).rejects.toThrow(/just booked|already taken|No appointment slots/i);
  });

  test("rejects invalid slots, past dates, unverified providers and unauthenticated access", async () => {
    const t = convexTest(schema, modules);
    const member = await seedMember(t, "checks");
    const asMember = t.withIdentity({ subject: member.userId });

    const verifiedDoctor = await seedHospitalWithDoctor(t, {
      hospitalName: "Apollo City Hospital",
      orgId: "ORG-APOLLO",
      doctorName: "Dr. Meera Rao",
      specialty: "Cardiologist",
      scheduleDate: TOMORROW,
      startTime: "09:00",
      endTime: "10:00",
      slotMinutes: 30,
    });
    const pendingDoctor = await seedDoctor(
      t,
      { organizationId: verifiedDoctor.hospitalId, name: "Apollo City Hospital" },
      "pending-check",
      "Dr. Pending Check",
      { specialty: "Cardiologist", verificationStatus: "pending" },
    );
    await seedSchedule(t, verifiedDoctor.hospitalId, pendingDoctor, "Dr. Pending Check");
    const hiddenDoctor = await seedDoctor(
      t,
      { organizationId: verifiedDoctor.hospitalId, name: "Apollo City Hospital" },
      "hidden-check",
      "Dr. Hidden Check",
      { specialty: "Cardiologist", publicVisible: false },
    );
    await seedSchedule(t, verifiedDoctor.hospitalId, hiddenDoctor, "Dr. Hidden Check");
    const pendingHospitalId = await seedHospital(t, "Pending Hospital", "ORG-PENDING", {
      status: "pending",
    });
    const doctorAtPending = await seedDoctor(
      t,
      { organizationId: pendingHospitalId, name: "Pending Hospital" },
      "pending-hospital-doc",
      "Dr. Pending Hospital",
      { specialty: "Cardiologist" },
    );
    await seedSchedule(t, pendingHospitalId, doctorAtPending, "Dr. Pending Hospital");
    const noScheduleDoctor = await seedDoctor(
      t,
      { organizationId: verifiedDoctor.hospitalId, name: "Apollo City Hospital" },
      "no-schedule",
      "Dr. No Schedule",
      { specialty: "Cardiologist" },
    );

    // Unauthenticated access is refused.
    await expect(t.query(api.appointmentDiscovery.myDoctorAppointments, {})).rejects.toThrow(
      /Not authenticated|Sign in|signed in/i,
    );
    await expect(
      t.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: verifiedDoctor.doctorProfileId,
        date: TOMORROW,
        time: "09:00",
      }),
    ).rejects.toThrow(/Not authenticated|Sign in|signed in/i);

    // Past date and date beyond the booking window.
    await expect(
      asMember.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: verifiedDoctor.doctorProfileId,
        date: addDaysYmd(TODAY, -1),
        time: "09:00",
      }),
    ).rejects.toThrow(/past/i);
    await expect(
      asMember.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: verifiedDoctor.doctorProfileId,
        date: addDaysYmd(TODAY, 20),
        time: "09:00",
      }),
    ).rejects.toThrow(/14 days/i);

    // Time outside the schedule or not aligned to a slot is rejected.
    await expect(
      asMember.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: verifiedDoctor.doctorProfileId,
        date: TOMORROW,
        time: "10:30",
      }),
    ).rejects.toThrow(/available time slot/i);
    await expect(
      asMember.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: verifiedDoctor.doctorProfileId,
        date: TOMORROW,
        time: "09:15",
      }),
    ).rejects.toThrow(/available time slot/i);
    await expect(
      asMember.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: verifiedDoctor.doctorProfileId,
        date: DAY_AFTER,
        time: "09:00",
      }),
    ).rejects.toThrow(/no schedule/i);
    await expect(
      asMember.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
        doctorProfileId: noScheduleDoctor.doctorProfileId,
        date: TOMORROW,
        time: "09:00",
      }),
    ).rejects.toThrow(/no schedule/i);

    // Unverified or hidden doctor, hidden hospital and non-doctor staff are rejected.
    for (const target of [
      pendingDoctor.doctorProfileId,
      hiddenDoctor.doctorProfileId,
      doctorAtPending.doctorProfileId,
    ]) {
      await expect(
        asMember.mutation(api.appointmentDiscovery.bookDoctorAppointment, {
          doctorProfileId: target,
          date: TOMORROW,
          time: "09:00",
        }),
      ).rejects.toThrow(/not available for online booking/i);
    }
    await expect(
      asMember.query(api.appointmentDiscovery.doctorAvailability, {
        doctorProfileId: pendingDoctor.doctorProfileId,
      }),
    ).resolves.toEqual({ doctor: null, availableDates: [] });

    // No rows were created by any rejected request.
    const rows = await t.run(async (ctx) => await ctx.db.query("doctorAppointments").collect());
    expect(rows).toHaveLength(0);
  });

  test("shows legacy reception rows only to the member who owns the donor ID", async () => {
    const t = convexTest(schema, modules);
    const memberA = await seedMember(t, "legacy-a");
    const memberB = await seedMember(t, "legacy-b");
    const asA = t.withIdentity({ subject: memberA.userId });
    const asB = t.withIdentity({ subject: memberB.userId });
    const hospital = await seedHospitalWithDoctor(t, {
      hospitalName: "Apollo City Hospital",
      orgId: "ORG-APOLLO",
      doctorName: "Dr. Meera Rao",
      specialty: "Cardiologist",
    });
    const staffId = await t.run(async (ctx) =>
      ctx.db.insert("users", {
        name: "Reception",
        email: "reception-legacy@appointments.test",
        role: "hospital",
        roles: ["hospital"],
        organizationId: hospital.hospitalId,
        city: "Pune",
        profileCompleted: true,
        createdAt: NOW,
      }),
    );
    await t.run(async (ctx) => {
      await ctx.db.insert("doctorAppointments", {
        organizationId: hospital.hospitalId,
        doctorProfileId: hospital.doctorProfileId,
        doctorId: "DOC-LEGACY",
        doctorName: "Dr. Meera Rao",
        date: TOMORROW,
        time: "09:00",
        patientName: "Member legacy-a",
        donorId: memberA.donorId,
        status: "booked",
        createdByUserId: staffId,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    const historyA = await asA.query(api.appointmentDiscovery.myDoctorAppointments, {});
    expect(historyA).toHaveLength(1);
    expect(historyA[0]!.doctorName).toBe("Dr. Meera Rao");
    const historyB = await asB.query(api.appointmentDiscovery.myDoctorAppointments, {});
    expect(historyB).toEqual([]);
  });
});
