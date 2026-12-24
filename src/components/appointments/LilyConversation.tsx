import { api } from "@/convex/_generated/api";
import {
  DURATION_OPTIONS,
  SEVERITY_OPTIONS,
  TREND_OPTIONS,
  type DoctorResult,
  type DurationValue,
  type SeverityValue,
  type TrendValue,
} from "@/lib/appointmentDiscovery";
import { cn } from "@/lib/utils";
import { useAction, useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronRight,
  ClipboardList,
  Globe,
  Loader2,
  LocateFixed,
  MapPin,
  MessageCircleHeart,
  PhoneCall,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Stethoscope,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { DoctorCard, HospitalCard } from "./ProviderCards";
import { LilyAssistant, type LilyMood } from "./LilyAssistant";
import "./discovery.css";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
};

type Stage = "checklist" | "followup" | "recommendations";

const GREETING =
  "Hi! I’m Lily, your LifeLink health assistant. Tell me what you’re experiencing, and I’ll help you understand your symptoms and find the right healthcare professional.";

const FALLBACK_EXAMPLES = [
  "I have fever and headache",
  "My stomach hurts",
  "I have a skin rash",
];

function ChoicePill({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-xl border px-3 py-2 text-left text-[12px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50",
        active
          ? "border-teal-500 bg-teal-600 text-white shadow-sm"
          : "border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:bg-teal-50/60",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Full Lily conversation interface. The conversation transcript lives only in
 * React state for this visit; symptom messages are sent to the server for
 * analysis and are not written to the database.
 */
export function LilyConversation({
  initialText,
  onBack,
  onChooseDoctor,
}: {
  initialText: string;
  onBack: () => void;
  onChooseDoctor: (doctorProfileId: string, doctorName: string) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: "seed", role: "user", text: initialText },
  ]);
  const messageId = useRef(1);
  const [contextText, setContextText] = useState(initialText);
  const [latestMessage, setLatestMessage] = useState(initialText);
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [customSymptoms, setCustomSymptoms] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [location, setLocation] = useState("");
  const [externalBusy, setExternalBusy] = useState(false);
  const [externalResults, setExternalResults] = useState<
    Array<{ name: string; address: string | null; distanceKm: number | null; phone: string | null; website: string | null; mapsUrl: string | null }>
  >([]);
  const [externalMessage, setExternalMessage] = useState<string | null>(null);
  const [externalConfigured, setExternalConfigured] = useState(true);
  const [inputFocused, setInputFocused] = useState(false);
  const [stage, setStage] = useState<Stage>("checklist");
  const [duration, setDuration] = useState<DurationValue | undefined>();
  const [severity, setSeverity] = useState<SeverityValue | undefined>();
  const [trend, setTrend] = useState<TrendValue | undefined>();
  const [hadBefore, setHadBefore] = useState<boolean | undefined>();
  const [mood, setMood] = useState<LilyMood>("idle");
  const moodTimer = useRef<number | null>(null);
  const lastReplyRef = useRef<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const searchExternal = useAction(api.externalDoctorSearch.searchExternal);
  const liveAnalysis = useQuery(api.appointmentDiscovery.analyze, {
    text: contextText,
    latestMessage,
    selectedSymptoms,
    customSymptoms,
    duration,
    severity,
    trend,
    hadBefore,
    location: location.trim() || undefined,
  });
  // Keep showing the last reply and controls while a newer analysis request is
  // in flight, so selecting a checkbox never makes the checklist flicker.
  const [lastAnalysis, setLastAnalysis] = useState<typeof liveAnalysis>(undefined);
  useEffect(() => {
    if (!liveAnalysis) return;
    const timer = window.setTimeout(() => setLastAnalysis(liveAnalysis), 0);
    return () => window.clearTimeout(timer);
  }, [liveAnalysis]);
  const analysis = liveAnalysis ?? lastAnalysis;

  const setTemporaryMood = useCallback((next: LilyMood, ms: number) => {
    if (moodTimer.current) window.clearTimeout(moodTimer.current);
    setMood(next);
    moodTimer.current = window.setTimeout(() => {
      setMood("idle");
      moodTimer.current = null;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (moodTimer.current) window.clearTimeout(moodTimer.current);
    };
  }, []);

  // Lily speaks briefly when a new server reply arrives.
  useEffect(() => {
    if (!liveAnalysis) return;
    if (lastReplyRef.current === liveAnalysis.reply) return;
    lastReplyRef.current = liveAnalysis.reply;
    const timer = window.setTimeout(() => setTemporaryMood("speaking", 1500), 0);
    return () => window.clearTimeout(timer);
  }, [liveAnalysis, setTemporaryMood]);

  useEffect(() => {
    // Do not move the conversation when Lily's first reply arrives; keep the
    // greeting and top of the checklist visible. Follow-up messages can scroll.
    if (messages.length <= 1) return;
    scrollEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  const activeMood: LilyMood =
    mood !== "idle"
      ? mood
      : !liveAnalysis
        ? "thinking"
        : inputFocused || chatInput.trim()
          ? "listening"
          : "idle";

  const toggleSymptom = (label: string) => {
    setSelectedSymptoms((current) =>
      current.includes(label) ? current.filter((item) => item !== label) : [...current, label],
    );
    setTemporaryMood("react", 650);
  };

  const removeCustomSymptom = (label: string) => {
    setCustomSymptoms((current) => current.filter((item) => item !== label));
    setTemporaryMood("react", 550);
  };

  const addCustomSymptom = () => {
    const value = customInput.trim().slice(0, 80);
    if (!value) return;
    const exists = [...selectedSymptoms, ...customSymptoms].some(
      (item) => item.toLowerCase() === value.toLowerCase(),
    );
    if (!exists) setCustomSymptoms((current) => [...current, value]);
    setCustomInput("");
    setTemporaryMood("react", 650);
  };

  const sendMessageText = (raw: string) => {
    const text = raw.trim();
    if (!text || !analysis) return;
    const newMessages: ChatMessage[] = [];
    if (analysis.reply) {
      newMessages.push({
        id: `a-${messageId.current++}`,
        role: "assistant",
        text: analysis.reply,
      });
    }
    newMessages.push({ id: `u-${messageId.current++}`, role: "user", text });
    setMessages((current) => [...current, ...newMessages]);
    setContextText((current) => `${current} ${text}`.trim());
    setLatestMessage(text);
    setChatInput("");
    setTemporaryMood("react", 500);
  };

  const handleChatSubmit = (event: FormEvent) => {
    event.preventDefault();
    sendMessageText(chatInput);
  };

  const handleChatKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessageText(chatInput);
    }
  };

  const handleExternalSearch = async () => {
    if (!analysis?.suggestedSpecialty) return;
    setExternalBusy(true);
    setExternalMessage(null);
    setExternalResults([]);
    const specialty = analysis.suggestedSpecialty.label;
    let lat: number | null = null;
    let lng: number | null = null;
    if (typeof navigator !== "undefined" && "geolocation" in navigator) {
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 10_000,
            maximumAge: 300_000,
          });
        });
        lat = position.coords.latitude;
        lng = position.coords.longitude;
      } catch {
        lat = null;
        lng = null;
      }
    }
    if (lat === null || lng === null) {
      setExternalBusy(false);
      setExternalMessage(
        "Location permission is needed to search outside LifeLink. Allow location or enter a city above, then retry.",
      );
      return;
    }
    try {
      const result = await searchExternal({
        specialty,
        latitude: lat,
        longitude: lng,
        radiusKm: 25,
      });
      setExternalConfigured(result.configured);
      setExternalResults(result.results);
      setExternalMessage(result.message);
    } catch (error) {
      setExternalMessage(
        error instanceof Error ? error.message : "External search failed.",
      );
    } finally {
      setExternalBusy(false);
    }
  };

  const canContinueFollowUp = Boolean(duration && severity && trend);
  const effectiveStage: Stage =
    stage === "recommendations" && analysis?.readyForRecommendations
      ? "recommendations"
      : stage === "followup"
        ? "followup"
        : "checklist";

  const doctors: DoctorResult[] = analysis?.doctors ?? [];

  return (
    <section
      aria-label="Lily appointment assistant"
      className="appointment-ai-enter mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-teal-100/80 bg-white shadow-[0_24px_70px_rgba(13,116,144,0.13)] lg:min-h-[560px] lg:flex-row"
    >
      {/* Lily stays anchored inside her own panel, never floating over the chat. */}
      <aside className="flex shrink-0 items-center gap-3 border-b border-teal-100/70 bg-gradient-to-br from-teal-50 via-sky-50/80 to-white p-3 sm:px-4 lg:w-[228px] lg:flex-col lg:justify-start lg:gap-4 lg:border-b-0 lg:border-r lg:p-5">
        <LilyAssistant
          mood={activeMood}
          className="w-[82px] shrink-0 sm:w-[96px] lg:w-[172px]"
        />
        <div className="min-w-0 lg:text-center">
          <div className="flex flex-wrap items-center gap-1.5 lg:justify-center">
            <p className="font-display text-lg font-extrabold tracking-tight text-slate-900">Lily</p>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-600/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-700">
              <Sparkles className="size-3" />
              AI assistant
            </span>
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">
            LifeLink health assistant
          </p>
          <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200/80">
            <ShieldAlert className="size-3 text-amber-500" />
            Not a doctor
          </p>
          <p className="mt-2 hidden text-[10.5px] leading-relaxed text-slate-500 lg:block">
            Lily gives general guidance only. She cannot diagnose, prescribe or rule out an emergency.
          </p>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
          >
            <ArrowLeft className="size-3.5" />
            Back to appointment search
          </button>
          <span className="text-[10.5px] font-medium text-slate-400">
            Private session · chat is not saved
          </span>
        </header>

        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 sm:py-5">
          {/* Static greeting */}
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700">
              <Sparkles className="size-3.5" />
            </span>
            <div className="max-w-[92%] rounded-2xl rounded-tl-md border border-teal-100/80 bg-teal-50/50 px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-700 sm:max-w-[85%] sm:text-sm">
              {GREETING}
            </div>
          </div>

          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="flex justify-end">
                <div className="ml-auto max-w-[88%] break-words rounded-2xl rounded-br-md bg-gradient-to-br from-teal-600 to-sky-700 px-3.5 py-2.5 text-[13px] leading-relaxed text-white shadow-sm sm:max-w-[78%] sm:text-sm">
                  {message.text}
                </div>
              </div>
            ) : (
              <div key={message.id} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700">
                  <Sparkles className="size-3.5" />
                </span>
                <div className="max-w-[92%] whitespace-pre-line break-words rounded-2xl rounded-tl-md border border-slate-200/80 bg-white px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-700 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:max-w-[85%] sm:text-sm">
                  {message.text}
                </div>
              </div>
            ),
          )}

          {/* Live Lily response / thinking state */}
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-teal-100 text-teal-700">
              <Sparkles className="size-3.5" />
            </span>
            <div className="min-w-0 max-w-[94%] flex-1 sm:max-w-[88%]">
              {analysis === undefined ? (
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-slate-200/80 bg-white px-3.5 py-3 text-[13px] text-slate-500 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    <span className="lily-typing-dot size-1.5 rounded-full bg-teal-500" />
                    <span className="lily-typing-dot size-1.5 rounded-full bg-teal-500" />
                    <span className="lily-typing-dot size-1.5 rounded-full bg-teal-500" />
                  </span>
                  Lily is thinking…
                </div>
              ) : liveAnalysis === undefined ? (
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-slate-200/80 bg-white px-3.5 py-3 text-[13px] text-slate-500 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    <span className="lily-typing-dot size-1.5 rounded-full bg-teal-500" />
                    <span className="lily-typing-dot size-1.5 rounded-full bg-teal-500" />
                    <span className="lily-typing-dot size-1.5 rounded-full bg-teal-500" />
                  </span>
                  Updating Lily’s guidance…
                </div>
              ) : (
                <div
                  className={cn(
                    "whitespace-pre-line break-words rounded-2xl rounded-tl-md border px-3.5 py-2.5 text-[13px] leading-relaxed shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:text-sm",
                    analysis.emergency
                      ? "border-rose-200 bg-rose-50 text-rose-900"
                      : "border-slate-200/80 bg-white text-slate-700",
                  )}
                >
                  {analysis.reply}
                  {analysis.recognized && analysis.possibleCauses.length > 0 && !analysis.emergency ? (
                    <div className="mt-3 rounded-xl border border-sky-100 bg-sky-50/60 p-2.5 text-[12px] leading-relaxed text-slate-600">
                      <p className="font-semibold text-slate-700">
                        Possible general explanations (not a diagnosis)
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4">
                        {analysis.possibleCauses.map((cause) => (
                          <li key={cause}>{cause}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {analysis.caution && !analysis.emergency ? (
                    <p className="mt-2.5 border-t border-slate-100 pt-2 text-[10.5px] leading-relaxed text-slate-400">
                      {analysis.caution}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {analysis?.emergency ? (
            <div
              role="alert"
              className="appointment-result-enter rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-orange-50 p-4 sm:p-5"
            >
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-sm">
                  <AlertTriangle className="size-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-extrabold text-rose-950">
                    Seek emergency medical help now
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-rose-900">
                    Your symptoms may need emergency care. Call{" "}
                    <strong className="font-extrabold">112</strong> now or go to the nearest emergency
                    department. Do not wait for an appointment.
                  </p>
                  {analysis.emergencyReasons.length > 0 ? (
                    <p className="mt-2 text-[12px] text-rose-800">
                      Warning signs noted: {analysis.emergencyReasons.join(", ")}.
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      href="tel:112"
                      className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-3.5 py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
                    >
                      <PhoneCall className="size-4" />
                      Call 112
                    </a>
                    <button
                      type="button"
                      onClick={onBack}
                      className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2.5 text-[13px] font-semibold text-rose-800 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                    >
                      Return to appointment search
                    </button>
                  </div>
                  <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-rose-700">
                    <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
                    Lily is an AI assistant and cannot rule out an emergency. Do not delay emergency
                    care to continue this chat.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {analysis && !analysis.emergency ? (
            <div className="min-w-0 space-y-3.5 pl-0 sm:pl-[38px]">
              {analysis.suggestedSpecialty ? (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-teal-100 bg-teal-50/50 px-3.5 py-2.5 text-[12px] text-slate-700">
                  <span className="inline-flex items-center gap-1.5 font-bold text-teal-800">
                    <Stethoscope className="size-4" />
                    Suggested starting point: {analysis.suggestedSpecialty.label}
                    {analysis.urgency ? ` · Urgency: ${analysis.urgency.replace("_", " ")}` : ""}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Navigation suggestion, not a diagnosis.
                  </span>
                </div>
              ) : null}

              {!analysis.recognized && analysis.intent === "unclear" ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
                  <p className="text-[12.5px] leading-relaxed text-slate-600">
                    I may not have understood that fully. You can describe a symptom in your own
                    words, or try one of these examples:
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {FALLBACK_EXAMPLES.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => sendMessageText(example)}
                        className="rounded-full border border-teal-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-teal-700 transition hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>
              ) : effectiveStage === "checklist" ? (
                <div className="appointment-result-enter rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-4">
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
                      <ClipboardList className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-[15px] font-extrabold text-slate-900">
                        Symptoms you may also be experiencing
                      </h3>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
                        Which of these symptoms are you experiencing? Select all that apply. Selecting
                        a symptom does not confirm any disease.
                      </p>
                    </div>
                  </div>

                  {analysis.checklist.length > 0 ? (
                    <div className="mt-3 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
                      {analysis.checklist.map((item) => {
                        const checked = selectedSymptoms.includes(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => toggleSymptom(item)}
                            aria-pressed={checked}
                            className={cn(
                              "flex min-h-11 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40",
                              checked
                                ? "border-teal-400 bg-teal-50 text-teal-900"
                                : "border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:bg-teal-50/40",
                            )}
                          >
                            <span
                              className={cn(
                                "flex size-5 shrink-0 items-center justify-center rounded-md border transition",
                                checked
                                  ? "border-teal-600 bg-teal-600 text-white"
                                  : "border-slate-300 bg-white text-transparent",
                              )}
                            >
                              <Check className="size-3.5" />
                            </span>
                            {item}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-3 text-[12px] text-slate-500">
                      No commonly associated symptoms to list. You can add what you are feeling below.
                    </p>
                  )}

                  {customSymptoms.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {customSymptoms.map((item) => (
                        <span
                          key={item}
                          className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[11.5px] font-medium text-violet-700 ring-1 ring-violet-100"
                        >
                          {item}
                          <button
                            type="button"
                            onClick={() => removeCustomSymptom(item)}
                            aria-label={`Remove ${item}`}
                            className="rounded-full p-0.5 text-violet-500 hover:bg-violet-100 hover:text-violet-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-400"
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-col gap-2 min-[420px]:flex-row">
                    <label htmlFor="lily-custom-symptom" className="sr-only">
                      Add another symptom
                    </label>
                    <input
                      id="lily-custom-symptom"
                      value={customInput}
                      onChange={(event) => setCustomInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addCustomSymptom();
                        }
                      }}
                      maxLength={80}
                      placeholder="Add another symptom not listed"
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-400 focus:ring-4 focus:ring-teal-500/10 sm:text-[13px]"
                    />
                    <button
                      type="button"
                      onClick={addCustomSymptom}
                      disabled={!customInput.trim()}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 text-[12.5px] font-semibold text-teal-700 transition hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Plus className="size-4" />
                      Add symptom
                    </button>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <p className="text-[11px] text-slate-400">
                      You can also type more details to Lily below.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setStage("followup");
                        setTemporaryMood("react", 550);
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-teal-600 px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50"
                    >
                      Continue
                      <ChevronRight className="size-4" />
                    </button>
                  </div>
                </div>
              ) : effectiveStage === "followup" ? (
                <div className="appointment-result-enter space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                    <p className="min-w-0 text-[12px] text-slate-600">
                      <span className="font-semibold text-slate-800">Selected symptoms:</span>{" "}
                      {[...selectedSymptoms, ...customSymptoms].length > 0
                        ? [...selectedSymptoms, ...customSymptoms].join(", ")
                        : analysis.matchedSymptoms.join(", ") || "None selected"}
                    </p>
                    <button
                      type="button"
                      onClick={() => setStage("checklist")}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-teal-700 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
                    >
                      <RotateCcw className="size-3.5" />
                      Edit symptoms
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-4">
                    <p className="text-[13px] font-semibold text-slate-800">
                      {analysis.nextQuestion ?? "A few more details help Lily narrow the right specialty."}
                    </p>

                    <div className="mt-3 space-y-3">
                      <fieldset className="min-w-0">
                        <legend className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          When did your symptoms begin?
                        </legend>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {DURATION_OPTIONS.map((option) => (
                            <ChoicePill
                              key={option.value}
                              active={duration === option.value}
                              onClick={() => {
                                setDuration(option.value);
                                setTemporaryMood("react", 450);
                              }}
                            >
                              {option.label}
                            </ChoicePill>
                          ))}
                        </div>
                      </fieldset>

                      <fieldset className="min-w-0">
                        <legend className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          How severe are they?
                        </legend>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {SEVERITY_OPTIONS.map((option) => (
                            <ChoicePill
                              key={option.value}
                              active={severity === option.value}
                              onClick={() => {
                                setSeverity(option.value);
                                setTemporaryMood("react", 450);
                              }}
                            >
                              {option.label}
                            </ChoicePill>
                          ))}
                        </div>
                      </fieldset>

                      <fieldset className="min-w-0">
                        <legend className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          Are they getting better or worse?
                        </legend>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {TREND_OPTIONS.map((option) => (
                            <ChoicePill
                              key={option.value}
                              active={trend === option.value}
                              onClick={() => {
                                setTrend(option.value);
                                setTemporaryMood("react", 450);
                              }}
                            >
                              {option.label}
                            </ChoicePill>
                          ))}
                        </div>
                      </fieldset>

                      <fieldset className="min-w-0">
                        <legend className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          Have you experienced these symptoms before?
                        </legend>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          <ChoicePill
                            active={hadBefore === true}
                            onClick={() => {
                              setHadBefore(true);
                              setTemporaryMood("react", 450);
                            }}
                          >
                            Yes, before
                          </ChoicePill>
                          <ChoicePill
                            active={hadBefore === false}
                            onClick={() => {
                              setHadBefore(false);
                              setTemporaryMood("react", 450);
                            }}
                          >
                            No, first time
                          </ChoicePill>
                        </div>
                      </fieldset>
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <p className="text-[11px] text-slate-400">
                        {canContinueFollowUp
                          ? "Ready to see verified doctors."
                          : "Choose duration, severity and trend to continue."}
                      </p>
                      <button
                        type="button"
                        disabled={!canContinueFollowUp}
                        onClick={() => {
                          if (!canContinueFollowUp) return;
                          setStage("recommendations");
                          setTemporaryMood("thinking", 500);
                        }}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-teal-600 px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        See matched doctors
                        <ChevronRight className="size-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="appointment-result-enter space-y-3">
                  <div className="rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50/80 via-sky-50/60 to-white p-3.5 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex size-8 items-center justify-center rounded-xl bg-teal-600 text-white">
                          <Stethoscope className="size-4" />
                        </span>
                        <div>
                          <p className="text-[10.5px] font-bold uppercase tracking-wide text-teal-700">
                            Suggested specialty
                          </p>
                          <p className="font-display text-base font-extrabold text-slate-900">
                            {analysis.suggestedSpecialty?.label ?? "General Physician"}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStage("checklist")}
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-teal-700 transition hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
                      >
                        <RotateCcw className="size-3.5" />
                        Edit symptoms
                      </button>
                    </div>
                    <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
                      This is a navigation suggestion based on the symptoms you shared, not a
                      diagnosis. Lily only lists approved doctors at verified hospitals.
                    </p>
                  </div>

                  {analysis.providersMessage ? (
                    <div className="rounded-2xl border border-amber-100 bg-amber-50 p-3.5 text-[12.5px] leading-relaxed text-amber-800">
                      {analysis.providersMessage}
                    </div>
                  ) : null}

                  {doctors.length > 0 ? (
                    <div>
                      <h3 className="flex items-center gap-1.5 font-display text-[15px] font-extrabold text-slate-900">
                        <BadgeCheck className="size-4 text-teal-600" />
                        Recommended verified doctors
                      </h3>
                      <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                        {doctors.map((doctor) => (
                          <DoctorCard
                            key={doctor.doctorProfileId}
                            doctor={doctor}
                            compact
                            onBook={(selected) =>
                              onChooseDoctor(selected.doctorProfileId, selected.fullName)
                            }
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-[12.5px] leading-relaxed text-slate-600">
                      No verified doctors are available for this specialty right now. You can edit
                      your symptoms or return to appointment search to try another specialty.
                    </div>
                  )}

                  {/* External discovery */}
                  <div className="rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
                    <div className="flex items-start gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
                        <Globe className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-[14px] font-extrabold text-slate-900">
                          Doctors available outside LifeLink
                        </h3>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                          Search external healthcare listings near your location. These providers are
                          not verified by LifeLink.
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        value={location}
                        onChange={(event) => setLocation(event.target.value)}
                        placeholder="City or area (optional)"
                        className="min-h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-[12.5px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-400 focus:bg-white focus:ring-4 focus:ring-teal-500/10"
                      />
                      <button
                        type="button"
                        onClick={() => void handleExternalSearch()}
                        disabled={externalBusy || !analysis?.suggestedSpecialty}
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 text-[12.5px] font-semibold text-teal-700 transition hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {externalBusy ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <LocateFixed className="size-4" />
                        )}
                        Find outside LifeLink
                      </button>
                    </div>
                    {externalMessage ? (
                      <p className="mt-2 text-[11.5px] leading-relaxed text-slate-600">
                        {externalMessage}
                      </p>
                    ) : null}
                    {!externalConfigured ? (
                      <p className="mt-2 text-[11px] text-amber-700">
                        External search is not configured. Set GOOGLE_PLACES_API_KEY in Convex to enable.
                      </p>
                    ) : null}
                    {externalResults.length > 0 ? (
                      <div className="mt-3 space-y-2">
                        {externalResults.map((result, index) => (
                          <article
                            key={`${result.name}-${index}`}
                            className="rounded-xl border border-sky-100 bg-sky-50/40 p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h4 className="text-[12.5px] font-bold text-slate-900">
                                  {result.name}
                                </h4>
                                {result.address ? (
                                  <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-slate-500">
                                    <MapPin className="size-3 shrink-0" /> {result.address}
                                  </p>
                                ) : null}
                                {result.distanceKm != null ? (
                                  <p className="mt-0.5 text-[10.5px] text-slate-500">
                                    {result.distanceKm} km away
                                  </p>
                                ) : null}
                              </div>
                              <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-amber-200">
                                External
                              </span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {result.mapsUrl ? (
                                <a
                                  href={result.mapsUrl}
                                  target="_blank"
                                  rel="noreferrer noopener"
                                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-sky-700"
                                >
                                  Directions
                                </a>
                              ) : null}
                              {result.phone ? (
                                <a
                                  href={`tel:${result.phone}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-sky-700"
                                >
                                  {result.phone}
                                </a>
                              ) : null}
                            </div>
                            <p className="mt-1.5 text-[9.5px] text-slate-400">
                              External listing — not verified by LifeLink.
                            </p>
                          </article>
                        ))}
                      </div>
                    ) : null}
                    {externalResults.length === 0 && externalMessage === null && !externalBusy ? (
                      <p className="mt-2 text-[10.5px] text-slate-400">
                        Tap “Find outside LifeLink” to search near your current location.
                      </p>
                    ) : null}
                  </div>

                  {analysis.hospitals.length > 0 ? (
                    <div>
                      <h3 className="font-display text-[15px] font-extrabold text-slate-900">
                        Verified hospitals
                      </h3>
                      <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                        {analysis.hospitals.map((hospital) => (
                          <HospitalCard
                            key={hospital.organizationId}
                            hospital={hospital}
                            onChooseDoctor={onChooseDoctor}
                          />
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setStage("followup")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:border-teal-200 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
                    >
                      <RotateCcw className="size-3.5" />
                      Change follow-up answers
                    </button>
                    <button
                      type="button"
                      onClick={onBack}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:border-teal-200 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
                    >
                      <ArrowLeft className="size-3.5" />
                      Back to appointment search
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          <div ref={scrollEndRef} />
        </div>

        {analysis?.emergency ? null : (
          <form
            onSubmit={handleChatSubmit}
            className="shrink-0 border-t border-slate-100 bg-white/95 px-3 py-3 backdrop-blur sm:px-5"
          >
            <div className="flex items-end gap-2">
              <label htmlFor="lily-chat-input" className="sr-only">
                Reply to Lily or add another symptom
              </label>
              <input
                id="lily-chat-input"
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                onFocus={() => {
                  setInputFocused(true);
                  window.setTimeout(() => {
                    document
                      .getElementById("lily-chat-input")
                      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                  }, 220);
                }}
                onBlur={() => setInputFocused(false)}
                onKeyDown={handleChatKeyDown}
                maxLength={600}
                autoComplete="off"
                placeholder="Reply to Lily or add a symptom…"
                className="min-h-12 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 text-base text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-400 focus:bg-white focus:ring-4 focus:ring-teal-500/10"
              />
              <button
                type="submit"
                aria-label="Send message to Lily"
                disabled={!chatInput.trim() || !liveAnalysis}
                className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              >
                {!liveAnalysis ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </button>
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] leading-relaxed text-slate-400">
              <span className="inline-flex items-center gap-1">
                <MessageCircleHeart className="size-3" />
                General guidance only — not a diagnosis.
              </span>
              <span className="inline-flex items-center gap-1">
                <Square className="size-2.5" />
                Not saved after you leave.
              </span>
            </p>
          </form>
        )}
      </div>
    </section>
  );
}
