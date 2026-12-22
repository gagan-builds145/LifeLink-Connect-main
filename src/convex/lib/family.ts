import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { round2 } from "../../lib/payroll";
import { familyRelationLabel, relationLabelForValue } from "../../lib/family";

type Ctx = QueryCtx | MutationCtx;
export type FamilyGender = "male" | "female" | null;

export async function donorProfileForUser(ctx: Ctx, userId: Id<"users">) {
  return await ctx.db
    .query("donorProfiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
}

export async function lifeLinkIdForUser(
  ctx: Ctx,
  userId: Id<"users">,
): Promise<string | null> {
  const entry = await ctx.db
    .query("lifeLinkIds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
  if (entry) return entry.lifeLinkId;
  const donor = await donorProfileForUser(ctx, userId);
  return donor?.donorId ?? null;
}

/** Finds an account by member ID or by any LifeLink ID. */
export async function resolveAccountByLifeLinkId(ctx: Ctx, raw: string) {
  const id = raw.trim().toUpperCase();
  if (!id) return null;
  const donor = await ctx.db
    .query("donorProfiles")
    .withIndex("by_donor_id", (q) => q.eq("donorId", id))
    .first();
  if (donor) {
    const user = await ctx.db.get(donor.userId);
    return {
      userId: donor.userId,
      name: donor.fullName || user?.name || "LifeLink user",
      donorId: donor.donorId,
      lifeLinkId: (await lifeLinkIdForUser(ctx, donor.userId)) ?? donor.donorId,
      donorProfile: donor,
    };
  }
  const entry = await ctx.db
    .query("lifeLinkIds")
    .withIndex("by_life_link_id", (q) => q.eq("lifeLinkId", id))
    .first();
  if (!entry) return null;
  const user = await ctx.db.get(entry.userId);
  if (!user) return null;
  const profile = await donorProfileForUser(ctx, entry.userId);
  return {
    userId: entry.userId,
    name: user.name ?? profile?.fullName ?? "LifeLink user",
    donorId: profile?.donorId ?? null,
    lifeLinkId: entry.lifeLinkId,
    donorProfile: profile ?? null,
  };
}

export async function familyLinksForUser(ctx: Ctx, userId: Id<"users">) {
  const outgoing = await ctx.db
    .query("familyConnections")
    .withIndex("by_requester", (q) => q.eq("requesterUserId", userId))
    .collect();
  const incoming = await ctx.db
    .query("familyConnections")
    .withIndex("by_member", (q) => q.eq("memberUserId", userId))
    .collect();
  return { outgoing, incoming };
}

/** Accepted family link between two accounts, in either direction. */
export async function familyLinkBetween(
  ctx: Ctx,
  a: Id<"users">,
  b: Id<"users">,
) {
  if (a === b) return null;
  const forward = await ctx.db
    .query("familyConnections")
    .withIndex("by_requester", (q) => q.eq("requesterUserId", a))
    .collect();
  const hit = forward.find((row) => row.memberUserId === b && row.status === "accepted");
  if (hit) return hit;
  const backward = await ctx.db
    .query("familyConnections")
    .withIndex("by_requester", (q) => q.eq("requesterUserId", b))
    .collect();
  return backward.find((row) => row.memberUserId === a && row.status === "accepted") ?? null;
}

/** Every account directly connected to this one by an accepted family link. */
export async function connectedFamilyUsers(ctx: Ctx, userId: Id<"users">) {
  const { outgoing, incoming } = await familyLinksForUser(ctx, userId);
  const out: Array<{ userId: Id<"users">; relation: string; name: string }> = [];
  const seen = new Set<string>();
  for (const row of outgoing) {
    if (row.status !== "accepted" || seen.has(String(row.memberUserId))) continue;
    seen.add(String(row.memberUserId));
    out.push({ userId: row.memberUserId, relation: row.relation, name: row.memberName });
  }
  for (const row of incoming) {
    if (row.status !== "accepted" || seen.has(String(row.requesterUserId))) continue;
    seen.add(String(row.requesterUserId));
    out.push({ userId: row.requesterUserId, relation: row.relation, name: row.requesterName });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Gender and relation wording
 * ------------------------------------------------------------------ */

export async function genderOfUser(
  ctx: Ctx,
  userId: Id<"users">,
): Promise<FamilyGender> {
  const donor = await donorProfileForUser(ctx, userId);
  const raw = (donor?.gender ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (raw.startsWith("f")) return "female";
  if (raw.startsWith("m")) return "male";
  return null;
}

type RelationWording = { value: string; label: string };

function childWording(gender: FamilyGender): RelationWording {
  if (gender === "male") return { value: "son", label: "Son" };
  if (gender === "female") return { value: "daughter", label: "Daughter" };
  return { value: "child", label: "Child" };
}

function parentWording(gender: FamilyGender): RelationWording {
  if (gender === "male") return { value: "father", label: "Father" };
  if (gender === "female") return { value: "mother", label: "Mother" };
  return { value: "parent", label: "Parent" };
}

function grandchildWording(gender: FamilyGender): RelationWording {
  if (gender === "male") return { value: "grandson", label: "Grandson" };
  if (gender === "female") return { value: "granddaughter", label: "Granddaughter" };
  return { value: "grandchild", label: "Grandchild" };
}

function grandparentWording(gender: FamilyGender): RelationWording {
  if (gender === "male") return { value: "grandfather", label: "Grandfather" };
  if (gender === "female") return { value: "grandmother", label: "Grandmother" };
  return { value: "grandparent", label: "Grandparent" };
}

/**
 * If the other person added me as their `relation`, what are they to me?
 * Example: they added me as their mother -> they are my son/daughter.
 */
export function inverseRelation(
  relation: string,
  otherGender: FamilyGender,
): RelationWording {
  switch (relation) {
    case "husband":
      return { value: "wife", label: "Wife" };
    case "wife":
      return { value: "husband", label: "Husband" };
    case "mother":
    case "father":
      return childWording(otherGender);
    case "son":
    case "daughter":
      return parentWording(otherGender);
    case "grandfather":
    case "grandmother":
      return grandchildWording(otherGender);
    case "grandson":
    case "granddaughter":
      return grandparentWording(otherGender);
    case "brother":
    case "sister": {
      if (otherGender === "male") return { value: "brother", label: "Brother" };
      if (otherGender === "female") return { value: "sister", label: "Sister" };
      return { value: "sibling", label: "Sibling" };
    }
    case "guardian":
      return { value: "ward", label: "Ward" };
    case "other":
      return { value: "relative", label: "Family member" };
    default:
      return { value: relation, label: familyRelationLabel(relation) };
  }
}

/** -2 grandparent, -1 parent, 0 same generation, +1 child, +2 grandchild. */
export function generationOfRelation(value: string): number {
  switch (value) {
    case "mother":
    case "father":
    case "parent":
      return -1;
    case "son":
    case "daughter":
    case "child":
      return 1;
    case "grandfather":
    case "grandmother":
    case "grandparent":
      return -2;
    case "grandson":
    case "granddaughter":
    case "grandchild":
      return 2;
    default:
      return 0;
  }
}

/* ------------------------------------------------------------------ *
 * Private information requests (Instagram-style private account)
 * ------------------------------------------------------------------ */

export async function infoRequestsForUser(ctx: Ctx, userId: Id<"users">) {
  const outgoing = await ctx.db
    .query("familyInfoRequests")
    .withIndex("by_requester", (q) => q.eq("requesterUserId", userId))
    .collect();
  const incoming = await ctx.db
    .query("familyInfoRequests")
    .withIndex("by_target", (q) => q.eq("targetUserId", userId))
    .collect();
  return { outgoing, incoming };
}

/**
 * Accepted information grant that lets the viewer see the owner's bills and
 * reports. The viewer must still be in the owner's family tree (directly or
 * through automatic grandparent links); disconnecting the family link ends the
 * access even if an old accepted request row is still stored.
 */
export async function infoAccessGrant(
  ctx: Ctx,
  viewerUserId: Id<"users">,
  ownerUserId: Id<"users">,
) {
  if (viewerUserId === ownerUserId) return null;
  const rows = await ctx.db
    .query("familyInfoRequests")
    .withIndex("by_pair", (q) =>
      q.eq("requesterUserId", viewerUserId).eq("targetUserId", ownerUserId),
    )
    .collect();
  const grant = rows.find((row) => row.status === "accepted") ?? null;
  if (!grant) return null;
  const tree = await buildFamilyNetwork(ctx, viewerUserId);
  if (!tree.nodes.some((node) => node.userId === ownerUserId && !node.isMe)) {
    return null;
  }
  return grant;
}

/** Accounts allowed to see this owner's bills and reports (accepted requests). */
export async function infoAccessViewersForUser(
  ctx: Ctx,
  ownerUserId: Id<"users">,
) {
  const rows = await ctx.db
    .query("familyInfoRequests")
    .withIndex("by_target", (q) => q.eq("targetUserId", ownerUserId))
    .collect();
  const tree = await buildFamilyNetwork(ctx, ownerUserId);
  const treeMemberIds = new Set(
    tree.nodes.filter((node) => !node.isMe).map((node) => String(node.userId)),
  );
  const seen = new Set<string>();
  const out: Array<{
    userId: Id<"users">;
    name: string;
    relation: string | null;
    requestId: Id<"familyInfoRequests">;
  }> = [];
  for (const row of rows) {
    if (row.status !== "accepted") continue;
    const key = String(row.requesterUserId);
    if (seen.has(key) || !treeMemberIds.has(key)) continue;
    seen.add(key);
    out.push({
      userId: row.requesterUserId,
      name: row.requesterName,
      relation: row.relation ?? null,
      requestId: row._id,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Family tree with automatic grandparent <-> grandchild links
 * ------------------------------------------------------------------ */

export type FamilyTreeNode = {
  userId: Id<"users">;
  name: string;
  lifeLinkId: string;
  /** Relation of this person to me (for example, "mother" = she is my mother). */
  relationValue: string;
  relationLabel: string;
  /** -2 grandparent, -1 parent, 0 same generation, +1 child, +2 grandchild. */
  tier: number;
  /** True when linked automatically through parents (not a direct link). */
  auto: boolean;
  isMe?: boolean;
  directConnectionId?: Id<"familyConnections"> | null;
  direction?: "outgoing" | "incoming" | null;
  infoAccess?: "granted" | "pending" | "none";
  infoRequestId?: Id<"familyInfoRequests"> | null;
  pendingInfoRequestId?: Id<"familyInfoRequests"> | null;
  incomingRequestId?: Id<"familyInfoRequests"> | null;
};

export type FamilyTreeEdge = {
  from: Id<"users">;
  to: Id<"users">;
  kind: "direct" | "auto";
  label: string;
};

type DirectRow = {
  row: Doc<"familyConnections">;
  otherUserId: Id<"users">;
  outgoing: boolean;
};

type ParentEdge = {
  parentUserId: Id<"users">;
  childUserId: Id<"users">;
  parentGender: FamilyGender;
};

function pairKey(a: Id<"users"> | string, b: Id<"users"> | string) {
  return [String(a), String(b)].sort().join("|");
}

/**
 * Builds the family tree around `meId`.
 *
 * Direct accepted links show as solid edges. If a grandparent is linked to a
 * parent and that parent is linked to a child, the grandparent and grandchild
 * are added automatically as a dashed edge. Automatic links let both sides ask
 * for information, but they never show private bills or reports without an
 * accepted information request.
 */
export async function buildFamilyNetwork(ctx: Ctx, meId: Id<"users">) {
  const meUser = await ctx.db.get(meId);
  const meProfile = await donorProfileForUser(ctx, meId);
  const meLifeLinkId =
    (await lifeLinkIdForUser(ctx, meId)) ?? meProfile?.donorId ?? null;
  const meName = meProfile?.fullName ?? meUser?.name ?? "LifeLink user";

  const { outgoing, incoming } = await familyLinksForUser(ctx, meId);
  const directRows: DirectRow[] = [];
  const seenDirect = new Set<string>();
  for (const row of outgoing) {
    if (row.status !== "accepted") continue;
    const key = String(row.memberUserId);
    if (seenDirect.has(key)) continue;
    seenDirect.add(key);
    directRows.push({ row, otherUserId: row.memberUserId, outgoing: true });
  }
  for (const row of incoming) {
    if (row.status !== "accepted") continue;
    const key = String(row.requesterUserId);
    if (seenDirect.has(key)) continue;
    seenDirect.add(key);
    directRows.push({ row, otherUserId: row.requesterUserId, outgoing: false });
  }

  // Load accepted links of each direct family member to find parent chains.
  const allRowsById = new Map<string, Doc<"familyConnections">>();
  for (const item of directRows) allRowsById.set(String(item.row._id), item.row);
  for (const item of directRows) {
    const links = await familyLinksForUser(ctx, item.otherUserId);
    for (const row of [...links.outgoing, ...links.incoming]) {
      if (row.status === "accepted") allRowsById.set(String(row._id), row);
    }
  }

  // Everyone mentioned by an accepted link, with names and IDs from the rows.
  const people = new Map<
    string,
    { userId: Id<"users">; name: string; lifeLinkId: string }
  >();
  const addPerson = (
    userId: Id<"users">,
    name: string,
    lifeLinkId: string,
  ) => {
    const key = String(userId);
    if (!people.has(key)) people.set(key, { userId, name, lifeLinkId });
  };
  addPerson(meId, meName, meLifeLinkId ?? "");
  for (const item of directRows) {
    const { row, outgoing: isOutgoing } = item;
    if (isOutgoing) {
      addPerson(row.memberUserId, row.memberName, row.memberLifeLinkId);
    } else {
      addPerson(row.requesterUserId, row.requesterName, row.requesterLifeLinkId);
    }
  }
  for (const row of allRowsById.values()) {
    addPerson(row.requesterUserId, row.requesterName, row.requesterLifeLinkId);
    addPerson(row.memberUserId, row.memberName, row.memberLifeLinkId);
  }

  const genderCache = new Map<string, FamilyGender>();
  const ensureGender = async (userId: Id<"users">): Promise<FamilyGender> => {
    const key = String(userId);
    if (genderCache.has(key)) return genderCache.get(key) ?? null;
    const gender = await genderOfUser(ctx, userId);
    genderCache.set(key, gender);
    return gender;
  };

  const nodes = new Map<string, FamilyTreeNode>();
  nodes.set(String(meId), {
    userId: meId,
    name: meName,
    lifeLinkId: meLifeLinkId ?? "—",
    relationValue: "self",
    relationLabel: "You",
    tier: 0,
    auto: false,
    isMe: true,
    directConnectionId: null,
    direction: null,
  });

  const directNodes = new Map<string, FamilyTreeNode>();
  for (const item of directRows) {
    const { row, otherUserId, outgoing: isOutgoing } = item;
    const person = people.get(String(otherUserId));
    let wording: RelationWording;
    if (isOutgoing) {
      wording = {
        value: row.relation,
        label: familyRelationLabel(row.relation),
      };
    } else {
      // The other person added me as their `relation`. Invert with their gender.
      wording = inverseRelation(row.relation, await ensureGender(otherUserId));
    }
    const node: FamilyTreeNode = {
      userId: otherUserId,
      name: person?.name ?? "Family member",
      lifeLinkId: person?.lifeLinkId ?? "—",
      relationValue: wording.value,
      relationLabel: wording.label,
      tier: generationOfRelation(wording.value),
      auto: false,
      isMe: false,
      directConnectionId: row._id,
      direction: isOutgoing ? "outgoing" : "incoming",
    };
    nodes.set(String(otherUserId), node);
    directNodes.set(String(otherUserId), node);
  }

  // Parent-child edges from every accepted link in the two-hop network.
  const parentEdges: ParentEdge[] = [];
  for (const row of allRowsById.values()) {
    const relation = row.relation;
    if (relation === "mother" || relation === "father") {
      // Member is the requester's parent.
      parentEdges.push({
        parentUserId: row.memberUserId,
        childUserId: row.requesterUserId,
        parentGender: relation === "mother" ? "female" : "male",
      });
    } else if (relation === "son" || relation === "daughter") {
      // Member is the requester's child.
      parentEdges.push({
        parentUserId: row.requesterUserId,
        childUserId: row.memberUserId,
        parentGender: await ensureGender(row.requesterUserId),
      });
    }
  }
  const parentsOf = (userId: Id<"users">) =>
    parentEdges.filter((edge) => edge.childUserId === userId);
  const childrenOf = (userId: Id<"users">) =>
    parentEdges.filter((edge) => edge.parentUserId === userId);

  const directPairKeys = new Set<string>();
  for (const row of allRowsById.values()) {
    directPairKeys.add(pairKey(row.requesterUserId, row.memberUserId));
  }
  for (const item of directRows) {
    directPairKeys.add(pairKey(meId, item.otherUserId));
  }

  const edges: FamilyTreeEdge[] = [];
  const seenEdges = new Set<string>();
  const addEdge = (
    from: Id<"users">,
    to: Id<"users">,
    kind: "direct" | "auto",
    label: string,
  ) => {
    if (from === to) return;
    const key = `${pairKey(from, to)}:${kind}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    edges.push({ from, to, kind, label });
  };
  for (const node of directNodes.values()) {
    addEdge(meId, node.userId, "direct", node.relationLabel);
  }

  const addAutoNode = (
    userId: Id<"users">,
    wording: RelationWording,
    tier: number,
  ) => {
    if (nodes.has(String(userId))) return false;
    const person = people.get(String(userId));
    if (!person) return false;
    nodes.set(String(userId), {
      userId,
      name: person.name,
      lifeLinkId: person.lifeLinkId || "—",
      relationValue: wording.value,
      relationLabel: wording.label,
      tier,
      auto: true,
      isMe: false,
      directConnectionId: null,
      direction: null,
    });
    return true;
  };

  const myGender = await ensureGender(meId);

  // 1. I am the grandchild: my parent's parents become my grandparents.
  for (const parentEdge of parentsOf(meId)) {
    for (const grandEdge of parentsOf(parentEdge.parentUserId)) {
      const grandId = grandEdge.parentUserId;
      if (grandId === meId) continue;
      if (directPairKeys.has(pairKey(grandId, meId))) continue;
      const grandWording = grandparentWording(grandEdge.parentGender);
      const added = addAutoNode(grandId, grandWording, -2);
      if (!added && !nodes.has(String(grandId))) continue;
      const myWording = grandchildWording(myGender);
      addEdge(
        grandId,
        meId,
        "auto",
        `${grandWording.label} ↔ ${myWording.label}`,
      );
    }
  }

  // 2. I am the grandparent: my child's children become my grandchildren.
  for (const childEdge of childrenOf(meId)) {
    for (const grandEdge of childrenOf(childEdge.childUserId)) {
      const grandChildId = grandEdge.childUserId;
      if (grandChildId === meId) continue;
      if (directPairKeys.has(pairKey(grandChildId, meId))) continue;
      const childGender = await ensureGender(grandChildId);
      const grandChildWording = grandchildWording(childGender);
      const added = addAutoNode(grandChildId, grandChildWording, 2);
      if (!added && !nodes.has(String(grandChildId))) continue;
      const myWording = grandparentWording(myGender);
      addEdge(
        meId,
        grandChildId,
        "auto",
        `${myWording.label} ↔ ${grandChildWording.label}`,
      );
    }
  }

  // 3. I am the parent: my parents and my children become grandparent and
  //    grandchild, even if they never connected directly.
  for (const parentEdge of parentsOf(meId)) {
    const grandId = parentEdge.parentUserId;
    if (!nodes.has(String(grandId))) continue;
    for (const childEdge of childrenOf(meId)) {
      const childId = childEdge.childUserId;
      if (childId === grandId) continue;
      if (!nodes.has(String(childId))) continue;
      if (directPairKeys.has(pairKey(grandId, childId))) continue;
      const grandWording = grandparentWording(parentEdge.parentGender);
      const childGender = await ensureGender(childId);
      const grandChildWording = grandchildWording(childGender);
      addEdge(
        grandId,
        childId,
        "auto",
        `${grandWording.label} ↔ ${grandChildWording.label}`,
      );
    }
  }

  return {
    me: {
      userId: meId,
      name: meName,
      lifeLinkId: meLifeLinkId,
      donorId: meProfile?.donorId ?? null,
    },
    nodes: Array.from(nodes.values()),
    edges,
  };
}

/* ------------------------------------------------------------------ *
 * Bill payment helpers
 * ------------------------------------------------------------------ */

export async function paymentsForBill(ctx: Ctx, billId: Id<"hospitalBills">) {
  const rows = await ctx.db
    .query("hospitalBillPayments")
    .withIndex("by_bill", (q) => q.eq("billId", billId))
    .collect();
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export function summarizeAmounts(payable: number, paidTotalInput: number) {
  const paidTotal = round2(paidTotalInput);
  const remaining = round2(Math.max(0, payable - paidTotal));
  const overpaid = round2(Math.max(0, paidTotal - payable));
  // "paid" only when nothing is left. Editing the payable amount after a payment
  // raises remaining again, so a bill never shows "fully paid" while money is due.
  const status: "paid" | "partial" | "unpaid" =
    remaining > 0.005 ? (paidTotal > 0.005 ? "partial" : "unpaid") : "paid";
  return { paidTotal, remaining, overpaid, status };
}

export function paymentSummary(payments: Doc<"hospitalBillPayments">[], payable: number) {
  return summarizeAmounts(
    payable,
    payments.reduce((sum, row) => sum + row.amount, 0),
  );
}

export { relationLabelForValue };

export function paymentView(row: Doc<"hospitalBillPayments">) {
  return {
    _id: row._id,
    amount: row.amount,
    method: row.method,
    methodLabel: row.method === "cash" ? "Paid through cash" : "LifeLink Pay",
    paidByUserId: row.paidByUserId,
    paidByName: row.paidByName,
    payerRelation: row.payerRelation ?? null,
    payerRelationLabel: row.payerRelation
      ? relationLabelForValue(row.payerRelation)
      : null,
    note: row.note ?? null,
    createdAt: row.createdAt,
  };
}

export async function billOwnerUserId(
  ctx: Ctx,
  bill: Doc<"hospitalBills">,
): Promise<Id<"users"> | null> {
  if (bill.donorUserId) return bill.donorUserId;
  const donor = await ctx.db
    .query("donorProfiles")
    .withIndex("by_donor_id", (q) => q.eq("donorId", bill.donorId))
    .first();
  return donor?.userId ?? null;
}

/**
 * A donor can pay their own bill. A family member can pay only after the donor
 * accepted an information request from them (private-account rule).
 */
export async function requireBillAccess(
  ctx: Ctx,
  bill: Doc<"hospitalBills">,
  userId: Id<"users">,
) {
  const ownerId = await billOwnerUserId(ctx, bill);
  if (ownerId === userId) {
    return { isOwner: true, relation: null as string | null, relationLabel: null as string | null };
  }
  if (!ownerId) throw new Error("This bill is not linked to a LifeLink account.");
  const grant = await infoAccessGrant(ctx, userId, ownerId);
  if (!grant) {
    throw new Error(
      "This bill is private. Send an information request to this family member and wait for them to accept it.",
    );
  }
  return {
    isOwner: false,
    relation: grant.relation ?? null,
    relationLabel: grant.relation ? relationLabelForValue(grant.relation) : null,
  };
}
