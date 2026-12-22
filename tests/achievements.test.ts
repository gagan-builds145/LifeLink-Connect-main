import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import type { Id } from "../src/convex/_generated/dataModel";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./achievements.ts": () => import("../src/convex/achievements"),
  "./family.ts": () => import("../src/convex/family"),
  "./lib/family.ts": () => import("../src/convex/lib/family"),
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/sendEmail.ts": () => import("../src/convex/lib/sendEmail"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedHospital(t: TestApp, name: string, orgId: string) {
  const organizationId = await t.run(async (ctx) =>
    ctx.db.insert("organizations", {
      orgId,
      type: "hospital",
      name,
      contactPerson: "Admin",
      phone: "+911234567890",
      email: `${orgId.toLowerCase()}@hospital.test`,
      address: "1 Hospital Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  const adminUserId = await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: `${name} admin`,
      email: `staff-${orgId.toLowerCase()}@hospital.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("hospitalAdminSessions", {
      organizationId,
      userId: adminUserId,
      expiresAt: Date.now() + 3_600_000,
      createdAt: Date.now(),
    });
  });
  return { organizationId, adminUserId };
}

async function seedAccount(t: TestApp, email: string, donorId: string, fullName: string) {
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
      dateOfBirth: "1992-04-12",
      gender: "Male",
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
    return { userId };
  });
}

async function seedStaff(
  t: TestApp,
  organizationId: Id<"organizations">,
  name: string,
  staffId: string,
  fullName: string,
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: fullName,
      email: `${staffId.toLowerCase()}@hospital.test`,
      role: "doctor",
      roles: ["doctor"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("doctorProfiles", {
      userId,
      doctorId: staffId,
      hospitalOrgId: organizationId,
      hospitalName: name,
      donorId: "LL-D-8399",
      fullName,
      email: `${staffId.toLowerCase()}@hospital.test`,
      active: true,
      staffRole: "doctor",
      createdAt: NOW,
    });
    return { userId };
  });
}

describe("hospital achievements and ID tags", () => {
  test("admin uploads an achievement and tags people by donor ID and staff ID", async () => {
    const t = convexTest(schema, modules);
    const first = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    const second = await seedHospital(t, "Ruby Clinic", "ORG-RUB");
    const donor = await seedAccount(t, "donor@ach.test", "LL-D-8301", "Asha Donor");
    const staff = await seedStaff(t, first.organizationId, "Sunrise Care", "SUN-DOC-0001", "Dr Ravi");
    await seedStaff(t, second.organizationId, "Ruby Clinic", "RUB-DOC-0001", "Dr Other");

    const created = await t
      .withIdentity({ subject: first.adminUserId })
      .mutation(api.achievements.createAchievement, {
        title: "1000 successful surgeries",
        description: "Our team completed 1000 surgeries with safe recovery.",
        achievedOn: "2026-12-01",
        tagIds: ["ll-d-8301", "sun-doc-0001", "LL-D-8301"],
      });
    expect(created.tags).toHaveLength(2);
    expect(created.tags[0]).toMatchObject({
      id: "LL-D-8301",
      name: "Asha Donor",
      kind: "donor",
      label: "Donor",
      userId: donor.userId,
    });
    expect(created.tags[1]).toMatchObject({
      id: "SUN-DOC-0001",
      name: "Dr Ravi",
      kind: "staff",
      label: "Doctor",
      userId: staff.userId,
    });

    // Tagged people receive a notification.
    const donorNotes = await t.run(async (ctx) =>
      ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", donor.userId))
        .collect(),
    );
    expect(
      donorNotes.some(
        (row) =>
          row.title === "You were tagged in a hospital achievement" &&
          row.body.includes("1000 successful surgeries") &&
          row.body.includes("LL-D-8301"),
      ),
    ).toBe(true);
    const staffNotes = await t.run(async (ctx) =>
      ctx.db
        .query("notifications")
        .withIndex("by_user", (q) => q.eq("userId", staff.userId))
        .collect(),
    );
    expect(staffNotes.some((row) => row.title === "You were tagged in a hospital achievement")).toBe(true);

    // The hospital admin list shows it with tagged people.
    const list = await t
      .withIdentity({ subject: first.adminUserId })
      .query(api.achievements.listHospitalAchievements, {});
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe("1000 successful surgeries");
    expect(list[0].achievedOn).toBe("2026-12-01");
    expect(list[0].tags.map((tag) => tag.id)).toEqual(["LL-D-8301", "SUN-DOC-0001"]);
    expect(list[0].createdByName).toBe("Sunrise Care admin");

    // Donors see recent verified hospital achievements.
    const recent = await t
      .withIdentity({ subject: donor.userId })
      .query(api.achievements.recentAchievements, { limit: 4 });
    expect(recent).toHaveLength(1);
    expect(recent[0].organizationName).toBe("Sunrise Care");
    expect(recent[0].title).toBe("1000 successful surgeries");

    // Invalid IDs are rejected clearly.
    await expect(
      t
        .withIdentity({ subject: first.adminUserId })
        .mutation(api.achievements.createAchievement, {
          title: "Bad tag",
          description: "This should fail.",
          tagIds: ["LL-D-9999"],
        }),
    ).rejects.toThrow(/No donor, staff or LifeLink account/);
    // Staff of another hospital cannot be tagged by this hospital.
    await expect(
      t
        .withIdentity({ subject: first.adminUserId })
        .mutation(api.achievements.createAchievement, {
          title: "Other staff tag",
          description: "This should fail too.",
          tagIds: ["RUB-DOC-0001"],
        }),
    ).rejects.toThrow(/belongs to another hospital/);

    // Another hospital cannot see or delete this achievement.
    const secondList = await t
      .withIdentity({ subject: second.adminUserId })
      .query(api.achievements.listHospitalAchievements, {});
    expect(secondList).toHaveLength(0);
    await expect(
      t
        .withIdentity({ subject: second.adminUserId })
        .mutation(api.achievements.deleteAchievement, {
          achievementId: created.achievementId,
        }),
    ).rejects.toThrow(/not from this hospital/);

    // Donors cannot upload achievements.
    await expect(
      t
        .withIdentity({ subject: donor.userId })
        .mutation(api.achievements.createAchievement, {
          title: "Not allowed",
          description: "A donor cannot upload hospital achievements.",
          tagIds: [],
        }),
    ).rejects.toThrow(/not authorized/i);

    // The hospital can delete its achievement.
    await t
      .withIdentity({ subject: first.adminUserId })
      .mutation(api.achievements.deleteAchievement, {
        achievementId: created.achievementId,
      });
    const afterDelete = await t
      .withIdentity({ subject: first.adminUserId })
      .query(api.achievements.listHospitalAchievements, {});
    expect(afterDelete).toHaveLength(0);
    const recentAfter = await t
      .withIdentity({ subject: donor.userId })
      .query(api.achievements.recentAchievements, {});
    expect(recentAfter).toHaveLength(0);
  });
});
