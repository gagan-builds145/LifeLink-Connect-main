import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Supply command read guards.
 *
 * `allocation.searchSupply` is a query the supply page subscribes to, and it
 * rejects two states the page can reach:
 *
 *  - a request whose status is no longer open for allocation, and
 *  - a hospital that can see the request only because it is the assigned
 *    supplier, not the requesting facility.
 *
 * The page therefore skips the subscription in both cases instead of letting a
 * rejected query surface as a runtime error. These tests pin the server
 * contract the page's skip conditions rely on, and pin the `hospitalOrgId` field
 * the page uses to decide who may allocate.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./allocation.ts": () => import("../src/convex/allocation"),
  "./requests.ts": () => import("../src/convex/requests"),
  "./validators.ts": () => import("../src/convex/validators"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/community.ts": () => import("../src/convex/lib/community"),
  "./lib/stockWatch.ts": () => import("../src/convex/lib/stockWatch"),
  "./lib/vault.ts": () => import("../src/convex/lib/vault"),
  "./lib/requestLifecycle.ts": () => import("../src/convex/lib/requestLifecycle"),
  "./lib/requestDelivery.ts": () => import("../src/convex/lib/requestDelivery"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const REQUIRED_BY = new Date(Date.now() + 86_400_000).toISOString();

async function seedHospital(t: TestApp, name: string) {
  return await t.run(async (ctx) => {
    const organizationId = await ctx.db.insert("organizations", {
      orgId: `ORG-${name.replace(/\s+/g, "-")}`,
      type: "hospital",
      name,
      contactPerson: "Contact",
      phone: "+911234567890",
      email: `${name.replace(/\s+/g, ".").toLowerCase()}@supplyguard.test`,
      address: "1 Hospital Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const userId = await ctx.db.insert("users", {
      name: `${name} staff`,
      email: `${name.replace(/\s+/g, ".").toLowerCase()}@supplyguard.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    return { organizationId, userId };
  });
}

async function seedRequest(
  t: TestApp,
  input: {
    requestingOrgId: Awaited<ReturnType<typeof seedHospital>>["organizationId"];
    assignedOrgId?: Awaited<ReturnType<typeof seedHospital>>["organizationId"];
    status?: "pending" | "approved" | "dispatched" | "fulfilled";
    createdBy: Awaited<ReturnType<typeof seedHospital>>["userId"];
  },
) {
  return await t.run(async (ctx) =>
    ctx.db.insert("bloodRequests", {
      requestId: `REQ-${Math.random().toString(36).slice(2, 8)}`,
      source: "hospital",
      bloodGroup: "O+",
      component: "red_cells",
      units: 2,
      urgency: "urgent",
      status: input.status ?? "approved",
      city: "Pune",
      hospitalName: "Requesting Hospital",
      hospitalOrgId: input.requestingOrgId,
      assignedOrgId: input.assignedOrgId,
      requiredBy: REQUIRED_BY,
      requestorName: "Dr. Request",
      patientRef: "PT-1",
      createdByUserId: input.createdBy,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
}

describe("supply read guards", () => {
  test("a supplying hospital sees the request scoped information but may not search allocation for it", async () => {
    const t = convexTest(schema, modules);
    const requester = await seedHospital(t, "Requester Hospital");
    const supplier = await seedHospital(t, "Supplier Hospital");
    const requestId = await seedRequest(t, {
      requestingOrgId: requester.organizationId,
      assignedOrgId: supplier.organizationId,
      createdBy: requester.userId,
    });

    const asSupplier = t.withIdentity({ subject: String(supplier.userId) });
    const listed = await asSupplier.query(api.requests.listForStaff, {});
    const row = listed.find((r) => r._id === requestId);
    expect(row).toBeDefined();
    // The page needs this to know the request belongs to another facility.
    expect(row?.hospitalOrgId).toBe(requester.organizationId);

    await expect(
      asSupplier.query(api.allocation.searchSupply, { requestId, scope: "city" }),
    ).rejects.toThrow(/not authorized to allocate/i);

    // The requesting facility itself is authorized.
    const asRequester = t.withIdentity({ subject: String(requester.userId) });
    const search = await asRequester.query(api.allocation.searchSupply, {
      requestId,
      scope: "city",
    });
    expect(search.need.requestId).toBe(requestId);
  });

  test("a request that left the allocation-open statuses is rejected by the search", async () => {
    const t = convexTest(schema, modules);
    const requester = await seedHospital(t, "Closed Status Hospital");
    const requestId = await seedRequest(t, {
      requestingOrgId: requester.organizationId,
      status: "dispatched",
      createdBy: requester.userId,
    });

    const asRequester = t.withIdentity({ subject: String(requester.userId) });
    await expect(
      asRequester.query(api.allocation.searchSupply, { requestId, scope: "city" }),
    ).rejects.toThrow(/closed/i);

    // Approved requests remain searchable, which is why the page keeps them.
    await t.run(async (ctx) => {
      await ctx.db.patch(requestId, { status: "approved" });
    });
    const search = await asRequester.query(api.allocation.searchSupply, {
      requestId,
      scope: "city",
    });
    expect(search.need.requestId).toBe(requestId);
  });
});
