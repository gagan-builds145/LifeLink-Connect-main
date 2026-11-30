import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";
import type { Id } from "../src/convex/_generated/dataModel";

/**
 * ANN -> Random Forest fallback tests for donor escalation.
 *
 * These tests drive the real application action (`donorFallback.escalateRequest`)
 * with a seeded hospital-owned request, and replace only the outbound HTTP layer
 * so the ML service is never contacted. Consent, eligibility, ranking, invitation
 * insertion and telemetry are the production code paths.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./donorFallback.ts": () => import("../src/convex/donorFallback"),
  "./donorPrediction.ts": () => import("../src/convex/donorPrediction"),
  "./ml.ts": () => import("../src/convex/ml"),
};

type TestApp = TestConvex<typeof schema>;
type DonorId = string;

const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

type MlCall = {
  path: string;
  body: {
    donors?: Array<{
      donor_id?: string;
      distance_km?: number;
      days_since_donation?: number;
      previous_donations?: number;
      prior_response_rate?: number;
      consented?: boolean;
    }>;
  };
  authorization: string | null;
};

type MlHandler = (body: MlCall["body"]) => Response;

type Stub = {
  calls: MlCall[];
  rf?: MlHandler;
  ann?: MlHandler;
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function donorResult(
  donorId: string,
  probability: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    donor_id: donorId,
    status: "ok",
    response_probability: probability,
    model_version: "synthetic-test-1",
    synthetic_training_data: true,
    explanation: "Synthetic test score.",
    ...overrides,
  };
}

function scores(body: MlCall["body"], probability: (index: number) => number, prefix: string) {
  const donors = body.donors ?? [];
  return {
    model_ready: true,
    results: donors.map((donor, index) =>
      donorResult(String(donor.donor_id), probability(index), {
        model_version: `${prefix}-synthetic-1`,
      }),
    ),
  };
}

/**
 * Runs the escalation action with the given ML stubs installed. The environment
 * and global fetch are always restored, including on failure.
 */
async function escalate(
  t: TestApp,
  args: {
    requestId: Id<"bloodRequests">;
    actorUserId: Id<"users">;
    rf?: MlHandler;
    ann?: MlHandler;
  },
): Promise<{ result: Awaited<ReturnType<typeof runEscalation>>; stub: Stub }> {
  const stub: Stub = { calls: [], rf: args.rf, ann: args.ann };
  const previousUrl = process.env.ML_SERVICE_URL;
  const previousToken = process.env.ML_SERVICE_TOKEN;
  const previousFetch = globalThis.fetch;

  process.env.ML_SERVICE_URL = "https://ml.test.invalid";
  process.env.ML_SERVICE_TOKEN = "synthetic-test-token";
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = new URL(url).pathname;
    const body = JSON.parse(String(init?.body ?? "{}")) as MlCall["body"];
    const authorization = new Headers(init?.headers).get("authorization");
    stub.calls.push({ path, body, authorization });
    if (path === "/v1/predict/donor/batch") {
      if (!stub.rf) throw new Error(`Unexpected Random Forest call in this test: ${path}`);
      return stub.rf(body);
    }
    if (path === "/ai/ann/predict/batch") {
      if (!stub.ann) throw new Error(`Unexpected ANN call in this test: ${path}`);
      return stub.ann(body);
    }
    throw new Error(`Unexpected ML path: ${path}`);
  }) as typeof fetch;

  try {
    const result = await runEscalation(t, args.requestId, args.actorUserId);
    return { result, stub };
  } finally {
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.ML_SERVICE_URL;
    else process.env.ML_SERVICE_URL = previousUrl;
    if (previousToken === undefined) delete process.env.ML_SERVICE_TOKEN;
    else process.env.ML_SERVICE_TOKEN = previousToken;
  }
}

async function runEscalation(
  t: TestApp,
  requestId: Id<"bloodRequests">,
  actorUserId: Id<"users">,
) {
  return await t
    .withIdentity({ subject: String(actorUserId) })
    .action(api.donorFallback.escalateRequest, { requestId });
}

type Network = {
  hospitalOrg: Id<"organizations">;
  hospitalUser: Id<"users">;
  otherHospitalOrg: Id<"organizations">;
  otherHospitalUser: Id<"users">;
  requestId: Id<"bloodRequests">;
};

async function setup(t: TestApp, units = 3): Promise<Network> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const hospitalOrg = await ctx.db.insert("organizations", {
      orgId: "TEST-HOSP-ANN-001",
      type: "hospital",
      name: "ANN Test Hospital",
      contactPerson: "Hospital Coordinator",
      phone: "02026128000",
      email: "ann.hospital@test.example",
      address: "1 Hospital Road",
      city: "Pune",
      latitude: 18.5255,
      longitude: 73.8734,
      status: "verified",
      transferAuthorized: true,
      autoAllocate: false,
      protectedReserveDefault: 0,
      createdAt: now,
      updatedAt: now,
    });
    const otherHospitalOrg = await ctx.db.insert("organizations", {
      orgId: "TEST-HOSP-ANN-002",
      type: "hospital",
      name: "Other Test Hospital",
      contactPerson: "Other Coordinator",
      phone: "02026128002",
      email: "other.hospital@test.example",
      address: "9 Other Road",
      city: "Pune",
      latitude: 18.51,
      longitude: 73.86,
      status: "verified",
      transferAuthorized: true,
      autoAllocate: false,
      protectedReserveDefault: 0,
      createdAt: now,
      updatedAt: now,
    });
    const hospitalUser = await ctx.db.insert("users", {
      name: "ANN Hospital User",
      email: "ann.hospital.user@test.example",
      role: "hospital",
      organizationId: hospitalOrg,
      city: "Pune",
      phone: "9876500001",
      profileCompleted: true,
      createdAt: now,
    });
    const otherHospitalUser = await ctx.db.insert("users", {
      name: "Other Hospital User",
      email: "other.hospital.user@test.example",
      role: "hospital",
      organizationId: otherHospitalOrg,
      city: "Pune",
      phone: "9876500002",
      profileCompleted: true,
      createdAt: now,
    });
    const requestId = await ctx.db.insert("bloodRequests", {
      requestId: "REQ-ANN-0001",
      source: "hospital",
      createdByUserId: hospitalUser,
      createdByOrgId: hospitalOrg,
      requestorName: "ANN Hospital Coordinator",
      requestorType: "representative",
      requesterPhone: "02026128000",
      requesterEmail: "ann.hospital@test.example",
      patientName: "Synthetic Patient",
      patientRef: "SYN-ANN-0001",
      patientAge: 42,
      hospitalName: "ANN Test Hospital",
      hospitalOrgId: hospitalOrg,
      city: "Pune",
      area: "Ward 4",
      bloodGroup: "O+",
      component: "red_cells",
      units,
      requiredBy: Date.now() + 6 * 3_600_000,
      urgency: "emergency",
      reason: "Synthetic post-operative haemorrhage requiring a compatibility-checked transfusion.",
      consent: true,
      status: "approved",
      createdAt: now,
      updatedAt: now,
    });
    return { hospitalOrg, hospitalUser, otherHospitalOrg, otherHospitalUser, requestId };
  });
}

type DonorOptions = {
  label: string;
  city?: string;
  bloodGroup?: "O+" | "O-" | "A+" | "B+" | "AB+" | "A-" | "B-" | "AB-";
  lastDonationDate?: string;
  available?: boolean;
  consent?: "active" | "missing" | "revoked" | "expired";
};

async function addDonor(t: TestApp, options: DonorOptions) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const user = await ctx.db.insert("users", {
      name: options.label,
      email: `${options.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@test.example`,
      role: "donor",
      city: options.city ?? "Pune",
      phone: "9876510000",
      profileCompleted: true,
      createdAt: now,
    });
    const profile = await ctx.db.insert("donorProfiles", {
      userId: user,
      donorId: `DON-${options.label.toUpperCase().replace(/[^A-Z0-9]+/g, "-")}`,
      fullName: options.label,
      bloodGroup: options.bloodGroup ?? "O-",
      dateOfBirth: "1990-01-01",
      phone: "9876510000",
      email: `${options.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@test.example`,
      address: "3 Donor Lane",
      city: options.city ?? "Pune",
      available: options.available ?? true,
      shareContact: true,
      lastDonationDate: options.lastDonationDate ?? iso(-200),
      createdAt: now,
      updatedAt: now,
    });
    const consent = options.consent ?? "active";
    if (consent !== "missing") {
      await ctx.db.insert("donorConsents", {
        donorUserId: user,
        donorProfileId: profile,
        shareLocation: true,
        grantedAt: now - DAY,
        expiresAt: consent === "expired" ? now - 1 : now + 7 * DAY,
        revokedAt: consent === "revoked" ? now - 1 : undefined,
        updatedAt: now,
      });
    }
    return { user, profile };
  });
}

async function invitations(t: TestApp) {
  return await t.run((ctx) => ctx.db.query("donorInvitations").collect());
}

async function telemetry(t: TestApp) {
  return await t.run((ctx) => ctx.db.query("mlInferenceLog").collect());
}

function assentedIds(stub: Stub, path: string): DonorId[] {
  const call = stub.calls.find((entry) => entry.path === path);
  return (call?.body.donors ?? []).filter((donor) => donor.consented === true).map((donor) => String(donor.donor_id));
}

describe("ANN donor ranking: success and fallback", () => {
  test("Test 1: a complete ANN batch ranks donors without invoking the Random Forest", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const near = await addDonor(t, { label: "Near Donor", city: "Pune" });
    const far = await addDonor(t, { label: "Far Donor", city: "Mumbai", bloodGroup: "O-" });

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      ann: (body) => jsonResponse(scores(body, (i) => (i === 0 ? 0.2 : 0.9), "ann")),
    });

    expect(result.model).toBe("python_ann");
    expect(result.invited).toBe(2);
    // The ANN is the primary ranker: it runs first, and a complete batch means
    // the Random Forest is never contacted (the stub throws if it is).
    expect(stub.calls.map((call) => call.path)).toEqual(["/ai/ann/predict/batch"]);
    expect(stub.calls.every((call) => call.authorization === "Bearer synthetic-test-token")).toBe(true);
    expect(assentedIds(stub, "/ai/ann/predict/batch").sort()).toEqual(
      [String(near.profile), String(far.profile)].sort(),
    );

    const rows = await invitations(t);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.responseProbability)).toEqual([0.9, 0.2]);
    expect(rows.every((row) => row.responseModel === "ann_donor_response")).toBe(true);
    expect(rows.every((row) => row.responseModelVersion === "ann-synthetic-1")).toBe(true);
    expect(rows.every((row) => row.responseModelSynthetic === true)).toBe(true);
    expect(rows.every((row) => typeof row.predictedAt === "number")).toBe(true);
    expect(rows.map((row) => row.status)).toEqual(["sent", "sent"]);
    expect(rows[0].donorProfileId).toBe(far.profile);

    const log = await telemetry(t);
    const ann = log.find((row) => row.modelKind === "ann_donor");
    expect(ann).toMatchObject({ okCount: 1, errorCount: 0, fallbackCount: 0 });
    expect(log.some((row) => row.modelKind === "random_forest_donor")).toBe(false);
  });

  test("Test 1b: ANN ranking does not depend on the Random Forest being available", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    await addDonor(t, { label: "RF Outage One" });
    await addDonor(t, { label: "RF Outage Two" });

    let rfCalls = 0;
    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: () => {
        rfCalls += 1;
        return jsonResponse({ detail: "random forest unavailable" }, 503);
      },
      ann: (body) => jsonResponse(scores(body, (i) => (i === 0 ? 0.1 : 0.8), "ann")),
    });

    expect(result.model).toBe("python_ann");
    expect(result.invited).toBe(2);
    expect(rfCalls).toBe(0);
    expect(stub.calls.map((call) => call.path)).toEqual(["/ai/ann/predict/batch"]);
    expect((await telemetry(t)).some((row) => row.modelKind === "random_forest_donor")).toBe(false);

    const rows = await invitations(t);
    expect(rows.map((row) => row.responseProbability)).toEqual([0.8, 0.1]);
    expect(rows.every((row) => row.responseModel === "ann_donor_response")).toBe(true);
  });

  test("Test 2: an ANN 503 falls back to the Random Forest ranking", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    await addDonor(t, { label: "RF Donor One" });
    await addDonor(t, { label: "RF Donor Two" });

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body) => jsonResponse(scores(body, (i) => (i === 0 ? 0.31 : 0.77), "rf")),
      ann: () => jsonResponse({ detail: "model unavailable" }, 503),
    });

    expect(result.model).toBe("python_random_forest");
    expect(result.invited).toBe(2);
    // The ANN is attempted first; only its failure triggers the fallback.
    expect(stub.calls.map((call) => call.path)).toEqual([
      "/ai/ann/predict/batch",
      "/v1/predict/donor/batch",
    ]);

    const rows = await invitations(t);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.responseProbability)).toEqual([0.77, 0.31]);
    expect(rows.every((row) => row.responseModel === "random_forest_donor_response")).toBe(true);
    expect(rows.every((row) => row.responseModelVersion === "rf-synthetic-1")).toBe(true);
    expect(rows.every((row) => row.responseExplanation === "Synthetic test score.")).toBe(true);

    const log = await telemetry(t);
    const ann = log.find((row) => row.modelKind === "ann_donor");
    const rf = log.find((row) => row.modelKind === "random_forest_donor");
    expect(ann).toMatchObject({ okCount: 0, errorCount: 1, fallbackCount: 1 });
    expect(rf).toMatchObject({ okCount: 1, fallbackCount: 0 });
  });

  test("Test 3: an ANN timeout falls back to the Random Forest and stays idempotent", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    await addDonor(t, { label: "Timeout Donor" });

    const annTimeout: MlHandler = () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    };
    const first = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body) => jsonResponse(scores(body, () => 0.55, "rf")),
      ann: annTimeout,
    });

    expect(first.result.model).toBe("python_random_forest");
    expect(first.result.invited).toBe(1);
    // ANN requests are not retried, so the timeout produces exactly one ANN
    // call, followed by one Random Forest fallback call.
    expect(first.stub.calls.map((call) => call.path)).toEqual([
      "/ai/ann/predict/batch",
      "/v1/predict/donor/batch",
    ]);

    const afterFirst = await invitations(t);
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0].responseProbability).toBe(0.55);

    const retry = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body) => jsonResponse(scores(body, () => 0.55, "rf")),
      ann: annTimeout,
    });
    expect(retry.result.invited).toBe(0);
    const afterRetry = await invitations(t);
    expect(afterRetry).toHaveLength(1);
    expect(afterRetry[0]._id).toBe(afterFirst[0]._id);
    expect(await t.run((ctx) => ctx.db.query("notifications").collect())).toHaveLength(1);
  });

  test("Test 4: a partial ANN batch is rejected and the complete RF ranking is kept", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const donors = [
      await addDonor(t, { label: "Partial One" }),
      await addDonor(t, { label: "Partial Two" }),
      await addDonor(t, { label: "Partial Three" }),
    ];

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body) => jsonResponse(scores(body, (i) => 0.2 + i * 0.1, "rf")),
      ann: (body) => {
        const complete = scores(body, () => 0.99, "ann");
        // ANN scores only the first two candidates.
        return jsonResponse({ model_ready: true, results: complete.results.slice(0, 2) });
      },
    });

    expect(result.model).toBe("python_random_forest");
    expect(result.invited).toBe(3);
    expect(stub.calls.map((call) => call.path)).toEqual([
      "/ai/ann/predict/batch",
      "/v1/predict/donor/batch",
    ]);
    // The fallback covers the complete eligible candidate set.
    const rfBody = stub.calls.find((call) => call.path === "/v1/predict/donor/batch")?.body.donors ?? [];
    expect(new Set(rfBody.map((donor) => String(donor.donor_id))).size).toBe(donors.length);
    const rows = await invitations(t);
    expect(rows).toHaveLength(3);
    expect(
      rows.map((row) => Math.round((row.responseProbability ?? -1) * 1000) / 1000).sort((a, b) => a - b),
    ).toEqual([0.2, 0.3, 0.4]);
    expect(rows.some((row) => row.responseProbability === 0.99)).toBe(false);
    expect(rows.every((row) => row.responseModel === "random_forest_donor_response")).toBe(true);
    expect(new Set(rows.map((row) => row.donorProfileId)).size).toBe(donors.length);

    const ann = (await telemetry(t)).find((row) => row.modelKind === "ann_donor");
    expect(ann).toMatchObject({ okCount: 0, fallbackCount: 1 });
  });

  test("Test 5: ANN and Random Forest failure produces distance-only ordering with explicit metadata", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const far = await addDonor(t, { label: "Zone Far", city: "Mumbai" });
    const near = await addDonor(t, { label: "Zone Near", city: "Pune" });

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: () => jsonResponse({ detail: "donor model unavailable" }, 503),
      ann: () => jsonResponse({ detail: "donor model unavailable" }, 503),
    });

    // The service is configured but neither model produced a ranking. The ANN
    // is asked first; the Random Forest fallback retries once (two attempts).
    expect(stub.calls.map((call) => call.path)).toEqual([
      "/ai/ann/predict/batch",
      "/v1/predict/donor/batch",
      "/v1/predict/donor/batch",
    ]);
    expect(result.invited).toBe(2);
    expect(result.model).toBe("distance_only_fallback");

    const rows = await invitations(t);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.responseProbability === undefined)).toBe(true);
    expect(rows.every((row) => row.predictedAt === undefined)).toBe(true);
    expect(rows.every((row) => row.responseModelVersion === undefined)).toBe(true);
    expect(rows.every((row) => row.responseModel === "distance_only_fallback")).toBe(true);
    expect(rows.every((row) => row.responseExplanation?.includes("HTTP 503"))).toBe(true);
    const distances = rows.map((row) => row.distanceKm ?? Number.MAX_SAFE_INTEGER);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(rows[0].donorProfileId).toBe(near.profile);
    expect(distances[0]).toBeLessThan(distances[1]);
    expect(rows[1].donorProfileId).toBe(far.profile);
    for (const row of rows) {
      expect(row.responseProbability ?? null).toBeNull();
    }

    const log = await telemetry(t);
    const rf = log.find((row) => row.modelKind === "random_forest_donor");
    const ann = log.find((row) => row.modelKind === "ann_donor");
    expect(rf).toMatchObject({ okCount: 0, errorCount: 1, fallbackCount: 1 });
    expect(ann).toMatchObject({ okCount: 0, errorCount: 1, fallbackCount: 1 });

    const audits = await t.run((ctx) => ctx.db.query("auditLogs").collect());
    expect(audits.some((row) => row.action === "donorFallback.invitations")).toBe(true);
  });

  test("Test 6: invalid ANN payloads are rejected and never reach invitation records", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const first = await addDonor(t, { label: "Malformed One" });
    await addDonor(t, { label: "Malformed Two" });

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body) => jsonResponse(scores(body, (i) => 0.44 + i * 0.01, "rf")),
      ann: () =>
        jsonResponse({
          model_ready: true,
          results: [
            { donor_id: String(first.profile), status: "ok", response_probability: "0.99" },
            { donor_id: "not-a-real-donor", status: "ok", response_probability: 0.98 },
            { donor_id: String(first.profile), status: "ok", response_probability: Number.NaN },
            { status: "ok", response_probability: 0.97 },
            { donor_id: String(first.profile), status: "error", response_probability: 0.96 },
          ],
        }),
    });

    expect(result.model).toBe("python_random_forest");
    expect(stub.calls.map((call) => call.path)).toEqual([
      "/ai/ann/predict/batch",
      "/v1/predict/donor/batch",
    ]);
    const rows = await invitations(t);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.responseProbability).sort()).toEqual([0.44, 0.45]);
    for (const row of rows) {
      expect(Number.isFinite(row.responseProbability)).toBe(true);
      expect(row.responseProbability).toBeGreaterThanOrEqual(0);
      expect(row.responseProbability).toBeLessThanOrEqual(1);
      expect(row.responseModel).toBe("random_forest_donor_response");
    }
    // The malformed duplicate for the first donor must not create a second row.
    expect(rows.filter((row) => row.donorProfileId === first.profile)).toHaveLength(1);
  });
});

describe("ANN donor ranking: consent, eligibility and idempotency", () => {
  test("Test 7: donors without active consent never reach the model or an invitation", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const consented = await addDonor(t, { label: "Consented Donor" });
    const missing = await addDonor(t, { label: "No Consent Donor", consent: "missing" });
    const revoked = await addDonor(t, { label: "Revoked Donor", consent: "revoked" });
    const expired = await addDonor(t, { label: "Expired Donor", consent: "expired" });

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body) => jsonResponse(scores(body, () => 0.6, "rf")),
      ann: (body) => {
        const complete = scores(body, () => 0.95, "ann");
        // A malicious/buggy service tries to score non-consented donors too.
        complete.results.push(
          donorResult(String(missing.profile), 0.99),
          donorResult(String(revoked.profile), 0.98),
          donorResult(String(expired.profile), 0.97),
        );
        return jsonResponse(complete);
      },
    });

    expect(result.skippedNoConsent).toBe(3);
    expect(result.invited).toBe(1);
    expect(stub.calls.map((call) => call.path)).toEqual(["/ai/ann/predict/batch"]);
    const annBody = stub.calls.find((call) => call.path === "/ai/ann/predict/batch")?.body.donors ?? [];
    expect(annBody.map((donor) => String(donor.donor_id))).toEqual([String(consented.profile)]);
    expect(annBody.every((donor) => donor.consented === true)).toBe(true);

    const rows = await invitations(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].donorProfileId).toBe(consented.profile);
    for (const blocked of [missing, revoked, expired]) {
      expect(rows.some((row) => row.donorProfileId === blocked.profile)).toBe(false);
    }
  });

  test("Test 7b: consent is revalidated at write time even if a forged score is supplied", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const consented = await addDonor(t, { label: "Write Consented" });
    const missing = await addDonor(t, { label: "Write No Consent", consent: "missing" });

    const prepared = await t.run(async () => {
      const profileA = consented.profile;
      const profileB = missing.profile;
      return {
        covered: false,
        shortfall: 3,
        requestCode: "REQ-ANN-0001",
        requestingOrgId: network.hospitalOrg,
        organizationName: "ANN Test Hospital",
        organizationCity: "Pune",
        bloodGroup: "O+",
        component: "red_cells",
        urgency: "emergency",
        isDemo: false,
        eligible: 2,
        skippedNoConsent: 0,
        skippedMedicalInterval: 0,
        candidates: [
          {
            donorProfileId: profileA,
            donorUserId: consented.user,
            distanceKm: 3,
            daysSinceDonation: 200,
            previousDonations: 1,
            priorResponseRate: 0.5,
            idempotencyKey: `${network.requestId}:${profileA}`,
          },
          {
            donorProfileId: profileB,
            donorUserId: missing.user,
            distanceKm: 1,
            daysSinceDonation: 200,
            previousDonations: 1,
            priorResponseRate: 0.5,
            idempotencyKey: `${network.requestId}:${profileB}`,
          },
        ],
      };
    });

    const result = await t.mutation(internal.donorPrediction.commitDonorEscalation, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      prepared,
      scores: [
        {
          donorProfileId: consented.profile,
          responseProbability: 0.4,
          responseModel: "ann_donor_response",
          modelVersion: "forged",
          synthetic: true,
          explanation: "Synthetic test score.",
        },
        {
          donorProfileId: missing.profile,
          responseProbability: 0.99,
          responseModel: "ann_donor_response",
          modelVersion: "forged",
          synthetic: true,
          explanation: "Synthetic test score.",
        },
      ],
      model: "python_ann",
    });

    expect(result.invited).toBe(1);
    const rows = await invitations(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].donorProfileId).toBe(consented.profile);
    expect(rows.some((row) => row.donorProfileId === missing.profile)).toBe(false);
  });

  test("Test 8: deterministic eligibility outranks a high ANN score", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const eligible = await addDonor(t, { label: "Eligible Donor" });
    const recent = await addDonor(t, { label: "Recent Donor", lastDonationDate: iso(-10) });
    const incompatible = await addDonor(t, { label: "Wrong Group Donor", bloodGroup: "AB+" });
    const paused = await addDonor(t, { label: "Paused Donor", available: false });

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body) => jsonResponse(scores(body, () => 0.5, "rf")),
      ann: (body) => {
        const complete = scores(body, () => 0.99, "ann");
        complete.results.push(
          donorResult(String(recent.profile), 1),
          donorResult(String(incompatible.profile), 1),
        );
        return jsonResponse(complete);
      },
    });

    expect(result.skippedMedicalInterval).toBe(1);
    expect(result.invited).toBe(1);
    expect(stub.calls.map((call) => call.path)).toEqual(["/ai/ann/predict/batch"]);
    const annIds = (stub.calls.find((call) => call.path === "/ai/ann/predict/batch")?.body.donors ?? []).map(
      (donor) => String(donor.donor_id),
    );
    expect(annIds).toEqual([String(eligible.profile)]);

    const rows = await invitations(t);
    expect(rows).toHaveLength(1);
    expect(rows[0].donorProfileId).toBe(eligible.profile);
    for (const blocked of [recent, incompatible, paused]) {
      expect(rows.some((row) => row.donorProfileId === blocked.profile)).toBe(false);
    }
  });

  test("Test 8b: eligibility is revalidated at write time for a forged candidate", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    const recent = await addDonor(t, { label: "Write Recent Donor", lastDonationDate: iso(-5) });

    const prepared = {
      covered: false,
      shortfall: 3,
      requestCode: "REQ-ANN-0001",
      requestingOrgId: network.hospitalOrg,
      organizationName: "ANN Test Hospital",
      organizationCity: "Pune",
      bloodGroup: "O+" as const,
      component: "red_cells" as const,
      urgency: "emergency",
      isDemo: false,
      eligible: 1,
      skippedNoConsent: 0,
      skippedMedicalInterval: 0,
      candidates: [
        {
          donorProfileId: recent.profile,
          donorUserId: recent.user,
          distanceKm: 1,
          daysSinceDonation: 5,
          previousDonations: 2,
          priorResponseRate: 0.5,
          idempotencyKey: `${network.requestId}:${recent.profile}`,
        },
      ],
    };

    const result = await t.mutation(internal.donorPrediction.commitDonorEscalation, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      prepared,
      scores: [
        {
          donorProfileId: recent.profile,
          responseProbability: 1,
          responseModel: "ann_donor_response",
          modelVersion: "forged",
          synthetic: true,
          explanation: "Synthetic test score.",
        },
      ],
      model: "python_ann",
    });

    expect(result.invited).toBe(0);
    expect(await invitations(t)).toHaveLength(0);
  });

  test("Test 9: repeating the same escalation never duplicates invitations or notifications", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    await addDonor(t, { label: "Repeat One" });
    await addDonor(t, { label: "Repeat Two" });

    const handlers = {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: (body: MlCall["body"]) => jsonResponse(scores(body, () => 0.5, "rf")),
      ann: (body: MlCall["body"]) => jsonResponse(scores(body, () => 0.8, "ann")),
    };

    const first = await escalate(t, handlers);
    const second = await escalate(t, handlers);
    const third = await escalate(t, handlers);

    expect(first.result.invited).toBe(2);
    expect(second.result.invited).toBe(0);
    expect(third.result.invited).toBe(0);
    const rows = await invitations(t);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.idempotencyKey)).size).toBe(2);
    expect(new Set(rows.map((row) => row.donorProfileId)).size).toBe(2);
    const notifications = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(notifications).toHaveLength(2);
  });

  test("Test 10: no eligible candidates means no model call and no invitation", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    await addDonor(t, { label: "Unconsented Only", consent: "missing" });

    const { result, stub } = await escalate(t, {
      requestId: network.requestId,
      actorUserId: network.hospitalUser,
      rf: () => jsonResponse({ model_ready: true, results: [] }),
      ann: () => jsonResponse({ model_ready: true, results: [] }),
    });

    expect(stub.calls).toHaveLength(0);
    expect(result.invited).toBe(0);
    expect(result.eligible).toBe(0);
    expect(result.skippedNoConsent).toBe(1);
    expect(await invitations(t)).toHaveLength(0);
    expect(await telemetry(t)).toHaveLength(0);
    expect(result.note).toContain("No donors with active location consent");
  });

  test("Test 11: a hospital from another organization cannot escalate the request", async () => {
    const t = convexTest(schema, modules);
    const network = await setup(t);
    await addDonor(t, { label: "Scope Donor" });

    let fetchCalls = 0;
    const previousFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return jsonResponse({ model_ready: true, results: [] });
    }) as typeof fetch;
    try {
      await expect(
        t
          .withIdentity({ subject: String(network.otherHospitalUser) })
          .action(api.donorFallback.escalateRequest, { requestId: network.requestId }),
      ).rejects.toThrow(/requesting institution/i);
    } finally {
      globalThis.fetch = previousFetch;
    }
    expect(fetchCalls).toBe(0);
    expect(await invitations(t)).toHaveLength(0);
  });
});
