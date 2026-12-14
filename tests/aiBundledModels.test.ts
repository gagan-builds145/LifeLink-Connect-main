import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./aiRegistry.ts": () => import("../src/convex/aiRegistry"),
  "./aiBundledModels.ts": () => import("../src/convex/aiBundledModels"),
};

type TestApp = TestConvex<typeof schema>;

async function seed(t: TestApp) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const admin = await ctx.db.insert("users", {
      name: "AI Admin",
      email: "bundled-admin@test.example",
      role: "admin",
      profileCompleted: true,
      createdAt: now,
    });
    const outsider = await ctx.db.insert("users", {
      name: "Outsider",
      email: "bundled-outsider@test.example",
      role: "community",
      profileCompleted: true,
      createdAt: now,
    });
    return { admin, outsider };
  });
}

describe("bundled ML model registration", () => {
  test("registers the six trained artifacts and stays idempotent", async () => {
    const t = convexTest(schema, modules);
    const { admin } = await seed(t);
    const asAdmin = t.withIdentity({ subject: admin });

    const first = await asAdmin.mutation(api.aiBundledModels.registerBundledModels, {});
    expect(first.modelsCreated).toBe(6);
    expect(first.datasetsCreated).toBe(3);
    expect(first.versions.cnn_research).toBeUndefined();

    const afterFirst = await t.run(async (ctx) => ({
      models: await ctx.db.query("aiModelArtifacts").collect(),
      datasets: await ctx.db.query("aiDatasets").collect(),
    }));
    expect(afterFirst.models).toHaveLength(6);
    expect(afterFirst.datasets).toHaveLength(3);
    for (const model of afterFirst.models) {
      expect(model.status).toBe("candidate");
      expect(model.validationStatus).toBe("verified");
      expect(model.deploymentStatus).toBe("not_deployed");
      expect(model.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(model.purpose).toBeTruthy();
    }

    const second = await asAdmin.mutation(api.aiBundledModels.registerBundledModels, {});
    expect(second.modelsCreated).toBe(0);
    expect(second.modelsUpdated).toBe(0);
    expect(second.modelsUnchanged).toBe(6);
    expect(second.datasetsCreated).toBe(0);
    expect(second.datasetsReused).toBe(3);

    const afterSecond = await t.run(async (ctx) => ({
      models: await ctx.db.query("aiModelArtifacts").collect(),
    }));
    expect(afterSecond.models).toHaveLength(6);
  });

  test("a dry run reports changes without writing them", async () => {
    const t = convexTest(schema, modules);
    const { admin } = await seed(t);
    const asAdmin = t.withIdentity({ subject: admin });

    const plan = await asAdmin.mutation(api.aiBundledModels.registerBundledModels, {
      dryRun: true,
    });
    expect(plan.modelsCreated).toBe(6);
    const rows = await t.run(async (ctx) => ctx.db.query("aiModelArtifacts").collect());
    expect(rows).toHaveLength(0);
  });

  test("non-administrators cannot register or promote models", async () => {
    const t = convexTest(schema, modules);
    const { outsider } = await seed(t);
    const asOutsider = t.withIdentity({ subject: outsider });

    await expect(
      asOutsider.mutation(api.aiBundledModels.registerBundledModels, {}),
    ).rejects.toThrow();
  });

  test("registration never promotes, and promotion exposes the version", async () => {
    const t = convexTest(schema, modules);
    const { admin } = await seed(t);
    const asAdmin = t.withIdentity({ subject: admin });

    await asAdmin.mutation(api.aiBundledModels.registerBundledModels, {});
    const candidates = await asAdmin.query(api.aiRegistry.models, {});
    expect(candidates).toHaveLength(6);
    expect(candidates.every((row) => row.status === "candidate")).toBe(true);

    const xgboost = candidates.find((row) => row.modelKind === "xgboost_demand");
    expect(xgboost?.version).toBe("xgboost-demand-2026-09-30-58530099a9");

    const promoted = await asAdmin.mutation(api.aiRegistry.promoteModel, {
      artifactId: xgboost!._id,
    });
    expect(promoted.ok).toBe(true);

    const overview = await asAdmin.query(api.aiRegistry.overview, {});
    expect(overview.models.active).toBe(1);
    expect(overview.models.activeByKind[0]?.version).toBe(
      "xgboost-demand-2026-09-30-58530099a9",
    );
    expect(overview.models.registry).toHaveLength(6);

    // Deployment still requires an explicit, separately audited step.
    const active = overview.models.registry.find((row) => row.status === "active");
    expect(active?.deploymentStatus).toBe("not_deployed");
    await expect(
      asAdmin.mutation(api.aiBundledModels.markModelDeployed, {
        artifactId: active!.id as never,
        liveInferenceVerified: false,
      }),
    ).rejects.toThrow();
  });
});
