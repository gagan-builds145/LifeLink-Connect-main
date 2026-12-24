import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Doctor role. A hospital adds an existing account by email and donor ID, and
 * the doctor ID carries the first three letters of the hospital name. A doctor
 * who works at two hospitals can switch the active one.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./doctors.ts": () => import("../src/convex/doctors"),
  "./adminManagement.ts": () => import("../src/convex/adminManagement"),
  "./hospitalBeds.ts": () => import("../src/convex/hospitalBeds"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedHospital(t: TestApp, name: string, orgId: string) {
  const organizationId = await t.run(
    async (ctx) =>
      await ctx.db.insert("organizations", {
        orgId,
        type: "hospital",
        name,
        contactPerson: "Admin",
        phone: "+911234567890",
        email: `${orgId.toLowerCase()}@doctors.test`,
        address: "1 Clinic Road",
        city: "Pune",
        status: "verified",
        createdAt: NOW,
        updatedAt: NOW,
      }),
  );
  const staffId = await t.run(
    async (ctx) =>
      await ctx.db.insert("users", {
        name: `${name} staff`,
        email: `staff-${orgId.toLowerCase()}@doctors.test`,
        role: "hospital",
        roles: ["hospital"],
        organizationId,
        city: "Pune",
        profileCompleted: true,
        createdAt: NOW,
      }),
  );
  return staffId;
}

/** Gives a hospital account an unlocked admin session (gate tested separately). */
async function unlockAdmin(t: TestApp, userId: Awaited<ReturnType<typeof seedHospital>>) {
  await t.run(async (ctx) => {
    const user = await ctx.db.get(userId);
    if (!user?.organizationId) throw new Error("seed hospital has no organization");
    const existing = await ctx.db
      .query("hospitalAdminSessions")
      .withIndex("by_org_user", (q) =>
        q.eq("organizationId", user.organizationId!).eq("userId", userId),
      )
      .first();
    if (!existing) {
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId: user.organizationId,
        userId,
        expiresAt: Date.now() + 3_600_000,
        createdAt: Date.now(),
      });
    }
  });
}

/** An ordinary donor account that a hospital will add as a doctor. */
async function seedAdmin(t: TestApp) {
  return await t.run(async (ctx) =>
    await ctx.db.insert("users", {
      name: "LifeLink Verifier",
      email: "verifier@doctors.test",
      role: "admin",
      roles: ["admin"],
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

/** Approves a pending clinical staff profile through the real admin mutation. */
async function approveProfile(t: TestApp, adminId: Awaited<ReturnType<typeof seedAdmin>>, doctorId: string) {
  const profile = await t.run(async (ctx) =>
    await ctx.db
      .query("doctorProfiles")
      .withIndex("by_doctor_id", (q) => q.eq("doctorId", doctorId))
      .first(),
  );
  if (!profile) throw new Error(`No staff profile found for ${doctorId}`);
  await t
    .withIdentity({ subject: adminId })
    .mutation(api.adminManagement.reviewStaffApplication, {
      doctorProfileId: profile._id,
      decision: "approve",
    });
}

async function seedDoctorAccount(t: TestApp, email: string, donorId: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Dr. Meera Rao",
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
      fullName: "Dr. Meera Rao",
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

describe("doctor role added by a hospital", () => {
  test("the doctor ID uses the hospital's first three letters", async () => {
    const t = convexTest(schema, modules);
    const staffId = await seedHospital(t, "Ruby Hall Clinic", "ORG-RUBY");
    await unlockAdmin(t, staffId);
    const doctorId = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");

    const adminId = await seedAdmin(t);
    const added = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "Meera@Doctors.test",
      donorId: "ll-d-2001",
      registrationNumber: "MCR-KA-44821",
    });
    expect(added.doctorId).toBe("RUB-DOC-0001");
    expect(added.alreadyAdded).toBe(false);

    // New doctors stay pending until an administrator verifies the MCR number.
    const pendingUser = await t.run(async (ctx) => await ctx.db.get(doctorId));
    expect(pendingUser?.roles ?? []).not.toContain("doctor");
    await approveProfile(t, adminId, added.doctorId);

    const user = await t.run(async (ctx) => await ctx.db.get(doctorId));
    expect(user?.roles).toContain("doctor");
    // The active workspace stays the donor workspace so their donor pages keep working.
    expect(user?.role).toBe("community");

    const doctors = await t.withIdentity({ subject: staffId }).query(api.doctors.hospitalDoctors, {});
    expect(doctors).toHaveLength(1);
    expect(doctors[0].doctorId).toBe("RUB-DOC-0001");
    expect(doctors[0].donorId).toBe("LL-D-2001");

    // Adding the same doctor again at the same hospital changes nothing.
    const again = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "meera@doctors.test",
      donorId: "LL-D-2001",
      registrationNumber: "MCR-KA-44821",
    });
    expect(again).toEqual({ doctorId: "RUB-DOC-0001", alreadyAdded: true });
  });

  test("a doctor at two hospitals can switch between them", async () => {
    const t = convexTest(schema, modules);
    const first = await seedHospital(t, "Ruby Hall Clinic", "ORG-RUBY");
    const second = await seedHospital(t, "Aditya Hospital", "ORG-ADITYA");
    await unlockAdmin(t, first);
    await unlockAdmin(t, second);
    const doctorUser = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");

    const adminId = await seedAdmin(t);
    const firstAdded = await t.withIdentity({ subject: first }).mutation(api.doctors.addDoctor, {
      email: "meera@doctors.test",
      donorId: "LL-D-2001",
      registrationNumber: "MCR-KA-44821",
    });
    const secondAdded = await t
      .withIdentity({ subject: second })
      .mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-2001",
        registrationNumber: "MCR-KA-44821",
      });
    expect(secondAdded.doctorId).toBe("ADI-DOC-0001");
    await approveProfile(t, adminId, firstAdded.doctorId);
    await approveProfile(t, adminId, secondAdded.doctorId);

    const before = await t.withIdentity({ subject: doctorUser }).query(api.doctors.myDoctors, {});
    expect(before.hospitals).toHaveLength(2);
    expect(before.activeDoctorId).toBe("RUB-DOC-0001");

    const target = before.hospitals.find((row) => row.doctorId === "ADI-DOC-0001")!;
    await t.withIdentity({ subject: doctorUser }).mutation(api.doctors.switchHospital, {
      doctorProfileId: target._id,
    });

    const after = await t.withIdentity({ subject: doctorUser }).query(api.doctors.myDoctors, {});
    expect(after.activeDoctorId).toBe("ADI-DOC-0001");
    expect(after.hospitals.filter((row) => row.active).map((row) => row.doctorId)).toEqual([
      "ADI-DOC-0001",
    ]);
  });

  test("only hospital staff can add a doctor, and both fields must match", async () => {
    const t = convexTest(schema, modules);
    const staffId = await seedHospital(t, "Ruby Hall Clinic", "ORG-RUBY");
    await unlockAdmin(t, staffId);
    const doctorUser = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");
    const other = await seedDoctorAccount(t, "other@doctors.test", "LL-D-2002");

    await expect(
      t.withIdentity({ subject: doctorUser }).mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-2001",
        registrationNumber: "MCR-KA-44821",
      }),
    ).rejects.toThrow(/not authorized/);

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
        email: "nobody@doctors.test",
        donorId: "LL-D-2001",
        registrationNumber: "MCR-KA-44821",
      }),
    ).rejects.toThrow(/No account uses that email/);

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-9999",
        registrationNumber: "MCR-KA-44821",
      }),
    ).rejects.toThrow(/No donor/);

    // The donor ID belongs to another account.
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-2002",
        registrationNumber: "MCR-KA-44821",
      }),
    ).rejects.toThrow(/different account/);

    // A doctor cannot switch to a hospital that is not on their account.
    await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "meera@doctors.test",
      donorId: "LL-D-2001",
      registrationNumber: "MCR-KA-44821",
    });
    const otherRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(otherRows).toHaveLength(1);
    await expect(
      t.withIdentity({ subject: other }).mutation(api.doctors.switchHospital, {
        doctorProfileId: otherRows[0]._id,
      }),
    ).rejects.toThrow(/not authorized/);
  });

  test("nurse, compounder and ward boy are added the same way but never shown to donors", async () => {
    const t = convexTest(schema, modules);
    const staffId = await seedHospital(t, "Ruby Hall Clinic", "ORG-RUBY");
    await unlockAdmin(t, staffId);
    const doctorUser = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");
    const nurseUser = await seedDoctorAccount(t, "nurse@doctors.test", "LL-D-2003");
    const compounderUser = await seedDoctorAccount(t, "compounder@doctors.test", "LL-D-2004");
    const wardBoyUser = await seedDoctorAccount(t, "wardboy@doctors.test", "LL-D-2005");

    const nurse = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "nurse@doctors.test",
      donorId: "LL-D-2003",
      staffRole: "nurse",
      registrationNumber: "KSNC-77120",
    });
    expect(nurse.doctorId).toBe("RUB-NUR-0001");

    // Compounder and ward boy are the same role now ("ward boy").
    const compounder = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "compounder@doctors.test",
      donorId: "LL-D-2004",
      staffRole: "compounder",
    });
    expect(compounder.doctorId).toBe("RUB-WRD-0001");

    const wardBoy = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "wardboy@doctors.test",
      donorId: "LL-D-2005",
      staffRole: "ward_boy",
    });
    expect(wardBoy.doctorId).toBe("RUB-WRD-0002");

    // Doctors keep their own number series, even after other staff are added.
    const doctor = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "meera@doctors.test",
      donorId: "LL-D-2001",
      registrationNumber: "MCR-KA-44821",
    });
    expect(doctor.doctorId).toBe("RUB-DOC-0001");
    const adminId = await seedAdmin(t);
    await approveProfile(t, adminId, doctor.doctorId);

    // Non-doctors do not get the Doctor workspace (and its prescribing access).
    for (const userId of [nurseUser, compounderUser, wardBoyUser]) {
      const account = await t.run(async (ctx) => await ctx.db.get(userId));
      expect(account?.roles ?? []).not.toContain("doctor");
      expect(account?.role).toBe("community");
    }
    const doctorAccount = await t.run(async (ctx) => await ctx.db.get(doctorUser));
    expect(doctorAccount?.roles).toContain("doctor");

    // The same nurse can be added again without a duplicate. The same person
    // cannot hold two roles at this hospital.
    const again = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "nurse@doctors.test",
      donorId: "LL-D-2003",
      staffRole: "nurse",
      registrationNumber: "KSNC-77120",
    });
    expect(again).toEqual({ doctorId: "RUB-NUR-0001", alreadyAdded: true });
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
        email: "nurse@doctors.test",
        donorId: "LL-D-2003",
        staffRole: "doctor",
        registrationNumber: "MCR-KA-90001",
      }),
    ).rejects.toThrow(/already on this hospital's list as a nurse/);

    // The hospital list shows all four with their category.
    const rows = await t.withIdentity({ subject: staffId }).query(api.doctors.hospitalDoctors, {});
    expect(rows).toHaveLength(4);
    expect(rows.find((row) => row.doctorId === "RUB-NUR-0001")?.staffRole).toBe("nurse");
    expect(rows.find((row) => row.doctorId === "RUB-DOC-0001")?.staffRole).toBe("doctor");
    expect(rows.find((row) => row.doctorId === "RUB-WRD-0001")?.staffRole).toBe("ward_boy");

    // The hospital lists its beds.
    await t.withIdentity({ subject: staffId }).mutation(api.hospitalBeds.updateHospitalBeds, {
      beds: { general: 40, icu: 8 },
    });
    const org = await t.run(async (ctx) => (await ctx.db.query("organizations").collect())[0]);
    expect(org.beds).toEqual({ general: 40, icu: 8 });

    // Donors see only the doctor count and the bed counts, never other staff.
    const profile = await t
      .withIdentity({ subject: doctorUser })
      .query(api.doctors.publicHospitalProfile, { organizationId: org._id });
    expect(profile?.doctorCount).toBe(1);
    expect(profile?.doctors.map((row) => row.doctorId)).toEqual(["RUB-DOC-0001"]);
    expect(profile?.doctorTypes).toEqual([{ type: "Duty doctor", count: 1 }]);
    expect(profile?.beds).toEqual({ general: 40, icu: 8 });

    const care = await t
      .withIdentity({ subject: doctorUser })
      .query(api.doctors.recommendCare, { query: "ruby hall" });
    expect(care.hospitals).toHaveLength(1);
    expect(care.hospitals[0].doctorCount).toBe(1);
    expect(care.hospitals[0].doctors.map((row) => row.doctorId)).toEqual(["RUB-DOC-0001"]);
    expect(care.hospitals[0].beds).toEqual({ general: 40, icu: 8 });
  });

  test("only hospital staff can set bed counts, and values are validated", async () => {
    const t = convexTest(schema, modules);
    const staffId = await seedHospital(t, "Ruby Hall Clinic", "ORG-RUBY");
    await unlockAdmin(t, staffId);
    const donorUser = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");

    await expect(
      t.withIdentity({ subject: donorUser }).mutation(api.hospitalBeds.updateHospitalBeds, {
        beds: { general: 10 },
      }),
    ).rejects.toThrow(/not authorized/);

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalBeds.updateHospitalBeds, {
        beds: { icu: -1 },
      }),
    ).rejects.toThrow(/between 0 and 100000/);

    // Sending all fields empty clears the bed list back to "not listed".
    await t.withIdentity({ subject: staffId }).mutation(api.hospitalBeds.updateHospitalBeds, {
      beds: { general: 20.4 },
    });
    const org = await t.run(async (ctx) => (await ctx.db.query("organizations").collect())[0]);
    expect(org.beds).toEqual({ general: 20 });
    await t.withIdentity({ subject: staffId }).mutation(api.hospitalBeds.updateHospitalBeds, {
      beds: {},
    });
    const cleared = await t.run(async (ctx) => await ctx.db.get(org._id));
    expect(cleared?.beds).toBeUndefined();
  });
});
