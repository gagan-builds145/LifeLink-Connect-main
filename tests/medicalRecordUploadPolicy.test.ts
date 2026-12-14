import { afterEach, describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

/**
 * Hospital-only medical-record upload policy.
 *
 * Only a `hospital` account attached to a *verified* hospital organization may
 * create a patient medical record. These tests exercise the mutation directly,
 * the way a forged API call would, so nothing here depends on a hidden button or
 * a frontend route guard.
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

type Role =
  | "hospital"
  | "red_cross"
  | "admin"
  | "community"
  | "donor"
  | "requestor"
  | "guardian"
  | "drone_ops";

async function seedDonor(t: TestApp) {
  return await t.run(async (ctx) => {
    const donorUserId = await ctx.db.insert("users", {
      name: "Asha Donor",
      email: "asha@medpolicy.test",
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    await ctx.db.insert("donorProfiles", {
      userId: donorUserId,
      donorId: "LL-D-7001",
      fullName: "Asha Donor",
      bloodGroup: "O+",
      dateOfBirth: "1994-05-10",
      phone: "+919876543210",
      email: "asha@medpolicy.test",
      address: "12 MG Road, Pune",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
    });
    await ctx.db.insert("lifeLinkIds", {
      userId: donorUserId,
      lifeLinkId: "LL-D-7001",
      roleAtCreation: "community",
      createdAt: NOW,
    });
    return donorUserId;
  });
}

/** Creates an org of the given type/status plus a user carrying that role. */
async function seedActor(
  t: TestApp,
  options: {
    role: Role;
    orgType?: "hospital" | "red_cross" | "blood_bank";
    orgStatus?: "verified" | "pending" | "suspended";
    withOrg?: boolean;
  },
) {
  return await t.run(async (ctx) => {
    let organizationId: Awaited<ReturnType<typeof ctx.db.insert<"organizations">>> | undefined;
    if (options.withOrg !== false && options.orgType) {
      organizationId = await ctx.db.insert("organizations", {
        orgId: `ORG-${options.role}-${options.orgStatus ?? "verified"}`,
        type: options.orgType,
        name: `${options.role} facility`,
        contactPerson: "Contact",
        phone: "+911234567890",
        email: `org-${options.role}@medpolicy.test`,
        address: "1 Facility Road",
        city: "Pune",
        status: options.orgStatus ?? "verified",
        createdAt: NOW,
        updatedAt: NOW,
      });
    }
    const userId = await ctx.db.insert("users", {
      name: `${options.role} account`,
      email: `${options.role}-${options.orgStatus ?? "na"}@medpolicy.test`,
      role: options.role,
      roles: [options.role],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    return { userId, organizationId };
  });
}

async function storePdf(t: TestApp) {
  return await t.run((ctx) =>
    ctx.storage.store(new Blob(["%PDF-1.4\npatient discharge summary"])),
  );
}

async function uploadAs(t: TestApp, userId: string) {
  const storageId = await storePdf(t);
  const as = t.withIdentity({ subject: String(userId) });
  const result = await as.mutation(api.medicalRecords.uploadDonorMedicalRecord, {
    lifeLinkId: "LL-D-7001",
    title: "Discharge summary",
    documentKind: "discharge_summary",
    storageId,
    fileName: "discharge.pdf",
    contentType: "application/pdf",
    size: 34,
  });
  return { as, result, storageId };
}

afterEach(() => {
  delete process.env.MALWARE_SCANNER_URL;
  delete process.env.MALWARE_SCANNER_TOKEN;
});

describe("medical records: verified hospital may upload", () => {
  test("a verified hospital upload creates a pending medical record owned by that hospital", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const { userId, organizationId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });

    const { result } = await uploadAs(t, userId);

    const row = await t.run((ctx) => ctx.db.get(result.documentId));
    expect(row?.purpose).toBe("donor_medical_record");
    expect(row?.documentKind).toBe("discharge_summary");
    // The uploader is the session user, never a client-supplied id.
    expect(row?.uploadedByUserId).toBe(userId);
    // Fail-closed default: nothing is readable until a scan says clean.
    expect(row?.scanStatus).toBe("pending");

    const uploader = await t.run((ctx) => ctx.db.get(userId));
    expect(uploader?.organizationId).toBe(organizationId);
    expect(result.lifeLinkId).toBe("LL-D-7001");
  });
});

describe("medical records: every other role is refused by the backend", () => {
  const refused: Array<{ label: string; role: Role; orgType?: "hospital" | "red_cross" | "blood_bank"; withOrg?: boolean }> = [
    { label: "donor (community)", role: "community", withOrg: false },
    { label: "legacy donor", role: "donor", withOrg: false },
    { label: "legacy requestor", role: "requestor", withOrg: false },
    { label: "guardian", role: "guardian", withOrg: false },
    { label: "blood bank (red_cross role)", role: "red_cross", orgType: "blood_bank" },
    { label: "red cross", role: "red_cross", orgType: "red_cross" },
    { label: "admin", role: "admin", withOrg: false },
    { label: "drone ops", role: "drone_ops", withOrg: false },
  ];

  for (const entry of refused) {
    test(`${entry.label} cannot upload a medical record`, async () => {
      const t = convexTest(schema, modules);
      await seedDonor(t);
      const { userId } = await seedActor(t, {
        role: entry.role,
        orgType: entry.orgType,
        withOrg: entry.withOrg,
      });

      await expect(uploadAs(t, userId)).rejects.toThrow(/not authorized/i);

      const rows = await t.run((ctx) => ctx.db.query("documentMetadata").collect());
      expect(rows).toHaveLength(0);
    });
  }

  test("an unverified hospital cannot upload a medical record", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "pending",
    });

    await expect(uploadAs(t, userId)).rejects.toThrow(/not verified/i);
    const rows = await t.run((ctx) => ctx.db.query("documentMetadata").collect());
    expect(rows).toHaveLength(0);
  });

  test("a suspended hospital cannot upload a medical record", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "suspended",
    });

    await expect(uploadAs(t, userId)).rejects.toThrow(/not verified/i);
  });

  test("a hospital account linked to a non-hospital organization is refused", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    // Role says hospital but the linked organization is a blood bank: the
    // organization type is checked as well as the role.
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "blood_bank",
      orgStatus: "verified",
    });

    await expect(uploadAs(t, userId)).rejects.toThrow(/organization type/i);
  });

  test("a hospital account with no linked organization is refused", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const { userId } = await seedActor(t, { role: "hospital", withOrg: false });

    await expect(uploadAs(t, userId)).rejects.toThrow(/No organization/i);
  });

  test("a signed-out caller cannot upload a medical record", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const storageId = await storePdf(t);

    await expect(
      t.mutation(api.medicalRecords.uploadDonorMedicalRecord, {
        lifeLinkId: "LL-D-7001",
        title: "Discharge summary",
        documentKind: "discharge_summary",
        storageId,
        fileName: "discharge.pdf",
        contentType: "application/pdf",
        size: 34,
      }),
    ).rejects.toThrow(/signed in/i);
  });
});

describe("medical records: forged identity arguments are not accepted", () => {
  test("an uploader id or hospital id cannot be supplied by the client", async () => {
    const t = convexTest(schema, modules);
    const donorUserId = await seedDonor(t);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });
    const storageId = await storePdf(t);
    const asHospital = t.withIdentity({ subject: String(userId) });

    // Passing an extra uploadedByUserId/organizationId is rejected by argument
    // validation, so the field can never be forged.
    await expect(
      asHospital.mutation(api.medicalRecords.uploadDonorMedicalRecord, {
        lifeLinkId: "LL-D-7001",
        title: "Discharge summary",
        documentKind: "discharge_summary",
        storageId,
        fileName: "discharge.pdf",
        contentType: "application/pdf",
        size: 34,
        // @ts-expect-error — deliberately not part of the mutation arguments.
        uploadedByUserId: donorUserId,
        // @ts-expect-error — deliberately not part of the mutation arguments.
        organizationId: undefined,
      }),
    ).rejects.toThrow(/extra field|unexpected|validation|ArgumentValidation/i);
  });

  test("a donor cannot write a medical access log entry, and a hospital cannot name another actor", async () => {
    const t = convexTest(schema, modules);
    const donorUserId = await seedDonor(t);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });

    const asDonor = t.withIdentity({ subject: String(donorUserId) });
    await expect(
      asDonor.mutation(api.medicalRecords.recordMedicalAccess, {
        donorUserId,
        action: "view",
      }),
    ).rejects.toThrow(/not authorized/i);

    // The actor fields are not arguments at all, so they cannot be forged.
    const asHospital = t.withIdentity({ subject: String(userId) });
    await expect(
      asHospital.mutation(api.medicalRecords.recordMedicalAccess, {
        donorUserId,
        action: "search",
        // @ts-expect-error — deliberately not part of the mutation arguments.
        actorUserId: donorUserId,
        // @ts-expect-error — deliberately not part of the mutation arguments.
        actorRole: "admin",
      }),
    ).rejects.toThrow(/extra field|unexpected|validation|ArgumentValidation/i);

    await asHospital.mutation(api.medicalRecords.recordMedicalAccess, {
      donorUserId,
      action: "search",
    });
    const logs = await t.run((ctx) => ctx.db.query("medicalRecordAccessLogs").collect());
    expect(logs).toHaveLength(1);
    expect(logs[0].actorUserId).toBe(userId);
    expect(logs[0].actorRole).toBe("hospital");
  });
});

describe("medical records: scanning and clean-only access are preserved", () => {
  test("a scanner failure leaves the record quarantined and unreadable", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });

    const { as, result } = await uploadAs(t, userId);

    // No MALWARE_SCANNER_URL/TOKEN configured: the scan must fail closed.
    await expect(
      as.action(api.scan.scanDocument, { documentId: result.documentId }),
    ).rejects.toThrow(/quarantined/i);

    const row = await t.run((ctx) => ctx.db.get(result.documentId));
    expect(row?.scanStatus).toBe("error");

    await expect(
      as.mutation(api.medicalRecords.getMedicalRecordUrl, { documentId: result.documentId }),
    ).rejects.toThrow(/quarantined/i);
  });

  test("a pending record cannot be downloaded before a clean scan", async () => {
    const t = convexTest(schema, modules);
    const donorUserId = await seedDonor(t);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });
    const { result } = await uploadAs(t, userId);

    // Even the donor who owns the record cannot read it while pending.
    const asDonor = t.withIdentity({ subject: String(donorUserId) });
    await expect(
      asDonor.mutation(api.medicalRecords.getMedicalRecordUrl, {
        documentId: result.documentId,
      }),
    ).rejects.toThrow(/quarantined/i);
  });

  test("a clean record becomes readable by the uploading hospital and by the donor", async () => {
    const t = convexTest(schema, modules);
    const donorUserId = await seedDonor(t);
    const { userId } = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });
    const { as, result } = await uploadAs(t, userId);

    // Stand in for a successful ClamAV scan by recording the clean result the
    // scan action would have written. The scanner protocol itself is covered by
    // services/malware-scanner/test/clamd.test.mjs.
    await t.run(async (ctx) => {
      await ctx.db.patch(result.documentId, {
        scanStatus: "clean",
        scanEngine: "clamav",
        scannedAt: Date.now(),
      });
    });

    const url = await as.mutation(api.medicalRecords.getMedicalRecordUrl, {
      documentId: result.documentId,
    });
    expect(typeof url).toBe("string");

    const asDonor = t.withIdentity({ subject: String(donorUserId) });
    const donorUrl = await asDonor.mutation(api.medicalRecords.getMedicalRecordUrl, {
      documentId: result.documentId,
    });
    expect(typeof donorUrl).toBe("string");

    // An unrelated donor account still cannot read it.
    const stranger = await seedActor(t, { role: "community", withOrg: false });
    const asStranger = t.withIdentity({ subject: String(stranger.userId) });
    await expect(
      asStranger.mutation(api.medicalRecords.getMedicalRecordUrl, {
        documentId: result.documentId,
      }),
    ).rejects.toThrow(/not authorized/i);
  });
});

describe("medical records: donor consent based viewing still works", () => {
  test("a hospital with active consent can read a clean record; revocation blocks it", async () => {
    const t = convexTest(schema, modules);
    const donorUserId = await seedDonor(t);
    const uploader = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });
    const viewer = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });

    const { result } = await uploadAs(t, uploader.userId);
    await t.run(async (ctx) => {
      await ctx.db.patch(result.documentId, { scanStatus: "clean", scannedAt: Date.now() });
    });

    const asDonor = t.withIdentity({ subject: String(donorUserId) });
    await asDonor.mutation(api.medicalRecords.grantHospitalMedicalConsent, {
      hospitalOrgId: viewer.organizationId!,
      scope: "all_records",
      expiresInDays: 30,
    });

    const asViewer = t.withIdentity({ subject: String(viewer.userId) });
    const url = await asViewer.mutation(api.medicalRecords.getMedicalRecordUrl, {
      documentId: result.documentId,
    });
    expect(typeof url).toBe("string");

    await asDonor.mutation(api.medicalRecords.revokeMedicalConsent, {
      hospitalOrgId: viewer.organizationId!,
    });
    await expect(
      asViewer.mutation(api.medicalRecords.getMedicalRecordUrl, {
        documentId: result.documentId,
      }),
    ).rejects.toThrow(/expired or been revoked/i);
  });
});

describe("medical records: a missing consent is a state, not a crash", () => {
  test("without consent a hospital sees only its own uploads and the read never throws", async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const uploader = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });
    const other = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });
    const { result } = await uploadAs(t, uploader.userId);

    // The hospital that uploaded the document can always read its own upload,
    // even before any donor consent exists. This query is a subscription in the
    // hospital workspace, so it must resolve instead of rejecting.
    const asUploader = t.withIdentity({ subject: String(uploader.userId) });
    const own = await asUploader.query(api.medicalRecords.donorMedicalRecordsForHospital, {
      lifeLinkId: "LL-D-7001",
    });
    expect(own.consentGranted).toBe(false);
    expect(own.records.map((r) => r._id)).toEqual([result.documentId]);

    // A different hospital gets nothing from the first hospital's records.
    const asOther = t.withIdentity({ subject: String(other.userId) });
    const hidden = await asOther.query(api.medicalRecords.donorMedicalRecordsForHospital, {
      lifeLinkId: "LL-D-7001",
    });
    expect(hidden.consentGranted).toBe(false);
    expect(hidden.records).toHaveLength(0);

    // Once the donor grants consent, the other hospital reads the record.
    const asDonor = t.withIdentity({ subject: String((await t.run((ctx) => ctx.db.query("donorProfiles").first()))!.userId) });
    await asDonor.mutation(api.medicalRecords.grantHospitalMedicalConsent, {
      hospitalOrgId: other.organizationId!,
      scope: "all_records",
      expiresInDays: 30,
    });
    const shared = await asOther.query(api.medicalRecords.donorMedicalRecordsForHospital, {
      lifeLinkId: "LL-D-7001",
    });
    expect(shared.consentGranted).toBe(true);
    expect(shared.records.map((r) => r._id)).toEqual([result.documentId]);
  });
});

describe("medical records: expired consent prevents access", () => {
  test("an expired consent blocks download, hides the record and preserves it", async () => {
    const t = convexTest(schema, modules);
    const donorUserId = await seedDonor(t);
    const uploader = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });
    const viewer = await seedActor(t, {
      role: "hospital",
      orgType: "hospital",
      orgStatus: "verified",
    });

    const { result } = await uploadAs(t, uploader.userId);
    await t.run(async (ctx) => {
      await ctx.db.patch(result.documentId, {
        scanStatus: "clean",
        scannedAt: Date.now(),
      });
    });

    const asDonor = t.withIdentity({ subject: String(donorUserId) });
    await asDonor.mutation(api.medicalRecords.grantHospitalMedicalConsent, {
      hospitalOrgId: viewer.organizationId!,
      scope: "all_records",
      expiresInDays: 30,
    });

    // Move the consent expiry into the past to simulate expiry.
    await t.run(async (ctx) => {
      const consent = await ctx.db
        .query("donorMedicalConsents")
        .withIndex("by_donor", (q) => q.eq("donorUserId", donorUserId))
        .filter((q) => q.eq(q.field("hospitalOrgId"), viewer.organizationId!))
        .first();
      if (!consent) throw new Error("consent not found");
      await ctx.db.patch(consent._id, { expiresAt: Date.now() - 1000 });
    });

    const asViewer = t.withIdentity({ subject: String(viewer.userId) });

    // No downloadable URL or content is returned.
    await expect(
      asViewer.mutation(api.medicalRecords.getMedicalRecordUrl, {
        documentId: result.documentId,
      }),
    ).rejects.toThrow(/expired or been revoked/i);

    // The record is hidden from the viewer and consent is reported expired.
    const listing = await asViewer.query(
      api.medicalRecords.donorMedicalRecordsForHospital,
      { lifeLinkId: "LL-D-7001" },
    );
    expect(listing.consentGranted).toBe(false);
    expect(listing.records).toHaveLength(0);

    // The record itself remains preserved.
    const row = await t.run((ctx) => ctx.db.get(result.documentId));
    expect(row).not.toBeNull();
    expect(row?.scanStatus).toBe("clean");
  });
});
