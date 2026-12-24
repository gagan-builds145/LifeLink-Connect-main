import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { Infer, v } from "convex/values";
import {
  admissionOutcomeValidator,
  billPaymentMethodValidator,
  familyRelationValidator,
  aiDatasetStageValidator,
  bedCountsValidator,
  bedTypeRowValidator,
  hospitalOxygenValidator,
  hospitalTypeValidator,
  clinicalEventKindValidator,
  patientAdmissionStatusValidator,
  patientDocumentKindValidator,
  bloodGroupSourceValidator,
  guardianApplicationStatusValidator,
  guardianDocumentKindValidator,
  guardianDocumentStatusValidator,
  userRolesValidator,
  medicalDocumentKindValidator,
  aiDatasetStatusValidator,
  aiModelKindValidator,
  aiModelStatusValidator,
  aiTrainingRunStatusValidator,
  ambulanceBookingStatusValidator,
  ambulanceTypeValidator,
  anomalyKindValidator,
  bloodGroupValidator,
  campStatusValidator,
  componentValidator,
  donorCallStatusValidator,
  donorInvitationStatusValidator,
  droneStatusValidator,
  flightControllerValidator,
  integrationKindValidator,
  integrationStatusValidator,
  linkStatusValidator,
  maintenanceStatusValidator,
  missionEventValidator,
  staffRoleValidator,
  missionStateValidator,
  notificationChannelValidator,
  notificationJobStatusValidator,
  notificationKindValidator,
  promoCampaignStatusValidator,
  promoFrequencyValidator,
  promoInterestValidator,
  pushCategoryValidator,
  pushDeliveryStatusValidator,
  orgMembershipStatusValidator,
  orgRoleValidator,
  orgStatusValidator,
  orgTypeValidator,
  payrollPermissionValidator,
  payrollRuleSetStatusValidator,
  payrollRuleValidator,
  payrollSettingStatusValidator,
  preflightCheckValidator,
  requestStatusValidator,
  requestorTypeValidator,
  syncModeValidator,
  transactionTypeValidator,
  transferStatusValidator,
  urgencyValidator,
  userRoleValidator,
  waypointValidator,
} from "./validators";

// Application roles. The default auth role values are kept for compatibility
// but are never assigned by LifeLink's own registration mutations.
export const ROLES = {
  ADMIN: "admin",
  COMMUNITY: "community",
  DONOR: "donor",
  /** @deprecated Legacy value, see userRoleValidator. Never assigned. */
  REQUESTOR: "requestor",
  /** Red Cross network oversight. No operating permissions. */
  RED_CROSS: "red_cross",
  /** A single blood bank facility. Inventory, confirmation, ambulance. */
  BLOOD_BANK: "blood_bank",
  HOSPITAL: "hospital",
  /** Added by a hospital only. Never offered at sign-up. */
  DOCTOR: "doctor",
  NURSE: "nurse",
  WARD_BOY: "ward_boy",
  ADMINISTRATIVE_STAFF: "administrative_staff",
  TECHNICAL_STAFF: "technical_staff",
  COMMON_STAFF: "common_staff",
  GUARDIAN: "guardian",
  DRONE_OPS: "drone_ops",
  USER: "user",
  MEMBER: "member",
} as const;

export const roleValidator = userRoleValidator;
export type Role = Infer<typeof roleValidator>;

const schema = defineSchema(
  {
    // default auth tables using convex auth.
    ...authTables, // do not remove or modify

    // the users table is the default users table that is brought in by the authTables
    users: defineTable({
      name: v.optional(v.string()), // name of the user. do not remove
      image: v.optional(v.string()), // image of the user. do not remove
      email: v.optional(v.string()), // email of the user. do not remove
      emailVerificationTime: v.optional(v.number()), // email verification time. do not remove
      isAnonymous: v.optional(v.boolean()), // is the user anonymous. do not remove

      role: v.optional(roleValidator), // server-assigned active/primary role
      // Every role granted to the account. `role` remains the active workspace
      // so existing accounts and queries keep working unchanged.
      roles: v.optional(userRolesValidator),
      organizationId: v.optional(v.id("organizations")),
      city: v.optional(v.string()),
      phone: v.optional(v.string()),
      profileCompleted: v.optional(v.boolean()),
      // One-time legacy Member ID completion. Set on the backend after the
      // location is saved and the updated Member ID is generated.
      legacyProfileCompleted: v.optional(v.boolean()),
      legacyProfileCompletedAt: v.optional(v.number()),
      suspended: v.optional(v.boolean()),
      // Profile photo uploaded by any account role (Convex file storage).
      avatarStorageId: v.optional(v.id("_storage")),
      createdAt: v.optional(v.number()),
    })
      .index("email", ["email"])
      .index("by_role", ["role"])
      .index("by_organization", ["organizationId"]),

    donorProfiles: defineTable({
      userId: v.id("users"),
      donorId: v.string(),
      fullName: v.string(),
      bloodGroup: bloodGroupValidator,
      dateOfBirth: v.string(),
      gender: v.optional(v.string()),
      phone: v.string(),
      email: v.optional(v.string()),
      address: v.string(),
      city: v.string(),
      area: v.optional(v.string()),
      preferredCenter: v.optional(v.string()),
      lastDonationDate: v.optional(v.string()),
      available: v.boolean(),
      shareContact: v.boolean(),
      // Blood group is always donor-declared unless a clinical verification
      // status is introduced separately. It is never derived from Aadhaar.
      bloodGroupSource: v.optional(bloodGroupSourceValidator),
      bloodGroupUpdatedAt: v.optional(v.number()),
      // Optional geographic and identity fields for the Member registration flow.
      state: v.optional(v.string()),
      district: v.optional(v.string()),
      pincode: v.optional(v.string()),
      memberProfileId: v.optional(v.id("memberProfiles")),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_donor_id", ["donorId"])
      .index("by_city_blood", ["city", "bloodGroup"])
      .index("by_availability", ["available"]),

    /** Permanent, unique public LifeLink IDs for accounts that present one.
     * One row per account, generated once and never changed. The format is
     * fixed per role, but an existing ID is never rewritten to a new format.
     */
    lifeLinkIds: defineTable({
      userId: v.id("users"),
      /** Stable public identifier, e.g. LL-D-0001, LL-HOSP-0001. */
      lifeLinkId: v.string(),
      roleAtCreation: v.string(),
      createdAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_life_link_id", ["lifeLinkId"]),

    /** General Member account details. Blood-donation fields stay in donorProfiles. */
    memberProfiles: defineTable({
      userId: v.id("users"),
      fullName: v.string(),
      phone: v.string(),
      dateOfBirth: v.string(),
      state: v.string(),
      district: v.string(),
      pincode: v.string(),
      /** One-way token of the Aadhaar number. The full number is never stored. */
      aadhaarToken: v.string(),
      aadhaarLast4: v.string(),
      createdAt: v.number(),
      updatedAt: v.number(),
    }).index("by_user", ["userId"]),

    /** Permanent, unique geographic Member IDs. Legacy LL-D IDs stay in lifeLinkIds. */
    memberIds: defineTable({
      userId: v.id("users"),
      memberId: v.string(),
      stateCode: v.string(),
      districtCode: v.string(),
      /** Old donor/LifeLink ID retained so historical links keep working. */
      legacyId: v.optional(v.string()),
      roleAtCreation: v.string(),
      createdAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_member_id", ["memberId"])
      .index("by_legacy_id", ["legacyId"]),

    /** Password verifier for Member accounts. Never stores plaintext. */
    memberCredentials: defineTable({
      userId: v.id("users"),
      passwordHash: v.string(),
      passwordSalt: v.string(),
      updatedAt: v.number(),
    }).index("by_user", ["userId"]),

    /** Pending email-change verification codes. Only the code hash is stored. */
    memberEmailChanges: defineTable({
      userId: v.id("users"),
      newEmail: v.string(),
      codeHash: v.string(),
      expiresAt: v.number(),
      attempts: v.number(),
      createdAt: v.number(),
    }).index("by_user", ["userId"]),

    /** Notification preferences for Member accounts. */
    memberNotificationPrefs: defineTable({
      userId: v.id("users"),
      emailUpdates: v.boolean(),
      appointmentReminders: v.boolean(),
      bloodDonationInvites: v.boolean(),
      updatedAt: v.number(),
    }).index("by_user", ["userId"]),

    /** Administrator-managed promotional carousel cards on the Member home page. */
    memberAds: defineTable({
      title: v.string(),
      description: v.string(),
      campaign: v.string(),
      imageStorageId: v.optional(v.id("_storage")),
      imageUrl: v.optional(v.string()),
      link: v.optional(v.string()),
      sortOrder: v.number(),
      active: v.boolean(),
      /** Campaign window in epoch milliseconds. Absent means no bound. */
      startsAt: v.optional(v.number()),
      endsAt: v.optional(v.number()),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_active_sort", ["active", "sortOrder"])
      .index("by_campaign", ["campaign"]),

    /** Home blood sample collection requests (diagnostic test, not blood donation). */
    bloodTestBookings: defineTable({
      userId: v.id("users"),
      memberId: v.string(),
      testId: v.string(),
      testName: v.string(),
      testKind: v.string(),
      sampleType: v.string(),
      fasting: v.string(),
      date: v.string(),
      timeSlot: v.string(),
      addressLine: v.string(),
      city: v.string(),
      state: v.string(),
      pincode: v.string(),
      phone: v.string(),
      status: v.union(
        v.literal("requested"),
        v.literal("confirmed"),
        v.literal("collected"),
        v.literal("report_ready"),
        v.literal("cancelled"),
      ),
      reference: v.string(),
      notes: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
      cancelledAt: v.optional(v.number()),
    })
      .index("by_user", ["userId"])
      .index("by_user_date", ["userId", "date"])
      .index("by_reference", ["reference"]),

    requestorProfiles: defineTable({
      userId: v.id("users"),
      requestorId: v.string(),
      fullName: v.string(),
      phone: v.string(),
      email: v.optional(v.string()),
      requestorType: requestorTypeValidator,
      city: v.string(),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_requestor_id", ["requestorId"]),

    organizations: defineTable({
      orgId: v.string(),
      type: orgTypeValidator,
      name: v.string(),
      contactPerson: v.string(),
      phone: v.string(),
      email: v.string(),
      address: v.string(),
      city: v.string(),
      area: v.optional(v.string()),
      latitude: v.optional(v.number()),
      longitude: v.optional(v.number()),
      status: orgStatusValidator,
      verifiedAt: v.optional(v.number()),
      verifiedBy: v.optional(v.string()),
      /** KPME certificate number for hospitals, stored after server validation. */
      kpmeNumber: v.optional(v.string()),
      /** Review outcome and audit link for administrator verification. */
      rejectionReason: v.optional(v.string()),
      reviewedByUserId: v.optional(v.id("users")),
      reviewedAt: v.optional(v.number()),
      createdByUserId: v.optional(v.id("users")),
      // Institutional transfer policy. Auto-allocation only happens between
      // facilities that explicitly opted in to a pre-authorised agreement.
      transferAuthorized: v.optional(v.boolean()),
      autoAllocate: v.optional(v.boolean()),
      searchRadiusKm: v.optional(v.number()),
      protectedReserveDefault: v.optional(v.number()),
      // Hospital profile photo and the departments / doctor types it offers.
      photoStorageId: v.optional(v.id("_storage")),
      departments: v.optional(v.array(v.string())),
      // Hospital basic details collected by the sign-up wizard.
      hospitalType: v.optional(hospitalTypeValidator),
      yearEstablished: v.optional(v.number()),
      state: v.optional(v.string()),
      pincode: v.optional(v.string()),
      emergencyPhone: v.optional(v.string()),
      googleMapsUrl: v.optional(v.string()),
      parking: v.optional(v.boolean()),
      cafeteria: v.optional(v.boolean()),
      open24x7: v.optional(v.boolean()),
      // Bed counts shown to donors (general ward, ICU, emergency, ...).
      beds: v.optional(bedCountsValidator),
      /** Bed types added at sign-up, including custom types and daily cost. */
      bedTypes: v.optional(v.array(bedTypeRowValidator)),
      /** Oxygen supply details collected at sign-up. */
      oxygen: v.optional(hospitalOxygenValidator),
      /** Beds currently occupied, by the same categories as `beds`. */
      bedsOccupied: v.optional(bedCountsValidator),
      /** Payroll jurisdiction defaults; detailed settings live in payrollSettings. */
      countryCode: v.optional(v.string()),
      jurisdiction: v.optional(v.string()),
      /** Explicit link created by a safe migration from legacy profile tables. */
      legacySourceKind: v.optional(
        v.union(v.literal("pharmacy_profile"), v.literal("guardian_profile")),
      ),
      legacySourceId: v.optional(v.string()),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_type", ["type"])
      .index("by_org_id", ["orgId"])
      .index("by_creator", ["createdByUserId"])
      .index("by_city", ["city"])
      .index("by_legacy_source", ["legacySourceKind", "legacySourceId"]),

    inventory: defineTable({
      organizationId: v.id("organizations"),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      unitsAvailable: v.number(),
      unitsReserved: v.number(),
      collectionDate: v.string(),
      expiryDate: v.string(),
      storageLocation: v.string(),
      batchRef: v.string(),
      lowStockThreshold: v.number(),
      verified: v.boolean(),
      // Released-for-transfusion flags are optional so existing batches keep
      // working; missing is treated as "not yet confirmed" by the allocation
      // engine, which blocks the unit until staff release it.
      screened: v.optional(v.boolean()),
      released: v.optional(v.boolean()),
      /** Units held back for this facility's own emergency cases. */
      protectedReserve: v.optional(v.number()),
      storageTempC: v.optional(v.number()),
      integrationId: v.optional(v.id("facilityIntegrations")),
      externalUnitRef: v.optional(v.string()),
      lastUpdated: v.number(),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_group_component", ["bloodGroup", "component"])
      .index("by_expiry", ["expiryDate"]),

    /**
     * Institutional request delivery receipts.
     *
     * One row per (request, recipient blood bank) recording what that bank's
     * authenticated inventory could serve at delivery time, whether a
     * notification was actually written for its staff, and — when it could not
     * serve the request — the machine-readable reason. Red Cross branches never
     * receive these rows.
     */
    requestDeliveries: defineTable({
      requestId: v.id("bloodRequests"),
      organizationId: v.id("organizations"),
      organizationName: v.string(),
      organizationType: orgTypeValidator,
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      requestedUnits: v.number(),
      eligibleUnits: v.number(),
      shortfallUnits: v.number(),
      outcome: v.union(v.literal("delivered"), v.literal("skipped")),
      skipReason: v.optional(v.string()),
      notifiedUserIds: v.array(v.id("users")),
      deliveredAt: v.number(),
      createdAt: v.number(),
    })
      .index("by_request", ["requestId"])
      .index("by_organization", ["organizationId"]),

    inventoryTransactions: defineTable({
      inventoryId: v.id("inventory"),
      organizationId: v.id("organizations"),
      type: transactionTypeValidator,
      units: v.number(),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      requestId: v.optional(v.id("bloodRequests")),
      actorUserId: v.optional(v.id("users")),
      actorRole: v.string(),
      note: v.optional(v.string()),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_request", ["requestId"]),

    // Per-request allocation of reserved units. Reservations are tracked against
    // the exact inventory batch so dispatch consumes the units that were held
    // for this request rather than unrelated free stock.
    inventoryReservations: defineTable({
      inventoryId: v.id("inventory"),
      organizationId: v.id("organizations"),
      requestId: v.id("bloodRequests"),
      units: v.number(),
      status: v.union(
        v.literal("active"),
        v.literal("consumed"),
        v.literal("released"),
      ),
      actorUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_request", ["requestId"])
      .index("by_inventory", ["inventoryId"])
      .index("by_status", ["status"]),

    // Automatic low-stock escalation. When an organization's unreserved stock
    // for a group/component falls to its threshold, the record below captures
    // the alert and every recipient the network request was pushed to.
    stockAlerts: defineTable({
      organizationId: v.id("organizations"),
      organizationType: orgTypeValidator,
      city: v.string(),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      freeUnits: v.number(),
      threshold: v.number(),
      requestedUnits: v.number(),
      level: v.union(v.literal("low"), v.literal("critical"), v.literal("out")),
      // "deadline" marks a shortfall caused by units passing their storage
      // deadline, which is raised by the daily sweep without any staff action.
      reason: v.optional(v.union(v.literal("low_stock"), v.literal("deadline"))),
      status: v.union(v.literal("open"), v.literal("resolved")),
      hospitalOrgIds: v.array(v.id("organizations")),
      redCrossOrgIds: v.array(v.id("organizations")),
      // Organizations that pressed "Offer help" on this request. Members see
      // the requesting organization's contact details from that point on.
      helpOrgIds: v.optional(v.array(v.id("organizations"))),
      donorsNotified: v.number(),
      createdAt: v.number(),
      updatedAt: v.number(),
      resolvedAt: v.optional(v.number()),
    })
      .index("by_organization", ["organizationId"])
      .index("by_status", ["status"]),

    bloodRequests: defineTable({
      requestId: v.string(),
      /** Client-generated retry key; a double submit returns the same request. */
      clientRequestId: v.optional(v.string()),
      source: v.union(
        v.literal("hospital"),
        v.literal("blood_bank"),
      ),
      createdByUserId: v.optional(v.id("users")),
      createdByOrgId: v.optional(v.id("organizations")),
      requestorName: v.string(),
      requestorType: requestorTypeValidator,
      requesterPhone: v.string(),
      requesterEmail: v.optional(v.string()),
      patientName: v.string(),
      patientRef: v.string(),
      patientAge: v.optional(v.number()),
      hospitalName: v.string(),
      /**
       * The requesting institution. Despite the legacy name this is set for both
       * hospital- and blood-bank-originated requests: it is the single
       * server-side link to the verified organization that owns the request.
       */
      hospitalOrgId: v.optional(v.id("organizations")),
      /** Explicit institution type, copied from the verified organization. */
      requestingInstitutionType: v.optional(
        v.union(v.literal("hospital"), v.literal("blood_bank")),
      ),
      /** Verified registered institution name, copied from the organization. */
      requestingInstitutionName: v.optional(v.string()),
      city: v.string(),
      area: v.optional(v.string()),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      units: v.number(),
      requiredBy: v.number(),
      urgency: urgencyValidator,
      reason: v.string(),
      doctorName: v.optional(v.string()),
      doctorContact: v.optional(v.string()),
      documentId: v.optional(v.id("documentMetadata")),
      consent: v.boolean(),
      status: requestStatusValidator,
      assignedOrgId: v.optional(v.id("organizations")),
      verifiedById: v.optional(v.id("users")),
      verifiedAt: v.optional(v.number()),
      rejectionReason: v.optional(v.string()),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_request_id", ["requestId"])
      .index("by_creator", ["createdByUserId"])
      .index("by_status", ["status"])
      .index("by_city", ["city"])
      .index("by_assigned_org", ["assignedOrgId"])
      .index("by_hospital_org", ["hospitalOrgId"])
      .index("by_client_request", ["createdByUserId", "clientRequestId"]),

    requestStatusHistory: defineTable({
      requestId: v.id("bloodRequests"),
      status: requestStatusValidator,
      actorUserId: v.optional(v.id("users")),
      actorRole: v.string(),
      note: v.optional(v.string()),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    }).index("by_request", ["requestId"]),

    donorOffers: defineTable({
      requestId: v.id("bloodRequests"),
      donorUserId: v.id("users"),
      donorProfileId: v.id("donorProfiles"),
      note: v.optional(v.string()),
      status: v.union(v.literal("offered"), v.literal("withdrawn"), v.literal("accepted")),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_request", ["requestId"])
      .index("by_donor", ["donorUserId"]),

    donations: defineTable({
      donorProfileId: v.id("donorProfiles"),
      donorUserId: v.id("users"),
      organizationId: v.optional(v.id("organizations")),
      campId: v.optional(v.id("bloodCamps")),
      donationDate: v.string(),
      component: componentValidator,
      units: v.number(),
      recordedByUserId: v.id("users"),
      note: v.optional(v.string()),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_donor_user", ["donorUserId"])
      .index("by_organization", ["organizationId"]),

    bloodCamps: defineTable({
      organizationId: v.id("organizations"),
      title: v.string(),
      description: v.string(),
      venue: v.string(),
      city: v.string(),
      /** Optional location detail for more accurate camp distances. */
      pincode: v.optional(v.string()),
      latitude: v.optional(v.number()),
      longitude: v.optional(v.number()),
      date: v.string(),
      startTime: v.string(),
      endTime: v.string(),
      capacity: v.number(),
      organizer: v.string(),
      status: campStatusValidator,
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_date", ["date"])
      .index("by_status", ["status"]),

    campRegistrations: defineTable({
      campId: v.id("bloodCamps"),
      userId: v.id("users"),
      status: v.union(
        v.literal("registered"),
        v.literal("cancelled"),
        v.literal("donated"),
      ),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_camp", ["campId"])
      .index("by_user", ["userId"]),

    homeDonationRequests: defineTable({
      userId: v.id("users"),
      fullName: v.string(),
      phone: v.string(),
      address: v.string(),
      city: v.string(),
      pincode: v.string(),
      preferredDate: v.string(),
      timeSlot: v.string(),
      note: v.optional(v.string()),
      status: v.union(
        v.literal("requested"),
        v.literal("scheduled"),
        v.literal("completed"),
        v.literal("cancelled"),
      ),
      createdAt: v.number(),
      updatedAt: v.number(),
    }).index("by_user", ["userId"]),

    documentMetadata: defineTable({
      storageId: v.id("_storage"),
      uploadedByUserId: v.id("users"),
      requestId: v.optional(v.id("bloodRequests")),
      fileName: v.string(),
      contentType: v.string(),
      size: v.number(),
      // Guardian onboarding documents. Files stay in Convex storage; only the
      // metadata below is queryable, and admin-only reads go through
      // documents.getUrl.
      purpose: v.optional(
        v.union(
          v.literal("blood_request"),
          v.literal("guardian_onboarding"),
          v.literal("donor_medical_record"),
        ),
      ),
      guardianUserId: v.optional(v.id("users")),
      /** For donor medical records: the donor who owns this document. */
      donorUserId: v.optional(v.id("users")),
      ambulanceId: v.optional(v.id("ambulances")),
      documentKind: v.optional(
        v.union(guardianDocumentKindValidator, medicalDocumentKindValidator),
      ),
      /** For donor medical records: the clinical document date (e.g. 2026-01-15). */
      expiryDate: v.optional(v.string()),
      /** Uploading hospital's recorded doctor name, where applicable. */
      doctorName: v.optional(v.string()),
      /** Uploading hospital's notes about the document. */
      notes: v.optional(v.string()),
      status: v.optional(guardianDocumentStatusValidator),
      reviewNote: v.optional(v.string()),
      /** Quarantine state. Only a clean scan may be opened or reviewed. */
      scanStatus: v.optional(
        v.union(
          v.literal("pending"),
          v.literal("scanning"),
          v.literal("clean"),
          v.literal("infected"),
          v.literal("error"),
        ),
      ),
      scanEngine: v.optional(v.string()),
      scannedAt: v.optional(v.number()),
      scanSignature: v.optional(v.string()),
      scanError: v.optional(v.string()),
      scanAttempts: v.optional(v.number()),
      createdAt: v.number(),
    })
      .index("by_uploader", ["uploadedByUserId"])
      .index("by_request", ["requestId"])
      .index("by_guardian", ["guardianUserId"])
      .index("by_ambulance", ["ambulanceId"])
      .index("by_donor", ["donorUserId"])
      .index("by_donor_record", ["donorUserId", "documentKind"])
      .index("by_purpose", ["purpose"]),

    notifications: defineTable({
      userId: v.id("users"),
      title: v.string(),
      body: v.string(),
      kind: notificationKindValidator,
      requestId: v.optional(v.id("bloodRequests")),
      link: v.optional(v.string()),
      read: v.boolean(),
      /** Stops duplicate in-app rows for retried/idempotent operations. */
      dedupeKey: v.optional(v.string()),
      /** Push category used to respect per-category preferences. */
      category: v.optional(pushCategoryValidator),
      createdAt: v.number(),
    })
      .index("by_user", ["userId", "read"])
      .index("by_dedupe", ["dedupeKey"]),

    /** Web Push device subscriptions. Secrets stay server-side only. */
    pushSubscriptions: defineTable({
      userId: v.id("users"),
      endpoint: v.string(),
      p256dh: v.string(),
      auth: v.string(),
      userAgent: v.optional(v.string()),
      platform: v.optional(v.string()),
      installed: v.optional(v.boolean()),
      active: v.boolean(),
      failureCount: v.number(),
      lastStatusCode: v.optional(v.number()),
      deactivatedReason: v.optional(v.string()),
      deactivatedAt: v.optional(v.number()),
      createdAt: v.number(),
      updatedAt: v.number(),
      lastAttemptAt: v.optional(v.number()),
      lastSuccessAt: v.optional(v.number()),
    })
      .index("by_user", ["userId"])
      .index("by_endpoint", ["endpoint"]),

    /** Per-account push preferences. Promotional push is opt-in. */
    pushPreferences: defineTable({
      userId: v.id("users"),
      enabled: v.boolean(),
      categories: v.object({
        appointments: v.boolean(),
        ambulance: v.boolean(),
        lab: v.boolean(),
        bloodDonation: v.boolean(),
        prescriptions: v.boolean(),
        bills: v.boolean(),
        hospitalStaff: v.boolean(),
        announcements: v.boolean(),
      }),
      promotionalEnabled: v.boolean(),
      promotionalInterests: v.array(v.string()),
      promotionalFrequency: promoFrequencyValidator,
      updatedAt: v.number(),
    }).index("by_user", ["userId"]),

    /** Reliable Web Push outbox, one row per (notification, device). */
    pushDeliveries: defineTable({
      userId: v.id("users"),
      notificationId: v.optional(v.id("notifications")),
      subscriptionId: v.id("pushSubscriptions"),
      idempotencyKey: v.string(),
      category: pushCategoryValidator,
      title: v.string(),
      body: v.string(),
      url: v.string(),
      tag: v.string(),
      ackToken: v.optional(v.string()),
      status: pushDeliveryStatusValidator,
      attempts: v.number(),
      lastStatusCode: v.optional(v.number()),
      lastError: v.optional(v.string()),
      nextAttemptAt: v.optional(v.number()),
      createdAt: v.number(),
      attemptedAt: v.optional(v.number()),
      acceptedAt: v.optional(v.number()),
      displayedAt: v.optional(v.number()),
    })
      .index("by_status", ["status", "nextAttemptAt"])
      .index("by_user_created", ["userId", "createdAt"])
      .index("by_subscription", ["subscriptionId", "status"])
      .index("by_idempotency", ["idempotencyKey"]),

    /** Admin-reviewed promotional campaigns, stored apart from service alerts. */
    promoPushCampaigns: defineTable({
      title: v.string(),
      body: v.string(),
      advertiserName: v.string(),
      interest: promoInterestValidator,
      destinationPath: v.string(),
      terms: v.string(),
      eligibility: v.string(),
      startAt: v.number(),
      endAt: v.number(),
      status: promoCampaignStatusValidator,
      createdByUserId: v.id("users"),
      approvedByUserId: v.optional(v.id("users")),
      approvedAt: v.optional(v.number()),
      sentAt: v.optional(v.number()),
      createdAt: v.number(),
      updatedAt: v.number(),
    }).index("by_status", ["status"]),

    /** Per-recipient campaign log used to enforce frequency and opt-outs. */
    promoPushLog: defineTable({
      campaignId: v.id("promoPushCampaigns"),
      userId: v.id("users"),
      notificationId: v.optional(v.id("notifications")),
      createdAt: v.number(),
    })
      .index("by_user_created", ["userId", "createdAt"])
      .index("by_campaign_user", ["campaignId", "userId"]),

    auditLogs: defineTable({
      actorUserId: v.optional(v.id("users")),
      /** Department dashboard session that performed the action. Never a token. */
      actorSessionId: v.optional(v.string()),
      actorRole: v.string(),
      action: v.string(),
      entityType: v.string(),
      entityId: v.string(),
      detail: v.string(),
      organizationId: v.optional(v.id("organizations")),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_actor", ["actorUserId"])
      .index("by_organization", ["organizationId"]),

    contactMessages: defineTable({
      name: v.string(),
      email: v.string(),
      subject: v.string(),
      message: v.string(),
      createdAt: v.number(),
    }).index("by_email", ["email"]),

    /* ---------------------------------------------------------------- *
     * Facility integration layer
     * ---------------------------------------------------------------- */
    facilityIntegrations: defineTable({
      organizationId: v.id("organizations"),
      kind: integrationKindValidator,
      label: v.string(),
      baseUrl: v.optional(v.string()),
      authScheme: v.union(
        v.literal("api_key"),
        v.literal("bearer"),
        v.literal("basic"),
        v.literal("none"),
      ),
      /** Env var name only. Secrets are never stored in the database. */
      credentialEnvVar: v.optional(v.string()),
      syncMode: syncModeValidator,
      status: integrationStatusValidator,
      /** Explicitly labels adapters that return sample data. */
      isMock: v.boolean(),
      lastSyncAt: v.optional(v.number()),
      lastSyncStatus: v.optional(
        v.union(
          v.literal("never"),
          v.literal("success"),
          v.literal("partial"),
          v.literal("failed"),
          v.literal("unconfigured"),
        ),
      ),
      lastError: v.optional(v.string()),
      recordsLastSync: v.optional(v.number()),
      configNote: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_status", ["status"]),

    facilitySyncRuns: defineTable({
      integrationId: v.id("facilityIntegrations"),
      organizationId: v.id("organizations"),
      startedAt: v.number(),
      finishedAt: v.optional(v.number()),
      status: v.union(
        v.literal("running"),
        v.literal("success"),
        v.literal("partial"),
        v.literal("failed"),
      ),
      source: v.union(v.literal("mock"), v.literal("live")),
      recordsRead: v.number(),
      recordsApplied: v.number(),
      error: v.optional(v.string()),
      isMock: v.boolean(),
      actorUserId: v.optional(v.id("users")),
    })
      .index("by_organization", ["organizationId"])
      .index("by_integration", ["integrationId"]),

    transferAgreements: defineTable({
      requestingOrgId: v.id("organizations"),
      supplyingOrgId: v.id("organizations"),
      status: v.union(v.literal("active"), v.literal("suspended")),
      autoAllocate: v.boolean(),
      maxUnitsPerRequest: v.number(),
      note: v.optional(v.string()),
      createdByUserId: v.optional(v.id("users")),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_requesting", ["requestingOrgId"])
      .index("by_supplying", ["supplyingOrgId"]),

    /* ---------------------------------------------------------------- *
     * Verified transfer receipts
     * ---------------------------------------------------------------- */
    transferReceipts: defineTable({
      transferId: v.id("transfers"),
      requestId: v.optional(v.id("bloodRequests")),
      receivingOrgId: v.id("organizations"),
      supplyingOrgId: v.id("organizations"),
      /** New batch written to the receiving facility's inventory ledger. */
      inventoryId: v.id("inventory"),
      units: v.number(),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      /** Clinical and custody checks completed by the receiving facility. */
      labelVerified: v.boolean(),
      screeningAndReleaseConfirmed: v.boolean(),
      temperatureOk: v.boolean(),
      packagingIntact: v.boolean(),
      crossMatchConfirmed: v.boolean(),
      note: v.optional(v.string()),
      evidenceCode: v.optional(v.string()),
      receivedByUserId: v.id("users"),
      receivedByRole: v.string(),
      isDemo: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_transfer", ["transferId"])
      .index("by_request", ["requestId"]),

    transfers: defineTable({
      transferId: v.string(),
      requestId: v.optional(v.id("bloodRequests")),
      requestingOrgId: v.id("organizations"),
      supplyingOrgId: v.id("organizations"),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      units: v.number(),
      status: transferStatusValidator,
      reservationIds: v.array(v.id("inventoryReservations")),
      agreementId: v.optional(v.id("transferAgreements")),
      droneMissionId: v.optional(v.id("droneMissions")),
      auto: v.boolean(),
      initiatedByUserId: v.optional(v.id("users")),
      note: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
      dispatchedAt: v.optional(v.number()),
      receivedAt: v.optional(v.number()),
    })
      .index("by_requesting", ["requestingOrgId"])
      .index("by_supplying", ["supplyingOrgId"])
      .index("by_request", ["requestId"])
      .index("by_status", ["status"]),

    /* ---------------------------------------------------------------- *
     * Drone logistics
     * ---------------------------------------------------------------- */
    droneBases: defineTable({
      organizationId: v.id("organizations"),
      name: v.string(),
      city: v.string(),
      latitude: v.number(),
      longitude: v.number(),
      status: v.union(v.literal("active"), v.literal("inactive")),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_status", ["status"]),

    drones: defineTable({
      droneId: v.string(),
      baseId: v.id("droneBases"),
      organizationId: v.id("organizations"),
      model: v.string(),
      manufacturer: v.string(),
      maxPayloadKg: v.number(),
      batteryCapacityWh: v.number(),
      maxRangeKm: v.number(),
      cruiseSpeedKmh: v.number(),
      batteryPct: v.number(),
      status: droneStatusValidator,
      flightController: flightControllerValidator,
      linkStatus: linkStatusValidator,
      gpsAvailable: v.boolean(),
      maintenanceStatus: maintenanceStatusValidator,
      containerReady: v.boolean(),
      containerTempC: v.number(),
      currentLat: v.number(),
      currentLng: v.number(),
      lastSeenAt: v.number(),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_base", ["baseId"])
      .index("by_organization", ["organizationId"])
      .index("by_status", ["status"])
      .index("by_drone_id", ["droneId"]),

    droneMissions: defineTable({
      missionId: v.string(),
      transferId: v.optional(v.id("transfers")),
      droneId: v.id("drones"),
      pickupOrgId: v.id("organizations"),
      dropoffOrgId: v.id("organizations"),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      units: v.number(),
      payloadKg: v.number(),
      state: missionStateValidator,
      /** Always true in this deployment: no real aircraft is commanded. */
      simulated: v.boolean(),
      route: v.array(waypointValidator),
      outboundKm: v.number(),
      returnKm: v.number(),
      totalKm: v.number(),
      preflight: v.array(preflightCheckValidator),
      preflightPassed: v.boolean(),
      weather: v.object({
        windKmh: v.number(),
        precipitationPct: v.number(),
        visibilityKm: v.number(),
        temperatureC: v.number(),
        source: v.union(
          v.literal("simulated"),
          v.literal("manual"),
          v.literal("provider"),
        ),
        observedAt: v.number(),
      }),
      airspace: v.object({
        routeAuthorized: v.boolean(),
        authorizationRef: v.optional(v.string()),
        simulated: v.boolean(),
        zoneIds: v.array(v.string()),
      }),
      containerTempC: v.number(),
      batteryAtDispatch: v.optional(v.number()),
      estimatedDurationMin: v.number(),
      telemetry: v.optional(
        v.object({
          lat: v.number(),
          lng: v.number(),
          altitudeM: v.number(),
          speedKmh: v.number(),
          batteryPct: v.number(),
          tempC: v.number(),
          linkStatus: linkStatusValidator,
          seq: v.number(),
          updatedAt: v.number(),
          simulated: v.boolean(),
        }),
      ),
      stateHistory: v.array(missionEventValidator),
      failure: v.optional(
        v.object({
          kind: v.string(),
          at: v.number(),
          detail: v.string(),
        }),
      ),
      /** Handoff code the receiver must present; never shown to the sender. */
      deliveryCode: v.optional(v.string()),
      deliveryEvidence: v.optional(
        v.object({
          code: v.string(),
          method: v.union(
            v.literal("handoff_code"),
            v.literal("supervisor_override"),
          ),
          confirmedByUserId: v.id("users"),
          confirmedAt: v.number(),
          note: v.optional(v.string()),
        }),
      ),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.number(),
      dispatchedAt: v.optional(v.number()),
      deliveredAt: v.optional(v.number()),
      completedAt: v.optional(v.number()),
      note: v.optional(v.string()),
    })
      .index("by_drone", ["droneId"])
      .index("by_state", ["state"])
      .index("by_transfer", ["transferId"])
      .index("by_pickup", ["pickupOrgId"])
      .index("by_dropoff", ["dropoffOrgId"]),

    missionEvents: defineTable({
      missionId: v.id("droneMissions"),
      fromState: v.optional(missionStateValidator),
      toState: missionStateValidator,
      at: v.number(),
      actorUserId: v.optional(v.id("users")),
      note: v.optional(v.string()),
      isSimulated: v.boolean(),
    }).index("by_mission", ["missionId"]),

    airspaceZones: defineTable({
      name: v.string(),
      kind: v.union(v.literal("restricted"), v.literal("corridor")),
      centerLat: v.number(),
      centerLng: v.number(),
      radiusKm: v.number(),
      source: v.union(v.literal("simulated"), v.literal("published")),
      active: v.boolean(),
      note: v.optional(v.string()),
      createdAt: v.number(),
    }).index("by_kind", ["kind"]),

    /* ---------------------------------------------------------------- *
     * Donor fallback and consent
     * ---------------------------------------------------------------- */
    donorConsents: defineTable({
      donorUserId: v.id("users"),
      donorProfileId: v.id("donorProfiles"),
      shareLocation: v.boolean(),
      grantedAt: v.number(),
      expiresAt: v.number(),
      revokedAt: v.optional(v.number()),
      updatedAt: v.number(),
      /**
       * Explicit, separately revocable consent to receive automated donation
       * request phone calls. Absent/false means the donor is never called.
       */
      automatedCallsConsent: v.optional(v.boolean()),
      automatedCallsConsentAt: v.optional(v.number()),
      /** Permanent opt-out timestamp; set only by the donor. */
      automatedCallsOptOutAt: v.optional(v.number()),
    })
      .index("by_donor", ["donorUserId"])
      .index("by_profile", ["donorProfileId"]),

    /**
     * One row per automated donor call attempt. Holds the exact script inputs
     * used (verified institution name, blood group, official website URL) and
     * the provider status timeline. phoneMasked never stores the full number.
     */
    donorCallLogs: defineTable({
      invitationId: v.optional(v.id("donorInvitations")),
      requestId: v.optional(v.id("bloodRequests")),
      requestingOrgId: v.id("organizations"),
      requestingInstitutionType: v.union(
        v.literal("hospital"),
        v.literal("blood_bank"),
      ),
      /** Verified registered institution name used in the spoken script. */
      requestingInstitutionName: v.string(),
      donorUserId: v.id("users"),
      donorProfileId: v.id("donorProfiles"),
      phoneMasked: v.string(),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      urgency: v.string(),
      /** Resolved from server configuration when the call is placed. */
      websiteUrl: v.optional(v.string()),
      scriptVersion: v.string(),
      language: v.string(),
      provider: v.string(),
      providerCallId: v.optional(v.string()),
      status: donorCallStatusValidator,
      attempt: v.number(),
      /** Why a call was suppressed instead of placed. */
      suppressionReason: v.optional(v.string()),
      error: v.optional(v.string()),
      /** Idempotency key: one live call per invitation. */
      dedupeKey: v.string(),
      consentVerifiedAt: v.optional(v.number()),
      createdAt: v.number(),
      updatedAt: v.number(),
      initiatedAt: v.optional(v.number()),
      answeredAt: v.optional(v.number()),
      endedAt: v.optional(v.number()),
      nextAttemptAt: v.optional(v.number()),
    })
      .index("by_invitation", ["invitationId"])
      .index("by_request", ["requestId"])
      .index("by_donor", ["donorUserId"])
      .index("by_status", ["status"])
      .index("by_dedupe", ["dedupeKey"])
      .index("by_provider_call", ["providerCallId"]),

    /**
     * Community-side activity that cannot be derived from another record:
     * availability flips and profile/consent edits. Everything else in the
     * unified activity centre is derived from the real request, donation,
     * invitation and transfer rows, so this table stays small.
     */
    communityActivity: defineTable({
      userId: v.id("users"),
      kind: v.union(
        v.literal("availability"),
        v.literal("consent"),
        v.literal("donor_profile"),
        v.literal("requestor_profile"),
      ),
      title: v.string(),
      detail: v.optional(v.string()),
      createdAt: v.number(),
    }).index("by_user", ["userId"]),

    /**
     * Medical-record sharing consent. A donor grants a specific hospital
     * permission to view a specific document, or all of the donor's records,
     * for a bounded time. Consent is revocable and never implies identity
     * disclosure outside the authorized hospital.
     */
    donorMedicalConsents: defineTable({
      donorUserId: v.id("users"),
      donorProfileId: v.id("donorProfiles"),
      hospitalOrgId: v.id("organizations"),
      scope: v.union(
        v.literal("all_records"),
        v.literal("specific_document"),
      ),
      documentId: v.optional(v.id("documentMetadata")),
      grantedAt: v.number(),
      expiresAt: v.number(),
      revokedAt: v.optional(v.number()),
      updatedAt: v.number(),
    })
      .index("by_donor", ["donorUserId"])
      .index("by_hospital", ["hospitalOrgId"])
      .index("by_document", ["documentId"])
      .index("by_active", ["donorUserId", "hospitalOrgId"]),

    /**
     * Medical-record access log. Every view/download/upload/search is recorded
     * here so the donor and administrators can see who touched which record and
     * when. This is immutable audit history and is never deleted. `recordId` and
     * `donorProfileId` are optional so non-document actions (search, consent grant/
     * revoke) can be logged without a specific record.
     */
    medicalRecordAccessLogs: defineTable({
      recordId: v.optional(v.id("documentMetadata")),
      donorUserId: v.id("users"),
      donorProfileId: v.optional(v.id("donorProfiles")),
      actorUserId: v.id("users"),
      actorRole: v.string(),
      hospitalOrgId: v.optional(v.id("organizations")),
      action: v.union(
        v.literal("upload"),
        v.literal("view"),
        v.literal("download"),
        v.literal("search"),
        v.literal("consent_grant"),
        v.literal("consent_revoke"),
      ),
      detail: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("by_record", ["recordId"])
      .index("by_donor", ["donorUserId"])
      .index("by_actor", ["actorUserId"])
      .index("by_hospital", ["hospitalOrgId"])
      .index("by_action", ["action"]),

    donorInvitations: defineTable({
      requestId: v.optional(v.id("bloodRequests")),
      stockAlertId: v.optional(v.id("stockAlerts")),
      requestingOrgId: v.id("organizations"),
      donorUserId: v.id("users"),
      donorProfileId: v.id("donorProfiles"),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      units: v.number(),
      distanceKm: v.optional(v.number()),
      responseProbability: v.optional(v.number()),
      /** Python Random Forest provenance; absent when only distance fallback was used. */
      responseModel: v.optional(v.string()),
      responseModelVersion: v.optional(v.string()),
      responseModelSynthetic: v.optional(v.boolean()),
      responseExplanation: v.optional(v.string()),
      predictedAt: v.optional(v.number()),
      status: donorInvitationStatusValidator,
      note: v.optional(v.string()),
      idempotencyKey: v.string(),
      createdAt: v.number(),
      respondedAt: v.optional(v.number()),
      appointmentAt: v.optional(v.number()),
      donationCenterOrgId: v.optional(v.id("organizations")),
    })
      .index("by_donor", ["donorUserId"])
      .index("by_request", ["requestId"])
      .index("by_status", ["status"])
      .index("by_idempotency", ["idempotencyKey"]),

    /* ---------------------------------------------------------------- *
     * Prediction, anomaly and notification delivery records
     * ---------------------------------------------------------------- */
    demandForecasts: defineTable({
      organizationId: v.optional(v.id("organizations")),
      scope: v.union(v.literal("hospital"), v.literal("network")),
      bloodGroup: bloodGroupValidator,
      component: componentValidator,
      runAt: v.number(),
      model: v.string(),
      /** Version reported by the Python model registry. */
      modelVersion: v.optional(v.string()),
      /** True when the training data was synthetic/demo, never hospital data. */
      syntheticData: v.optional(v.boolean()),
      datasetLabel: v.optional(v.string()),
      dataDays: v.optional(v.number()),
      status: v.union(v.literal("ok"), v.literal("insufficient_data")),
      sampleSize: v.number(),
      metrics: v.optional(
        v.object({
          mae: v.number(),
          rmse: v.number(),
          baselineMae: v.number(),
          baselineRmse: v.number(),
          trainSize: v.number(),
          holdoutSize: v.number(),
          meanActual: v.number(),
        }),
      ),
      confidence: v.optional(v.number()),
      confidenceLabel: v.optional(
        v.union(v.literal("high"), v.literal("medium"), v.literal("low")),
      ),
      explanation: v.string(),
      horizons: v.object({
        h24: v.union(v.number(), v.null()),
        h7: v.union(v.number(), v.null()),
        h30: v.union(v.number(), v.null()),
      }),
    })
      .index("by_organization", ["organizationId"])
      .index("by_group", ["bloodGroup", "component"]),

    /** Model registry: versioned artifacts so predictions are reproducible. */
    mlModels: defineTable({
      kind: v.union(v.literal("donor_response"), v.literal("demand_forecast")),
      version: v.string(),
      trainedAt: v.number(),
      sampleSize: v.number(),
      payload: v.string(),
      metricsJson: v.string(),
      active: v.boolean(),
    }).index("by_kind", ["kind", "active"]),

    /** AI dataset and object-storage metadata. Payloads stay in S3/Parquet. */
    aiDatasets: defineTable({
      datasetKey: v.string(),
      version: v.string(),
      stage: aiDatasetStageValidator,
      format: v.union(v.literal("parquet"), v.literal("csv"), v.literal("json")),
      objectKey: v.string(),
      sizeBytes: v.number(),
      rowCount: v.optional(v.number()),
      checksumSha256: v.string(),
      synthetic: v.boolean(),
      containsPhi: v.boolean(),
      source: v.string(),
      schemaJson: v.string(),
      retentionDays: v.number(),
      lineage: v.optional(v.string()),
      status: aiDatasetStatusValidator,
      createdAt: v.number(),
      createdByUserId: v.optional(v.id("users")),
    })
      .index("by_dataset", ["datasetKey", "version"])
      .index("by_stage", ["stage", "createdAt"])
      .index("by_checksum", ["checksumSha256"])
      .index("by_status", ["status", "createdAt"]),

    /** Versioned model artifact references. Artifacts live in object storage. */
    aiModelArtifacts: defineTable({
      modelKind: aiModelKindValidator,
      version: v.string(),
      datasetKey: v.string(),
      datasetVersion: v.string(),
      framework: v.string(),
      artifactKey: v.string(),
      artifactFormat: v.union(
        v.literal("keras"),
        v.literal("joblib"),
        v.literal("json"),
        v.literal("onnx"),
        v.literal("safetensors"),
      ),
      sizeBytes: v.number(),
      checksumSha256: v.string(),
      preprocessingKey: v.optional(v.string()),
      evaluationKey: v.optional(v.string()),
      metricsJson: v.string(),
      trainingConfigJson: v.string(),
      status: aiModelStatusValidator,
      trainedAt: v.number(),
      approvedByUserId: v.optional(v.id("users")),
      approvedAt: v.optional(v.number()),
      /** Stated purpose so an artifact is never mistaken for a clinical decider. */
      purpose: v.optional(v.string()),
      /** `verified` requires an artifact checksum and stored evaluation metrics. */
      validationStatus: v.optional(
        v.union(v.literal("verified"), v.literal("unverified")),
      ),
      /** Only an administrator sets `deployed` after live inference is proven. */
      deploymentStatus: v.optional(
        v.union(v.literal("not_deployed"), v.literal("deployed")),
      ),
      createdAt: v.number(),
    })
      .index("by_kind", ["modelKind", "status"])
      .index("by_dataset", ["datasetKey", "datasetVersion"])
      .index("by_status", ["status", "createdAt"]),

    aiTrainingRuns: defineTable({
      runKey: v.string(),
      modelKind: aiModelKindValidator,
      modelVersion: v.string(),
      datasetKey: v.string(),
      datasetVersion: v.string(),
      status: aiTrainingRunStatusValidator,
      startedAt: v.optional(v.number()),
      finishedAt: v.optional(v.number()),
      durationSeconds: v.optional(v.number()),
      configJson: v.string(),
      metricsJson: v.optional(v.string()),
      logsKey: v.optional(v.string()),
      artifactKey: v.optional(v.string()),
      error: v.optional(v.string()),
      createdAt: v.number(),
      createdByUserId: v.optional(v.id("users")),
    })
      .index("by_run", ["runKey"])
      .index("by_status", ["status", "createdAt"])
      .index("by_kind", ["modelKind", "createdAt"]),

    aiStorageSnapshots: defineTable({
      capturedAt: v.number(),
      provider: v.string(),
      bucket: v.string(),
      capacityBytes: v.number(),
      usedBytes: v.number(),
      objectCount: v.number(),
      thresholdPct: v.number(),
      needsExpansion: v.boolean(),
      byStageJson: v.string(),
      reportJson: v.string(),
    }).index("by_captured", ["capturedAt"]),

    aiPredictionSummaries: defineTable({
      modelKind: aiModelKindValidator,
      modelVersion: v.string(),
      windowStart: v.number(),
      windowEnd: v.number(),
      predictionCount: v.number(),
      errorCount: v.number(),
      p50LatencyMs: v.optional(v.number()),
      p95LatencyMs: v.optional(v.number()),
      synthetic: v.boolean(),
      updatedAt: v.number(),
    })
      .index("by_model", ["modelKind", "modelVersion"])
      .index("by_window", ["windowStart"]),

    // Operational telemetry for calls the Convex backend actually made to the
    // Python ML service. One row per model per UTC day. No payloads, donor or
    // patient identifiers are stored here.
    mlInferenceLog: defineTable({
      modelKind: aiModelKindValidator,
      modelVersion: v.string(),
      windowStart: v.number(),
      okCount: v.number(),
      errorCount: v.number(),
      fallbackCount: v.number(),
      latencySamplesMs: v.array(v.number()),
      lastSuccessAt: v.optional(v.number()),
      lastErrorAt: v.optional(v.number()),
      synthetic: v.boolean(),
      updatedAt: v.number(),
    })
      .index("by_model_window", ["modelKind", "windowStart"])
      .index("by_window", ["windowStart"]),

    aiRetentionRuns: defineTable({
      policy: v.string(),
      startedAt: v.number(),
      finishedAt: v.optional(v.number()),
      status: v.union(v.literal("running"), v.literal("succeeded"), v.literal("failed")),
      scannedBytes: v.number(),
      deletedBytes: v.number(),
      deletedObjects: v.number(),
      reportJson: v.string(),
    }).index("by_started", ["startedAt"]),

    anomalyEvents: defineTable({
      organizationId: v.optional(v.id("organizations")),
      kind: anomalyKindValidator,
      severity: v.union(v.literal("warning"), v.literal("critical")),
      observed: v.number(),
      expected: v.number(),
      zScore: v.optional(v.number()),
      at: v.number(),
      note: v.string(),
      acknowledged: v.boolean(),
      /** Set when the finding came from the Python Isolation Forest service. */
      bloodGroup: v.optional(bloodGroupValidator),
      component: v.optional(componentValidator),
      modelVersion: v.optional(v.string()),
      syntheticData: v.optional(v.boolean()),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_acknowledged", ["acknowledged"]),

    notificationJobs: defineTable({
      userId: v.id("users"),
      notificationId: v.optional(v.id("notifications")),
      channel: notificationChannelValidator,
      recipient: v.string(),
      subject: v.string(),
      body: v.string(),
      /** Which animated header this email uses. Absent means the default. */
      emailTemplate: v.optional(
        v.union(
          v.literal("signin"),
          v.literal("invitation"),
          v.literal("appointment"),
          v.literal("request"),
          v.literal("camp"),
        ),
      ),
      idempotencyKey: v.string(),
      status: notificationJobStatusValidator,
      attempts: v.number(),
      lastError: v.optional(v.string()),
      /** Backoff timestamp; absent means the job is immediately eligible. */
      nextAttemptAt: v.optional(v.number()),
      /** Provider-side message id when delivery was accepted. */
      providerMessageId: v.optional(v.string()),
      createdAt: v.number(),
      sentAt: v.optional(v.number()),
    })
      .index("by_status", ["status"])
      .index("by_user", ["userId"])
      .index("by_idempotency", ["idempotencyKey"]),

    guardianProfiles: defineTable({
      userId: v.id("users"),
      companyName: v.string(),
      contactPerson: v.string(),
      phone: v.string(),
      city: v.string(),
      address: v.string(),
      online: v.boolean(),
      /** Legacy review flag kept in sync for existing queries. */
      documentsStatus: v.union(
        v.literal("pending"),
        v.literal("verified"),
        v.literal("rejected"),
      ),
      /** Full Phase 3 onboarding lifecycle. Absent on legacy profiles. */
      status: v.optional(guardianApplicationStatusValidator),
      email: v.optional(v.string()),
      dateOfBirth: v.optional(v.string()),
      preferredLanguage: v.optional(v.string()),
      residentialAddress: v.optional(v.string()),
      emergencyContactName: v.optional(v.string()),
      emergencyContactPhone: v.optional(v.string()),
      profilePhotoDocumentId: v.optional(v.id("documentMetadata")),
      driver: v.optional(
        v.object({
          fullName: v.string(),
          phone: v.string(),
          licenceNumber: v.string(),
          licenceCategory: v.string(),
          licenceIssueDate: v.optional(v.string()),
          licenceExpiryDate: v.string(),
          issuingAuthority: v.optional(v.string()),
          experienceYears: v.optional(v.number()),
          available: v.boolean(),
          licenceFrontDocumentId: v.optional(v.id("documentMetadata")),
          licenceBackDocumentId: v.optional(v.id("documentMetadata")),
          photoDocumentId: v.optional(v.id("documentMetadata")),
        }),
      ),
      service: v.optional(
        v.object({
          bls: v.boolean(),
          als: v.boolean(),
          oxygen: v.boolean(),
          stretcher: v.boolean(),
          wheelchairAccessible: v.boolean(),
          firstAid: v.boolean(),
          emergencyEquipment: v.string(),
          operatingArea: v.string(),
          operatingHours: v.string(),
          emergencyContact: v.string(),
          notes: v.optional(v.string()),
        }),
      ),
      /** Bank details are deliberately limited to a masked reference. */
      payout: v.optional(
        v.object({
          accountHolderName: v.string(),
          bankName: v.string(),
          accountNumberLast4: v.string(),
          ifsc: v.string(),
          verificationNote: v.optional(v.string()),
        }),
      ),
      linkedDonorId: v.optional(v.string()),
      submittedAt: v.optional(v.number()),
      reviewedAt: v.optional(v.number()),
      reviewedByUserId: v.optional(v.id("users")),
      reviewNote: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_status", ["status"]),

    donorBloodGroupHistory: defineTable({
      donorProfileId: v.id("donorProfiles"),
      donorUserId: v.id("users"),
      previousGroup: v.optional(bloodGroupValidator),
      newGroup: bloodGroupValidator,
      source: bloodGroupSourceValidator,
      changedByUserId: v.id("users"),
      note: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("by_profile", ["donorProfileId"])
      .index("by_donor", ["donorUserId"]),

    /** Immutable administrator decisions on Guardian applications. */
    guardianReviewEvents: defineTable({
      guardianProfileId: v.id("guardianProfiles"),
      guardianUserId: v.id("users"),
      adminUserId: v.id("users"),
      previousStatus: v.optional(guardianApplicationStatusValidator),
      newStatus: guardianApplicationStatusValidator,
      reason: v.string(),
      createdAt: v.number(),
    }).index("by_guardian", ["guardianUserId"]),

    ambulances: defineTable({
      guardianUserId: v.id("users"),
      registrationNumber: v.string(),
      model: v.string(),
      type: ambulanceTypeValidator,
      capacity: v.number(),
      driverName: v.string(),
      driverPhone: v.string(),
      driverLicenseRef: v.optional(v.string()),
      documentRef: v.optional(v.string()),
      documentId: v.optional(v.id("documentMetadata")),
      // Phase 3 onboarding details (all optional for legacy vehicles).
      make: v.optional(v.string()),
      manufacturingYear: v.optional(v.number()),
      colour: v.optional(v.string()),
      vehicleType: v.optional(v.string()),
      frontPhotoDocumentId: v.optional(v.id("documentMetadata")),
      rearPhotoDocumentId: v.optional(v.id("documentMetadata")),
      sidePhotoDocumentId: v.optional(v.id("documentMetadata")),
      insuranceExpiryDate: v.optional(v.string()),
      fitnessExpiryDate: v.optional(v.string()),
      pucExpiryDate: v.optional(v.string()),
      permitExpiryDate: v.optional(v.string()),
      ambulanceAuthorizationExpiryDate: v.optional(v.string()),
      availability: v.optional(v.boolean()),
      available: v.boolean(),
      latitude: v.optional(v.number()),
      longitude: v.optional(v.number()),
      lastLocationAt: v.optional(v.number()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_guardian", ["guardianUserId"])
      .index("by_available", ["available"]),

    ambulanceBookings: defineTable({
      bookingRef: v.string(),
      requesterUserId: v.id("users"),
      requesterRole: v.string(),
      patientName: v.optional(v.string()),
      pickupLabel: v.string(),
      pickupLat: v.number(),
      pickupLng: v.number(),
      destinationLabel: v.string(),
      destinationLat: v.optional(v.number()),
      destinationLng: v.optional(v.number()),
      ambulanceType: v.optional(ambulanceTypeValidator),
      notes: v.optional(v.string()),
      status: ambulanceBookingStatusValidator,
      targetAmbulanceId: v.optional(v.id("ambulances")),
      assignedAmbulanceId: v.optional(v.id("ambulances")),
      assignedGuardianUserId: v.optional(v.id("users")),
      driverName: v.optional(v.string()),
      driverPhone: v.optional(v.string()),
      estimatedDistanceKm: v.optional(v.number()),
      estimatedEtaMinutes: v.optional(v.number()),
      estimatedFare: v.optional(v.number()),
      cancellationReason: v.optional(v.string()),
      /** Bounded emergency re-matching state. */
      searchExpiresAt: v.optional(v.number()),
      rematchAttempts: v.optional(v.number()),
      nextRematchAt: v.optional(v.number()),
      rematchExhaustedAt: v.optional(v.number()),
      clientRequestId: v.string(),
      requestedAt: v.number(),
      acceptedAt: v.optional(v.number()),
      completedAt: v.optional(v.number()),
      cancelledAt: v.optional(v.number()),
      updatedAt: v.number(),
    })
      .index("by_requester", ["requesterUserId"])
      .index("by_guardian", ["assignedGuardianUserId"])
      .index("by_target_ambulance", ["targetAmbulanceId"])
      .index("by_status", ["status"])
      .index("by_client_request", ["clientRequestId"]),

    ambulanceBookingEvents: defineTable({
      bookingId: v.id("ambulanceBookings"),
      status: ambulanceBookingStatusValidator,
      actorUserId: v.id("users"),
      actorRole: v.string(),
      note: v.string(),
      latitude: v.optional(v.number()),
      longitude: v.optional(v.number()),
      createdAt: v.number(),
    }).index("by_booking", ["bookingId"]),

    /** A pharmacy account that can read medicine receipts by member ID. */
    pharmacyProfiles: defineTable({
      userId: v.id("users"),
      name: v.string(),
      licenceNumber: v.string(),
      phone: v.string(),
      city: v.string(),
      address: v.string(),
      createdAt: v.number(),
      updatedAt: v.number(),
    }).index("by_user", ["userId"]),

    /* ---------------------------------------------------------------- *
     * Hospital admin, staff, payroll, admissions and billing
     * ---------------------------------------------------------------- */

    /** Hospital admin password (salted hash). OTP is always also required. */
    hospitalAdminSettings: defineTable({
      organizationId: v.id("organizations"),
      passwordHash: v.string(),
      passwordSalt: v.string(),
      updatedByUserId: v.optional(v.id("users")),
      updatedAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /** One-time codes for the hospital admin page. Only a salted hash is stored. */
    hospitalAdminOtps: defineTable({
      organizationId: v.id("organizations"),
      userId: v.id("users"),
      codeHash: v.string(),
      codeSalt: v.string(),
      expiresAt: v.number(),
      attempts: v.number(),
      consumedAt: v.optional(v.number()),
      createdAt: v.number(),
    }).index("by_org_user", ["organizationId", "userId"]),

    /** Unlocked hospital admin sessions (short-lived, per account and org). */
    hospitalAdminSessions: defineTable({
      organizationId: v.id("organizations"),
      userId: v.id("users"),
      expiresAt: v.number(),
      createdAt: v.number(),
    }).index("by_org_user", ["organizationId", "userId"]),

    /** Employee types and their payroll rules, set by the hospital admin. */
    hospitalEmployeeTypes: defineTable({
      organizationId: v.id("organizations"),
      key: v.string(),
      name: v.string(),
      pfPercent: v.number(),
      insurancePercent: v.number(),
      otherPercent: v.number(),
      paidHolidaysPerYear: v.number(),
      paidLeavesPerYear: v.number(),
      paidLeaveTypes: v.array(v.string()),
      defaultAnnualSalary: v.optional(v.number()),
      isBuiltIn: v.boolean(),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_org_key", ["organizationId", "key"]),

    /** Staff leave records. Paid days never cut salary; unpaid days do. */
    staffLeaveRequests: defineTable({
      organizationId: v.id("organizations"),
      staffProfileId: v.id("doctorProfiles"),
      staffUserId: v.id("users"),
      staffId: v.string(),
      staffName: v.string(),
      leaveType: v.string(),
      fromDate: v.string(),
      toDate: v.string(),
      days: v.number(),
      paidDays: v.number(),
      unpaidDays: v.number(),
      reason: v.optional(v.string()),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_staff", ["staffProfileId"]),

    /**
     * Legacy monthly salary ledger rows. Existing rows are preserved as
     * read-only history. Phase 1 blocks new rows and does not treat these as
     * verified payment evidence.
     */
    salaryPayments: defineTable({
      organizationId: v.id("organizations"),
      staffProfileId: v.id("doctorProfiles"),
      staffUserId: v.id("users"),
      staffId: v.string(),
      staffName: v.string(),
      staffRole: v.string(),
      month: v.string(),
      annualSalary: v.number(),
      gross: v.number(),
      pf: v.number(),
      insurance: v.number(),
      other: v.number(),
      unpaidLeaveDays: v.number(),
      unpaidLeaveDeduction: v.number(),
      net: v.number(),
      method: v.literal("lifelink"),
      status: v.literal("paid"),
      note: v.optional(v.string()),
      paidByUserId: v.optional(v.id("users")),
      paidAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_org_month", ["organizationId", "month"])
      .index("by_staff", ["staffProfileId"]),

    /** Monthly auto-debit instruction (legacy, disabled in Phase 1). */
    payrollSchedules: defineTable({
      organizationId: v.id("organizations"),
      dayOfMonth: v.number(),
      time: v.string(),
      enabled: v.boolean(),
      lastRunMonth: v.optional(v.string()),
      updatedByUserId: v.optional(v.id("users")),
      updatedAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /* ---------------------------------------------------------------- *
     * LifeLink Payroll Phase 1: organisation membership and security
     * ---------------------------------------------------------------- */

    /**
     * Shared organisation membership. A user can hold one membership per
     * organisation and can belong to several organisations safely. Payroll
     * access is granted per membership, never from users.organizationId alone.
     */
    organizationMembers: defineTable({
      organizationId: v.id("organizations"),
      userId: v.id("users"),
      /** Linked existing doctorProfiles row, when this member is also staff. */
      staffProfileId: v.optional(v.id("doctorProfiles")),
      status: orgMembershipStatusValidator,
      role: orgRoleValidator,
      permissions: v.array(payrollPermissionValidator),
      invitedByUserId: v.optional(v.id("users")),
      invitedAt: v.optional(v.number()),
      expiresAt: v.optional(v.number()),
      activatedAt: v.optional(v.number()),
      suspendedAt: v.optional(v.number()),
      revokedAt: v.optional(v.number()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_org_user", ["organizationId", "userId"])
      .index("by_user", ["userId"])
      .index("by_organization", ["organizationId"])
      .index("by_org_status", ["organizationId", "status"])
      .index("by_staff_profile", ["staffProfileId"]),

    /**
     * Organisation payroll activation and jurisdiction configuration. No
     * payroll access exists until an authorised member activates this row.
     */
    payrollSettings: defineTable({
      organizationId: v.id("organizations"),
      status: payrollSettingStatusValidator,
      countryCode: v.string(),
      jurisdiction: v.string(),
      currency: v.string(),
      /** Integer minor units: paise for INR, cents for USD, etc. */
      moneyScale: v.number(),
      activatedAt: v.optional(v.number()),
      activatedByUserId: v.optional(v.id("users")),
      suspendedAt: v.optional(v.number()),
      updatedAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /**
     * Versioned, effective-dated statutory rule configuration. No PF, ESI,
     * professional tax or TDS rates are hardcoded; legal values must be stored
     * in explicit rule-set versions for each country and jurisdiction.
     */
    payrollRuleSets: defineTable({
      countryCode: v.string(),
      jurisdiction: v.string(),
      version: v.string(),
      effectiveFrom: v.string(),
      effectiveTo: v.optional(v.string()),
      status: payrollRuleSetStatusValidator,
      currency: v.string(),
      rules: v.array(payrollRuleValidator),
      notes: v.optional(v.string()),
      createdByUserId: v.optional(v.id("users")),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_jurisdiction_status", ["countryCode", "jurisdiction", "status"])
      .index("by_jurisdiction_effective", [
        "countryCode",
        "jurisdiction",
        "effectiveFrom",
      ]),

    /** Append-only payroll audit events with masked before/after metadata. */
    payrollAuditEvents: defineTable({
      organizationId: v.id("organizations"),
      actorUserId: v.optional(v.id("users")),
      actorLabel: v.optional(v.string()),
      eventType: v.string(),
      targetType: v.string(),
      targetId: v.string(),
      changes: v.optional(
        v.array(
          v.object({
            field: v.string(),
            before: v.optional(v.string()),
            after: v.optional(v.string()),
          }),
        ),
      ),
      detail: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_org_created", ["organizationId", "createdAt"])
      .index("by_actor", ["actorUserId"]),

    /** Patient admitted to one hospital. */
    patientAdmissions: defineTable({
      organizationId: v.id("organizations"),
      donorUserId: v.id("users"),
      donorProfileId: v.id("donorProfiles"),
      donorId: v.string(),
      patientName: v.string(),
      phone: v.string(),
      email: v.optional(v.string()),
      address: v.string(),
      city: v.string(),
      bloodGroup: bloodGroupValidator,
      gender: v.optional(v.string()),
      dateOfBirth: v.string(),
      roomNumber: v.string(),
      ward: v.optional(v.string()),
      disease: v.string(),
      doctorProfileId: v.optional(v.id("doctorProfiles")),
      doctorId: v.optional(v.string()),
      doctorName: v.optional(v.string()),
      hasInsurance: v.boolean(),
      insurerName: v.optional(v.string()),
      status: patientAdmissionStatusValidator,
      outcome: v.optional(admissionOutcomeValidator),
      notes: v.optional(v.string()),
      dischargeNotes: v.optional(v.string()),
      admittedAt: v.number(),
      dischargedAt: v.optional(v.number()),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_donor_id", ["donorId"])
      .index("by_donor_user", ["donorUserId"])
      .index("by_org_status", ["organizationId", "status"]),

    /** Documents uploaded by this hospital for a patient (never donor history). */
    hospitalPatientDocuments: defineTable({
      organizationId: v.id("organizations"),
      donorUserId: v.id("users"),
      donorProfileId: v.id("donorProfiles"),
      donorId: v.string(),
      admissionId: v.optional(v.id("patientAdmissions")),
      uploadedByUserId: v.id("users"),
      storageId: v.id("_storage"),
      fileName: v.string(),
      contentType: v.string(),
      kind: patientDocumentKindValidator,
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_org_donor", ["organizationId", "donorUserId"])
      .index("by_donor_user", ["donorUserId"])
      .index("by_admission", ["admissionId"]),

    /** Bill created by the hospital for a patient and sent to the member ID. */
    hospitalBills: defineTable({
      organizationId: v.id("organizations"),
      admissionId: v.optional(v.id("patientAdmissions")),
      /** Account that owns the member ID, so the bill reaches the donor and family. */
      donorUserId: v.optional(v.id("users")),
      donorId: v.string(),
      patientName: v.string(),
      billNumber: v.string(),
      items: v.array(
        v.object({
          service: v.string(),
          quantity: v.number(),
          rate: v.number(),
          amount: v.number(),
        }),
      ),
      subtotal: v.number(),
      discount: v.number(),
      taxPercent: v.number(),
      tax: v.number(),
      /** Payable amount shown to the donor and family. Can be edited after payment. */
      total: v.number(),
      /** Difference added or removed when the payable amount is edited directly. */
      adjustment: v.optional(v.number()),
      notes: v.optional(v.string()),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.optional(v.number()),
      editedAt: v.optional(v.number()),
      editedByUserId: v.optional(v.id("users")),
    })
      .index("by_organization", ["organizationId"])
      .index("by_donor_id", ["donorId"])
      .index("by_donor_user", ["donorUserId"])
      .index("by_admission", ["admissionId"]),

    /** Payments against a hospital bill: LifeLink Pay by donor/family or cash by hospital. */
    hospitalBillPayments: defineTable({
      organizationId: v.id("organizations"),
      billId: v.id("hospitalBills"),
      donorId: v.string(),
      amount: v.number(),
      method: billPaymentMethodValidator,
      paidByUserId: v.id("users"),
      paidByName: v.string(),
      /** Relation of the paying family member, when paid by connected family. */
      payerRelation: v.optional(v.string()),
      note: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("by_bill", ["billId"])
      .index("by_organization", ["organizationId"])
      .index("by_donor_id", ["donorId"]),

    /** Family link request between two LifeLink accounts. Accepted links build the family tree. */
    familyConnections: defineTable({
      requesterUserId: v.id("users"),
      requesterName: v.string(),
      requesterLifeLinkId: v.string(),
      memberUserId: v.id("users"),
      memberName: v.string(),
      memberLifeLinkId: v.string(),
      relation: familyRelationValidator,
      status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("declined")),
      createdAt: v.number(),
      respondedAt: v.optional(v.number()),
    })
      .index("by_requester", ["requesterUserId"])
      .index("by_member", ["memberUserId"]),

    /**
     * Private information request, like an Instagram private account follow
     * request. A family member must ask before seeing bills and reports, and
     * the owner must accept. `relation` is the requester's relation to the owner.
     */
    familyInfoRequests: defineTable({
      requesterUserId: v.id("users"),
      requesterName: v.string(),
      requesterLifeLinkId: v.string(),
      targetUserId: v.id("users"),
      targetName: v.string(),
      targetLifeLinkId: v.string(),
      relation: v.optional(v.string()),
      status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("declined")),
      createdAt: v.number(),
      respondedAt: v.optional(v.number()),
    })
      .index("by_pair", ["requesterUserId", "targetUserId"])
      .index("by_requester", ["requesterUserId"])
      .index("by_target", ["targetUserId"]),

    /**
     * Achievement uploaded by the hospital admin or reception desk. People are
     * tagged by their own IDs (member ID / LifeLink ID or staff ID).
     */
    hospitalAchievements: defineTable({
      organizationId: v.id("organizations"),
      title: v.string(),
      description: v.string(),
      achievedOn: v.optional(v.string()),
      imageStorageId: v.optional(v.id("_storage")),
      imageContentType: v.optional(v.string()),
      tags: v.array(
        v.object({
          id: v.string(),
          name: v.string(),
          kind: v.union(v.literal("donor"), v.literal("staff"), v.literal("account")),
          label: v.string(),
          userId: v.optional(v.id("users")),
        }),
      ),
      createdByUserId: v.id("users"),
      createdByName: v.string(),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_created", ["createdAt"]),

    /** Hospital bill layout: prefix, tax, footer and uploaded format file. */
    hospitalBillingSettings: defineTable({
      organizationId: v.id("organizations"),
      billPrefix: v.string(),
      taxPercent: v.number(),
      footerNote: v.optional(v.string()),
      templateStorageId: v.optional(v.id("_storage")),
      templateName: v.optional(v.string()),
      updatedByUserId: v.optional(v.id("users")),
      updatedAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /** Equipment bought by the hospital. */
    hospitalEquipment: defineTable({
      organizationId: v.id("organizations"),
      name: v.string(),
      quantity: v.number(),
      cost: v.number(),
      purchasedAt: v.string(),
      vendor: v.optional(v.string()),
      notes: v.optional(v.string()),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /** Operations and births recorded by the hospital for its stats. */
    hospitalClinicalEvents: defineTable({
      organizationId: v.id("organizations"),
      kind: clinicalEventKindValidator,
      date: v.string(),
      patientName: v.optional(v.string()),
      doctorProfileId: v.optional(v.id("doctorProfiles")),
      doctorId: v.optional(v.string()),
      doctorName: v.optional(v.string()),
      notes: v.optional(v.string()),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /** What donors see when they search for this hospital. */
    hospitalPublicSettings: defineTable({
      organizationId: v.id("organizations"),
      listed: v.boolean(),
      showBeds: v.boolean(),
      showDoctors: v.boolean(),
      showPhone: v.boolean(),
      showAddress: v.boolean(),
      description: v.optional(v.string()),
      updatedByUserId: v.optional(v.id("users")),
      updatedAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /** A doctor linked to a nurse or ward boy of the same hospital. */
    doctorStaffConnections: defineTable({
      organizationId: v.id("organizations"),
      doctorProfileId: v.id("doctorProfiles"),
      doctorUserId: v.id("users"),
      doctorId: v.string(),
      staffProfileId: v.id("doctorProfiles"),
      staffId: v.string(),
      staffUserId: v.id("users"),
      staffName: v.string(),
      staffRole: v.string(),
      createdAt: v.number(),
    })
      .index("by_doctor_profile", ["doctorProfileId"])
      .index("by_doctor_staff", ["doctorProfileId", "staffProfileId"]),

    /** Medicine task a doctor sends to a nurse or ward boy of the same hospital. */
    staffCareTasks: defineTable({
      organizationId: v.id("organizations"),
      doctorProfileId: v.id("doctorProfiles"),
      doctorUserId: v.id("users"),
      doctorId: v.string(),
      doctorName: v.string(),
      staffProfileId: v.id("doctorProfiles"),
      staffId: v.string(),
      staffUserId: v.id("users"),
      staffName: v.string(),
      staffRole: v.string(),
      donorId: v.string(),
      patientName: v.string(),
      medicine: v.string(),
      note: v.optional(v.string()),
      status: v.union(v.literal("pending"), v.literal("given")),
      completedAt: v.optional(v.number()),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_staff_user", ["staffUserId"])
      .index("by_staff_profile", ["staffProfileId"]),

    /** Doctor's appointment hours for one date, set by the receptionist. */
    doctorSchedules: defineTable({
      organizationId: v.id("organizations"),
      doctorProfileId: v.id("doctorProfiles"),
      doctorId: v.string(),
      doctorName: v.string(),
      date: v.string(),
      startTime: v.string(),
      endTime: v.string(),
      slotMinutes: v.number(),
      updatedByUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_org_date", ["organizationId", "date"])
      .index("by_doctor_date", ["doctorProfileId", "date"]),

    /** Appointment booked by the hospital receptionist for one doctor. */
    doctorAppointments: defineTable({
      organizationId: v.id("organizations"),
      doctorProfileId: v.id("doctorProfiles"),
      doctorId: v.string(),
      doctorName: v.string(),
      date: v.string(),
      time: v.string(),
      patientName: v.string(),
      donorId: v.optional(v.string()),
      phone: v.optional(v.string()),
      reason: v.optional(v.string()),
      status: v.union(v.literal("booked"), v.literal("cancelled")),
      /** Set when a signed-in member books through appointment discovery. */
      userId: v.optional(v.id("users")),
      createdByUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_org_date", ["organizationId", "date"])
      .index("by_doctor_date", ["doctorProfileId", "date"])
      .index("by_user", ["userId"])
      .index("by_donor_id", ["donorId"]),

    /** Daily presence of hospital staff, marked by the receptionist. */
    staffAttendance: defineTable({
      organizationId: v.id("organizations"),
      staffProfileId: v.id("doctorProfiles"),
      staffId: v.string(),
      staffName: v.string(),
      staffRole: v.string(),
      date: v.string(),
      present: v.boolean(),
      markedByUserId: v.id("users"),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_org_date", ["organizationId", "date"])
      .index("by_staff_date", ["staffProfileId", "date"]),

    /* ---------------------------------------------------------------- *
     * Hospital department dashboards (admin, billing, lab, pharmacy, reception)
     * ---------------------------------------------------------------- */

    /**
     * One row per default hospital department dashboard. Each row carries the
     * dashboard ID shown only on the hospital admin page, the password set by
     * the hospital admin and the data connection settings. Department staff
     * sign in on a common login page with the dashboard ID and password.
     */
    hospitalDepartmentDashboards: defineTable({
      organizationId: v.id("organizations"),
      key: v.union(
        v.literal("administration_billing"),
        v.literal("laboratory"),
        v.literal("pharmacy"),
        v.literal("reception"),
      ),
      name: v.string(),
      dashboardId: v.string(),
      passwordHash: v.optional(v.string()),
      passwordSalt: v.optional(v.string()),
      passwordUpdatedAt: v.optional(v.number()),
      /** For whom the dashboard data is connected (for example this hospital only). */
      dataScope: v.string(),
      /** What type of data the dashboard shows or extracts. */
      dataTypes: v.array(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_org_key", ["organizationId", "key"])
      .index("by_dashboard_id", ["dashboardId"]),

    /** Short-lived sessions created by the common department login page. */
    hospitalDepartmentSessions: defineTable({
      dashboardRowId: v.id("hospitalDepartmentDashboards"),
      organizationId: v.id("organizations"),
      key: v.union(
        v.literal("administration_billing"),
        v.literal("laboratory"),
        v.literal("pharmacy"),
        v.literal("reception"),
      ),
      tokenHash: v.string(),
      expiresAt: v.number(),
      createdAt: v.number(),
    })
      .index("by_token_hash", ["tokenHash"])
      .index("by_dashboard_row", ["dashboardRowId"]),

    /**
     * Short-lived upload authorisation issued to a laboratory dashboard
     * session. The report file can attach only with the matching token and
     * only once.
     */
    hospitalDepartmentUploads: defineTable({
      organizationId: v.id("organizations"),
      dashboardRowId: v.id("hospitalDepartmentDashboards"),
      sessionId: v.id("hospitalDepartmentSessions"),
      key: v.literal("laboratory"),
      uploadTokenHash: v.string(),
      expiresAt: v.number(),
      usedAt: v.optional(v.number()),
      storageId: v.optional(v.id("_storage")),
      createdAt: v.number(),
    })
      .index("by_token_hash", ["uploadTokenHash"])
      .index("by_dashboard_row", ["dashboardRowId"])
      .index("by_storage_id", ["storageId"]),

    /** Laboratory reports uploaded by the laboratory dashboard and stored by member ID. */
    hospitalLabReports: defineTable({
      organizationId: v.id("organizations"),
      donorId: v.string(),
      /** Present for donor profiles. Member accounts without a donor profile have no row here. */
      donorProfileId: v.optional(v.id("donorProfiles")),
      donorUserId: v.id("users"),
      patientName: v.string(),
      testName: v.string(),
      reportDate: v.string(),
      summary: v.string(),
      resultStatus: v.optional(v.string()),
      fileName: v.optional(v.string()),
      contentType: v.optional(v.string()),
      storageId: v.optional(v.id("_storage")),
      uploadedByLabel: v.string(),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_org_donor", ["organizationId", "donorId"])
      .index("by_donor_user", ["donorUserId"])
      .index("by_donor_id", ["donorId"])
      .index("by_storage_id", ["storageId"]),

    /** Medicines dispensed by the hospital pharmacy dashboard, used for sales counts. */
    pharmacyDispenses: defineTable({
      organizationId: v.id("organizations"),
      donorId: v.string(),
      receiptId: v.optional(v.id("medicineReceipts")),
      items: v.array(
        v.object({
          name: v.string(),
          quantity: v.number(),
        }),
      ),
      totalUnits: v.number(),
      dispensedByLabel: v.string(),
      createdAt: v.number(),
    })
      .index("by_organization", ["organizationId"])
      .index("by_org_donor", ["organizationId", "donorId"])
      .index("by_org_receipt", ["organizationId", "receiptId"]),

    /**
     * One row per doctor per hospital. A hospital adds a doctor by email and
     * member ID; the hospital creates the doctor ID from its own name.
     *
     * A doctor who works at more than one hospital has one row for each, and
     * `active` marks the hospital the doctor is currently working in.
     */
    doctorProfiles: defineTable({
      userId: v.id("users"),
      /** e.g. APO-DOC-0001. The first three letters come from the hospital. */
      doctorId: v.string(),
      hospitalOrgId: v.id("organizations"),
      hospitalName: v.string(),
      /** The doctor's own donor LifeLink ID, given by the hospital. */
      donorId: v.string(),
      fullName: v.string(),
      email: v.string(),
      active: v.boolean(),
      /** Staff category. Missing values (older rows) are treated as "doctor". */
      staffRole: v.optional(staffRoleValidator),
      /** Employee type key for salary rules. Absent means the staff role key. */
      employeeTypeKey: v.optional(v.string()),
      /** HR and contact details entered by the hospital admin. */
      phone: v.optional(v.string()),
      dateOfBirth: v.optional(v.string()),
      annualSalary: v.optional(v.number()),
      /** Doctors are shown to donors unless the hospital hides them. */
      publicVisible: v.optional(v.boolean()),
      // Public-facing details entered by the hospital.
      photoStorageId: v.optional(v.id("_storage")),
      /** Doctor type: Specialist, Surgeon, Duty doctor, Consultant, ... */
      specialty: v.optional(v.string()),
      experienceYears: v.optional(v.number()),
      achievements: v.optional(v.string()),
      operationsCount: v.optional(v.number()),
      // Staff details collected by the hospital sign-up wizard.
      qualification: v.optional(v.string()),
      registrationNumber: v.optional(v.string()),
      /** Verification state for doctors and nurses. Missing legacy rows are approved. */
      verificationStatus: v.optional(
        v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
      ),
      rejectionReason: v.optional(v.string()),
      reviewedByUserId: v.optional(v.id("users")),
      reviewedAt: v.optional(v.number()),
      department: v.optional(v.string()),
      consultationTimings: v.optional(v.string()),
      shiftTimings: v.optional(v.string()),
      employmentType: v.optional(v.string()),
      joiningDate: v.optional(v.string()),
      availabilityStatus: v.optional(v.string()),
      designation: v.optional(v.string()),
      staffCategory: v.optional(v.string()),
      jobRole: v.optional(v.string()),
      gender: v.optional(v.string()),
      shift: v.optional(v.string()),
      attendanceStatus: v.optional(v.string()),
      leaveStatus: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("by_user", ["userId"])
      .index("by_doctor_id", ["doctorId"])
      .index("by_hospital", ["hospitalOrgId"]),

    /**
     * Medicine receipt written by a hospital doctor for one donor. The pharmacy
     * finds it by the donor's LifeLink ID; nothing else about the donor is
     * stored or shown here.
     */
    medicineReceipts: defineTable({
      donorId: v.string(),
      hospitalOrgId: v.id("organizations"),
      issuedByUserId: v.id("users"),
      /** Doctor ID of the issuing doctor, when one was selected. */
      doctorId: v.optional(v.string()),
      doctorName: v.string(),
      items: v.array(
        v.object({
          name: v.string(),
          dose: v.string(),
          quantity: v.string(),
          instructions: v.optional(v.string()),
        }),
      ),
      createdAt: v.number(),
    })
      .index("by_donor_id", ["donorId"])
      .index("by_doctor_id", ["doctorId"]),

    /** Hospital-set daily doctor-appointment tokens and attend requirements. */
    hospitalTokenSettings: defineTable({
      organizationId: v.id("organizations"),
      /** Total appointment tokens the hospital takes in one day. */
      tokensPerDay: v.number(),
      /** Queue start time, HH:MM in IST. Defaults to 09:00. */
      startTime: v.optional(v.string()),
      /** What the donor must bring or do at the hospital. */
      requirements: v.string(),
      updatedByUserId: v.optional(v.id("users")),
      updatedAt: v.number(),
    }).index("by_organization", ["organizationId"]),

    /** One donor appointment at a hospital, with its queue token number. */
    hospitalAppointments: defineTable({
      organizationId: v.id("organizations"),
      userId: v.id("users"),
      donorProfileId: v.optional(v.id("donorProfiles")),
      /** Local day the token is for, YYYY-MM-DD. */
      date: v.string(),
      /** Queue position for that day, starting at 1. */
      tokenNumber: v.number(),
      status: v.union(v.literal("booked"), v.literal("cancelled")),
      /** Requirements shown to the donor when they booked. */
      requirements: v.string(),
      /** When hospital staff entered this member ID at the desk. */
      servedAt: v.optional(v.number()),
      /**
       * Travel distance in km, worked out once at booking time from the donor's
       * browser location or, failing that, the donor's city. The exact
       * coordinates are never stored.
       */
      distanceKm: v.optional(v.number()),
      createdAt: v.number(),
      updatedAt: v.number(),
    })
      .index("by_organization_date", ["organizationId", "date"])
      .index("by_user", ["userId"]),

    counters: defineTable({
      key: v.string(),
      value: v.number(),
    }).index("by_key", ["key"]),

    rateLimits: defineTable({
      key: v.string(),
      count: v.number(),
      windowStartedAt: v.number(),
    }).index("by_key", ["key"]),

    vehicleLookupResults: defineTable({
      guardianUserId: v.id("users"),
      registrationNumber: v.string(),
      manufacturer: v.optional(v.string()),
      make: v.optional(v.string()),
      model: v.optional(v.string()),
      variant: v.optional(v.string()),
      vehicleCategory: v.optional(v.string()),
      vehicleClass: v.optional(v.string()),
      fuelType: v.optional(v.string()),
      registrationDate: v.optional(v.string()),
      registrationState: v.optional(v.string()),
      rtoCode: v.optional(v.string()),
      registrationValidityDate: v.optional(v.string()),
      fitnessExpiryDate: v.optional(v.string()),
      insuranceExpiryDate: v.optional(v.string()),
      pucExpiryDate: v.optional(v.string()),
      seatingCapacity: v.optional(v.number()),
      engineCapacityCc: v.optional(v.number()),
      source: v.optional(v.string()),
      lookedUpAt: v.optional(v.number()),
      providerName: v.optional(v.string()),
      createdAt: v.number(),
    })
      .index("by_guardian", ["guardianUserId"])
      .index("by_registration_number", ["registrationNumber"])
      .index("by_looked_up_at", ["lookedUpAt"]),

    /**
     * Security event ledger. Records suspicious activity, authentication
     * failures, authorization denials, rate-limit events and service-auth
     * failures. Intentionally does not store patient names, donor contacts,
     * tokens or OTP codes. Admins review this from the security monitoring
     * dashboard; operational audit detail still lives in auditLogs.
     */
    securityEvents: defineTable({
      kind: v.union(
        v.literal("auth_failure"),
        v.literal("brute_force_suspect"),
        v.literal("otp_rate_limited"),
        v.literal("unauthorized_access"),
        v.literal("cross_user_access_denied"),
        v.literal("malformed_request"),
        v.literal("oversized_request"),
        v.literal("inventory_transfer_denied"),
        v.literal("ml_auth_failure"),
        v.literal("drone_command_denied"),
        v.literal("drone_command_replay_suspect"),
        v.literal("waf_blocked"),
        v.literal("rate_limited"),
      ),
      severity: v.union(v.literal("low"), v.literal("medium"), v.literal("high"), v.literal("critical")),
      service: v.union(
        v.literal("web"),
        v.literal("auth"),
        v.literal("convex_api"),
        v.literal("ml_service"),
        v.literal("drone_ops"),
        v.literal("integration"),
      ),
      clientRef: v.optional(v.string()),
      reason: v.string(),
      summary: v.string(),
      entityType: v.optional(v.string()),
      entityId: v.optional(v.string()),
      organizationId: v.optional(v.id("organizations")),
      actedByAdminId: v.optional(v.id("users")),
      resolvedAt: v.optional(v.number()),
      createdAt: v.number(),
    })
      .index("by_kind", ["kind"])
      .index("by_service", ["service"])
      .index("by_organization", ["organizationId"])
      .index("by_created", ["createdAt"])
      .index("by_unresolved", ["actedByAdminId"]),
  },
  {
    schemaValidation: false,
  },
);

export default schema;
