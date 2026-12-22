import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { audit, notifyOrganization, notifyUser, requireText, requireUser } from "./lib/helpers";
import {
  billOwnerUserId,
  buildFamilyNetwork,
  donorProfileForUser,
  familyLinksForUser,
  genderOfUser,
  infoAccessGrant,
  infoRequestsForUser,
  inverseRelation,
  lifeLinkIdForUser,
  paymentSummary,
  paymentView,
  paymentsForBill,
  relationLabelForValue,
  requireBillAccess,
  resolveAccountByLifeLinkId,
  summarizeAmounts,
} from "./lib/family";
import { familyRelationValidator } from "./validators";
import { familyRelationLabel } from "../lib/family";
import { round2 } from "../lib/payroll";

const FAMILY_LINK = "/family";

type SharedAccess = {
  isOwner: boolean;
  relation: string | null;
  relationLabel: string | null;
};

/**
 * Bills and reports are private. You see your own, or someone whose info
 * request you sent AND they accepted (Instagram private account style).
 */
async function resolveSharedAccess(
  ctx: Parameters<typeof familyLinksForUser>[0],
  viewerUserId: Id<"users">,
  targetUserId: Id<"users">,
): Promise<SharedAccess> {
  if (targetUserId === viewerUserId) {
    return { isOwner: true, relation: null, relationLabel: null };
  }
  const grant = await infoAccessGrant(ctx, viewerUserId, targetUserId);
  if (!grant) {
    throw new Error(
      "This information is private. Send an information request to this family member and wait for them to accept it.",
    );
  }
  return {
    isOwner: false,
    relation: grant.relation ?? null,
    relationLabel: grant.relation ? relationLabelForValue(grant.relation) : null,
  };
}

async function organizationName(
  ctx: Parameters<typeof familyLinksForUser>[0],
  organizationId: Id<"organizations">,
  cache: Map<string, string>,
) {
  const key = String(organizationId);
  const cached = cache.get(key);
  if (cached) return cached;
  const org = await ctx.db.get(organizationId);
  const name = org?.name ?? "Hospital";
  cache.set(key, name);
  return name;
}

function infoRequestRow(
  row: Doc<"familyInfoRequests">,
  otherIsRequester: boolean,
) {
  return {
    requestId: row._id,
    userId: otherIsRequester ? row.requesterUserId : row.targetUserId,
    name: otherIsRequester ? row.requesterName : row.targetName,
    lifeLinkId: otherIsRequester ? row.requesterLifeLinkId : row.targetLifeLinkId,
    relation: row.relation ?? null,
    relationLabel: row.relation ? relationLabelForValue(row.relation) : "Family member",
    createdAt: row.createdAt,
    since: row.respondedAt ?? row.createdAt,
  };
}

/* ------------------------------------------------------------------ *
 * Family connections, family tree and private info requests
 * ------------------------------------------------------------------ */

export const myFamily = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const network = await buildFamilyNetwork(ctx, user._id);
    const { outgoing: infoOut, incoming: infoIn } = await infoRequestsForUser(
      ctx,
      user._id,
    );

    const pendingOut = new Map<string, Doc<"familyInfoRequests">>();
    const grantedOut = new Map<string, Doc<"familyInfoRequests">>();
    for (const row of infoOut) {
      const key = String(row.targetUserId);
      if (row.status === "pending") pendingOut.set(key, row);
      else if (row.status === "accepted") grantedOut.set(key, row);
    }
    const pendingIn = new Map<string, Doc<"familyInfoRequests">>();
    for (const row of infoIn) {
      if (row.status === "pending") pendingIn.set(String(row.requesterUserId), row);
    }

    const treeNodes = network.nodes.map((node) => {
      if (node.isMe) {
        return {
          ...node,
          infoAccess: "none" as const,
          infoRequestId: null,
          pendingInfoRequestId: null,
          incomingRequestId: null,
        };
      }
      const key = String(node.userId);
      const granted = grantedOut.get(key);
      const pending = pendingOut.get(key);
      const incomingPending = pendingIn.get(key);
      return {
        ...node,
        infoAccess: granted
          ? ("granted" as const)
          : pending
            ? ("pending" as const)
            : ("none" as const),
        infoRequestId: granted?._id ?? null,
        pendingInfoRequestId: pending?._id ?? null,
        incomingRequestId: incomingPending?._id ?? null,
      };
    });

    const treeMemberIds = new Set(
      treeNodes
        .filter((node) => !node.isMe && node.directConnectionId !== null)
        .map((node) => String(node.userId)),
    );
    for (const node of treeNodes) {
      if (!node.isMe) treeMemberIds.add(String(node.userId));
    }

    const links = await familyLinksForUser(ctx, user._id);
    const familyRowById = new Map<string, Doc<"familyConnections">>();
    for (const row of [...links.outgoing, ...links.incoming]) {
      familyRowById.set(String(row._id), row);
    }

    const connected = treeNodes
      .filter((node) => !node.isMe && !node.auto)
      .map((node) => {
        const row = node.directConnectionId
          ? familyRowById.get(String(node.directConnectionId))
          : undefined;
        return {
          connectionId: node.directConnectionId ?? null,
          userId: node.userId,
          name: node.name,
          lifeLinkId: node.lifeLinkId,
          relation: node.relationValue,
          relationLabel: node.relationLabel,
          direction: node.direction ?? null,
          since: row?.respondedAt ?? row?.createdAt ?? 0,
          infoAccess: node.infoAccess,
          infoRequestId: node.infoRequestId,
          pendingInfoRequestId: node.pendingInfoRequestId,
          incomingRequestId: node.incomingRequestId,
        };
      });
    connected.sort((a, b) => a.name.localeCompare(b.name));

    const pendingFamilyIn = links.incoming
      .filter((row) => row.status === "pending")
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        connectionId: row._id,
        requesterUserId: row.requesterUserId,
        name: row.requesterName,
        lifeLinkId: row.requesterLifeLinkId,
        relation: row.relation,
        relationLabel: familyRelationLabel(row.relation),
        createdAt: row.createdAt,
      }));
    const pendingFamilyOut = links.outgoing
      .filter((row) => row.status === "pending")
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => ({
        connectionId: row._id,
        memberUserId: row.memberUserId,
        name: row.memberName,
        lifeLinkId: row.memberLifeLinkId,
        relation: row.relation,
        relationLabel: familyRelationLabel(row.relation),
        createdAt: row.createdAt,
      }));

    return {
      me: {
        userId: user._id,
        name: network.me.name,
        lifeLinkId: network.me.lifeLinkId,
        donorId: network.me.donorId,
      },
      connected,
      incoming: pendingFamilyIn,
      outgoing: pendingFamilyOut,
      tree: {
        nodes: treeNodes,
        edges: network.edges,
      },
      infoRequests: {
        incoming: infoIn
          .filter(
            (row) =>
              row.status === "pending" &&
              treeMemberIds.has(String(row.requesterUserId)),
          )
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((row) => infoRequestRow(row, true)),
        outgoing: infoOut
          .filter(
            (row) =>
              row.status === "pending" &&
              treeMemberIds.has(String(row.targetUserId)),
          )
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((row) => infoRequestRow(row, false)),
        sharedWithMe: infoOut
          .filter(
            (row) =>
              row.status === "accepted" &&
              treeMemberIds.has(String(row.targetUserId)),
          )
          .sort((a, b) => (b.respondedAt ?? b.createdAt) - (a.respondedAt ?? a.createdAt))
          .map((row) => infoRequestRow(row, false)),
        sharedByMe: infoIn
          .filter(
            (row) =>
              row.status === "accepted" &&
              treeMemberIds.has(String(row.requesterUserId)),
          )
          .sort((a, b) => (b.respondedAt ?? b.createdAt) - (a.respondedAt ?? a.createdAt))
          .map((row) => infoRequestRow(row, true)),
      },
    };
  },
});

/** Send a family connection request. The other account must accept it first. */
export const addFamilyMember = mutation({
  args: {
    lifeLinkId: v.string(),
    relation: familyRelationValidator,
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const rawId = requireText(args.lifeLinkId, "LifeLink ID", 3, 40).toUpperCase();
    const target = await resolveAccountByLifeLinkId(ctx, rawId);
    if (!target) {
      throw new Error("No LifeLink account has that ID. Check the member ID or LifeLink ID.");
    }
    if (target.userId === user._id) {
      throw new Error("You cannot connect your own account as a family member.");
    }

    const mine = await familyLinksForUser(ctx, user._id);
    const fromTarget = await ctx.db
      .query("familyConnections")
      .withIndex("by_requester", (q) => q.eq("requesterUserId", target.userId))
      .collect();
    const existing = [...mine.outgoing, ...mine.incoming, ...fromTarget].find(
      (row) =>
        (row.requesterUserId === user._id && row.memberUserId === target.userId) ||
        (row.requesterUserId === target.userId && row.memberUserId === user._id),
    );
    if (existing?.status === "accepted") {
      throw new Error("This account is already connected with you as family.");
    }
    if (existing?.status === "pending") {
      if (existing.requesterUserId === target.userId) {
        throw new Error(
          `${existing.requesterName} already sent you a family request. Accept it below.`,
        );
      }
      throw new Error("A family request is already waiting for this person to accept.");
    }
    const activeCount = mine.outgoing.filter(
      (row) => row.status === "pending" || row.status === "accepted",
    ).length;
    if (activeCount >= 20) {
      throw new Error("You can connect up to 20 family members.");
    }

    const profile = await donorProfileForUser(ctx, user._id);
    const requesterName = user.name ?? profile?.fullName ?? "LifeLink user";
    const requesterLifeLinkId =
      (await lifeLinkIdForUser(ctx, user._id)) ?? profile?.donorId;
    if (!requesterLifeLinkId) {
      throw new Error("Your account has no LifeLink ID yet. Open your dashboard once to get it.");
    }
    const relationLabel = familyRelationLabel(args.relation);
    const now = Date.now();
    const connectionId = await ctx.db.insert("familyConnections", {
      requesterUserId: user._id,
      requesterName,
      requesterLifeLinkId,
      memberUserId: target.userId,
      memberName: target.name,
      memberLifeLinkId: target.lifeLinkId,
      relation: args.relation,
      status: "pending",
      createdAt: now,
    });

    await notifyUser(ctx, target.userId, {
      title: "Family connection request",
      body: `${requesterName} (${requesterLifeLinkId}) wants to connect you as their ${relationLabel}. Accept to join their family tree. You share bills and reports only after you accept an information request.`,
      kind: "system",
      link: FAMILY_LINK,
    });
    await audit(ctx, {
      actor: user,
      action: "family.request_sent",
      entityType: "familyConnections",
      entityId: String(connectionId),
      detail: `${requesterName} sent a ${relationLabel} family request to ${target.name} (${target.lifeLinkId}).`,
    });
    return { connectionId, status: "pending", memberName: target.name };
  },
});

export const respondFamilyRequest = mutation({
  args: {
    connectionId: v.id("familyConnections"),
    accept: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const row = await ctx.db.get(args.connectionId);
    if (!row || row.memberUserId !== user._id) {
      throw new Error("That family request is not for your account.");
    }
    if (row.status !== "pending") {
      throw new Error("This family request was already answered.");
    }
    const now = Date.now();
    const status = args.accept ? "accepted" : "declined";
    await ctx.db.patch(row._id, { status, respondedAt: now });
    const relationLabel = familyRelationLabel(row.relation);
    await notifyUser(ctx, row.requesterUserId, {
      title: args.accept ? "Family connection accepted" : "Family connection declined",
      body: args.accept
        ? `${row.memberName} accepted your ${relationLabel} request. You are now connected in the family tree. Send an information request to see their bills and reports.`
        : `${row.memberName} declined your ${relationLabel} family request.`,
      kind: "system",
      link: FAMILY_LINK,
    });
    await audit(ctx, {
      actor: user,
      action: args.accept ? "family.request_accepted" : "family.request_declined",
      entityType: "familyConnections",
      entityId: String(row._id),
      detail: `${row.memberName} ${status} the ${relationLabel} family request from ${row.requesterName}.`,
    });
    return { ok: true, status };
  },
});

/** Removes a pending request or an accepted family link (either side can do it). */
export const removeFamilyConnection = mutation({
  args: { connectionId: v.id("familyConnections") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const row = await ctx.db.get(args.connectionId);
    if (!row || (row.requesterUserId !== user._id && row.memberUserId !== user._id)) {
      throw new Error("That family connection is not yours.");
    }
    await ctx.db.delete(row._id);
    const otherUserId =
      row.requesterUserId === user._id ? row.memberUserId : row.requesterUserId;

    // Removing the family link also cancels every information request or grant
    // between the two accounts, in both directions.
    const forward = await ctx.db
      .query("familyInfoRequests")
      .withIndex("by_pair", (q) =>
        q.eq("requesterUserId", user._id).eq("targetUserId", otherUserId),
      )
      .collect();
    const backward = await ctx.db
      .query("familyInfoRequests")
      .withIndex("by_pair", (q) =>
        q.eq("requesterUserId", otherUserId).eq("targetUserId", user._id),
      )
      .collect();
    for (const infoRow of [...forward, ...backward]) {
      await ctx.db.delete(infoRow._id);
    }

    if (row.status === "accepted") {
      await notifyUser(ctx, otherUserId, {
        title: "Family connection removed",
        body: `${user.name ?? "A connected family member"} removed the family link. Shared bills and reports are no longer visible.`,
        kind: "system",
        link: FAMILY_LINK,
      });
    }
    await audit(ctx, {
      actor: user,
      action: row.status === "accepted" ? "family.link_removed" : "family.request_cancelled",
      entityType: "familyConnections",
      entityId: String(row._id),
      detail: `${user.name ?? "A user"} removed the family link with ${row.requesterUserId === user._id ? row.memberName : row.requesterName}.`,
    });
    return { ok: true };
  },
});

/**
 * Ask a family tree member for permission to see their bills and reports.
 * Works for direct links and automatic grandparent/grandchild links.
 */
export const requestInfoAccess = mutation({
  args: { targetUserId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (args.targetUserId === user._id) {
      throw new Error("You cannot request access to your own information.");
    }
    const targetUser = await ctx.db.get(args.targetUserId);
    if (!targetUser) throw new Error("That account was not found.");

    const network = await buildFamilyNetwork(ctx, user._id);
    const node = network.nodes.find(
      (item) => item.userId === args.targetUserId && !item.isMe,
    );
    if (!node) {
      throw new Error(
        "Information requests are only for family members in your family tree.",
      );
    }

    const existingRows = await ctx.db
      .query("familyInfoRequests")
      .withIndex("by_pair", (q) =>
        q.eq("requesterUserId", user._id).eq("targetUserId", args.targetUserId),
      )
      .collect();
    const existing = existingRows[0];
    if (existing?.status === "accepted") {
      throw new Error("You already have access to this person's information.");
    }
    if (existing?.status === "pending") {
      throw new Error(
        "Your information request is already waiting for this person to accept.",
      );
    }

    const requesterName =
      user.name ?? network.me.name ?? "LifeLink user";
    const requesterLifeLinkId =
      network.me.lifeLinkId ??
      (await lifeLinkIdForUser(ctx, user._id)) ??
      "";
    if (!requesterLifeLinkId) {
      throw new Error("Your account has no LifeLink ID yet. Open your dashboard once to get it.");
    }
    // node.relationValue is how the target relates to me. The info request
    // stores the reverse: how I relate to the target (for payment labels).
    const myRelation = inverseRelation(
      node.relationValue,
      await genderOfUser(ctx, user._id),
    ).value;
    const now = Date.now();
    let requestId: Id<"familyInfoRequests">;
    if (existing) {
      await ctx.db.patch(existing._id, {
        requesterName,
        requesterLifeLinkId,
        targetName: node.name,
        targetLifeLinkId: node.lifeLinkId,
        relation: myRelation,
        status: "pending",
        createdAt: now,
        respondedAt: undefined,
      });
      requestId = existing._id;
    } else {
      requestId = await ctx.db.insert("familyInfoRequests", {
        requesterUserId: user._id,
        requesterName,
        requesterLifeLinkId,
        targetUserId: args.targetUserId,
        targetName: node.name,
        targetLifeLinkId: node.lifeLinkId,
        relation: myRelation,
        status: "pending",
        createdAt: now,
      });
    }

    await notifyUser(ctx, args.targetUserId, {
      title: "Information access request",
      body: `${requesterName} (${requesterLifeLinkId}) asked to see your hospital bills and reports. Open Family & bills to accept or decline. Your information stays private until you accept.`,
      kind: "system",
      link: FAMILY_LINK,
    });
    await audit(ctx, {
      actor: user,
      action: "family_info.request_sent",
      entityType: "familyInfoRequests",
      entityId: String(requestId),
      detail: `${requesterName} requested information access from ${node.name} (${node.lifeLinkId}).`,
    });
    return { requestId, status: "pending", targetName: node.name };
  },
});

/** Owner accepts or declines an information request (private account style). */
export const respondInfoAccess = mutation({
  args: {
    requestId: v.id("familyInfoRequests"),
    accept: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const row = await ctx.db.get(args.requestId);
    if (!row || row.targetUserId !== user._id) {
      throw new Error("That information request is not for your account.");
    }
    if (row.status !== "pending") {
      throw new Error("This information request was already answered.");
    }
    const now = Date.now();
    const status = args.accept ? "accepted" : "declined";
    await ctx.db.patch(row._id, { status, respondedAt: now });
    await notifyUser(ctx, row.requesterUserId, {
      title: args.accept
        ? "Information access accepted"
        : "Information access declined",
      body: args.accept
        ? `${row.targetName} accepted your request. You can now see their hospital bills and reports in Family & bills.`
        : `${row.targetName} declined your request to see their hospital bills and reports.`,
      kind: "system",
      link: FAMILY_LINK,
    });
    await audit(ctx, {
      actor: user,
      action: args.accept
        ? "family_info.request_accepted"
        : "family_info.request_declined",
      entityType: "familyInfoRequests",
      entityId: String(row._id),
      detail: `${row.targetName} ${status} ${row.requesterName}'s information request.`,
    });
    return { ok: true, status };
  },
});

/** Cancels a pending request or stops an accepted information grant. */
export const removeInfoAccess = mutation({
  args: { requestId: v.id("familyInfoRequests") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const row = await ctx.db.get(args.requestId);
    if (!row || (row.requesterUserId !== user._id && row.targetUserId !== user._id)) {
      throw new Error("That information request is not yours.");
    }
    await ctx.db.delete(row._id);
    if (row.status === "accepted") {
      const otherUserId =
        row.requesterUserId === user._id ? row.targetUserId : row.requesterUserId;
      await notifyUser(ctx, otherUserId, {
        title: "Information access removed",
        body:
          row.requesterUserId === user._id
            ? `${row.requesterName} is no longer viewing your hospital information.`
            : `${row.targetName} stopped sharing their hospital bills and reports with you.`,
        kind: "system",
        link: FAMILY_LINK,
      });
    }
    await audit(ctx, {
      actor: user,
      action: row.status === "accepted" ? "family_info.access_removed" : "family_info.request_cancelled",
      entityType: "familyInfoRequests",
      entityId: String(row._id),
      detail: `${user.name ?? "A user"} removed the information request between ${row.requesterName} and ${row.targetName}.`,
    });
    return { ok: true };
  },
});

/* ------------------------------------------------------------------ *
 * Shared bills (own or accepted information request)
 * ------------------------------------------------------------------ */

export const sharedBills = query({
  args: { memberUserId: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const targetUserId = args.memberUserId ?? user._id;
    const access = await resolveSharedAccess(ctx, user._id, targetUserId);
    const targetUser = await ctx.db.get(targetUserId);
    const targetProfile = await donorProfileForUser(ctx, targetUserId);
    const targetName = targetProfile?.fullName ?? targetUser?.name ?? "LifeLink user";
    const targetLifeLinkId =
      (await lifeLinkIdForUser(ctx, targetUserId)) ?? targetProfile?.donorId ?? null;

    const bills: Doc<"hospitalBills">[] = targetProfile
      ? await ctx.db
          .query("hospitalBills")
          .withIndex("by_donor_id", (q) => q.eq("donorId", targetProfile.donorId))
          .collect()
      : [];
    const orgNames = new Map<string, string>();
    const out = [];
    for (const bill of bills.sort((a, b) => b.createdAt - a.createdAt)) {
      const payments = await paymentsForBill(ctx, bill._id);
      const summary = paymentSummary(payments, bill.total);
      out.push({
        _id: bill._id,
        billNumber: bill.billNumber,
        donorId: bill.donorId,
        patientName: bill.patientName,
        hospitalName: await organizationName(ctx, bill.organizationId, orgNames),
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
        editedAt: bill.editedAt ?? null,
        ...summary,
        canPay: summary.remaining > 0.005,
        payments: payments.map(paymentView),
      });
    }

    return {
      target: {
        userId: targetUserId,
        name: targetName,
        lifeLinkId: targetLifeLinkId,
        donorId: targetProfile?.donorId ?? null,
      },
      access,
      bills: out,
    };
  },
});

/**
 * Donor or accepted family viewer pays a bill. This is LifeLink Pay only:
 * it is recorded inside LifeLink and is not a bank transfer.
 */
export const payBillLifeLink = mutation({
  args: {
    billId: v.id("hospitalBills"),
    amount: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const bill = await ctx.db.get(args.billId);
    if (!bill) throw new Error("That bill was not found.");
    const access = await requireBillAccess(ctx, bill, user._id);
    if (!Number.isFinite(args.amount) || args.amount <= 0) {
      throw new Error("Enter an amount greater than 0.");
    }
    const requested = round2(args.amount);
    const payments = await paymentsForBill(ctx, bill._id);
    const before = paymentSummary(payments, bill.total);
    if (before.remaining <= 0.005) {
      throw new Error("This bill is already fully paid.");
    }
    if (requested > before.remaining + 0.005) {
      throw new Error(`You can pay at most ₹${before.remaining.toLocaleString("en-IN")}.`);
    }
    const amount = round2(Math.min(requested, before.remaining));
    const now = Date.now();
    const paymentId = await ctx.db.insert("hospitalBillPayments", {
      organizationId: bill.organizationId,
      billId: bill._id,
      donorId: bill.donorId,
      amount,
      method: "lifelink",
      paidByUserId: user._id,
      paidByName: user.name ?? "LifeLink user",
      payerRelation: access.isOwner ? undefined : (access.relation ?? undefined),
      note: access.isOwner
        ? "Paid via LifeLink Pay"
        : `Paid via LifeLink Pay by connected family (${access.relationLabel ?? "family"})`,
      createdAt: now,
    });
    const summary = summarizeAmounts(bill.total, before.paidTotal + amount);
    const amountText = `₹${amount.toLocaleString("en-IN")}`;
    const remainingText =
      summary.remaining > 0.005
        ? `Remaining to pay: ₹${summary.remaining.toLocaleString("en-IN")}.`
        : "The bill is now fully paid.";

    const ownerId = await billOwnerUserId(ctx, bill);
    if (ownerId && ownerId !== user._id) {
      await notifyUser(ctx, ownerId, {
        title: "Family paid your hospital bill",
        body: `${user.name ?? "Your family member"} paid ${amountText} via LifeLink Pay for bill ${bill.billNumber}. ${remainingText}`,
        kind: "system",
        link: FAMILY_LINK,
      });
    }
    await notifyOrganization(ctx, bill.organizationId, {
      title: "Bill payment received via LifeLink Pay",
      body: `${user.name ?? "A LifeLink user"} paid ${amountText} via LifeLink Pay for bill ${bill.billNumber} (donor ${bill.donorId}). ${remainingText}`,
      kind: "system",
      link: "/hospital/admin",
    });
    await audit(ctx, {
      actor: user,
      action: "bill.payment_lifelink",
      entityType: "hospitalBills",
      entityId: bill.billNumber,
      detail: `${user.name ?? "A LifeLink user"} paid ${amountText} via LifeLink Pay for bill ${bill.billNumber} (donor ${bill.donorId}). ${remainingText}`,
      organizationId: bill.organizationId,
    });
    return { paymentId, ...summary };
  },
});

/* ------------------------------------------------------------------ *
 * Shared reports (admissions, hospital documents, medical records)
 * ------------------------------------------------------------------ */

export const sharedReports = query({
  args: { memberUserId: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const targetUserId = args.memberUserId ?? user._id;
    const access = await resolveSharedAccess(ctx, user._id, targetUserId);
    const targetUser = await ctx.db.get(targetUserId);
    const targetProfile = await donorProfileForUser(ctx, targetUserId);
    const targetName = targetProfile?.fullName ?? targetUser?.name ?? "LifeLink user";
    const targetLifeLinkId =
      (await lifeLinkIdForUser(ctx, targetUserId)) ?? targetProfile?.donorId ?? null;
    const orgNames = new Map<string, string>();

    const admissions = await ctx.db
      .query("patientAdmissions")
      .withIndex("by_donor_user", (q) => q.eq("donorUserId", targetUserId))
      .collect();
    const admissionRows = [];
    for (const row of admissions.sort((a, b) => b.admittedAt - a.admittedAt)) {
      admissionRows.push({
        _id: row._id,
        hospitalName: await organizationName(ctx, row.organizationId, orgNames),
        roomNumber: row.roomNumber,
        ward: row.ward ?? null,
        disease: row.disease,
        doctorName: row.doctorName ?? null,
        status: row.status,
        outcome: row.outcome ?? null,
        admittedAt: row.admittedAt,
        dischargedAt: row.dischargedAt ?? null,
        dischargeNotes: row.dischargeNotes ?? null,
      });
    }

    const docs = await ctx.db
      .query("hospitalPatientDocuments")
      .withIndex("by_donor_user", (q) => q.eq("donorUserId", targetUserId))
      .collect();
    const documents = [];
    for (const row of docs.sort((a, b) => b.createdAt - a.createdAt)) {
      documents.push({
        _id: row._id,
        hospitalName: await organizationName(ctx, row.organizationId, orgNames),
        kind: row.kind,
        fileName: row.fileName,
        contentType: row.contentType,
        url: await ctx.storage.getUrl(row.storageId),
        createdAt: row.createdAt,
      });
    }

    const records = await ctx.db
      .query("documentMetadata")
      .withIndex("by_donor", (q) => q.eq("donorUserId", targetUserId))
      .collect();
    const medicalRecords = [];
    for (const row of records
      .filter((doc) => doc.purpose === "donor_medical_record")
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))) {
      const uploader = row.uploadedByUserId ? await ctx.db.get(row.uploadedByUserId) : null;
      const uploaderOrg = uploader?.organizationId
        ? await ctx.db.get(uploader.organizationId)
        : null;
      const scanStatus = row.scanStatus ?? "pending";
      medicalRecords.push({
        _id: row._id,
        fileName: row.fileName,
        contentType: row.contentType,
        documentKind: row.documentKind ?? "other_medical",
        documentDate: row.expiryDate ?? null,
        hospitalName: uploaderOrg?.name ?? "LifeLink hospital",
        uploadedAt: row.createdAt ?? 0,
        scanStatus,
        url: scanStatus === "clean" ? await ctx.storage.getUrl(row.storageId) : null,
      });
    }

    return {
      target: {
        userId: targetUserId,
        name: targetName,
        lifeLinkId: targetLifeLinkId,
        donorId: targetProfile?.donorId ?? null,
      },
      access,
      admissions: admissionRows,
      documents,
      medicalRecords,
    };
  },
});
