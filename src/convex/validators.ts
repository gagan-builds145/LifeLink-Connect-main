import { v } from "convex/values";

export const staffRoleValidator = v.union(
  v.literal("doctor"),
  v.literal("nurse"),
  // Old rows used "compounder"; it is the same role as ward boy now.
  v.literal("compounder"),
  v.literal("ward_boy"),
  v.literal("housekeeping"),
  v.literal("ambulance"),
  /** Staff categories collected by the hospital sign-up wizard. */
  v.literal("administrative"),
  v.literal("technical"),
  v.literal("common"),
  /** A custom employee type created by the hospital admin. */
  v.literal("other"),
);

/** Staff categories the hospital sign-up wizard can add. */
export const hospitalStaffRoleValidator = v.union(
  v.literal("doctor"),
  v.literal("nurse"),
  v.literal("administrative"),
  v.literal("technical"),
  v.literal("common"),
);

export const hospitalTypeValidator = v.union(
  v.literal("private"),
  v.literal("government"),
  v.literal("multispeciality"),
);

export const bedTypeRowValidator = v.object({
  name: v.string(),
  count: v.number(),
  costPerDay: v.number(),
});

export const hospitalOxygenValidator = v.object({
  available: v.boolean(),
  cylinders: v.optional(v.number()),
  concentrators: v.optional(v.number()),
  notes: v.optional(v.string()),
});

export const admissionOutcomeValidator = v.union(
  v.literal("cured"),
  v.literal("deceased"),
  v.literal("transferred"),
);

export const patientDocumentKindValidator = v.union(
  v.literal("general"),
  v.literal("medical"),
);

export const clinicalEventKindValidator = v.union(
  v.literal("operation"),
  v.literal("birth"),
);

export const patientAdmissionStatusValidator = v.union(
  v.literal("admitted"),
  v.literal("discharged"),
);

/** Relations a donor can use to connect a family member. */
export const familyRelationValidator = v.union(
  v.literal("mother"),
  v.literal("father"),
  v.literal("son"),
  v.literal("daughter"),
  v.literal("brother"),
  v.literal("sister"),
  v.literal("husband"),
  v.literal("wife"),
  v.literal("grandfather"),
  v.literal("grandmother"),
  v.literal("grandson"),
  v.literal("granddaughter"),
  v.literal("guardian"),
  v.literal("other"),
);

/** A bill payment is either a LifeLink Pay record or cash taken by billing. */
export const billPaymentMethodValidator = v.union(
  v.literal("lifelink"),
  v.literal("cash"),
);

/** Bed counts a hospital lists for donors. Missing keys mean "not listed". */
export const bedCountsValidator = v.object({
  general: v.optional(v.number()),
  icu: v.optional(v.number()),
  emergency: v.optional(v.number()),
  maternity: v.optional(v.number()),
  pediatric: v.optional(v.number()),
  private: v.optional(v.number()),
});

export const bloodGroupValidator = v.union(
  v.literal("A+"),
  v.literal("A-"),
  v.literal("B+"),
  v.literal("B-"),
  v.literal("AB+"),
  v.literal("AB-"),
  v.literal("O+"),
  v.literal("O-"),
);

export const componentValidator = v.union(
  v.literal("whole_blood"),
  v.literal("red_cells"),
  v.literal("platelets"),
  v.literal("plasma"),
);

export const urgencyValidator = v.union(
  v.literal("routine"),
  v.literal("urgent"),
  v.literal("emergency"),
);

export const requestStatusValidator = v.union(
  v.literal("pending"),
  v.literal("under_verification"),
  v.literal("approved"),
  v.literal("dispatched"),
  v.literal("received"),
  v.literal("partially_fulfilled"),
  v.literal("fulfilled"),
  v.literal("rejected"),
  v.literal("cancelled"),
);

export const requestorTypeValidator = v.union(
  v.literal("patient"),
  v.literal("family"),
  v.literal("representative"),
);

export const orgTypeValidator = v.union(
  v.literal("red_cross"),
  v.literal("hospital"),
  v.literal("blood_bank"),
  // Employer organisation types for LifeLink Payroll. Pharmacy and guardian
  // profiles stay in their own tables until an explicit migration links them.
  v.literal("pharmacy"),
  v.literal("clinic"),
  v.literal("laboratory"),
  v.literal("ngo"),
  v.literal("ambulance_provider"),
  v.literal("other_employer"),
);

export const orgStatusValidator = v.union(
  v.literal("pending"),
  v.literal("verified"),
  v.literal("rejected"),
  v.literal("suspended"),
);

export const orgMembershipStatusValidator = v.union(
  v.literal("invited"),
  v.literal("active"),
  v.literal("suspended"),
  v.literal("revoked"),
);

export const orgRoleValidator = v.union(
  v.literal("organisation_owner"),
  v.literal("payroll_administrator"),
  v.literal("payroll_preparer"),
  v.literal("payroll_reviewer"),
  v.literal("payroll_approver"),
  v.literal("payment_authoriser"),
  v.literal("payroll_auditor"),
  v.literal("read_only_viewer"),
  v.literal("employee"),
);

export const payrollPermissionValidator = v.union(
  v.literal("payroll.view"),
  v.literal("payroll.employee.view"),
  v.literal("payroll.employee.manage"),
  v.literal("payroll.prepare"),
  v.literal("payroll.review"),
  v.literal("payroll.approve"),
  v.literal("payroll.pay"),
  v.literal("payroll.reconcile"),
  v.literal("payroll.audit.view"),
  v.literal("payroll.settings.manage"),
);

export const payrollSettingStatusValidator = v.union(
  v.literal("not_activated"),
  v.literal("active"),
  v.literal("suspended"),
);

export const payrollRuleSetStatusValidator = v.union(
  v.literal("draft"),
  v.literal("active"),
  v.literal("archived"),
);

export const payrollRuleKindValidator = v.union(
  v.literal("statutory_deduction"),
  v.literal("employer_contribution"),
  v.literal("other"),
);

export const payrollRuleValidator = v.object({
  code: v.string(),
  name: v.string(),
  kind: payrollRuleKindValidator,
  basis: v.string(),
  ratePercent: v.optional(v.number()),
  fixedAmountMinor: v.optional(v.number()),
  ceilingMinor: v.optional(v.number()),
  notes: v.optional(v.string()),
});

export const transactionTypeValidator = v.union(
  v.literal("collection"),
  v.literal("issue"),
  v.literal("reserve"),
  v.literal("release"),
  v.literal("dispatch"),
  v.literal("receipt"),
  v.literal("adjustment"),
  v.literal("expiry"),
);

export const campStatusValidator = v.union(
  v.literal("upcoming"),
  v.literal("ongoing"),
  v.literal("completed"),
  v.literal("cancelled"),
);

export const notificationKindValidator = v.union(
  v.literal("request"),
  v.literal("match"),
  v.literal("inventory"),
  v.literal("camp"),
  v.literal("ambulance"),
  v.literal("system"),
  v.literal("promotion"),
);

export const ambulanceTypeValidator = v.union(
  v.literal("bls"),
  v.literal("als"),
  v.literal("icu"),
  v.literal("neonatal"),
);

export const ambulanceBookingStatusValidator = v.union(
  v.literal("requested"),
  v.literal("searching"),
  v.literal("accepted"),
  v.literal("guardian_assigned"),
  v.literal("on_the_way"),
  v.literal("arrived_pickup"),
  v.literal("patient_picked_up"),
  v.literal("in_transit"),
  v.literal("completed"),
  v.literal("rejected"),
  v.literal("cancelled"),
  v.literal("expired"),
  v.literal("failed"),
);

/* ------------------------------------------------------------------ *
 * Guardian onboarding
 * ------------------------------------------------------------------ */

export const bloodGroupSourceValidator = v.union(
  v.literal("self_declared"),
  v.literal("medical_verified"),
);

export const guardianApplicationStatusValidator = v.union(
  v.literal("DRAFT"),
  v.literal("SUBMITTED"),
  v.literal("UNDER_REVIEW"),
  v.literal("APPROVED"),
  v.literal("REJECTED"),
  v.literal("RESUBMISSION_REQUIRED"),
  v.literal("SUSPENDED"),
  v.literal("EXPIRED"),
);

export const guardianDocumentKindValidator = v.union(
  v.literal("profile_photo"),
  v.literal("identity_proof"),
  v.literal("driving_licence_front"),
  v.literal("driving_licence_back"),
  v.literal("driver_photo"),
  v.literal("vehicle_front"),
  v.literal("vehicle_rear"),
  v.literal("vehicle_side"),
  v.literal("registration_certificate"),
  v.literal("insurance"),
  v.literal("fitness_certificate"),
  v.literal("puc_certificate"),
  v.literal("commercial_permit"),
  v.literal("ambulance_authorization"),
  v.literal("bank_proof"),
  v.literal("other"),
);

export const guardianDocumentStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("rejected"),
  v.literal("expired"),
);

/**
 * Application roles.
 *
 * `blood_bank` and `red_cross` are distinct identities since the November 2026
 * role split. A Blood Bank operates one facility (inventory, request
 * confirmation, ambulance booking); Red Cross is network oversight only and has
 * no operating permissions.
 *
 * `requestor` is a **deprecated legacy value**. It is retained only so
 * historical accounts, audit rows and profile records keep validating. No
 * registration path assigns it, no permission grants depend on it, and
 * `migrations:separateBloodBankRoles` plus the legacy-account route are the
 * supported retirement path.
 */
export const userRoleValidator = v.union(
  v.literal("admin"),
  v.literal("community"),
  v.literal("donor"),
  v.literal("requestor"),
  v.literal("red_cross"),
  v.literal("blood_bank"),
  v.literal("hospital"),
  v.literal("pharmacy"),
  /** Added only by a hospital; never offered at sign-up. */
  v.literal("doctor"),
  /** Staff roles granted when a hospital adds a member ID as staff. */
  v.literal("nurse"),
  v.literal("ward_boy"),
  v.literal("administrative_staff"),
  v.literal("technical_staff"),
  v.literal("common_staff"),
  v.literal("guardian"),
  v.literal("drone_ops"),
  v.literal("user"),
  v.literal("member"),
);

/** Roles actually granted to an account. The legacy single `role` field stays
 * as the active/primary role for backward compatibility. */
export const userRolesValidator = v.array(userRoleValidator);

/* ------------------------------------------------------------------ *
 * Autonomous supply-chain validators
 * ------------------------------------------------------------------ */

export const droneStatusValidator = v.union(
  v.literal("available"),
  v.literal("assigned"),
  v.literal("charging"),
  v.literal("maintenance"),
  v.literal("offline"),
);

export const flightControllerValidator = v.union(v.literal("px4"), v.literal("ardupilot"));

export const linkStatusValidator = v.union(
  v.literal("online"),
  v.literal("degraded"),
  v.literal("offline"),
);

export const maintenanceStatusValidator = v.union(
  v.literal("ok"),
  v.literal("due"),
  v.literal("grounded"),
);

export const waypointKindValidator = v.union(
  v.literal("pickup"),
  v.literal("corridor"),
  v.literal("waypoint"),
  v.literal("diversion"),
  v.literal("landing"),
);

export const waypointValidator = v.object({
  lat: v.number(),
  lng: v.number(),
  label: v.string(),
  kind: waypointKindValidator,
});

export const preflightCheckValidator = v.object({
  key: v.string(),
  label: v.string(),
  status: v.union(v.literal("pass"), v.literal("warn"), v.literal("fail")),
  detail: v.string(),
  critical: v.boolean(),
});

export const missionStateValidator = v.union(
  v.literal("PLANNED"),
  v.literal("PREFLIGHT_CHECKING"),
  v.literal("PREFLIGHT_PASSED"),
  v.literal("DISPATCHED_TO_PICKUP"),
  v.literal("AT_PICKUP"),
  v.literal("PAYLOAD_LOADING"),
  v.literal("PAYLOAD_LOADED"),
  v.literal("IN_TRANSIT_TO_DESTINATION"),
  v.literal("AT_DESTINATION"),
  v.literal("DELIVERED"),
  v.literal("RETURNING_TO_BASE"),
  v.literal("COMPLETED"),
  v.literal("HOLD"),
  v.literal("ABORTED"),
  v.literal("EMERGENCY_LANDING"),
);

export const missionEventValidator = v.object({
  state: missionStateValidator,
  at: v.number(),
  note: v.optional(v.string()),
  actorUserId: v.optional(v.id("users")),
});

export const transferStatusValidator = v.union(
  v.literal("reserved"),
  v.literal("approved"),
  v.literal("dispatched"),
  v.literal("in_transit"),
  v.literal("received"),
  v.literal("cancelled"),
  v.literal("failed"),
);

export const integrationKindValidator = v.union(
  v.literal("hms_api"),
  v.literal("blood_bank_api"),
  v.literal("rest_webhook"),
  v.literal("database_replica"),
);

export const integrationStatusValidator = v.union(
  v.literal("connected"),
  v.literal("degraded"),
  v.literal("error"),
  v.literal("not_configured"),
);

export const syncModeValidator = v.union(
  v.literal("event"),
  v.literal("periodic"),
  v.literal("manual"),
);

export const notificationChannelValidator = v.union(
  v.literal("email"),
  v.literal("sms"),
  v.literal("push"),
);

export const notificationJobStatusValidator = v.union(
  v.literal("queued"),
  v.literal("sent"),
  v.literal("failed"),
  v.literal("skipped_no_provider"),
);

export const pushCategoryValidator = v.union(
  v.literal("appointments"),
  v.literal("ambulance"),
  v.literal("lab"),
  v.literal("bloodDonation"),
  v.literal("prescriptions"),
  v.literal("bills"),
  v.literal("hospitalStaff"),
  v.literal("announcements"),
  v.literal("promotional"),
);

export const pushServiceCategoryValidator = v.union(
  v.literal("appointments"),
  v.literal("ambulance"),
  v.literal("lab"),
  v.literal("bloodDonation"),
  v.literal("prescriptions"),
  v.literal("bills"),
  v.literal("hospitalStaff"),
  v.literal("announcements"),
);

export const pushDeliveryStatusValidator = v.union(
  v.literal("queued"),
  v.literal("accepted"),
  v.literal("failed"),
  v.literal("expired"),
  v.literal("skipped"),
);

export const promoInterestValidator = v.union(
  v.literal("insurance"),
  v.literal("preventive_checkups"),
  v.literal("dental_care"),
  v.literal("health_packages"),
  v.literal("health_coverage"),
);

export const promoFrequencyValidator = v.union(
  v.literal("paused"),
  v.literal("weekly_one"),
  v.literal("weekly_two"),
);

export const promoCampaignStatusValidator = v.union(
  v.literal("draft"),
  v.literal("approved"),
  v.literal("sent"),
  v.literal("cancelled"),
);

export const donorInvitationStatusValidator = v.union(
  v.literal("sent"),
  v.literal("accepted"),
  v.literal("declined"),
  v.literal("expired"),
  v.literal("cancelled"),
);

/** Institution that raised a blood request. Requestors and Red Cross are not
 * part of this policy. */
export const requestingInstitutionTypeValidator = v.union(
  v.literal("hospital"),
  v.literal("blood_bank"),
);

/**
 * Automated donor call lifecycle. `suppressed` is a deliberate decision not to
 * call (no consent, opt-out, quiet hours, retry limit, existing decline); it is
 * never reported as a delivery attempt.
 */
export const donorCallStatusValidator = v.union(
  v.literal("queued"),
  v.literal("initiated"),
  v.literal("ringing"),
  v.literal("answered"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("no_answer"),
  v.literal("busy"),
  v.literal("suppressed"),
  v.literal("opted_out"),
);

export const anomalyKindValidator = v.union(
  v.literal("demand_spike"),
  v.literal("stock_drop"),
  v.literal("sync_failure"),
  v.literal("inventory_mismatch"),
);

export const aiDatasetStageValidator = v.union(
  v.literal("raw"),
  v.literal("cleaned"),
  v.literal("processed"),
  v.literal("training"),
  v.literal("validation"),
  v.literal("testing"),
);

export const aiModelKindValidator = v.union(
  v.literal("xgboost_demand"),
  v.literal("random_forest_donor"),
  v.literal("isolation_forest"),
  v.literal("ann_donor"),
  v.literal("lstm_demand"),
  v.literal("autoencoder_inventory"),
  v.literal("cnn_research"),
);

export const aiModelStatusValidator = v.union(
  v.literal("candidate"),
  v.literal("approved"),
  v.literal("active"),
  v.literal("rolled_back"),
  v.literal("rejected"),
);

export const aiTrainingRunStatusValidator = v.union(
  v.literal("queued"),
  v.literal("running"),
  v.literal("succeeded"),
  v.literal("failed"),
  v.literal("cancelled"),
);

export const medicalDocumentKindValidator = v.union(
  v.literal("discharge_summary"),
  v.literal("blood_test_report"),
  v.literal("laboratory_report"),
  v.literal("blood_group_report"),
  v.literal("diagnosis_report"),
  v.literal("treatment_report"),
  v.literal("prescription"),
  v.literal("operation_surgery_report"),
  v.literal("medical_certificate"),
  v.literal("other_medical"),
);

export const medicalRecordActionValidator = v.union(
  v.literal("upload"),
  v.literal("view"),
  v.literal("download"),
  v.literal("search"),
  v.literal("consent_grant"),
  v.literal("consent_revoke"),
);

export const aiDatasetStatusValidator = v.union(
  v.literal("active"),
  v.literal("archived"),
  v.literal("deleted"),
);
