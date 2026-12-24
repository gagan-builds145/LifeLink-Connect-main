import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { audit, nextSequentialId, notifyUser, requireText, requireUser } from "./lib/helpers";
import { assertMemberProfileCompleted } from "./lib/memberCompletion";
import { memberIdForUser } from "./lib/memberIdentity";
import { istNowParts, validYmd } from "./lib/hospitalAdmin";
import { normalizeIndianPhone } from "../lib/memberValidation";
import {
  BLOOD_TEST_CATALOG,
  BLOOD_TEST_MAX_ADVANCE_DAYS,
  BLOOD_TEST_TIME_SLOTS,
  HOME_COLLECTION_NOTE,
  findBloodTest,
  isBloodTestTimeSlot,
} from "../lib/bloodTests";

const ACTIVE_STATUSES = ["requested", "confirmed"] as const;

function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

/** Available tests and packages for home blood sample collection. */
export const listCatalog = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return {
      tests: BLOOD_TEST_CATALOG,
      timeSlots: [...BLOOD_TEST_TIME_SLOTS],
      maxAdvanceDays: BLOOD_TEST_MAX_ADVANCE_DAYS,
      note: HOME_COLLECTION_NOTE,
      today: istNowParts(Date.now()).date,
    };
  },
});

/** Bookings owned by the signed-in Member only. */
export const myBookings = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const rows = await ctx.db
      .query("bloodTestBookings")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  },
});

/** Requests a home visit slot for blood sample collection. */
export const bookHomeCollection = mutation({
  args: {
    testId: v.string(),
    date: v.string(),
    timeSlot: v.string(),
    addressLine: v.string(),
    city: v.string(),
    state: v.string(),
    pincode: v.string(),
    phone: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const memberId = await memberIdForUser(ctx, user._id);
    if (!memberId) {
      throw new Error("Complete your Member profile before booking a home sample collection.");
    }
    const test = findBloodTest(args.testId.trim());
    if (!test) throw new Error("Select an available blood test or package.");

    const today = istNowParts(Date.now()).date;
    if (!validYmd(args.date)) throw new Error("Pick a valid collection date.");
    if (args.date < today) throw new Error("The collection date cannot be in the past.");
    const lastDate = addDays(today, BLOOD_TEST_MAX_ADVANCE_DAYS);
    if (args.date > lastDate) {
      throw new Error(`Choose a date within the next ${BLOOD_TEST_MAX_ADVANCE_DAYS} days.`);
    }
    const timeSlot = args.timeSlot.trim();
    if (!isBloodTestTimeSlot(timeSlot)) {
      throw new Error("Choose an available home collection time slot.");
    }

    const addressLine = requireText(args.addressLine, "Collection address", 5, 240);
    const city = requireText(args.city, "City", 2, 80);
    const state = requireText(args.state, "State", 2, 80);
    const pincode = args.pincode.trim();
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      throw new Error("Enter a valid 6-digit PIN code.");
    }
    const phone = normalizeIndianPhone(args.phone);
    if (!phone) throw new Error("Enter a valid mobile number for the home visit.");

    const existing = await ctx.db
      .query("bloodTestBookings")
      .withIndex("by_user_date", (q) => q.eq("userId", user._id).eq("date", args.date))
      .collect();
    if (
      existing.some(
        (row) =>
          row.timeSlot === timeSlot &&
          (ACTIVE_STATUSES as readonly string[]).includes(row.status),
      )
    ) {
      throw new Error("You already requested home collection for this date and time.");
    }

    const now = Date.now();
    const reference = await nextSequentialId(ctx, "blood-test-bookings", "BTH", 5);
    const bookingId = await ctx.db.insert("bloodTestBookings", {
      userId: user._id,
      memberId,
      testId: test.id,
      testName: test.name,
      testKind: test.kind,
      sampleType: test.sampleType,
      fasting: test.fasting,
      date: args.date,
      timeSlot,
      addressLine,
      city,
      state,
      pincode,
      phone,
      status: "requested",
      reference,
      createdAt: now,
      updatedAt: now,
    });

    await notifyUser(ctx, user._id, {
      title: "Home blood sample collection requested",
      body: `${test.name} · ${args.date}, ${timeSlot}. Booking reference ${reference}. A qualified phlebotomist or authorised sample-collection professional will visit your home for sample collection.`,
      kind: "system",
      link: "/blood-tests",
    });
    await audit(ctx, {
      actor: user,
      action: "blood_test.home_collection_requested",
      entityType: "bloodTestBookings",
      entityId: reference,
      detail: `${test.name} home sample collection requested for ${args.date} ${timeSlot} by Member ${memberId}.`,
    });

    return { bookingId, reference, status: "requested" as const };
  },
});

/** Cancels a booking before sample collection. Only the owner can cancel. */
export const cancelBooking = mutation({
  args: { bookingId: v.id("bloodTestBookings") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    await assertMemberProfileCompleted(ctx, user);
    const booking = await ctx.db.get(args.bookingId);
    if (!booking || booking.userId !== user._id) {
      throw new Error("That booking was not found for your account.");
    }
    if (booking.status === "cancelled") {
      throw new Error("This booking is already cancelled.");
    }
    if (booking.status === "collected" || booking.status === "report_ready") {
      throw new Error("The sample has already been collected. Contact support to change it.");
    }
    const now = Date.now();
    await ctx.db.patch(booking._id, { status: "cancelled", updatedAt: now, cancelledAt: now });
    await audit(ctx, {
      actor: user,
      action: "blood_test.home_collection_cancelled",
      entityType: "bloodTestBookings",
      entityId: booking.reference,
      detail: `Home sample collection booking ${booking.reference} cancelled by Member ${booking.memberId}.`,
    });
    return { ok: true };
  },
});
