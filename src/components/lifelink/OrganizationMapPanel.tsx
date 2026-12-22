import { Component, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  GPS_COLOR,
  HOSPITAL_COLOR,
  OWN_BASE_COLOR,
  RED_CROSS_COLOR,
  filterOrganizationLocations,
  organizationFilterCounts,
  organizationMarkerColor,
  type OrganizationMapFilter,
} from "@/lib/organizationMap";
import {
  Building2,
  MapPin,
  MapPinOff,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  NetworkMap,
  type NetworkMapLegendItem,
  type NetworkMapPoint,
} from "./NetworkMap";
import { MapPanel, MapWorkspace } from "./MapWorkspace";

type MapFilter = OrganizationMapFilter;

export type OrganizationMapCandidate = {
  organizationId: string;
  usableUnits: number;
  score: number;
  autoAuthorized: boolean;
  eligible: boolean;
};

const FILTERS: Array<{ key: MapFilter; label: string }> = [
  { key: "all", label: "All locations" },
  { key: "hospital", label: "Hospitals" },
  { key: "red_cross", label: "Blood banks" },
  { key: "own", label: "Your bases" },
];

const LEGEND_NOTE =
  "Green identifies the registered base belonging to your authenticated organization. The GPS marker identifies your current physical location.";

function locationTypeLabel(type: string) {
  return type === "hospital" ? "Registered hospital" : "Registered blood bank";
}

class MapPanelErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="relative flex h-full min-h-[320px] w-full items-center justify-center bg-muted/30 p-4">
          <div
            role="alert"
            className="max-w-sm rounded-2xl border border-destructive/30 bg-card/95 p-4 shadow-xl backdrop-blur"
          >
            <p className="font-semibold text-foreground">
              Organization locations could not be loaded.
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              The rest of the dashboard is unaffected. Check the connection and try
              again.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-3 gap-1.5"
              onClick={() => this.setState({ failed: false })}
            >
              <RefreshCw className="size-3.5" /> Try again
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function OrganizationMapData({
  candidates,
  className,
  panelHeader,
  panelFooter,
  panelTitle,
  panelSubtitle,
  defaultPanelOpen,
}: {
  candidates: OrganizationMapCandidate[];
  className?: string;
  panelHeader?: ReactNode;
  panelFooter?: ReactNode;
  panelTitle: string;
  panelSubtitle: string;
  defaultPanelOpen: boolean;
}) {
  const data = useQuery(api.profiles.mapLocations);
  const [filter, setFilter] = useState<MapFilter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Memoised so a query result without locations does not hand the memo below a
  // fresh [] on every render.
  const locations = useMemo(() => data?.locations ?? [], [data]);
  const counts = organizationFilterCounts(locations);

  const filtered = useMemo(
    () => filterOrganizationLocations(locations, filter),
    [locations, filter],
  );

  const searched = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return filtered;
    return filtered.filter((location) =>
      [
        location.name,
        location.city,
        location.area ?? "",
        location.address ?? "",
        location.phone ?? "",
      ].some((value) => value.toLowerCase().includes(term)),
    );
  }, [filtered, query]);

  const candidatesByOrg = useMemo(() => {
    const map = new Map<string, OrganizationMapCandidate>();
    for (const candidate of candidates) {
      if (!candidate.eligible) continue;
      map.set(String(candidate.organizationId), candidate);
    }
    return map;
  }, [candidates]);

  const points: NetworkMapPoint[] = useMemo(
    () =>
      searched.map((location) => {
        const candidate = candidatesByOrg.get(location.id);
        const color = organizationMarkerColor(location);
        const badge = location.isOwnBase
          ? "YOUR ORGANIZATION BASE"
          : locationTypeLabel(location.type).toUpperCase();
        const meta = [
          location.city + (location.area ? ` · ${location.area}` : ""),
          `Status: ${location.status === "verified" ? "Verified" : location.status}`,
          location.phone ? `Contact: ${location.phone}` : "",
        ].filter(Boolean);
        if (candidate) {
          meta.push(
            `${candidate.usableUnits} free unit(s) · score ${candidate.score} · ${candidate.autoAuthorized ? "pre-authorised" : "agreement required"}`,
          );
        }
        return {
          id: location.id,
          lat: location.latitude,
          lng: location.longitude,
          label: location.name,
          kind: "facility" as const,
          detail: location.address,
          badge,
          meta,
          color,
          active: candidate != null || location.id === selectedId,
        };
      }),
    [searched, candidatesByOrg, selectedId],
  );

  const selectedLocation = useMemo(
    () => searched.find((location) => location.id === selectedId) ?? null,
    [searched, selectedId],
  );
  const selectedCandidate = selectedLocation
    ? candidatesByOrg.get(selectedLocation.id)
    : null;

  const legend: NetworkMapLegendItem[] = [
    { color: HOSPITAL_COLOR, label: "Registered hospitals" },
    { color: RED_CROSS_COLOR, label: "Registered blood banks" },
    {
      color: OWN_BASE_COLOR,
      label: "Your organization base",
      hint: "Only the base linked to your authenticated organization.",
    },
    {
      color: GPS_COLOR,
      label: "Your current location (GPS dot)",
      hint: "Your device location, never your organization base.",
      shape: "gps",
    },
  ];

  if (data === undefined) {
    return (
      <MapWorkspace
        className={className}
        label="Loading organization map"
        map={<div className="h-full w-full bg-muted/40" />}
      >
        <MapPanel
          title={panelTitle}
          subtitle={panelSubtitle}
          icon={Building2}
          defaultOpen={defaultPanelOpen}
        >
          <div className="space-y-2" aria-busy="true" aria-label="Loading organization map">
            <Skeleton className="h-9 w-full rounded-lg" />
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((item) => (
                <Skeleton key={item.key} className="h-7 w-24 rounded-full" />
              ))}
            </div>
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </MapPanel>
      </MapWorkspace>
    );
  }

  const emptyMessage =
    locations.length === 0
      ? "No verified hospitals or blood banks with registered coordinates are available yet."
      : filter === "own" && counts.own === 0
        ? "No organization base is linked to this account."
        : query.trim()
          ? "No locations match this search."
          : "No locations match this filter.";

  const resetEverything = () => {
    setFilter("all");
    setQuery("");
    setSelectedId(null);
  };

  return (
    <MapWorkspace
      className={className}
      label="Hospitals and locations map"
      map={
        <NetworkMap
          points={points}
          selectedId={selectedId}
          showGps
          groupDuplicateLocations
          legend={legend}
          legendNote={LEGEND_NOTE}
          onResetView={resetEverything}
        />
      }
    >
      <MapPanel
        title={panelTitle}
        subtitle={panelSubtitle}
        icon={Building2}
        defaultOpen={defaultPanelOpen}
        ariaLabel="Hospitals and locations"
      >
        <div className="space-y-3">
          {panelHeader}

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search hospitals, areas or cities…"
              aria-label="Search hospitals and locations"
              className="h-9 w-full rounded-lg border border-border bg-background/80 pl-8 pr-8 text-[11.5px] outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear location search"
                className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter organization locations"
          >
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                  filter === item.key
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:border-primary/25 hover:text-foreground",
                )}
              >
                {item.label}
                <span className="ml-1 tabular-nums opacity-70">{counts[item.key]}</span>
              </button>
            ))}
          </div>

          {selectedLocation && (
            <section className="rounded-xl border border-primary/25 bg-background/85 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-primary">
                    Selected hospital / location
                  </p>
                  <p className="mt-0.5 break-words text-[12.5px] font-bold leading-4">
                    {selectedLocation.name}
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                    {locationTypeLabel(selectedLocation.type)} · {selectedLocation.city}
                    {selectedLocation.area ? ` · ${selectedLocation.area}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Clear selected location"
                  className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              {selectedLocation.address && (
                <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-5">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  <span className="min-w-0 break-words">{selectedLocation.address}</span>
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                <span>
                  Status: {selectedLocation.status === "verified" ? "Verified" : selectedLocation.status}
                </span>
                {selectedLocation.phone && (
                  <a
                    href={`tel:${selectedLocation.phone}`}
                    className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  >
                    <Phone className="size-3" /> {selectedLocation.phone}
                  </a>
                )}
              </div>
              {selectedCandidate && (
                <p className="mt-1.5 rounded-lg bg-teal-50/80 px-2 py-1.5 text-[10px] font-medium leading-4 text-teal-900">
                  {selectedCandidate.usableUnits} free unit(s) · score {selectedCandidate.score} ·{" "}
                  {selectedCandidate.autoAuthorized ? "pre-authorised" : "agreement required"}
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-2">
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${selectedLocation.latitude},${selectedLocation.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[11px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <Navigation className="size-3.5" /> Directions
                </a>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedId((current) =>
                      current === selectedLocation.id ? null : selectedLocation.id,
                    )
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[11px] font-semibold transition-colors hover:bg-muted"
                >
                  <MapPin className="size-3.5" /> Show on map
                </button>
              </div>
            </section>
          )}

          <div>
            <p className="text-[9.5px] font-bold uppercase tracking-[0.13em] text-muted-foreground">
              Verified locations <span className="ml-1 tabular-nums">{searched.length}</span>
            </p>
            {searched.length === 0 ? (
              <p className="mt-1.5 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-3 text-[11px] leading-4 text-muted-foreground">
                {emptyMessage}
              </p>
            ) : (
              <div className="mt-1.5 space-y-1.5">
                {searched.map((location) => {
                  const candidate = candidatesByOrg.get(location.id);
                  const selected = selectedId === location.id;
                  return (
                    <button
                      key={location.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedId(location.id)}
                      className={cn(
                        "flex w-full min-w-0 items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors",
                        selected
                          ? "border-primary/40 bg-primary/[0.06]"
                          : "border-border bg-background/70 hover:border-primary/25 hover:bg-background",
                      )}
                    >
                      <span
                        aria-hidden
                        className="mt-1 size-2.5 shrink-0 rounded-full border-2 border-white shadow-sm"
                        style={{ background: organizationMarkerColor(location) }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[11.5px] font-semibold leading-4">
                          {location.name}
                        </span>
                        <span className="mt-0.5 block text-[10px] leading-4 text-muted-foreground">
                          {locationTypeLabel(location.type)} · {location.city}
                          {location.area ? ` · ${location.area}` : ""}
                        </span>
                        {candidate && (
                          <span className="mt-1 inline-flex rounded-full bg-teal-50 px-1.5 py-0.5 text-[9px] font-bold text-teal-700">
                            {candidate.usableUnits} free unit(s) · eligible supply
                          </span>
                        )}
                      </span>
                      <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {data.missingLocations.length > 0 && (
            <details className="rounded-xl border border-amber-300/60 bg-amber-50/70 px-3 py-2 text-[10.5px] text-amber-950">
              <summary className="flex cursor-pointer items-center gap-1.5 font-semibold">
                <MapPinOff className="size-3.5" />
                {data.missingLocations.length} verified location
                {data.missingLocations.length === 1 ? "" : "s"} without usable
                coordinates
              </summary>
              <ul className="mt-1.5 space-y-1 pl-5">
                {data.missingLocations.map((location) => (
                  <li key={location.id} className="list-disc leading-4">
                    <span className="font-semibold">{location.name}</span>
                    {" · "}
                    {location.city}
                    {" — "}
                    {location.reason.toLowerCase()}.
                    {location.isOwnBase ? " This is your organization." : ""}
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 pl-5 text-[9.5px] leading-4 text-amber-900/80">
                These organizations are registered but are not plotted, because an
                approximate or fabricated map position would be misleading.
              </p>
            </details>
          )}

          {panelFooter}
        </div>
      </MapPanel>
    </MapWorkspace>
  );
}

/**
 * Reusable full-workspace organization network map. It reads verified locations
 * and the viewer's own-base flag from the backend, keeps GPS local to the
 * browser and never merges the user's live position with an organization
 * coordinate. Search, filters, results, selected hospital details, directions
 * and the legend float above the map.
 */
export function OrganizationMapPanel({
  candidates = [],
  className,
  panelHeader,
  panelFooter,
  panelTitle = "Hospitals & locations",
  panelSubtitle = "Search verified hospitals and blood banks",
  defaultPanelOpen = true,
}: {
  candidates?: OrganizationMapCandidate[];
  className?: string;
  /** Content shown at the top of the floating panel (for example page filters). */
  panelHeader?: ReactNode;
  /** Content shown below the location list (for example stock results). */
  panelFooter?: ReactNode;
  panelTitle?: string;
  panelSubtitle?: string;
  defaultPanelOpen?: boolean;
}) {
  return (
    <MapPanelErrorBoundary>
      <OrganizationMapData
        candidates={candidates}
        className={className}
        panelHeader={panelHeader}
        panelFooter={panelFooter}
        panelTitle={panelTitle}
        panelSubtitle={panelSubtitle}
        defaultPanelOpen={defaultPanelOpen}
      />
    </MapPanelErrorBoundary>
  );
}
