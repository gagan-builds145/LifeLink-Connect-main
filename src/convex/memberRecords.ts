import { query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getDonorProfile, requireUser } from "./lib/helpers";
import { assertMemberProfileCompleted } from "./lib/memberCompletion";
import { memberIdForUser } from "./lib/memberIdentity";
import { paymentSummary, paymentView, paymentsForBill } from "./lib/family";

type Ctx = QueryCtx;

/**
 * All identifiers linked to one account. Only the signed-in account's own IDs
 * are collected, so a Member can never read another Member's records.
 */
async function memberIdentifiers(ctx: Ctx, userId: Id<"users">): Promise<string[]> {
  const ids = new Set<string>();
  const memberId = await memberIdForUser(ctx, userId);
  if (memberId) ids.add(memberId.toUpperCase());
  const donor = await getDonorProfile(ctx, userId);
  if (donor?.donorId) ids.add(donor.donorId.toUpperCase());
  const life = await ctx.db
    .query("lifeLinkIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (life?.lifeLinkId) ids.add(life.lifeLinkId.toUpperCase());
  const memberRow = await ctx.db
    .query("memberIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (memberRow?.legacyId) ids.add(memberRow.legacyId.toUpperCase());
  return [...ids];
}

const DOCUMENT_KIND_LABELS: Record<string, string> = {
  discharge_summary: "Discharge summary",
  blood_test_report: "Blood test report",
  laboratory_report: "Laboratory report",
  blood_group_report: "Blood group report",
  diagnosis_report: "Diagnosis report",
  treatment_report: "Treatment report",
  prescription: "Prescription",
  operation_surgery_report: "Operation / surgery report",
  medical_certificate: "Medical certificate",
  other_medical: "Medical record",
};

/** Hospital bills linked to the signed-in Member's own Member ID or account. */
export const myHospitalBills = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const identifiers = await memberIdentifiers(ctx, user._id);
    const byId = new Map<string, Doc<"hospitalBills">>();

    const ownBills = await ctx.db
      .query("hospitalBills")
      .withIndex("by_donor_user", (q) => q.eq("donorUserId", user._id))
      .collect();
    for (const bill of ownBills) byId.set(String(bill._id), bill);

    for (const identifier of identifiers) {
      const rows = await ctx.db
        .query("hospitalBills")
        .withIndex("by_donor_id", (q) => q.eq("donorId", identifier))
        .collect();
      for (const bill of rows) {
        // A bill with another linked account is never shown here.
        if (bill.donorUserId && bill.donorUserId !== user._id) continue;
        byId.set(String(bill._id), bill);
      }
    }

    const orgNames = new Map<string, string>();
    const bills = [];
    for (const bill of [...byId.values()].sort((a, b) => b.createdAt - a.createdAt)) {
      const orgKey = String(bill.organizationId);
      let hospitalName = orgNames.get(orgKey);
      if (!hospitalName) {
        const org = await ctx.db.get(bill.organizationId);
        hospitalName = org?.name ?? "Hospital";
        orgNames.set(orgKey, hospitalName);
      }
      const payments = await paymentsForBill(ctx, bill._id);
      const summary = paymentSummary(payments, bill.total);
      bills.push({
        _id: bill._id,
        billNumber: bill.billNumber,
        hospitalName,
        patientName: bill.patientName,
        donorId: bill.donorId,
        items: bill.items,
        subtotal: bill.subtotal,
        discount: bill.discount,
        taxPercent: bill.taxPercent,
        tax: bill.tax,
        adjustment: bill.adjustment ?? 0,
        total: bill.total,
        notes: bill.notes ?? null,
        createdAt: bill.createdAt,
        updatedAt: bill.updatedAt ?? bill.createdAt,
        status: summary.status,
        statusLabel:
          summary.status === "paid"
            ? "Paid"
            : summary.status === "partial"
              ? "Partially paid"
              : "Unpaid",
        paidTotal: summary.paidTotal,
        remaining: summary.remaining,
        payments: payments.map(paymentView),
      });
    }
    return bills;
  },
});

/** Reports linked to the signed-in Member only: lab reports, hospital documents and medical records. */
export const myHospitalReports = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const identifiers = await memberIdentifiers(ctx, user._id);
    const orgNames = new Map<string, string>();
    const organizationName = async (organizationId: Id<"organizations">) => {
      const key = String(organizationId);
      const cached = orgNames.get(key);
      if (cached) return cached;
      const org = await ctx.db.get(organizationId);
      const name = org?.name ?? "Hospital / Laboratory";
      orgNames.set(key, name);
      return name;
    };

    const reports: Array<{
      _id: string;
      source: "laboratory" | "hospital_document" | "medical_record";
      title: string;
      hospitalName: string;
      reportDate: string;
      category: string;
      status: string;
      summary: string | null;
      fileName: string | null;
      fileUrl: string | null;
      createdAt: number;
    }> = [];

    // 1. Laboratory reports uploaded by hospital laboratory dashboards.
    const labById = new Map<string, Doc<"hospitalLabReports">>();
    const ownLab = await ctx.db
      .query("hospitalLabReports")
      .withIndex("by_donor_user", (q) => q.eq("donorUserId", user._id))
      .collect();
    for (const row of ownLab) labById.set(String(row._id), row);
    for (const identifier of identifiers) {
      const rows = await ctx.db
        .query("hospitalLabReports")
        .withIndex("by_donor_id", (q) => q.eq("donorId", identifier))
        .collect();
      for (const row of rows) {
        if (row.donorUserId !== user._id) continue;
        labById.set(String(row._id), row);
      }
    }
    for (const row of labById.values()) {
      reports.push({
        _id: `lab-${row._id}`,
        source: "laboratory",
        title: row.testName,
        hospitalName: await organizationName(row.organizationId),
        reportDate: row.reportDate,
        category: "Laboratory report",
        status: row.resultStatus?.trim() || "Available",
        summary: row.summary,
        fileName: row.fileName ?? null,
        fileUrl: row.storageId ? await ctx.storage.getUrl(row.storageId) : null,
        createdAt: row.createdAt,
      });
    }

    // 2. Hospital documents uploaded for this Member account.
    const docs = await ctx.db
      .query("hospitalPatientDocuments")
      .withIndex("by_donor_user", (q) => q.eq("donorUserId", user._id))
      .collect();
    for (const row of docs) {
      reports.push({
        _id: `doc-${row._id}`,
        source: "hospital_document",
        title: row.fileName,
        hospitalName: await organizationName(row.organizationId),
        reportDate: new Date(row.createdAt).toISOString().slice(0, 10),
        category: row.kind === "medical" ? "Medical document" : "Hospital document",
        status: "Available",
        summary: null,
        fileName: row.fileName,
        fileUrl: await ctx.storage.getUrl(row.storageId),
        createdAt: row.createdAt,
      });
    }

    // 3. Clinical records uploaded against this account, with scan status.
    const records = await ctx.db
      .query("documentMetadata")
      .withIndex("by_donor", (q) => q.eq("donorUserId", user._id))
      .collect();
    for (const row of records) {
      if (row.purpose !== "donor_medical_record") continue;
      const uploader = row.uploadedByUserId ? await ctx.db.get(row.uploadedByUserId) : null;
      const uploaderOrg = uploader?.organizationId ? await ctx.db.get(uploader.organizationId) : null;
      const scanStatus = row.scanStatus ?? "pending";
      const clean = scanStatus === "clean";
      reports.push({
        _id: `record-${row._id}`,
        source: "medical_record",
        title: row.fileName,
        hospitalName: uploaderOrg?.name ?? "LifeLink hospital",
        reportDate: row.expiryDate ?? new Date(row.createdAt).toISOString().slice(0, 10),
        category:
          DOCUMENT_KIND_LABELS[row.documentKind ?? "other_medical"] ?? "Medical record",
        status: clean
          ? "Available"
          : scanStatus === "infected"
            ? "Quarantined"
            : "Processing",
        summary: row.notes?.trim() || null,
        fileName: row.fileName,
        fileUrl: clean ? await ctx.storage.getUrl(row.storageId) : null,
        createdAt: row.createdAt,
      });
    }

    return reports
      .sort((a, b) => b.reportDate.localeCompare(a.reportDate) || b.createdAt - a.createdAt)
      .slice(0, 200);
  },
});
