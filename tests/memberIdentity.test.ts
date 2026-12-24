import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import {
  buildMemberId,
  generateUniqueMemberSegment,
  isMemberIdShape,
  isValidMemberId,
  MEMBER_ID_COMBINATIONS,
  MEMBER_ID_PATTERN,
  parseMemberId,
} from "../src/lib/memberId";
import {
  districtsForState,
  geographyForCity,
  INDIA_STATES,
  pincodesForDistrict,
  validateGeographySelection,
} from "../src/lib/geography";
import {
  maskAadhaar,
  normalizeIndianPhone,
  validateAadhaar,
  validateDateOfBirth,
  validateEmailFormat,
  validateFullName,
  validatePassword,
  validatePasswordConfirmation,
  validatePhone,
} from "../src/lib/memberValidation";
import { dashboardPathForRole, hasDashboardRole, ROLE_LABELS } from "../src/lib/roles";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./members.ts": () => import("../src/convex/members"),
  "./profiles.ts": () => import("../src/convex/profiles"),
  "./doctors.ts": () => import("../src/convex/doctors"),
  "./adminManagement.ts": () => import("../src/convex/adminManagement"),
  "./pharmacy.ts": () => import("../src/convex/pharmacy"),
  "./hospitalBeds.ts": () => import("../src/convex/hospitalBeds"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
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

async function seedUser(
  t: TestApp,
  options: { email: string; role?: "user" | "admin" | "community" | "doctor"; roles?: string[] },
) {
  return await t.run(async (ctx) =>
    await ctx.db.insert("users", {
      name: "Test Account",
      email: options.email,
      role: options.role ?? "user",
      roles: (options.roles ?? [options.role ?? "user"]) as never,
      profileCompleted: false,
      createdAt: NOW,
    }),
  );
}

function registration(overrides: Record<string, unknown> = {}) {
  return {
    fullName: "Asha Rao",
    phone: "+91 98765 43210",
    aadhaar: "234123412346",
    dateOfBirth: "1992-04-15",
    state: "Karnataka",
    district: "Bengaluru",
    pincode: "560001",
    password: VALID_PASSWORD,
    passwordConfirm: VALID_PASSWORD,
    ...overrides,
  };
}

describe("Member ID format and random generation", () => {
  test("the suffix is exactly five uppercase letters or digits", () => {
    for (let i = 0; i < 200; i += 1) {
      const id = buildMemberId("KA", "BEN");
      expect(id).toMatch(MEMBER_ID_PATTERN);
      const parsed = parseMemberId(id)!;
      expect(parsed.stateCode).toBe("KA");
      expect(parsed.districtCode).toBe("BEN");
      expect(parsed.unique).toHaveLength(5);
      expect(parsed.unique).toMatch(/^[A-Z0-9]{5}$/);
      expect(isValidMemberId(id)).toBe(true);
    }
  });

  test("no lowercase or special characters are ever produced", () => {
    const segment = generateUniqueMemberSegment(32);
    expect(segment).toMatch(/^[A-Z0-9]{32}$/);
    expect(segment.toLowerCase()).not.toBe(segment);
  });

  test("the alphabet has 36 characters and 36^5 combinations", () => {
    expect(MEMBER_ID_COMBINATIONS).toBe(36 ** 5);
    expect(MEMBER_ID_COMBINATIONS).toBe(60_466_176);
  });

  test("a CSPRNG is required and rejection sampling handles every index", () => {
    const original = globalThis.crypto;
    try {
      Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
      expect(() => generateUniqueMemberSegment()).toThrow(/cryptographically secure/i);
    } finally {
      Object.defineProperty(globalThis, "crypto", { value: original, configurable: true });
    }
    // Boundary indexes map to the first and last permitted characters.
    const indexes = [0, 35, 0, 35, 1];
    const id = buildMemberId("TN", "CHE", { randomIndex: () => indexes.shift()! });
    expect(id).toBe("TN-CHE-A9A9B");
  });

  test("current and future longer identifiers both parse", () => {
    expect(parseMemberId("KA-BEN-7K2P9")).toEqual({
      stateCode: "KA",
      districtCode: "BEN",
      unique: "7K2P9",
    });
    expect(isMemberIdShape("KA-BEN-7K2P9X")).toBe(true);
    expect(isMemberIdShape("KA-BEN-7K2P")).toBe(false);
    expect(isValidMemberId("ka-ben-7k2p9")).toBe(true);
    expect(isValidMemberId("KA-BEN-7K2P!")).toBe(false);
  });

  test("PIN codes never enter generated Member IDs", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(buildMemberId("KA", "BEN")).not.toContain("560001");
    }
  });
});

describe("central geography, state and district codes", () => {
  test("all 28 states and 8 union territories are present", () => {
    expect(INDIA_STATES).toHaveLength(36);
    expect(new Set(INDIA_STATES.map((state) => state.name)).size).toBe(36);
    expect(INDIA_STATES.some((state) => state.name === "Karnataka")).toBe(true);
    expect(INDIA_STATES.some((state) => state.name === "Ladakh")).toBe(true);
    expect(INDIA_STATES.some((state) => state.name === "Delhi")).toBe(true);
  });

  test("the required example codes are centrally assigned", () => {
    const cases: Array<[string, string, string, string]> = [
      ["Karnataka", "Bengaluru", "KA", "BEN"],
      ["Karnataka", "Mysuru", "KA", "MYS"],
      ["Tamil Nadu", "Chennai", "TN", "CHE"],
      ["Maharashtra", "Mumbai", "MH", "MUM"],
      ["Kerala", "Kochi", "KL", "KOC"],
    ];
    for (const [stateName, districtName, stateCode, districtCode] of cases) {
      const state = INDIA_STATES.find((item) => item.name === stateName)!;
      const district = state.districts.find((item) => item.name === districtName)!;
      expect(state.code).toBe(stateCode);
      expect(district.code).toBe(districtCode);
      expect(buildMemberId(state.code, district.code)).toMatch(
        new RegExp(`^${stateCode}-${districtCode}-[A-Z0-9]{5}$`),
      );
    }
  });

  test("districts belong only to their state and PIN codes are real district options", () => {
    const karnataka = districtsForState("Karnataka");
    const tamilNadu = districtsForState("Tamil Nadu");
    expect(karnataka.some((district) => district.name === "Bengaluru")).toBe(true);
    expect(karnataka.some((district) => district.name === "Chennai")).toBe(false);
    expect(tamilNadu.some((district) => district.name === "Chennai")).toBe(true);
    expect(pincodesForDistrict("Karnataka", "Bengaluru")).toContain("560001");
    expect(pincodesForDistrict("Karnataka", "Bengaluru")).not.toContain("600001");
  });

  test("state, district and PIN must all match", () => {
    expect(validateGeographySelection("Karnataka", "Bengaluru", "560001").ok).toBe(true);
    expect(validateGeographySelection("Karnataka", "Bengaluru", "600001").ok).toBe(false);
    expect(validateGeographySelection("Karnataka", "Chennai", "600001").ok).toBe(false);
    expect(validateGeographySelection("Atlantis", "Bengaluru", "560001").ok).toBe(false);
    expect(validateGeographySelection("Karnataka", "Bengaluru", "56000").ok).toBe(false);
    // Spelling variation still resolves to one district code.
    const alias = validateGeographySelection("Karnataka", "Bangalore", "560001");
    expect(alias.ok).toBe(true);
    if (alias.ok) expect(alias.district.code).toBe("BEN");
  });

  test("legacy city migration mapping uses the same central geography", () => {
    expect(geographyForCity("Pune")?.district.code).toBeTruthy();
    expect(geographyForCity("Bengaluru")?.district.code).toBe("BEN");
    expect(geographyForCity("Unknown City")).toBeNull();
  });
});

describe("registration validation and privacy", () => {
  test("email and Indian phone validation", () => {
    expect(validateEmailFormat("asha@example.com")).toBeNull();
    expect(validateEmailFormat("not-an-email")).not.toBeNull();
    expect(validatePhone("9876543210")).toBeNull();
    expect(validatePhone("+91 98765 43210")).toBeNull();
    expect(validatePhone("12345")).not.toBeNull();
    expect(normalizeIndianPhone("09876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("5876543210")).toBeNull();
  });

  test("Aadhaar checksum, format and masking", () => {
    expect(validateAadhaar("234123412346")).toBeNull();
    expect(validateAadhaar("2341 2341 2346")).toBeNull();
    expect(validateAadhaar("234123412347")).not.toBeNull();
    expect(validateAadhaar("034123412346")).not.toBeNull();
    expect(validateAadhaar("12345")).not.toBeNull();
    expect(maskAadhaar("234123412346")).toBe("XXXX XXXX 2346");
  });

  test("password policy includes @, ! and #, confirmation and backend-rejectable cases", () => {
    for (const password of ["LifeLink@2026", "LifeLink!2026", "LifeLink#2026"]) {
      expect(validatePassword(password)).toBeNull();
    }
    expect(validatePassword("Short@1")).not.toBeNull();
    expect(validatePassword("lifelink@2026")).not.toBeNull();
    expect(validatePassword("LIFELINK@2026")).not.toBeNull();
    expect(validatePassword("LifeLink@abc")).not.toBeNull();
    expect(validatePassword("LifeLink2026")).not.toBeNull();
    expect(validatePasswordConfirmation("LifeLink@2026", "LifeLink@2026")).toBeNull();
    expect(validatePasswordConfirmation("LifeLink@2026", "LifeLink@2027")).toBe(
      "Passwords do not match.",
    );
  });

  test("date of birth rejects invalid and future dates without an age limit", () => {
    expect(validateDateOfBirth("1992-04-15", new Date("2026-12-22T00:00:00Z"))).toBeNull();
    expect(validateDateOfBirth("2026-12-22", new Date("2026-12-22T00:00:00Z"))).toBeNull();
    expect(validateDateOfBirth("2026-12-23", new Date("2026-12-22T00:00:00Z"))).not.toBeNull();
    expect(validateDateOfBirth("2025-02-30", new Date("2026-12-22T00:00:00Z"))).not.toBeNull();
    expect(validateDateOfBirth("", new Date())).not.toBeNull();
    expect(validateFullName("Asha Rao")).toBeNull();
    expect(validateFullName("A")).not.toBeNull();
    expect(validateFullName("Asha 123")).not.toBeNull();
  });

  test("user-facing role labels use Member while preserving clinical roles", () => {
    expect(ROLE_LABELS.community).toBe("Member");
    expect(ROLE_LABELS.donor).toBe("Member");
    expect(ROLE_LABELS.doctor).toBe("Doctor");
    expect(ROLE_LABELS.nurse).toBe("Nurse");
    expect(ROLE_LABELS.hospital).toBe("Hospital");
    expect(hasDashboardRole("member")).toBe(false);
    expect(dashboardPathForRole("member")).toBe("/signup");
    expect(dashboardPathForRole("community")).toBe("/community/dashboard");
  });
});

describe("Member registration backend", () => {
  test("creates the profile, permanent ID and secure credentials", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { email: "asha@example.com" });
    const result = await t
      .withIdentity({ subject: userId })
      .mutation(api.members.registerMember, registration());

    expect(result.memberId).toMatch(/^KA-BEN-[A-Z0-9]{5}$/);
    expect(result.memberId).not.toContain("560001");
    expect(result.stateCode).toBe("KA");
    expect(result.districtCode).toBe("BEN");

    const rows = await t.run(async (ctx) => ({
      memberIds: await ctx.db.query("memberIds").collect(),
      identities: await ctx.db.query("lifeLinkIds").collect(),
      profile: (await ctx.db.query("memberProfiles").collect())[0],
      credential: (await ctx.db.query("memberCredentials").collect())[0],
      user: await ctx.db.get(userId),
      audits: await ctx.db.query("auditLogs").collect(),
      notifications: await ctx.db.query("notifications").collect(),
    }));
    expect(rows.memberIds).toHaveLength(1);
    expect(rows.memberIds[0].memberId).toBe(result.memberId);
    expect(rows.memberIds[0].userId).toBe(userId);
    expect(rows.identities[0].lifeLinkId).toBe(result.memberId);
    expect(rows.profile.fullName).toBe("Asha Rao");
    expect(rows.profile.state).toBe("Karnataka");
    expect(rows.profile.district).toBe("Bengaluru");
    expect(rows.profile.pincode).toBe("560001");
    expect(rows.profile.aadhaarToken).not.toContain("234123412346");
    expect(rows.profile.aadhaarToken.startsWith("v1$")).toBe(true);
    expect(rows.profile.aadhaarLast4).toBe("2346");
    expect(rows.credential.passwordHash).not.toContain(VALID_PASSWORD);
    expect(rows.credential.passwordHash.startsWith("pbkdf2-sha256$")).toBe(true);
    expect(rows.user?.roles).toContain("community");
    expect(rows.user?.roles).toContain("member");
    expect(rows.user?.role).toBe("community");
    expect(rows.audits.some((row) => row.action === "member.registered")).toBe(true);
    expect(rows.notifications.some((row) => row.message?.includes(result.memberId) || row.body?.includes(result.memberId))).toBe(true);
  });

  test("backend rejects every invalid field without writing a Member", async () => {
    const t = convexTest(schema, modules);
    const cases: Array<Record<string, unknown>> = [
      { fullName: "" },
      { phone: "12345" },
      { aadhaar: "234123412347" },
      { dateOfBirth: "2099-01-01" },
      { state: "Atlantis" },
      { district: "Chennai" },
      { pincode: "600001" },
      { pincode: "56000" },
      { password: "weak" },
      { passwordConfirm: "Different@2026" },
    ];
    for (let index = 0; index < cases.length; index += 1) {
      const userId = await seedUser(t, { email: `invalid-${index}@example.com` });
      await expect(
        t
          .withIdentity({ subject: userId })
          .mutation(api.members.registerMember, registration(cases[index])),
      ).rejects.toThrow();
    }
    const counts = await t.run(async (ctx) => ({
      profiles: (await ctx.db.query("memberProfiles").collect()).length,
      ids: (await ctx.db.query("memberIds").collect()).length,
      credentials: (await ctx.db.query("memberCredentials").collect()).length,
    }));
    expect(counts).toEqual({ profiles: 0, ids: 0, credentials: 0 });
  });

  test("rejects duplicate email accounts and duplicate registration", async () => {
    const t = convexTest(schema, modules);
    const first = await seedUser(t, { email: "duplicate@example.com" });
    await t
      .withIdentity({ subject: first })
      .mutation(api.members.registerMember, registration());

    await expect(
      t
        .withIdentity({ subject: first })
        .mutation(api.members.registerMember, registration()),
    ).rejects.toThrow(/already exists/i);

    const second = await seedUser(t, { email: "duplicate@example.com" });
    await expect(
      t
        .withIdentity({ subject: second })
        .mutation(api.members.registerMember, registration()),
    ).rejects.toThrow(/already exists/i);
  });

  test("simultaneous registrations produce unique IDs and one identity each", async () => {
    const t = convexTest(schema, modules);
    const users = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        seedUser(t, { email: `parallel-${index}@example.com` }),
      ),
    );
    const results = await Promise.all(
      users.map((userId) =>
        t.withIdentity({ subject: userId }).mutation(api.members.registerMember, registration()),
      ),
    );
    const ids = results.map((result) => result.memberId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^KA-BEN-[A-Z0-9]{5}$/);
    const rows = await t.run(async (ctx) => ({
      ids: await ctx.db.query("memberIds").collect(),
      profiles: await ctx.db.query("memberProfiles").collect(),
    }));
    expect(rows.ids).toHaveLength(ids.length);
    expect(rows.profiles).toHaveLength(ids.length);
    expect(new Set(rows.ids.map((row) => row.memberId)).size).toBe(ids.length);
  });

  test("address changes preserve the permanent Member ID", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { email: "move@example.com" });
    const created = await t
      .withIdentity({ subject: userId })
      .mutation(api.members.registerMember, registration());

    const updated = await t.withIdentity({ subject: userId }).mutation(
      api.members.updateMemberProfile,
      { state: "Tamil Nadu", district: "Chennai", pincode: "600001" },
    );
    expect(updated.memberId).toBe(created.memberId);

    const state = await t.run(async (ctx) => {
      const row = (await ctx.db.query("memberIds").collect())[0];
      const profile = (await ctx.db.query("memberProfiles").collect())[0];
      return { row, profile };
    });
    expect(state.row.memberId).toBe(created.memberId);
    expect(state.row.stateCode).toBe("KA");
    expect(state.row.districtCode).toBe("BEN");
    expect(state.profile.state).toBe("Tamil Nadu");
    expect(state.profile.district).toBe("Chennai");
    expect(state.profile.pincode).toBe("600001");
  });

  test("existing legacy Members migrate safely and keep records linked", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedUser(t, { email: "admin@example.com", role: "admin", roles: ["admin"] });
    const legacy = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", {
        name: "Legacy Member",
        email: "legacy@example.com",
        role: "community",
        roles: ["community"],
        city: "Pune",
        profileCompleted: true,
        createdAt: NOW,
      });
      const donorProfileId = await ctx.db.insert("donorProfiles", {
        userId,
        donorId: "LL-D-LEGACY1",
        fullName: "Legacy Member",
        bloodGroup: "O+",
        dateOfBirth: "1988-01-01",
        phone: "+919876500001",
        email: "legacy@example.com",
        address: "12 Old Road",
        city: "Pune",
        available: true,
        shareContact: true,
        createdAt: NOW,
        updatedAt: NOW,
      });
      const notificationId = await ctx.db.insert("notifications", {
        userId,
        title: "Legacy health activity",
        body: "This historical record must remain linked after migration.",
        kind: "system",
        read: false,
        createdAt: NOW,
      });
      await ctx.db.insert("lifeLinkIds", {
        userId,
        lifeLinkId: "LL-D-LEGACY1",
        roleAtCreation: "DONOR",
        createdAt: NOW,
      });
      const unknownUser = await ctx.db.insert("users", {
        name: "Unknown City",
        email: "unknown@example.com",
        role: "community",
        roles: ["community"],
        city: "Atlantis",
        createdAt: NOW,
      });
      await ctx.db.insert("donorProfiles", {
        userId: unknownUser,
        donorId: "LL-D-LEGACY2",
        fullName: "Unknown City",
        bloodGroup: "A+",
        dateOfBirth: "1990-01-01",
        phone: "+919876500002",
        email: "unknown@example.com",
        address: "1 Unknown Road",
        city: "Atlantis",
        available: true,
        shareContact: true,
        createdAt: NOW,
        updatedAt: NOW,
      });
      return { userId, donorProfileId, notificationId };
    });

    const first = await t
      .withIdentity({ subject: admin })
      .mutation(api.members.migrateExistingMemberIds, { batch: 50 });
    expect(first.assigned).toBe(1);
    expect(first.scanned).toBe(2);
    expect(first.skipped).toHaveLength(1);
    expect(first.skipped[0].reason).toMatch(/no central geography/i);

    const rows = await t.run(async (ctx) => ({
      migrated: (await ctx.db.query("memberIds").collect())[0],
      donor: await ctx.db.get(legacy.donorProfileId),
      notification: await ctx.db.get(legacy.notificationId),
      links: await ctx.db.query("lifeLinkIds").collect(),
    }));
    expect(rows.migrated.memberId).toMatch(/^MH-PUN-[A-Z0-9]{5}$/);
    expect(rows.migrated.legacyId).toBe("LL-D-LEGACY1");
    expect(rows.donor?.donorId).toBe("LL-D-LEGACY1");
    expect(rows.donor?.userId).toBe(legacy.userId);
    expect(rows.notification?.userId).toBe(legacy.userId);
    expect(rows.links.some((row) => row.lifeLinkId === "LL-D-LEGACY1")).toBe(true);
    const lookedUp = await t
      .withIdentity({ subject: admin })
      .query(api.members.memberIdentity, { identifier: "LL-D-LEGACY1" });
    expect(lookedUp?.memberId).toBe(rows.migrated.memberId);
    expect(lookedUp?.legacyId).toBe("LL-D-LEGACY1");

    const second = await t
      .withIdentity({ subject: admin })
      .mutation(api.members.migrateExistingMemberIds, { batch: 50 });
    expect(second.assigned).toBe(0);
    expect(second.already).toBe(1);
    const count = await t.run(async (ctx) => (await ctx.db.query("memberIds").collect()).length);
    expect(count).toBe(1);

    // Non-admin callers cannot run migration.
    const member = await seedUser(t, { email: "not-admin@example.com", role: "community", roles: ["community"] });
    await expect(
      t.withIdentity({ subject: member }).mutation(api.members.migrateExistingMemberIds, {}),
    ).rejects.toThrow();
  });
});

describe("Member Settings backend", () => {
  test("default Guardian is replaced by authorized roles; switching never grants roles", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { email: "settings@example.com" });
    const created = await t
      .withIdentity({ subject: userId })
      .mutation(api.members.registerMember, registration());

    const initial = await t.withIdentity({ subject: userId }).query(api.members.mySettings, {});
    expect(initial.memberId).toBe(created.memberId);
    expect(initial.usingDefaultRole).toBe(true);
    expect(initial.roleOptions.map((option) => option.role)).toEqual(["guardian"]);
    expect(initial.roleOptions[0].authorized).toBe(false);

    // Trying to switch before the role exists is refused by the backend.
    await expect(
      t
        .withIdentity({ subject: userId })
        .mutation(api.profiles.switchRole, { role: "doctor" }),
    ).rejects.toThrow(/not been granted/i);

    // An authorized hospital-created role replaces Guardian in Settings.
    await t.run(async (ctx) => {
      await ctx.db.patch(userId, { roles: ["community", "member", "doctor"] });
    });
    const afterDoctor = await t.withIdentity({ subject: userId }).query(api.members.mySettings, {});
    expect(afterDoctor.usingDefaultRole).toBe(false);
    expect(afterDoctor.roleOptions.map((option) => option.role)).toEqual(["doctor"]);
    expect(afterDoctor.roleOptions[0].label).toBe("Doctor");
    expect(afterDoctor.roleOptions[0].authorized).toBe(true);
    expect(afterDoctor.memberId).toBe(created.memberId);

    const switched = await t
      .withIdentity({ subject: userId })
      .mutation(api.profiles.switchRole, { role: "doctor" });
    expect(switched.role).toBe("doctor");

    // Adding a second supported role shows both options, never Guardian.
    await t.run(async (ctx) => {
      await ctx.db.patch(userId, { roles: ["community", "member", "doctor", "nurse"] });
    });
    const multi = await t.withIdentity({ subject: userId }).query(api.members.mySettings, {});
    expect(multi.roleOptions.map((option) => option.role).sort()).toEqual(["doctor", "nurse"]);
    expect(multi.roleOptions.some((option) => option.role === "guardian")).toBe(false);
    expect(multi.memberId).toBe(created.memberId);
  });

  test("password change verifies the current password and applies policy", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { email: "password@example.com" });
    const created = await t
      .withIdentity({ subject: userId })
      .mutation(api.members.registerMember, registration());

    await expect(
      t.withIdentity({ subject: userId }).mutation(api.members.changePassword, {
        currentPassword: "Wrong@2026",
        newPassword: "NewPass@2026",
        confirmPassword: "NewPass@2026",
      }),
    ).rejects.toThrow(/current password/i);

    await expect(
      t.withIdentity({ subject: userId }).mutation(api.members.changePassword, {
        currentPassword: VALID_PASSWORD,
        newPassword: "weakpass",
        confirmPassword: "weakpass",
      }),
    ).rejects.toThrow(/at least 8 characters/i);

    await expect(
      t.withIdentity({ subject: userId }).mutation(api.members.changePassword, {
        currentPassword: VALID_PASSWORD,
        newPassword: "NewPass@2026",
        confirmPassword: "Different@2026",
      }),
    ).rejects.toThrow(/do not match/i);

    const changed = await t.withIdentity({ subject: userId }).mutation(api.members.changePassword, {
      currentPassword: VALID_PASSWORD,
      newPassword: "NewPass@2026",
      confirmPassword: "NewPass@2026",
    });
    expect(changed.ok).toBe(true);
    const credential = await t.run(async (ctx) => (await ctx.db.query("memberCredentials").collect())[0]);
    expect(credential.passwordHash).not.toContain("NewPass@2026");
    const memberId = await t.withIdentity({ subject: userId }).query(api.members.mySettings, {});
    expect(memberId.memberId).toBe(created.memberId);
  });

  test("notification preferences are stored per Member", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { email: "prefs@example.com" });
    await t.withIdentity({ subject: userId }).mutation(api.members.registerMember, registration());
    await t.withIdentity({ subject: userId }).mutation(api.members.updateNotificationPrefs, {
      emailUpdates: false,
      appointmentReminders: true,
    });
    const settings = await t.withIdentity({ subject: userId }).query(api.members.mySettings, {});
    expect(settings.notificationPrefs).toEqual({
      emailUpdates: false,
      appointmentReminders: true,
      bloodDonationInvites: true,
    });
  });
});

describe("Member ID across hospital staff and pharmacy services", () => {
  test("a Member without a donor profile can be added as a doctor and receive prescriptions", async () => {
    const t = convexTest(schema, modules);
    const memberUserId = await seedUser(t, { email: "doctor.role@example.com" });
    const created = await t
      .withIdentity({ subject: memberUserId })
      .mutation(api.members.registerMember, registration());

    const hospital = await t.run(async (ctx) => {
      const organizationId = await ctx.db.insert("organizations", {
        orgId: "ORG-MEMBER-ID",
        type: "hospital",
        name: "Identity Hospital",
        contactPerson: "Hospital Admin",
        phone: "+911234567890",
        email: "hospital@example.com",
        address: "1 Health Road",
        city: "Bengaluru",
        status: "verified",
        createdAt: NOW,
        updatedAt: NOW,
      });
      const userId = await ctx.db.insert("users", {
        name: "Hospital Admin",
        email: "hospital.staff@example.com",
        role: "hospital",
        roles: ["hospital"],
        organizationId,
        profileCompleted: true,
        createdAt: NOW,
      });
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId,
        userId,
        expiresAt: Date.now() + 3_600_000,
        createdAt: Date.now(),
      });
      return { organizationId, userId };
    });

    const added = await t
      .withIdentity({ subject: hospital.userId })
      .mutation(api.doctors.addDoctor, {
        email: "doctor.role@example.com",
        donorId: created.memberId,
        registrationNumber: "MCR-KA-55001",
      });
    expect(added.alreadyAdded).toBe(false);
    expect(added.doctorId).toMatch(/^IDE-DOC-0001$/);

    // The doctor stays Pending until an administrator approves the MCR number.
    const pending = await t.run(async (ctx) => ({
      user: await ctx.db.get(memberUserId),
      doctors: await ctx.db.query("doctorProfiles").collect(),
    }));
    expect(pending.user?.roles ?? []).not.toContain("doctor");
    expect(pending.doctors[0].verificationStatus).toBe("pending");

    const adminId = await seedUser(t, {
      email: "identity-admin@example.com",
      role: "admin",
      roles: ["admin"],
    });
    await t
      .withIdentity({ subject: adminId })
      .mutation(api.adminManagement.reviewStaffApplication, {
        doctorProfileId: pending.doctors[0]._id,
        decision: "approve",
      });

    const afterAdd = await t.run(async (ctx) => ({
      user: await ctx.db.get(memberUserId),
      doctors: await ctx.db.query("doctorProfiles").collect(),
      donors: await ctx.db.query("donorProfiles").collect(),
    }));
    expect(afterAdd.user?.roles).toContain("doctor");
    expect(afterAdd.user?.roles).toContain("member");
    expect(afterAdd.doctors[0].donorId).toBe(created.memberId);
    expect(afterAdd.donors).toHaveLength(0);

    const switched = await t
      .withIdentity({ subject: memberUserId })
      .mutation(api.profiles.switchRole, { role: "doctor" });
    expect(switched.role).toBe("doctor");
    const doctorView = await t.withIdentity({ subject: memberUserId }).query(api.members.mySettings, {});
    expect(doctorView.memberId).toBe(created.memberId);
    expect(doctorView.roleOptions.map((option) => option.role)).toEqual(["doctor"]);

    const issued = await t
      .withIdentity({ subject: memberUserId })
      .mutation(api.pharmacy.issueReceipt, {
        donorId: created.memberId,
        items: [{ name: "Paracetamol", dose: "500 mg", quantity: "10 tablets" }],
      });
    expect(issued.receiptId).toBeTruthy();
    expect(issued.items).toBe(1);
    const receipts = await t
      .withIdentity({ subject: memberUserId })
      .query(api.members.myPrescriptions, {});
    expect(receipts).toHaveLength(1);
    expect(receipts[0].hospitalName).toBe("Identity Hospital");
    expect(receipts[0].items[0].name).toBe("Paracetamol");
  });
});

describe("Member home advertisements", () => {
  test("active ads are ordered and managed only by administrators", async () => {
    const t = convexTest(schema, modules);
    const adminId = await seedUser(t, { email: "ads-admin@example.com", role: "admin", roles: ["admin"] });
    const memberId = await seedUser(t, { email: "ads-member@example.com" });
    const admin = t.withIdentity({ subject: adminId });
    const member = t.withIdentity({ subject: memberId });

    await expect(
      member.mutation(api.members.upsertMemberAd, {
        title: "No access",
        description: "Members cannot create ads",
        campaign: "test",
      }),
    ).rejects.toThrow();

    const second = await admin.mutation(api.members.upsertMemberAd, {
      title: "Health check camp",
      description: "Free blood pressure screening this weekend.",
      campaign: "winter-2026",
      imageUrl: "https://example.com/camp.png",
      link: "/appointments",
      sortOrder: 2,
    });
    const first = await admin.mutation(api.members.upsertMemberAd, {
      title: "Blood donation drive",
      description: "Donate blood at a centre near you.",
      campaign: "winter-2026",
      imageUrl: "https://example.com/blood.png",
      link: "/community/dashboard?section=donate",
      sortOrder: 1,
    });
    await admin.mutation(api.members.upsertMemberAd, {
      title: "Inactive campaign",
      description: "This should not appear.",
      campaign: "old",
      sortOrder: 0,
      active: false,
    });
    await expect(
      admin.mutation(api.members.upsertMemberAd, {
        title: "Unsafe link",
        description: "JavaScript links are rejected.",
        campaign: "test",
        link: "javascript:alert(1)",
      }),
    ).rejects.toThrow();

    const active = await member.query(api.members.listActiveAds, {});
    expect(active.map((ad) => ad.title)).toEqual(["Blood donation drive", "Health check camp"]);
    expect(active[0]._id).toBe(first.adId);
    expect(active[1]._id).toBe(second.adId);
    const all = await admin.query(api.members.listAllAds, {});
    expect(all).toHaveLength(3);
    await expect(member.query(api.members.listAllAds, {})).rejects.toThrow();

    await admin.mutation(api.members.removeMemberAd, { adId: first.adId });
    const remaining = await member.query(api.members.listActiveAds, {});
    expect(remaining.map((ad) => ad.title)).toEqual(["Health check camp"]);
  });

  test("only active advertisements inside their campaign window are shown", async () => {
    const t = convexTest(schema, modules);
    const adminId = await seedUser(t, { email: "ads-window-admin@example.com", role: "admin", roles: ["admin"] });
    const memberId = await seedUser(t, { email: "ads-window-member@example.com" });
    const admin = t.withIdentity({ subject: adminId });
    const member = t.withIdentity({ subject: memberId });
    const now = Date.now();

    const live = await admin.mutation(api.members.upsertMemberAd, {
      title: "Live campaign",
      description: "Inside the campaign window.",
      campaign: "live",
      startsAt: now - 60_000,
      endsAt: now + 60_000,
    });
    await admin.mutation(api.members.upsertMemberAd, {
      title: "Future campaign",
      description: "Starts next week.",
      campaign: "future",
      startsAt: now + 86_400_000,
      endsAt: now + 172_800_000,
    });
    await admin.mutation(api.members.upsertMemberAd, {
      title: "Expired campaign",
      description: "Ended yesterday.",
      campaign: "expired",
      startsAt: now - 172_800_000,
      endsAt: now - 86_400_000,
    });

    const active = await member.query(api.members.listActiveAds, {});
    expect(active.map((ad) => ad.title)).toEqual(["Live campaign"]);
    expect(active[0]._id).toBe(live.adId);

    // Invalid windows and non-admin edits are refused.
    await expect(
      admin.mutation(api.members.upsertMemberAd, {
        title: "Reversed window",
        description: "End before start.",
        campaign: "bad",
        startsAt: now + 10_000,
        endsAt: now + 5_000,
      }),
    ).rejects.toThrow(/end date must be after/i);
    await expect(
      member.mutation(api.members.upsertMemberAd, {
        adId: live.adId,
        title: "Member edit",
        description: "Not allowed.",
        campaign: "live",
      }),
    ).rejects.toThrow();

    // Editing can move the campaign out of its window, and null clears a bound.
    await admin.mutation(api.members.upsertMemberAd, {
      adId: live.adId,
      title: "Live campaign",
      description: "Now expired.",
      campaign: "live",
      endsAt: now - 1_000,
    });
    expect(await member.query(api.members.listActiveAds, {})).toEqual([]);
    await admin.mutation(api.members.upsertMemberAd, {
      adId: live.adId,
      title: "Live campaign",
      description: "Open ended again.",
      campaign: "live",
      startsAt: null,
      endsAt: null,
    });
    const reopened = await member.query(api.members.listActiveAds, {});
    expect(reopened.map((ad) => ad.title)).toEqual(["Live campaign"]);
  });
});

describe("Member roles granted by hospital staff onboarding", () => {
  test("nurse and ward boy replace the default Guardian and keep the Member ID", async () => {
    const t = convexTest(schema, modules);
    const memberUserId = await seedUser(t, { email: "staff.member@example.com" });
    const created = await t
      .withIdentity({ subject: memberUserId })
      .mutation(api.members.registerMember, registration());

    const hospital = await t.run(async (ctx) => {
      const organizationId = await ctx.db.insert("organizations", {
        orgId: "ORG-STAFF-ROLE",
        type: "hospital",
        name: "Staff Role Hospital",
        contactPerson: "Hospital Admin",
        phone: "+911234567890",
        email: "staff.role.hospital@example.com",
        address: "2 Health Road",
        city: "Bengaluru",
        status: "verified",
        createdAt: NOW,
        updatedAt: NOW,
      });
      const userId = await ctx.db.insert("users", {
        name: "Hospital Admin",
        email: "staff.role.admin@example.com",
        role: "hospital",
        roles: ["hospital"],
        organizationId,
        profileCompleted: true,
        createdAt: NOW,
      });
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId,
        userId,
        expiresAt: Date.now() + 3_600_000,
        createdAt: Date.now(),
      });
      return { organizationId, userId };
    });

    // Before any role is granted, only the default Guardian option is shown.
    const initial = await t.withIdentity({ subject: memberUserId }).query(api.members.mySettings, {});
    expect(initial.usingDefaultRole).toBe(true);
    expect(initial.roleOptions.map((option) => option.role)).toEqual(["guardian"]);

    // A nurse added with the same Member ID replaces Guardian after admin approval.
    const nurseProfile = await t.withIdentity({ subject: hospital.userId }).mutation(api.doctors.addDoctor, {
      email: "staff.member@example.com",
      donorId: created.memberId,
      staffRole: "nurse",
      registrationNumber: "KSNC-88001",
    });
    const adminId = await seedUser(t, {
      email: "staff.admin@example.com",
      role: "admin",
      roles: ["admin"],
    });
    const nurseRow = await t.run(async (ctx) =>
      await ctx.db
        .query("doctorProfiles")
        .withIndex("by_doctor_id", (q) => q.eq("doctorId", nurseProfile.doctorId))
        .first(),
    );
    await t
      .withIdentity({ subject: adminId })
      .mutation(api.adminManagement.reviewStaffApplication, {
        doctorProfileId: nurseRow!._id,
        decision: "approve",
      });
    const nurseView = await t.withIdentity({ subject: memberUserId }).query(api.members.mySettings, {});
    expect(nurseView.usingDefaultRole).toBe(false);
    expect(nurseView.roleOptions.map((option) => option.role)).toEqual(["nurse"]);
    expect(nurseView.roleOptions[0].authorized).toBe(true);
    expect(nurseView.memberId).toBe(created.memberId);
    const switched = await t
      .withIdentity({ subject: memberUserId })
      .mutation(api.profiles.switchRole, { role: "nurse" });
    expect(switched.role).toBe("nurse");
    expect(dashboardPathForRole("nurse")).toBe("/staff/dashboard");

    // Ward boy is a supported authorized role with the same permanent Member ID.
    const wardUserId = await seedUser(t, { email: "ward.member@example.com" });
    const wardCreated = await t
      .withIdentity({ subject: wardUserId })
      .mutation(api.members.registerMember, registration({ fullName: "Meera Ward" }));
    await t.withIdentity({ subject: hospital.userId }).mutation(api.doctors.addDoctor, {
      email: "ward.member@example.com",
      donorId: wardCreated.memberId,
      staffRole: "ward_boy",
    });
    const wardView = await t.withIdentity({ subject: wardUserId }).query(api.members.mySettings, {});
    expect(wardView.roleOptions.map((option) => option.role)).toEqual(["ward_boy"]);
    expect(wardView.roleOptions[0].label).toBe("Ward boy");
    expect(wardView.memberId).toBe(wardCreated.memberId);
    expect(ROLE_LABELS.ward_boy).toBe("Ward boy");
    expect(hasDashboardRole("ward_boy")).toBe(true);
  });
});
