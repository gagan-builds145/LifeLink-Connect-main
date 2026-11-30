import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Blood request creation permission matrix.
 *
 * Only a verified Hospital and a verified Blood Bank may create a request. In
 * this application a blood bank is a `red_cross` role account attached to a
 * `blood_bank` organization, so the organization type is what separates a blood
 * bank from Red Cross oversight.
 *
 * The request arguments deliberately include a client-supplied institution name
 * and source so the tests prove neither can override the server-side records.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./requests.ts": () => import("../src/convex/requests"),
  "./validators.ts": () => import("../src/convex/validators"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/community.ts": () => import("../src/convex/lib/community"),
  "./lib/stockWatch.ts": () => import("../src/convex/lib/stockWatch"),
};

type TestApp = TestConvex<typeof schema>;

const NOW = Date.now();

type Role = "hospital" | "red_cross" | "admin" | "community" | "donor" | "guardian" | "requestor";

async function seedActor(
  t: TestApp,
  options: {
    role: Role;
    orgType?: "hospital" | "red_cross" | "blood_bank";
    orgStatus?: "verified" | "pending" | "suspended";
    withOrg?: boolean;
    name?: string;
  },
) {
  return await t.run(async (ctx) => {
    let organizationId: Awaited<ReturnType<typeof ctx.db.insert<"organizations">>> | undefined;
    if (options.withOrg !== false && options.orgType) {
      organizationId = await ctx.db.insert("organizations", {
        orgId: `ORG-${
          options.orgType === "blood_bank" ? "BB" : options.orgType === "hospital" ? "HOSP" : "RC"
        }-${options.orgStatus ?? "verified"}-${Math.random().toString(36).slice(2, 8)}`,
        type: options.orgType,
        name: options.name ?? `${options.orgType} facility`,
        contactPerson: "Contact Person",
        phone: "+911234567890",
        email: `org-${Math.random().toString(36).slice(2, 10)}@reqpolicy.test`,
        address: "1 Facility Road",
        city: "Pune",
        status: options.orgStatus ?? "verified",
        createdAt: NOW,
        updatedAt: NOW,
      });
    }
    const userId = await ctx.db.insert("users", {
      name: `${options.role} account`,
      email: `${options.role}-${Math.random().toString(36).slice(2, 10)}@reqpolicy.test`,
      role: options.role,
      roles: [options.role],
      organizationId,
      city: "Pune",
      phone: "+919876500000",
      profileCompleted: true,
      createdAt: NOW,
    });
    return { userId, organizationId };
  });
}

function requestArgs(overrides?: Record<string, unknown>) {
  return {
    source: "hospital" as const,
    requestorName: "Dr Meera Kulkarni",
    requestorType: "representative" as const,
    requesterPhone: "+919876543210",
    patientName: "Patient One",
    patientRef: "MRN-1001",
    hospitalName: "Client Supplied Name",
    city: "Pune",
    bloodGroup: "O+" as const,
    component: "red_cells" as const,
    units: 2,
    requiredBy: NOW + 6 * 3_600_000,
    urgency: "urgent" as const,
    reason: "Emergency surgery requires two units of packed red cells.",
    consent: true,
    ...overrides,
  };
}

async function createAs(t: TestApp, userId: string, overrides?: Record<string, unknown>) {
  const as = t.withIdentity({ subject: String(userId) });
  return await as.mutation(api.requests.create, requestArgs(overrides) as never);
}

describe("blood requests: permitted institutions", () => {
  test("a verified hospital can create a request and the institution is stored from its record", async () => {
    const t = convexTest(schema, modules);
    const { userId, organizationId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
      name: "Sahyadri Hospital Pune",
    });

    const result = await createAs(t, userId);
    const row = await t.run((ctx) => ctx.db.get(result.id));

    expect(row?.hospitalOrgId).toBe(organizationId);
    expect(row?.requestingInstitutionType).toBe("hospital");
    expect(row?.requestingInstitutionName).toBe("Sahyadri Hospital Pune");
    // The client-supplied hospital name never wins.
    expect(row?.hospitalName).toBe("Sahyadri Hospital Pune");
    expect(row?.source).toBe("hospital");
    expect(row?.createdByUserId).toBe(userId);
    expect(row?.status).toBe("pending");
    expect(row?.requiredBy).toBeGreaterThan(NOW);
    expect(row?.requesterPhone).toBe("+919876543210");
  });

  test("a verified blood bank can create a request and is recorded as a blood bank", async () => {
    const t = convexTest(schema, modules);
    const { userId, organizationId } = await seedActor(t, {
      role: "red_cross",
      orgType: "blood_bank",
      orgStatus: "verified",
      name: "Sanjeevani Blood Bank",
    });

    const result = await createAs(t, userId, { source: "hospital" });
    const row = await t.run((ctx) => ctx.db.get(result.id));

    expect(row?.hospitalOrgId).toBe(organizationId);
    expect(row?.requestingInstitutionType).toBe("blood_bank");
    expect(row?.requestingInstitutionName).toBe("Sanjeevani Blood Bank");
    // The source is derived from the server-side organization, not the argument.
    expect(row?.source).toBe("blood_bank");
  });

  test("a hospital request and a blood bank request share one workflow", async () => {
    const t = convexTest(schema, modules);
    const hospital = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
      name: "Hospital A",
    });
    const bank = await seedActor(t, {
      role: "red_cross",
      orgType: "blood_bank",
      orgStatus: "verified",
      name: "Blood Bank B",
    });

    const first = await createAs(t, hospital.userId);
    const second = await createAs(t, bank.userId);

    for (const id of [first.id, second.id]) {
      const row = await t.run((ctx) => ctx.db.get(id));
      expect(row?.status).toBe("pending");
      // The same verification queue and the same donor invitation path apply.
      const history = await t.run((ctx) =>
        ctx.db
          .query("requestStatusHistory")
          .withIndex("by_request", (q) => q.eq("requestId", id))
          .collect(),
      );
      expect(history.length).toBeGreaterThan(0);
    }
  });
});

describe("blood requests: refused institutions", () => {
  const refused: Array<{
    label: string;
    role: Role;
    orgType?: "hospital" | "red_cross" | "blood_bank";
    orgStatus?: "verified" | "pending" | "suspended";
    withOrg?: boolean;
    pattern: RegExp;
  }> = [
    {
      label: "unverified hospital",
      role: "hospital",
      orgType: "hospital",
      orgStatus: "pending",
      pattern: /not verified/i,
    },
    {
      label: "suspended hospital",
      role: "hospital",
      orgType: "hospital",
      orgStatus: "suspended",
      pattern: /not verified/i,
    },
    {
      label: "unverified blood bank",
      role: "red_cross",
      orgType: "blood_bank",
      orgStatus: "pending",
      pattern: /not verified/i,
    },
    {
      label: "hospital with no organization",
      role: "hospital",
      withOrg: false,
      pattern: /No organization/i,
    },
    {
      label: "blood bank with no organization",
      role: "red_cross",
      withOrg: false,
      pattern: /No organization/i,
    },
    {
      label: "hospital linked to a blood bank organization",
      role: "hospital",
      orgType: "blood_bank",
      orgStatus: "verified",
      pattern: /organization type/i,
    },
    {
      label: "Red Cross oversight branch",
      role: "red_cross",
      orgType: "red_cross",
      orgStatus: "verified",
      pattern: /Red Cross|organization type/i,
    },
    {
      label: "donor",
      role: "community",
      withOrg: false,
      pattern: /cannot create/i,
    },
    {
      label: "legacy donor",
      role: "donor",
      withOrg: false,
      pattern: /cannot create/i,
    },
    {
      label: "guardian",
      role: "guardian",
      withOrg: false,
      pattern: /cannot create/i,
    },
    {
      label: "admin",
      role: "admin",
      withOrg: false,
      pattern: /cannot create/i,
    },
    {
      label: "legacy requestor",
      role: "requestor",
      withOrg: false,
      pattern: /cannot create/i,
    },
  ];

  for (const entry of refused) {
    test(`${entry.label} cannot create a request`, async () => {
      const t = convexTest(schema, modules);
      const { userId } = await seedActor(t, {
        role: entry.role,
        orgType: entry.orgType,
        orgStatus: entry.orgStatus,
        withOrg: entry.withOrg,
      });

      await expect(createAs(t, userId)).rejects.toThrow(entry.pattern);

      const rows = await t.run((ctx) => ctx.db.query("bloodRequests").collect());
      expect(rows).toHaveLength(0);
    });
  }

  test("a signed-out caller cannot create a request", async () => {
    const t = convexTest(schema, modules);
    await seedActor(t, { role: "hospital", orgType: "hospital" });

    await expect(
      t.mutation(api.requests.create, requestArgs() as never),
    ).rejects.toThrow(/signed in/i);
  });
});

describe("blood requests: client input cannot forge the requesting institution", () => {
  test("a supplied organization id or institution name is rejected by argument validation", async () => {
    const t = convexTest(schema, modules);
    const hospital = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      name: "Real Hospital",
    });
    const other = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      name: "Other Hospital",
    });

    const as = t.withIdentity({ subject: String(hospital.userId) });
    await expect(
      as.mutation(api.requests.create, {
        ...requestArgs(),
        // @ts-expect-error — deliberately not part of the mutation arguments.
        hospitalOrgId: other.organizationId,
        // @ts-expect-error — deliberately not part of the mutation arguments.
        requestingInstitutionName: "Other Hospital",
      } as never),
    ).rejects.toThrow(/extra field|unexpected|validation|ArgumentValidation/i);
  });

  test("a forged hospital name in the arguments is ignored", async () => {
    const t = convexTest(schema, modules);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      name: "Real Hospital",
    });

    const result = await createAs(t, userId, { hospitalName: "Forged Hospital" });
    const row = await t.run((ctx) => ctx.db.get(result.id));
    expect(row?.hospitalName).toBe("Real Hospital");
    expect(row?.requestingInstitutionName).toBe("Real Hospital");
  });
});
