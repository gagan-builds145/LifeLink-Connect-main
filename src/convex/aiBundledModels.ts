import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { audit, requireAdmin } from "./lib/helpers";
import { BUNDLED_DATASETS, BUNDLED_MODELS } from "./lib/bundledModels";

const CHECKSUM = /^[a-f0-9]{64}$/;

function parseMetrics(metricsJson: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(metricsJson);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function hasStoredMetric(metricsJson: string): boolean {
  return Object.values(parseMetrics(metricsJson)).some(
    (value) => typeof value === "number" && Number.isFinite(value),
  );
}

/**
 * Register the trained artifacts that ship with `ml_service/artifacts`.
 *
 * Idempotent: each descriptor is matched on `modelKind` + `version`. A known
 * version has its verified metadata refreshed, an unknown one is inserted as a
 * candidate. Promotion stays a separate administrator decision, so registering
 * never makes a model "live". Registration records what is true on disk (the
 * SHA-256 of the artifact, the stored synthetic-data holdout metrics) and marks
 * deployment as `not_deployed` until live inference has been verified.
 */
export const registerBundledModels = mutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const dryRun = args.dryRun === true;
    const now = Date.now();

    for (const descriptor of [...BUNDLED_DATASETS, ...BUNDLED_MODELS]) {
      if (!CHECKSUM.test(descriptor.checksumSha256)) {
        throw new Error("A bundled descriptor has an invalid SHA-256 checksum.");
      }
    }

    let datasetsCreated = 0;
    let datasetsReused = 0;
    const datasetVersions = new Map<string, string>();
    for (const dataset of BUNDLED_DATASETS) {
      datasetVersions.set(dataset.datasetKey, dataset.version);
      const existing = await ctx.db
        .query("aiDatasets")
        .withIndex("by_dataset", (q) =>
          q.eq("datasetKey", dataset.datasetKey).eq("version", dataset.version),
        )
        .first();
      if (existing) {
        datasetsReused += 1;
        continue;
      }
      datasetsCreated += 1;
      if (dryRun) continue;
      await ctx.db.insert("aiDatasets", {
        ...dataset,
        status: "active",
        createdAt: now,
        createdByUserId: admin._id,
      });
    }

    let modelsCreated = 0;
    let modelsUpdated = 0;
    let modelsUnchanged = 0;
    const versions: Record<string, string> = {};

    for (const descriptor of BUNDLED_MODELS) {
      const datasetVersion = datasetVersions.get(descriptor.datasetKey);
      if (!datasetVersion) {
        throw new Error(`No bundled dataset version for ${descriptor.datasetKey}.`);
      }
      const metricsJson = descriptor.metricsJson;
      if (!hasStoredMetric(metricsJson)) {
        throw new Error(`${descriptor.modelKind} has no stored evaluation metric.`);
      }
      const trainedAt = Date.parse(descriptor.trainedAt);
      if (!Number.isFinite(trainedAt)) {
        throw new Error(`${descriptor.modelKind} has an invalid training timestamp.`);
      }
      versions[descriptor.modelKind] = descriptor.version;

      const existing = await ctx.db
        .query("aiModelArtifacts")
        .withIndex("by_kind", (q) => q.eq("modelKind", descriptor.modelKind))
        .filter((q) => q.eq(q.field("version"), descriptor.version))
        .first();

      const metadata = {
        datasetKey: descriptor.datasetKey,
        datasetVersion,
        framework: descriptor.framework,
        artifactKey: descriptor.artifactKey,
        artifactFormat: descriptor.artifactFormat,
        sizeBytes: descriptor.sizeBytes,
        checksumSha256: descriptor.checksumSha256,
        metricsJson,
        trainingConfigJson: descriptor.trainingConfigJson,
        trainedAt,
        purpose: descriptor.purpose,
        validationStatus: "verified" as const,
      };

      if (existing) {
        const changed =
          existing.checksumSha256 !== metadata.checksumSha256 ||
          existing.sizeBytes !== metadata.sizeBytes ||
          existing.metricsJson !== metadata.metricsJson ||
          existing.trainedAt !== metadata.trainedAt ||
          existing.artifactKey !== metadata.artifactKey ||
          existing.purpose !== metadata.purpose ||
          existing.validationStatus !== "verified";
        if (!changed) {
          modelsUnchanged += 1;
          continue;
        }
        modelsUpdated += 1;
        if (!dryRun) await ctx.db.patch(existing._id, metadata);
        continue;
      }

      modelsCreated += 1;
      if (dryRun) continue;
      await ctx.db.insert("aiModelArtifacts", {
        ...metadata,
        modelKind: descriptor.modelKind,
        version: descriptor.version,
        status: "candidate",
        deploymentStatus: "not_deployed",
        createdAt: now,
      });
    }

    if (!dryRun) {
      await audit(ctx, {
        actor: admin,
        action: "ai.bundled_models_registered",
        entityType: "aiModelArtifacts",
        entityId: "bundled-artifacts",
        detail: `bundled models: ${modelsCreated} created, ${modelsUpdated} updated, ${modelsUnchanged} unchanged, ${datasetsCreated} datasets created`,
      });
    }

    return {
      dryRun,
      datasetsCreated,
      datasetsReused,
      modelsCreated,
      modelsUpdated,
      modelsUnchanged,
      versions,
    };
  },
});

/**
 * Mark an already-promoted, verified model as deployed after live inference has
 * actually been observed from the deployment. This never promotes a model.
 */
export const markModelDeployed = mutation({
  args: {
    artifactId: v.id("aiModelArtifacts"),
    liveInferenceVerified: v.boolean(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const artifact = await ctx.db.get(args.artifactId);
    if (!artifact) throw new Error("Model artifact not found.");
    if (artifact.status !== "active") {
      throw new Error("Only an active (promoted) model can be marked deployed.");
    }
    if (artifact.validationStatus !== "verified" || !CHECKSUM.test(artifact.checksumSha256)) {
      throw new Error("Unverified artifacts cannot be marked deployed.");
    }
    if (!args.liveInferenceVerified) {
      throw new Error("Live inference must be observed before a model is marked deployed.");
    }
    await ctx.db.patch(artifact._id, { deploymentStatus: "deployed" });
    await audit(ctx, {
      actor: admin,
      action: "ai.model_deployed",
      entityType: "aiModelArtifacts",
      entityId: artifact._id,
      detail: `${artifact.modelKind}@${artifact.version}: live inference verified`,
    });
    return { ok: true };
  },
});
