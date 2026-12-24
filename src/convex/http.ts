import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { auth } from "./auth";
import type { Id } from "./_generated/dataModel";

const http = httpRouter();

auth.addHttpRoutes(http);

/**
 * Internal OTP gate used by the email provider before a code is sent.
 *
 * This endpoint is not a user-facing API. It requires the deployment's
 * `OTP_GATE_SECRET` (falling back to `VLY_INTEGRATION_KEY`) as a bearer token
 * and never returns whether an account exists. Rate-limit decisions are
 * recorded as security events by the mutation.
 */
http.route({
  path: "/otp-gate",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const expected = process.env.OTP_GATE_SECRET ?? process.env.VLY_INTEGRATION_KEY;
    if (!expected) {
      return new Response(
        JSON.stringify({ allowed: false, reason: "OTP gate is not configured." }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }
    const supplied = request.headers.get("authorization") ?? "";
    if (supplied !== `Bearer ${expected}`) {
      return new Response(JSON.stringify({ allowed: false, reason: "Unauthorized." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    let email: unknown;
    try {
      const body = (await request.json()) as { email?: unknown };
      email = body.email;
    } catch {
      return new Response(JSON.stringify({ allowed: false, reason: "Malformed request." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (typeof email !== "string" || email.length > 320) {
      return new Response(JSON.stringify({ allowed: false, reason: "Malformed request." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    let allowed = false;
    try {
      const result = await ctx.runMutation(internal.authGate.reserveOtp, { email });
      allowed = result.allowed;
    } catch {
      // Do not echo internals; the provider shows its own generic message.
      allowed = false;
    }
    if (!allowed) {
      return new Response(
        JSON.stringify({ allowed: false, reason: "Too many requests. Please wait." }),
        { status: 429, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } },
      );
    }
    return new Response(JSON.stringify({ allowed: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }),
});

/**
 * Voice provider status callback for automated donor calls.
 *
 * The provider posts form-encoded call lifecycle events. The route requires a
 * shared token (DONOR_CALL_STATUS_TOKEN) so arbitrary callers cannot forge call
 * outcomes, and it never returns donor data.
 */
http.route({
  path: "/donor-call-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const expected = process.env.DONOR_CALL_STATUS_TOKEN;
    if (!expected) {
      return new Response("Not configured", { status: 503 });
    }
    const url = new URL(request.url);
    const supplied = url.searchParams.get("token") ?? "";
    if (supplied !== expected) {
      return new Response("Unauthorized", { status: 401 });
    }

    let callSid = "";
    let callStatus = "";
    try {
      const form = await request.formData();
      callSid = String(form.get("CallSid") ?? "");
      callStatus = String(form.get("CallStatus") ?? "");
    } catch {
      return new Response("Malformed request", { status: 400 });
    }
    if (!callSid || !callStatus || callSid.length > 64 || callStatus.length > 32) {
      return new Response("Malformed request", { status: 400 });
    }

    await ctx.runMutation(internal.donorCalls.recordProviderStatus, {
      providerCallId: callSid,
      providerStatus: callStatus,
    });
    // Providers only need a 2xx acknowledgement; no call details are echoed.
    return new Response(null, { status: 204 });
  }),
});

/**
 * Service-worker delivery acknowledgement. A push payload carries a random
 * per-delivery token; only that token can mark the notification as displayed.
 * No subscription or medical data is accepted or returned here.
 */
http.route({
  path: "/push/ack",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    let deliveryId = "";
    let token = "";
    try {
      const body = (await request.json()) as { deliveryId?: unknown; token?: unknown };
      deliveryId = typeof body.deliveryId === "string" ? body.deliveryId : "";
      token = typeof body.token === "string" ? body.token : "";
    } catch {
      return new Response(null, { status: 400 });
    }
    if (!deliveryId || !token || deliveryId.length > 64 || token.length > 128) {
      return new Response(null, { status: 400 });
    }
    try {
      await ctx.runMutation(internal.push.ackDelivery, {
        deliveryId: deliveryId as Id<"pushDeliveries">,
        token,
      });
    } catch {
      // Invalid or stale acknowledgement: ignore quietly.
    }
    return new Response(null, { status: 204 });
  }),
});

export default http;
