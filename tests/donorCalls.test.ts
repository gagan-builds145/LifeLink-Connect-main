import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";
import { internal } from "../src/convex/_generated/api";
import {
  buildCallTwiml,
  buildDonorCallScript,
  callSuppressionReason,
  DEFAULT_CALL_POLICY,
  localHour,
  maskPhone,
  withinQuietHours,
} from "../src/lib/donorCalls";

/**
 * Automated donor call policy.
 *
 * The provider is never contacted in these tests: they verify the script, the
 * consent and suppression rules, the persisted call log and the fact that an
 * unconfigured deployment suppresses calls instead of claiming delivery.
 */
const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./donorCalls.ts": () => import("../src/convex/donorCalls"),
  "./validators.ts": () => import("../src/convex/validators"),
  "./lib/helpers.ts": () => import("../src/convex/lib/helpers"),
  "./lib/community.ts": () => import("../src/convex/lib/community"),
};

type TestApp = TestConvex<typeof schema>;

const NOW = Date.now();
const WEBSITE = "https://lifelink.example.org";

function seedFixture(
  t: TestApp,
  options: {
    institutionType: "hospital" | "blood_bank";
    institutionName: string;
    automatedCallsConsent?: boolean;
    optedOut?: boolean;
    invitationStatus?: "sent" | "declined" | "accepted";
    urgency?: "routine" | "urgent" | "emergency" | "critical";
  },
) {
  return t.run(async (ctx) => {
    const orgId = await ctx.db.insert("organizations", {
      orgId: `ORG-${Math.random().toString(36).slice(2, 8)}`,
      type: options.institutionType,
      name: options.institutionName,
      contactPerson: "Contact",
      phone: "+911234567890",
      email: `org-${Math.random().toString(36).slice(2, 8)}@calls.test`,
      address: "1 Facility Road",
      city: "Pune",
      status: "verified",
      createdAt: NOW,
      updatedAt: NOW,
    });

    const donorUserId = await ctx.db.insert("users", {
      name: "Donor",
      email: `donor-${Math.random().toString(36).slice(2, 8)}@calls.test`,
      role: "community",
      roles: ["community"],
      phone: "+919812345678",
      city: "Pune",
      profileCompleted: true,
      createdAt: NOW,
    });
    const donorProfileId = await ctx.db.insert("donorProfiles", {
      userId: donorUserId,
      donorId: `LL-D-${Math.floor(Math.random() * 100000)}`,
      fullName: "Donor",
      bloodGroup: "O+",
      dateOfBirth: "1994-05-10",
      phone: "+919812345678",
      email: "donor@calls.test",
      address: "12 MG Road",
      city: "Pune",
      available: true,
      shareContact: true,
      bloodGroupSource: "self_declared",
      createdAt: NOW,
    });

    await ctx.db.insert("donorConsents", {
      donorUserId,
      donorProfileId,
      shareLocation: true,
      grantedAt: NOW,
      expiresAt: NOW + 24 * 3_600_000,
      updatedAt: NOW,
      automatedCallsConsent: options.automatedCallsConsent ?? false,
      automatedCallsConsentAt: options.automatedCallsConsent ? NOW : undefined,
      automatedCallsOptOutAt: options.optedOut ? NOW : undefined,
    });

    const requestId = await ctx.db.insert("bloodRequests", {
      requestId: `LL-REQ-${Math.floor(Math.random() * 100000)}`,
      source: options.institutionType,
      requestorName: "Dr Test",
      requestorType: "representative",
      requesterPhone: "+919876543210",
      patientName: "Patient",
      patientRef: "MRN-1",
      hospitalName: options.institutionName,
      hospitalOrgId: orgId,
      requestingInstitutionType: options.institutionType,
      requestingInstitutionName: options.institutionName,
      city: "Pune",
      bloodGroup: "O+",
      component: "red_cells",
      units: 2,
      requiredBy: NOW + 6 * 3_600_000,
      urgency: options.urgency ?? "urgent",
      reason: "Surgery requires two units of packed red cells.",
      consent: true,
      status: "approved",
      createdAt: NOW,
      updatedAt: NOW,
    });

    const invitationId = await ctx.db.insert("donorInvitations", {
      requestId,
      requestingOrgId: orgId,
      donorUserId,
      donorProfileId,
      bloodGroup: "O+",
      component: "red_cells",
      units: 2,
      status: options.invitationStatus ?? "sent",
      idempotencyKey: `${requestId}:${donorProfileId}`,
      createdAt: NOW,
    });

    return { orgId, donorUserId, donorProfileId, requestId, invitationId };
  });
}

describe("automated donor calls: script", () => {
  test("names the verified hospital and points the donor at the website", () => {
    const script = buildDonorCallScript({
      institutionName: "Sahyadri Hospital Pune",
      bloodGroup: "O+",
      websiteUrl: WEBSITE,
    });

    expect(script.text).toContain("This is a blood donation request from Sahyadri Hospital Pune");
    expect(script.text).toContain("coordinated through LifeLink Connect");
    expect(script.text).toContain("We urgently need O+ blood");
    expect(script.text).toContain(`please visit the LifeLink website at ${WEBSITE}`);
    expect(script.text).toContain("sign in to your account and check the donation request");
    expect(script.text).toContain("Thank you for supporting blood donation");
    // LifeLink is never presented as the requesting hospital.
    expect(script.text).not.toMatch(/LifeLink Connect needs/i);
    expect(script.spokenInstitutionName).toBe("Sahyadri Hospital Pune");
  });

  test("names the verified blood bank when the blood bank raised the request", () => {
    const script = buildDonorCallScript({
      institutionName: "Sanjeevani Blood Bank",
      bloodGroup: "AB-",
      websiteUrl: WEBSITE,
    });
    expect(script.text).toContain("from Sanjeevani Blood Bank");
    expect(script.text).toContain("We urgently need AB- blood");
  });

  test("an empty institution name or relative URL is refused", () => {
    expect(() =>
      buildDonorCallScript({ institutionName: "   ", bloodGroup: "O+", websiteUrl: WEBSITE }),
    ).toThrow(/verified institution name/i);
    expect(() =>
      buildDonorCallScript({ institutionName: "X", bloodGroup: "O+", websiteUrl: "/relative" }),
    ).toThrow(/absolute http/i);
  });

  test("the TwiML says the script and hangs up without a keypad prompt", () => {
    const script = buildDonorCallScript({
      institutionName: "Hospital & Co <Pune>",
      bloodGroup: "O+",
      websiteUrl: WEBSITE,
    });
    const twiml = buildCallTwiml(script);
    expect(twiml).toContain("<Say");
    expect(twiml).toContain("<Hangup/>");
    expect(twiml).not.toContain("<Gather");
    // XML-special characters in the institution name are escaped.
    expect(twiml).toContain("Hospital &amp; Co &lt;Pune&gt;");
  });
});

describe("automated donor calls: consent and suppression", () => {
  // 05:00 UTC is 10:30 IST, inside the default 09:00–20:00 window, so these
  // cases exercise consent and limits rather than quiet hours.
  const IN_WINDOW = Date.UTC(2026, 0, 5, 5, 0, 0);
  const base = {
    now: IN_WINDOW,
    urgency: "urgent",
    invitationStatus: "sent" as const,
    attemptsForInvitation: 0,
    attemptsForDonorToday: 0,
    lastAttemptAt: null,
    phone: "+919812345678",
  };

  test("a donor without automated-call consent is never called", () => {
    expect(
      callSuppressionReason({ ...base, automatedCallsConsent: false, optedOutAt: null }),
    ).toBe("no_consent");
  });

  test("an opted-out donor is never called, even with consent on file", () => {
    expect(
      callSuppressionReason({ ...base, automatedCallsConsent: true, optedOutAt: IN_WINDOW }),
    ).toBe("opted_out");
  });

  test("a donor who declined the invitation is not called again", () => {
    expect(
      callSuppressionReason({
        ...base,
        automatedCallsConsent: true,
        optedOutAt: null,
        invitationStatus: "declined",
      }),
    ).toBe("invitation_declined");
  });

  test("retry and daily limits stop further calls", () => {
    expect(
      callSuppressionReason({
        ...base,
        automatedCallsConsent: true,
        optedOutAt: null,
        attemptsForInvitation: DEFAULT_CALL_POLICY.maxAttemptsPerInvitation,
      }),
    ).toBe("retry_limit");
    expect(
      callSuppressionReason({
        ...base,
        automatedCallsConsent: true,
        optedOutAt: null,
        attemptsForDonorToday: DEFAULT_CALL_POLICY.maxAttemptsPerDonorPerDay,
      }),
    ).toBe("daily_limit");
  });

  test("the retry cooldown prevents back-to-back calls", () => {
    expect(
      callSuppressionReason({
        ...base,
        automatedCallsConsent: true,
        optedOutAt: null,
        attemptsForInvitation: 1,
        lastAttemptAt: IN_WINDOW - 60_000,
      }),
    ).toBe("cooldown");
  });

  test("quiet hours are evaluated in IST", () => {
    // 03:00 UTC is 08:30 IST — before the 09:00 window opens.
    const earlyMorningUtc = Date.UTC(2026, 0, 5, 3, 0, 0);
    expect(localHour(earlyMorningUtc)).toBe(8);
    expect(withinQuietHours(earlyMorningUtc)).toBe(false);
    // 05:00 UTC is 10:30 IST.
    expect(withinQuietHours(Date.UTC(2026, 0, 5, 5, 0, 0))).toBe(true);
    // 16:00 UTC is 21:30 IST — after the window closes.
    expect(withinQuietHours(Date.UTC(2026, 0, 5, 16, 0, 0))).toBe(false);
  });

  test("routine urgency does not trigger automated calls", () => {
    expect(
      callSuppressionReason({
        ...base,
        urgency: "routine",
        automatedCallsConsent: true,
        optedOutAt: null,
      }),
    ).toBe("urgency_not_eligible");
  });

  test("a consented donor inside the window is callable", () => {
    // 05:00 UTC = 10:30 IST.
    expect(
      callSuppressionReason({
        ...base,
        now: Date.UTC(2026, 0, 5, 5, 0, 0),
        automatedCallsConsent: true,
        optedOutAt: null,
      }),
    ).toBeNull();
  });

  test("call logs store a masked phone number only", () => {
    expect(maskPhone("+919812345678")).toBe("******5678");
    expect(maskPhone(null)).toBe("unknown");
  });
});

describe("automated donor calls: persisted queueing", () => {
  test("a consented donor gets a queued call carrying the verified institution name", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: true,
    });

    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    expect(calls).toHaveLength(1);
    expect(calls[0].status).toBe("queued");
    expect(calls[0].requestingInstitutionName).toBe("Ruby Hall Clinic");
    expect(calls[0].requestingInstitutionType).toBe("hospital");
    expect(calls[0].phoneMasked).toBe("******5678");
    expect(calls[0].bloodGroup).toBe("O+");
    expect(calls[0].attempt).toBe(0);
  });

  test("a blood bank request carries the blood bank name", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "blood_bank",
      institutionName: "Sanjeevani Blood Bank",
      automatedCallsConsent: true,
    });

    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    expect(calls[0].requestingInstitutionName).toBe("Sanjeevani Blood Bank");
    expect(calls[0].requestingInstitutionType).toBe("blood_bank");
  });

  test("a donor without consent is recorded as suppressed, never queued", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: false,
    });

    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    expect(calls).toHaveLength(1);
    expect(calls[0].status).toBe("suppressed");
    expect(calls[0].suppressionReason).toMatch(/not consented/i);
  });

  test("an opted-out donor is recorded as opted out", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: true,
      optedOut: true,
    });

    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    expect(calls[0].status).toBe("opted_out");
  });

  test("enqueueing twice does not create a duplicate call for one invitation", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: true,
    });

    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });
    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    expect(calls).toHaveLength(1);
  });

  test("a Red Cross organization never queues calls", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: true,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.orgId, { type: "red_cross" });
    });

    const result = await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });
    expect(result.skipped).toBe("institution_type");

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    expect(calls).toHaveLength(0);
  });
});

describe("automated donor calls: dispatch without a provider", () => {
  test("no call is placed and no status is claimed when the provider is unconfigured", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: true,
    });

    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const result = await t.action(internal.donorCalls.dispatchPending, { limit: 5 });
    expect(result.providerConfigured).toBe(false);
    expect(result.placed).toBe(0);
    expect(result.processed).toBe(0);

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    // Still queued for a configured deployment; nothing was reported as sent.
    expect(calls[0].status).toBe("queued");
    expect(calls[0].providerCallId).toBeUndefined();
  });

  test("the donor can opt out and queued calls are withdrawn", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: true,
    });

    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const asDonor = t.withIdentity({ subject: String(fixture.donorUserId) });
    await asDonor.mutation(api.donorCalls.setAutomatedCallConsent, { consent: false });

    const calls = await t.run((ctx) => ctx.db.query("donorCallLogs").collect());
    expect(calls[0].status).toBe("opted_out");

    const preferences = await asDonor.query(api.donorCalls.myAutomatedCallPreferences, {});
    expect(preferences.consent).toBe(false);
    expect(preferences.optedOutAt).not.toBeNull();
  });

  test("a donor can opt back in explicitly", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: false,
    });

    const asDonor = t.withIdentity({ subject: String(fixture.donorUserId) });
    await asDonor.mutation(api.donorCalls.setAutomatedCallConsent, { consent: true });

    const preferences = await asDonor.query(api.donorCalls.myAutomatedCallPreferences, {});
    expect(preferences.consent).toBe(true);
    expect(preferences.optedOutAt).toBeNull();
  });

  test("a non-donor cannot manage automated-call consent", async () => {
    const t = convexTest(schema, modules);
    const outsider = await t.run((ctx) =>
      ctx.db.insert("users", {
        name: "Hospital staff",
        email: "staff@calls.test",
        role: "hospital",
        roles: ["hospital"],
        profileCompleted: true,
        createdAt: NOW,
      }),
    );
    const asStaff = t.withIdentity({ subject: String(outsider) });
    await expect(
      asStaff.mutation(api.donorCalls.setAutomatedCallConsent, { consent: true }),
    ).rejects.toThrow(/registered donors/i);
  });

  test("another institution cannot read this request's call log", async () => {
    const t = convexTest(schema, modules);
    const fixture = await seedFixture(t, {
      institutionType: "hospital",
      institutionName: "Ruby Hall Clinic",
      automatedCallsConsent: true,
    });
    await t.mutation(internal.donorCalls.enqueueCallsForRequest, {
      requestId: fixture.requestId,
    });

    const otherOrg = await t.run((ctx) =>
      ctx.db.insert("organizations", {
        orgId: "ORG-OTHER",
        type: "blood_bank",
        name: "Other Blood Bank",
        contactPerson: "Contact",
        phone: "+911234567891",
        email: "other@calls.test",
        address: "2 Road",
        city: "Pune",
        status: "verified",
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
    const otherUser = await t.run((ctx) =>
      ctx.db.insert("users", {
        name: "Other staff",
        email: "other-staff@calls.test",
        role: "red_cross",
        roles: ["red_cross"],
        organizationId: otherOrg,
        profileCompleted: true,
        createdAt: NOW,
      }),
    );

    const asOther = t.withIdentity({ subject: String(otherUser) });
    const view = await asOther.query(api.donorCalls.callStatusForRequest, {
      requestId: fixture.requestId,
    });
    expect(view.allowed).toBe(false);
    expect(view.calls).toHaveLength(0);
  });
});
