import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import { normalizeCertificateNumber } from "../src/lib/verification";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./profiles.ts": () => import("../src/convex/profiles"),
  "./doctors.ts": () => import("../src/convex/doctors"),
  "./doctorCare.ts": () => import("../src/convex/doctorCare"),
  "./adminManagement.ts": () => import("../src/convex/adminManagement"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const TINY_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=",
  ),
  (char) => char.charCodeAt(0),
);

async function storePng(t: TestApp) {
  return await t.run(async (ctx) =>
    ctx.storage.store(new Blob([TINY_PNG], { type: "image/png" })),
  );
}

async function seedApplicant(t: TestApp, email: string, name: string) {
  return await t.run(async (ctx) =>
    await ctx.db.insert("users", {
      name,
      email,
      role: "user",
      roles: ["user"],
      city: "Pune",
      phone: "+919876500011",
      createdAt: NOW,
    }),
  );
}

async function seedMemberAccount(
  t: TestApp,
  email: string,
  donorId: string,
  fullName: string,
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: fullName,
      email,
      role: "community",
      roles: ["community"],
      phone: "+919876500022",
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
      phone: "+919876500022",
      email,
      address: "12 Test Road",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { userId, donorId };
  });
}

async function seedAdmin(t: TestApp, email = "verifier@verify.test") {
  return await t.run(async (ctx) =>
    await ctx.db.insert("users", {
      name: "LifeLink Verifier",
      email,
      role: "admin",
      roles: ["admin"],
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

async function seedVerifiedHospital(t: TestApp, name: string, orgId: string) {
  return await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      orgId,
      type: "hospital",
      name,
      contactPerson: "Hospital Admin",
      phone: "+911234567890",
      email: `${orgId.toLowerCase()}@verify.test`,
      address: "1 Hospital Road",
      city: "Pune",
      status: "verified",
      verifiedAt: NOW,
      verifiedBy: "Seed",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const adminUserId = await ctx.db.insert("users", {
      name: `${name} Admin`,
      email: `admin-${orgId.toLowerCase()}@verify.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("hospitalAdminSessions", {
      organizationId,
      userId: adminUserId,
      expiresAt: Date.now() + 3_600_000,
      createdAt: Date.now(),
    });
    return { organizationId, adminUserId };
  });
}

function hospitalArgs(
  logoStorageId: string,
  kpmeNumber: string,
  staff: Array<Record<string, unknown>> = [],
) {
  return {
    name: "Verify Test Hospital",
    kpmeNumber,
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
    beds: [{ name: "General ward", count: 40, costPerDay: 1500 }],
    oxygen: { available: true, cylinders: 10 },
    staff,
    consent: true,
  };
}

describe("hospital KPME verification", () => {
  test("KPME is stored, hospital and clinical staff start Pending, and only an admin can approve or reject", async () => {
    const t = convexTest(schema, modules);
    const applicant = await seedApplicant(t, "applicant@verify.test", "Asha Admin");
    const doctor = await seedMemberAccount(t, "doctor@verify.test", "LL-D-V1001", "Dr. Meera Rao");
    const nurse = await seedMemberAccount(t, "nurse@verify.test", "LL-D-V1002", "Kavya Patil");
    const admin = await seedAdmin(t);
    const logo = await storePng(t);
    const args = hospitalArgs(logo, " kpme/ka/55555 ", [
      {
        staffRole: "doctor",
        donorId: doctor.donorId,
        fullName: "Dr. Meera Rao",
        registrationNumber: "mcr-ka-11111",
        specialty: "Cardiology",
      },
      {
        staffRole: "nurse",
        donorId: nurse.donorId,
        fullName: "Kavya Patil",
        registrationNumber: "ksnc-22222",
      },
    ]);

    const created = await t
      .withIdentity({ subject: applicant })
      .mutation(api.profiles.registerHospital, args);
    expect(created.orgId).toStartWith("HOSP-");

    const org = await t.run(async (ctx) => (await ctx.db.query("organizations").collect())[0]);
    expect(org.status).toBe("pending");
    expect(org.kpmeNumber).toBe("KPME/KA/55555");
    expect(org.verifiedAt).toBeUndefined();
    expect(org.reviewedAt).toBeUndefined();

    const staffRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(staffRows).toHaveLength(2);
    const doctorRow = staffRows.find((row) => row.staffRole === "doctor")!;
    const nurseRow = staffRows.find((row) => row.staffRole === "nurse")!;
    expect(doctorRow.registrationNumber).toBe("MCR-KA-11111");
    expect(doctorRow.verificationStatus).toBe("pending");
    expect(nurseRow.registrationNumber).toBe("KSNC-22222");
    expect(nurseRow.verificationStatus).toBe("pending");

    const doctorUser = await t.run(async (ctx) => await ctx.db.get(doctor.userId));
    const nurseUser = await t.run(async (ctx) => await ctx.db.get(nurse.userId));
    expect(doctorUser?.roles ?? []).not.toContain("doctor");
    expect(nurseUser?.roles ?? []).not.toContain("nurse");

    // Pending organization cannot use verified hospital functionality yet.
    await expect(
      t.withIdentity({ subject: applicant }).mutation(api.profiles.updateMyOrganization, {
        area: "Shivaji Nagar",
      }),
    ).rejects.toThrow(/not verified/);

    // Non-admin cannot approve or reject.
    await expect(
      t.withIdentity({ subject: doctor.userId }).mutation(api.adminManagement.reviewHospital, {
        organizationId: org._id,
        decision: "approve",
      }),
    ).rejects.toThrow(/not authorized/);

    const pendingList = await t
      .withIdentity({ subject: admin })
      .query(api.adminManagement.listHospitals, { status: "pending", search: "kpmE/ka/55555" });
    expect(pendingList).toHaveLength(1);
    expect(pendingList[0].kpmeNumber).toBe("KPME/KA/55555");

    await t
      .withIdentity({ subject: admin })
      .mutation(api.adminManagement.reviewHospital, {
        organizationId: org._id,
        decision: "approve",
      });
    const approved = await t.run(async (ctx) => await ctx.db.get(org._id));
    expect(approved?.status).toBe("verified");
    expect(approved?.verifiedAt).toBeGreaterThan(0);
    expect(approved?.reviewedByUserId).toBe(admin);
    expect(approved?.reviewedAt).toBeGreaterThan(0);
    expect(approved?.rejectionReason).toBeUndefined();
    const afterApproval = await t
      .withIdentity({ subject: applicant })
      .mutation(api.profiles.updateMyOrganization, { area: "Shivaji Nagar" });
    expect(afterApproval.ok).toBe(true);

    // Second hospital is rejected with a stored reason.
    const applicant2 = await seedApplicant(t, "applicant2@verify.test", "Ravi Admin");
    const secondOrg = await t
      .withIdentity({ subject: applicant2 })
      .mutation(api.profiles.registerHospital, hospitalArgs(logo, "KPME/KA/55556"));
    const secondId = secondOrg.organizationId;
    await expect(
      t.withIdentity({ subject: admin }).mutation(api.adminManagement.reviewHospital, {
        organizationId: secondId,
        decision: "reject",
      }),
    ).rejects.toThrow(/rejection reason/);
    await t.withIdentity({ subject: admin }).mutation(api.adminManagement.reviewHospital, {
      organizationId: secondId,
      decision: "reject",
      reason: "KPME certificate could not be verified",
    });
    const rejected = await t.run(async (ctx) => await ctx.db.get(secondId));
    expect(rejected?.status).toBe("rejected");
    expect(rejected?.rejectionReason).toBe("KPME certificate could not be verified");
    expect(rejected?.reviewedByUserId).toBe(admin);
    expect(rejected?.reviewedAt).toBeGreaterThan(0);
    expect(rejected?.verifiedAt).toBeUndefined();

    const audits = await t.run(async (ctx) => await ctx.db.query("auditLogs").collect());
    expect(
      audits.some(
        (row) =>
          row.action === "hospital.verification_approved" &&
          row.actorUserId === admin &&
          row.entityId === created.orgId,
      ),
    ).toBe(true);
    expect(
      audits.some(
        (row) =>
          row.action === "hospital.verification_rejected" &&
          row.actorUserId === admin &&
          row.detail.includes("KPME certificate could not be verified"),
      ),
    ).toBe(true);
    const notifications = await t.run(async (ctx) => await ctx.db.query("notifications").collect());
    expect(
      notifications.some(
        (row) =>
          row.userId === applicant2 && row.body.includes("KPME certificate could not be verified"),
      ),
    ).toBe(true);

    // The rejected hospital is still present with its original ID and KPME.
    const rejectedList = await t
      .withIdentity({ subject: admin })
      .query(api.adminManagement.listHospitals, { status: "rejected" });
    expect(rejectedList.some((row) => row.orgId === secondOrg.orgId)).toBe(true);
  });

  test("missing, empty and malformed KPME values are rejected and duplicate KPME is blocked", async () => {
    const t = convexTest(schema, modules);
    const applicant = await seedApplicant(t, "kpme@verify.test", "KPME Admin");
    const logo = await storePng(t);
    const asApplicant = t.withIdentity({ subject: applicant });

    const valid = hospitalArgs(logo, "KPME/KA/12345");
    const missingKpme: Record<string, unknown> = { ...valid };
    delete missingKpme.kpmeNumber;
    await expect(
      asApplicant.mutation(api.profiles.registerHospital, missingKpme as never),
    ).rejects.toThrow();
    await expect(
      asApplicant.mutation(api.profiles.registerHospital, hospitalArgs(logo, "")),
    ).rejects.toThrow(/Enter the KPME certificate number/);
    await expect(
      asApplicant.mutation(api.profiles.registerHospital, hospitalArgs(logo, "AB")),
    ).rejects.toThrow(/5 to 64 characters/);
    await expect(
      asApplicant.mutation(api.profiles.registerHospital, hospitalArgs(logo, "BAD!123")),
    ).rejects.toThrow(/5 to 64 characters/);
    expect(await t.run(async (ctx) => (await ctx.db.query("organizations").collect()).length)).toBe(0);

    await asApplicant.mutation(api.profiles.registerHospital, valid);
    const applicant2 = await seedApplicant(t, "kpme2@verify.test", "Second Admin");
    await expect(
      t
        .withIdentity({ subject: applicant2 })
        .mutation(api.profiles.registerHospital, hospitalArgs(logo, "kpme-ka-12345")),
    ).rejects.toThrow(/already registered with this KPME/);

    // Concurrent duplicate submissions are serialized by the backend.
    const applicant3 = await seedApplicant(t, "kpme3@verify.test", "Third Admin");
    const applicant4 = await seedApplicant(t, "kpme4@verify.test", "Fourth Admin");
    const results = await Promise.allSettled([
      t
        .withIdentity({ subject: applicant3 })
        .mutation(api.profiles.registerHospital, hospitalArgs(logo, "KPME/KA/77777")),
      t
        .withIdentity({ subject: applicant4 })
        .mutation(api.profiles.registerHospital, hospitalArgs(logo, "kpme/ka/77777")),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(String((rejected[0] as PromiseRejectedResult).reason)).toContain(
      "already registered with this KPME",
    );
    const orgs = await t.run(async (ctx) => await ctx.db.query("organizations").collect());
    expect(orgs).toHaveLength(2);
  });
});

describe("doctor MCR and nurse KSNC verification", () => {
  test("MCR and KSNC are mandatory, validated, normalized and duplicate-checked on the server", async () => {
    const t = convexTest(schema, modules);
    const first = await seedVerifiedHospital(t, "Ruby Clinic", "ORG-RUB");
    const second = await seedVerifiedHospital(t, "Aditya Hospital", "ORG-ADI");
    const doctorA = await seedMemberAccount(t, "doc-a@verify.test", "LL-D-V2001", "Dr. Rao");
    const doctorB = await seedMemberAccount(t, "doc-b@verify.test", "LL-D-V2002", "Dr. Shah");
    const nurseA = await seedMemberAccount(t, "nurse-a@verify.test", "LL-D-V2003", "Nisha Nurse");
    const nurseB = await seedMemberAccount(t, "nurse-b@verify.test", "LL-D-V2004", "Rita Nurse");
    const asFirst = t.withIdentity({ subject: first.adminUserId });

    await expect(
      asFirst.mutation(api.doctors.addDoctor, {
        email: "doc-a@verify.test",
        donorId: doctorA.donorId,
        staffRole: "doctor",
      }),
    ).rejects.toThrow(/MCR registration number is required/);
    await expect(
      asFirst.mutation(api.doctors.addDoctor, {
        email: "doc-a@verify.test",
        donorId: doctorA.donorId,
        staffRole: "doctor",
        registrationNumber: "A!",
      }),
    ).rejects.toThrow(/MCR registration number must be 3 to 60 characters/);
    await expect(
      asFirst.mutation(api.doctors.addDoctor, {
        email: "nurse-a@verify.test",
        donorId: nurseA.donorId,
        staffRole: "nurse",
      }),
    ).rejects.toThrow(/KSNC registration number is required/);
    await expect(
      asFirst.mutation(api.doctors.addDoctor, {
        email: "nurse-a@verify.test",
        donorId: nurseA.donorId,
        staffRole: "nurse",
        registrationNumber: "!",
      }),
    ).rejects.toThrow(/KSNC registration number must be 3 to 60 characters/);

    const addedDoctor = await asFirst.mutation(api.doctors.addDoctor, {
      email: "doc-a@verify.test",
      donorId: doctorA.donorId,
      staffRole: "doctor",
      registrationNumber: "mcr-ka-44821",
    });
    expect(addedDoctor.doctorId).toBe("RUB-DOC-0001");
    let doctorRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(doctorRows).toHaveLength(1);
    expect(doctorRows[0].registrationNumber).toBe("MCR-KA-44821");
    expect(doctorRows[0].verificationStatus).toBe("pending");
    const pendingUser = await t.run(async (ctx) => await ctx.db.get(doctorA.userId));
    expect(pendingUser?.roles ?? []).not.toContain("doctor");

    // Duplicate is blocked despite whitespace/case/separator differences and
    // does not overwrite the existing doctor's registration details.
    await expect(
      asFirst.mutation(api.doctors.addDoctor, {
        email: "doc-b@verify.test",
        donorId: doctorB.donorId,
        staffRole: "doctor",
        registrationNumber: " MCR-KA-44821 ",
      }),
    ).rejects.toThrow(/already registered to another doctor/);
    doctorRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(doctorRows).toHaveLength(1);
    expect(doctorRows[0].userId).toBe(doctorA.userId);
    expect(doctorRows[0].registrationNumber).toBe("MCR-KA-44821");

    const addedNurse = await asFirst.mutation(api.doctors.addDoctor, {
      email: "nurse-a@verify.test",
      donorId: nurseA.donorId,
      staffRole: "nurse",
      registrationNumber: "ksnc/77120",
    });
    expect(addedNurse.doctorId).toBe("RUB-NUR-0001");
    await expect(
      asFirst.mutation(api.doctors.addDoctor, {
        email: "nurse-b@verify.test",
        donorId: nurseB.donorId,
        staffRole: "nurse",
        registrationNumber: "KSNC-77120",
      }),
    ).rejects.toThrow(/already registered to another nurse/);

    // The same doctor can be added at another hospital with the same MCR.
    const secondAdded = await t
      .withIdentity({ subject: second.adminUserId })
      .mutation(api.doctors.addDoctor, {
        email: "doc-a@verify.test",
        donorId: doctorA.donorId,
        staffRole: "doctor",
        registrationNumber: "MCR-KA-44821",
      });
    expect(secondAdded.doctorId).toBe("ADI-DOC-0001");
    const allRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(allRows.filter((row) => row.userId === doctorA.userId)).toHaveLength(2);
    expect(
      allRows.find((row) => row.doctorId === "RUB-DOC-0001")?.registrationNumber,
    ).toBe("MCR-KA-44821");

    // Concurrent duplicate MCR and KSNC attempts let exactly one succeed.
    const doctorC = await seedMemberAccount(t, "doc-c@verify.test", "LL-D-V2005", "Dr. C");
    const doctorD = await seedMemberAccount(t, "doc-d@verify.test", "LL-D-V2006", "Dr. D");
    const nurseC = await seedMemberAccount(t, "nurse-c@verify.test", "LL-D-V2007", "Nurse C");
    const nurseD = await seedMemberAccount(t, "nurse-d@verify.test", "LL-D-V2008", "Nurse D");

    const mcrResults = await Promise.allSettled([
      asFirst.mutation(api.doctors.addDoctor, {
        email: "doc-c@verify.test",
        donorId: doctorC.donorId,
        staffRole: "doctor",
        registrationNumber: "MCR-KA-99999",
      }),
      t.withIdentity({ subject: second.adminUserId }).mutation(api.doctors.addDoctor, {
        email: "doc-d@verify.test",
        donorId: doctorD.donorId,
        staffRole: "doctor",
        registrationNumber: "mcr-ka-99999",
      }),
    ]);
    expect(mcrResults.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(mcrResults.filter((result) => result.status === "rejected")).toHaveLength(1);

    const ksncResults = await Promise.allSettled([
      asFirst.mutation(api.doctors.addDoctor, {
        email: "nurse-c@verify.test",
        donorId: nurseC.donorId,
        staffRole: "nurse",
        registrationNumber: "KSNC-99999",
      }),
      t.withIdentity({ subject: second.adminUserId }).mutation(api.doctors.addDoctor, {
        email: "nurse-d@verify.test",
        donorId: nurseD.donorId,
        staffRole: "nurse",
        registrationNumber: "ksnc/99999",
      }),
    ]);
    expect(ksncResults.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(ksncResults.filter((result) => result.status === "rejected")).toHaveLength(1);

    const finalRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(
      finalRows.filter(
        (row) =>
          row.staffRole === "doctor" &&
          normalizeCertificateNumber(row.registrationNumber) === normalizeCertificateNumber("MCR-KA-99999"),
      ),
    ).toHaveLength(1);
    expect(
      finalRows.filter(
        (row) =>
          row.staffRole === "nurse" &&
          normalizeCertificateNumber(row.registrationNumber) === normalizeCertificateNumber("KSNC-99999"),
      ),
    ).toHaveLength(1);
  });

  test("admin approval grants the workspace role; rejection records the reason and blocks access", async () => {
    const t = convexTest(schema, modules);
    const hospital = await seedVerifiedHospital(t, "Sunrise Care", "ORG-SUN");
    const doctor = await seedMemberAccount(t, "doc@verify.test", "LL-D-V3001", "Dr. Rao");
    const nurse = await seedMemberAccount(t, "nurse@verify.test", "LL-D-V3002", "Nisha Nurse");
    const admin = await seedAdmin(t);
    const asHospital = t.withIdentity({ subject: hospital.adminUserId });

    const addedDoctor = await asHospital.mutation(api.doctors.addDoctor, {
      email: "doc@verify.test",
      donorId: doctor.donorId,
      staffRole: "doctor",
      registrationNumber: "MCR-KA-30001",
    });
    const addedNurse = await asHospital.mutation(api.doctors.addDoctor, {
      email: "nurse@verify.test",
      donorId: nurse.donorId,
      staffRole: "nurse",
      registrationNumber: "KSNC-30002",
    });
    const rows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    const doctorRow = rows.find((row) => row.doctorId === addedDoctor.doctorId)!;
    const nurseRow = rows.find((row) => row.doctorId === addedNurse.doctorId)!;

    // Pending accounts have no clinical workspace role.
    await expect(
      t.withIdentity({ subject: doctor.userId }).query(api.doctors.myDoctors, {}),
    ).rejects.toThrow(/not authorized/);
    const pendingStaffView = await t
      .withIdentity({ subject: nurse.userId })
      .query(api.doctorCare.myStaffTasks, {});
    expect(pendingStaffView.staffRows).toHaveLength(0);

    const pendingDoctors = await t
      .withIdentity({ subject: admin })
      .query(api.adminManagement.listStaffApplications, {
        role: "doctor",
        status: "pending",
        search: "MCR-KA-30001",
      });
    expect(pendingDoctors).toHaveLength(1);
    expect(pendingDoctors[0].registrationNumber).toBe("MCR-KA-30001");

    // Non-admin approval attempts are refused on the backend.
    await expect(
      t
        .withIdentity({ subject: doctor.userId })
        .mutation(api.adminManagement.reviewStaffApplication, {
          doctorProfileId: doctorRow._id,
          decision: "approve",
        }),
    ).rejects.toThrow(/not authorized/);

    await t
      .withIdentity({ subject: admin })
      .mutation(api.adminManagement.reviewStaffApplication, {
        doctorProfileId: doctorRow._id,
        decision: "approve",
      });
    const approvedDoctor = await t.run(async (ctx) => await ctx.db.get(doctorRow._id));
    expect(approvedDoctor?.verificationStatus).toBe("approved");
    expect(approvedDoctor?.reviewedByUserId).toBe(admin);
    expect(approvedDoctor?.reviewedAt).toBeGreaterThan(0);
    const doctorUser = await t.run(async (ctx) => await ctx.db.get(doctor.userId));
    expect(doctorUser?.roles).toContain("doctor");
    const myDoctors = await t
      .withIdentity({ subject: doctor.userId })
      .query(api.doctors.myDoctors, {});
    expect(myDoctors.hospitals).toHaveLength(1);
    expect(myDoctors.hospitals[0].doctorId).toBe("SUN-DOC-0001");

    // Rejection requires a reason and stores it with the reviewer and date.
    await expect(
      t.withIdentity({ subject: admin }).mutation(api.adminManagement.reviewStaffApplication, {
        doctorProfileId: nurseRow._id,
        decision: "reject",
      }),
    ).rejects.toThrow(/rejection reason/);
    await t
      .withIdentity({ subject: admin })
      .mutation(api.adminManagement.reviewStaffApplication, {
        doctorProfileId: nurseRow._id,
        decision: "reject",
        reason: "KSNC registration number could not be verified",
      });
    const rejectedNurse = await t.run(async (ctx) => await ctx.db.get(nurseRow._id));
    expect(rejectedNurse?.verificationStatus).toBe("rejected");
    expect(rejectedNurse?.rejectionReason).toBe("KSNC registration number could not be verified");
    expect(rejectedNurse?.reviewedByUserId).toBe(admin);
    expect(rejectedNurse?.reviewedAt).toBeGreaterThan(0);
    const nurseUser = await t.run(async (ctx) => await ctx.db.get(nurse.userId));
    expect(nurseUser?.roles ?? []).not.toContain("nurse");
    const rejectedStaffView = await t
      .withIdentity({ subject: nurse.userId })
      .query(api.doctorCare.myStaffTasks, {});
    expect(rejectedStaffView.staffRows).toHaveLength(0);
    expect(rejectedStaffView.tasks).toHaveLength(0);

    const audits = await t.run(async (ctx) => await ctx.db.query("auditLogs").collect());
    expect(
      audits.some(
        (row) =>
          row.action === "doctor.verification_approved" &&
          row.actorUserId === admin &&
          row.entityId === addedDoctor.doctorId,
      ),
    ).toBe(true);
    expect(
      audits.some(
        (row) =>
          row.action === "nurse.verification_rejected" &&
          row.actorUserId === admin &&
          row.detail.includes("KSNC registration number could not be verified"),
      ),
    ).toBe(true);
    const notifications = await t.run(async (ctx) => await ctx.db.query("notifications").collect());
    expect(
      notifications.some(
        (row) =>
          row.userId === nurse.userId &&
          row.body.includes("KSNC registration number could not be verified"),
      ),
    ).toBe(true);
  });
});

describe("admin member management", () => {
  test("lists members with safe fields, supports search, and activates/deactivates without deleting records", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedAdmin(t, "members-admin@verify.test");
    const seeded = await t.run(async (ctx) => {
      const seedPerson = async (
        email: string,
        memberId: string,
        name: string,
        phone: string,
        aadhaarLast4: string,
      ) => {
        const userId = await ctx.db.insert("users", {
          name,
          email,
          role: "community",
          roles: ["community"],
          phone,
          city: "Pune",
          profileCompleted: true,
          createdAt: NOW - 86_400_000,
        });
        await ctx.db.insert("memberIds", {
          userId,
          memberId,
          stateCode: "MH",
          districtCode: "PUN",
          roleAtCreation: "community",
          createdAt: NOW - 86_400_000,
        });
        await ctx.db.insert("memberProfiles", {
          userId,
          fullName: name,
          phone,
          dateOfBirth: "1992-04-12",
          state: "Maharashtra",
          district: "Pune",
          pincode: "411001",
          aadhaarToken: `secret-token-${memberId}`,
          aadhaarLast4,
          createdAt: NOW - 86_400_000,
          updatedAt: NOW - 86_400_000,
        });
        await ctx.db.insert("memberCredentials", {
          userId,
          passwordHash: "hidden-hash",
          passwordSalt: "hidden-salt",
          updatedAt: NOW,
        });
        return userId;
      };
      // Same phone and Aadhaar last 4 deliberately flag suspicious duplicates.
      const memberA = await seedPerson(
        "member-a@verify.test",
        "MH-PUN-MEM01",
        "Asha Member",
        "+919876500044",
        "1234",
      );
      const memberB = await seedPerson(
        "member-b@verify.test",
        "MH-PUN-MEM02",
        "Bharat Member",
        "+919876500044",
        "1234",
      );
      const admin2 = await ctx.db.insert("users", {
        name: "Second Admin",
        email: "second-admin@verify.test",
        role: "admin",
        roles: ["admin"],
        profileCompleted: true,
        createdAt: NOW,
      });
      return { memberA, memberB, admin2 };
    });
    const asAdmin = t.withIdentity({ subject: admin });

    // Only admins can read or change member accounts.
    await expect(t.query(api.adminManagement.listMembers, {})).rejects.toThrow(/signed in/);
    await expect(
      t.withIdentity({ subject: seeded.memberA }).query(api.adminManagement.listMembers, {}),
    ).rejects.toThrow(/not authorized/);
    await expect(
      t
        .withIdentity({ subject: seeded.memberA })
        .mutation(api.adminManagement.setMemberActive, { userId: seeded.memberB, active: false }),
    ).rejects.toThrow(/not authorized/);

    const all = await asAdmin.query(api.adminManagement.listMembers, { status: "all" });
    expect(all).toHaveLength(2);
    expect(all.every((row) => row.suspicious)).toBe(true);
    const rowA = all.find((row) => row.memberId === "MH-PUN-MEM01")!;
    expect(rowA.flags).toContain("Phone number is shared by another account");
    expect(rowA.flags).toContain("Aadhaar last 4 digits match another account");
    expect(rowA.hasPassword).toBe(true);
    expect(rowA.createdAt).toBeGreaterThan(0);
    // Sensitive fields are never returned.
    expect(rowA).not.toHaveProperty("passwordHash");
    expect(rowA).not.toHaveProperty("passwordSalt");
    expect(rowA).not.toHaveProperty("aadhaarToken");
    expect(rowA).not.toHaveProperty("aadhaarLast4");

    const byId = await asAdmin.query(api.adminManagement.listMembers, {
      search: "mh-pun-mem01",
    });
    expect(byId).toHaveLength(1);
    expect(byId[0].fullName).toBe("Asha Member");
    const byName = await asAdmin.query(api.adminManagement.listMembers, {
      search: "Bharat",
    });
    expect(byName).toHaveLength(1);
    expect(byName[0].memberId).toBe("MH-PUN-MEM02");
    const byPhone = await asAdmin.query(api.adminManagement.listMembers, {
      search: "9876500044",
    });
    expect(byPhone).toHaveLength(2);

    // Deactivate: blocks sign-in, records an audit row, keeps all records and the Member ID.
    await asAdmin.mutation(api.adminManagement.setMemberActive, {
      userId: seeded.memberA,
      active: false,
    });
    const afterDeactivate = await t.run(async (ctx) => ({
      user: await ctx.db.get(seeded.memberA),
      memberIds: await ctx.db.query("memberIds").collect(),
      profiles: await ctx.db.query("memberProfiles").collect(),
      credentials: await ctx.db.query("memberCredentials").collect(),
      audits: await ctx.db.query("auditLogs").collect(),
    }));
    expect(afterDeactivate.user?.suspended).toBe(true);
    expect(afterDeactivate.memberIds).toHaveLength(2);
    expect(afterDeactivate.profiles).toHaveLength(2);
    expect(afterDeactivate.credentials).toHaveLength(2);
    expect(afterDeactivate.memberIds.some((row) => row.memberId === "MH-PUN-MEM01")).toBe(true);
    expect(
      afterDeactivate.audits.some(
        (row) =>
          row.action === "member.deactivated" &&
          row.actorUserId === admin &&
          row.entityId === "MH-PUN-MEM01",
      ),
    ).toBe(true);
    await expect(
      t.withIdentity({ subject: seeded.memberA }).query(api.profiles.me, {}),
    ).rejects.toThrow(/suspended/);

    const suspendedList = await asAdmin.query(api.adminManagement.listMembers, {
      status: "suspended",
    });
    expect(suspendedList.map((row) => row.memberId)).toEqual(["MH-PUN-MEM01"]);

    // Re-activate: sign-in works again and Member ID is unchanged.
    await asAdmin.mutation(api.adminManagement.setMemberActive, {
      userId: seeded.memberA,
      active: true,
    });
    const me = await t
      .withIdentity({ subject: seeded.memberA })
      .query(api.profiles.me, {});
    expect(me?.memberId).toBe("MH-PUN-MEM01");

    // Admin accounts are protected from deactivation here.
    await expect(
      asAdmin.mutation(api.adminManagement.setMemberActive, {
        userId: seeded.admin2,
        active: false,
      }),
    ).rejects.toThrow(/Administrator accounts cannot/);
    await expect(
      asAdmin.mutation(api.adminManagement.setMemberActive, {
        userId: seeded.memberA,
        active: false,
      }),
    ).resolves.toBeTruthy();
    await expect(
      asAdmin.mutation(api.adminManagement.setMemberActive, { userId: admin, active: false }),
    ).rejects.toThrow(/Administrator accounts cannot/);
  });
});
