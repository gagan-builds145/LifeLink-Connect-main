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
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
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

/** An ordinary donor account that a hospital will add as a doctor. */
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
    const doctorId = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");

    const added = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "Meera@Doctors.test",
      donorId: "ll-d-2001",
    });
    expect(added.doctorId).toBe("RUB-DOC-0001");
    expect(added.alreadyAdded).toBe(false);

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
    });
    expect(again).toEqual({ doctorId: "RUB-DOC-0001", alreadyAdded: true });
  });

  test("a doctor at two hospitals can switch between them", async () => {
    const t = convexTest(schema, modules);
    const first = await seedHospital(t, "Ruby Hall Clinic", "ORG-RUBY");
    const second = await seedHospital(t, "Aditya Hospital", "ORG-ADITYA");
    const doctorUser = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");

    await t.withIdentity({ subject: first }).mutation(api.doctors.addDoctor, {
      email: "meera@doctors.test",
      donorId: "LL-D-2001",
    });
    const secondAdded = await t
      .withIdentity({ subject: second })
      .mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-2001",
      });
    expect(secondAdded.doctorId).toBe("ADI-DOC-0001");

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
    const doctorUser = await seedDoctorAccount(t, "meera@doctors.test", "LL-D-2001");
    const other = await seedDoctorAccount(t, "other@doctors.test", "LL-D-2002");

    await expect(
      t.withIdentity({ subject: doctorUser }).mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-2001",
      }),
    ).rejects.toThrow(/not authorized/);

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
        email: "nobody@doctors.test",
        donorId: "LL-D-2001",
      }),
    ).rejects.toThrow(/No account uses that email/);

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-9999",
      }),
    ).rejects.toThrow(/No donor/);

    // The donor ID belongs to another account.
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
        email: "meera@doctors.test",
        donorId: "LL-D-2002",
      }),
    ).rejects.toThrow(/different account/);

    // A doctor cannot switch to a hospital that is not on their account.
    await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "meera@doctors.test",
      donorId: "LL-D-2001",
    });
    const otherRows = await t.run(async (ctx) => await ctx.db.query("doctorProfiles").collect());
    expect(otherRows).toHaveLength(1);
    await expect(
      t.withIdentity({ subject: other }).mutation(api.doctors.switchHospital, {
        doctorProfileId: otherRows[0]._id,
      }),
    ).rejects.toThrow(/not authorized/);
  });
});
