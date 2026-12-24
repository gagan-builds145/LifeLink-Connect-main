import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Hospital sign-up wizard. One mutation creates the hospital with basic
 * details, bed types (including custom types and daily cost), oxygen supply
 * and staff rows. Every added donor gets a staff profile, staff ID and a
 * separate account role.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./profiles.ts": () => import("../src/convex/profiles"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const TINY_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=",
  ),
  (char) => char.charCodeAt(0),
);

async function seedHospitalAdmin(t: TestApp) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Asha Admin",
      email: "admin@sunrise.test",
      role: "user",
      city: "Pune",
      phone: "+919876500001",
      createdAt: NOW,
    });
    const logoStorageId = await ctx.storage.store(new Blob([TINY_PNG], { type: "image/png" }));
    return { userId, logoStorageId };
  });
}

async function seedDonor(t: TestApp, donorId: string, fullName: string, email: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: fullName,
      email,
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName,
      bloodGroup: "O+",
      dateOfBirth: "1990-04-12",
      phone: "+919876543210",
      email,
      address: "12 MG Road",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return userId;
  });
}

function baseArgs(logoStorageId: string) {
  return {
    name: "Sunrise Multispeciality Hospital",
    kpmeNumber: "KPME/KA/12345",
    hospitalType: "multispeciality" as const,
    logoStorageId,
    address: "12 MG Road, Shivaji Nagar",
    city: "Pune",
    state: "Maharashtra",
    pincode: "411005",
    phone: "+91 20 2550 1000",
    emergencyPhone: "+91 98765 43210",
    yearEstablished: 2004,
    googleMapsUrl: "https://www.google.com/maps/@18.5308,73.8478,17z",
    parking: true,
    cafeteria: true,
    open24x7: true,
    beds: [
      { name: "General ward", count: 40, costPerDay: 1500 },
      { name: "ICU", count: 8, costPerDay: 8000 },
      { name: "Burns unit", count: 4, costPerDay: 12000 },
    ],
    oxygen: {
      available: true,
      cylinders: 24,
      concentrators: 6,
      notes: "Central pipeline supply",
    },
    staff: [] as Array<Record<string, unknown>>,
    consent: true,
  };
}

describe("hospital sign-up wizard registration", () => {
  test("creates the hospital, beds, oxygen and separate staff roles in one step", async () => {
    const t = convexTest(schema, modules);
    const { userId, logoStorageId } = await seedHospitalAdmin(t);
    const doctorUser = await seedDonor(t, "LL-D-3001", "Dr. Meera Rao", "meera@sunrise.test");
    const nurseUser = await seedDonor(t, "LL-D-3002", "Kavya Patil", "kavya@sunrise.test");
    const adminUser = await seedDonor(t, "LL-D-3003", "Rohan Deshmukh", "rohan@sunrise.test");
    const techUser = await seedDonor(t, "LL-D-3004", "Sana Shaikh", "sana@sunrise.test");
    const commonUser = await seedDonor(t, "LL-D-3005", "Ravi Shinde", "ravi@sunrise.test");
    const staffPhotoId = await t.run((ctx) =>
      ctx.storage.store(new Blob([TINY_PNG], { type: "image/png" })),
    );

    const args = baseArgs(logoStorageId);
    args.staff = [
      {
        staffRole: "doctor",
        donorId: "ll-d-3001",
        fullName: "Dr. Meera Rao",
        photoStorageId: staffPhotoId,
        qualification: "MBBS, MD",
        specialty: "Cardiology",
        registrationNumber: "MH-12345",
        experienceYears: 8,
        department: "Cardiology",
        consultationTimings: "Mon–Sat, 10:00 AM – 2:00 PM",
        employmentType: "Full-time",
        joiningDate: "2020-01-15",
        availabilityStatus: "Available",
      },
      {
        staffRole: "nurse",
        donorId: "LL-D-3002",
        fullName: "Kavya Patil",
        qualification: "B.Sc. Nursing",
        registrationNumber: "MH-NUR-9988",
        department: "ICU",
        experienceYears: 5,
        shiftTimings: "Night, 8:00 PM – 8:00 AM",
        employmentType: "Full-time",
        joiningDate: "2021-06-01",
        availabilityStatus: "On duty",
      },
      {
        staffRole: "administrative",
        donorId: "LL-D-3003",
        fullName: "Rohan Deshmukh",
        designation: "Front Desk Executive",
        department: "Administration",
        qualification: "BBA",
        employmentType: "Full-time",
        shiftTimings: "General shift",
        availabilityStatus: "Available",
      },
      {
        staffRole: "technical",
        donorId: "LL-D-3004",
        fullName: "Sana Shaikh",
        jobRole: "Radiographer",
        department: "Radiology",
        qualification: "B.Sc. Radiology",
        experienceYears: 4,
        employmentType: "Contract",
        shiftTimings: "Morning",
        availabilityStatus: "On duty",
      },
      {
        staffRole: "common",
        donorId: "LL-D-3005",
        fullName: "Ravi Shinde",
        staffCategory: "Support staff",
        designation: "Ward boy",
        department: "General ward",
        dateOfBirth: "1992-06-10",
        gender: "Male",
        joiningDate: "2022-03-01",
        employmentType: "Full-time",
        shift: "Morning",
        attendanceStatus: "Present",
        leaveStatus: "No leave",
      },
    ];

    const result = await t
      .withIdentity({ subject: userId })
      .mutation(api.profiles.registerHospital, args);
    expect(result.orgId).toStartWith("HOSP-");
    expect(result.staffAdded).toBe(5);
    expect(result.bedsAdded).toBe(3);
    expect(result.lifeLinkId).toStartWith("LL-HOSP-");

    const org = await t.run(async (ctx) => (await ctx.db.query("organizations").collect())[0]);
    expect(org.name).toBe("Sunrise Multispeciality Hospital");
    expect(org.type).toBe("hospital");
    expect(org.status).toBe("pending");
    expect(org.kpmeNumber).toBe("KPME/KA/12345");
    expect(org.hospitalType).toBe("multispeciality");
    expect(org.yearEstablished).toBe(2004);
    expect(org.state).toBe("Maharashtra");
    expect(org.pincode).toBe("411005");
    expect(org.emergencyPhone).toBe("+919876543210");
    expect(org.parking).toBe(true);
    expect(org.cafeteria).toBe(true);
    expect(org.open24x7).toBe(true);
    expect(org.photoStorageId).toBe(logoStorageId);
    expect(org.latitude).toBeCloseTo(18.5308, 4);
    expect(org.longitude).toBeCloseTo(73.8478, 4);
    expect(org.bedTypes).toEqual(args.beds);
    expect(org.beds).toEqual({ general: 40, icu: 8 });
    expect(org.oxygen).toEqual(args.oxygen);

    const admin = await t.run(async (ctx) => await ctx.db.get(userId));
    expect(admin?.role).toBe("hospital");
    expect(admin?.organizationId).toBe(org._id);

    const staffRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(staffRows).toHaveLength(5);
    const byId = new Map(staffRows.map((row) => [row.doctorId, row]));
    expect([...byId.keys()].sort()).toEqual([
      "SUN-ADM-0001",
      "SUN-CMN-0001",
      "SUN-DOC-0001",
      "SUN-NUR-0001",
      "SUN-TEC-0001",
    ]);
    const doctor = byId.get("SUN-DOC-0001")!;
    expect(doctor.staffRole).toBe("doctor");
    expect(doctor.specialty).toBe("Cardiology");
    expect(doctor.qualification).toBe("MBBS, MD");
    expect(doctor.registrationNumber).toBe("MH-12345");
    expect(doctor.verificationStatus).toBe("pending");
    expect(doctor.consultationTimings).toBe("Mon–Sat, 10:00 AM – 2:00 PM");
    expect(doctor.employmentType).toBe("Full-time");
    expect(doctor.joiningDate).toBe("2020-01-15");
    expect(doctor.availabilityStatus).toBe("Available");
    expect(doctor.photoStorageId).toBe(staffPhotoId);
    const nurse = byId.get("SUN-NUR-0001")!;
    expect(nurse.registrationNumber).toBe("MH-NUR-9988");
    expect(nurse.verificationStatus).toBe("pending");
    expect(nurse.shiftTimings).toBe("Night, 8:00 PM – 8:00 AM");
    const common = byId.get("SUN-CMN-0001")!;
    expect(common.staffCategory).toBe("Support staff");
    expect(common.dateOfBirth).toBe("1992-06-10");
    expect(common.gender).toBe("Male");
    expect(common.attendanceStatus).toBe("Present");
    expect(common.leaveStatus).toBe("No leave");

    // Each added donor ID receives its own account role, while the active
    // workspace stays the donor workspace so donor pages keep working.
    // Doctors and nurses stay Pending and receive no workspace role until an
    // administrator approves their registration. Other staff roles keep working.
    for (const id of [doctorUser, nurseUser]) {
      const account = await t.run(async (ctx) => await ctx.db.get(id as never));
      expect(account?.roles ?? []).not.toContain("doctor");
      expect(account?.roles ?? []).not.toContain("nurse");
      expect(account?.role).toBe("community");
    }
    const expectations: Array<[string, string, string]> = [
      [adminUser, "administrative_staff", "community"],
      [techUser, "technical_staff", "community"],
      [commonUser, "common_staff", "community"],
    ];
    for (const [id, role, active] of expectations) {
      const account = await t.run(async (ctx) => await ctx.db.get(id as never));
      expect(account?.roles).toContain(role as never);
      expect(account?.role).toBe(active);
      expect(account?.roles ?? []).not.toContain("doctor");
    }

    const notifications = await t.run(async (ctx) => await ctx.db.query("notifications").collect());
    expect(notifications.filter((row) => row.title.includes("Sunrise"))).toHaveLength(5);

    // The four default department dashboards exist as soon as the hospital is
    // registered, so the admin page can list them without extra setup.
    const dashboards = await t.run(async (ctx) =>
      await ctx.db.query("hospitalDepartmentDashboards").collect(),
    );
    expect(dashboards).toHaveLength(4);
    expect(dashboards.map((row) => row.key).sort()).toEqual([
      "administration_billing",
      "laboratory",
      "pharmacy",
      "reception",
    ]);
    expect(dashboards.every((row) => row.dashboardId.startsWith(`${result.orgId}-`))).toBe(true);
    expect(new Set(dashboards.map((row) => row.dashboardId)).size).toBe(4);
  });

  test("rejects incomplete staff rows and creates nothing", async () => {
    const t = convexTest(schema, modules);
    const { userId, logoStorageId } = await seedHospitalAdmin(t);
    await seedDonor(t, "LL-D-3001", "Dr. Meera Rao", "meera@sunrise.test");
    const args = baseArgs(logoStorageId);
    args.staff = [{ staffRole: "doctor", donorId: "LL-D-3001", fullName: "" }];

    await expect(
      t.withIdentity({ subject: userId }).mutation(api.profiles.registerHospital, args),
    ).rejects.toThrow("Doctor row 1: Full Name is required.");

    const counts = await t.run(async (ctx) => ({
      orgs: (await ctx.db.query("organizations").collect()).length,
      staff: (await ctx.db.query("doctorProfiles").collect()).length,
    }));
    expect(counts).toEqual({ orgs: 0, staff: 0 });
  });

  test("rejects an unknown donor ID and gives a plain-language error", async () => {
    const t = convexTest(schema, modules);
    const { userId, logoStorageId } = await seedHospitalAdmin(t);
    const args = baseArgs(logoStorageId);
    args.staff = [
      {
        staffRole: "nurse",
        donorId: "LL-D-9999",
        fullName: "Unknown Nurse",
        registrationNumber: "KSNC-99001",
      },
    ];

    await expect(
      t.withIdentity({ subject: userId }).mutation(api.profiles.registerHospital, args),
    ).rejects.toThrow(/No donor was found with LifeLink ID LL-D-9999/);
  });

  test("rejects empty beds, missing consent and invalid basic details", async () => {
    const t = convexTest(schema, modules);
    const { userId, logoStorageId } = await seedHospitalAdmin(t);

    const noBeds = baseArgs(logoStorageId);
    noBeds.beds = [];
    await expect(
      t.withIdentity({ subject: userId }).mutation(api.profiles.registerHospital, noBeds),
    ).rejects.toThrow("Add at least one bed type with the number of beds and cost per day.");

    const noConsent = baseArgs(logoStorageId);
    noConsent.consent = false;
    await expect(
      t.withIdentity({ subject: userId }).mutation(api.profiles.registerHospital, noConsent),
    ).rejects.toThrow("Please confirm you are authorized to register this hospital.");

    const badPin = baseArgs(logoStorageId);
    badPin.pincode = "123";
    await expect(
      t.withIdentity({ subject: userId }).mutation(api.profiles.registerHospital, badPin),
    ).rejects.toThrow("Enter a valid 6-digit PIN code.");

    const badMaps = baseArgs(logoStorageId);
    badMaps.googleMapsUrl = "https://example.com/not-google";
    await expect(
      t.withIdentity({ subject: userId }).mutation(api.profiles.registerHospital, badMaps),
    ).rejects.toThrow("Enter a valid Google Maps link or coordinates");
  });
});

describe("hospital sign-up shared validation", () => {
  test("empty basic details list every missing field in plain language", async () => {
    const { validateBasicDetails } = await import("../src/lib/hospitalSignup");
    const result = validateBasicDetails({
      name: "",
      hospitalType: "",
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
    expect(result.values).toBeNull();
    expect(result.errors).toContain("Hospital name is required.");
    expect(result.errors).toContain("Upload the hospital logo.");
    expect(result.errors).toContain("PIN code is required.");
    expect(result.errors).toContain("Select whether parking facilities are available.");
    expect(result.errors.every((message) => !message.includes("{") && !message.includes("v."))).toBe(
      true,
    );
  });

  test("blank default bed rows are ignored and custom rows are accepted", async () => {
    const { initialBedRows, validateBedRows } = await import("../src/lib/hospitalSignup");
    const rows = initialBedRows();
    const blank = validateBedRows(rows);
    expect(blank.errors).toEqual([
      "Add at least one bed type with the number of beds and cost per day.",
    ]);

    rows[0] = { ...rows[0], count: "40", costPerDay: "1500" };
    rows[1] = { ...rows[1], count: "8", costPerDay: "8000" };
    rows.push({ key: "custom", name: "Burns unit", count: "4", costPerDay: "12000.50" });
    const result = validateBedRows(rows);
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      { name: "General ward", count: 40, costPerDay: 1500 },
      { name: "ICU", count: 8, costPerDay: 8000 },
      { name: "Burns unit", count: 4, costPerDay: 12000.5 },
    ]);
  });

  test("staff rows are optional, but each added row needs Donor ID and Full Name", async () => {
    const {
      emptyStaffRow,
      validateStaffRows,
    } = await import("../src/lib/hospitalSignup");
    const empty = validateStaffRows({
      doctor: [],
      nurse: [],
      administrative: [],
      technical: [],
      common: [],
    });
    expect(empty.errors).toEqual([]);
    expect(empty.rows).toEqual([]);

    const row = { ...emptyStaffRow("doctor"), donorId: "LL-D-3001", qualification: "MBBS" };
    const incomplete = validateStaffRows({
      doctor: [row],
      nurse: [],
      administrative: [],
      technical: [],
      common: [],
    });
    expect(incomplete.errors).toContain("Doctor row 1: Full Name is required.");
  });
});
