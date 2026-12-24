import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./members.ts": () => import("../src/convex/members"),
  "./profiles.ts": () => import("../src/convex/profiles"),
  "./memberRecords.ts": () => import("../src/convex/memberRecords"),
  "./bloodTests.ts": () => import("../src/convex/bloodTests"),
  "./community.ts": () => import("../src/convex/community"),
  "./doctors.ts": () => import("../src/convex/doctors"),
  "./adminManagement.ts": () => import("../src/convex/adminManagement"),
  "./pharmacy.ts": () => import("../src/convex/pharmacy"),
  "./hospitalBeds.ts": () => import("../src/convex/hospitalBeds"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/family.ts": () => import("../src/convex/lib/family"),
  "./lib/memberCompletion.ts": () => import("../src/convex/lib/memberCompletion"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./lib/memberIdentity.ts": () => import("../src/convex/lib/memberIdentity"),
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/password.ts": () => import("../src/convex/lib/password"),
  "./lib/sendEmail.ts": () => import("../src/convex/lib/sendEmail"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const VALID_PASSWORD = "LifeLink@2026";

async function seedLegacyMember(
  t: TestApp,
  options: { email: string; role?: "community" | "donor"; donorId?: string; withProfiles?: boolean } = {
    email: "legacy@example.com",
  },
) {
  const donorId = options.donorId ?? "LL-D-LEG0001";
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Legacy Member",
      email: options.email,
      role: options.role ?? "community",
      roles: [options.role ?? "community", "member"],
      phone: "+919876500001",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW - 400 * 86_400_000,
    });
    const donorProfileId = await ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName: "Legacy Member",
      bloodGroup: "O+",
      dateOfBirth: "1988-01-01",
      phone: "+919876500001",
      email: options.email,
      address: "12 Old Road",
      city: "Pune",
      available: true,
      shareContact: true,
      createdAt: NOW - 300 * 86_400_000,
      updatedAt: NOW - 30 * 86_400_000,
    });
    const lifeId = await ctx.db.insert("lifeLinkIds", {
      userId,
      lifeLinkId: donorId,
      roleAtCreation: "DONOR",
      createdAt: NOW - 400 * 86_400_000,
    });
    const notificationId = await ctx.db.insert("notifications", {
      userId,
      title: "Legacy health activity",
      body: "This record must remain linked after Member ID generation.",
      kind: "system",
      read: false,
      createdAt: NOW - 100 * 86_400_000,
    });
    let memberProfileId: string | null = null;
    if (options.withProfiles) {
      memberProfileId = await ctx.db.insert("memberProfiles", {
        userId,
        fullName: "Legacy Member",
        phone: "+919876500001",
        dateOfBirth: "1988-01-01",
        state: "Maharashtra",
        district: "Pune",
        pincode: "411001",
        aadhaarToken: "v1$legacy$token",
        aadhaarLast4: "0000",
        createdAt: NOW - 200 * 86_400_000,
        updatedAt: NOW - 200 * 86_400_000,
      });
    }
    return { userId, donorProfileId, lifeId, notificationId, memberProfileId, donorId };
  });
}

async function seedValidMember(
  t: TestApp,
  options: { email: string; memberId?: string; role?: "community" | "donor" } = {
    email: "valid@example.com",
  },
) {
  const memberId = options.memberId ?? "KA-BEN-AB12C";
  const [stateCode, districtCode] = memberId.split("-");
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Valid Member",
      email: options.email,
      role: options.role ?? "community",
      roles: [options.role ?? "community", "member"],
      phone: "+919876500002",
      city: "Bengaluru",
      profileCompleted: true,
      createdAt: NOW - 10 * 86_400_000,
    });
    const memberIdRow = await ctx.db.insert("memberIds", {
      userId,
      memberId,
      stateCode,
      districtCode,
      legacyId: "LL-D-OLD0001",
      roleAtCreation: "member",
      createdAt: NOW - 9 * 86_400_000,
    });
    const memberProfileId = await ctx.db.insert("memberProfiles", {
      userId,
      fullName: "Valid Member",
      phone: "+919876500002",
      dateOfBirth: "1992-04-15",
      state: "Karnataka",
      district: "Bengaluru",
      pincode: "560001",
      aadhaarToken: "v1$valid$token",
      aadhaarLast4: "1234",
      createdAt: NOW - 9 * 86_400_000,
      updatedAt: NOW - 9 * 86_400_000,
    });
    return { userId, memberIdRow, memberProfileId, memberId };
  });
}

async function seedStaff(t: TestApp, role: "admin" | "hospital" | "doctor" | "nurse") {
  return await t.run(async (ctx) =>
    await ctx.db.insert("users", {
      name: `${role} user`,
      email: `${role}@legacy.test`,
      role,
      roles: role === "doctor" || role === "nurse" ? [role, "community"] : [role],
      profileCompleted: true,
      createdAt: NOW - 50 * 86_400_000,
    }),
  );
}

describe("legacy Member eligibility", () => {
  test("a legacy Member without an updated Member ID must complete the profile", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedLegacyMember(t);
    const asMember = t.withIdentity({ subject: seeded.userId });

    const status = await asMember.query(api.members.memberCompletionStatus, {});
    expect(status.required).toBe(true);
    expect(status.completed).toBe(false);

    // Member dashboard data is refused until completion.
    await expect(asMember.query(api.members.mySettings, {})).rejects.toThrow(/complete your profile/i);
    await expect(asMember.query(api.members.myPrescriptions, {})).rejects.toThrow(/complete your profile/i);
    await expect(asMember.query(api.members.myMemberGeography, {})).rejects.toThrow(/complete your profile/i);
    await expect(asMember.query(api.community.overview, {})).rejects.toThrow(/complete your profile/i);
    await expect(asMember.query(api.community.activity, {})).rejects.toThrow(/complete your profile/i);
    await expect(asMember.query(api.memberRecords.myHospitalBills, {})).rejects.toThrow(/complete your profile/i);
    await expect(asMember.query(api.memberRecords.myHospitalReports, {})).rejects.toThrow(/complete your profile/i);
    await expect(asMember.query(api.bloodTests.myBookings, {})).rejects.toThrow(/complete your profile/i);
    await expect(
      asMember.mutation(api.members.updateMemberProfile, { state: "Karnataka", district: "Bengaluru", pincode: "560001" }),
    ).rejects.toThrow(/complete your profile/i);
  });

  test("legacy donor role and old-format memberIds rows are eligible; migrated valid IDs are not", async () => {
    const t = convexTest(schema, modules);
    const donor = await seedLegacyMember(t, { email: "donor.legacy@example.com", role: "donor", donorId: "LL-D-LEG0002" });
    expect((await t.withIdentity({ subject: donor.userId }).query(api.members.memberCompletionStatus, {})).required).toBe(true);

    const oldRowUser = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Old Row Member",
        email: "oldrow@example.com",
        role: "community",
        roles: ["community"],
        profileCompleted: true,
        createdAt: NOW - 100 * 86_400_000,
      });
      await ctx.db.insert("memberIds", {
        userId,
        memberId: "LL-D-OLDROW1",
        stateCode: "MH",
        districtCode: "PUN",
        roleAtCreation: "donor",
        createdAt: NOW - 100 * 86_400_000,
      });
      return userId;
    });
    const oldStatus = await t.withIdentity({ subject: oldRowUser }).query(api.members.memberCompletionStatus, {});
    expect(oldStatus.required).toBe(true);

    const valid = await seedValidMember(t, { email: "valid.migrated@example.com" });
    const validStatus = await t.withIdentity({ subject: valid.userId }).query(api.members.memberCompletionStatus, {});
    expect(validStatus.required).toBe(false);
    expect(validStatus.completed).toBe(true);
    expect(validStatus.memberId).toBe(valid.memberId);
    expect(await t.withIdentity({ subject: valid.userId }).query(api.members.mySettings, {})).toBeDefined();
  });

  test("valid Member ID via lifeLinkIds without a memberIds row is never regenerated", async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Geographic Link",
        email: "geolink@example.com",
        role: "community",
        roles: ["community"],
        profileCompleted: true,
        createdAt: NOW,
      });
      await ctx.db.insert("lifeLinkIds", {
        userId,
        lifeLinkId: "TN-CHE-9X8Y7",
        roleAtCreation: "DONOR",
        createdAt: NOW,
      });
      return { userId };
    });
    const asUser = t.withIdentity({ subject: userId });
    const before = await asUser.query(api.members.memberCompletionStatus, {});
    expect(before.required).toBe(false);
    expect(before.memberId).toBe("TN-CHE-9X8Y7");

    const called = await asUser.mutation(api.members.completeLegacyMemberProfile, {
      state: "Karnataka",
      district: "Bengaluru",
      pincode: "560001",
    });
    expect(called.memberId).toBe("TN-CHE-9X8Y7");
    expect(called.alreadyCompleted).toBe(true);
    const rows = await t.run((ctx) => ctx.db.query("memberIds").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].memberId).toBe("TN-CHE-9X8Y7");
    expect(rows[0].legacyId).toBeUndefined();
  });

  test("staff and administrator workspaces are not gated and cannot use the Member completion", async () => {
    const t = convexTest(schema, modules);
    for (const role of ["admin", "hospital", "doctor", "nurse"] as const) {
      const userId = await seedStaff(t, role);
      const asStaff = t.withIdentity({ subject: userId });
      const status = await asStaff.query(api.members.memberCompletionStatus, {});
      expect(status.required).toBe(false);
      expect(status.completed).toBe(true);
      const me = await asStaff.query(api.profiles.me, {});
      expect(me.user.role).toBe(role);
      await expect(
        asStaff.mutation(api.members.completeLegacyMemberProfile, {
          state: "Karnataka",
          district: "Bengaluru",
          pincode: "560001",
        }),
      ).rejects.toThrow(/only for member accounts/i);
      const rows = await t.run((ctx) => ctx.db.query("memberIds").collect());
      expect(rows).toHaveLength(0);
    }
  });

  test("newly registered Members keep the existing flow and never see the form", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedStaff(t, "admin"); // unrelated account
    expect(userId).toBeTruthy();
    const newUserId = await t.run((ctx) =>
      ctx.db.insert("users", {
        name: "New Account",
        email: "new.member@example.com",
        role: "user",
        roles: ["user"],
        createdAt: NOW,
      }),
    );
    const asNew = t.withIdentity({ subject: newUserId });
    const before = await asNew.query(api.members.memberCompletionStatus, {});
    expect(before.required).toBe(false);

    const registered = await asNew.mutation(api.members.registerMember, {
      fullName: "Asha Rao",
      phone: "+91 98765 43210",
      aadhaar: "234123412346",
      dateOfBirth: "1992-04-15",
      state: "Karnataka",
      district: "Bengaluru",
      pincode: "560001",
      password: VALID_PASSWORD,
      passwordConfirm: VALID_PASSWORD,
    });
    expect(registered.memberId).toMatch(/^KA-BEN-[A-Z0-9]{5}$/);
    const after = await asNew.query(api.members.memberCompletionStatus, {});
    expect(after.required).toBe(false);
    expect(after.memberId).toBe(registered.memberId);
    expect((await asNew.query(api.members.mySettings, {})).memberId).toBe(registered.memberId);
  });
});

describe("validation and Member ID generation", () => {
  test("empty, invalid and mismatched State, District and PIN Code are rejected without writes", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedLegacyMember(t);
    const asMember = t.withIdentity({ subject: seeded.userId });
    const cases: Array<{ args: { state: string; district: string; pincode: string }; message: RegExp }> = [
      { args: { state: "", district: "", pincode: "" }, message: /state/i },
      { args: { state: "Karnataka", district: "", pincode: "560001" }, message: /district/i },
      { args: { state: "Karnataka", district: "Bengaluru", pincode: "" }, message: /pin code/i },
      { args: { state: "Karnataka", district: "Bengaluru", pincode: "5600" }, message: /6-digit pin code/i },
      { args: { state: "Karnataka", district: "Bengaluru", pincode: "56000A" }, message: /6-digit pin code/i },
      { args: { state: "Karnataka", district: "Bengaluru", pincode: "5600011" }, message: /pin code/i },
      { args: { state: "Atlantis", district: "Bengaluru", pincode: "560001" }, message: /state/i },
      { args: { state: "Karnataka", district: "Chennai", pincode: "600001" }, message: /district/i },
      { args: { state: "Karnataka", district: "Bengaluru", pincode: "600001" }, message: /pin code/i },
      { args: { state: "Karnataka", district: "Bengaluru", pincode: "000000" }, message: /pin code/i },
    ];
    for (const item of cases) {
      await expect(asMember.mutation(api.members.completeLegacyMemberProfile, item.args)).rejects.toThrow(
        item.message,
      );
    }
    const state = await t.run(async (ctx) => ({
      ids: await ctx.db.query("memberIds").collect(),
      user: await ctx.db.get(seeded.userId),
      donor: await ctx.db.get(seeded.donorProfileId),
    }));
    expect(state.ids).toHaveLength(0);
    expect(state.user?.legacyProfileCompleted).toBeUndefined();
    expect(state.user?.legacyProfileCompletedAt).toBeUndefined();
    expect(state.donor?.state).toBeUndefined();
    expect(state.donor?.donorId).toBe(seeded.donorId);
  });

  test("successful submission saves location, generates exactly one ID and preserves history", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedLegacyMember(t, { email: "success@example.com", withProfiles: true });
    const asMember = t.withIdentity({ subject: seeded.userId });

    const result = await asMember.mutation(api.members.completeLegacyMemberProfile, {
      state: "Karnataka",
      district: "Bengaluru",
      pincode: "560001",
    });
    expect(result.memberId).toMatch(/^KA-BEN-[A-Z0-9]{5}$/);
    expect(result.stateCode).toBe("KA");
    expect(result.districtCode).toBe("BEN");
    expect(result.alreadyCompleted).toBe(false);
    expect(result.completedAt).toBeNumber();

    const db = await t.run(async (ctx) => ({
      rows: await ctx.db.query("memberIds").collect(),
      user: await ctx.db.get(seeded.userId),
      donor: await ctx.db.get(seeded.donorProfileId),
      life: await ctx.db.get(seeded.lifeId),
      notification: await ctx.db.get(seeded.notificationId),
      profile: await ctx.db.get(seeded.memberProfileId!),
      audits: await ctx.db.query("auditLogs").collect(),
    }));
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].userId).toBe(seeded.userId);
    expect(db.rows[0].memberId).toBe(result.memberId);
    expect(db.rows[0].stateCode).toBe("KA");
    expect(db.rows[0].districtCode).toBe("BEN");
    expect(db.rows[0].legacyId).toBe("LL-D-LEG0001");
    expect(db.user?.legacyProfileCompleted).toBe(true);
    expect(db.user?.legacyProfileCompletedAt).toBe(result.completedAt);
    expect(db.user?.city).toBe("Bengaluru");
    expect(db.donor?.state).toBe("Karnataka");
    expect(db.donor?.district).toBe("Bengaluru");
    expect(db.donor?.pincode).toBe("560001");
    expect(db.donor?.donorId).toBe("LL-D-LEG0001");
    expect(db.donor?.bloodGroup).toBe("O+");
    expect(db.life?.lifeLinkId).toBe("LL-D-LEG0001");
    expect(db.notification?.title).toBe("Legacy health activity");
    expect(db.profile?.state).toBe("Karnataka");
    expect(db.profile?.district).toBe("Bengaluru");
    expect(db.profile?.pincode).toBe("560001");
    expect(db.audits.some((row) => row.action === "member.legacy_profile_completed")).toBe(true);

    // Completion persists on the backend for any later session/device.
    const status = await t.withIdentity({ subject: seeded.userId }).query(api.members.memberCompletionStatus, {});
    expect(status.required).toBe(false);
    expect(status.completed).toBe(true);
    expect(status.memberId).toBe(result.memberId);
    expect(status.completedAt).toBe(result.completedAt);

    // Dashboard access opens after completion and records still resolve.
    expect(await asMember.query(api.members.mySettings, {})).toBeDefined();
    expect(await asMember.query(api.memberRecords.myHospitalBills, {})).toEqual([]);
    expect(await asMember.query(api.bloodTests.myBookings, {})).toEqual([]);
    expect(await asMember.query(api.community.overview, {})).toBeDefined();
  });

  test("old-format memberIds row is upgraded in place and keeps the previous ID as legacyId", async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Old Row Member",
        email: "upgrade@example.com",
        role: "community",
        roles: ["community"],
        profileCompleted: true,
        createdAt: NOW - 100 * 86_400_000,
      });
      await ctx.db.insert("memberIds", {
        userId,
        memberId: "LL-D-OLDROW1",
        stateCode: "MH",
        districtCode: "PUN",
        roleAtCreation: "donor",
        createdAt: NOW - 100 * 86_400_000,
      });
      await ctx.db.insert("donorProfiles", {
        userId,
        donorId: "LL-D-OLDROW1",
        fullName: "Old Row Member",
        bloodGroup: "A+",
        dateOfBirth: "1990-01-01",
        phone: "+919876500009",
        email: "upgrade@example.com",
        address: "1 Old Street",
        city: "Pune",
        available: true,
        shareContact: false,
        createdAt: NOW - 90 * 86_400_000,
        updatedAt: NOW - 90 * 86_400_000,
      });
      return userId;
    });
    const asUser = t.withIdentity({ subject: userId });
    expect((await asUser.query(api.members.memberCompletionStatus, {})).required).toBe(true);

    const result = await asUser.mutation(api.members.completeLegacyMemberProfile, {
      state: "Tamil Nadu",
      district: "Chennai",
      pincode: "600001",
    });
    expect(result.memberId).toMatch(/^TN-CHE-[A-Z0-9]{5}$/);
    const rows = await t.run((ctx) => ctx.db.query("memberIds").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].memberId).toBe(result.memberId);
    expect(rows[0].legacyId).toBe("LL-D-OLDROW1");
    const donor = await t.run((ctx) =>
      ctx.db.query("donorProfiles").withIndex("by_user", (q) => q.eq("userId", userId)).unique(),
    );
    expect(donor?.donorId).toBe("LL-D-OLDROW1");
  });

  test("repeated submissions are idempotent and never change the generated ID", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedLegacyMember(t, { email: "repeat@example.com", withProfiles: true });
    const asMember = t.withIdentity({ subject: seeded.userId });
    const first = await asMember.mutation(api.members.completeLegacyMemberProfile, {
      state: "Karnataka",
      district: "Bengaluru",
      pincode: "560001",
    });
    const second = await asMember.mutation(api.members.completeLegacyMemberProfile, {
      state: "Tamil Nadu",
      district: "Chennai",
      pincode: "600001",
    });
    expect(second.memberId).toBe(first.memberId);
    expect(second.alreadyCompleted).toBe(true);
    expect(second.completedAt).toBe(first.completedAt);
    const db = await t.run(async (ctx) => ({
      rows: await ctx.db.query("memberIds").collect(),
      user: await ctx.db.get(seeded.userId),
      donor: await ctx.db.get(seeded.donorProfileId),
      profile: await ctx.db.get(seeded.memberProfileId!),
    }));
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].memberId).toBe(first.memberId);
    expect(db.user?.legacyProfileCompletedAt).toBe(first.completedAt);
    expect(db.donor?.state).toBe("Karnataka");
    expect(db.profile?.district).toBe("Bengaluru");
  });

  test("simultaneous submissions for one account and across accounts never create duplicate IDs", async () => {
    const t = convexTest(schema, modules);
    const single = await seedLegacyMember(t, { email: "concurrent.one@example.com", donorId: "LL-D-CON001" });
    const asSingle = t.withIdentity({ subject: single.userId });
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        asSingle.mutation(api.members.completeLegacyMemberProfile, {
          state: "Karnataka",
          district: "Bengaluru",
          pincode: "560001",
        }),
      ),
    );
    expect(new Set(results.map((row) => row.memberId)).size).toBe(1);
    const singleRows = await t.run(async (ctx) =>
      (await ctx.db.query("memberIds").collect()).filter((row) => row.userId === single.userId),
    );
    expect(singleRows).toHaveLength(1);

    const users = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        seedLegacyMember(t, {
          email: `concurrent.many.${index}@example.com`,
          donorId: `LL-D-MANY${index}`,
        }),
      ),
    );
    const manyResults = await Promise.all(
      users.map((user) =>
        t.withIdentity({ subject: user.userId }).mutation(api.members.completeLegacyMemberProfile, {
          state: "Maharashtra",
          district: "Pune",
          pincode: "411001",
        }),
      ),
    );
    const ids = manyResults.map((row) => row.memberId);
    expect(ids.every((id) => /^MH-PUN-[A-Z0-9]{5}$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    const allRows = await t.run((ctx) => ctx.db.query("memberIds").collect());
    expect(allRows).toHaveLength(9);
    expect(new Set(allRows.map((row) => row.memberId)).size).toBe(9);
  });
});

describe("pre-existing valid IDs and duplicate identity rows", () => {
  test("a seeded current Member ID is never gated, even without the completion flag", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedValidMember(t, { email: "seeded.before.change@example.com" });
    const user = await t.run((ctx) => ctx.db.get(seeded.userId));
    expect(user?.legacyProfileCompleted).toBeUndefined();

    const asMember = t.withIdentity({ subject: seeded.userId });
    const status = await asMember.query(api.members.memberCompletionStatus, {});
    expect(status.required).toBe(false);
    expect(status.completed).toBe(true);
    expect(status.memberId).toBe(seeded.memberId);
    const me = await asMember.query(api.profiles.me, {});
    expect(me.memberId).toBe(seeded.memberId);
  });

  test("a valid current ID in donorProfiles alone is accepted", async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Seeded Donor ID",
        email: "donor.id.current@example.com",
        role: "community",
        roles: ["community"],
        profileCompleted: true,
        createdAt: NOW - 20 * 86_400_000,
      });
      await ctx.db.insert("lifeLinkIds", {
        userId,
        lifeLinkId: "LL-D-OLDDONOR",
        roleAtCreation: "DONOR",
        createdAt: NOW - 20 * 86_400_000,
      });
      await ctx.db.insert("donorProfiles", {
        userId,
        donorId: "TN-CHE-AB12C",
        fullName: "Seeded Donor ID",
        bloodGroup: "O+",
        dateOfBirth: "1990-01-01",
        phone: "+919876500011",
        email: "donor.id.current@example.com",
        address: "1 Old Street",
        city: "Chennai",
        available: true,
        shareContact: false,
        createdAt: NOW - 19 * 86_400_000,
        updatedAt: NOW - 19 * 86_400_000,
      });
      return { userId };
    });
    const asMember = t.withIdentity({ subject: userId });
    const status = await asMember.query(api.members.memberCompletionStatus, {});
    expect(status.required).toBe(false);
    expect(status.memberId).toBe("TN-CHE-AB12C");
    const me = await asMember.query(api.profiles.me, {});
    expect(me.memberId).toBe("TN-CHE-AB12C");
    expect((await asMember.query(api.members.mySettings, {})).memberId).toBe("TN-CHE-AB12C");
  });

  test("duplicate memberIds rows with a valid row are tolerated and the valid ID wins", async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Duplicate Rows Member",
        email: "dups.valid@example.com",
        role: "community",
        roles: ["community", "member"],
        profileCompleted: true,
        createdAt: NOW - 50 * 86_400_000,
      });
      await ctx.db.insert("memberIds", {
        userId,
        memberId: "LL-D-DUP001",
        stateCode: "MH",
        districtCode: "PUN",
        roleAtCreation: "donor",
        createdAt: NOW - 50 * 86_400_000,
      });
      await ctx.db.insert("memberIds", {
        userId,
        memberId: "KA-BEN-AB12C",
        stateCode: "KA",
        districtCode: "BEN",
        roleAtCreation: "member",
        createdAt: NOW - 40 * 86_400_000,
      });
      await ctx.db.insert("donorProfiles", {
        userId,
        donorId: "LL-D-DUP001",
        fullName: "Duplicate Rows Member",
        bloodGroup: "B+",
        dateOfBirth: "1991-01-01",
        phone: "+919876500012",
        address: "2 Duplicate Lane",
        city: "Pune",
        available: true,
        shareContact: false,
        createdAt: NOW - 50 * 86_400_000,
        updatedAt: NOW - 50 * 86_400_000,
      });
      return { userId };
    });
    const asMember = t.withIdentity({ subject: userId });
    const status = await asMember.query(api.members.memberCompletionStatus, {});
    expect(status.required).toBe(false);
    expect(status.completed).toBe(true);
    expect(status.memberId).toBe("KA-BEN-AB12C");

    const me = await asMember.query(api.profiles.me, {});
    expect(me.memberId).toBe("KA-BEN-AB12C");
    expect((await asMember.query(api.members.mySettings, {})).memberId).toBe("KA-BEN-AB12C");
    expect((await asMember.query(api.members.myMemberGeography, {})).memberId).toBe("KA-BEN-AB12C");
    expect(await asMember.query(api.community.overview, {})).toBeDefined();
  });

  test("duplicate memberIds rows with no valid ID still load status and can complete", async () => {
    const t = convexTest(schema, modules);
    const { userId, donorProfileId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Duplicate Legacy",
        email: "dups.legacy@example.com",
        role: "community",
        roles: ["community"],
        profileCompleted: true,
        createdAt: NOW - 80 * 86_400_000,
      });
      await ctx.db.insert("memberIds", {
        userId,
        memberId: "LL-D-ONE001",
        stateCode: "MH",
        districtCode: "PUN",
        roleAtCreation: "donor",
        createdAt: NOW - 80 * 86_400_000,
      });
      await ctx.db.insert("memberIds", {
        userId,
        memberId: "LL-D-TWO002",
        stateCode: "MH",
        districtCode: "PUN",
        roleAtCreation: "donor",
        createdAt: NOW - 70 * 86_400_000,
      });
      const donorProfileId = await ctx.db.insert("donorProfiles", {
        userId,
        donorId: "LL-D-ONE001",
        fullName: "Duplicate Legacy",
        bloodGroup: "A+",
        dateOfBirth: "1989-01-01",
        phone: "+919876500013",
        address: "3 Legacy Road",
        city: "Pune",
        available: true,
        shareContact: false,
        createdAt: NOW - 80 * 86_400_000,
        updatedAt: NOW - 80 * 86_400_000,
      });
      return { userId, donorProfileId };
    });
    const asMember = t.withIdentity({ subject: userId });
    const before = await asMember.query(api.members.memberCompletionStatus, {});
    expect(before.required).toBe(true);
    expect(before.completed).toBe(false);

    const result = await asMember.mutation(api.members.completeLegacyMemberProfile, {
      state: "Karnataka",
      district: "Bengaluru",
      pincode: "560001",
    });
    expect(result.memberId).toMatch(/^KA-BEN-[A-Z0-9]{5}$/);

    const rows = await t.run((ctx) => ctx.db.query("memberIds").collect());
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.memberId === result.memberId)).toHaveLength(1);
    const donor = await t.run((ctx) => ctx.db.get(donorProfileId));
    expect(donor?.donorId).toBe("LL-D-ONE001");
    expect(donor?.state).toBe("Karnataka");

    const after = await asMember.query(api.members.memberCompletionStatus, {});
    expect(after.required).toBe(false);
    expect(after.memberId).toBe(result.memberId);
    const me = await asMember.query(api.profiles.me, {});
    expect(me.memberId).toBe(result.memberId);
    expect((await asMember.query(api.members.mySettings, {})).memberId).toBe(result.memberId);
  });

  test("duplicate lifeLinkIds and duplicate donorProfiles rows do not crash status", async () => {
    const t = convexTest(schema, modules);
    const { userId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Duplicate Profiles",
        email: "dups.profiles@example.com",
        role: "community",
        roles: ["community"],
        profileCompleted: true,
        createdAt: NOW - 60 * 86_400_000,
      });
      await ctx.db.insert("lifeLinkIds", {
        userId,
        lifeLinkId: "MH-PUN-AB12C",
        roleAtCreation: "DONOR",
        createdAt: NOW - 60 * 86_400_000,
      });
      await ctx.db.insert("lifeLinkIds", {
        userId,
        lifeLinkId: "LL-D-DUPLIFE",
        roleAtCreation: "DONOR",
        createdAt: NOW - 59 * 86_400_000,
      });
      await ctx.db.insert("donorProfiles", {
        userId,
        donorId: "LL-D-DUPDONOR",
        fullName: "Duplicate Profiles",
        bloodGroup: "O+",
        dateOfBirth: "1990-01-01",
        phone: "+919876500014",
        address: "4 Duplicate Road",
        city: "Pune",
        available: true,
        shareContact: false,
        createdAt: NOW - 60 * 86_400_000,
        updatedAt: NOW - 60 * 86_400_000,
      });
      await ctx.db.insert("donorProfiles", {
        userId,
        donorId: "LL-D-DUPDONOR2",
        fullName: "Duplicate Profiles",
        bloodGroup: "O+",
        dateOfBirth: "1990-01-01",
        phone: "+919876500014",
        address: "4 Duplicate Road",
        city: "Pune",
        state: "Maharashtra",
        district: "Pune",
        pincode: "411001",
        available: false,
        shareContact: false,
        createdAt: NOW - 55 * 86_400_000,
        updatedAt: NOW - 55 * 86_400_000,
      });
      return { userId };
    });
    const status = await t
      .withIdentity({ subject: userId })
      .query(api.members.memberCompletionStatus, {});
    // The valid lifeLinkId wins over the duplicate legacy rows.
    expect(status.required).toBe(false);
    expect(status.memberId).toBe("MH-PUN-AB12C");

    // Legacy-only duplicate donor profiles still return a safe prefill.
    const legacy = await t.run(async (ctx) => {
      const uid = await ctx.db.insert("users", {
        name: "Duplicate Prefill",
        email: "dups.prefill@example.com",
        role: "community",
        roles: ["community"],
        profileCompleted: true,
        createdAt: NOW - 60 * 86_400_000,
      });
      for (const [index, donorId] of ["LL-D-PREFILL1", "LL-D-PREFILL2"].entries()) {
        await ctx.db.insert("donorProfiles", {
          userId: uid,
          donorId,
          fullName: "Duplicate Prefill",
          bloodGroup: "O+",
          dateOfBirth: "1990-01-01",
          phone: "+919876500015",
          address: "5 Duplicate Road",
          city: "Pune",
          state: index === 1 ? "Maharashtra" : undefined,
          district: index === 1 ? "Pune" : undefined,
          pincode: index === 1 ? "411001" : undefined,
          available: true,
          shareContact: false,
          createdAt: NOW - 60 * 86_400_000 + index,
          updatedAt: NOW - 60 * 86_400_000 + index,
        });
      }
      return uid;
    });
    const legacyStatus = await t
      .withIdentity({ subject: legacy })
      .query(api.members.memberCompletionStatus, {});
    expect(legacyStatus.required).toBe(true);
    expect(legacyStatus.prefill).toEqual({ state: "Maharashtra", district: "Pune", pincode: "411001" });
  });
});

describe("ownership and isolation", () => {
  test("a member completes only their own profile and other accounts stay untouched", async () => {
    const t = convexTest(schema, modules);
    const memberA = await seedLegacyMember(t, { email: "a.owner@example.com", donorId: "LL-D-OWNERA" });
    const memberB = await seedLegacyMember(t, { email: "b.owner@example.com", donorId: "LL-D-OWNERB" });
    const valid = await seedValidMember(t, { email: "valid.untouched@example.com" });

    // A cannot pass another account's ID: no user or Member ID argument exists.
    const aResult = await t
      .withIdentity({ subject: memberA.userId })
      .mutation(api.members.completeLegacyMemberProfile, {
        state: "Karnataka",
        district: "Bengaluru",
        pincode: "560001",
      });

    const bStatus = await t
      .withIdentity({ subject: memberB.userId })
      .query(api.members.memberCompletionStatus, {});
    expect(bStatus.required).toBe(true);
    const snapshot = await t.run(async (ctx) => ({
      bUser: await ctx.db.get(memberB.userId),
      bDonor: await ctx.db.get(memberB.donorProfileId),
      bIds: (await ctx.db.query("memberIds").collect()).filter((row) => row.userId === memberB.userId),
      aRow: (await ctx.db.query("memberIds").collect()).find((row) => row.userId === memberA.userId)!,
      validRow: await ctx.db.get(valid.memberIdRow),
      validUser: await ctx.db.get(valid.userId),
      validProfile: await ctx.db.get(valid.memberProfileId),
    }));
    expect(snapshot.bIds).toHaveLength(0);
    expect(snapshot.bUser?.legacyProfileCompleted).toBeUndefined();
    expect(snapshot.bDonor?.state).toBeUndefined();
    expect(snapshot.aRow.memberId).toBe(aResult.memberId);
    expect(snapshot.validRow?.memberId).toBe(valid.memberId);
    expect(snapshot.validUser?.legacyProfileCompleted).toBeUndefined();
    expect(snapshot.validProfile?.state).toBe("Karnataka");

    const bResult = await t
      .withIdentity({ subject: memberB.userId })
      .mutation(api.members.completeLegacyMemberProfile, {
        state: "Tamil Nadu",
        district: "Chennai",
        pincode: "600001",
      });
    expect(bResult.memberId).not.toBe(aResult.memberId);
    const aRowAfter = await t.run(async (ctx) =>
      (await ctx.db.query("memberIds").collect()).find((row) => row.userId === memberA.userId),
    );
    expect(aRowAfter?.memberId).toBe(aResult.memberId);
  });

  test("profile edits never change a generated Member ID or completion status", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedLegacyMember(t, { email: "edit@example.com", withProfiles: true });
    const asMember = t.withIdentity({ subject: seeded.userId });
    const completed = await asMember.mutation(api.members.completeLegacyMemberProfile, {
      state: "Karnataka",
      district: "Bengaluru",
      pincode: "560001",
    });
    const updated = await asMember.mutation(api.members.updateMemberProfile, {
      state: "Tamil Nadu",
      district: "Chennai",
      pincode: "600001",
    });
    expect(updated.memberId).toBe(completed.memberId);
    const db = await t.run(async (ctx) => ({
      row: (await ctx.db.query("memberIds").collect())[0],
      user: await ctx.db.get(seeded.userId),
      profile: await ctx.db.get(seeded.memberProfileId!),
    }));
    expect(db.row.memberId).toBe(completed.memberId);
    expect(db.row.stateCode).toBe("KA");
    expect(db.row.districtCode).toBe("BEN");
    expect(db.user?.legacyProfileCompleted).toBe(true);
    expect(db.profile?.state).toBe("Tamil Nadu");
  });

  test("progressive profile prefill is returned only for eligible members", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedLegacyMember(t, { email: "prefill@example.com", withProfiles: true });
    const status = await t
      .withIdentity({ subject: seeded.userId })
      .query(api.members.memberCompletionStatus, {});
    expect(status.required).toBe(true);
    expect(status.prefill).toEqual({ state: "Maharashtra", district: "Pune", pincode: "411001" });

    const valid = await seedValidMember(t, { email: "noprefill@example.com" });
    const validStatus = await t
      .withIdentity({ subject: valid.userId })
      .query(api.members.memberCompletionStatus, {});
    expect(validStatus.prefill).toBeNull();
  });
});
