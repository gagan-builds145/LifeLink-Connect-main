import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit, nextSequentialId, notifyOrganization, notifyUser, requireText } from "./lib/helpers";
import {
  billOwnerUserId,
  infoAccessViewersForUser,
  paymentSummary,
  paymentView,
  paymentsForBill,
  summarizeAmounts,
} from "./lib/family";
import {
  hmToMinutes,
  istDate,
  istNowParts,
  requireHospitalAdmin,
  validHm,
  validYmd,
} from "./lib/hospitalAdmin";
import { staffRoleOf, STAFF_ROLE_LABELS } from "./lib/staff";
import { resolveAccountByIdentifier } from "./lib/memberIdentity";
import { BED_FIELDS } from "../lib/hospitalBeds";
import { round2 } from "../lib/payroll";
import {
  admissionOutcomeValidator,
  clinicalEventKindValidator,
  patientDocumentKindValidator,
} from "./validators";

const MAX_DOC_BYTES = 5 * 1024 * 1024;
const ROLE_ORDER = [
  "doctor",
  "nurse",
  "administrative",
  "technical",
  "common",
  "ward_boy",
  "housekeeping",
  "ambulance",
  "other",
];

function cleanOptional(value: string | undefined, max: number): string | undefined {
  const text = (value ?? "").trim().slice(0, max);
  return text || undefined;
}

async function donorByDonorId(
  ctx: Parameters<typeof requireHospitalAdmin>[0],
  donorId: string,
) {
  return await ctx.db
    .query("donorProfiles")
    .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
    .first();
}

/* ------------------------------------------------------------------ *
 * Admission
 * ------------------------------------------------------------------ */

/** Fetch donor details for admission. Never returns donor medical history. */
export const lookupDonorForAdmission = query({
  args: { donorId: v.string() },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalAdmin(ctx);
    const donorId = args.donorId.trim().toUpperCase();
    if (donorId.length < 3) return null;
    const donor = await donorByDonorId(ctx, donorId);
    if (!donor) return null;
    const donorUser = await ctx.db.get(donor.userId);
    const docs = (
      await ctx.db
        .query("hospitalPatientDocuments")
        .withIndex("by_org_donor", (q) =>
          q.eq("organizationId", org._id).eq("donorUserId", donor.userId),
        )
        .collect()
    )
      .filter((row) => row.kind === "general")
      .sort((a, b) => b.createdAt - a.createdAt);
    const documents = [];
    for (const row of docs) {
      documents.push({
        _id: row._id,
        fileName: row.fileName,
        contentType: row.contentType,
        url: await ctx.storage.getUrl(row.storageId),
        createdAt: row.createdAt,
      });
    }
    const admissions = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .collect();
    const active = admissions.find(
      (row) => row.organizationId === org._id && row.status === "admitted",
    );
    return {
      donor: {
        donorProfileId: donor._id,
        donorId: donor.donorId,
        fullName: donor.fullName,
        gender: donor.gender ?? null,
        bloodGroup: donor.bloodGroup,
        dateOfBirth: donor.dateOfBirth,
        phone: donor.phone,
        email: donor.email ?? donorUser?.email ?? null,
        address: donor.address,
        city: donor.city,
      },
      documents,
      activeAdmission: active
        ? {
            _id: active._id,
            roomNumber: active.roomNumber,
            ward: active.ward ?? null,
            disease: active.disease,
            doctorName: active.doctorName ?? null,
            admittedAt: active.admittedAt,
          }
        : null,
    };
  },
});

export const admitPatient = mutation({
  args: {
    donorId: v.string(),
    roomNumber: v.string(),
    ward: v.optional(v.string()),
    disease: v.string(),
    doctorProfileId: v.optional(v.id("doctorProfiles")),
    hasInsurance: v.boolean(),
    insurerName: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const donorId = requireText(args.donorId, "Member ID", 3, 40).toUpperCase();
    const donor = await donorByDonorId(ctx, donorId);
    if (!donor) throw new Error("No donor has that LifeLink ID.");
    const existing = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_donor_id", (q) => q.eq("donorId", donorId))
      .collect();
    const active = existing.find(
      (row) => row.organizationId === org._id && row.status === "admitted",
    );
    if (active) {
      throw new Error(`This donor is already admitted in room ${active.roomNumber}.`);
    }
    const roomNumber = requireText(args.roomNumber, "Room number", 1, 20);
    const disease = requireText(args.disease, "Disease / reason", 2, 80);
    const ward = cleanOptional(args.ward, 60);
    const notes = cleanOptional(args.notes, 500);
    let doctorId: string | undefined;
    let doctorName: string | undefined;
    if (args.doctorProfileId) {
      const doctor = await ctx.db.get(args.doctorProfileId);
      if (!doctor || doctor.hospitalOrgId !== org._id || staffRoleOf(doctor) !== "doctor") {
        throw new Error("Choose a doctor of this hospital.");
      }
      doctorId = doctor.doctorId;
      doctorName = doctor.fullName;
    }
    const insurerName = args.hasInsurance ? cleanOptional(args.insurerName, 80) : undefined;
    const donorUser = await ctx.db.get(donor.userId);
    const now = Date.now();
    const admissionId = await ctx.db.insert("patientAdmissions", {
      organizationId: org._id,
      donorUserId: donor.userId,
      donorProfileId: donor._id,
      donorId,
      patientName: donor.fullName,
      phone: donor.phone,
      email: donor.email ?? donorUser?.email ?? undefined,
      address: donor.address,
      city: donor.city,
      bloodGroup: donor.bloodGroup,
      gender: donor.gender,
      dateOfBirth: donor.dateOfBirth,
      roomNumber,
      ward,
      disease,
      doctorProfileId: args.doctorProfileId,
      doctorId,
      doctorName,
      hasInsurance: args.hasInsurance,
      insurerName,
      status: "admitted",
      notes,
      admittedAt: now,
      createdByUserId: user._id,
      createdAt: now,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: user,
      action: "admission.created",
      entityType: "patientAdmissions",
      entityId: donorId,
      detail: `${donor.fullName} admitted to room ${roomNumber} for ${disease}.`,
      organizationId: org._id,
    });
    return { admissionId };
  },
});

export const listAdmissions = query({
  args: {
    status: v.optional(
      v.union(v.literal("admitted"), v.literal("discharged"), v.literal("all")),
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalAdmin(ctx);
    const rows = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const filter = args.status ?? "all";
    return rows
      .filter((row) => filter === "all" || row.status === filter)
      .sort((a, b) => b.admittedAt - a.admittedAt);
  },
});

export const dischargePatient = mutation({
  args: {
    admissionId: v.id("patientAdmissions"),
    outcome: admissionOutcomeValidator,
    dischargeNotes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const row = await ctx.db.get(args.admissionId);
    if (!row || row.organizationId !== org._id) {
      throw new Error("That admission is not from this hospital.");
    }
    if (row.status !== "admitted") throw new Error("This patient is already discharged.");
    const now = Date.now();
    await ctx.db.patch(row._id, {
      status: "discharged",
      outcome: args.outcome,
      dischargeNotes: cleanOptional(args.dischargeNotes, 300),
      dischargedAt: now,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: user,
      action: "admission.discharged",
      entityType: "patientAdmissions",
      entityId: row.donorId,
      detail: `${row.patientName} discharged: ${args.outcome}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * Patient documents (only files uploaded by this hospital)
 * ------------------------------------------------------------------ */

export const uploadPatientDocument = mutation({
  args: {
    donorId: v.string(),
    admissionId: v.optional(v.id("patientAdmissions")),
    storageId: v.id("_storage"),
    fileName: v.string(),
    contentType: v.string(),
    kind: patientDocumentKindValidator,
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const donorId = requireText(args.donorId, "Member ID", 3, 40).toUpperCase();
    const donor = await donorByDonorId(ctx, donorId);
    if (!donor) throw new Error("No donor has that LifeLink ID.");
    if (args.admissionId) {
      const admission = await ctx.db.get(args.admissionId);
      if (
        !admission ||
        admission.organizationId !== org._id ||
        admission.donorUserId !== donor.userId
      ) {
        throw new Error("That admission does not match this donor.");
      }
    }
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new Error("The uploaded file could not be found.");
    if (blob.size <= 0 || blob.size > MAX_DOC_BYTES) {
      throw new Error("Documents must be under 5 MB.");
    }
    const type = blob.type || args.contentType || "";
    if (!["application/pdf", "image/jpeg", "image/png"].includes(type)) {
      throw new Error("Upload a PDF, JPEG or PNG file.");
    }
    const fileName = requireText(args.fileName, "File name", 1, 120);
    const documentId = await ctx.db.insert("hospitalPatientDocuments", {
      organizationId: org._id,
      donorUserId: donor.userId,
      donorProfileId: donor._id,
      donorId,
      admissionId: args.admissionId,
      uploadedByUserId: user._id,
      storageId: args.storageId,
      fileName,
      contentType: type,
      kind: args.kind,
      createdAt: Date.now(),
    });
    await notifyUser(ctx, donor.userId, {
      title: "New medical report available",
      body: "A new document was added to your LifeLink records. Open LifeLink to view it securely.",
      kind: "system",
      category: "lab",
      link: "/reports",
      pushTitle: "New medical report available",
      pushBody: "A new document is available in your LifeLink account. Open LifeLink to view it securely.",
    });
    await audit(ctx, {
      actor: user,
      action: "patient.document_uploaded",
      entityType: "hospitalPatientDocuments",
      entityId: donorId,
      detail: `${args.kind} document ${fileName} uploaded for ${donor.fullName}.`,
      organizationId: org._id,
    });
    return { documentId };
  },
});

export const listPatientDocuments = query({
  args: {
    donorId: v.optional(v.string()),
    admissionId: v.optional(v.id("patientAdmissions")),
  },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalAdmin(ctx);
    let rows: Doc<"hospitalPatientDocuments">[];
    if (args.admissionId) {
      const admission = await ctx.db.get(args.admissionId);
      if (!admission || admission.organizationId !== org._id) {
        throw new Error("That admission is not from this hospital.");
      }
      rows = (
        await ctx.db
          .query("hospitalPatientDocuments")
          .withIndex("by_admission", (q) => q.eq("admissionId", args.admissionId!))
          .collect()
      ).filter((row) => row.organizationId === org._id);
    } else if (args.donorId) {
      const donorId = args.donorId.trim().toUpperCase();
      const donor = await donorByDonorId(ctx, donorId);
      if (!donor) return [];
      rows = await ctx.db
        .query("hospitalPatientDocuments")
        .withIndex("by_org_donor", (q) =>
          q.eq("organizationId", org._id).eq("donorUserId", donor.userId),
        )
        .collect();
    } else {
      rows = (
        await ctx.db
          .query("hospitalPatientDocuments")
          .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
          .collect()
      ).slice(0, 200);
    }
    const sorted = rows.sort((a, b) => b.createdAt - a.createdAt);
    const out = [];
    for (const row of sorted) {
      out.push({
        _id: row._id,
        donorId: row.donorId,
        admissionId: row.admissionId ?? null,
        kind: row.kind,
        fileName: row.fileName,
        contentType: row.contentType,
        url: await ctx.storage.getUrl(row.storageId),
        createdAt: row.createdAt,
      });
    }
    return out;
  },
});

/* ------------------------------------------------------------------ *
 * Billing
 * ------------------------------------------------------------------ */

export const createBill = mutation({
  args: {
    admissionId: v.optional(v.id("patientAdmissions")),
    donorId: v.string(),
    patientName: v.string(),
    items: v.array(
      v.object({
        service: v.string(),
        quantity: v.number(),
        rate: v.number(),
      }),
    ),
    discount: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const donorId = requireText(args.donorId, "Member ID", 3, 40).toUpperCase();
    const patientName = requireText(args.patientName, "Patient name", 2, 120);
    const donor = await donorByDonorId(ctx, donorId);
    // Bills can go to any Member ID, including Members without a donor profile.
    const account = donor ? null : await resolveAccountByIdentifier(ctx, donorId);
    if (!donor && !account) {
      throw new Error("No Member has that Member ID. The bill can only go to a Member ID.");
    }
    const ownerUserId = donor ? donor.userId : account!.userId;
    if (args.admissionId) {
      const admission = await ctx.db.get(args.admissionId);
      if (!admission || admission.organizationId !== org._id) {
        throw new Error("That admission is not from this hospital.");
      }
    }
    if (args.items.length < 1 || args.items.length > 30) {
      throw new Error("Add between 1 and 30 bill items.");
    }
    const items = args.items.map((item) => {
      const service = requireText(item.service, "Service name", 2, 120);
      if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 10000) {
        throw new Error("Quantity must be between 1 and 10000.");
      }
      if (!Number.isFinite(item.rate) || item.rate < 0 || item.rate > 10_000_000) {
        throw new Error("Rate must be between 0 and 1,00,00,000.");
      }
      return {
        service,
        quantity: item.quantity,
        rate: round2(item.rate),
        amount: round2(item.quantity * item.rate),
      };
    });
    const subtotal = round2(items.reduce((total, item) => total + item.amount, 0));
    const discount = args.discount ?? 0;
    if (!Number.isFinite(discount) || discount < 0) {
      throw new Error("Discount cannot be negative.");
    }
    if (discount > subtotal) throw new Error("Discount cannot be more than the subtotal.");
    const settings = await ctx.db
      .query("hospitalBillingSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .first();
    const taxPercent = settings?.taxPercent ?? 0;
    const tax = round2(((subtotal - discount) * taxPercent) / 100);
    const total = round2(subtotal - discount + tax);
    const year = istNowParts(Date.now()).year;
    const billNumber = await nextSequentialId(
      ctx,
      `hospital-bill:${org._id}`,
      `${settings?.billPrefix || "BILL"}-${year}`,
      4,
    );
    const now = Date.now();
    const billId = await ctx.db.insert("hospitalBills", {
      organizationId: org._id,
      admissionId: args.admissionId,
      donorUserId: ownerUserId,
      donorId,
      patientName,
      billNumber,
      items,
      subtotal,
      discount: round2(discount),
      taxPercent,
      tax,
      total,
      adjustment: 0,
      notes: cleanOptional(args.notes, 300),
      createdByUserId: user._id,
      createdAt: now,
      updatedAt: now,
    });
    const amountText = `₹${total.toLocaleString("en-IN")}`;
    const notified = new Set<string>();
    const recipients: Array<{ userId: Id<"users">; who: string }> = [
      { userId: ownerUserId, who: donor ? "donor" : "member" },
    ];
    for (const member of await infoAccessViewersForUser(ctx, ownerUserId)) {
      recipients.push({ userId: member.userId, who: "family" });
    }
    for (const recipient of recipients) {
      if (notified.has(String(recipient.userId))) continue;
      notified.add(String(recipient.userId));
      await notifyUser(ctx, recipient.userId, {
        title: "New hospital bill",
        body: `${org.name} sent bill ${billNumber} of ${amountText} for ${patientName} (donor ${donorId}). Open Family & bills to see it and pay by LifeLink Pay.`,
        kind: "system",
        link: "/family",
      });
    }
    await audit(ctx, {
      actor: user,
      action: "bill.created",
      entityType: "hospitalBills",
      entityId: billNumber,
      detail: `Bill ${billNumber} created for ${patientName} (${donorId}) and sent to the member ID: ₹${total}.`,
      organizationId: org._id,
    });
    return { billId, billNumber, total };
  },
});

export const listBills = query({
  args: { admissionId: v.optional(v.id("patientAdmissions")) },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalAdmin(ctx);
    const rows = await ctx.db
      .query("hospitalBills")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const out = [];
    for (const row of rows
      .filter((bill) => !args.admissionId || bill.admissionId === args.admissionId)
      .sort((a, b) => b.createdAt - a.createdAt)) {
      const payments = await paymentsForBill(ctx, row._id);
      const summary = paymentSummary(payments, row.total);
      out.push({
        ...row,
        adjustment: row.adjustment ?? 0,
        ...summary,
        payments: payments.map(paymentView),
      });
    }
    return out;
  },
});

/**
 * Edit a bill after it was sent, even after a payment. Editing the payable
 * amount keeps every payment and recomputes the remaining amount, so the bill
 * shows "remaining to pay" instead of "fully paid" when more money is due.
 */
export const updateBill = mutation({
  args: {
    billId: v.id("hospitalBills"),
    items: v.optional(
      v.array(
        v.object({
          service: v.string(),
          quantity: v.number(),
          rate: v.number(),
        }),
      ),
    ),
    discount: v.optional(v.number()),
    payableAmount: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const bill = await ctx.db.get(args.billId);
    if (!bill || bill.organizationId !== org._id) {
      throw new Error("That bill is not from this hospital.");
    }
    let items = bill.items;
    let subtotal = bill.subtotal;
    if (args.items !== undefined) {
      if (args.items.length < 1 || args.items.length > 30) {
        throw new Error("Add between 1 and 30 bill items.");
      }
      items = args.items.map((item) => {
        const service = requireText(item.service, "Service name", 2, 120);
        if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 10000) {
          throw new Error("Quantity must be between 1 and 10000.");
        }
        if (!Number.isFinite(item.rate) || item.rate < 0 || item.rate > 10_000_000) {
          throw new Error("Rate must be between 0 and 1,00,00,000.");
        }
        return {
          service,
          quantity: item.quantity,
          rate: round2(item.rate),
          amount: round2(item.quantity * item.rate),
        };
      });
      subtotal = round2(items.reduce((sum, item) => sum + item.amount, 0));
    }
    let discount = bill.discount;
    if (args.discount !== undefined) {
      if (!Number.isFinite(args.discount) || args.discount < 0) {
        throw new Error("Discount cannot be negative.");
      }
      discount = round2(args.discount);
    }
    if (discount > subtotal) throw new Error("Discount cannot be more than the subtotal.");
    const linesChanged = args.items !== undefined || args.discount !== undefined;
    let tax = bill.tax;
    let base = round2(subtotal - discount + tax);
    if (linesChanged) {
      tax = round2(((subtotal - discount) * bill.taxPercent) / 100);
      base = round2(subtotal - discount + tax);
    }
    let total = bill.total;
    let adjustment = bill.adjustment ?? 0;
    if (args.payableAmount !== undefined) {
      if (
        !Number.isFinite(args.payableAmount) ||
        args.payableAmount < 0 ||
        args.payableAmount > 10_000_000
      ) {
        throw new Error("Payable amount must be between 0 and 1,00,00,000.");
      }
      total = round2(args.payableAmount);
      adjustment = round2(total - base);
    } else if (linesChanged) {
      total = base;
      adjustment = 0;
    }
    const notes =
      args.notes !== undefined ? cleanOptional(args.notes, 300) : bill.notes;
    const now = Date.now();
    await ctx.db.patch(bill._id, {
      items,
      subtotal,
      discount,
      tax,
      total,
      adjustment,
      notes,
      updatedAt: now,
      editedAt: now,
      editedByUserId: user._id,
    });

    const payments = await paymentsForBill(ctx, bill._id);
    const summary = paymentSummary(payments, total);
    const amountText = `₹${total.toLocaleString("en-IN")}`;
    const paidText = `₹${summary.paidTotal.toLocaleString("en-IN")}`;
    const remainingText = `₹${summary.remaining.toLocaleString("en-IN")}`;
    const notified = new Set<string>();
    const ownerId = await billOwnerUserId(ctx, bill);
    const recipients: Id<"users">[] = [];
    if (ownerId) {
      recipients.push(ownerId);
      for (const member of await infoAccessViewersForUser(ctx, ownerId)) {
        recipients.push(member.userId);
      }
    }
    for (const userId of recipients) {
      if (notified.has(String(userId))) continue;
      notified.add(String(userId));
      await notifyUser(ctx, userId, {
        title: "Hospital bill updated",
        body: `${org.name} updated bill ${bill.billNumber}. Payable ${amountText}, paid ${paidText}, ${summary.remaining > 0.005 ? `remaining to pay ${remainingText}.` : "fully paid."}`,
        kind: "system",
        link: "/family",
      });
    }
    await audit(ctx, {
      actor: user,
      action: "bill.edited",
      entityType: "hospitalBills",
      entityId: bill.billNumber,
      detail: `Bill ${bill.billNumber} edited: payable changed from ₹${bill.total} to ${amountText}; paid ${paidText}; remaining to pay ${remainingText}.`,
      organizationId: org._id,
    });
    return { ok: true, total, ...summary };
  },
});

/** Billing department records cash received from the patient or family. */
export const recordCashPayment = mutation({
  args: {
    billId: v.id("hospitalBills"),
    amount: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const bill = await ctx.db.get(args.billId);
    if (!bill || bill.organizationId !== org._id) {
      throw new Error("That bill is not from this hospital.");
    }
    const payments = await paymentsForBill(ctx, bill._id);
    const before = paymentSummary(payments, bill.total);
    if (before.remaining <= 0.005) {
      throw new Error("This bill is already fully paid.");
    }
    if (!Number.isFinite(args.amount) || args.amount <= 0) {
      throw new Error("Enter a cash amount greater than 0.");
    }
    const requested = round2(args.amount);
    if (requested > before.remaining + 0.005) {
      throw new Error(
        `Cash amount cannot be more than the remaining ₹${before.remaining.toLocaleString("en-IN")}.`,
      );
    }
    const amount = round2(Math.min(requested, before.remaining));
    const now = Date.now();
    const note = cleanOptional(args.note, 200) ?? "Paid through cash";
    const paymentId = await ctx.db.insert("hospitalBillPayments", {
      organizationId: org._id,
      billId: bill._id,
      donorId: bill.donorId,
      amount,
      method: "cash",
      paidByUserId: user._id,
      paidByName: user.name ?? "Hospital billing department",
      note,
      createdAt: now,
    });
    const summary = summarizeAmounts(bill.total, before.paidTotal + amount);
    const amountText = `₹${amount.toLocaleString("en-IN")}`;
    const remainingText =
      summary.remaining > 0.005
        ? `Remaining to pay: ₹${summary.remaining.toLocaleString("en-IN")}.`
        : "The bill is now fully paid.";
    const notified = new Set<string>();
    const ownerId = await billOwnerUserId(ctx, bill);
    const recipients: Id<"users">[] = [];
    if (ownerId) {
      recipients.push(ownerId);
      for (const member of await infoAccessViewersForUser(ctx, ownerId)) {
        recipients.push(member.userId);
      }
    }
    for (const userId of recipients) {
      if (notified.has(String(userId))) continue;
      notified.add(String(userId));
      await notifyUser(ctx, userId, {
        title: "Cash payment recorded on hospital bill",
        body: `${org.name} recorded ${amountText} paid through cash for bill ${bill.billNumber}. ${remainingText}`,
        kind: "system",
        link: "/family",
      });
    }
    await notifyOrganization(ctx, org._id, {
      title: "Cash payment recorded",
      body: `${amountText} recorded as paid through cash for bill ${bill.billNumber} (donor ${bill.donorId}). ${remainingText}`,
      kind: "system",
      link: "/hospital/admin",
    });
    await audit(ctx, {
      actor: user,
      action: "bill.payment_cash",
      entityType: "hospitalBills",
      entityId: bill.billNumber,
      detail: `Cash payment of ${amountText} recorded for bill ${bill.billNumber} (donor ${bill.donorId}). ${remainingText}`,
      organizationId: org._id,
    });
    return { paymentId, ...summary };
  },
});

/* ------------------------------------------------------------------ *
 * Clinical events and equipment
 * ------------------------------------------------------------------ */

export const addClinicalEvent = mutation({
  args: {
    kind: clinicalEventKindValidator,
    date: v.string(),
    patientName: v.optional(v.string()),
    doctorProfileId: v.optional(v.id("doctorProfiles")),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    if (!validYmd(args.date)) throw new Error("Pick a valid date (YYYY-MM-DD).");
    const today = istNowParts(Date.now()).date;
    if (args.date > today) throw new Error("Event date cannot be in the future.");
    let doctorId: string | undefined;
    let doctorName: string | undefined;
    let doctorRow: Doc<"doctorProfiles"> | null = null;
    if (args.doctorProfileId) {
      doctorRow = await ctx.db.get(args.doctorProfileId);
      if (
        !doctorRow ||
        doctorRow.hospitalOrgId !== org._id ||
        staffRoleOf(doctorRow) !== "doctor"
      ) {
        throw new Error("Choose a doctor of this hospital.");
      }
      doctorId = doctorRow.doctorId;
      doctorName = doctorRow.fullName;
    }
    const eventId = await ctx.db.insert("hospitalClinicalEvents", {
      organizationId: org._id,
      kind: args.kind,
      date: args.date,
      patientName: cleanOptional(args.patientName, 80),
      doctorProfileId: args.doctorProfileId,
      doctorId,
      doctorName,
      notes: cleanOptional(args.notes, 300),
      createdByUserId: user._id,
      createdAt: Date.now(),
    });
    if (args.kind === "operation" && doctorRow) {
      await ctx.db.patch(doctorRow._id, {
        operationsCount: (doctorRow.operationsCount ?? 0) + 1,
      });
    }
    await audit(ctx, {
      actor: user,
      action: "clinical_event.recorded",
      entityType: "hospitalClinicalEvents",
      entityId: String(eventId),
      detail: `${args.kind === "operation" ? "Operation" : "Birth"} recorded on ${args.date}.`,
      organizationId: org._id,
    });
    return { eventId };
  },
});

export const addEquipment = mutation({
  args: {
    name: v.string(),
    quantity: v.number(),
    cost: v.number(),
    purchasedAt: v.string(),
    vendor: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const name = requireText(args.name, "Equipment name", 2, 100);
    if (!Number.isFinite(args.quantity) || args.quantity < 1 || args.quantity > 10000) {
      throw new Error("Quantity must be between 1 and 10000.");
    }
    if (!Number.isFinite(args.cost) || args.cost < 0 || args.cost > 1_000_000_000) {
      throw new Error("Cost must be between 0 and 1,00,00,00,000.");
    }
    if (!validYmd(args.purchasedAt)) {
      throw new Error("Pick a valid purchase date (YYYY-MM-DD).");
    }
    const today = istNowParts(Date.now()).date;
    if (args.purchasedAt > today) throw new Error("Purchase date cannot be in the future.");
    const equipmentId = await ctx.db.insert("hospitalEquipment", {
      organizationId: org._id,
      name,
      quantity: Math.round(args.quantity),
      cost: round2(args.cost),
      purchasedAt: args.purchasedAt,
      vendor: cleanOptional(args.vendor, 80),
      notes: cleanOptional(args.notes, 300),
      createdByUserId: user._id,
      createdAt: Date.now(),
    });
    await audit(ctx, {
      actor: user,
      action: "equipment.added",
      entityType: "hospitalEquipment",
      entityId: name,
      detail: `${name} x${Math.round(args.quantity)} bought on ${args.purchasedAt} for ₹${round2(args.cost)}.`,
      organizationId: org._id,
    });
    return { equipmentId };
  },
});

export const listEquipment = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalAdmin(ctx);
    const rows = await ctx.db
      .query("hospitalEquipment")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    return rows.sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));
  },
});

/* ------------------------------------------------------------------ *
 * Admin overview stats
 * ------------------------------------------------------------------ */

function periodCounts(dates: string[], today: string, month: string, year: string) {
  return {
    day: dates.filter((date) => date === today).length,
    month: dates.filter((date) => date.startsWith(month)).length,
    year: dates.filter((date) => date.startsWith(year)).length,
    overall: dates.length,
  };
}

function diseaseGroups(rows: Doc<"patientAdmissions">[]) {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = row.disease.trim().toLowerCase();
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map, ([disease, count]) => ({ disease, count }))
    .sort((a, b) => b.count - a.count || a.disease.localeCompare(b.disease))
    .slice(0, 12);
}

export const adminOverview = query({
  args: {},
  handler: async (ctx) => {
    const { org } = await requireHospitalAdmin(ctx);
    const admissions = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const events = await ctx.db
      .query("hospitalClinicalEvents")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const bills = await ctx.db
      .query("hospitalBills")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const equipment = await ctx.db
      .query("hospitalEquipment")
      .withIndex("by_organization", (q) => q.eq("organizationId", org._id))
      .collect();
    const staff = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();

    const now = Date.now();
    const { date: today, month, year } = istNowParts(now);

    const curedDates = admissions
      .filter((row) => row.outcome === "cured")
      .map((row) => istDate(row.dischargedAt ?? row.updatedAt));
    const deathDates = admissions
      .filter((row) => row.outcome === "deceased")
      .map((row) => istDate(row.dischargedAt ?? row.updatedAt));
    const operationDates = events
      .filter((row) => row.kind === "operation")
      .map((row) => row.date);
    const birthDates = events
      .filter((row) => row.kind === "birth")
      .map((row) => row.date);
    const billDates = bills.map((row) => istDate(row.createdAt));

    const [currentYear, currentMonth] = month.split("-").map(Number);
    const admissionsByMonth = [];
    for (let i = 5; i >= 0; i -= 1) {
      const date = new Date(Date.UTC(currentYear, currentMonth - 1 - i, 1));
      const key = date.toISOString().slice(0, 7);
      admissionsByMonth.push({
        month: key,
        label: date.toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
        count: admissions.filter((row) => istDate(row.admittedAt).startsWith(key)).length,
      });
    }

    const beds = BED_FIELDS.map((field) => {
      const total = org.beds?.[field.key] ?? 0;
      const occupied = org.bedsOccupied?.[field.key] ?? 0;
      return {
        key: field.key,
        label: field.label,
        total,
        occupied,
        remaining: Math.max(0, total - occupied),
      };
    });
    const totalBeds = beds.reduce((sum, row) => sum + row.total, 0);
    const occupiedBeds = beds.reduce((sum, row) => sum + row.occupied, 0);

    const staffCounts: Record<string, number> = {
      doctor: 0,
      nurse: 0,
      administrative: 0,
      technical: 0,
      common: 0,
      ward_boy: 0,
      housekeeping: 0,
      ambulance: 0,
      other: 0,
    };
    for (const row of staff) {
      const role = staffRoleOf(row);
      staffCounts[role] = (staffCounts[role] ?? 0) + 1;
    }

    const equipmentThisMonth = equipment
      .filter((row) => row.purchasedAt.startsWith(month))
      .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt))
      .map((row) => ({
        _id: row._id,
        name: row.name,
        quantity: row.quantity,
        cost: row.cost,
        purchasedAt: row.purchasedAt,
        vendor: row.vendor ?? null,
      }));

    const admittedThisMonth = admissions.filter((row) =>
      istDate(row.admittedAt).startsWith(month),
    );
    const admittedThisYear = admissions.filter((row) =>
      istDate(row.admittedAt).startsWith(year),
    );

    return {
      today,
      month,
      year,
      patients: {
        currentAdmitted: admissions.filter((row) => row.status === "admitted").length,
        totalAdmissions: admissions.length,
        admissionsByMonth,
      },
      beds: {
        total: totalBeds,
        occupied: occupiedBeds,
        remaining: Math.max(0, totalBeds - occupiedBeds),
        categories: beds,
      },
      staffCounts: {
        ...staffCounts,
        total: staff.length,
        labels: STAFF_ROLE_LABELS,
      },
      operations: periodCounts(operationDates, today, month, year),
      births: periodCounts(birthDates, today, month, year),
      cured: periodCounts(curedDates, today, month, year),
      deaths: periodCounts(deathDates, today, month, year),
      bills: {
        ...periodCounts(billDates, today, month, year),
        revenueMonth: round2(
          bills
            .filter((row) => istDate(row.createdAt).startsWith(month))
            .reduce((sum, row) => sum + row.total, 0),
        ),
        revenueOverall: round2(bills.reduce((sum, row) => sum + row.total, 0)),
      },
      equipment: {
        monthCount: equipmentThisMonth.length,
        monthCost: round2(equipmentThisMonth.reduce((sum, row) => sum + row.cost, 0)),
        totalCount: equipment.length,
        totalCost: round2(equipment.reduce((sum, row) => sum + row.cost, 0)),
        thisMonth: equipmentThisMonth,
      },
      insurance: {
        insuredPatients: admissions.filter((row) => row.hasInsurance).length,
        currentAdmittedInsured: admissions.filter(
          (row) => row.status === "admitted" && row.hasInsurance,
        ).length,
      },
      diseases: {
        month: diseaseGroups(admittedThisMonth),
        year: diseaseGroups(admittedThisYear),
        overall: diseaseGroups(admissions),
      },
      recentEvents: events
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
        .slice(0, 10)
        .map((row) => ({
          _id: row._id,
          kind: row.kind,
          date: row.date,
          patientName: row.patientName ?? null,
          doctorName: row.doctorName ?? null,
          notes: row.notes ?? null,
        })),
    };
  },
});

/* ------------------------------------------------------------------ *
 * Reception: appointments, attendance, admitted patients
 * ------------------------------------------------------------------ */

export const receptionBoard = query({
  args: { date: v.string() },
  handler: async (ctx, args) => {
    const { org } = await requireHospitalAdmin(ctx);
    if (!validYmd(args.date)) throw new Error("Pick a valid date (YYYY-MM-DD).");
    const staffRows = await ctx.db
      .query("doctorProfiles")
      .withIndex("by_hospital", (q) => q.eq("hospitalOrgId", org._id))
      .collect();
    const attendance = await ctx.db
      .query("staffAttendance")
      .withIndex("by_org_date", (q) =>
        q.eq("organizationId", org._id).eq("date", args.date),
      )
      .collect();
    const attendanceByStaff = new Map(
      attendance.map((row) => [String(row.staffProfileId), row.present]),
    );
    const staff = staffRows
      .map((row) => {
        const role = staffRoleOf(row);
        return {
          staffProfileId: row._id,
          staffId: row.doctorId,
          fullName: row.fullName,
          staffRole: role,
          roleLabel: STAFF_ROLE_LABELS[role],
          present: attendanceByStaff.get(String(row._id)) ?? false,
        };
      })
      .sort(
        (a, b) =>
          ROLE_ORDER.indexOf(a.staffRole) - ROLE_ORDER.indexOf(b.staffRole) ||
          a.fullName.localeCompare(b.fullName),
      );

    const schedules = await ctx.db
      .query("doctorSchedules")
      .withIndex("by_org_date", (q) =>
        q.eq("organizationId", org._id).eq("date", args.date),
      )
      .collect();
    const appointments = await ctx.db
      .query("doctorAppointments")
      .withIndex("by_org_date", (q) =>
        q.eq("organizationId", org._id).eq("date", args.date),
      )
      .collect();

    const doctors = staffRows
      .filter((row) => staffRoleOf(row) === "doctor")
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map((doctor) => {
        const schedule = schedules.find((row) => row.doctorProfileId === doctor._id);
        const capacity = schedule
          ? Math.max(
              0,
              Math.floor(
                (hmToMinutes(schedule.endTime) - hmToMinutes(schedule.startTime)) /
                  schedule.slotMinutes,
              ),
            )
          : 0;
        const rows = appointments
          .filter((row) => row.doctorProfileId === doctor._id)
          .sort((a, b) => a.time.localeCompare(b.time));
        const booked = rows.filter((row) => row.status === "booked").length;
        return {
          doctorProfileId: doctor._id,
          doctorId: doctor.doctorId,
          fullName: doctor.fullName,
          specialty: doctor.specialty ?? null,
          schedule: schedule
            ? {
                startTime: schedule.startTime,
                endTime: schedule.endTime,
                slotMinutes: schedule.slotMinutes,
              }
            : null,
          capacity,
          booked,
          available: Math.max(0, capacity - booked),
          appointments: rows.map((row) => ({
            _id: row._id,
            time: row.time,
            patientName: row.patientName,
            donorId: row.donorId ?? null,
            phone: row.phone ?? null,
            reason: row.reason ?? null,
            status: row.status,
          })),
        };
      });

    const admitted = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_org_status", (q) =>
        q.eq("organizationId", org._id).eq("status", "admitted"),
      )
      .collect();

    return {
      date: args.date,
      doctors,
      staff,
      admittedPatients: admitted
        .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber))
        .map((row) => ({
          _id: row._id,
          donorId: row.donorId,
          patientName: row.patientName,
          roomNumber: row.roomNumber,
          ward: row.ward ?? null,
          disease: row.disease,
          doctorName: row.doctorName ?? null,
          bloodGroup: row.bloodGroup,
          gender: row.gender ?? null,
          dateOfBirth: row.dateOfBirth,
          phone: row.phone,
          email: row.email ?? null,
          address: row.address,
          city: row.city,
          hasInsurance: row.hasInsurance,
          insurerName: row.insurerName ?? null,
          admittedAt: row.admittedAt,
          notes: row.notes ?? null,
        })),
    };
  },
});

export const saveDoctorSchedule = mutation({
  args: {
    doctorProfileId: v.id("doctorProfiles"),
    date: v.string(),
    startTime: v.string(),
    endTime: v.string(),
    slotMinutes: v.number(),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const doctor = await ctx.db.get(args.doctorProfileId);
    if (!doctor || doctor.hospitalOrgId !== org._id || staffRoleOf(doctor) !== "doctor") {
      throw new Error("Choose a doctor of this hospital.");
    }
    if (!validYmd(args.date)) throw new Error("Pick a valid date (YYYY-MM-DD).");
    if (!validHm(args.startTime) || !validHm(args.endTime)) {
      throw new Error("Enter start and end time as HH:MM.");
    }
    const start = hmToMinutes(args.startTime);
    const end = hmToMinutes(args.endTime);
    if (end <= start) throw new Error("End time must be after start time.");
    if (
      !Number.isFinite(args.slotMinutes) ||
      args.slotMinutes < 5 ||
      args.slotMinutes > 240
    ) {
      throw new Error("Slot minutes must be between 5 and 240.");
    }
    const slotMinutes = Math.round(args.slotMinutes);
    const capacity = Math.floor((end - start) / slotMinutes);
    if (capacity < 1) throw new Error("The schedule is too short for one appointment slot.");
    const existingAppointments = (
      await ctx.db
        .query("doctorAppointments")
        .withIndex("by_doctor_date", (q) =>
          q.eq("doctorProfileId", doctor._id).eq("date", args.date),
        )
        .collect()
    ).filter((row) => row.status === "booked");
    if (existingAppointments.length > capacity) {
      throw new Error(
        `This doctor already has ${existingAppointments.length} booked appointment(s) on this date.`,
      );
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("doctorSchedules")
      .withIndex("by_doctor_date", (q) =>
        q.eq("doctorProfileId", doctor._id).eq("date", args.date),
      )
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        startTime: args.startTime,
        endTime: args.endTime,
        slotMinutes,
        updatedByUserId: user._id,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("doctorSchedules", {
        organizationId: org._id,
        doctorProfileId: doctor._id,
        doctorId: doctor.doctorId,
        doctorName: doctor.fullName,
        date: args.date,
        startTime: args.startTime,
        endTime: args.endTime,
        slotMinutes,
        updatedByUserId: user._id,
        createdAt: now,
        updatedAt: now,
      });
    }
    await audit(ctx, {
      actor: user,
      action: "doctor.schedule_saved",
      entityType: "doctorProfiles",
      entityId: doctor.doctorId,
      detail: `Schedule for ${args.date}: ${args.startTime}-${args.endTime}, ${slotMinutes} min slots.`,
      organizationId: org._id,
    });
    return {
      capacity,
      booked: existingAppointments.length,
      available: Math.max(0, capacity - existingAppointments.length),
    };
  },
});

export const createDoctorAppointment = mutation({
  args: {
    doctorProfileId: v.id("doctorProfiles"),
    date: v.string(),
    time: v.string(),
    patientName: v.string(),
    donorId: v.optional(v.string()),
    phone: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const doctor = await ctx.db.get(args.doctorProfileId);
    if (!doctor || doctor.hospitalOrgId !== org._id || staffRoleOf(doctor) !== "doctor") {
      throw new Error("Choose a doctor of this hospital.");
    }
    if (!validYmd(args.date)) throw new Error("Pick a valid date (YYYY-MM-DD).");
    if (!validHm(args.time)) throw new Error("Enter the appointment time as HH:MM.");
    const patientName = requireText(args.patientName, "Patient name", 2, 100);
    const schedule = await ctx.db
      .query("doctorSchedules")
      .withIndex("by_doctor_date", (q) =>
        q.eq("doctorProfileId", doctor._id).eq("date", args.date),
      )
      .first();
    if (!schedule) {
      throw new Error("Set this doctor's schedule for the date first.");
    }
    const timeMinutes = hmToMinutes(args.time);
    if (
      timeMinutes < hmToMinutes(schedule.startTime) ||
      timeMinutes >= hmToMinutes(schedule.endTime)
    ) {
      throw new Error("Choose a time inside the doctor's schedule.");
    }
    const booked = (
      await ctx.db
        .query("doctorAppointments")
        .withIndex("by_doctor_date", (q) =>
          q.eq("doctorProfileId", doctor._id).eq("date", args.date),
        )
        .collect()
    ).filter((row) => row.status === "booked");
    if (booked.some((row) => row.time === args.time)) {
      throw new Error("That time is already taken for this doctor.");
    }
    const capacity = Math.floor(
      (hmToMinutes(schedule.endTime) - hmToMinutes(schedule.startTime)) /
        schedule.slotMinutes,
    );
    if (booked.length >= capacity) {
      throw new Error("No appointment slots are available for this doctor on this date.");
    }
    const now = Date.now();
    const appointmentId = await ctx.db.insert("doctorAppointments", {
      organizationId: org._id,
      doctorProfileId: doctor._id,
      doctorId: doctor.doctorId,
      doctorName: doctor.fullName,
      date: args.date,
      time: args.time,
      patientName,
      donorId: cleanOptional(args.donorId, 40)?.toUpperCase(),
      phone: cleanOptional(args.phone, 20),
      reason: cleanOptional(args.reason, 200),
      status: "booked",
      createdByUserId: user._id,
      createdAt: now,
      updatedAt: now,
    });
    await audit(ctx, {
      actor: user,
      action: "appointment.created",
      entityType: "doctorAppointments",
      entityId: doctor.doctorId,
      detail: `${patientName} booked with ${doctor.fullName} on ${args.date} at ${args.time}.`,
      organizationId: org._id,
    });
    return { appointmentId };
  },
});

export const rescheduleDoctorAppointment = mutation({
  args: {
    appointmentId: v.id("doctorAppointments"),
    date: v.optional(v.string()),
    time: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const appointment = await ctx.db.get(args.appointmentId);
    if (!appointment || appointment.organizationId !== org._id) {
      throw new Error("That appointment is not from this hospital.");
    }
    if (appointment.status !== "booked") {
      throw new Error("Only a booked appointment can be moved.");
    }
    const date = args.date ?? appointment.date;
    const time = args.time ?? appointment.time;
    if (!validYmd(date)) throw new Error("Pick a valid date (YYYY-MM-DD).");
    if (!validHm(time)) throw new Error("Enter the appointment time as HH:MM.");
    const schedule = await ctx.db
      .query("doctorSchedules")
      .withIndex("by_doctor_date", (q) =>
        q.eq("doctorProfileId", appointment.doctorProfileId).eq("date", date),
      )
      .first();
    if (!schedule) {
      throw new Error("Set this doctor's schedule for the new date first.");
    }
    const timeMinutes = hmToMinutes(time);
    if (
      timeMinutes < hmToMinutes(schedule.startTime) ||
      timeMinutes >= hmToMinutes(schedule.endTime)
    ) {
      throw new Error("Choose a time inside the doctor's schedule.");
    }
    const others = (
      await ctx.db
        .query("doctorAppointments")
        .withIndex("by_doctor_date", (q) =>
          q.eq("doctorProfileId", appointment.doctorProfileId).eq("date", date),
        )
        .collect()
    ).filter((row) => row.status === "booked" && row._id !== appointment._id);
    if (others.some((row) => row.time === time)) {
      throw new Error("That time is already taken for this doctor.");
    }
    const capacity = Math.floor(
      (hmToMinutes(schedule.endTime) - hmToMinutes(schedule.startTime)) /
        schedule.slotMinutes,
    );
    if (others.length >= capacity) {
      throw new Error("No appointment slots are available for this doctor on this date.");
    }
    await ctx.db.patch(appointment._id, { date, time, updatedAt: Date.now() });
    if (appointment.userId) {
      await notifyUser(ctx, appointment.userId, {
        title: "Appointment rescheduled",
        body: `Your appointment with ${appointment.doctorName} at ${org.name} moved to ${date} at ${time}.`,
        kind: "system",
        category: "appointments",
        link: "/community/dashboard?section=donate&tab=appointments",
        pushTitle: "Appointment rescheduled",
        pushBody: `Your appointment with ${appointment.doctorName} moved to ${date} at ${time}.`,
      });
    }
    await audit(ctx, {
      actor: user,
      action: "appointment.rescheduled",
      entityType: "doctorAppointments",
      entityId: appointment.doctorId,
      detail: `${appointment.patientName} moved to ${date} at ${time}.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

export const deleteDoctorAppointment = mutation({
  args: { appointmentId: v.id("doctorAppointments") },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const appointment = await ctx.db.get(args.appointmentId);
    if (!appointment || appointment.organizationId !== org._id) {
      throw new Error("That appointment is not from this hospital.");
    }
    await ctx.db.delete(appointment._id);
    await audit(ctx, {
      actor: user,
      action: "appointment.deleted",
      entityType: "doctorAppointments",
      entityId: appointment.doctorId,
      detail: `${appointment.patientName}'s appointment on ${appointment.date} at ${appointment.time} deleted.`,
      organizationId: org._id,
    });
    return { ok: true };
  },
});

export const setStaffAttendance = mutation({
  args: {
    staffProfileId: v.id("doctorProfiles"),
    date: v.string(),
    present: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user, org } = await requireHospitalAdmin(ctx);
    const staff = await ctx.db.get(args.staffProfileId);
    if (!staff || staff.hospitalOrgId !== org._id) {
      throw new Error("That staff member is not on this hospital's list.");
    }
    if (!validYmd(args.date)) throw new Error("Pick a valid date (YYYY-MM-DD).");
    const now = Date.now();
    const existing = await ctx.db
      .query("staffAttendance")
      .withIndex("by_staff_date", (q) =>
        q.eq("staffProfileId", staff._id).eq("date", args.date),
      )
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        present: args.present,
        markedByUserId: user._id,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("staffAttendance", {
        organizationId: org._id,
        staffProfileId: staff._id,
        staffId: staff.doctorId,
        staffName: staff.fullName,
        staffRole: staffRoleOf(staff),
        date: args.date,
        present: args.present,
        markedByUserId: user._id,
        createdAt: now,
        updatedAt: now,
      });
    }
    return { ok: true };
  },
});
