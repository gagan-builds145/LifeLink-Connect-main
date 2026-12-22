import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import type { Id } from "../src/convex/_generated/dataModel";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./doctorCare.ts": () => import("../src/convex/doctorCare"),
  "./doctors.ts": () => import("../src/convex/doctors"),
  "./family.ts": () => import("../src/convex/family"),
  "./hospitalAdmin.ts": () => import("../src/convex/hospitalAdmin"),
  "./hospitalBeds.ts": () => import("../src/convex/hospitalBeds"),
  "./hospitalOps.ts": () => import("../src/convex/hospitalOps"),
  "./hospitalStaff.ts": () => import("../src/convex/hospitalStaff"),
  "./lib/family.ts": () => import("../src/convex/lib/family"),
  "./lib/hash.ts": () => import("../src/convex/lib/hash"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/hospitalAdmin.ts": () => import("../src/convex/lib/hospitalAdmin"),
  "./lib/messaging.ts": () => import("../src/convex/lib/messaging"),
  "./lib/sendEmail.ts": () => import("../src/convex/lib/sendEmail"),
  "./lib/staff.ts": () => import("../src/convex/lib/staff"),
  "./validators.ts": () => import("../src/convex/validators"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();

async function seedHospital(t: TestApp, name: string, orgId: string) {
  const organizationId = await t.run(async (ctx) =>
    ctx.db.insert("organizations", {
      orgId,
      type: "hospital",
      name,
      contactPerson: "Admin",
      phone: "+911234567890",
      email: `${orgId.toLowerCase()}@hospital.test`,
      address: "1 Hospital Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  const staffId = await t.run(async (ctx) =>
    ctx.db.insert("users", {
      name: `${name} admin`,
      email: `staff-${orgId.toLowerCase()}@hospital.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
  await t.run(async (ctx) => {
    await ctx.db.insert("hospitalAdminSessions", {
      organizationId,
      userId: staffId,
      expiresAt: Date.now() + 3_600_000,
      createdAt: Date.now(),
    });
  });
  return { organizationId, staffId };
}

async function seedAccount(
  t: TestApp,
  email: string,
  donorId: string,
  fullName: string,
  gender = "Female",
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      name: fullName,
      email,
      role: "community",
      roles: ["community"],
      phone: "+919876543210",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const donorProfileId = await ctx.db.insert("donorProfiles", {
      userId,
      donorId,
      fullName,
      bloodGroup: "O+",
      dateOfBirth: "1992-04-12",
      gender,
      phone: "+919876543210",
      email,
      address: "12 MG Road",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { userId, donorProfileId };
  });
}

async function userNotifications(t: TestApp, userId: Id<"users">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  );
}

describe("family tree, private info requests and shared bills", () => {
  test("family links need acceptance, and bills stay private until the info request is accepted", async () => {
    const t = convexTest(schema, modules);
    const { staffId } = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    const asha = await seedAccount(t, "asha@family.test", "LL-D-8001", "Asha Patient");
    const mother = await seedAccount(t, "mother@family.test", "LL-D-8002", "Meera Mother");
    const stranger = await seedAccount(t, "other@family.test", "LL-D-8003", "Other Person");

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.createBill, {
      donorId: "LL-D-8001",
      patientName: "Asha Patient",
      items: [{ service: "Room charge", quantity: 1, rate: 1000 }],
    });

    // Self link, unknown ID and duplicate family requests are blocked.
    await expect(
      t.withIdentity({ subject: asha.userId }).mutation(api.family.addFamilyMember, {
        lifeLinkId: "LL-D-8001",
        relation: "mother",
      }),
    ).rejects.toThrow(/cannot connect your own account/);
    await expect(
      t.withIdentity({ subject: asha.userId }).mutation(api.family.addFamilyMember, {
        lifeLinkId: "LL-D-9999",
        relation: "mother",
      }),
    ).rejects.toThrow(/No LifeLink account/);

    const request = await t
      .withIdentity({ subject: asha.userId })
      .mutation(api.family.addFamilyMember, { lifeLinkId: "LL-D-8002", relation: "mother" });
    expect(request.memberName).toBe("Meera Mother");

    await expect(
      t.withIdentity({ subject: asha.userId }).mutation(api.family.addFamilyMember, {
        lifeLinkId: "LL-D-8002",
        relation: "mother",
      }),
    ).rejects.toThrow(/already waiting/);

    // Before acceptance neither mother nor stranger can see Asha's bills or reports.
    await expect(
      t
        .withIdentity({ subject: mother.userId })
        .query(api.family.sharedBills, { memberUserId: asha.userId }),
    ).rejects.toThrow(/information request/);
    await expect(
      t
        .withIdentity({ subject: stranger.userId })
        .query(api.family.sharedReports, { memberUserId: asha.userId }),
    ).rejects.toThrow(/information request/);

    const motherFamily = await t
      .withIdentity({ subject: mother.userId })
      .query(api.family.myFamily, {});
    expect(motherFamily.incoming).toHaveLength(1);
    expect(motherFamily.incoming[0].relationLabel).toBe("Mother");

    // Only the invited account can answer.
    await expect(
      t.withIdentity({ subject: asha.userId }).mutation(api.family.respondFamilyRequest, {
        connectionId: request.connectionId,
        accept: true,
      }),
    ).rejects.toThrow(/not for your account/);

    await t.withIdentity({ subject: mother.userId }).mutation(api.family.respondFamilyRequest, {
      connectionId: request.connectionId,
      accept: true,
    });

    // The family tree now reverses the relation with each person's gender.
    const ashaAfterAccept = await t
      .withIdentity({ subject: asha.userId })
      .query(api.family.myFamily, {});
    expect(ashaAfterAccept.connected).toHaveLength(1);
    expect(ashaAfterAccept.connected[0].relationLabel).toBe("Mother");
    expect(ashaAfterAccept.tree.edges.some((edge) => edge.kind === "direct")).toBe(true);
    const motherAfterAccept = await t
      .withIdentity({ subject: mother.userId })
      .query(api.family.myFamily, {});
    expect(motherAfterAccept.connected[0].relationLabel).toBe("Daughter");

    // Connected family still cannot see bills or reports without an accepted info request.
    await expect(
      t
        .withIdentity({ subject: mother.userId })
        .query(api.family.sharedBills, { memberUserId: asha.userId }),
    ).rejects.toThrow(/information request/);
    await expect(
      t
        .withIdentity({ subject: mother.userId })
        .query(api.family.sharedReports, { memberUserId: asha.userId }),
    ).rejects.toThrow(/information request/);
    // The mother did not get a new-bill notification before she was allowed to see bills.
    const motherNotesBefore = await userNotifications(t, mother.userId);
    expect(motherNotesBefore.some((row) => row.title === "New hospital bill")).toBe(false);

    // Only family tree members can send info requests; strangers and self are blocked.
    await expect(
      t
        .withIdentity({ subject: stranger.userId })
        .mutation(api.family.requestInfoAccess, { targetUserId: asha.userId }),
    ).rejects.toThrow(/family tree/);
    await expect(
      t
        .withIdentity({ subject: asha.userId })
        .mutation(api.family.requestInfoAccess, { targetUserId: asha.userId }),
    ).rejects.toThrow(/own information/);

    const infoRequest = await t
      .withIdentity({ subject: mother.userId })
      .mutation(api.family.requestInfoAccess, { targetUserId: asha.userId });
    expect(infoRequest.status).toBe("pending");
    await expect(
      t
        .withIdentity({ subject: mother.userId })
        .mutation(api.family.requestInfoAccess, { targetUserId: asha.userId }),
    ).rejects.toThrow(/already waiting/);

    const ashaWithRequest = await t
      .withIdentity({ subject: asha.userId })
      .query(api.family.myFamily, {});
    expect(ashaWithRequest.infoRequests.incoming).toHaveLength(1);
    expect(ashaWithRequest.infoRequests.incoming[0].name).toBe("Meera Mother");
    expect(ashaWithRequest.infoRequests.incoming[0].relationLabel).toBe("Mother");
    expect(ashaWithRequest.connected[0].incomingRequestId).toBe(infoRequest.requestId);

    // Only the owner can accept or decline their info request.
    await expect(
      t.withIdentity({ subject: mother.userId }).mutation(api.family.respondInfoAccess, {
        requestId: infoRequest.requestId,
        accept: true,
      }),
    ).rejects.toThrow(/not for your account/);

    await t.withIdentity({ subject: asha.userId }).mutation(api.family.respondInfoAccess, {
      requestId: infoRequest.requestId,
      accept: true,
    });

    // Now the mother can see Asha's bills and reports.
    const bills = await t
      .withIdentity({ subject: mother.userId })
      .query(api.family.sharedBills, { memberUserId: asha.userId });
    expect(bills.bills).toHaveLength(1);
    expect(bills.bills[0].total).toBe(1000);
    expect(bills.bills[0].remaining).toBe(1000);
    expect(bills.bills[0].status).toBe("unpaid");
    expect(bills.access.isOwner).toBe(false);
    expect(bills.access.relationLabel).toBe("Mother");

    const reports = await t
      .withIdentity({ subject: mother.userId })
      .query(api.family.sharedReports, { memberUserId: asha.userId });
    expect(reports.admissions).toEqual([]);
    expect(reports.target.donorId).toBe("LL-D-8001");

    const motherWithGrant = await t
      .withIdentity({ subject: mother.userId })
      .query(api.family.myFamily, {});
    expect(motherWithGrant.infoRequests.sharedWithMe).toHaveLength(1);
    expect(motherWithGrant.connected[0].infoAccess).toBe("granted");
    const ashaWithGrant = await t
      .withIdentity({ subject: asha.userId })
      .query(api.family.myFamily, {});
    expect(ashaWithGrant.infoRequests.sharedByMe).toHaveLength(1);

    // Privacy is one-way like Instagram: Asha still cannot see her mother's info
    // until her mother accepts an info request from Asha.
    await expect(
      t
        .withIdentity({ subject: asha.userId })
        .query(api.family.sharedBills, { memberUserId: mother.userId }),
    ).rejects.toThrow(/information request/);

    // The owner can stop sharing, and the viewer can ask again.
    await t.withIdentity({ subject: asha.userId }).mutation(api.family.removeInfoAccess, {
      requestId: infoRequest.requestId,
    });
    await expect(
      t
        .withIdentity({ subject: mother.userId })
        .query(api.family.sharedBills, { memberUserId: asha.userId }),
    ).rejects.toThrow(/information request/);

    const again = await t
      .withIdentity({ subject: mother.userId })
      .mutation(api.family.requestInfoAccess, { targetUserId: asha.userId });
    await t.withIdentity({ subject: asha.userId }).mutation(api.family.respondInfoAccess, {
      requestId: again.requestId,
      accept: true,
    });
    const billsAgain = await t
      .withIdentity({ subject: mother.userId })
      .query(api.family.sharedBills, { memberUserId: asha.userId });
    expect(billsAgain.bills).toHaveLength(1);

    // Removing the family link removes both the tree node and the info access.
    await t.withIdentity({ subject: asha.userId }).mutation(api.family.removeFamilyConnection, {
      connectionId: request.connectionId,
    });
    await expect(
      t
        .withIdentity({ subject: mother.userId })
        .query(api.family.sharedBills, { memberUserId: asha.userId }),
    ).rejects.toThrow(/information request/);
    const ashaAfterRemove = await t
      .withIdentity({ subject: asha.userId })
      .query(api.family.myFamily, {});
    expect(ashaAfterRemove.connected).toHaveLength(0);
    expect(ashaAfterRemove.infoRequests.sharedByMe).toHaveLength(0);
  });

  test("grandparents and grandchildren connect automatically through the parent in the family tree", async () => {
    const t = convexTest(schema, modules);
    const { staffId } = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    const grandpa = await seedAccount(t, "grandpa@tree.test", "LL-D-8201", "Ravi Grandfather", "Male");
    const parent = await seedAccount(t, "parent@tree.test", "LL-D-8202", "Meera Parent", "Female");
    const child = await seedAccount(t, "child@tree.test", "LL-D-8203", "Aarav Child", "Male");
    const stranger = await seedAccount(t, "stranger@tree.test", "LL-D-8204", "Other Person", "Male");

    // Grandpa adds Meera as his daughter. Meera adds Aarav as her son.
    const grandpaLink = await t
      .withIdentity({ subject: grandpa.userId })
      .mutation(api.family.addFamilyMember, { lifeLinkId: "LL-D-8202", relation: "daughter" });
    await t.withIdentity({ subject: parent.userId }).mutation(api.family.respondFamilyRequest, {
      connectionId: grandpaLink.connectionId,
      accept: true,
    });
    const parentLink = await t
      .withIdentity({ subject: parent.userId })
      .mutation(api.family.addFamilyMember, { lifeLinkId: "LL-D-8203", relation: "son" });
    await t.withIdentity({ subject: child.userId }).mutation(api.family.respondFamilyRequest, {
      connectionId: parentLink.connectionId,
      accept: true,
    });

    // The grandparent's tree gets the grandchild automatically.
    const grandpaTree = await t
      .withIdentity({ subject: grandpa.userId })
      .query(api.family.myFamily, {});
    const grandpaGrandchild = grandpaTree.tree.nodes.find(
      (node) => node.userId === child.userId,
    );
    expect(grandpaGrandchild).toBeTruthy();
    expect(grandpaGrandchild?.auto).toBe(true);
    expect(grandpaGrandchild?.relationLabel).toBe("Grandson");
    expect(grandpaGrandchild?.tier).toBe(2);
    expect(
      grandpaTree.tree.edges.some(
        (edge) =>
          edge.kind === "auto" &&
          edge.from === grandpa.userId &&
          edge.to === child.userId,
      ),
    ).toBe(true);

    // The grandchild's tree gets the grandparent automatically.
    const childTree = await t
      .withIdentity({ subject: child.userId })
      .query(api.family.myFamily, {});
    const childGrandparent = childTree.tree.nodes.find(
      (node) => node.userId === grandpa.userId,
    );
    expect(childGrandparent?.auto).toBe(true);
    expect(childGrandparent?.relationLabel).toBe("Grandfather");
    expect(childGrandparent?.tier).toBe(-2);
    const childParent = childTree.tree.nodes.find((node) => node.userId === parent.userId);
    expect(childParent?.relationLabel).toBe("Mother");
    expect(childParent?.tier).toBe(-1);

    // The parent's tree shows both sides and the automatic link between them.
    const parentTree = await t
      .withIdentity({ subject: parent.userId })
      .query(api.family.myFamily, {});
    const parentFather = parentTree.tree.nodes.find((node) => node.userId === grandpa.userId);
    expect(parentFather?.relationLabel).toBe("Father");
    expect(parentFather?.tier).toBe(-1);
    const parentSon = parentTree.tree.nodes.find((node) => node.userId === child.userId);
    expect(parentSon?.relationLabel).toBe("Son");
    expect(parentSon?.tier).toBe(1);
    expect(
      parentTree.tree.edges.some(
        (edge) =>
          edge.kind === "auto" &&
          edge.from === grandpa.userId &&
          edge.to === child.userId,
      ),
    ).toBe(true);

    // Automatic connection still respects privacy: no bills/reports without acceptance.
    await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.createBill, {
      donorId: "LL-D-8203",
      patientName: "Aarav Child",
      items: [{ service: "Consultation", quantity: 1, rate: 700 }],
    });
    await expect(
      t
        .withIdentity({ subject: grandpa.userId })
        .query(api.family.sharedBills, { memberUserId: child.userId }),
    ).rejects.toThrow(/information request/);
    await expect(
      t
        .withIdentity({ subject: stranger.userId })
        .mutation(api.family.requestInfoAccess, { targetUserId: child.userId }),
    ).rejects.toThrow(/family tree/);

    // The grandparent can ask the auto-connected grandchild for information.
    const info = await t
      .withIdentity({ subject: grandpa.userId })
      .mutation(api.family.requestInfoAccess, { targetUserId: child.userId });
    const childWithRequest = await t
      .withIdentity({ subject: child.userId })
      .query(api.family.myFamily, {});
    expect(childWithRequest.infoRequests.incoming).toHaveLength(1);
    expect(childWithRequest.infoRequests.incoming[0].relationLabel).toBe("Grandfather");

    await t.withIdentity({ subject: child.userId }).mutation(api.family.respondInfoAccess, {
      requestId: info.requestId,
      accept: true,
      });
    const grandpaBills = await t
      .withIdentity({ subject: grandpa.userId })
      .query(api.family.sharedBills, { memberUserId: child.userId });
    expect(grandpaBills.bills).toHaveLength(1);
    expect(grandpaBills.bills[0].remaining).toBe(700);
    expect(grandpaBills.access.relationLabel).toBe("Grandfather");

    // If the parent link is removed, the automatic link disappears and access ends.
    await t.withIdentity({ subject: parent.userId }).mutation(api.family.removeFamilyConnection, {
      connectionId: parentLink.connectionId,
    });
    const childTreeAfter = await t
      .withIdentity({ subject: child.userId })
      .query(api.family.myFamily, {});
    expect(childTreeAfter.tree.nodes.some((node) => node.userId === grandpa.userId)).toBe(false);
    await expect(
      t
        .withIdentity({ subject: grandpa.userId })
        .query(api.family.sharedBills, { memberUserId: child.userId }),
    ).rejects.toThrow(/information request/);
  });

  test("LifeLink Pay, cash payment, and editing the payable amount after payment", async () => {
    const t = convexTest(schema, modules);
    const first = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    const second = await seedHospital(t, "Ruby Clinic", "ORG-RUB");
    const asha = await seedAccount(t, "asha@pay.test", "LL-D-8101", "Asha Patient");
    const husband = await seedAccount(t, "husband@pay.test", "LL-D-8102", "Ravi Husband", "Male");

    const request = await t
      .withIdentity({ subject: asha.userId })
      .mutation(api.family.addFamilyMember, { lifeLinkId: "LL-D-8102", relation: "husband" });
    await t.withIdentity({ subject: husband.userId }).mutation(api.family.respondFamilyRequest, {
      connectionId: request.connectionId,
      accept: true,
    });

    // The husband must ask and Asha must accept before he can see or pay her bills.
    const info = await t
      .withIdentity({ subject: husband.userId })
      .mutation(api.family.requestInfoAccess, { targetUserId: asha.userId });
    await t.withIdentity({ subject: asha.userId }).mutation(api.family.respondInfoAccess, {
      requestId: info.requestId,
      accept: true,
    });

    const created = await t
      .withIdentity({ subject: first.staffId })
      .mutation(api.hospitalOps.createBill, {
        donorId: "LL-D-8101",
        patientName: "Asha Patient",
        items: [{ service: "Consultation", quantity: 2, rate: 500 }],
        discount: 100,
      });
    expect(created.total).toBe(900);

    // The bill reaches the donor and the family member whose info request was accepted.
    const notes = await userNotifications(t, asha.userId);
    expect(notes.some((row) => row.title === "New hospital bill")).toBe(true);
    const familyNotes = await userNotifications(t, husband.userId);
    expect(familyNotes.some((row) => row.title === "New hospital bill")).toBe(true);

    // Husband pays part by LifeLink Pay.
    const part = await t
      .withIdentity({ subject: husband.userId })
      .mutation(api.family.payBillLifeLink, { billId: created.billId, amount: 400 });
    expect(part.paidTotal).toBe(400);
    expect(part.remaining).toBe(500);
    expect(part.status).toBe("partial");

    await expect(
      t
        .withIdentity({ subject: husband.userId })
        .mutation(api.family.payBillLifeLink, { billId: created.billId, amount: 600 }),
    ).rejects.toThrow(/at most/);

    // Husband pays the rest by LifeLink Pay.
    const full = await t
      .withIdentity({ subject: husband.userId })
      .mutation(api.family.payBillLifeLink, { billId: created.billId, amount: 500 });
    expect(full.remaining).toBe(0);
    expect(full.status).toBe("paid");

    // Full payment via LifeLink Pay is recorded with method lifelink.
    const afterFull = await t
      .withIdentity({ subject: asha.userId })
      .query(api.family.sharedBills, {});
    expect(afterFull.bills[0].status).toBe("paid");
    expect(afterFull.bills[0].paidTotal).toBe(900);
    expect(afterFull.bills[0].payments.every((row) => row.method === "lifelink")).toBe(true);
    expect(afterFull.bills[0].payments.some((row) => row.payerRelation === "husband")).toBe(true);
    expect(afterFull.bills[0].payments.some((row) => row.payerRelationLabel === "Husband")).toBe(true);

    // Paying again is refused.
    await expect(
      t
        .withIdentity({ subject: asha.userId })
        .mutation(api.family.payBillLifeLink, { billId: created.billId, amount: 10 }),
    ).rejects.toThrow(/already fully paid/);

    // The hospital edits the payable amount AFTER full payment.
    const edited = await t
      .withIdentity({ subject: first.staffId })
      .mutation(api.hospitalOps.updateBill, { billId: created.billId, payableAmount: 1500 });
    expect(edited.total).toBe(1500);
    expect(edited.paidTotal).toBe(900);
    expect(edited.remaining).toBe(600);
    expect(edited.status).toBe("partial");

    const donorView = await t
      .withIdentity({ subject: asha.userId })
      .query(api.family.sharedBills, {});
    expect(donorView.bills[0].total).toBe(1500);
    expect(donorView.bills[0].remaining).toBe(600);
    expect(donorView.bills[0].status).toBe("partial");

    const familyView = await t
      .withIdentity({ subject: husband.userId })
      .query(api.family.sharedBills, { memberUserId: asha.userId });
    expect(familyView.bills[0].total).toBe(1500);
    expect(familyView.bills[0].remaining).toBe(600);
    expect(familyView.bills[0].status).toBe("partial");

    const adminView = await t
      .withIdentity({ subject: first.staffId })
      .query(api.hospitalOps.listBills, {});
    expect(adminView[0].remaining).toBe(600);
    expect(adminView[0].status).toBe("partial");

    // Family cannot record cash (billing department only).
    await expect(
      t
        .withIdentity({ subject: husband.userId })
        .mutation(api.hospitalOps.recordCashPayment, { billId: created.billId, amount: 100 }),
    ).rejects.toThrow(/not authorized/i);

    // Another hospital cannot edit or take cash for this bill.
    await expect(
      t
        .withIdentity({ subject: second.staffId })
        .mutation(api.hospitalOps.updateBill, { billId: created.billId, payableAmount: 100 }),
    ).rejects.toThrow(/not from this hospital/);
    await expect(
      t
        .withIdentity({ subject: second.staffId })
        .mutation(api.hospitalOps.recordCashPayment, { billId: created.billId, amount: 100 }),
    ).rejects.toThrow(/not from this hospital/);

    // Billing records part of the remaining amount as cash.
    const cashPart = await t
      .withIdentity({ subject: first.staffId })
      .mutation(api.hospitalOps.recordCashPayment, {
        billId: created.billId,
        amount: 200,
        note: "Cash at counter",
      });
    expect(cashPart.paidTotal).toBe(1100);
    expect(cashPart.remaining).toBe(400);
    expect(cashPart.status).toBe("partial");

    await expect(
      t
        .withIdentity({ subject: first.staffId })
        .mutation(api.hospitalOps.recordCashPayment, { billId: created.billId, amount: 500 }),
    ).rejects.toThrow(/cannot be more than the remaining/);

    // Paying the rest in cash clears the remaining amount.
    const cashRest = await t
      .withIdentity({ subject: first.staffId })
      .mutation(api.hospitalOps.recordCashPayment, { billId: created.billId, amount: 400 });
    expect(cashRest.remaining).toBe(0);
    expect(cashRest.status).toBe("paid");

    const finalView = await t
      .withIdentity({ subject: asha.userId })
      .query(api.family.sharedBills, {});
    const cashRows = finalView.bills[0].payments.filter((row) => row.method === "cash");
    expect(cashRows.length).toBe(2);
    expect(cashRows.every((row) => row.methodLabel === "Paid through cash")).toBe(true);
    expect(finalView.bills[0].paidTotal).toBe(1500);
    expect(finalView.bills[0].remaining).toBe(0);

    // Editing down below the paid amount shows fully paid, with the extra amount noted.
    const lowered = await t
      .withIdentity({ subject: first.staffId })
      .mutation(api.hospitalOps.updateBill, { billId: created.billId, payableAmount: 1200 });
    expect(lowered.status).toBe("paid");
    expect(lowered.remaining).toBe(0);
    expect(lowered.overpaid).toBe(300);
  });
});
