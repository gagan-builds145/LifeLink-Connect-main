import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Page/subscription access audit.
 *
 * Each assertion here pins a query a page mounts against the role or state that
 * page can actually reach:
 *
 *  - `/drones` admits blood banks and mounts `allocation.networkFacilities`,
 *    `drones.overview` and `drones.listBases`, which used to exclude them — the
 *    facility query rejected the subscription and crashed the page.
 *  - `/requests/:id` takes its id from the URL and mounts `requests.getDetail`.
 *    A truncated or mistyped link must render the "not available" state instead
 *    of failing the argument validator.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./drones.ts": () => import("../src/convex/drones"),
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

async function seed(t: TestApp) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const bankOrg = await ctx.db.insert("organizations", {
      orgId: "BB-PAGE-1",
      type: "blood_bank",
      name: "Page Audit Blood Bank",
      contactPerson: "Coordinator",
      phone: "02026128001",
      email: "bank@test.example",
      address: "1 Test Road",
      city: "Pune",
      latitude: 18.52,
      longitude: 73.87,
      status: "verified",
      transferAuthorized: true,
      autoAllocate: false,
      protectedReserveDefault: 0,
      createdAt: now,
      updatedAt: now,
    });

    const bankUser = await ctx.db.insert("users", {
      name: "Blood Bank User",
      email: "bank-user@test.example",
      role: "blood_bank",
      organizationId: bankOrg,
      city: "Pune",
      phone: "9876543211",
      profileCompleted: true,
      createdAt: now,
    });

    const communityUser = await ctx.db.insert("users", {
      name: "Community User",
      email: "community@test.example",
      role: "community",
      city: "Pune",
      phone: "9876543212",
      profileCompleted: true,
      createdAt: now,
    });

    await ctx.db.insert("droneBases", {
      organizationId: bankOrg,
      name: "Blood bank landing pad",
      latitude: 18.53,
      longitude: 73.88,
      createdAt: now,
      updatedAt: now,
    });

    return { bankOrg, bankUser, communityUser };
  });
}

describe("drones page subscriptions for a blood bank", () => {
  test("a blood bank can read the facility network instead of being rejected", async () => {
    const t = convexTest(schema, modules);
    const { bankOrg, bankUser } = await seed(t);
    const asBank = t.withIdentity({ subject: String(bankUser) });

    const facilities = await asBank.query(api.allocation.networkFacilities, {});
    expect(facilities.map((f) => f.orgId)).toContain("BB-PAGE-1");
    expect(facilities.some((f) => f._id === bankOrg)).toBe(true);
  });

  test("the drone overview and base list include blood banks", async () => {
    const t = convexTest(schema, modules);
    const { bankUser } = await seed(t);
    const asBank = t.withIdentity({ subject: String(bankUser) });

    const overview = await asBank.query(api.drones.overview, {});
    expect(overview).not.toBeNull();
    expect(overview?.simulated).toBe(true);

    const bases = await asBank.query(api.drones.listBases, {});
    expect(bases.map((b) => b.name)).toContain("Blood bank landing pad");
  });
});

describe("request detail id validation", () => {
  test("a malformed URL id shows the not-available state instead of rejecting", async () => {
    const t = convexTest(schema, modules);
    const { bankUser } = await seed(t);
    const asBank = t.withIdentity({ subject: String(bankUser) });

    await expect(
      asBank.query(api.requests.getDetail, { id: "not-a-request-id" }),
    ).resolves.toBeNull();
    await expect(asBank.query(api.requests.getDetail, { id: "" })).resolves.toBeNull();
  });
});

describe("facility network guard", () => {
  test("a community account is still refused", async () => {
    const t = convexTest(schema, modules);
    const { communityUser } = await seed(t);
    const asCommunity = t.withIdentity({ subject: String(communityUser) });

    await expect(
      asCommunity.query(api.allocation.networkFacilities, {}),
    ).rejects.toThrow();
  });
});
