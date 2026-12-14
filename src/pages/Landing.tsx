import { api } from "@/convex/_generated/api";
import { EcosystemScene, NetworkDiagram, RecordsFlow } from "@/components/landing/visuals";
import { WorkflowTimeline, type WorkflowStep } from "@/components/landing/WorkflowTimeline";
import { SiteFooter } from "@/components/lifelink/SiteFooter";
import { SiteHeader } from "@/components/lifelink/SiteHeader";
import { SectionHeading } from "@/components/lifelink/ui-bits";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { dashboardPathForRole, hasDashboardRole } from "@/lib/roles";
import { BLOOD_GROUPS, CITIES, COMPONENTS, COMPONENT_LABELS, MATCHING_DISCLAIMER, type Component } from "@/lib/blood";
import { cn } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  Ambulance,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BrainCircuit,
  Building2,
  CalendarHeart,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  FileText,
  FlaskConical,
  HeartHandshake,
  HeartPulse,
  Hospital,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  ScanLine,
  Search,
  ShieldCheck,
  Siren,
  Sparkles,
  Stethoscope,
  Truck,
  UserRoundCheck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-70px" },
  transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
};

const CONTACT_EMAIL = (import.meta.env.VITE_LIFELINK_CONTACT_EMAIL as string | undefined)?.trim();
const CONTACT_PHONE = (import.meta.env.VITE_LIFELINK_CONTACT_PHONE as string | undefined)?.trim();

const BLOOD_WORKFLOW: WorkflowStep[] = [
  {
    icon: Siren,
    title: "Request created",
    body: "An authorized hospital or blood bank raises the request with component, units and urgency.",
  },
  {
    icon: Search,
    title: "Institutional stock checked",
    body: "Only compatible, eligible institutional stock is considered — protected reserves stay protected.",
  },
  {
    icon: Lock,
    title: "Allocation & reservation",
    body: "Suitable units are reserved and moved through the transfer workflow, never double-promised.",
  },
  {
    icon: Users,
    title: "Donor fallback",
    body: "Only when a confirmed shortfall remains does the platform start a donor-fallback invitation process.",
  },
  {
    icon: HeartHandshake,
    title: "Donors respond",
    body: "Eligible, consented donors see compatible invitations and accept or decline in their dashboard.",
  },
  {
    icon: ClipboardCheck,
    title: "Request tracked",
    body: "Authorized participants follow the request and its real status through the platform.",
  },
];

const AMBULANCE_WORKFLOW: WorkflowStep[] = [
  {
    icon: Siren,
    title: "Ambulance requested",
    body: "A signed-in user raises a one-tap request. No destination is required at this step.",
  },
  {
    icon: Search,
    title: "Providers searched",
    body: "The platform looks for approved, eligible and available Guardian providers.",
  },
  {
    icon: Ambulance,
    title: "Provider notified",
    body: "An eligible provider receives the incoming request in their Guardian workspace.",
  },
  {
    icon: UserRoundCheck,
    title: "Accept or decline",
    body: "The Guardian decides. Nothing is confirmed on their behalf.",
  },
  {
    icon: Activity,
    title: "Journey becomes active",
    body: "After acceptance the journey appears in the active journey interface.",
  },
  {
    icon: MapPin,
    title: "Tracking information",
    body: "The requester follows whatever live tracking the provider actually shares.",
  },
];

const ROLES = [
  {
    icon: HeartHandshake,
    title: "Donors",
    blurb: "Give blood on your own terms, with a clear view of what is asked and why.",
    features: [
      "Manage your donor profile and availability",
      "Receive compatible donation invitations",
      "Accept or decline any invitation",
      "View donation history and your own records",
    ],
    action: { label: "Join as a donor", href: "/signup/donor" },
    tone: "bg-rose-50 text-rose-700 border-rose-200/70",
  },
  {
    icon: Hospital,
    title: "Hospitals",
    blurb: "Coordinate supply for patients without leaving the clinical record behind.",
    features: [
      "Create and manage blood requests",
      "Coordinate institutional supply",
      "Upload donor medical records",
      "Track request and transfer workflows",
    ],
    action: { label: "Register a hospital", href: "/signup/hospital" },
    tone: "bg-primary/8 text-primary border-primary/20",
  },
  {
    icon: Building2,
    title: "Blood Bank / Red Cross",
    blurb: "Own the ledger: verify requests, hold stock and release it with an audit trail.",
    features: [
      "Verify and approve incoming requests",
      "Manage institutional blood inventory",
      "Coordinate allocations and transfers",
      "Monitor stock and supply operations",
    ],
    action: { label: "Register a blood bank", href: "/signup/red-cross" },
    tone: "bg-teal-50 text-teal-700 border-teal-200/70",
  },
  {
    icon: Ambulance,
    title: "Guardians",
    blurb: "Put approved ambulances and drivers into the same coordinated network.",
    features: [
      "Register and manage a vehicle",
      "Upload licence and registration documents",
      "Manage availability and accept bookings",
      "Run active journeys from one workspace",
    ],
    action: { label: "Register as a Guardian", href: "/signup/guardian" },
    tone: "bg-sky-50 text-sky-800 border-sky-200/70",
  },
  {
    icon: Users,
    title: "Requestors",
    blurb: "Find reported availability and follow the request path that applies to you.",
    features: [
      "Use public blood search",
      "Follow the supported request workflow",
      "See only the request information you are permitted",
      "No clinical decisions are made here",
    ],
    action: { label: "Create a requestor account", href: "/signup/requestor" },
    tone: "bg-amber-50 text-amber-800 border-amber-200/70",
  },
  {
    icon: ShieldCheck,
    title: "Administrators",
    blurb: "Oversee the network: approvals, operations, alerts and model status.",
    features: [
      "Monitor platform operations",
      "Review accounts and approvals",
      "Oversee requests and inventory",
      "Watch operational alerts and AI status",
    ],
    action: { label: "Administrator sign in", href: "/login" },
    tone: "bg-slate-100 text-slate-700 border-slate-200",
  },
] as const;

const CAPABILITIES = [
  {
    icon: BrainCircuit,
    title: "Donor response prediction",
    body: "Estimates how likely an already eligible, consented donor is to respond to an invitation, so outreach can be ordered sensibly.",
    notes: ["Ranking only", "Never decides eligibility"],
  },
  {
    icon: Activity,
    title: "Blood demand forecasting",
    body: "Reads historical request patterns to help facilities plan component demand over the coming days and weeks.",
    notes: ["Planning support", "Reports its own error"],
  },
  {
    icon: ScanLine,
    title: "Inventory anomaly detection",
    body: "Flags unusual stock movements — possible data errors or inconsistencies — for a human to review.",
    notes: ["Review prompts only", "Never moves stock"],
  },
] as const;

const WHY = [
  { icon: Droplets, title: "Coordinated blood supply", body: "One request, one ledger, one visible status from verification to receipt." },
  { icon: ShieldCheck, title: "Role-based dashboards", body: "Donors, hospitals, blood banks, Guardians and admins each get their own workspace." },
  { icon: HeartHandshake, title: "Donor invitation management", body: "Invitations go to eligible, consented donors — and they can always decline." },
  { icon: Truck, title: "Inventory & transfer tracking", body: "Reservation, dispatch and receipt are recorded against the same units." },
  { icon: Ambulance, title: "Ambulance coordination", body: "One-tap booking routed to approved Guardian providers who accept or decline." },
  { icon: FileText, title: "Secure donor medical records", body: "Documents are linked to a LifeLink ID and shared only with authorization." },
  { icon: BadgeCheck, title: "Unique LifeLink IDs", body: "A stable identifier for a donor record, used for permitted lookups." },
  { icon: Sparkles, title: "Operational intelligence", body: "Forecasts and anomaly flags support planning. Rules and clinicians decide." },
] as const;

function AvailabilitySearch() {
  const navigate = useNavigate();
  const [group, setGroup] = useState<string>("O+");
  const [component, setComponent] = useState<Component>("red_cells");
  const [city, setCity] = useState<string>("Pune");

  return (
    <div className="rounded-2xl border border-border bg-card p-3.5">
      <div className="grid gap-2.5 sm:grid-cols-[110px_1fr_1fr_auto]">
        <div>
          <Label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Blood group
          </Label>
          <Select value={group} onValueChange={setGroup}>
            <SelectTrigger className="w-full" aria-label="Blood group">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BLOOD_GROUPS.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            Component
          </Label>
          <Select value={component} onValueChange={(value) => setComponent(value as Component)}>
            <SelectTrigger className="w-full" aria-label="Blood component">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMPONENTS.map((c) => (
                <SelectItem key={c} value={c}>
                  {COMPONENT_LABELS[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            City
          </Label>
          <Select value={city} onValueChange={setCity}>
            <SelectTrigger className="w-full" aria-label="City">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CITIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end">
          <Button
            className="h-9 w-full gap-1.5 sm:w-auto"
            onClick={() =>
              navigate(
                `/blood-search?group=${encodeURIComponent(group)}&component=${encodeURIComponent(component)}&city=${encodeURIComponent(city)}`,
              )
            }
          >
            <Search className="size-3.5" />
            Search
          </Button>
        </div>
      </div>
      <p className="mt-2.5 text-[10.5px] leading-4 text-muted-foreground">
        Availability is reported, not guaranteed. Final compatibility, screening and issue
        are confirmed by medical staff.
      </p>
    </div>
  );
}

function ContactForm() {
  const submit = useMutation(api.contact.submit);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });

  const set = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <form
      className="space-y-3.5"
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        setError(null);
        setSent(null);
        if (!form.name.trim() || !form.email.trim() || form.message.trim().length < 10) {
          setError("Add your name, email and a message of at least 10 characters.");
          return;
        }
        setBusy(true);
        try {
          const result = await submit({
            name: form.name,
            email: form.email,
            subject: form.subject || "Website enquiry",
            message: form.message,
          });
          if (!result.saved) {
            setError(result.message);
            return;
          }
          setSent(result.message);
          setForm({ name: "", email: "", subject: "", message: "" });
          toast.success("Message saved", {
            description: "The LifeLink team can review it in the shared database.",
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not save your message.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {sent && (
        <Alert className="border-teal-200 bg-teal-50 text-teal-900">
          <CheckCircle2 className="size-4 text-teal-700" />
          <AlertDescription>{sent}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contact-name">Name</Label>
          <Input
            id="contact-name"
            value={form.name}
            onChange={(event) => set("name", event.target.value)}
            placeholder="Your name"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="contact-email">Email</Label>
          <Input
            id="contact-email"
            type="email"
            value={form.email}
            onChange={(event) => set("email", event.target.value)}
            placeholder="you@example.com"
            required
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="contact-subject">Subject</Label>
        <Input
          id="contact-subject"
          value={form.subject}
          onChange={(event) => set("subject", event.target.value)}
          placeholder="How can we help?"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="contact-message">Message</Label>
        <Textarea
          id="contact-message"
          rows={4}
          value={form.message}
          onChange={(event) => set("message", event.target.value)}
          placeholder="Please avoid sharing patient-identifying information in this form."
          required
        />
      </div>
      <Button type="submit" className="h-10 gap-2" disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
        {busy ? "Saving…" : "Send message"}
      </Button>
    </form>
  );
}

export default function Landing() {
  const stats = useQuery(api.stats.publicOverview);
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const reduce = useReducedMotion();

  // The app icon can bring a signed-in visitor here, so the account state decides
  // the primary action instead of always offering a new sign-up.
  const account = isAuthenticated && user?.isAnonymous !== true;
  const workspacePath = account && hasDashboardRole(user?.role)
    ? dashboardPathForRole(user?.role)
    : null;
  const nextStep = workspacePath ?? "/signup";
  const nextStepLabel = workspacePath ? "Open my dashboard" : account ? "Finish setup" : null;

  useEffect(() => {
    if (!location.hash) return;
    const el = document.getElementById(location.hash.slice(1));
    if (el) el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [location.hash, reduce]);

  const statCards = [
    { value: stats?.verifiedOrganizations ?? "—", label: "Verified organizations", icon: Building2 },
    { value: stats?.citiesCovered ?? "—", label: "Cities represented", icon: MapPin },
    { value: stats?.availableUnits ?? "—", label: "Units reported available", icon: Droplets },
    { value: stats?.upcomingCamps ?? "—", label: "Upcoming donation camps", icon: CalendarHeart },
  ];

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />

      <main id="home">
        {/* HERO */}
        <section className="relative overflow-hidden border-b border-border/70">
          <div
            aria-hidden
            className="absolute inset-0 bg-[radial-gradient(circle_at_10%_-5%,oklch(0.96_0.032_22),transparent_40%),radial-gradient(circle_at_92%_12%,oklch(0.955_0.025_190),transparent_34%)]"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-grid opacity-35 [mask-image:linear-gradient(to_bottom,black,transparent_88%)]"
          />
          <div className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 lg:px-8 lg:pb-24 lg:pt-16">
            <motion.div initial={reduce ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-card/80 px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.16em] text-primary">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full rounded-full bg-primary/50" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
                </span>
                One verified healthcare network
              </span>

              <h1 className="mt-5 max-w-[640px] text-balance font-display text-[38px] font-extrabold leading-[1.03] tracking-[-0.045em] sm:text-[52px] lg:text-[58px]">
                Blood, records and
                <span className="block text-foreground/85">emergency transport,</span>
                <span className="text-gradient-medical block">in one place.</span>
              </h1>

              <p className="mt-5 max-w-xl text-pretty text-[14.5px] leading-7 text-muted-foreground">
                LifeLink connects donors, hospitals, blood banks and ambulance providers
                through one coordinated network. Every record, request and handoff stays
                visible to the people allowed to act on it.
              </p>

              <div className="mt-7 flex flex-wrap gap-2.5">
                <Button asChild size="lg" className="h-11 gap-2 px-5">
                  <Link to={nextStep}>
                    {nextStepLabel ?? "Get Started"}
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="h-11 gap-2 px-5">
                  <Link to="/#how-it-works">Explore How It Works</Link>
                </Button>
              </div>

              {account && !workspacePath && (
                <p className="mt-3 max-w-xl text-[12.5px] leading-6 text-muted-foreground">
                  You're signed in. Choose a role to finish setting up your workspace.
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5 text-teal-600" /> Role-scoped access
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="size-3.5 text-teal-600" /> Verified organizations
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="size-3.5 text-teal-600" /> Audit logged
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-muted-foreground">
                {!account && (
                  <>
                    <Link to="/login" className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary">
                      Sign in <ArrowRight className="size-3.5" />
                    </Link>
                    <span className="text-border">|</span>
                  </>
                )}
                <Link to="/blood-search" className="inline-flex items-center gap-1 hover:text-primary">
                  <Search className="size-3.5" /> Check reported availability
                </Link>
                <span className="text-border">|</span>
                <Link to="/donation-camps" className="inline-flex items-center gap-1 hover:text-primary">
                  <CalendarHeart className="size-3.5" /> Donation camps
                </Link>
              </div>
            </motion.div>

            <motion.div
              initial={reduce ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.1 }}
              className="space-y-3"
            >
              <EcosystemScene />
              <AvailabilitySearch />
            </motion.div>
          </div>
        </section>

        {/* TRUST STRIP */}
        <section className="border-b border-border bg-card/60">
          <div className="mx-auto grid w-full max-w-7xl gap-3 px-4 py-5 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
            {statCards.map((item) => (
              <div
                key={item.label}
                className="flex items-center gap-3 rounded-2xl border border-border bg-background/70 px-3.5 py-3"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary">
                  <item.icon className="size-4" />
                </span>
                <div>
                  <p className="font-display text-[20px] font-extrabold leading-none">{item.value}</p>
                  <p className="mt-1 text-[9.5px] font-medium uppercase leading-4 tracking-[0.1em] text-muted-foreground">
                    {item.label}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how-it-works" className="border-b border-border bg-muted/25">
          <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <motion.div {...fadeUp}>
              <SectionHeading
                eyebrow="How it works"
                title={
                  <>
                    Two flows, one network,{" "}
                    <span className="text-primary">no improvised phone calls.</span>
                  </>
                }
                description="LifeLink coordinates supply and transport through the same platform. Each step below is a real workflow in the product, with its own permission checks."
              />
            </motion.div>

            <div className="mt-10">
              <WorkflowTimeline steps={BLOOD_WORKFLOW} label="Blood supply coordination" />
              <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-3xl text-[11.5px] leading-5 text-amber-900">
                  <strong>A donor invitation is not confirmed blood inventory.</strong> An
                  invitation only starts a conversation with an eligible, consented donor.
                  Units become available only through the recorded institutional and
                  donation workflow.
                </p>
                <Button asChild size="sm" variant="outline" className="w-fit shrink-0 gap-1.5 border-amber-300 bg-amber-50/80 text-amber-900 hover:bg-amber-100">
                  <Link to="/blood-search">
                    View reported stock <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="mt-12">
              <WorkflowTimeline steps={AMBULANCE_WORKFLOW} label="Ambulance coordination" />
              <p className="mt-4 text-[11.5px] leading-5 text-muted-foreground">
                A one-tap request does not require a destination. Estimated arrival times,
                routes and availability are only shown when a provider's own journey data
                supplies them — LifeLink does not invent them. For an immediate emergency,
                call local emergency services first.
              </p>
            </div>
          </div>
        </section>

        {/* ROLES */}
        <section id="roles" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <motion.div {...fadeUp}>
              <SectionHeading
                eyebrow="One connected ecosystem"
                title="Six roles, each with exactly the access it needs"
                description="Every workspace is role-scoped on the server. A browser cannot promote itself into a hospital or administrator account."
              />
            </motion.div>
            <Button asChild variant="outline" className="w-fit gap-1.5">
              <Link to="/signup">
                Choose your role <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>

          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ROLES.map((role, index) => (
              <motion.div
                key={role.title}
                {...fadeUp}
                transition={{ ...fadeUp.transition, delay: (index % 3) * 0.06 }}
                className="group flex h-full flex-col rounded-2xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-[0_18px_44px_-34px_oklch(0.245_0.042_258/0.55)]"
              >
                <span className={cn("flex size-11 items-center justify-center rounded-2xl border", role.tone)}>
                  <role.icon className="size-5" />
                </span>
                <h3 className="mt-4 text-[16px] font-bold">{role.title}</h3>
                <p className="mt-1.5 text-[12px] leading-5 text-muted-foreground">{role.blurb}</p>
                <ul className="mt-4 flex-1 space-y-1.5">
                  {role.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-1.5 text-[11.5px] leading-5 text-muted-foreground">
                      <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-teal-600" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  to={role.action.href}
                  className="mt-4 inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary"
                >
                  {role.action.label}
                  <ArrowUpRight className="size-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              </motion.div>
            ))}
          </div>

          <p className="mt-5 rounded-xl border border-border bg-muted/30 p-3 text-[11px] leading-5 text-muted-foreground">
            Requestor accounts can search reported availability and follow the supported
            request workflow. They do not create institutional blood requests — that stays
            with authorized hospital and blood bank accounts.
          </p>
        </section>

        {/* INTELLIGENCE */}
        <section id="intelligence" className="border-y border-border bg-muted/25">
          <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <motion.div {...fadeUp}>
              <SectionHeading
                eyebrow="Intelligent coordination"
                title={
                  <>
                    Models assist the plan.{" "}
                    <span className="text-primary">Rules and clinicians decide.</span>
                  </>
                }
                description="These capabilities support operational planning and prioritisation. Each one is reported as available only when its service confirms a loaded model — nothing on this page invents a prediction or a metric."
              />
            </motion.div>

            <div className="mt-10 grid gap-3 lg:grid-cols-3">
              {CAPABILITIES.map((item, index) => (
                <motion.div
                  key={item.title}
                  {...fadeUp}
                  transition={{ ...fadeUp.transition, delay: index * 0.06 }}
                  className="flex h-full flex-col rounded-2xl border border-border bg-card p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/8 text-primary">
                      <item.icon className="size-5" />
                    </span>
                    <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      Assistive
                    </span>
                  </div>
                  <h3 className="mt-4 text-[15px] font-bold">{item.title}</h3>
                  <p className="mt-1.5 flex-1 text-[12px] leading-5 text-muted-foreground">{item.body}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {item.notes.map((note) => (
                      <span key={note} className="rounded-full bg-muted px-2 py-0.5 text-[9.5px] font-semibold text-muted-foreground">
                        {note}
                      </span>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-[1.35fr_1fr]">
              <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-4">
                <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  <ShieldCheck className="size-3.5" /> Safety boundary
                </p>
                <p className="mt-2 text-[11.5px] leading-6 text-muted-foreground">
                  AI and deep-learning output is never used to decide blood compatibility,
                  donor clinical eligibility, transfusion safety, screening results or
                  clinical release. Those decisions remain with the deterministic rules and
                  authorized medical professionals. Anomaly flags are review prompts and
                  never approve, reject, release, reserve or discard stock.
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-card p-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  Model status lives in the console
                </p>
                <p className="mt-2 text-[11.5px] leading-6 text-muted-foreground">
                  Whether a model is trained, loaded and serving is reported inside the
                  administrator monitoring view, which reads the service directly. This
                  public page does not display model metrics.
                </p>
                <p className="mt-2.5 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                  <FlaskConical className="size-3 text-amber-600" />
                  No prediction is shown when the service is unavailable.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* MEDICAL RECORDS */}
        <section id="records" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-[1.06fr_0.94fr] lg:items-center">
            <motion.div {...fadeUp}>
              <SectionHeading
                eyebrow="Secure medical records"
                title={
                  <>
                    Your records, connected through{" "}
                    <span className="text-primary">your LifeLink ID.</span>
                  </>
                }
                description="A report uploaded by one hospital follows the donor — not a WhatsApp thread. Access is permissioned, and every retrieval is recorded in the audit history."
              />
              <ol className="mt-6 space-y-3">
                {[
                  "A hospital uploads a donor's medical report to the platform.",
                  "The document is linked to that donor's unique LifeLink ID.",
                  "The donor can view their own authorized records at any time.",
                  "Another hospital can retrieve permitted records using the donor ID after the required authorization.",
                  "Access is controlled through consent and recorded in the audit history.",
                ].map((step, index) => (
                  <li key={step} className="flex gap-3">
                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-card text-[10px] font-bold text-primary">
                      {index + 1}
                    </span>
                    <p className="text-[12.5px] leading-6 text-muted-foreground">{step}</p>
                  </li>
                ))}
              </ol>
              <div className="mt-5 flex flex-wrap gap-2">
                {["Consent-gated", "Audit logged", "Role-scoped"].map((tag) => (
                  <span key={tag} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground">
                    <Lock className="size-2.5" /> {tag}
                  </span>
                ))}
              </div>
            </motion.div>

            <motion.div {...fadeUp}>
              <RecordsFlow />
            </motion.div>
          </div>
        </section>

        {/* NETWORK */}
        <section id="network" className="border-y border-border bg-muted/25">
          <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.92fr_1.08fr] lg:items-center">
              <motion.div {...fadeUp}>
                <SectionHeading
                  eyebrow="Our network"
                  title="The facilities that actually coordinate care"
                  description="LifeLink is a coordination layer over real organizations: hospitals, blood banks and approved ambulance providers. The figures below come from the shared database and are never padded."
                />

                <p className="mt-4 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                  <ShieldCheck className="size-3 text-teal-600" />
                  Source: LifeLink shared database
                  {stats ? ` · read ${new Date(stats.generatedAt).toLocaleString()}` : " · loading"}
                  {stats?.demoDataPresent && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/70 bg-amber-50 px-2 py-0.5 font-bold uppercase tracking-[0.06em] text-amber-800">
                      <FlaskConical className="size-2.5" /> includes labelled demo data
                    </span>
                  )}
                </p>

              </motion.div>

              <motion.div {...fadeUp}>
                <NetworkDiagram />
                <p className="mt-3 flex items-start gap-2 text-[10.5px] leading-5 text-muted-foreground">
                  <MapPin className="mt-0.5 size-3 shrink-0 text-primary" />
                  Illustrative diagram of the network roles this platform supports — not a
                  live map, and not a count of real facilities.
                </p>
              </motion.div>
            </div>
          </div>
        </section>

        {/* WHY */}
        <section id="features" className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <motion.div {...fadeUp}>
            <SectionHeading
              eyebrow="Why LifeLink"
              title="Built around the handoffs that actually slow care down"
              description="Every feature below is part of the running platform. Where something is simulated or assistive, it says so."
            />
          </motion.div>

          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {WHY.map((item, index) => (
              <motion.div
                key={item.title}
                {...fadeUp}
                transition={{ ...fadeUp.transition, delay: (index % 4) * 0.05 }}
                className="rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/25"
              >
                <span className="flex size-9 items-center justify-center rounded-xl bg-primary/8 text-primary">
                  <item.icon className="size-4" />
                </span>
                <h3 className="mt-3.5 text-[13.5px] font-bold">{item.title}</h3>
                <p className="mt-1.5 text-[11.5px] leading-5 text-muted-foreground">{item.body}</p>
              </motion.div>
            ))}
          </div>

          <div className="mt-4 rounded-2xl border border-border bg-muted/30 p-4">
            <p className="text-[10.5px] leading-5 text-muted-foreground">
              <strong className="text-foreground">Matching, honestly described:</strong>{" "}
              {MATCHING_DISCLAIMER}
            </p>
          </div>
        </section>

        {/* ABOUT + CONTACT */}
        <section id="about" className="border-t border-border bg-muted/25">
          <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.95fr_1.05fr]">
              <motion.div {...fadeUp}>
                <SectionHeading
                  eyebrow="About us"
                  title="A coordination layer for a life-saving network"
                  description="LifeLink Connect was built around one conviction: technology should make verified coordination faster without ever pretending to replace medical judgement."
                />
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {[
                    { title: "What we build", body: "Shared, role-scoped workflows for blood supply, donor invitations, records and ambulance coordination." },
                    { title: "What we protect", body: "Patient identity, donor consent and clinical decisions stay with the people and rules authorized to make them." },
                  ].map((item) => (
                    <div key={item.title} className="rounded-2xl border border-border bg-card p-4">
                      <p className="text-[12px] font-bold">{item.title}</p>
                      <p className="mt-1.5 text-[11.5px] leading-5 text-muted-foreground">{item.body}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 rounded-2xl border border-border bg-card p-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    Reach the team
                  </p>
                  <div className="mt-3 space-y-2">
                    {CONTACT_EMAIL && (
                      <a href={`mailto:${CONTACT_EMAIL}`} className="flex items-center gap-2.5 text-[12px] font-semibold hover:text-primary">
                        <span className="flex size-8 items-center justify-center rounded-lg bg-primary/8 text-primary">
                          <Mail className="size-3.5" />
                        </span>
                        {CONTACT_EMAIL}
                      </a>
                    )}
                    {CONTACT_PHONE && (
                      <a href={`tel:${CONTACT_PHONE.replace(/\s/g, "")}`} className="flex items-center gap-2.5 text-[12px] font-semibold hover:text-primary">
                        <span className="flex size-8 items-center justify-center rounded-lg bg-primary/8 text-primary">
                          <Phone className="size-3.5" />
                        </span>
                        {CONTACT_PHONE}
                      </a>
                    )}
                    {!CONTACT_EMAIL && !CONTACT_PHONE && (
                      <p className="text-[11.5px] leading-5 text-muted-foreground">
                        Direct contact details are not published yet. Use the message form
                        and it is stored for the team to review.
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>

              <motion.div {...fadeUp} className="rounded-2xl border border-border bg-card p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                      Send a message
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                      No patient-identifying details, please.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.08em] text-teal-800">
                    <ShieldCheck className="size-2.5" /> Validated form
                  </span>
                </div>
                <ContactForm />
              </motion.div>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="relative overflow-hidden border-t border-border bg-[oklch(0.235_0.04_258)] text-white">
          <div aria-hidden className="absolute inset-0 bg-grid-soft opacity-40" />
          <div aria-hidden className="absolute -right-24 -top-24 size-[380px] rounded-full bg-primary/20 blur-3xl" />
          <div className="relative mx-auto flex w-full max-w-5xl flex-col items-center px-4 py-16 text-center sm:px-6 lg:py-20">
            <motion.div {...fadeUp} className="w-full">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/70">
                <HeartPulse className="size-3 text-primary" /> Join the network
              </span>
              <h2 className="mt-5 text-balance font-display text-[32px] font-extrabold leading-[1.1] sm:text-[42px]">
                Be part of a more connected healthcare network.
              </h2>
              <p className="mx-auto mt-4 max-w-2xl text-[13.5px] leading-7 text-white/60">
                Whether you are a donor, hospital, blood bank or ambulance provider,
                LifeLink helps connect the people and organizations involved in coordinated
                care.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-2.5">
                <Button asChild size="lg" className="h-11 gap-2 px-5">
                  <Link to={nextStep}>
                    {nextStepLabel ?? "Join LifeLink"} <ArrowRight className="size-4" />
                  </Link>
                </Button>
                {!account && (
                  <Button asChild size="lg" variant="outline" className="h-11 gap-2 border-white/20 bg-white/5 px-5 text-white hover:bg-white/10 hover:text-white">
                    <Link to="/login">Sign In</Link>
                  </Button>
                )}
              </div>
              <p className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[10.5px] text-white/40">
                <Stethoscope className="size-3 text-primary" />
                Final clinical decisions always rest with qualified medical professionals.
              </p>
            </motion.div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
