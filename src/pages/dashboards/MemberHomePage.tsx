import { api } from "@/convex/_generated/api";
import { LilyIcon } from "@/components/appointments/LilyIcon";
import { LifeLinkLogo } from "@/components/lifelink/Logo";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import useEmblaCarousel from "embla-carousel-react";
import { useQuery } from "convex/react";

import {
  Ambulance,
  Calendar,
  Droplets,
  TestTube,
  Receipt,
  FileText,
  Heart,
  Pill,
  ChevronRight,
  FlaskConical,
  Loader2,
  RefreshCw,
  Stethoscope,
  UserRound,
  X,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";

function initials(name?: string | null) {
  if (!name) return "M";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

const BOOKING_SERVICES = [
  {
    key: "ambulance",
    label: "Ambulance",
    description: "Emergency transport",
    href: "/ambulance?auto=1",
    icon: Ambulance,
    color: "bg-red-100 text-red-700 ring-1 ring-red-200",
  },
  {
    key: "appointments",
    label: "Appointment",
    description: "Book a hospital visit",
    href: "/appointments",
    icon: Calendar,
    color: "bg-sky-100 text-sky-700 ring-1 ring-sky-200",
  },
  {
    key: "donation-slots",
    label: "Donation",
    description: "Reserve a camp slot",
    href: "/community/dashboard?section=donate&tab=camps",
    icon: Droplets,
    color: "bg-rose-100 text-rose-700 ring-1 ring-rose-200",
  },
  {
    key: "blood-tests",
    label: "Test",
    description: "Home sample collection",
    href: "/blood-tests",
    icon: TestTube,
    color: "bg-violet-100 text-violet-700 ring-1 ring-violet-200",
  },
] as const;

const HISTORY_SERVICES = [
  {
    key: "bills",
    label: "Bills",
    description: "Bills and payments",
    href: "/bills",
    icon: Receipt,
    color: "bg-amber-100 text-amber-700 ring-1 ring-amber-200",
  },
  {
    key: "reports",
    label: "Reports",
    description: "Lab and medical reports",
    href: "/reports",
    icon: FileText,
    color: "bg-teal-100 text-teal-700 ring-1 ring-teal-200",
  },
  {
    key: "donations",
    label: "History",
    description: "Your blood donations",
    href: "/donations",
    icon: Heart,
    color: "bg-pink-100 text-pink-700 ring-1 ring-pink-200",
  },
  {
    key: "prescriptions",
    label: "Prescriptions",
    description: "Medicines and advice",
    href: "/prescriptions",
    icon: Pill,
    color: "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200",
  },
] as const;

const ALL_SERVICES = [...BOOKING_SERVICES, ...HISTORY_SERVICES];

type GeoStatus = { state: "idle" | "locating" | "error"; message?: string };

function ServiceRow({
  label,
  ariaLabel,
  services,
  geoStatus,
  onAmbulanceClick,
}: {
  label: string;
  ariaLabel: string;
  services:
    | readonly (typeof BOOKING_SERVICES)[number][]
    | readonly (typeof HISTORY_SERVICES)[number][];
  geoStatus?: GeoStatus;
  onAmbulanceClick?: () => void;
}) {
  return (
    <section aria-label={ariaLabel} className="mt-5">
      <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
        {label}
      </h2>
      <div className="mt-3">
        <div
          className="grid [grid-template-columns:repeat(4,minmax(0,1fr))] gap-2 sm:gap-3"
          role="group"
          aria-label="Feature rows"
        >
          {services.map((service) => {
            if (service.key === "ambulance") {
              const locating = geoStatus?.state === "locating";
              return (
                <button
                  key={service.key}
                  type="button"
                  role="listitem"
                  onClick={onAmbulanceClick}
                  disabled={locating}
                  aria-busy={locating}
                  className="group flex min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-sky-200/70 bg-white/80 px-1.5 py-3 text-center shadow-sm outline-none disabled:cursor-wait"
                >
                  <span className={locating ? "relative opacity-60" : "relative"}>
                    <span
                      className={cn(
                        "flex size-12 shrink-0 items-center justify-center rounded-2xl sm:size-14 md:size-16",
                        service.color,
                      )}
                    >
                      <service.icon className="size-6 sm:size-7" />
                    </span>
                    {locating && (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <Loader2 className="size-5 animate-spin text-sky-700" aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className="block max-w-full break-words text-[10px] font-bold leading-snug text-slate-900 sm:text-[11px] md:text-[12px]">
                    {service.label}
                  </span>
                </button>
              );
            }
            return (
              <Link
                key={service.key}
                role="listitem"
                to={service.href}
                className="group flex min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-sky-200/70 bg-white/80 px-1.5 py-3 text-center shadow-sm outline-none"
              >
                <span
                  className={cn(
                    "flex size-12 shrink-0 items-center justify-center rounded-2xl sm:size-14 md:size-16",
                    service.color,
                  )}
                >
                  <service.icon className="size-6 sm:size-7" />
                </span>
                <span
                  className="block max-w-full break-words text-[10px] font-bold leading-snug text-slate-900 sm:text-[11px] md:text-[12px]"
                >
                  {service.label}
                </span>
              </Link>
            );
          })}
        </div>
        {geoStatus?.state === "locating" && (
          <p
            role="status"
            aria-live="polite"
            className="mt-2 flex items-center justify-center gap-1.5 text-[10px] font-semibold text-sky-700"
          >
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            Detecting your location...
          </p>
        )}
        {geoStatus?.state === "error" && (
          <p
            role="alert"
            className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-center text-[10px] font-semibold leading-4 text-rose-700"
          >
            <span>{geoStatus.message}</span>
            <button
              type="button"
              onClick={onAmbulanceClick}
              className="inline-flex items-center gap-1 font-bold text-rose-800 underline underline-offset-2"
            >
              <RefreshCw className="size-2.5" aria-hidden="true" /> Retry
            </button>
          </p>
        )}
      </div>
    </section>
  );
}

class AdErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function AnnouncementCarousel() {
  const ads = useQuery(api.members.listActiveAds);
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true, align: "start" });
  const [adIndex, setAdIndex] = useState(0);
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setAdIndex(emblaApi.selectedScrollSnap());
    onSelect();
    emblaApi.on("select", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi || !ads || ads.length < 2 || reduceMotion) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) emblaApi.scrollNext();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [emblaApi, ads, reduceMotion]);

  if (ads === undefined) {
    return <div className="mt-5 h-56 animate-pulse rounded-3xl bg-muted sm:h-72" />;
  }
  if (ads.length === 0) return null;

  return (
    <section aria-label="LifeLink announcements" className="mt-5 overflow-hidden rounded-3xl">
      <div className="relative">
        <div ref={emblaRef} className="overflow-hidden rounded-3xl">
          <div className="flex touch-pan-y items-stretch">
            {ads.map((ad, index) => {
              const content = (
                <div className="relative flex h-full min-h-56 w-full flex-col justify-end overflow-hidden rounded-3xl bg-foreground p-6 text-background sm:min-h-72 sm:p-8">
                  {ad.imageUrl && (
                    <img
                      src={ad.imageUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 size-full object-cover opacity-55"
                    />
                  )}
                  <div
                    aria-hidden
                    className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/5"
                  />
                  <div className="relative max-w-lg">
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/70">
                      {ad.campaign}
                    </p>
                    <h2 className="mt-1 font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                      {ad.title}
                    </h2>
                    <p className="mt-1 text-[12.5px] leading-5 text-white/80 sm:text-[14px]">
                      {ad.description}
                    </p>
                    {ad.link && (
                      <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-4 py-2 text-[11.5px] font-bold text-foreground">
                        Learn more <ChevronRight className="size-3" />
                      </span>
                    )}
                  </div>
                </div>
              );
              return (
                <div
                  key={ad._id}
                  className="min-w-0 shrink-0 grow-0 basis-full pr-0"
                  aria-hidden={index !== adIndex}
                >
                  {ad.link ? (
                    ad.link.startsWith("https://") ? (
                      <a
                        href={ad.link}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="block"
                      >
                        {content}
                      </a>
                    ) : (
                      <Link to={ad.link} className="block">
                        {content}
                      </Link>
                    )
                  ) : (
                    content
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {ads.length > 1 && (
          <div className="mt-1 flex items-center justify-center">
            {ads.map((ad, index) => (
              <button
                key={ad._id}
                type="button"
                aria-label={`Show announcement ${index + 1}`}
                aria-current={index === adIndex}
                onClick={() => emblaApi?.scrollTo(index)}
                className="flex h-9 min-w-9 items-center justify-center px-1"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full transition-all",
                    index === adIndex ? "w-5 bg-primary" : "w-1.5 bg-muted-foreground/30",
                  )}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default function MemberHomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const me = useQuery(api.profiles.me);
  const [query] = useState("");
  void query;
  const [geoStatus, setGeoStatus] = useState<GeoStatus>({ state: "idle" });
  const detectingLocation = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  void searchRef;
  void query;

  const detectAmbulanceLocation = useCallback(() => {
    if (detectingLocation.current) return;
    detectingLocation.current = true;
    setGeoStatus({ state: "locating" });

    const fail = (message: string) => {
      detectingLocation.current = false;
      setGeoStatus({ state: "error", message });
    };

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      fail("Location access is required to book an ambulance. This browser cannot detect your location.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180
        ) {
          fail("Could not read a valid location. Move to an open area and try again.");
          return;
        }
        detectingLocation.current = false;
        setGeoStatus({ state: "idle" });
        const params = new URLSearchParams({
          auto: "1",
          lat: latitude.toString(),
          lng: longitude.toString(),
        });
        if (Number.isFinite(accuracy) && accuracy > 0) {
          params.set("accuracy", Math.round(accuracy).toString());
        }
        navigate(`/ambulance?${params.toString()}`);
      },
      (positionError) => {
        if (positionError.code === positionError.PERMISSION_DENIED) {
          fail("Location access is required to book an ambulance. Allow location in your browser and retry.");
        } else if (positionError.code === positionError.POSITION_UNAVAILABLE) {
          fail("Your location is unavailable. Check that location services are on and retry.");
        } else {
          fail("Location detection timed out. Move to an open area and retry.");
        }
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }, [navigate]);

  const displayName = me?.memberProfile?.fullName ?? me?.user.name ?? user?.name ?? "Member";
  const avatarUrl = me?.user.avatarUrl ?? null;

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-5xl px-4 pb-12 pt-5 sm:px-6 lg:px-8">
        {/* Floating header: logo is not inside any card or panel. */}
        <header className="flex items-center justify-between gap-2 sm:gap-3">
          <span
            className={cn(
              "shrink-0 transition-all duration-300 ease-out",
              false && "max-sm:w-0 max-sm:overflow-hidden max-sm:opacity-0",
            )}
          >
            <LifeLinkLogo compact />
          </span>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => navigate("/lily")}
              aria-label="Open Lily AI assistant"
              className="flex items-center gap-2 rounded-full border border-sky-100 bg-card px-3 py-2 shadow-sm transition hover:border-teal-200 hover:text-teal-700"
            >
              <LilyIcon className="size-7" />
              <span className="hidden text-[12px] font-semibold text-foreground sm:inline">Lily</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/settings")}
              aria-label="Open Member Settings"
              className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-sky-100 bg-foreground text-[11px] font-bold text-background shadow-sm outline-none transition-transform hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Your profile photo"
                  className="size-full object-cover"
                />
              ) : (
                <span className="flex size-full items-center justify-center bg-primary/10 text-primary">
                  {initials(displayName) || <UserRound className="size-5" />}
                </span>
              )}
            </button>
          </div>
        </header>

        <AdErrorBoundary>
          <AnnouncementCarousel />
        </AdErrorBoundary>

        <ServiceRow
          label="Booking"
          ariaLabel="Booking services"
          services={BOOKING_SERVICES}
          geoStatus={geoStatus}
          onAmbulanceClick={detectAmbulanceLocation}
        />
        <ServiceRow label="History" ariaLabel="History" services={HISTORY_SERVICES} />
      </div>
    </div>
  );
}
