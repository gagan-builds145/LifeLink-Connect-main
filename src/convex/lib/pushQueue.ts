import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export const SERVICE_PUSH_CATEGORIES = [
  "appointments",
  "ambulance",
  "lab",
  "bloodDonation",
  "prescriptions",
  "bills",
  "hospitalStaff",
  "announcements",
] as const;

export type ServicePushCategory = (typeof SERVICE_PUSH_CATEGORIES)[number];
export type PushCategory = ServicePushCategory | "promotional";

export type PushCategoryPrefs = Record<ServicePushCategory, boolean>;

export const DEFAULT_CATEGORY_PREFS: PushCategoryPrefs = {
  appointments: true,
  ambulance: true,
  lab: true,
  bloodDonation: true,
  prescriptions: true,
  bills: true,
  hospitalStaff: true,
  announcements: true,
};

export type NormalizedPushPrefs = {
  enabled: boolean;
  categories: PushCategoryPrefs;
  promotionalEnabled: boolean;
  promotionalInterests: string[];
  promotionalFrequency: "paused" | "weekly_one" | "weekly_two";
};

export function normalizePushPrefs(
  row: Doc<"pushPreferences"> | null | undefined,
): NormalizedPushPrefs {
  return {
    enabled: row?.enabled ?? true,
    categories: {
      appointments: row?.categories?.appointments ?? DEFAULT_CATEGORY_PREFS.appointments,
      ambulance: row?.categories?.ambulance ?? DEFAULT_CATEGORY_PREFS.ambulance,
      lab: row?.categories?.lab ?? DEFAULT_CATEGORY_PREFS.lab,
      bloodDonation: row?.categories?.bloodDonation ?? DEFAULT_CATEGORY_PREFS.bloodDonation,
      prescriptions: row?.categories?.prescriptions ?? DEFAULT_CATEGORY_PREFS.prescriptions,
      bills: row?.categories?.bills ?? DEFAULT_CATEGORY_PREFS.bills,
      hospitalStaff: row?.categories?.hospitalStaff ?? DEFAULT_CATEGORY_PREFS.hospitalStaff,
      announcements: row?.categories?.announcements ?? DEFAULT_CATEGORY_PREFS.announcements,
    },
    promotionalEnabled: row?.promotionalEnabled ?? false,
    promotionalInterests: row?.promotionalInterests ?? [],
    promotionalFrequency: row?.promotionalFrequency ?? "weekly_two",
  };
}

/** Maps an existing notification to a push category without changing callers. */
export function inferPushCategory(input: {
  kind?: string;
  title?: string;
  body?: string;
}): ServicePushCategory {
  const kind = String(input.kind ?? "");
  const text = `${input.title ?? ""} ${input.body ?? ""}`.toLowerCase();
  if (kind === "ambulance" || /\bambulance\b/.test(text)) return "ambulance";
  if (
    /\b(appointment|token|doctor|reschedul|hospital visit|turn)\b/.test(text) &&
    !/\bprescription|medicine\b/.test(text)
  ) {
    return "appointments";
  }
  if (/\b(lab|sample|report|test result|blood test)\b/.test(text)) return "lab";
  if (/\b(prescription|medicine|pharmacy)\b/.test(text)) return "prescriptions";
  if (/\b(bill|payment|invoice|paid|cash payment|salary)\b/.test(text)) return "bills";
  if (
    /\b(verification|verified|registration approved|registration rejected|application update|doctor added|staff added)\b/.test(
      text,
    )
  ) {
    return "hospitalStaff";
  }
  if (
    kind === "camp" ||
    kind === "match" ||
    kind === "request" ||
    kind === "inventory" ||
    /\b(donat|blood|camp|donor|request)\b/.test(text)
  ) {
    return "bloodDonation";
  }
  return "announcements";
}

/** Only safe internal LifeLink routes can be opened from a notification tap. */
export function safePushPath(link?: string | null): string {
  if (!link) return "/community/dashboard";
  const trimmed = link.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("://")) {
    return "/community/dashboard";
  }
  return trimmed;
}

/**
 * Lock-screen previews avoid clinical detail for medical categories. The full
 * details stay behind sign-in inside LifeLink.
 */
export function buildPushBody(category: PushCategory, body: string): string {
  const fallback: Record<PushCategory, string> = {
    appointments: body,
    ambulance: body,
    lab: "There is an update about your laboratory report. Open LifeLink to view it securely.",
    bloodDonation: body,
    prescriptions: "There is an update about a prescription in your LifeLink account.",
    bills: "There is an update about a bill or payment in your LifeLink account.",
    hospitalStaff: body,
    announcements: body,
    promotional: body,
  };
  const chosen = fallback[category] ?? body;
  return chosen.replace(/\s+/g, " ").trim().slice(0, 220);
}

export function buildPushTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().slice(0, 110);
}

function newAckToken(): string | null {
  try {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

const USER_PUSH_RATE_WINDOW_MS = 60_000;
const USER_PUSH_RATE_LIMIT = 12;

export type EnqueuePushInput = {
  userId: Id<"users">;
  notificationId: Id<"notifications">;
  title: string;
  body: string;
  kind?: string;
  link?: string | null;
  category?: PushCategory;
  pushTitle?: string;
  pushBody?: string;
  /** Used by a user-requested test notification to bypass category toggles. */
  forceCategory?: boolean;
};

/**
 * Writes one outbox row per active device. Retries never duplicate rows
 * because the (notification, subscription) key is checked first.
 */
export async function enqueuePushForNotification(
  ctx: MutationCtx,
  input: EnqueuePushInput,
): Promise<{ queued: number; reason?: string }> {
  const prefsRow = await ctx.db
    .query("pushPreferences")
    .withIndex("by_user", (q) => q.eq("userId", input.userId))
    .unique();
  const prefs = normalizePushPrefs(prefsRow);
  if (!prefs.enabled) return { queued: 0, reason: "disabled" };

  const category: PushCategory = input.category ?? inferPushCategory(input);
  if (category === "promotional") {
    if (!prefs.promotionalEnabled) return { queued: 0, reason: "promotional_off" };
  } else if (!input.forceCategory && !prefs.categories[category]) {
    return { queued: 0, reason: "category_off" };
  }

  const subscriptions = await ctx.db
    .query("pushSubscriptions")
    .withIndex("by_user", (q) => q.eq("userId", input.userId))
    .collect();
  const active = subscriptions.filter((sub) => sub.active);
  if (active.length === 0) return { queued: 0, reason: "no_devices" };

  const now = Date.now();
  const recent = await ctx.db
    .query("pushDeliveries")
    .withIndex("by_user_created", (q) =>
      q.eq("userId", input.userId).gte("createdAt", now - USER_PUSH_RATE_WINDOW_MS),
    )
    .collect();
  if (recent.length >= USER_PUSH_RATE_LIMIT) return { queued: 0, reason: "rate_limited" };

  const title = buildPushTitle(input.pushTitle ?? input.title);
  const body = buildPushBody(category, input.pushBody ?? input.body);
  const url = safePushPath(input.link);
  const tag = `${category}-${input.notificationId}`;

  let queued = 0;
  for (const subscription of active) {
    const idempotencyKey = `push:${input.notificationId}:${subscription._id}`;
    const existing = await ctx.db
      .query("pushDeliveries")
      .withIndex("by_idempotency", (q) => q.eq("idempotencyKey", idempotencyKey))
      .first();
    if (existing) continue;
    await ctx.db.insert("pushDeliveries", {
      userId: input.userId,
      notificationId: input.notificationId,
      subscriptionId: subscription._id,
      idempotencyKey,
      category,
      title,
      body,
      url,
      tag,
      ackToken: newAckToken() ?? undefined,
      status: "queued",
      attempts: 0,
      createdAt: now,
    });
    queued += 1;
  }
  return { queued };
}
