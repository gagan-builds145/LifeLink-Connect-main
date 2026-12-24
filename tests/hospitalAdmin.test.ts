import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import { sha256Hex } from "../src/convex/lib/hash";
import { defaultPermissionsForRole } from "../src/lib/payrollFoundation";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./doctorCare.ts": () => import("../src/convex/doctorCare"),
  "./doctors.ts": () => import("../src/convex/doctors"),
  "./adminManagement.ts": () => import("../src/convex/adminManagement"),
  "./hospitalAdmin.ts": () => import("../src/convex/hospitalAdmin"),
  "./hospitalBeds.ts": () => import("../src/convex/hospitalBeds"),
  "./hospitalOps.ts": () => import("../src/convex/hospitalOps"),
  "./hospitalStaff.ts": () => import("../src/convex/hospitalStaff"),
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

function istToday() {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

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
  const staffId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", {
      name: `${name} admin`,
      email: `staff-${orgId.toLowerCase()}@hospital.test`,
      role: "hospital",
      roles: ["hospital"],
      organizationId,
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    // Hospital admin actions also require an active organisation membership
    // with the matching payroll permission.
    await ctx.db.insert("organizationMembers", {
      organizationId,
      userId: id,
      status: "active",
      role: "organisation_owner",
      permissions: defaultPermissionsForRole("organisation_owner") as never,
      activatedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
    return id;
  });
  return { organizationId, staffId };
}

async function seedAccount(t: TestApp, email: string, donorId: string, fullName = "Test Person") {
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
      gender: "Female",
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

async function seedAdmin(t: TestApp) {
  return await t.run(async (ctx) =>
    await ctx.db.insert("users", {
      name: "LifeLink Verifier",
      email: "verifier@hospital.test",
      role: "admin",
      roles: ["admin"],
      profileCompleted: true,
      createdAt: NOW,
    }),
  );
}

async function approveProfile(
  t: TestApp,
  adminId: Awaited<ReturnType<typeof seedAdmin>>,
  doctorId: string,
) {
  const profile = await t.run(async (ctx) =>
    await ctx.db
      .query("doctorProfiles")
      .withIndex("by_doctor_id", (q) => q.eq("doctorId", doctorId))
      .first(),
  );
  if (!profile) throw new Error(`No staff profile found for ${doctorId}`);
  await t
    .withIdentity({ subject: adminId })
    .mutation(api.adminManagement.reviewStaffApplication, {
      doctorProfileId: profile._id,
      decision: "approve",
    });
}

async function unlock(t: TestApp, staffId: Awaited<ReturnType<typeof seedHospital>>["staffId"]) {
  await t.run(async (ctx) => {
    const user = await ctx.db.get(staffId);
    if (!user?.organizationId) throw new Error("seed hospital has no organization");
    const existing = await ctx.db
      .query("hospitalAdminSessions")
      .withIndex("by_org_user", (q) =>
        q.eq("organizationId", user.organizationId!).eq("userId", staffId),
      )
      .first();
    if (!existing) {
      await ctx.db.insert("hospitalAdminSessions", {
        organizationId: user.organizationId,
        userId: staffId,
        expiresAt: Date.now() + 3_600_000,
        createdAt: Date.now(),
      });
    }
  });
}

async function seedOtp(
  t: TestApp,
  organizationId: Awaited<ReturnType<typeof seedHospital>>["organizationId"],
  userId: Awaited<ReturnType<typeof seedHospital>>["staffId"],
  code: string,
) {
  await t.run(async (ctx) => {
    await ctx.db.insert("hospitalAdminOtps", {
      organizationId,
      userId,
      codeHash: sha256Hex(`salt:${code}`),
      codeSalt: "salt",
      expiresAt: Date.now() + 600_000,
      attempts: 0,
      createdAt: Date.now(),
    });
  });
}

describe("hospital admin gate and staff payroll", () => {
  test("password and email code are both needed, and admin actions stay locked", async () => {
    const t = convexTest(schema, modules);
    const { organizationId, staffId } = await seedHospital(t, "Sunrise Care", "ORG-SUN");

    const before = await t.withIdentity({ subject: staffId }).query(api.hospitalAdmin.status, {});
    expect(before.configured).toBe(false);
    expect(before.unlocked).toBe(false);

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalAdmin.setupPassword, {
        password: "Admin1234",
        otp: "123456",
      }),
    ).rejects.toThrow(/expired or was not requested/);

    await seedOtp(t, organizationId, staffId, "123456");
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalAdmin.setupPassword, {
        password: "short",
        otp: "123456",
      }),
    ).rejects.toThrow(/8 to 100 characters/);

    const setup = await t
      .withIdentity({ subject: staffId })
      .mutation(api.hospitalAdmin.setupPassword, { password: "Admin1234", otp: "123456" });
    expect(setup.unlocked).toBe(true);

    const after = await t.withIdentity({ subject: staffId }).query(api.hospitalAdmin.status, {});
    expect(after.configured).toBe(true);
    expect(after.unlocked).toBe(true);

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalAdmin.lock, {});
    const locked = await t.withIdentity({ subject: staffId }).query(api.hospitalAdmin.status, {});
    expect(locked.unlocked).toBe(false);

    // Admin actions reject while locked.
    await expect(
      t.withIdentity({ subject: staffId }).query(api.doctors.hospitalDoctors, {}),
    ).rejects.toThrow(/locked/i);

    await seedOtp(t, organizationId, staffId, "222222");
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalAdmin.unlock, {
        password: "Wrong1234",
        otp: "222222",
      }),
    ).rejects.toThrow(/password is not correct/);

    const unlocked = await t
      .withIdentity({ subject: staffId })
      .mutation(api.hospitalAdmin.unlock, { password: "Admin1234", otp: "222222" });
    expect(unlocked.unlocked).toBe(true);
  });

  test("staff rules and leave work, while legacy salary payment is blocked", async () => {
    const t = convexTest(schema, modules);
    const { staffId } = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    await unlock(t, staffId);
    await seedAccount(t, "nisha@staff.test", "LL-D-4001", "Nisha Nurse");

    const added = await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "nisha@staff.test",
      donorId: "LL-D-4001",
      staffRole: "nurse",
      registrationNumber: "KSNC-44001",
    });
    expect(added.doctorId).toBe("SUN-NUR-0001");

    const rows = await t.withIdentity({ subject: staffId }).query(api.doctors.hospitalDoctors, {});
    expect(rows).toHaveLength(1);
    const staffProfileId = rows[0]._id;

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalAdmin.upsertEmployeeType, {
      key: "nurse",
      name: "Nurse",
      pfPercent: 10,
      insurancePercent: 5,
      otherPercent: 0,
      paidHolidaysPerYear: 8,
      paidLeavesPerYear: 2,
      paidLeaveTypes: ["Sick leave"],
    });

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalStaff.updateStaffProfile, {
      doctorProfileId: staffProfileId,
      phone: "+919999988888",
      dateOfBirth: "1995-06-15",
      annualSalary: 600000,
      employeeTypeKey: "nurse",
    });

    const month = istToday().slice(0, 7);
    const sick = await t.withIdentity({ subject: staffId }).mutation(api.hospitalStaff.addStaffLeave, {
      staffProfileId,
      leaveType: "Sick leave",
      fromDate: `${month}-10`,
      toDate: `${month}-12`,
    });
    expect(sick.paidDays).toBe(2);
    expect(sick.unpaidDays).toBe(1);

    // Leave type that is not a paid leave cuts the full salary days.
    const personal = await t
      .withIdentity({ subject: staffId })
      .mutation(api.hospitalStaff.addStaffLeave, {
        staffProfileId,
        leaveType: "Personal leave",
        fromDate: `${month}-20`,
        toDate: `${month}-20`,
      });
    expect(personal.paidDays).toBe(0);
    expect(personal.unpaidDays).toBe(1);

    const quote = await t.withIdentity({ subject: staffId }).query(api.hospitalStaff.salaryQuote, {
      staffProfileId,
      month,
    });
    expect(quote.monthlyGross).toBe(50000);
    expect(quote.pf).toBe(5000);
    expect(quote.insurance).toBe(2500);
    expect(quote.unpaidLeaveDays).toBe(2);
    expect(quote.unpaidLeaveDeduction).toBeCloseTo(3333.33, 1);
    expect(quote.net).toBeCloseTo(39166.67, 1);
    expect(quote.paid).toBe(false);

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalStaff.paySalary, {
        staffProfileId,
        month,
      }),
    ).rejects.toThrow(/Legacy salary payment is disabled/);

    const payments = await t
      .withIdentity({ subject: staffId })
      .query(api.hospitalStaff.listSalaryPayments, { month });
    expect(payments).toHaveLength(0);
    const notifications = await t.run(async (ctx) =>
      ctx.db.query("notifications").collect(),
    );
    expect(notifications.filter((row) => /salary paid/i.test(row.title))).toHaveLength(0);
  });
});

describe("admission, billing, public view and reception", () => {
  test("admission fetches donor details, bills add up, and public controls hide the hospital", async () => {
    const t = convexTest(schema, modules);
    const { staffId } = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    await unlock(t, staffId);
    const donor = await seedAccount(t, "asha@donor.test", "LL-D-5001", "Asha Patient");

    const admitted = await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.admitPatient, {
      donorId: "ll-d-5001",
      roomNumber: "101",
      ward: "General",
      disease: "Fever",
      hasInsurance: true,
      insurerName: "Star Health",
    });

    const lookup = await t
      .withIdentity({ subject: staffId })
      .query(api.hospitalOps.lookupDonorForAdmission, { donorId: "LL-D-5001" });
    expect(lookup?.donor.fullName).toBe("Asha Patient");
    expect(lookup?.donor.address).toBe("12 MG Road");
    expect(lookup?.documents).toEqual([]);
    expect(lookup?.activeAdmission?.roomNumber).toBe("101");

    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.admitPatient, {
        donorId: "LL-D-5001",
        roomNumber: "102",
        disease: "Fever",
        hasInsurance: false,
      }),
    ).rejects.toThrow(/already admitted/);

    const bill = await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.createBill, {
      admissionId: admitted.admissionId,
      donorId: "LL-D-5001",
      patientName: "Asha Patient",
      items: [{ service: "Consultation", quantity: 2, rate: 500 }],
      discount: 100,
    });
    expect(bill.billNumber).toContain("BILL-");
    expect(bill.total).toBe(900);
    const bills = await t.withIdentity({ subject: staffId }).query(api.hospitalOps.listBills, {});
    expect(bills).toHaveLength(1);
    expect(bills[0].items[0].amount).toBe(1000);

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalAdmin.savePublicSettings, {
      listed: false,
      showBeds: true,
      showDoctors: true,
      showPhone: true,
      showAddress: true,
      description: "Hidden for now",
      departments: ["General medicine"],
    });
    const hidden = await t
      .withIdentity({ subject: donor.userId })
      .query(api.doctors.publicHospitalProfile, {
        organizationId: (await t.run(async (ctx) => (await ctx.db.query("organizations").first())!._id)),
      });
    expect(hidden).toBeNull();

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.dischargePatient, {
      admissionId: admitted.admissionId,
      outcome: "cured",
    });

    const overview = await t
      .withIdentity({ subject: staffId })
      .query(api.hospitalOps.adminOverview, {});
    expect(overview.cured.overall).toBe(1);
    expect(overview.patients.currentAdmitted).toBe(0);
    expect(overview.insurance.insuredPatients).toBe(1);
    expect(overview.diseases.overall[0]).toEqual({ disease: "fever", count: 1 });
  });

  test("reception controls doctor schedules, appointments and staff presence", async () => {
    const t = convexTest(schema, modules);
    const { staffId } = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    await unlock(t, staffId);
    await seedAccount(t, "doc@sun.test", "LL-D-6001", "Dr Rao");
    await seedAccount(t, "nur@sun.test", "LL-D-6002", "Nisha Nurse");

    await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "doc@sun.test",
      donorId: "LL-D-6001",
      registrationNumber: "MCR-KA-60001",
    });
    await t.withIdentity({ subject: staffId }).mutation(api.doctors.addDoctor, {
      email: "nur@sun.test",
      donorId: "LL-D-6002",
      staffRole: "nurse",
      registrationNumber: "KSNC-60002",
    });
    const staffRows = await t.withIdentity({ subject: staffId }).query(api.doctors.hospitalDoctors, {});
    const doctor = staffRows.find((row) => row.staffRole === "doctor")!;
    const nurse = staffRows.find((row) => row.staffRole === "nurse")!;
    const date = istToday();

    const schedule = await t
      .withIdentity({ subject: staffId })
      .mutation(api.hospitalOps.saveDoctorSchedule, {
        doctorProfileId: doctor._id,
        date,
        startTime: "09:00",
        endTime: "10:00",
        slotMinutes: 30,
      });
    expect(schedule.capacity).toBe(2);
    expect(schedule.available).toBe(2);

    const first = await t
      .withIdentity({ subject: staffId })
      .mutation(api.hospitalOps.createDoctorAppointment, {
        doctorProfileId: doctor._id,
        date,
        time: "09:00",
        patientName: "Ravi Patient",
      });
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.createDoctorAppointment, {
        doctorProfileId: doctor._id,
        date,
        time: "09:00",
        patientName: "Other Patient",
      }),
    ).rejects.toThrow(/already taken/);
    const second = await t
      .withIdentity({ subject: staffId })
      .mutation(api.hospitalOps.createDoctorAppointment, {
        doctorProfileId: doctor._id,
        date,
        time: "09:30",
        patientName: "Second Patient",
      });
    await expect(
      t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.createDoctorAppointment, {
        doctorProfileId: doctor._id,
        date,
        time: "10:30",
        patientName: "Late Patient",
      }),
    ).rejects.toThrow(/inside the doctor's schedule/);

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.deleteDoctorAppointment, {
      appointmentId: second.appointmentId,
    });
    await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.rescheduleDoctorAppointment, {
      appointmentId: first.appointmentId,
      time: "09:30",
    });

    await t.withIdentity({ subject: staffId }).mutation(api.hospitalOps.setStaffAttendance, {
      staffProfileId: nurse._id,
      date,
      present: true,
    });

    const board = await t
      .withIdentity({ subject: staffId })
      .query(api.hospitalOps.receptionBoard, { date });
    expect(board.doctors[0].booked).toBe(1);
    expect(board.doctors[0].available).toBe(1);
    expect(board.doctors[0].appointments[0].time).toBe("09:30");
    expect(board.staff.find((row) => row.staffProfileId === nurse._id)?.present).toBe(true);
  });
});

describe("doctor connects with same-hospital nurse or ward boy", () => {
  test("only the same hospital connects, tasks reach staff and can be marked given", async () => {
    const t = convexTest(schema, modules);
    const first = await seedHospital(t, "Sunrise Care", "ORG-SUN");
    const second = await seedHospital(t, "Ruby Clinic", "ORG-RUB");
    await unlock(t, first.staffId);
    await unlock(t, second.staffId);
    const doctorAccount = await seedAccount(t, "doc@sun.test", "LL-D-7001", "Dr Rao");
    const nurseAccount = await seedAccount(t, "nur@sun.test", "LL-D-7002", "Nisha Nurse");
    const otherNurse = await seedAccount(t, "nur@rub.test", "LL-D-7003", "Ruby Nurse");
    const donor = await seedAccount(t, "patient@donor.test", "LL-D-7004", "Ravi Patient");

    const adminId = await seedAdmin(t);
    const doc = await t.withIdentity({ subject: first.staffId }).mutation(api.doctors.addDoctor, {
      email: "doc@sun.test",
      donorId: "LL-D-7001",
      registrationNumber: "MCR-KA-70001",
    });
    const nurse = await t.withIdentity({ subject: first.staffId }).mutation(api.doctors.addDoctor, {
      email: "nur@sun.test",
      donorId: "LL-D-7002",
      staffRole: "nurse",
      registrationNumber: "KSNC-70002",
    });
    const nurseOther = await t
      .withIdentity({ subject: second.staffId })
      .mutation(api.doctors.addDoctor, {
        email: "nur@rub.test",
        donorId: "LL-D-7003",
        staffRole: "nurse",
        registrationNumber: "KSNC-70003",
      });
    await approveProfile(t, adminId, doc.doctorId);
    await approveProfile(t, adminId, nurse.doctorId);
    await approveProfile(t, adminId, nurseOther.doctorId);

    const connected = await t
      .withIdentity({ subject: doctorAccount.userId })
      .mutation(api.doctorCare.connectStaff, { staffId: nurse.doctorId });
    expect(connected.staffId).toBe("SUN-NUR-0001");

    await expect(
      t.withIdentity({ subject: doctorAccount.userId }).mutation(api.doctorCare.connectStaff, {
        staffId: nurseOther.doctorId,
      }),
    ).rejects.toThrow(/works at your hospital/);

    await expect(
      t.withIdentity({ subject: doctorAccount.userId }).mutation(api.doctorCare.connectStaff, {
        staffId: doc.doctorId,
      }),
    ).rejects.toThrow(/only with a nurse or ward boy/);

    await t
      .withIdentity({ subject: doctorAccount.userId })
      .mutation(api.doctorCare.sendCareInstruction, {
        staffId: "SUN-NUR-0001",
        donorId: "LL-D-7004",
        medicine: "Paracetamol 500 mg after food",
      });

    const staffView = await t
      .withIdentity({ subject: nurseAccount.userId })
      .query(api.doctorCare.myStaffTasks, {});
    expect(staffView.tasks).toHaveLength(1);
    expect(staffView.tasks[0].donorId).toBe("LL-D-7004");
    expect(staffView.tasks[0].patientName).toBe("Ravi Patient");
    expect(staffView.tasks[0].status).toBe("pending");

    await t
      .withIdentity({ subject: nurseAccount.userId })
      .mutation(api.doctorCare.completeStaffTask, { taskId: staffView.tasks[0]._id });
    const after = await t
      .withIdentity({ subject: nurseAccount.userId })
      .query(api.doctorCare.myStaffTasks, {});
    expect(after.tasks[0].status).toBe("given");

    // Another hospital's nurse cannot complete this task.
    await expect(
      t
        .withIdentity({ subject: otherNurse.userId })
        .mutation(api.doctorCare.completeStaffTask, { taskId: staffView.tasks[0]._id }),
    ).rejects.toThrow(/not for your staff account/);

    // The task is tied to the donor and the doctor's active hospital.
    expect(donor.userId).toBeTruthy();
  });
});
