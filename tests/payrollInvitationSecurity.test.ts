import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import type { Id } from "../src/convex/_generated/dataModel";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./organizationMembers.ts": () => import("../src/convex/organizationMembers"),
  "./users.ts": () => import("../src/convex/users"),
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/orgPermissions.ts": () => import("../src/convex/lib/orgPermissions"),
  "./lib/payrollAudit.ts": () => import("../src/convex/lib/payrollAudit"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function seedOrganisation(
  t: TestApp,
  input: { orgId: string; name: string; status?: "pending" | "verified" | "suspended" },
) {
  return await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      orgId: input.orgId,
      type: "hospital",
      name: input.name,
      contactPerson: "Owner",
      phone: "+911234567890",
      email: `${input.orgId.toLowerCase()}@org.test`,
      address: "1 Health Road",
      city: "Pune",
      status: input.status ?? "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const ownerUserId = await ctx.db.insert("users", {
      name: `${input.name} owner`,
      email: `owner-${input.orgId.toLowerCase()}@org.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("organizationMembers", {
      organizationId,
      userId: ownerUserId,
      status: "active",
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view"],
      activatedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { organizationId, ownerUserId };
  });
}

async function seedUser(t: TestApp, input: { name: string; email: string }) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: input.name,
      email: input.email,
      role: "community",
      roles: ["community"],
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

async function seedSecondOwner(t: TestApp, orgId: Id<"organizations">) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: "Second Owner",
      email: "second-owner@org.test",
      role: "hospital",
      roles: ["hospital"],
      organizationId: orgId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("organizationMembers", {
      organizationId: orgId,
      userId,
      status: "active",
      role: "organisation_owner",
      permissions: ["payroll.settings.manage", "payroll.view"],
      activatedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return userId;
  });
}

describe("payroll invitation security", () => {
  test("invitation expires after seven days", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-1", name: "Invite Hospital 1" });
    const invited = await seedUser(t, { name: "Invited", email: "invited1@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited1@test.com",
        role: "payroll_preparer",
      });
    const row = await t.run(async (ctx) => ctx.db.get(invite.membershipId));
    expect(row?.invitedAt).toBeDefined();
    expect(row?.expiresAt).toBe((row?.invitedAt ?? 0) + INVITATION_TTL_MS);
  });

  test("expired invitation is rejected", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-2", name: "Invite Hospital 2" });
    const invited = await seedUser(t, { name: "Invited", email: "invited2@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited2@test.com",
        role: "payroll_preparer",
      });
    await t.run(async (ctx) => {
      await ctx.db.patch(invite.membershipId, { expiresAt: Date.now() - 1000 });
    });
    await expect(
      t
        .withIdentity({ subject: invited })
        .mutation(api.organizationMembers.acceptInvitation, {
          membershipId: invite.membershipId,
        }),
    ).rejects.toThrow(/expired/i);
  });

  test("reuse after successful acceptance is rejected", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-3", name: "Invite Hospital 3" });
    const invited = await seedUser(t, { name: "Invited", email: "invited3@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited3@test.com",
        role: "payroll_preparer",
      });
    await t
      .withIdentity({ subject: invited })
      .mutation(api.organizationMembers.acceptInvitation, {
        membershipId: invite.membershipId,
      });
    await expect(
      t
        .withIdentity({ subject: invited })
        .mutation(api.organizationMembers.acceptInvitation, {
          membershipId: invite.membershipId,
        }),
    ).rejects.toThrow(/no longer pending/i);
  });

  test("wrong-user acceptance is rejected", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-4", name: "Invite Hospital 4" });
    const invited = await seedUser(t, { name: "Invited", email: "invited4@test.com" });
    const other = await seedUser(t, { name: "Other", email: "other4@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited4@test.com",
        role: "payroll_preparer",
      });
    await expect(
      t
        .withIdentity({ subject: other })
        .mutation(api.organizationMembers.acceptInvitation, {
          membershipId: invite.membershipId,
        }),
    ).rejects.toThrow(/not found/i);
  });

  test("suspended inviter is rejected", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-5", name: "Invite Hospital 5" });
    const secondOwner = await seedSecondOwner(t, org.organizationId);
    const invited = await seedUser(t, { name: "Invited", email: "invited5@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited5@test.com",
        role: "payroll_preparer",
      });
    const inviterMembership = await t.run(async (ctx) => {
      const rows = await ctx.db
        .query("organizationMembers")
        .withIndex("by_org_user", (q) =>
          q.eq("organizationId", org.organizationId).eq("userId", org.ownerUserId),
        )
        .collect();
      return rows[0]._id;
    });
    await t
      .withIdentity({ subject: secondOwner })
      .mutation(api.organizationMembers.suspendMember, {
        membershipId: inviterMembership,
      });
    await expect(
      t
        .withIdentity({ subject: invited })
        .mutation(api.organizationMembers.acceptInvitation, {
          membershipId: invite.membershipId,
        }),
    ).rejects.toThrow(/inviter no longer has authority/i);
  });

  test("revoked inviter is rejected", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-6", name: "Invite Hospital 6" });
    const secondOwner = await seedSecondOwner(t, org.organizationId);
    const invited = await seedUser(t, { name: "Invited", email: "invited6@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited6@test.com",
        role: "payroll_preparer",
      });
    const inviterMembership = await t.run(async (ctx) => {
      const rows = await ctx.db
        .query("organizationMembers")
        .withIndex("by_org_user", (q) =>
          q.eq("organizationId", org.organizationId).eq("userId", org.ownerUserId),
        )
        .collect();
      return rows[0]._id;
    });
    await t
      .withIdentity({ subject: secondOwner })
      .mutation(api.organizationMembers.revokeMember, {
        membershipId: inviterMembership,
      });
    await expect(
      t
        .withIdentity({ subject: invited })
        .mutation(api.organizationMembers.acceptInvitation, {
          membershipId: invite.membershipId,
        }),
    ).rejects.toThrow(/inviter no longer has authority/i);
  });

  test("unverified organisation is rejected", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-7", name: "Invite Hospital 7" });
    const invited = await seedUser(t, { name: "Invited", email: "invited7@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited7@test.com",
        role: "payroll_preparer",
      });
    await t.run(async (ctx) => {
      await ctx.db.patch(org.organizationId, { status: "pending" });
    });
    await expect(
      t
        .withIdentity({ subject: invited })
        .mutation(api.organizationMembers.acceptInvitation, {
          membershipId: invite.membershipId,
        }),
    ).rejects.toThrow(/not verified/i);
  });

  test("invitation authority is revalidated", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t, { orgId: "HOSP-INV-8", name: "Invite Hospital 8" });
    const secondOwner = await seedSecondOwner(t, org.organizationId);
    const invited = await seedUser(t, { name: "Invited", email: "invited8@test.com" });
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "invited8@test.com",
        role: "payroll_preparer",
      });
    const inviterMembership = await t.run(async (ctx) => {
      const rows = await ctx.db
        .query("organizationMembers")
        .withIndex("by_org_user", (q) =>
          q.eq("organizationId", org.organizationId).eq("userId", org.ownerUserId),
        )
        .collect();
      return rows[0]._id;
    });
    await t
      .withIdentity({ subject: secondOwner })
      .mutation(api.organizationMembers.updateMembership, {
        membershipId: inviterMembership,
        role: "read_only_viewer",
        permissions: ["payroll.view"],
      });
    await expect(
      t
        .withIdentity({ subject: invited })
        .mutation(api.organizationMembers.acceptInvitation, {
          membershipId: invite.membershipId,
        }),
    ).rejects.toThrow(/inviter no longer has authority/i);
  });
});
