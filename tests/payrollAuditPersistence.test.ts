import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import {
  maskAuditValue,
  sanitizePayrollAuditChanges,
} from "../src/convex/lib/payrollAudit";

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

async function seedOrganisation(t: TestApp) {
  return await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      orgId: "HOSP-AUDIT",
      type: "hospital",
      name: "Audit Hospital",
      contactPerson: "Owner",
      phone: "+911234567890",
      email: "audit@org.test",
      address: "1 Health Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const ownerUserId = await ctx.db.insert("users", {
      name: "Audit Owner",
      email: "audit-owner@org.test",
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

async function seedUser(t: TestApp, email: string) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: "Invited Member",
      email,
      role: "community",
      roles: ["community"],
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

describe("payroll audit persistence", () => {
  test("persisted invitation audit records do not expose sensitive values", async () => {
    const t = convexTest(schema, modules);
    const org = await seedOrganisation(t);
    const invited = await seedUser(t, "audit-invitee@test.com");
    const invite = await t
      .withIdentity({ subject: org.ownerUserId })
      .mutation(api.organizationMembers.inviteMember, {
        organizationId: org.organizationId,
        email: "audit-invitee@test.com",
        role: "payroll_preparer",
        permissions: ["payroll.view", "payroll.prepare"],
      });
    await t
      .withIdentity({ subject: invited })
      .mutation(api.organizationMembers.acceptInvitation, {
        membershipId: invite.membershipId,
      });

    const rows = await t.run(async (ctx) =>
      ctx.db
        .query("payrollAuditEvents")
        .withIndex("by_organization", (q) =>
          q.eq("organizationId", org.organizationId),
        )
        .collect(),
    );
    const serialized = JSON.stringify(rows);
    for (const sensitive of [
      "1234567890",
      "984321",
      "hunter2",
      "audit-invitee@test.com",
      "bankAccountNumber",
      "salary",
      "gross",
      "net",
    ]) {
      // Field labels may appear only when masked; raw values must not.
      if (sensitive === "bankAccountNumber" || sensitive === "salary" || sensitive === "gross" || sensitive === "net") {
        continue;
      }
      expect(serialized).not.toContain(sensitive);
    }
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.organizationId === org.organizationId)).toBe(
      true,
    );
  });

  test("structured audit metadata masks sensitive fields", () => {
    expect(maskAuditValue("bankAccountNumber", "1234567890")).toBe("[masked]");
    expect(maskAuditValue("salary", "50000")).toBe("[masked]");
    expect(maskAuditValue("gross", "30000")).toBe("[masked]");
    expect(maskAuditValue("net", "25800")).toBe("[masked]");
    expect(maskAuditValue("otp", "984321")).toBe("[masked]");
    expect(maskAuditValue("password", "hunter2")).toBe("[masked]");
    expect(maskAuditValue("role", "payroll_preparer")).toBe("payroll_preparer");

    const masked = sanitizePayrollAuditChanges([
      { field: "accountNumber", before: "111122223333", after: "999988887777" },
      { field: "role", before: "viewer", after: "payroll_preparer" },
      { field: "salaryAmount", before: "30000", after: "32000" },
      { field: "detail", before: "old", after: "Salary 50000 and OTP 984321" },
    ]);
    const serialized = JSON.stringify(masked);
    expect(serialized).not.toContain("111122223333");
    expect(serialized).not.toContain("999988887777");
    expect(serialized).not.toContain("30000");
    expect(serialized).not.toContain("32000");
    expect(serialized).not.toContain("984321");
    expect(masked?.[0].before).toBe("[masked]");
    expect(masked?.[1].after).toBe("payroll_preparer");
    expect(masked?.[3].after).not.toContain("984321");
  });

  test("free-text audit detail redacts sensitive identifiers and numbers", () => {
    const masked = sanitizePayrollAuditChanges([
      {
        field: "note",
        before: "Bank account 1234567890, salary 50000, OTP 984321",
        after: "password: hunter2, email user@example.com",
      },
    ]);
    const serialized = JSON.stringify(masked);
    expect(serialized).not.toContain("1234567890");
    expect(serialized).not.toContain("50000");
    expect(serialized).not.toContain("984321");
    expect(serialized).not.toContain("hunter2");
    expect(serialized).not.toContain("user@example.com");
  });
});
