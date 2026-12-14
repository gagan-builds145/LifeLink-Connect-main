import { buildSignInEmail } from "../src/convex/auth/signInEmailTemplate";
import { buildNotificationEmailHtml } from "../src/convex/lib/notificationEmail";

// dist/ is served by `vite preview`, and it is rebuilt on the next build, so
// these files never ship.
const outDir = "dist";

await Bun.write(`${outDir}/preview-signin.html`, buildSignInEmail("123456").html);
await Bun.write(
  `${outDir}/preview-invitation.html`,
  buildNotificationEmailHtml({
    subject: "Donation invitation near Bengaluru",
    body: "You are a match for a B+ whole blood request at 3.2 km from your area. The centre can take you in the next session. Accept the invitation in LifeLink Connect to choose a slot.",
  }),
);
await Bun.write(
  `${outDir}/preview-confirmed.html`,
  buildNotificationEmailHtml({
    subject: "Your LifeLink donation appointment is confirmed",
    body: "Your donation appointment is confirmed for 15 Dec 2026, 10:30 am IST. Centre: Red Cross Blood Centre.\n\nFinal eligibility and screening happen at the centre.",
  }),
);
console.log("wrote 3 preview pages");
