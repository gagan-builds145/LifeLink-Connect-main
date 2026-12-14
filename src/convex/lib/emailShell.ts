/**
 * Shared shell for every LifeLink email: dark header, an animated GIF, then the
 * message. Each kind of email gets its own animation so two mails never look
 * the same. Kept free of imports so a build script or a preview can render it
 * alone.
 *
 * Email clients strip CSS animation, so the motion is an animated GIF served
 * from the public site. The alt text says the same thing, so the mail still
 * reads well when a client blocks images.
 */

export const DEFAULT_ASSET_BASE_URL = "https://lifelink.freebuff.site";

export const EMAIL_TEMPLATES = {
  /** sign-in code: envelope with a paper plane */
  signin: { file: "mail-sending.gif", alt: "Sending your sign-in code..." },
  /** donation invitation: envelope with hearts */
  invitation: { file: "mail-invitation.gif", alt: "Sending you a donation invitation..." },
  /** appointment confirmed: calendar with a tick */
  appointment: { file: "mail-appointment.gif", alt: "Your appointment is booked..." },
  /** nearby blood request: alert drop */
  request: { file: "mail-request.gif", alt: "A nearby blood request needs help..." },
  /** donation camp: tent with a flag */
  camp: { file: "mail-camp.gif", alt: "A donation camp is announced..." },
} as const;

export type EmailTemplate = keyof typeof EMAIL_TEMPLATES;

export function mailGifUrl(assetBase: string, template: EmailTemplate): string {
  const base = assetBase.replace(/\/+$/, "");
  return `${base}/media/${EMAIL_TEMPLATES[template].file}`;
}

/**
 * The LifeLink logo shown in the header: the red drop on a transparent
 * background, so it sits on the dark header without a white tile. PNG because
 * email clients reject SVG.
 */
export function mailLogoUrl(assetBase: string): string {
  return `${assetBase.replace(/\/+$/, "")}/media/lifelink-mail-logo.png`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin:0 0 12px 0;font-size:14px;line-height:1.55;color:#4a5568;">${escapeHtml(block).replace(/\n/g, "<br />")}</p>`,
    )
    .join("");
}

export type EmailShellInput = {
  /** Big line under the GIF, for example "Your code is ready". */
  heading: string;
  /** Small line above the heading, for example "Sending your sign-in code". */
  kicker?: string;
  /** Plain message text. Blank lines become paragraphs. */
  text: string;
  template?: EmailTemplate;
  assetBase?: string;
  /** Optional block placed between the heading and the text. */
  extraHtml?: string;
  /** Small print at the bottom. */
  footer?: string;
};

export function emailShell(input: EmailShellInput): string {
  const assetBase = input.assetBase ?? DEFAULT_ASSET_BASE_URL;
  const template = input.template ?? "invitation";
  const gif = mailGifUrl(assetBase, template);
  const logo = mailLogoUrl(assetBase);
  const alt = EMAIL_TEMPLATES[template].alt;
  const kicker = input.kicker
    ? `<p style="margin:0 0 6px 0;font-size:15px;color:#4a5568;">${escapeHtml(input.kicker)}</p>`
    : "";
  const footer = input.footer
    ? `<tr><td style="padding:12px 24px 24px 24px;"><p style="margin:0;font-size:12px;line-height:1.5;color:#8a95a8;">${escapeHtml(input.footer)}</p></td></tr>`
    : "";
  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#f4f6f9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#111d33;">
          <tr>
            <td style="background:#111d33;padding:16px 24px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="padding-right:10px;">
                    <img src="${logo}" width="34" height="34" alt="LifeLink logo" style="display:block;border:0;border-radius:8px;outline:none;text-decoration:none;" />
                  </td>
                  <td>
                    <span style="font-size:18px;font-weight:bold;color:#ffffff;letter-spacing:0.5px;">LifeLink Connect</span>
                    <span style="font-size:13px;color:#c9d2e0;">&nbsp;· Blood donation</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:18px 24px 0 24px;">
              <img src="${gif}" width="440" height="132" alt="${escapeHtml(alt)}" style="display:block;width:100%;max-width:440px;height:auto;border:0;outline:none;text-decoration:none;" />
            </td>
          </tr>
          <tr>
            <td style="padding:8px 24px 0 24px;">
              ${kicker}
              <p style="margin:0 0 16px 0;font-size:22px;font-weight:bold;color:#111d33;">${escapeHtml(input.heading)}</p>
            </td>
          </tr>
          ${input.extraHtml ?? ""}
          <tr>
            <td style="padding:20px 24px 4px 24px;">
              ${paragraphs(input.text)}
            </td>
          </tr>
          ${footer}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
