import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Hospital appointment tokens.
 *
 * A hospital sets the day's token limit and the requirement list. A donor books
 * one token, sees their turn number, and the hospital sees the queue. The limit
 * must hold, a donor cannot hold two tokens for the same day, and the booking
 * must queue the donor's confirmation email with its own animation template.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./appointments.ts": () => import("../src/convex/appointments"),
  "./camps.ts": () => import("../src/convex/camps"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;

const NOW = Date.now();
const TODAY_IST = new Date(NOW + 5.5 * 3_600_000).toISOString().slice(0, 10);

async function seedOrganization(t: TestApp, type: "hospital" | "blood_bank", name: string) {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("organizations", {
        orgId: `ORG-${name.replace(/\s+/g, "-")}`,
        type,
        name,
        contactPerson: "Contact Person",
        phone: "+911234567890",
        email: `${name.replace(/\s+/g, ".").toLowerCase()}@appt.test`,
        address: "1 Facility Road",
        city: "Pune",
        status: "verified",
        createdAt: NOW,
        updatedAt: NOW,
      }),
  );
}

async function seedStaff(
  t: TestApp,
  role: "hospital" | "blood_bank",
  organizationId: Awaited<ReturnType<typeof seedOrganization>>,
) {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("users", {
        name: `${role} staff`,
        email: `${role}-${Math.random().toString(36).slice(2, 8)}@appt.test`,
        role,
        roles: [role],
        organizationId,
        city: "Pune",
        profileCompleted: true,
        createdAt: NOW,
      }),
  );
}

async function seedDonor(t: TestApp, key: string, city = "Pune") {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: `Donor ${key}`,
      email: `${key}@appt.test`,
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city,
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("donorProfiles", {
      userId,
      donorId: `LL-D-${key.toUpperCase()}`,
      fullName: `Donor ${key}`,
      bloodGroup: "O+",
      dateOfBirth: "1994-05-10",
      phone: "+919876543210",
      email: `${key}@appt.test`,
      address: "12 MG Road",
      city,
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return userId;
  });
}

describe("hospital appointment tokens", () => {
  test("turn numbers, remaining tokens, requirements and the confirmation email", async () => {
    const t = convexTest(schema, modules);
    const hospitalId = await seedOrganization(t, "hospital", "City Hospital");
    const staff = await seedStaff(t, "hospital", hospitalId);
    const donorA = await seedDonor(t, "a");
    const donorB = await seedDonor(t, "b");
    const donorC = await seedDonor(t, "c");

    await t.withIdentity({ subject: staff }).mutation(api.appointments.saveSettings, {
      tokensPerDay: 2,
      requirements: "Photo ID and the last prescription",
    });

    const first = await t.withIdentity({ subject: donorA }).mutation(api.appointments.book, {
      organizationId: hospitalId,
      date: TODAY_IST,
    });
    expect(first.tokenNumber).toBe(1);
    expect(first.tokenLabel).toBe("1st");

    const second = await t.withIdentity({ subject: donorB }).mutation(api.appointments.book, {
      organizationId: hospitalId,
      date: TODAY_IST,
    });
    expect(second.tokenLabel).toBe("2nd");

    // The donor's confirmation email is queued with the appointment animation.
    const job = await t.run(
      async (ctx) =>
        await ctx.db
          .query("notificationJobs")
          .withIndex("by_user", (q) => q.eq("userId", donorA))
          .first(),
    );
    expect(job?.channel).toBe("email");
    expect(job?.emailTemplate).toBe("appointment");
    expect(job?.body).toContain("Your token");
    expect(job?.body).toContain("1st");
    expect(job?.body).toContain("Photo ID and the last prescription");

    // No more tokens for that day.
    await expect(
      t.withIdentity({ subject: donorC }).mutation(api.appointments.book, {
        organizationId: hospitalId,
        date: TODAY_IST,
      }),
    ).rejects.toThrow(/All tokens/);

    // The same donor cannot hold a second token that day.
    await expect(
      t.withIdentity({ subject: donorA }).mutation(api.appointments.book, {
        organizationId: hospitalId,
        date: TODAY_IST,
      }),
    ).rejects.toThrow(/already hold a token/);

    const board = await t.withIdentity({ subject: donorC }).query(api.appointments.searchHospitals, {
      search: "City",
      date: TODAY_IST,
    });
    expect(board.hospitals).toHaveLength(1);
    expect(board.hospitals[0].tokensPerDay).toBe(2);
    expect(board.hospitals[0].tokensBooked).toBe(2);
    expect(board.hospitals[0].tokensLeft).toBe(0);
    expect(board.hospitals[0].requirements).toBe("Photo ID and the last prescription");
    expect(board.hospitals[0].myTokenNumber).toBeNull();

    const mine = await t.withIdentity({ subject: donorA }).query(api.appointments.myAppointments, {});
    expect(mine[0].tokenLabel).toBe("1st");
    expect(mine[0].hospitalName).toBe("City Hospital");

    // A donor cannot change the hospital's token settings.
    await expect(
      t.withIdentity({ subject: donorA }).mutation(api.appointments.saveSettings, {
        tokensPerDay: 50,
        requirements: "Nothing at all",
      }),
    ).rejects.toThrow(/not authorized/);
  });

  test("cancelling a token frees it for the next donor", async () => {
    const t = convexTest(schema, modules);
    const hospitalId = await seedOrganization(t, "hospital", "Metro Hospital");
    const staff = await seedStaff(t, "hospital", hospitalId);
    const donorA = await seedDonor(t, "d");
    const donorB = await seedDonor(t, "e");

    await t.withIdentity({ subject: staff }).mutation(api.appointments.saveSettings, {
      tokensPerDay: 1,
      requirements: "Photo ID",
    });

    const booked = await t.withIdentity({ subject: donorA }).mutation(api.appointments.book, {
      organizationId: hospitalId,
      date: TODAY_IST,
    });
    await t.withIdentity({ subject: donorA }).mutation(api.appointments.cancel, {
      appointmentId: booked.appointmentId,
    });

    const next = await t.withIdentity({ subject: donorB }).mutation(api.appointments.book, {
      organizationId: hospitalId,
      date: TODAY_IST,
    });
    expect(next.tokenNumber).toBe(1);
    expect(next.tokenLabel).toBe("1st");
  });

  test("a camp announcement emails donors in the camp city only", async () => {
    const t = convexTest(schema, modules);
    const bankId = await seedOrganization(t, "blood_bank", "Pune Blood Bank");
    const staff = await seedStaff(t, "blood_bank", bankId);
    await seedDonor(t, "near", "Pune");
    await seedDonor(t, "far", "Delhi");

    await t.withIdentity({ subject: staff }).mutation(api.camps.createCamp, {
      title: "MG Road donation camp",
      description: "Walk in and give blood at the MG Road camp this Sunday.",
      venue: "MG Road Community Hall",
      city: "Pune",
      date: new Date(NOW + 3 * 86_400_000).toISOString().slice(0, 10),
      startTime: "09:00",
      endTime: "17:00",
      capacity: 60,
      organizer: "Pune Blood Bank",
    });

    const jobs = await t.run(async (ctx) => await ctx.db.query("notificationJobs").collect());
    expect(jobs).toHaveLength(1);
    expect(jobs[0].recipient).toBe("near@appt.test");
    expect(jobs[0].emailTemplate).toBe("camp");
    expect(jobs[0].body).toContain("MG Road Community Hall");
  });
});
