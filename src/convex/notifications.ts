import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { optionalUser, requireUser } from "./lib/helpers";

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await optionalUser(ctx);
    if (!user) return [];
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const isSalaryNotification = (title: string, body: string) =>
      /salary|payslip|paid via lifelink pay/i.test(`${title} ${body}`);
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100)
      .map((n) => {
        if (isSalaryNotification(n.title, n.body)) {
          return {
            _id: n._id,
            title: "Legacy salary record (payment not verified)",
            body: "A historical salary record exists. No verified payment has been confirmed.",
            kind: n.kind,
            link: null,
            requestId: n.requestId ?? null,
            read: n.read,
            createdAt: n.createdAt,
            verified: false,
            legacy: true,
          };
        }
        // Mask any obvious financial or personal identifiers in generic notifications.
        const safeBody = n.body
          .replace(/\b\d{4,}\b/g, "[redacted]")
          .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted]");
        return {
          _id: n._id,
          title: n.title,
          body: safeBody,
          kind: n.kind,
          link: n.link ?? null,
          requestId: n.requestId ?? null,
          read: n.read,
          createdAt: n.createdAt,
        };
      });
  },
});

export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const user = await optionalUser(ctx);
    if (!user) return 0;
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id).eq("read", false))
      .collect();
    return rows.length;
  },
});

export const markRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const notification = await ctx.db.get(args.notificationId);
    if (!notification || notification.userId !== user._id) {
      throw new Error("Notification not found.");
    }
    await ctx.db.patch(notification._id, { read: true });
    return { ok: true };
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_user", (q) => q.eq("userId", user._id).eq("read", false))
      .collect();
    for (const row of rows) {
      await ctx.db.patch(row._id, { read: true });
    }
    return { updated: rows.length };
  },
});
