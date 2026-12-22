import { ArrowUpRight, Mail, Phone, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { LifeLinkLogo } from "./Logo";

const CONTACT_EMAIL = (import.meta.env.VITE_LIFELINK_CONTACT_EMAIL as string | undefined)?.trim();
const CONTACT_PHONE = (import.meta.env.VITE_LIFELINK_CONTACT_PHONE as string | undefined)?.trim();

const columns = [
  {
    title: "Explore",
    links: [
      { label: "Home", href: "/#home" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Our network", href: "/#network" },
      { label: "Features", href: "/#features" },
      { label: "About us", href: "/#about" },
    ],
  },
  {
    title: "Services",
    links: [
      { label: "Blood search", href: "/blood-search" },
      { label: "Donation camps", href: "/donation-camps" },
      { label: "Secure medical records", href: "/#records" },
      { label: "Ambulance coordination", href: "/#how-it-works" },
    ],
  },
  {
    title: "Join LifeLink",
    links: [
      { label: "Member", href: "/signup/member" },
      { label: "Hospital", href: "/hospital/onboarding" },
      { label: "Blood bank / Red Cross", href: "/signup/red-cross" },
      { label: "Guardian ambulance", href: "/signup/guardian" },
      { label: "Sign in", href: "/login" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-[oklch(0.21_0.035_258)] text-white/80">
      <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.35fr_2fr]">
          <div>
            <LifeLinkLogo onDark />
            <p className="mt-5 max-w-sm text-sm leading-6 text-white/60">
              One coordinated healthcare network connecting Members, hospitals, blood banks
              and verified ambulance Guardians — with clinical decisions left where they
              belong.
            </p>
            {(CONTACT_EMAIL || CONTACT_PHONE) && (
              <div className="mt-6 space-y-2.5 text-sm">
                {CONTACT_EMAIL && (
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="flex items-center gap-2.5 text-white/70 transition-colors hover:text-white"
                  >
                    <Mail className="size-4 text-primary" />
                    {CONTACT_EMAIL}
                  </a>
                )}
                {CONTACT_PHONE && (
                  <a
                    href={`tel:${CONTACT_PHONE.replace(/\s/g, "")}`}
                    className="flex items-center gap-2.5 text-white/70 transition-colors hover:text-white"
                  >
                    <Phone className="size-4 text-primary" />
                    {CONTACT_PHONE}
                  </a>
                )}
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              <Link
                to="/signup"
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-[11.5px] font-bold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Join LifeLink <ArrowUpRight className="size-3" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-[11.5px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                Sign in
              </Link>
            </div>
          </div>

          <div className="grid gap-8 sm:grid-cols-3">
            {columns.map((column) => (
              <div key={column.title}>
                <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">
                  {column.title}
                </h3>
                <ul className="mt-4 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        to={link.href}
                        className="group inline-flex items-center gap-1 text-[13.5px] text-white/70 transition-colors hover:text-white"
                      >
                        {link.label}
                        <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-white/10 pt-6 text-[12px] leading-5 text-white/45 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl space-y-2">
            <p>
              <strong className="text-white/70">Safety notice:</strong> LifeLink is a
              coordination platform, not a medical provider. Blood compatibility, donor
              eligibility, screening and final issue are confirmed only by qualified
              medical professionals. Records are shared only with authorization, and demo
              data is always labelled.
            </p>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link to="/privacy" className="transition-colors hover:text-white">
                Privacy Policy
              </Link>
              <Link to="/terms" className="transition-colors hover:text-white">
                Terms and Conditions
              </Link>
              <Link to="/terms#safety" className="transition-colors hover:text-white">
                Safety disclaimer
              </Link>
            </p>
          </div>
          <p className="flex shrink-0 items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />© {new Date().getFullYear()} LifeLink
          </p>
        </div>
      </div>
    </footer>
  );
}
