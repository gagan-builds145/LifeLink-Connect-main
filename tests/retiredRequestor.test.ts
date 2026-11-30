import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Requestor retirement — acting gates.
 *
 * `requestor` is a retired identity: it is kept on old accounts only so their
 * history still resolves. These tests call the backend mutations directly, the
 * way a forged API call would, and prove such an account cannot upload or
 * remove a document, edit a donor profile, or apply as a Guardian.
 *
 * A legacy requestor may still own an old donor profile and old documents; that
 * data is left untouched. Only *new* actions are refused.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./allocation.ts": () => import("../src/convex/allocation"),
  "./documents.ts": () => import("../src/convex/documents"),
  "./donors.ts": () => import("../src/convex/donors"),
  "./guardian.ts": () => import("../src/convex/guardian"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/requestLifecycle.ts": () => import("../src/convex/lib/requestLifecycle"),
  "./lib/stockWatch.ts": () => import("../src/convex/lib/stockWatch"),
  "./lib/vault.ts": () => import("../src/convex/lib/vault"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;

const NOW = Date.now();
const PDF_BYTES = new TextEncoder().encode("%PDF-1.4 retired requestor test");

async function seedUser(t: TestApp, role: string, email: string) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: `${role} account`,
      email,
      role: role as never,
      roles: [role] as never,
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

async function seedDonorProfile(t: TestApp, userId: string, donorId: string, bloodGroup: string) {
  return await t.run(async (ctx) =>
    ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName: "Legacy Requestor",
      bloodGroup: bloodGroup as never,
      dateOfBirth: "1990-01-01",
      phone: "+919876543210",
      email: "legacy@retired.test",
      address: "12 MG Road, Pune",
      city: "Pune",
      available: true,
      shareContact: false,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
}

async function seed(t: TestApp) {
  const requestor = await seedUser(t, "requestor", "requestor@retired.test");
  const donor = await seedUser(t, "community", "donor@retired.test");
  const admin = await seedUser(t, "admin", "admin@retired.test");
  const requestorDonorProfile = await seedDonorProfile(t, String(requestor), "LL-D-9001", "O+");
  await seedDonorProfile(t, String(donor), "LL-D-9002", "A+");
  return { requestor, donor, admin, requestorDonorProfile };
}

async function storePdf(t: TestApp) {
  return await t.run(async (ctx) =>
    ctx.storage.store(new Blob([PDF_BYTES], { type: "application/pdf" })),
  );
}

describe("retired requestor: documents", () => {
  test("cannot attach a new document, and nothing is recorded", async () => {
    const t = convexTest(schema, modules);
    const { requestor } = await seed(t);
    const asRequestor = t.withIdentity({ subject: String(requestor) });
    const storageId = await storePdf(t);

    await expect(
      asRequestor.mutation(api.documents.attachDocument, {
        storageId,
        fileName: "report.pdf",
        contentType: "application/pdf",
        size: PDF_BYTES.length,
      }),
    ).rejects.toThrow(/not authorized/i);

    const rows = await t.run((ctx) => ctx.db.query("documentMetadata").collect());
    expect(rows).toHaveLength(0);
  });

  test("cannot remove an old document it still owns", async () => {
    const t = convexTest(schema, modules);
    const { requestor } = await seed(t);
    const asRequestor = t.withIdentity({ subject: String(requestor) });
    const storageId = await storePdf(t);
    const documentId = await t.run(async (ctx) =>
      ctx.db.insert("documentMetadata", {
        storageId,
        uploadedByUserId: requestor,
        fileName: "old-report.pdf",
        contentType: "application/pdf",
        size: PDF_BYTES.length,
        scanStatus: "clean",
        createdAt: NOW,
      }),
    );

    await expect(
      asRequestor.mutation(api.documents.remove, { documentId }),
    ).rejects.toThrow(/not authorized/i);

    const row = await t.run((ctx) => ctx.db.get(documentId));
    expect(row).not.toBeNull();
  });

  test("a donor account can still upload and remove its own document", async () => {
    const t = convexTest(schema, modules);
    const { donor } = await seed(t);
    const asDonor = t.withIdentity({ subject: String(donor) });
    const storageId = await storePdf(t);

    const attached = await asDonor.mutation(api.documents.attachDocument, {
      storageId,
      fileName: "report.pdf",
      contentType: "application/pdf",
      size: PDF_BYTES.length,
    });
    await asDonor.mutation(api.documents.remove, { documentId: attached.documentId });

    const rows = await t.run((ctx) => ctx.db.query("documentMetadata").collect());
    expect(rows).toHaveLength(0);
  });
});

describe("retired requestor: donor profile", () => {
  test("cannot change the blood group on a donor profile it still owns", async () => {
    const t = convexTest(schema, modules);
    const { requestor, requestorDonorProfile } = await seed(t);
    const asRequestor = t.withIdentity({ subject: String(requestor) });

    await expect(
      asRequestor.mutation(api.donors.setBloodGroup, { bloodGroup: "AB-" }),
    ).rejects.toThrow(/not authorized/i);

    const profile = await t.run((ctx) => ctx.db.get(requestorDonorProfile));
    expect(profile?.bloodGroup).toBe("O+");
  });

  test("cannot read the donor blood group history", async () => {
    const t = convexTest(schema, modules);
    const { requestor } = await seed(t);
    const asRequestor = t.withIdentity({ subject: String(requestor) });

    await expect(asRequestor.query(api.donors.bloodGroupHistory, {})).rejects.toThrow(
      /not authorized/i,
    );
  });
});

describe("retired requestor: Guardian onboarding", () => {
  test("cannot start a Guardian application from its old donor profile", async () => {
    const t = convexTest(schema, modules);
    const { requestor } = await seed(t);
    const asRequestor = t.withIdentity({ subject: String(requestor) });

    await expect(
      asRequestor.mutation(api.guardian.registerExistingDonor, { donorId: "LL-D-9001" }),
    ).rejects.toThrow(/cannot register as ambulance Guardians/i);

    const profiles = await t.run((ctx) => ctx.db.query("guardianProfiles").collect());
    expect(profiles).toHaveLength(0);
  });

  test("cannot save or submit an application left behind by an old account", async () => {
    const t = convexTest(schema, modules);
    const { requestor } = await seed(t);
    const asRequestor = t.withIdentity({ subject: String(requestor) });
    await t.run(async (ctx) =>
      ctx.db.insert("guardianProfiles", {
        userId: requestor,
        companyName: "Legacy Ambulance",
        contactPerson: "Legacy Requestor",
        phone: "+919876543210",
        city: "Pune",
        address: "12 MG Road, Pune",
        online: false,
        documentsStatus: "pending",
        status: "DRAFT",
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );

    await expect(
      asRequestor.mutation(api.guardian.saveApplication, { city: "Mumbai" }),
    ).rejects.toThrow(/not authorized/i);
    await expect(
      asRequestor.mutation(api.guardian.submitApplication, {}),
    ).rejects.toThrow(/not authorized/i);
    await expect(asRequestor.query(api.guardian.myGuardianApplication, {})).rejects.toThrow(
      /not authorized/i,
    );
  });

  test("a donor account can still start Guardian onboarding", async () => {
    const t = convexTest(schema, modules);
    const { donor } = await seed(t);
    const asDonor = t.withIdentity({ subject: String(donor) });

    const result = await asDonor.mutation(api.guardian.registerExistingDonor, {
      donorId: "LL-D-9002",
    });
    expect(result.profileId).toBeTruthy();
  });
});

describe("retired requestor: promotion paths", () => {
  test("cannot be converted into a drone operations account", async () => {
    const t = convexTest(schema, modules);
    const { admin, requestor } = await seed(t);
    const asAdmin = t.withIdentity({ subject: String(admin) });

    await expect(
      asAdmin.mutation(api.allocation.grantDroneOps, { email: "requestor@retired.test" }),
    ).rejects.toThrow(/convert only staff/i);

    const row = await t.run((ctx) => ctx.db.get(requestor));
    expect(row?.role).toBe("requestor");
  });
});
