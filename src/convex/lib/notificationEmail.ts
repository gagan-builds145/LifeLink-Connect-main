import { emailShell, type EmailTemplate } from "../lib/emailShell";

/**
 * HTML body for a queued notification email (the outbox). The job stores plain
 * text, so the wrapper keeps that text as the message and adds the header and
 * the animation that matches the kind of mail.
 */
export function buildNotificationEmailHtml(input: {
  subject: string;
  body: string;
  template?: EmailTemplate;
  assetBase?: string;
}): string {
  return emailShell({
    heading: input.subject,
    text: input.body,
    template: input.template,
    assetBase: input.assetBase,
    footer: "You get this email because of your LifeLink Connect account. If it is not yours, ignore this email.",
  });
}
