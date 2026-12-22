import { api } from "@/convex/_generated/api";
import { OrganizationMapPanel } from "@/components/lifelink/OrganizationMapPanel";
import { SiteFooter } from "@/components/lifelink/SiteFooter";
import { SiteHeader } from "@/components/lifelink/SiteHeader";
import {
  BloodGroupChip,
  DemoBadge,
  EmptyState,
  SectionHeading,
  VerifiedBadge,
} from "@/components/lifelink/ui-bits";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import {
  BLOOD_GROUPS,
  CITIES,
  COMPONENTS,
  COMPONENT_LABELS,
  COUNTRY_LABEL,
  formatDateTime,
  stateOfCity,
  type Component,
  type SearchScope,
} from "@/lib/blood";
import { cn } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowRight,
  Building2,
  Clock3,
  Droplets,
  FlaskConical,
  Info,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Siren,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";

export default function BloodSearch() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const [group, setGroup] = useState(params.get("group") ?? "all");
  const [component, setComponent] = useState(params.get("component") ?? "all");
  const [cityOverride, setCityOverride] = useState(params.get("city") ?? "");
  const [scope, setScope] = useState<SearchScope>(() => {
    const raw = params.get("scope");
    return raw === "state" || raw === "country" ? raw : "city";
  });
  const [demoBusy, setDemoBusy] = useState(false);

  // A signed-in account starts from the city stored on the profile; visitors
  // start from the network's home city and can change it.
  const homeCity = (user as { city?: string | null } | null | undefined)?.city;
  const city = cityOverride || (homeCity && CITIES.includes(homeCity) ? homeCity : "Pune");
  const scopeCity = scope === "country" ? undefined : city;
  const stock = useQuery(api.inventory.publicStock, {
    bloodGroup: group === "all" ? undefined : (group as (typeof BLOOD_GROUPS)[number]),
    component: component === "all" ? undefined : (component as Component),
    city: scopeCity,
    scope,
  });
  const organizations = useQuery(api.profiles.publicOrganizations, {
    type: "red_cross",
    city: scopeCity,
    scope,
  });
  const banks = useQuery(api.profiles.publicOrganizations, {
    type: "blood_bank",
    city: scopeCity,
    scope,
  });
  const hospitals = useQuery(api.profiles.publicOrganizations, {
    type: "hospital",
    city: scopeCity,
    scope,
  });
  const seedDemo = useMutation(api.demo.seed);

  const totalUnits = useMemo(
    () => (stock ?? []).reduce((sum, item) => sum + item.units, 0),
    [stock],
  );
  const demoPresent = (stock ?? []).some((s) => s.isDemo);

  const scopeLabel =
    scope === "city"
      ? `${city} only`
      : scope === "state"
        ? `all of ${stateOfCity(city) ?? city}`
        : `all of ${COUNTRY_LABEL}`;
  const emergencyScope = scope !== "city";

  const apply = () => {
    const next = new URLSearchParams();
    if (group !== "all") next.set("group", group);
    if (component !== "all") next.set("component", component);
    next.set("city", city);
    if (scope !== "city") next.set("scope", scope);
    setParams(next, { replace: true });
  };

  const clear = () => {
    setGroup("all");
    setComponent("all");
    setScope("city");
    const next = new URLSearchParams();
    next.set("city", city);
    setParams(next, { replace: true });
  };

  const loadDemo = async () => {
    setDemoBusy(true);
    try {
      const result = await seedDemo({});
      toast("Demo network ready", {
        description: result.seeded
          ? "Labelled demo stock and organizations are now visible. They are not live inventory."
          : "Demo records were already loaded and labelled.",
      });
    } catch (err) {
      toast.error("Could not load demo data", {
        description: err instanceof Error ? err.message : "Try again.",
      });
    } finally {
      setDemoBusy(false);
    }
  };

  const hasFilters = group !== "all" || component !== "all" || scope !== "city";
  const activeOrganizations =
    (organizations ?? []).length + (banks ?? []).length + (hospitals ?? []).length;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="relative h-[calc(100dvh-72px)] min-h-[560px] w-full overflow-hidden">
        <OrganizationMapPanel
          className="h-full"
          panelTitle="Find blood & care"
          panelSubtitle="Verified hospitals, blood banks and reported stock"
          panelHeader={
            <div className="space-y-3">
              <div>
                <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-primary">
                  <ShieldCheck className="size-3.5" />
                  Verified sources only
                </p>
                <h1 className="mt-1.5 text-balance font-display text-[21px] font-extrabold leading-tight">
                  Find reported blood availability,{" "}
                  <span className="text-primary">without false promises.</span>
                </h1>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button asChild size="sm" className="h-8 gap-1.5 text-[11px]">
                    <Link to="/signup/requestor">
                      <Siren className="size-3.5" /> Request blood
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]">
                    <Link to="/donation-camps">
                      <Droplets className="size-3.5 text-primary" /> Donation camps
                    </Link>
                  </Button>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-background/70 p-3">
                <div className="grid gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="blood-group-filter"
                      className="text-[9.5px] font-bold uppercase tracking-[0.13em] text-muted-foreground"
                    >
                      Blood group
                    </label>
                    <Select value={group} onValueChange={setGroup}>
                      <SelectTrigger id="blood-group-filter" className="h-9 w-full text-[11.5px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Any group</SelectItem>
                        {BLOOD_GROUPS.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="component-filter"
                      className="text-[9.5px] font-bold uppercase tracking-[0.13em] text-muted-foreground"
                    >
                      Component
                    </label>
                    <Select value={component} onValueChange={setComponent}>
                      <SelectTrigger id="component-filter" className="h-9 w-full text-[11.5px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Any component</SelectItem>
                        {COMPONENTS.map((c) => (
                          <SelectItem key={c} value={c}>
                            {COMPONENT_LABELS[c]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="city-filter"
                      className="text-[9.5px] font-bold uppercase tracking-[0.13em] text-muted-foreground"
                    >
                      City
                    </label>
                    <Select value={city} onValueChange={setCityOverride}>
                      <SelectTrigger id="city-filter" className="h-9 w-full text-[11.5px]">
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
                  <div className="flex gap-2">
                    <Button className="h-9 flex-1 gap-1.5 text-[11.5px]" onClick={apply}>
                      <Search className="size-4" /> Search
                    </Button>
                    {hasFilters && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-9"
                        onClick={clear}
                        aria-label="Clear filters"
                      >
                        <X className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="mt-3 border-t border-border pt-2.5">
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.13em] text-muted-foreground">
                    Search radius
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
                    Stock is searched inside one city. State-wide and country-wide results are
                    reserved for emergency requests.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: "city", label: "This city only", emergency: false },
                        { key: "state", label: `Whole ${stateOfCity(city) ?? "state"}`, emergency: true },
                        { key: "country", label: `Whole ${COUNTRY_LABEL}`, emergency: true },
                      ] as const
                    ).map((option) => (
                      <Button
                        key={option.key}
                        type="button"
                        size="sm"
                        variant={scope === option.key ? "default" : "outline"}
                        className={cn(
                          "h-8 gap-1.5 text-[10.5px]",
                          option.emergency &&
                            scope !== option.key &&
                            "border-amber-300 text-amber-900",
                          option.emergency &&
                            scope === option.key &&
                            "bg-amber-600 text-white hover:bg-amber-700",
                        )}
                        onClick={() => setScope(option.key)}
                      >
                        {option.emergency ? (
                          <Siren className="size-3" />
                        ) : (
                          <MapPin className="size-3" />
                        )}
                        {option.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {emergencyScope && (
                  <p className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50/70 px-2.5 py-2 text-[10.5px] leading-5 text-amber-900">
                    <Siren className="mt-0.5 size-3.5 shrink-0" />
                    <span>
                      <strong>Emergency search.</strong> Results now include every verified source in{" "}
                      {scopeLabel}. Keep the radius at <strong>{city}</strong> for routine requests
                      so local stock is reserved first.
                    </span>
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin
                      className={
                        emergencyScope
                          ? "size-3.5 text-amber-600"
                          : "size-3.5 text-primary"
                      }
                    />
                    <strong className={emergencyScope ? "text-amber-800" : "text-foreground"}>
                      {scopeLabel}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Droplets className="size-3.5 text-primary" />{" "}
                    <strong className="text-foreground">{stock ? totalUnits : "—"}</strong> units reported
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="size-3.5 text-primary" />{" "}
                    <strong className="text-foreground">{activeOrganizations}</strong> verified
                    organization(s)
                  </span>
                </div>
                {demoPresent && (
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-800">
                    <FlaskConical className="size-2.5" /> Demo data shown
                  </span>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-[10.5px]"
                    onClick={() => void loadDemo()}
                    disabled={demoBusy}
                  >
                    {demoBusy ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <FlaskConical className="size-3" />
                    )}
                    Load demo network
                  </Button>
                  <Button asChild size="sm" className="h-8 gap-1.5 text-[10.5px]">
                    <Link to="/signup/requestor">
                      Request this blood <ArrowRight className="size-3" />
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          }
          panelFooter={
            <div className="space-y-2 border-t border-border/60 pt-3">
              <div>
                <h2 className="text-[13px] font-bold">Reported stock by verified source</h2>
                <p className="mt-0.5 text-[10.5px] leading-4 text-muted-foreground">
                  Verified, unexpired batches in {scopeLabel} with at least one unreserved unit.
                  Public-safe fields only.
                </p>
              </div>

              {stock === undefined ? (
                <div className="flex items-center justify-center gap-2 py-8 text-[11.5px] text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Searching verified sources…
                </div>
              ) : stock.length === 0 ? (
                <EmptyState
                  icon={Droplets}
                  title={`No verified stock matches this search in ${scopeLabel}`}
                  description={
                    scope === "city"
                      ? "LifeLink never invents availability. Try another group or component, or widen to the whole state only if this is an emergency."
                      : "LifeLink never invents availability. Try another group or component, or load the labelled demo network to preview the workflow."
                  }
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      {scope === "city" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 border-amber-300 text-amber-900"
                          onClick={() => setScope("state")}
                        >
                          <Siren className="size-3.5" /> Emergency: widen to{" "}
                          {stateOfCity(city) ?? "state"}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        onClick={() => void loadDemo()}
                        disabled={demoBusy}
                      >
                        {demoBusy ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <FlaskConical className="size-3.5" />
                        )}{" "}
                        Load demo network
                      </Button>
                    </div>
                  }
                  className="border-0 bg-transparent px-2 py-4"
                />
              ) : (
                <div className="space-y-2">
                  {stock.map((item) => (
                    <div
                      key={`${item.organizationId}-${item.bloodGroup}-${item.component}`}
                      className="rounded-xl border border-border bg-background/75 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <BloodGroupChip group={item.bloodGroup} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="break-words text-[12px] font-bold">
                                {item.organizationName}
                              </p>
                              {item.isDemo && <DemoBadge />}
                            </div>
                            <p className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                              <MapPin className="size-2.5 shrink-0" />
                              <span className="min-w-0 break-words">
                                {item.city}
                                {item.area ? ` · ${item.area}` : ""} · {item.orgId}
                              </span>
                            </p>
                          </div>
                        </div>
                        <VerifiedBadge />
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-muted/30 p-2 text-center">
                        <div className="min-w-0">
                          <p className="text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                            Component
                          </p>
                          <p className="mt-0.5 break-words text-[10px] font-semibold leading-4">
                            {COMPONENT_LABELS[item.component as Component]}
                          </p>
                        </div>
                        <div>
                          <p className="text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                            Reported
                          </p>
                          <p className="mt-0.5 text-[12px] font-extrabold text-teal-700">
                            {item.units} units
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                            Near expiry
                          </p>
                          <p className="mt-0.5 break-words text-[10px] font-semibold">
                            {item.earliestExpiry}
                          </p>
                        </div>
                      </div>
                      <p className="mt-2 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <Clock3 className="size-3 shrink-0" />
                        Last stock update: {formatDateTime(item.lastUpdated)}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                        <span className="text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                          {item.organizationType.replace("_", " ")}
                        </span>
                        <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-[10px]">
                          <Link to="/signup/requestor">
                            Raise a request <ArrowRight className="size-2.5" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          }
        />
      </main>

      <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <section>
          <SectionHeading
            eyebrow="Authorized network"
            title="Verified organizations"
            description="Official organization contacts are shown for coordination. Donor identities and patient data are never included."
          />
          {organizations === undefined || banks === undefined || hospitals === undefined ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[12px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading directory…
            </div>
          ) : activeOrganizations === 0 ? (
            <EmptyState
              icon={Building2}
              title="No verified organizations in this view"
              description="Verified blood banks and hospitals will appear here once registered and approved."
              className="mt-4 bg-card"
            />
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[...(organizations ?? []), ...(banks ?? []), ...(hospitals ?? [])].map((org) => (
                <div key={org._id} className="rounded-2xl border border-border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[12.5px] font-bold">{org.name}</p>
                        {org.isDemo && <DemoBadge />}
                      </div>
                      <p className="mt-0.5 text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                        {org.type.replace("_", " ")} · {org.orgId}
                      </p>
                    </div>
                    <ShieldCheck className="size-4 shrink-0 text-teal-600" />
                  </div>
                  <div className="mt-3 space-y-1.5 text-[10.5px] text-muted-foreground">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="size-3" />
                      {org.city}
                      {org.area ? ` · ${org.area}` : ""}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Phone className="size-3" />
                      {org.phone}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Mail className="size-3" />
                      {org.email}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="mt-8 grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-4">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-primary">
              <Info className="size-3.5" /> What this search does not show
            </p>
            <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
              It never shows patient identity, prescriptions, donor phone numbers, donor
              addresses or real-time guaranteed stock. Compatibility is advisory; the
              treating hospital and blood bank confirm final issue.
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              <Search className="size-3.5 text-primary" /> Need a compatible alternative?
            </p>
            <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
              A+ patients may receive O−/O+ red cells in specific clinical situations, while
              plasma follows donor-antibody rules (AB plasma is the universal plasma donor).
              Authorized staff use the rules-based matching panel on each request; do not
              self-allocate based on group labels.
            </p>
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
