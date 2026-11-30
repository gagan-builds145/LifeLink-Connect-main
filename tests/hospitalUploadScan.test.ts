import { afterEach, describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api, internal } from "../src/convex/_generated/api";

/**
 * Regression suite for the hospital medical-record upload → scan hand-off.
 *
 * The upload mutation creates a `documentMetadata` row; the scan action takes
 * that row's `documentId`. Passing the `_storage` id instead makes
 * `getScanContext` return null, so the scan silently never runs. These tests
 * pin the correct id being used and the real status transition
 * (pending → clean, pending → error).
 *
 * The local HTTP server below speaks the scanner's JSON protocol only. It exists
 * to prove the scan is wired to the right document; it performs no virus
 * detection and is not a substitute for ClamAV.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./documents.ts": () => import("../src/convex/documents"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./medicalRecords.ts": () => import("../src/convex/medicalRecords"),
  "./scan.ts": () => import("../src/convex/scan"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;

const NOW = Date.now();

async function seedHospital(t: TestApp) {
  return await t.run(async (ctx) => {
    const orgId = await ctx.db.insert("organizations", {
      orgId: "ORG-HOSP-SCAN",
      type: "hospital",
      name: "Sunrise Hospital",
      contactPerson: "Dr Rao",
      phone: "+911234567890",
      email: "ops@sunrise.test",
      address: "1 Hospital Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
    });
    const hospitalUserId = await ctx.db.insert("users", {
      name: "Dr Rao",
      email: "dr.rao@sunrise.test",
      role: "hospital",
      roles: ["hospital"],
      organizationId: orgId,
      profileCompleted: true,
      createdAt: NOW,
    });
    const donorUserId = await ctx.db.insert("users", {
      name: "Asha Donor",
      email: "asha@scan.test",
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("donorProfiles", {
      userId: donorUserId,
      donorId: "LL-D-9999",
      fullName: "Asha Donor",
      bloodGroup: "O+",
      dateOfBirth: "1994-05-10",
      phone: "+919876543210",
      email: "asha@scan.test",
      address: "12 MG Road, Pune",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
    });
    await ctx.db.insert("lifeLinkIds", {
      userId: donorUserId,
      lifeLinkId: "LL-D-9999",
      roleAtCreation: "community",
      createdAt: NOW,
    });
    return { hospitalUserId, donorUserId };
  });
}

async function uploadAsHospital(t: TestApp) {
  const { hospitalUserId } = await seedHospital(t);
  const asHospital = t.withIdentity({ subject: String(hospitalUserId) });
  const storageId = await t.run((ctx) =>
    ctx.storage.store(new Blob(["%PDF-1.4\nhospital medical record"])),
  );
  const record = await asHospital.mutation(api.medicalRecords.uploadDonorMedicalRecord, {
    lifeLinkId: "LL-D-9999",
    title: "Discharge summary",
    documentKind: "other_medical",
    storageId,
    fileName: "discharge.pdf",
    contentType: "application/pdf",
    size: 31,
  });
  return { asHospital, record, storageId };
}

afterEach(() => {
  delete process.env.MALWARE_SCANNER_URL;
  delete process.env.MALWARE_SCANNER_TOKEN;
});

describe("hospital upload handles the scan with the documentMetadata id", () => {
  test("upload returns a documentMetadata id distinct from the storage id, queued as pending", async () => {
    const t = convexTest(schema, modules);
    const { record, storageId } = await uploadAsHospital(t);

    expect(String(record.documentId)).not.toBe(String(storageId));

    const row = await t.run((ctx) => ctx.db.get(record.documentId));
    expect(row?.scanStatus).toBe("pending");
    expect(row?.storageId).toBe(storageId);

    // getScanContext must resolve the row — this is what failed when the
    // storageId was passed instead of the documentId.
    const scanCtx = await t.query(internal.documents.getScanContext, {
      documentId: record.documentId,
    });
    expect(scanCtx).not.toBeNull();
    expect(scanCtx?.storageId).toBe(storageId);
  });

  test("with no scanner configured the document moves pending → error (never clean)", async () => {
    const t = convexTest(schema, modules);
    const { asHospital, record } = await uploadAsHospital(t);

    await expect(
      asHospital.action(api.scan.scanDocument, { documentId: record.documentId }),
    ).rejects.toThrow(/quarantined/i);

    const row = await t.run((ctx) => ctx.db.get(record.documentId));
    expect(row?.scanStatus).toBe("error");
    expect(row?.scanError).toMatch(/not configured|unavailable/i);
  });

  test("with a reachable scanner returning clean the document moves pending → clean", async () => {
    const t = convexTest(schema, modules);
    const { asHospital, record, storageId } = await uploadAsHospital(t);

    let sawAuth: string | null = null;
    let scannedBytes = 0;
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname !== "/scan") return new Response("not found", { status: 404 });
        sawAuth = request.headers.get("authorization");
        scannedBytes = (await request.arrayBuffer()).byteLength;
        return Response.json({ status: "clean", engine: "clamav" });
      },
    });

    try {
      process.env.MALWARE_SCANNER_URL = `http://127.0.0.1:${server.port}`;
      process.env.MALWARE_SCANNER_TOKEN = "test-token";

      const result = await asHospital.action(api.scan.scanDocument, {
        documentId: record.documentId,
      });
      expect(result.status).toBe("clean");

      const row = await t.run((ctx) => ctx.db.get(record.documentId));
      expect(row?._id).toBe(record.documentId);
      expect(row?.scanStatus).toBe("clean");
      expect(row?.scanEngine).toBe("clamav");
      expect(row?.scanAttempts).toBe(1);
      expect(row?.storageId).toBe(storageId);

      // The scan actually fetched the stored bytes with the bearer token.
      expect(sawAuth).toBe("Bearer test-token");
      expect(scannedBytes).toBeGreaterThan(0);
    } finally {
      server.stop(true);
    }
  });
});
