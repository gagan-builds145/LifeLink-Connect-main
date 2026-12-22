import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import type { Id } from "../src/convex/_generated/dataModel";
import { defaultPermissionsForRole } from "../src/lib/payrollFoundation";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./hospitalDepartments.ts": () => import("../src/convex/hospitalDepartments"),
  "./lib/hospitalDepartments.ts": () => import("../src/convex/lib/hospitalDepartments"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/password.ts": () => import("../src/convex/lib/password"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const MAX_REPORT_BYTES = 5 * 1024 * 1024;

async function seedHospital(t: TestApp, name: string, orgId: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: `${name} Admin`,
      email: `admin@${orgId.toLowerCase()}.test`,
      role: "hospital",
      roles: ["hospital"],
      phone: "+919876500001",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const organizationId = await ctx.db.insert("organizations", {
      orgId,
      type: "hospital",
      name,
      contactPerson: `${name} Admin`,
      phone: "+91 20 2550 1000",
      email: `admin@${orgId.toLowerCase()}.test`,
      address: "12 MG Road",
      city: "Pune",
      state: "Maharashtra",
      pincode: "411005",
      status: "verified",
      beds: { general: 40, icu: 8 },
      bedsOccupied: { general: 10, icu: 2 },
      createdAt: NOW,
      updatedAt: NOW,
    });
    await ctx.db.patch(userId, { organizationId });
    await ctx.db.insert("organizationMembers", {
      organizationId,
      userId,
      status: "active",
      role: "organisation_owner",
      permissions: defaultPermissionsForRole("organisation_owner") as never,
      activatedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await ctx.db.insert("hospitalAdminSessions", {
      organizationId,
      userId,
      expiresAt: NOW + 60 * 60 * 1000,
      createdAt: NOW,
    });
    const doctorUserId = await ctx.db.insert("users", {
      name: "Dr. Meera Rao",
      email: `meera@${orgId.toLowerCase()}.test`,
      role: "doctor",
      roles: ["doctor"],
      createdAt: NOW,
    });
    await ctx.db.insert("doctorProfiles", {
      userId: doctorUserId,
      doctorId: "SUN-DOC-0001",
      hospitalOrgId: organizationId,
      hospitalName: name,
      donorId: "LL-D-3001",
      fullName: "Dr. Meera Rao",
      email: `meera@${orgId.toLowerCase()}.test`,
      active: true,
      staffRole: "doctor",
      specialty: "Cardiology",
      createdAt: NOW,
    });
    const donorUserId = await ctx.db.insert("users", {
      name: "Ravi Patient",
      email: `ravi@${orgId.toLowerCase()}.test`,
      role: "community",
      roles: ["community"],
      createdAt: NOW,
    });
    const donorProfileId = await ctx.db.insert("donorProfiles", {
      userId: donorUserId,
      donorId: "LL-D-4001",
      fullName: "Ravi Patient",
      bloodGroup: "O+",
      dateOfBirth: "1990-04-12",
      phone: "+919876543210",
      email: `ravi@${orgId.toLowerCase()}.test`,
      address: "12 MG Road",
      city: "Pune",
      available: true,
      shareContact: true,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const admittedAt = NOW;
    await ctx.db.insert("patientAdmissions", {
      organizationId,
      donorUserId: donorUserId,
      donorProfileId,
      donorId: "LL-D-4001",
      patientName: "Ravi Patient",
      phone: "+919876543210",
      address: "12 MG Road",
      city: "Pune",
      bloodGroup: "O+",
      dateOfBirth: "1990-04-12",
      roomNumber: "204",
      ward: "General",
      disease: "Fever",
      hasInsurance: false,
      status: "admitted",
      admittedAt,
      createdByUserId: userId,
      createdAt: admittedAt,
      updatedAt: admittedAt,
    });
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    await ctx.db.insert("hospitalClinicalEvents", {
      organizationId,
      kind: "operation",
      date: today,
      createdByUserId: userId,
      createdAt: NOW,
    });
    await ctx.db.insert("hospitalBills", {
      organizationId,
      donorId: "LL-D-4001",
      patientName: "Ravi Patient",
      billNumber: `${orgId}-BILL-0001`,
      items: [{ service: "Room", quantity: 1, rate: 1200, amount: 1200 }],
      subtotal: 1200,
      discount: 0,
      taxPercent: 0,
      tax: 0,
      total: 1200,
      createdByUserId: userId,
      createdAt: NOW,
    });
    return {
      userId,
      organizationId,
      donorUserId,
      donorProfileId,
      doctorUserId,
      today,
    };
  });
}

async function seedDonor(t: TestApp, donorId: string, fullName = "Neha Donor") {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: fullName,
      email: `${donorId.toLowerCase()}@donor.test`,
      role: "community",
      roles: ["community"],
      createdAt: NOW,
    });
    const donorProfileId = await ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName,
      bloodGroup: "A+",
      dateOfBirth: "1994-08-21",
      phone: "+919876543211",
      email: `${donorId.toLowerCase()}@donor.test`,
      address: "8 Park Road",
      city: "Pune",
      available: true,
      shareContact: true,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { userId, donorProfileId };
  });
}

async function expectLogin(t: TestApp, dashboardId: string, password: string) {
  const result = await t.mutation(api.hospitalDepartments.login, { dashboardId, password });
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`expected login to succeed: ${result.error}`);
  return result;
}

async function expectLoginFailure(t: TestApp, dashboardId: string, password: string) {
  const result = await t.mutation(api.hospitalDepartments.login, { dashboardId, password });
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("expected login to fail");
  return result;
}

async function setupDepartment(
  t: TestApp,
  admin: ReturnType<TestApp["withIdentity"]>,
  key: "administration_billing" | "laboratory" | "pharmacy" | "reception",
  password: string,
) {
  await admin.mutation(api.hospitalDepartments.ensureDashboards, {});
  const rows = await admin.query(api.hospitalDepartments.listDashboards, {});
  const row = rows.find((candidate) => candidate.key === key)!;
  await admin.mutation(api.hospitalDepartments.setDashboardPassword, { key, password });
  const login = await expectLogin(t, row.dashboardId, password);
  return { row, token: login.token };
}

function pdfBytes(extra = "report"): Uint8Array {
  return new TextEncoder().encode(`%PDF-1.4\n${extra}`);
}

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function storeBlob(t: TestApp, bytes: BlobPart, type: string) {
  return await t.run(async (ctx) => ctx.storage.store(new Blob([bytes], { type })));
}

async function storageExists(t: TestApp, storageId: Id<"_storage">) {
  return await t.run(async (ctx) => (await ctx.storage.get(storageId)) !== null);
}

describe("hospital department dashboards", () => {
  test("admin creates four dashboard IDs, sets passwords and settings; login is tenant-scoped", async () => {
    const t = convexTest(schema, modules);
    const a = await seedHospital(t, "Sunrise Hospital", "HOSP-0001");
    const b = await seedHospital(t, "Moonlight Hospital", "HOSP-0002");

    const adminA = t.withIdentity({ subject: a.userId });
    await adminA.mutation(api.hospitalDepartments.ensureDashboards, {});
    const rows = await adminA.query(api.hospitalDepartments.listDashboards, {});
    expect(rows).toHaveLength(4);
    expect(rows.map((row) => row.name).sort()).toEqual([
      "Administration and Billing",
      "Laboratory",
      "Pharmacy",
      "Reception",
    ]);
    expect(new Set(rows.map((row) => row.dashboardId)).size).toBe(4);
    expect(rows.every((row) => !row.passwordConfigured)).toBe(true);
    // Responses never expose password hashes or salts.
    for (const row of rows) {
      expect(Object.keys(row)).not.toContain("passwordHash");
      expect(Object.keys(row)).not.toContain("passwordSalt");
    }

    const adminB = t.withIdentity({ subject: b.userId });
    await adminB.mutation(api.hospitalDepartments.ensureDashboards, {});
    const rowsB = await adminB.query(api.hospitalDepartments.listDashboards, {});
    expect(rowsB.map((row) => row.dashboardId)).not.toEqual(
      rows.map((row) => row.dashboardId),
    );

    const adminRow = rows.find((row) => row.key === "administration_billing")!;
    // No password yet -> login is rejected with a structured result.
    const noPassword = await expectLoginFailure(t, adminRow.dashboardId, "Admin1234");
    expect(noPassword.error).toBe("Dashboard ID or password is not correct.");

    await adminA.mutation(api.hospitalDepartments.setDashboardPassword, {
      key: "administration_billing",
      password: "Admin1234",
    });
    await adminA.mutation(api.hospitalDepartments.updateDashboardSettings, {
      key: "administration_billing",
      dataScope: "Only Sunrise Hospital admitted patients and bills",
      dataTypes: ["admitted patients", "daily bills"],
    });
    const after = await adminA.query(api.hospitalDepartments.listDashboards, {});
    const configured = after.find((row) => row.key === "administration_billing")!;
    expect(configured.passwordConfigured).toBe(true);
    expect(configured.dataScope).toBe("Only Sunrise Hospital admitted patients and bills");
    expect(configured.dataTypes).toEqual(["admitted patients", "daily bills"]);

    // Stored hashes use PBKDF2, unique salts, and bind to the dashboard row.
    const storedRows = await t.run(async (ctx) =>
      (await ctx.db.query("hospitalDepartmentDashboards").collect()).filter(
        (row) => row.key === "administration_billing" && row.passwordHash !== undefined,
      ),
    );
    expect(storedRows).toHaveLength(1);
    expect(storedRows[0]?.passwordHash?.startsWith("pbkdf2-sha256$210000$")).toBe(true);
    expect(storedRows[0]?.passwordSalt).toHaveLength(32);

    // The other hospital admin can only set the password for its own dashboard.
    await adminB.mutation(api.hospitalDepartments.setDashboardPassword, {
      key: "administration_billing",
      password: "Other1234",
    });
    const bAdminRow = rowsB.find((row) => row.key === "administration_billing")!;
    const bothStored = await t.run(async (ctx) =>
      (await ctx.db.query("hospitalDepartmentDashboards").collect()).filter(
        (row) => row.key === "administration_billing" && row.passwordHash !== undefined,
      ),
    );
    expect(bothStored).toHaveLength(2);
    expect(bothStored[0]?.passwordSalt).not.toBe(bothStored[1]?.passwordSalt);
    expect(bothStored[0]?.passwordHash).not.toBe(bothStored[1]?.passwordHash);
    await expectLoginFailure(t, bAdminRow.dashboardId, "Admin1234");
    await expectLoginFailure(t, adminRow.dashboardId, "Other1234");
    const loginB = await expectLogin(t, bAdminRow.dashboardId, "Other1234");
    expect(loginB.organizationName).toBe("Moonlight Hospital");
    const sessionB = await t.query(api.hospitalDepartments.session, { token: loginB.token });
    expect(sessionB?.organizationName).toBe("Moonlight Hospital");

    const login = await expectLogin(t, adminRow.dashboardId, "Admin1234");
    expect(login.key).toBe("administration_billing");
    expect(login.organizationName).toBe("Sunrise Hospital");

    const session = await t.query(api.hospitalDepartments.session, { token: login.token });
    expect(session?.key).toBe("administration_billing");
    expect(session?.organizationName).toBe("Sunrise Hospital");
    expect(session).not.toHaveProperty("passwordHash");
    expect(session).not.toHaveProperty("passwordSalt");

    const board = await t.query(api.hospitalDepartments.admissionBillingBoard, {
      token: login.token,
      date: a.today,
    });
    expect(board.admittedCount).toBe(1);
    expect(board.bedAllotments[0]?.roomNumber).toBe("204");
    expect(board.operations.day).toBe(1);
    expect(board.dailyBilling.billCount).toBe(1);
    expect(board.dailyBilling.total).toBe(1200);

    // A token for one department cannot call another department's query.
    await expect(
      t.query(api.hospitalDepartments.labReports, { token: login.token }),
    ).rejects.toThrow("cannot open that department dashboard");

    // Admin summary reads the same data for the admin dashboard.
    const summary = await adminA.query(api.hospitalDepartments.adminSummary, {});
    expect(summary.dashboards.total).toBe(4);
    expect(summary.dashboards.configured).toBe(1);

    // Changing the password revokes the old session.
    await adminA.mutation(api.hospitalDepartments.setDashboardPassword, {
      key: "administration_billing",
      password: "NewPass1234",
    });
    const expired = await t.query(api.hospitalDepartments.session, { token: login.token });
    expect(expired).toBeNull();
    const oldPassword = await expectLoginFailure(t, adminRow.dashboardId, "Admin1234");
    expect(oldPassword.error).toBe("Dashboard ID or password is not correct.");
    await expectLogin(t, adminRow.dashboardId, "NewPass1234");
  });

  test("admin access requires the admin gate, active membership and permissions; login throttling cannot lock out the correct password", async () => {
    const t = convexTest(schema, modules);
    const a = await seedHospital(t, "Sunrise Hospital", "HOSP-0001");
    const adminA = t.withIdentity({ subject: a.userId });
    await adminA.mutation(api.hospitalDepartments.ensureDashboards, {});

    // Suspended membership blocks admin department queries and mutations.
    await t.run(async (ctx) => {
      const membership = await ctx.db
        .query("organizationMembers")
        .withIndex("by_org_user", (q) =>
          q.eq("organizationId", a.organizationId).eq("userId", a.userId),
        )
        .first();
      if (!membership) throw new Error("membership fixture missing");
      await ctx.db.patch(membership._id, { status: "suspended" });
    });
    await expect(adminA.query(api.hospitalDepartments.listDashboards, {})).rejects.toThrow(
      "active hospital admin access",
    );
    await expect(
      adminA.mutation(api.hospitalDepartments.setDashboardPassword, {
        key: "laboratory",
        password: "LabPass1234",
      }),
    ).rejects.toThrow("active hospital admin access");

    // Active membership with only payroll.view can read, not write.
    await t.run(async (ctx) => {
      const membership = await ctx.db
        .query("organizationMembers")
        .withIndex("by_org_user", (q) =>
          q.eq("organizationId", a.organizationId).eq("userId", a.userId),
        )
        .first();
      if (!membership) throw new Error("membership fixture missing");
      await ctx.db.patch(membership._id, {
        status: "active",
        role: "read_only_viewer",
        permissions: ["payroll.view"] as never,
      });
    });
    const visible = await adminA.query(api.hospitalDepartments.listDashboards, {});
    expect(visible).toHaveLength(4);
    await expect(
      adminA.mutation(api.hospitalDepartments.setDashboardPassword, {
        key: "laboratory",
        password: "LabPass1234",
      }),
    ).rejects.toThrow("Missing required permission: payroll.settings.manage");
    await expect(
      adminA.mutation(api.hospitalDepartments.ensureDashboards, {}),
    ).rejects.toThrow("Missing required permission: payroll.settings.manage");

    // Without an active hospital admin session the admin gate still applies.
    await t.run(async (ctx) => {
      const membership = await ctx.db
        .query("organizationMembers")
        .withIndex("by_org_user", (q) =>
          q.eq("organizationId", a.organizationId).eq("userId", a.userId),
        )
        .first();
      if (!membership) throw new Error("membership fixture missing");
      await ctx.db.patch(membership._id, {
        status: "active",
        role: "organisation_owner",
        permissions: defaultPermissionsForRole("organisation_owner") as never,
      });
      const sessions = await ctx.db.query("hospitalAdminSessions").collect();
      for (const session of sessions) await ctx.db.delete(session._id);
    });
    await expect(adminA.query(api.hospitalDepartments.listDashboards, {})).rejects.toThrow(
      /locked/i,
    );

    // Restore the admin session, then test login throttling.
    await t.run(async (ctx) => {
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId: a.organizationId,
        userId: a.userId,
        expiresAt: Date.now() + 3_600_000,
        createdAt: Date.now(),
      });
    });
    const { row, token } = await setupDepartment(t, adminA, "pharmacy", "PharmPass1234");
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const failed = await expectLoginFailure(t, row.dashboardId, `WrongPass${attempt}`);
      expect(failed.error).toBe("Dashboard ID or password is not correct.");
    }
    const throttled = await expectLoginFailure(t, row.dashboardId, "WrongPassAfterLimit");
    expect(throttled.error).toContain("Too many failed attempts");
    // The right password still works because verification happens first.
    const login = await expectLogin(t, row.dashboardId, "PharmPass1234");
    expect(login.ok).toBe(true);
    const events = await t.run(async (ctx) =>
      ctx.db
        .query("securityEvents")
        .withIndex("by_organization", (q) => q.eq("organizationId", a.organizationId))
        .collect(),
    );
    expect(events.some((event) => event.kind === "rate_limited")).toBe(true);
    expect(events.every((event) => !event.summary.includes("PharmPass1234"))).toBe(true);
    // Existing session token still valid; new login also works.
    expect(await t.query(api.hospitalDepartments.session, { token })).not.toBeNull();
  });

  test("donor details are returned to a doctor only when a same-hospital laboratory report exists", async () => {
    const t = convexTest(schema, modules);
    const a = await seedHospital(t, "Sunrise Hospital", "HOSP-0001");
    const b = await seedHospital(t, "Moonlight Hospital", "HOSP-0002");
    const donorA = await seedDonor(t, "LL-D-4002", "Neha Other Hospital");
    expect(donorA.donorProfileId).toBeDefined();

    const adminA = t.withIdentity({ subject: a.userId });
    const adminB = t.withIdentity({ subject: b.userId });
    const labA = await setupDepartment(t, adminA, "laboratory", "LabPass1234");
    const labB = await setupDepartment(t, adminB, "laboratory", "LabPass9234");

    const saved = await t.mutation(api.hospitalDepartments.uploadLabReport, {
      token: labA.token,
      donorId: "LL-D-4001",
      testName: "Complete blood count",
      reportDate: a.today,
      summary: "Haemoglobin 13.2 g/dL",
      resultStatus: "Normal",
    });
    expect(saved).toMatchObject({ ok: true });
    const reports = await t.query(api.hospitalDepartments.labReports, {
      token: labA.token,
      donorId: "LL-D-4001",
    });
    expect(reports.reports).toHaveLength(1);
    expect(reports.reports[0]?.testName).toBe("Complete blood count");

    const doctorA = t.withIdentity({ subject: a.doctorUserId });
    const doctorB = t.withIdentity({ subject: b.doctorUserId });

    // Same-hospital report: donor details and report are available.
    const own = await doctorA.query(api.hospitalDepartments.labReportsForDoctor, {
      donorId: "LL-D-4001",
    });
    expect(own.found).toBe(true);
    expect(own.reports).toHaveLength(1);
    expect(own.reports[0]?.summary).toBe("Haemoglobin 13.2 g/dL");
    expect(own.donor?.donorId).toBe("LL-D-4001");

    // Valid donor ID with no same-hospital laboratory report: no donor data.
    const noReport = await doctorA.query(api.hospitalDepartments.labReportsForDoctor, {
      donorId: "LL-D-4002",
    });
    expect(noReport.found).toBe(false);
    expect(noReport.donor).toBeNull();
    expect(noReport.reports).toEqual([]);

    // Another hospital's report does not unlock donor details for hospital A.
    await t.mutation(api.hospitalDepartments.uploadLabReport, {
      token: labB.token,
      donorId: "LL-D-4002",
      testName: "Lipid profile",
      reportDate: b.today,
      summary: "LDL 110 mg/dL",
      resultStatus: "Borderline",
    });
    const crossHospital = await doctorA.query(api.hospitalDepartments.labReportsForDoctor, {
      donorId: "LL-D-4002",
    });
    expect(crossHospital.found).toBe(false);
    expect(crossHospital.donor).toBeNull();
    expect(crossHospital.reports).toEqual([]);

    // Hospital B's doctor can see its own report for that donor.
    const ownB = await doctorB.query(api.hospitalDepartments.labReportsForDoctor, {
      donorId: "LL-D-4002",
    });
    expect(ownB.found).toBe(true);
    expect(ownB.donor?.fullName).toBe("Neha Other Hospital");
    expect(ownB.reports).toHaveLength(1);
    expect(ownB.reports[0]?.summary).toBe("LDL 110 mg/dL");

    // Hospital A's report is not exposed to hospital B's doctor either.
    const doctorBBforA = await doctorB.query(api.hospitalDepartments.labReportsForDoctor, {
      donorId: "LL-D-4001",
    });
    expect(doctorBBforA.found).toBe(false);
    expect(doctorBBforA.donor).toBeNull();
    expect(doctorBBforA.reports).toEqual([]);

    // Invalid and nonexistent donor IDs return no donor data.
    for (const donorId of ["", "ab", "LL-D-9999", "NOT-A-DONOR"]) {
      const result = await doctorA.query(api.hospitalDepartments.labReportsForDoctor, {
        donorId,
      });
      expect(result.found).toBe(false);
      expect(result.donor).toBeNull();
      expect(result.reports).toEqual([]);
    }

    const summary = await adminA.query(api.hospitalDepartments.adminSummary, {});
    expect(summary.labReports.overall).toBe(1);
    expect(summary.labReports.uniqueDonors).toBe(1);
    const summaryB = await adminB.query(api.hospitalDepartments.adminSummary, {});
    expect(summaryB.labReports.overall).toBe(1);
  });

  test("laboratory uploads validate type, signature, size, session ownership and reject reused or cross-hospital storage IDs", async () => {
    const t = convexTest(schema, modules);
    const a = await seedHospital(t, "Sunrise Hospital", "HOSP-0001");
    const b = await seedHospital(t, "Moonlight Hospital", "HOSP-0002");
    const adminA = t.withIdentity({ subject: a.userId });
    const adminB = t.withIdentity({ subject: b.userId });
    const labA = await setupDepartment(t, adminA, "laboratory", "LabPass1234");
    const labB = await setupDepartment(t, adminB, "laboratory", "LabPass9234");

    const ticketA = await t.mutation(api.hospitalDepartments.labUploadUrl, {
      token: labA.token,
    });
    expect(ticketA.uploadUrl).toContain("http");
    expect(ticketA.uploadToken.length).toBeGreaterThanOrEqual(32);
    expect(ticketA.allowedTypes).toEqual(["application/pdf", "image/jpeg", "image/png"]);
    expect(ticketA.maxBytes).toBe(MAX_REPORT_BYTES);

    const reportBase = {
      donorId: "LL-D-4001",
      testName: "Chest X-ray",
      reportDate: a.today,
      summary: "Clear lungs",
    };

    // Valid PDF upload attaches once and records the detected content type.
    const goodPdf = await storeBlob(t, pdfBytes(), "application/pdf");
    const saved = await t.mutation(api.hospitalDepartments.uploadLabReport, {
      token: labA.token,
      ...reportBase,
      uploadToken: ticketA.uploadToken,
      storageId: goodPdf,
      fileName: "xray.pdf",
      contentType: "application/pdf",
    });
    expect(saved).toMatchObject({ ok: true });
    const storedReport = await t.run(async (ctx) => ctx.db.get(saved.ok ? saved.reportId : (null as never)));
    expect(storedReport?.contentType).toBe("application/pdf");
    expect(storedReport?.storageId).toBe(goodPdf);

    const freshTicket = async (token: string) =>
      (await t.mutation(api.hospitalDepartments.labUploadUrl, { token })).uploadToken;

    // Invalid declared MIME type is rejected, file deleted, ticket consumed.
    const badMimeStorage = await storeBlob(t, "hello text", "text/plain");
    const badMime = await t.mutation(api.hospitalDepartments.uploadLabReport, {
      token: labA.token,
      ...reportBase,
      uploadToken: await freshTicket(labA.token),
      storageId: badMimeStorage,
      contentType: "text/plain",
    });
    expect(badMime.ok).toBe(false);
    expect(badMime.ok ? "" : badMime.error).toContain("PDF, JPEG or PNG");
    expect(await storageExists(t, badMimeStorage)).toBe(false);

    // Declared PDF but PNG bytes: signature mismatch is rejected and deleted.
    const mismatchStorage = await storeBlob(t, PNG_BYTES, "application/pdf");
    const mismatch = await t.mutation(api.hospitalDepartments.uploadLabReport, {
      token: labA.token,
      ...reportBase,
      uploadToken: await freshTicket(labA.token),
      storageId: mismatchStorage,
      contentType: "application/pdf",
    });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.ok ? "" : mismatch.error).toContain("does not match");
    expect(await storageExists(t, mismatchStorage)).toBe(false);

    // Oversized file is rejected and deleted.
    const oversized = new Uint8Array(MAX_REPORT_BYTES + 10);
    oversized.set([0x25, 0x50, 0x44, 0x46]);
    const oversizedStorage = await storeBlob(t, oversized, "application/pdf");
    const tooBig = await t.mutation(api.hospitalDepartments.uploadLabReport, {
      token: labA.token,
      ...reportBase,
      uploadToken: await freshTicket(labA.token),
      storageId: oversizedStorage,
      contentType: "application/pdf",
    });
    expect(tooBig.ok).toBe(false);
    expect(tooBig.ok ? "" : tooBig.error).toContain("5 MB");
    expect(await storageExists(t, oversizedStorage)).toBe(false);

    // Arbitrary / unauthorised storage ID without a ticket is rejected and the
    // file is not deleted because it may belong to another feature.
    const arbitrary = await storeBlob(t, pdfBytes("other"), "application/pdf");
    await expect(
      t.mutation(api.hospitalDepartments.uploadLabReport, {
        token: labA.token,
        ...reportBase,
        storageId: arbitrary,
      }),
    ).rejects.toThrow("not authorised");
    expect(await storageExists(t, arbitrary)).toBe(true);

    // A ticket from session B cannot be used by session A.
    const ticketBSession = await t.mutation(api.hospitalDepartments.labUploadUrl, {
      token: labB.token,
    });
    await expect(
      t.mutation(api.hospitalDepartments.uploadLabReport, {
        token: labA.token,
        ...reportBase,
        uploadToken: ticketBSession.uploadToken,
        storageId: arbitrary,
      }),
    ).rejects.toThrow("not authorised");

    // Cross-hospital / previously attached storage ID is rejected and the
    // original hospital's file is preserved.
    const ticketB = await freshTicket(labB.token);
    await expect(
      t.mutation(api.hospitalDepartments.uploadLabReport, {
        token: labB.token,
        ...reportBase,
        testName: "Stolen report",
        uploadToken: ticketB,
        storageId: goodPdf,
        contentType: "application/pdf",
      }),
    ).rejects.toThrow("already used or does not belong");
    expect(await storageExists(t, goodPdf)).toBe(true);

    // An already consumed ticket cannot attach a second storage file.
    const newFile = await storeBlob(t, pdfBytes("second"), "application/pdf");
    await expect(
      t.mutation(api.hospitalDepartments.uploadLabReport, {
        token: labA.token,
        ...reportBase,
        testName: "Second attach",
        uploadToken: ticketA.uploadToken,
        storageId: newFile,
        contentType: "application/pdf",
      }),
    ).rejects.toThrow("not authorised");

    // Valid JPEG signature works for the authorised session.
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    const jpegStorage = await storeBlob(t, jpegBytes, "image/jpeg");
    const savedJpeg = await t.mutation(api.hospitalDepartments.uploadLabReport, {
      token: labA.token,
      ...reportBase,
      testName: "Scan image",
      uploadToken: await freshTicket(labA.token),
      storageId: jpegStorage,
      contentType: "image/jpeg",
    });
    expect(savedJpeg).toMatchObject({ ok: true });
  });

  test("pharmacy sales are validated, idempotent and preserve multi-medicine sales; reception counts real beds and ignores stale bedsOccupied", async () => {
    const t = convexTest(schema, modules);
    const a = await seedHospital(t, "Sunrise Hospital", "HOSP-0001");
    const b = await seedHospital(t, "Moonlight Hospital", "HOSP-0002");
    const adminA = t.withIdentity({ subject: a.userId });
    await adminA.mutation(api.hospitalDepartments.ensureDashboards, {});
    const rows = await adminA.query(api.hospitalDepartments.listDashboards, {});
    const adminB = t.withIdentity({ subject: b.userId });
    await adminB.mutation(api.hospitalDepartments.ensureDashboards, {});
    await seedDonor(t, "LL-D-4002", "Mismatch Donor");

    const seeded = await t.run(async (ctx) => {
      const doctorA = await ctx.db
        .query("doctorProfiles")
        .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", a.organizationId))
        .first();
      const doctorB = await ctx.db
        .query("doctorProfiles")
        .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", b.organizationId))
        .first();
      if (!doctorA || !doctorB) throw new Error("doctor fixtures missing");
      const receiptA = await ctx.db.insert("medicineReceipts", {
        donorId: "LL-D-4001",
        hospitalOrgId: a.organizationId,
        issuedByUserId: a.doctorUserId,
        doctorId: doctorA.doctorId,
        doctorName: doctorA.fullName,
        items: [
          { name: "Paracetamol", dose: "500 mg", quantity: "2 tablets" },
          { name: "Iron", dose: "1 tab", quantity: "6 tablets" },
        ],
        createdAt: NOW,
      });
      const receiptB = await ctx.db.insert("medicineReceipts", {
        donorId: "LL-D-4001",
        hospitalOrgId: b.organizationId,
        issuedByUserId: b.doctorUserId,
        doctorId: doctorB.doctorId,
        doctorName: doctorB.fullName,
        items: [{ name: "Other hospital medicine", dose: "1 tab", quantity: "4 tablets" }],
        createdAt: NOW,
      });
      const receiptC = await ctx.db.insert("medicineReceipts", {
        donorId: "LL-D-4001",
        hospitalOrgId: a.organizationId,
        issuedByUserId: a.doctorUserId,
        doctorId: doctorA.doctorId,
        doctorName: doctorA.fullName,
        items: [
          { name: "Paracetamol", dose: "500 mg", quantity: "2 tablets" },
          { name: "Iron", dose: "1 tab", quantity: "6 tablets" },
        ],
        createdAt: NOW,
      });
      await ctx.db.insert("doctorAppointments", {
        organizationId: a.organizationId,
        doctorProfileId: doctorA._id,
        doctorId: doctorA.doctorId,
        doctorName: doctorA.fullName,
        date: a.today,
        time: "10:30",
        patientName: "Ravi Patient",
        donorId: "LL-D-4001",
        status: "booked",
        createdByUserId: a.userId,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("doctorAppointments", {
        organizationId: a.organizationId,
        doctorProfileId: doctorA._id,
        doctorId: doctorA.doctorId,
        doctorName: doctorA.fullName,
        date: a.today,
        time: "11:30",
        patientName: "Cancelled Patient",
        status: "cancelled",
        createdByUserId: a.userId,
        createdAt: NOW,
        updatedAt: NOW,
      });
      const nurseUser = await ctx.db.insert("users", {
        name: "Nurse Asha",
        email: "asha@sunrise.test",
        role: "hospital",
        roles: ["hospital"],
        createdAt: NOW,
      });
      await ctx.db.insert("doctorProfiles", {
        userId: nurseUser,
        doctorId: "SUN-NUR-0001",
        hospitalOrgId: a.organizationId,
        hospitalName: "Sunrise Hospital",
        donorId: "LL-D-5001",
        fullName: "Nurse Asha",
        email: "asha@sunrise.test",
        active: true,
        staffRole: "nurse",
        createdAt: NOW,
      });
      const wardUser = await ctx.db.insert("users", {
        name: "Ward Boy Ramesh",
        email: "ramesh@sunrise.test",
        role: "hospital",
        roles: ["hospital"],
        createdAt: NOW,
      });
      await ctx.db.insert("doctorProfiles", {
        userId: wardUser,
        doctorId: "SUN-WRD-0001",
        hospitalOrgId: a.organizationId,
        hospitalName: "Sunrise Hospital",
        donorId: "LL-D-5002",
        fullName: "Ward Boy Ramesh",
        email: "ramesh@sunrise.test",
        active: true,
        staffRole: "ward_boy",
        createdAt: NOW,
      });
      await ctx.db.insert("staffAttendance", {
        organizationId: a.organizationId,
        staffProfileId: doctorA._id,
        staffId: doctorA.doctorId,
        staffName: doctorA.fullName,
        staffRole: "doctor",
        date: a.today,
        present: true,
        markedByUserId: a.userId,
        createdAt: NOW,
        updatedAt: NOW,
      });
      return { receiptA, receiptB, receiptC };
    });

    const pharmacyRow = rows.find((row) => row.key === "pharmacy")!;
    const receptionRow = rows.find((row) => row.key === "reception")!;
    await adminA.mutation(api.hospitalDepartments.setDashboardPassword, {
      key: "pharmacy",
      password: "PharmPass1234",
    });
    await adminA.mutation(api.hospitalDepartments.setDashboardPassword, {
      key: "reception",
      password: "RecepPass1234",
    });

    const pharmacyLogin = await expectLogin(t, pharmacyRow.dashboardId, "PharmPass1234");
    const lookup = await t.query(api.hospitalDepartments.pharmacyLookup, {
      token: pharmacyLogin.token,
      donorId: "LL-D-4001",
    });
    expect(lookup.receipts).toHaveLength(2);
    expect(lookup.receipts.some((receipt) => receipt.doctorName === "Dr. Meera Rao")).toBe(
      true,
    );

    // Legitimate multiple-medicine sale.
    const sale = await t.mutation(api.hospitalDepartments.recordPharmacySale, {
      token: pharmacyLogin.token,
      donorId: "LL-D-4001",
      receiptId: seeded.receiptA,
      items: [
        { name: "Paracetamol", quantity: 2 },
        { name: "Iron", quantity: 6 },
      ],
    });
    expect(sale).toMatchObject({ alreadyRecorded: false, totalUnits: 8 });

    // Duplicate submission returns the same sale and does not inflate totals.
    const duplicate = await t.mutation(api.hospitalDepartments.recordPharmacySale, {
      token: pharmacyLogin.token,
      donorId: "LL-D-4001",
      receiptId: seeded.receiptA,
      items: [
        { name: "Paracetamol", quantity: 2 },
        { name: "Iron", quantity: 6 },
      ],
    });
    expect(duplicate).toMatchObject({
      alreadyRecorded: true,
      dispenseId: sale.dispenseId,
      totalUnits: 8,
    });

    // Mismatched donor and cross-hospital prescription are rejected.
    await expect(
      t.mutation(api.hospitalDepartments.recordPharmacySale, {
        token: pharmacyLogin.token,
        donorId: "LL-D-4002",
        receiptId: seeded.receiptA,
        items: [{ name: "Paracetamol", quantity: 1 }],
      }),
    ).rejects.toThrow("not for this hospital and donor");
    await expect(
      t.mutation(api.hospitalDepartments.recordPharmacySale, {
        token: pharmacyLogin.token,
        donorId: "LL-D-4001",
        receiptId: seeded.receiptB,
        items: [{ name: "Other hospital medicine", quantity: 1 }],
      }),
    ).rejects.toThrow("not for this hospital and donor");

    // Invalid medicine identity and quantities are rejected on a fresh receipt.
    const badItem = (item: { name: string; quantity: number }) =>
      t.mutation(api.hospitalDepartments.recordPharmacySale, {
        token: pharmacyLogin.token,
        donorId: "LL-D-4001",
        receiptId: seeded.receiptC,
        items: [item],
      });
    await expect(badItem({ name: "Unknown medicine", quantity: 1 })).rejects.toThrow(
      "not on this prescription",
    );
    await expect(badItem({ name: "Paracetamol", quantity: 0 })).rejects.toThrow(
      "whole number between 1 and 10000",
    );
    await expect(badItem({ name: "Paracetamol", quantity: 1.5 })).rejects.toThrow(
      "whole number between 1 and 10000",
    );
    await expect(badItem({ name: "Paracetamol", quantity: 3 })).rejects.toThrow(
      "cannot be more than 2",
    );
    await expect(
      t.mutation(api.hospitalDepartments.recordPharmacySale, {
        token: pharmacyLogin.token,
        donorId: "LL-D-4001",
        receiptId: seeded.receiptC,
        items: [
          { name: "Paracetamol", quantity: 1 },
          { name: "paracetamol", quantity: 1 },
        ],
      }),
    ).rejects.toThrow("listed more than once");

    // No invalid attempt created a dispense row; totals are still 8.
    let sales = await t.query(api.hospitalDepartments.pharmacySales, {
      token: pharmacyLogin.token,
    });
    expect(sales.units.day).toBe(8);
    expect(sales.units.month).toBe(8);
    expect(sales.units.year).toBe(8);
    expect(sales.units.overall).toBe(8);
    expect(
      await t.run(async (ctx) => ctx.db.query("pharmacyDispenses").collect()),
    ).toHaveLength(1);

    // Fresh prescription can be sold with valid quantities.
    const secondSale = await t.mutation(api.hospitalDepartments.recordPharmacySale, {
      token: pharmacyLogin.token,
      donorId: "LL-D-4001",
      receiptId: seeded.receiptC,
      items: [
        { name: "paracetamol", quantity: 1 },
        { name: "Iron", quantity: 2 },
      ],
    });
    expect(secondSale).toMatchObject({ alreadyRecorded: false, totalUnits: 3 });
    sales = await t.query(api.hospitalDepartments.pharmacySales, {
      token: pharmacyLogin.token,
    });
    expect(sales.units.overall).toBe(11);

    // Department audit records trace the action to a session id, no secrets.
    const auditRows = await t.run(async (ctx) =>
      ctx.db
        .query("auditLogs")
        .filter((q) => q.eq(q.field("action"), "hospital_pharmacy.sale_recorded"))
        .collect(),
    );
    expect(auditRows).toHaveLength(2);
    for (const auditRow of auditRows) {
      expect(auditRow.actorSessionId).toBeTruthy();
      expect(auditRow.detail).toContain("Department dashboard");
      expect(auditRow.detail).not.toContain(pharmacyLogin.token);
      expect(auditRow.detail).not.toContain("PharmPass1234");
      expect(auditRow.detail).not.toContain("pbkdf2");
    }

    const summary = await adminA.query(api.hospitalDepartments.adminSummary, {});
    expect(summary.pharmacySales.units.overall).toBe(11);

    const receptionLogin = await expectLogin(t, receptionRow.dashboardId, "RecepPass1234");
    const board = await t.query(api.hospitalDepartments.receptionBoard, {
      token: receptionLogin.token,
      date: a.today,
    });
    expect(board.activeAppointments).toHaveLength(1);
    expect(board.activeAppointments[0]?.patientName).toBe("Ravi Patient");
    // Beds come from org.beds (48); occupancy comes from the one real
    // admission, not the stale seeded bedsOccupied value (12).
    expect(board.beds.total).toBe(48);
    expect(board.beds.occupied).toBe(1);
    expect(board.beds.available).toBe(47);
    expect(board.staff.doctors).toBe(1);
    expect(board.staff.nurses).toBe(1);
    expect(board.staff.wardBoys).toBe(1);
    expect(board.staff.total).toBe(3);

    const presence = await t.query(api.hospitalDepartments.doctorPresence, {
      token: receptionLogin.token,
      doctorId: "SUN-DOC-0001",
      date: a.today,
    });
    expect(presence.found).toBe(true);
    expect(presence.present).toBe(true);

    // A reception token cannot read pharmacy data.
    await expect(
      t.query(api.hospitalDepartments.pharmacySales, { token: receptionLogin.token }),
    ).rejects.toThrow("cannot open that department dashboard");
  });

  test("reception counts custom bed types from real admissions and ignores inconsistent legacy counts", async () => {
    const t = convexTest(schema, modules);
    const a = await seedHospital(t, "Sunrise Hospital", "HOSP-0001");
    const adminA = t.withIdentity({ subject: a.userId });

    await t.run(async (ctx) => {
      await ctx.db.patch(a.organizationId, {
        bedTypes: [
          { name: "General ward", count: 10, costPerDay: 1000 },
          { name: "ICU", count: 4, costPerDay: 5000 },
          { name: "Burns unit", count: 2, costPerDay: 3000 },
        ],
        bedsOccupied: { general: 99, icu: 50 },
        updatedAt: NOW,
      });
      const admissionBase = {
        organizationId: a.organizationId,
        donorUserId: a.donorUserId,
        donorProfileId: a.donorProfileId,
        donorId: "LL-D-4001",
        patientName: "Ravi Patient",
        phone: "+919876543210",
        address: "12 MG Road",
        city: "Pune",
        bloodGroup: "O+",
        dateOfBirth: "1990-04-12",
        disease: "Observation",
        hasInsurance: false as const,
        status: "admitted" as const,
        admittedAt: NOW,
        createdByUserId: a.userId,
        createdAt: NOW,
        updatedAt: NOW,
      };
      await ctx.db.insert("patientAdmissions", {
        ...admissionBase,
        roomNumber: "ICU-1",
        ward: "ICU",
      });
      await ctx.db.insert("patientAdmissions", {
        ...admissionBase,
        roomNumber: "B-1",
        ward: "Burns unit",
      });
    });

    const reception = await setupDepartment(t, adminA, "reception", "RecepPass1234");
    const board = await t.query(api.hospitalDepartments.receptionBoard, {
      token: reception.token,
      date: a.today,
    });
    expect(board.beds.total).toBe(16);
    expect(board.beds.occupied).toBe(3);
    expect(board.beds.available).toBe(13);
    const byLabel = new Map(
      board.beds.categories.map((category) => [category.label, category]),
    );
    expect(byLabel.get("General ward")).toMatchObject({ total: 10, occupied: 1, available: 9 });
    expect(byLabel.get("ICU")).toMatchObject({ total: 4, occupied: 1, available: 3 });
    expect(byLabel.get("Burns unit")).toMatchObject({ total: 2, occupied: 1, available: 1 });
    // Custom bed types replace legacy org.beds (40 + 8) and stale bedsOccupied.
    expect(byLabel.has("General")).toBe(false);
  });
});
