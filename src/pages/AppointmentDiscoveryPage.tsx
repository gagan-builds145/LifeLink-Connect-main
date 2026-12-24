import { api } from "@/convex/_generated/api";
import { LifeLinkLogo } from "@/components/lifelink/Logo";
import { AnimatedSearchPlaceholder } from "@/components/appointments/AnimatedSearchPlaceholder";
import { AppointmentBookingDialog } from "@/components/appointments/AppointmentBookingDialog";
import { HospitalCard, DoctorCard } from "@/components/appointments/ProviderCards";
import { LilyConversation } from "@/components/appointments/LilyConversation";
import {
  DOCTOR_CATEGORIES,
  formatYmd,
  type SpecialtyKey,
} from "@/lib/appointmentDiscovery";
import { cn } from "@/lib/utils";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  Baby,
  BadgeCheck,
  Bone,
  Brain,
  Building2,
  CalendarDays,
  Clock3,
  Ear,
  Eye,
  Flower2,
  HeartPulse,
  Loader2,
  MapPin,
  MessageCircleHeart,
  RotateCcw,
  Search,
  ShieldCheck,
  Smile,
  Sparkles,
  Stethoscope,
  UserRound,
  Wind,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router";

type IconComponent = ComponentType<{ className?: string }>;

const CATEGORY_VISUALS: Record<
  SpecialtyKey,
  { icon: IconComponent; tile: string }
> = {
  general_physician: {
    icon: Stethoscope,
    tile: "from-sky-100 to-teal-50 text-teal-700 ring-teal-100",
  },
  cardiologist: {
    icon: HeartPulse,
    tile: "from-rose-100 to-pink-50 text-rose-600 ring-rose-100",
  },
  dermatologist: {
    icon: Sparkles,
    tile: "from-amber-100 to-orange-50 text-amber-600 ring-amber-100",
  },
  neurologist: {
    icon: Brain,
    tile: "from-violet-100 to-indigo-50 text-violet-600 ring-violet-100",
  },
  orthopedic: {
    icon: Bone,
    tile: "from-slate-100 to-sky-50 text-slate-600 ring-slate-200",
  },
  pediatrician: {
    icon: Baby,
    tile: "from-pink-100 to-rose-50 text-pink-600 ring-pink-100",
  },
  gynecologist: {
    icon: Flower2,
    tile: "from-fuchsia-100 to-rose-50 text-fuchsia-600 ring-fuchsia-100",
  },
  ent_specialist: {
    icon: Ear,
    tile: "from-cyan-100 to-sky-50 text-cyan-700 ring-cyan-100",
  },
  dentist: {
    icon: Smile,
    tile: "from-emerald-100 to-teal-50 text-emerald-700 ring-emerald-100",
  },
  ophthalmologist: {
    icon: Eye,
    tile: "from-blue-100 to-sky-50 text-blue-700 ring-blue-100",
  },
  psychiatrist: {
    icon: MessageCircleHeart,
    tile: "from-indigo-100 to-violet-50 text-indigo-600 ring-indigo-100",
  },
  pulmonologist: {
    icon: Wind,
    tile: "from-teal-100 to-cyan-50 text-teal-700 ring-teal-100",
  },
};

type BookingTarget = { doctorProfileId: string; doctorName?: string };

function isHealthConcern(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;
  if (/\b(what is|what does|who is|define|explain)\b/.test(normalized) && !/\b(i|my|me)\b/.test(normalized)) {
    return false;
  }
  const healthKeywords = [
    "feel",
    "feeling",
    "pain",
    "hurt",
    "tired",
    "weak",
    "dizzy",
    "nausea",
    "headache",
    "fever",
    "cough",
    "symptom",
    "sick",
    "unwell",
    "discomfort",
    "ache",
    "heavy",
    "exhausted",
    "dizziness",
    "nauseous",
  ];
  if (healthKeywords.some((keyword) => normalized.includes(keyword))) return true;
  if (/\b(i have|i am|i'm|i feel|my body|my head|my stomach|my chest)\b/.test(normalized)) return true;
  return false;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function ResultsSkeleton({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-sky-100 bg-white/90 px-4 py-3.5 text-[12.5px] text-slate-500 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
      <Loader2 className="size-4 animate-spin text-teal-600" />
      {label}
    </div>
  );
}

export default function AppointmentDiscoveryPage() {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [debounced, setDebounced] = useState("");
  const [searchMode, setSearchMode] = useState<"doctor" | "hospital" | undefined>();
  const [aiSeed, setAiSeed] = useState<string | null>(null);
  const [bookingDoctor, setBookingDoctor] = useState<BookingTarget | null>(null);
  const lastAutoOpened = useRef<string | null>(null);
  const searchBarRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const previousAppointments = useQuery(api.appointmentDiscovery.myDoctorAppointments);
  const searchResult = useQuery(
    api.appointmentDiscovery.search,
    aiSeed === null && debounced
      ? { query: debounced, mode: searchMode }
      : "skip",
  );

  useEffect(() => {
    const trimmed = input.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => setDebounced(trimmed), 430);
    return () => window.clearTimeout(timer);
  }, [input]);

  // Automatically open Lily when the server recognises symptom text. There is
  // no AI toggle button in the search bar.
  useEffect(() => {
    if (!searchResult || aiSeed !== null || searchMode) return;
    if (!debounced || searchResult.query !== debounced || debounced !== input.trim()) return;
    if (searchResult.intent !== "symptom") return;
    if (lastAutoOpened.current === debounced) return;
    lastAutoOpened.current = debounced;
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem("lily.pendingMessage", searchResult.query);
      } catch {
        /* ignore */
      }
      navigate("/lily");
      setInput("");
      setDebounced("");
      setSearchMode(undefined);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [searchResult, aiSeed, debounced, input, searchMode]);

  const handleInputChange = (value: string) => {
    setInput(value);
    setSearchMode(undefined);
    lastAutoOpened.current = null;
    if (!value.trim()) setDebounced("");
  };

  const clearSearch = () => {
    setInput("");
    setDebounced("");
    setSearchMode(undefined);
    lastAutoOpened.current = null;
    inputRef.current?.focus();
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    if (isHealthConcern(trimmed)) {
      try {
        window.sessionStorage.setItem("lily.pendingMessage", trimmed);
      } catch {
        /* ignore */
      }
      navigate("/lily");
      setInput("");
      setDebounced("");
      setSearchMode(undefined);
      lastAutoOpened.current = null;
      return;
    }
    lastAutoOpened.current = null;
    setDebounced(trimmed);
  };

  const chooseCategory = (label: string) => {
    lastAutoOpened.current = null;
    setSearchMode(undefined);
    setInput(label);
    setDebounced(label);
    window.setTimeout(() => {
      searchBarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 20);
  };

  const openLilyForSymptoms = () => {
    const text = (input.trim() || debounced.trim()).slice(0, 200);
    if (!text) return;
    setAiSeed(text);
    setInput("");
    setDebounced("");
    setSearchMode(undefined);
    lastAutoOpened.current = null;
  };

  const handleBackFromLily = () => {
    setAiSeed(null);
    setInput("");
    setDebounced("");
    setSearchMode(undefined);
    lastAutoOpened.current = null;
    window.setTimeout(() => inputRef.current?.focus(), 80);
  };

  const openBooking = (doctorProfileId: string, doctorName?: string) => {
    setBookingDoctor({ doctorProfileId, doctorName });
  };

  const trimmedInput = input.trim();
  const queryReady = debounced.length > 0 && debounced === trimmedInput;
  const searchBusy = Boolean(
    trimmedInput &&
      (!queryReady ||
        searchResult === undefined ||
        searchResult.query !== debounced ||
        (searchMode === "doctor" && searchResult.intent !== "doctor")),
  );

  if (aiSeed !== null) {
    return (
      <main className="min-h-dvh overflow-x-hidden bg-[linear-gradient(180deg,#ffffff_0%,#eefbfa_42%,#eaf5fb_100%)]">
        <header className="sticky top-0 z-30 border-b border-white/70 bg-white/85 backdrop-blur-xl">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <LifeLinkLogo compact className="shrink-0" />
            <div className="flex items-center gap-2">
              <span className="hidden rounded-full bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-100 sm:inline-flex">
                Book Appointment
              </span>
              <Link
                to="/community/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:border-teal-200 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
              >
                <ArrowLeft className="size-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
                <span className="sm:hidden">Home</span>
              </Link>
            </div>
          </div>
        </header>
        <div className="px-4 pb-3 pt-3 sm:px-6">
          <LilyConversation
            key={aiSeed}
            initialText={aiSeed}
            onBack={handleBackFromLily}
            onChooseDoctor={(doctorProfileId, doctorName) =>
              openBooking(doctorProfileId, doctorName)
            }
          />
        </div>
        {bookingDoctor ? (
          <AppointmentBookingDialog
            doctorProfileId={bookingDoctor.doctorProfileId}
            doctorNameHint={bookingDoctor.doctorName}
            onClose={() => setBookingDoctor(null)}
          />
        ) : null}
      </main>
    );
  }

  return (
    <main className="min-h-dvh overflow-x-hidden bg-[linear-gradient(180deg,#ffffff_0%,#f1fbfa_36%,#edf6fb_100%)]">
      <header className="sticky top-0 z-30 border-b border-white/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <LifeLinkLogo compact className="shrink-0" />
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden rounded-full bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-100 sm:inline-flex">
              Book Appointment
            </span>
            <Link
              to="/community/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:border-teal-200 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
            >
              <ArrowLeft className="size-3.5" />
              <span className="hidden sm:inline">Dashboard</span>
              <span className="sm:hidden">Home</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="relative mx-auto w-full max-w-6xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
        {/* Hero and smart search */}
        <section
          ref={searchBarRef}
          aria-label="Appointment search"
          className="relative scroll-mt-24 overflow-hidden rounded-[28px] border border-white/80 bg-white/70 px-4 py-6 shadow-[0_18px_55px_rgba(13,116,144,0.08)] backdrop-blur-sm sm:px-8 sm:py-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-gradient-to-br from-teal-100/70 to-sky-100/40 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 size-56 rounded-full bg-gradient-to-br from-violet-100/50 to-teal-50/30 blur-3xl"
          />
          <div className="relative mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-teal-700 ring-1 ring-teal-100">
              <Sparkles className="size-3.5" />
              Smart appointment discovery
            </p>
            <h1 className="mt-3 font-display text-[28px] font-extrabold leading-tight tracking-tight text-slate-900 sm:text-4xl">
              Find the right doctor for what you&apos;re feeling.
            </h1>
            <p className="mx-auto mt-2.5 max-w-2xl text-[13px] leading-relaxed text-slate-500 sm:text-sm">
              Search by hospital, doctor name or specialty — or describe your symptoms and Lily
              will automatically help you find verified care.
            </p>

            <form onSubmit={submitSearch} className="mt-5 sm:mt-6">
              <div className="relative mx-auto flex items-center rounded-2xl border border-sky-100 bg-white shadow-[0_10px_30px_rgba(14,116,144,0.1)] transition focus-within:border-teal-300 focus-within:shadow-[0_0_0_4px_rgba(20,184,166,0.12),0_12px_34px_rgba(14,116,144,0.12)] sm:rounded-3xl">
                <Search
                  className="pointer-events-none absolute left-4 size-5 text-teal-600 sm:left-5"
                  aria-hidden="true"
                />
                <label htmlFor="appointment-search-input" className="sr-only">
                  Search hospitals, doctors, specialties or describe symptoms
                </label>
                <input
                  ref={inputRef}
                  id="appointment-search-input"
                  value={input}
                  onChange={(event) => handleInputChange(event.target.value)}
                  maxLength={200}
                  autoComplete="off"
                  enterKeyHint="search"
                  placeholder=" "
                  className="h-14 min-w-0 w-full rounded-2xl bg-transparent pl-12 pr-12 text-base font-medium text-slate-800 outline-none placeholder:text-transparent sm:h-16 sm:rounded-3xl sm:pl-14 sm:pr-14 sm:text-[17px]"
                />
                {input.length === 0 ? <AnimatedSearchPlaceholder /> : null}
                {input.length > 0 ? (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Clear search text"
                    className="absolute right-2.5 flex size-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 sm:right-3.5"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
              <p className="mt-2.5 text-[11px] text-slate-400">
                Try a hospital, a doctor, a specialty, or how you feel. Lily opens automatically
                when you describe symptoms.
              </p>
            </form>
          </div>
        </section>

        {/* Live search results */}
        {trimmedInput ? (
          <section
            aria-label="Search results"
            aria-live="polite"
            className="appointment-result-enter mt-5"
          >
            {searchBusy || !searchResult ? (
              <ResultsSkeleton label="Searching verified LifeLink doctors and hospitals…" />
            ) : searchResult.intent === "symptom" ? (
              <div className="flex items-center gap-3 rounded-2xl border border-teal-100 bg-teal-50/60 px-4 py-4 text-[13px] text-teal-800">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white">
                  <Sparkles className="size-4" />
                </span>
                <p>
                  This sounds like a symptom. Opening Lily to help you understand it safely and find
                  verified care…
                </p>
              </div>
            ) : searchResult.intent === "ambiguous" ? (
              <div className="rounded-2xl border border-sky-100 bg-white p-4 shadow-[0_2px_12px_rgba(14,116,144,0.05)] sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
                    <MessageCircleHeart className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-[15px] font-extrabold text-slate-900">
                      What would you like to find?
                    </h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
                      {searchResult.prompt ??
                        "Would you like to search for a doctor or hospital, or describe your symptoms to Lily?"}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSearchMode("doctor")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2.5 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50"
                      >
                        <Search className="size-3.5" />
                        Search for a doctor
                      </button>
                      <button
                        type="button"
                        onClick={openLilyForSymptoms}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-[12.5px] font-semibold text-teal-700 transition hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
                      >
                        <Sparkles className="size-3.5" />
                        Describe symptoms to Lily
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : searchResult.message &&
              searchResult.doctors.length === 0 &&
              searchResult.hospitals.length === 0 ? (
              <div className="rounded-2xl border border-amber-100 bg-amber-50/80 p-4 text-[13px] leading-relaxed text-amber-900">
                {searchResult.message}
              </div>
            ) : (
              <div className="space-y-5">
                {searchResult.intent === "doctor" ? (
                  <div>
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900">
                          Doctors matching “{searchResult.query}”
                        </h2>
                        <p className="mt-1 text-[12px] text-slate-500">
                          {searchResult.doctors.length} verified doctor
                          {searchResult.doctors.length === 1 ? "" : "s"} found
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-100">
                        <BadgeCheck className="size-3.5" />
                        Approved &amp; verified only
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {searchResult.doctors.map((doctor) => (
                        <DoctorCard
                          key={doctor.doctorProfileId}
                          doctor={doctor}
                          onBook={(selected) => openBooking(selected.doctorProfileId, selected.fullName)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {searchResult.intent === "hospital" ? (
                  <div>
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900">
                          Hospitals matching “{searchResult.query}”
                        </h2>
                        <p className="mt-1 text-[12px] text-slate-500">
                          {searchResult.hospitals.length} verified hospital
                          {searchResult.hospitals.length === 1 ? "" : "s"} found
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-100">
                        <ShieldCheck className="size-3.5" />
                        Verified hospitals only
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                      {searchResult.hospitals.map((hospital) => (
                        <HospitalCard
                          key={hospital.organizationId}
                          hospital={hospital}
                          onChooseDoctor={(id, name) => openBooking(id, name)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {searchResult.intent === "specialty" ? (
                  <>
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900">
                          {searchResult.specialty?.label ?? "Specialty"} doctors &amp; hospitals
                        </h2>
                        <p className="mt-1 text-[12px] text-slate-500">
                          Verified LifeLink providers for this specialty
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-100">
                        <BadgeCheck className="size-3.5" />
                        Approved &amp; verified only
                      </span>
                    </div>
                    {searchResult.doctors.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                        {searchResult.doctors.map((doctor) => (
                          <DoctorCard
                            key={doctor.doctorProfileId}
                            doctor={doctor}
                            onBook={(selected) =>
                              openBooking(selected.doctorProfileId, selected.fullName)
                            }
                          />
                        ))}
                      </div>
                    ) : null}
                    {searchResult.hospitals.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {searchResult.hospitals.map((hospital) => (
                          <HospitalCard
                            key={hospital.organizationId}
                            hospital={hospital}
                            onChooseDoctor={(id, name) => openBooking(id, name)}
                          />
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            )}
          </section>
        ) : null}

        {/* Common doctor categories */}
        <section aria-label="Common doctor categories" className="mt-9 sm:mt-11">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                Common doctor categories
              </h2>
              <p className="mt-1 text-[12.5px] text-slate-500">
                Choose a specialty to see verified doctors and hospitals.
              </p>
            </div>
            <span className="hidden items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-slate-500 ring-1 ring-sky-100 sm:inline-flex">
              <ShieldCheck className="size-3.5 text-teal-600" />
              Real LifeLink providers only
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
            {DOCTOR_CATEGORIES.map((category) => {
              const visual = CATEGORY_VISUALS[category.key];
              const Icon = visual.icon;
              const selected = input.trim() === category.label;
              return (
                <button
                  key={category.key}
                  type="button"
                  onClick={() => chooseCategory(category.label)}
                  aria-pressed={selected}
                  className={cn(
                    "group flex min-w-0 flex-col items-start gap-2.5 rounded-2xl border bg-white p-3.5 text-left shadow-[0_2px_10px_rgba(15,23,42,0.035)] transition hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-[0_12px_28px_rgba(13,148,136,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 sm:gap-3 sm:rounded-3xl sm:p-4",
                    selected
                      ? "border-teal-400 ring-2 ring-teal-100"
                      : "border-sky-100/90",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-10 items-center justify-center rounded-xl bg-gradient-to-br ring-1 transition group-hover:scale-105 sm:size-11",
                      visual.tile,
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-[13px] font-bold leading-tight text-slate-900 sm:text-sm">
                      {category.label}
                    </span>
                    <span className="mt-1 line-clamp-2 block text-[10.5px] leading-snug text-slate-500 sm:text-[11px]">
                      {category.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Previous doctor appointments */}
        <section aria-label="Previously booked appointments" className="mt-10 sm:mt-12">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                Previously Booked Appointments
              </h2>
              <p className="mt-1 text-[12.5px] text-slate-500">
                Your doctor appointments, visible only to your account.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-slate-500 ring-1 ring-sky-100">
              <CalendarDays className="size-3.5 text-teal-600" />
              Private to you
            </span>
          </div>

          {previousAppointments === undefined ? (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="h-32 animate-pulse rounded-3xl border border-sky-100 bg-white/80" />
              <div className="h-32 animate-pulse rounded-3xl border border-sky-100 bg-white/80" />
            </div>
          ) : previousAppointments.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-3xl border border-dashed border-sky-200 bg-white/80 px-5 py-8 text-center sm:py-10">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
                <CalendarDays className="size-5" />
              </span>
              <h3 className="mt-3 font-display text-base font-extrabold text-slate-900">
                No doctor appointments yet
              </h3>
              <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-slate-500">
                Search for a hospital or doctor, choose a specialty, or tell Lily how you feel.
                Your booked doctor appointments will appear here.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {previousAppointments.map((appointment) => {
                const statusLabel =
                  appointment.status === "booked" ? "Booked" : "Cancelled";
                return (
                  <article
                    key={appointment.appointmentId}
                    className="flex min-w-0 flex-col rounded-3xl border border-sky-100/90 bg-white p-4 shadow-[0_2px_12px_rgba(14,116,144,0.05)] transition hover:border-teal-200 hover:shadow-[0_10px_26px_rgba(13,148,136,0.08)]"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-teal-50 to-sky-100 text-xs font-bold text-teal-700 ring-1 ring-teal-100">
                        {appointment.photoUrl ? (
                          <img
                            src={appointment.photoUrl}
                            alt={`${appointment.doctorName} profile`}
                            className="size-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          initials(appointment.doctorName) || <UserRound className="size-5" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-[15px] font-extrabold text-slate-900">
                              {appointment.doctorName}
                            </h3>
                            <p className="truncate text-[12px] font-medium text-slate-600">
                              {appointment.specialty ?? "Specialty not listed"}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1",
                              appointment.status === "booked"
                                ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
                                : "bg-slate-100 text-slate-500 ring-slate-200",
                            )}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-slate-500">
                          <Building2 className="size-3.5 shrink-0 text-sky-500" />
                          <span className="truncate">
                            {appointment.hospitalName}
                            {appointment.hospitalCity ? ` · ${appointment.hospitalCity}` : ""}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px] font-medium text-slate-600">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 ring-1 ring-slate-100">
                        <CalendarDays className="size-3.5 text-teal-600" />
                        {formatYmd(appointment.date)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 ring-1 ring-slate-100">
                        <Clock3 className="size-3.5 text-teal-600" />
                        {appointment.time}
                      </span>
                    </div>

                    <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <p className="min-w-0 truncate text-[11px] text-slate-400">
                        {appointment.qualification ?? "Verified doctor appointment"}
                      </p>
                      <button
                        type="button"
                        disabled={!appointment.canBookAgain}
                        onClick={() =>
                          openBooking(appointment.doctorProfileId, appointment.doctorName)
                        }
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40",
                          appointment.canBookAgain
                            ? "border border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100"
                            : "cursor-not-allowed bg-slate-100 text-slate-400",
                        )}
                      >
                        <RotateCcw className="size-3.5" />
                        {appointment.canBookAgain ? "Book again" : "Unavailable"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-teal-600" />
            Only verified hospitals and approved doctors are shown
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-3.5 text-sky-500" />
            Recommendations use your Member service area when available
          </span>
        </div>
      </div>

      {bookingDoctor ? (
        <AppointmentBookingDialog
          doctorProfileId={bookingDoctor.doctorProfileId}
          doctorNameHint={bookingDoctor.doctorName}
          onClose={() => setBookingDoctor(null)}
        />
      ) : null}
    </main>
  );
}
