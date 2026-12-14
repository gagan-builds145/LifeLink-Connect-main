/**
 * HTML and text body of the sign-in code email. The shared shell adds the
 * header and the animated GIF; the code box goes between the heading and the
 * instructions.
 */

import { DEFAULT_ASSET_BASE_URL, emailShell } from "../lib/emailShell";

export { DEFAULT_ASSET_BASE_URL };

export function buildSignInEmail(token: string, assetBase = DEFAULT_ASSET_BASE_URL) {
  const text =
    `Your LifeLink sign-in code is ${token}.\n\n` +
    "The code expires in 2 minutes. If you did not request it, ignore this email.";
  const html = emailShell({
    assetBase,
    template: "signin",
    kicker: "Sending your sign-in code",
    heading: "Your code is ready",
    extraHtml: `          <tr>
            <td align="center" style="padding:0 24px;">
              <table role="presentation" cellpadding="0" cellspacing="0" style="background:#fff0f2;border:1px solid #f3c6cd;border-radius:12px;">
                <tr>
                  <td style="padding:18px 28px;font-family:Arial,Helvetica,sans-serif;font-size:34px;font-weight:bold;letter-spacing:8px;color:#d4293f;">${token}</td>
                </tr>
              </table>
            </td>
          </tr>`,
    text: "Type this code on the sign-in page. The code expires in 2 minutes.",
    footer: "If you did not request this code, ignore this email. Do not share the code with anyone.",
  });
  return { subject: "Your LifeLink sign-in code", text, html };
}
