/** Minimal transactional email sender used for hospital admin codes. */

function splitFrom(from: string): { email: string; name: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!match) return { email: from.trim(), name: "LifeLink" };
  return { email: match[2].trim(), name: match[1].trim() || "LifeLink" };
}

export async function sendLifeLinkEmail(
  to: string,
  subject: string,
  text: string,
): Promise<void> {
  const senders: Array<() => Promise<Response>> = [];
  const brevoKey = process.env.BREVO_API_KEY;
  const brevoFrom = process.env.BREVO_FROM_EMAIL;
  if (brevoKey && brevoFrom) {
    const sender = splitFrom(brevoFrom);
    senders.push(() =>
      fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": brevoKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          sender,
          to: [{ email: to }],
          subject,
          textContent: text,
        }),
        signal: AbortSignal.timeout(15_000),
      }),
    );
  }
  const resendKey = process.env.RESEND_API_KEY;
  const resendFrom = process.env.RESEND_FROM_EMAIL;
  if (resendKey && resendFrom) {
    senders.push(() =>
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [to],
          subject,
          text,
        }),
        signal: AbortSignal.timeout(15_000),
      }),
    );
  }
  if (senders.length === 0) {
    throw new Error("Email is not configured on this deployment.");
  }
  for (const send of senders) {
    try {
      const response = await send();
      if (response.ok) return;
    } catch {
      // Try the next configured sender.
    }
  }
  throw new Error("Could not send the email. Try again shortly.");
}
