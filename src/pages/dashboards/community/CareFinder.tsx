import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bedEntries, type BedCounts } from "@/lib/hospitalBeds";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  Bot,
  Hospital,
  Loader2,
  MapPin,
  Send,
  Sparkles,
  Stethoscope,
  Ticket,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

type CareDoctor = {
  _id: string;
  doctorId: string;
  fullName: string;
  specialty: string | null;
  experienceYears: number | null;
  achievements: string | null;
  operationsCount: number | null;
  photoUrl: string | null;
  match?: boolean;
};

type CareHospital = {
  _id: Id<"organizations"> | string;
  name: string;
  city: string;
  area: string | null;
  phone: string;
  photoUrl: string | null;
  departments: string[];
  beds?: BedCounts | null;
  doctorTypes: { type: string; count: number }[];
  doctorCount?: number;
  doctors: CareDoctor[];
};

type Message = {
  id: number;
  role: "user" | "assistant";
  text: string;
  hospitals?: CareHospital[];
};

const QUICK_ASKS = [
  "Heart problem",
  "Bone fracture",
  "Child fever",
  "Skin problem",
  "Eye trouble",
  "Dental pain",
];

function Initials({ name, url, size = "size-12" }: { name: string; url?: string | null; size?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-[11px] font-bold text-primary`}
    >
      {url ? (
        <img src={url} alt={`${name} photo`} className="size-full object-cover" />
      ) : (
        initials || <UserRound className="size-4" />
      )}
    </span>
  );
}

export function CareFinder({
  onBookAppointment,
}: {
  onBookAppointment?: (hospitalId: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 0,
      role: "assistant",
      text: "Tell me your symptom or condition. I will suggest hospitals and their doctors from the details hospitals entered on their dashboard.",
    },
  ]);
  const [input, setInput] = useState("");
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);
  const [view, setView] = useState<{ hospital: CareHospital; doctor: CareDoctor | null } | null>(null);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  const result = useQuery(
    api.doctors.recommendCare,
    pendingQuery ? { query: pendingQuery } : "skip",
  );

  useEffect(() => {
    if (!pendingQuery || result === undefined) return;
    const hospitals = (result.hospitals ?? []) as unknown as CareHospital[];
    const text =
      hospitals.length === 0
        ? `I could not find a hospital for “${pendingQuery}” yet. Try a body part or symptom (for example: heart, fracture, skin, eyes) or a hospital name. Hospitals must add their departments and doctors first.`
        : `Here ${hospitals.length === 1 ? "is a hospital" : "are hospitals"} that may help with “${pendingQuery}”. Open one to see its doctor types, doctor count, beds and appointment booking.`;
    setMessages((current) => [
      ...current,
      { id: nextId.current++, role: "assistant", text, hospitals },
    ]);
    setPendingQuery(null);
  }, [result, pendingQuery]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, pendingQuery, view]);

  const ask = (text: string) => {
    const query = text.trim();
    if (!query || pendingQuery) return;
    setMessages((current) => [...current, { id: nextId.current++, role: "user", text: query }]);
    setInput("");
    setView(null);
    setPendingQuery(query);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-2.5 border-b border-border bg-gradient-to-r from-primary/[0.07] to-transparent px-4 py-3">
        <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Bot className="size-4.5" />
        </span>
        <div>
          <h2 className="flex items-center gap-1.5 text-[13.5px] font-bold">
            Care finder <Sparkles className="size-3.5 text-primary" />
          </h2>
          <p className="text-[10.5px] text-muted-foreground">
            Ask which hospital and doctor fits your condition. Answers use hospital-added details only.
          </p>
        </div>
      </div>

      {view ? (
        <div className="space-y-3 p-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 px-2 text-[11.5px]"
            onClick={() => setView(view.doctor ? { hospital: view.hospital, doctor: null } : null)}
          >
            <ArrowLeft className="size-3.5" />
            {view.doctor ? `Back to ${view.hospital.name}` : "Back to chat"}
          </Button>

          {view.doctor ? (
            <article className="rounded-2xl border border-border bg-background p-4">
              <div className="flex items-start gap-3">
                <Initials name={view.doctor.fullName} url={view.doctor.photoUrl} size="size-16" />
                <div className="min-w-0">
                  <h3 className="text-[15px] font-bold">{view.doctor.fullName}</h3>
                  <p className="text-[11px] text-muted-foreground">
                    {view.doctor.specialty ?? "Duty doctor"}
                    {view.doctor.doctorId ? ` · ${view.doctor.doctorId}` : ""}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold text-primary">{view.hospital.name}</p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-border bg-card p-3">
                  <dt className="text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
                    Experience
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-bold">
                    {view.doctor.experienceYears != null
                      ? `${view.doctor.experienceYears} years`
                      : "Not listed"}
                  </dd>
                </div>
                <div className="rounded-xl border border-border bg-card p-3">
                  <dt className="text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
                    Operations
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-bold">
                    {view.doctor.operationsCount != null
                      ? `${view.doctor.operationsCount}+`
                      : "Not listed"}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 rounded-xl border border-border bg-card p-3">
                <p className="text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
                  Achievements
                </p>
                <p className="mt-1 text-[11.5px] leading-5">
                  {view.doctor.achievements || "The hospital has not added achievements yet."}
                </p>
              </div>
              <Button
                type="button"
                className="mt-4 h-9 w-full gap-1.5 text-[12px]"
                onClick={() => onBookAppointment?.(String(view.hospital._id))}
              >
                <Ticket className="size-3.5" /> Book appointment at {view.hospital.name}
              </Button>
            </article>
          ) : (
            <article className="rounded-2xl border border-border bg-background p-4">
              <div className="flex items-start gap-3">
                <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-primary/10 text-primary">
                  {view.hospital.photoUrl ? (
                    <img
                      src={view.hospital.photoUrl}
                      alt={`${view.hospital.name} photo`}
                      className="size-full object-cover"
                    />
                  ) : (
                    <Hospital className="size-6" />
                  )}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-bold">{view.hospital.name}</h3>
                  <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                    <MapPin className="size-3" /> {view.hospital.city}
                    {view.hospital.area ? ` · ${view.hospital.area}` : ""}
                  </p>
                </div>
              </div>

              {view.hospital.departments.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {view.hospital.departments.map((department) => (
                    <Badge key={department} variant="secondary" className="text-[10px]">
                      {department}
                    </Badge>
                  ))}
                </div>
              )}

              <div className="mt-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  Hospital at a glance
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <span className="rounded-full border border-primary/20 bg-primary/[0.06] px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                    Doctors · {view.hospital.doctorCount ?? view.hospital.doctors.length}
                  </span>
                  {bedEntries(view.hospital.beds).map((bed) => (
                    <span
                      key={bed.key}
                      className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] font-semibold"
                    >
                      {bed.label} · {bed.count} {bed.count === 1 ? "bed" : "beds"}
                    </span>
                  ))}
                </div>
                {bedEntries(view.hospital.beds).length === 0 && (
                  <p className="mt-1 text-[10.5px] text-muted-foreground">
                    Bed details not listed yet.
                  </p>
                )}
              </div>

              <div className="mt-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  Doctor types
                </p>
                {view.hospital.doctorTypes.length === 0 ? (
                  <p className="mt-1 text-[11px] text-muted-foreground">Not listed yet.</p>
                ) : (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {view.hospital.doctorTypes.map((type) => (
                      <span
                        key={type.type}
                        className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10.5px] font-semibold"
                      >
                        {type.type} · {type.count}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  Doctors
                </p>
                {view.hospital.doctors.length === 0 ? (
                  <p className="mt-1 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-5 text-center text-[11px] text-muted-foreground">
                    This hospital has not listed its doctors yet.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {view.hospital.doctors.map((doctor) => (
                      <button
                        key={doctor._id}
                        type="button"
                        onClick={() => setView({ hospital: view.hospital, doctor })}
                        className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-card p-2.5 text-left transition-colors hover:bg-muted"
                      >
                        <Initials name={doctor.fullName} url={doctor.photoUrl} size="size-10" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-semibold">
                            {doctor.fullName}
                          </span>
                          <span className="block text-[10px] text-muted-foreground">
                            {doctor.specialty ?? "Duty doctor"}
                            {doctor.experienceYears != null
                              ? ` · ${doctor.experienceYears} yr exp`
                              : ""}
                            {doctor.operationsCount != null
                              ? ` · ${doctor.operationsCount} operations`
                              : ""}
                          </span>
                        </span>
                        <Stethoscope className="size-3.5 shrink-0 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </article>
          )}
        </div>
      ) : (
        <>
          <div className="max-h-[340px] space-y-3 overflow-y-auto p-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={message.role === "user" ? "flex justify-end" : "flex justify-start"}
              >
                <div
                  className={
                    message.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-md bg-foreground px-3.5 py-2 text-[11.5px] leading-5 text-background"
                      : "max-w-full space-y-2 rounded-2xl rounded-bl-md border border-border bg-background px-3.5 py-2.5 text-[11.5px] leading-5"
                  }
                >
                  <p>{message.text}</p>
                  {message.hospitals && message.hospitals.length > 0 && (
                    <div className="mt-2 space-y-2">
                      {message.hospitals.map((hospital) => (
                        <button
                          key={String(hospital._id)}
                          type="button"
                          onClick={() => setView({ hospital, doctor: null })}
                          className="flex w-full items-start gap-2.5 rounded-xl border border-border bg-card p-2.5 text-left transition-colors hover:bg-muted"
                        >
                          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary/10 text-primary">
                            {hospital.photoUrl ? (
                              <img
                                src={hospital.photoUrl}
                                alt={`${hospital.name} photo`}
                                className="size-full object-cover"
                              />
                            ) : (
                              <Hospital className="size-4" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12px] font-semibold">
                              {hospital.name}
                            </span>
                            <span className="block text-[10px] text-muted-foreground">
                              {hospital.city}
                              {hospital.area ? ` · ${hospital.area}` : ""}
                              {hospital.doctorTypes.length > 0
                                ? ` · ${hospital.doctorTypes.map((t) => `${t.type} (${t.count})`).join(", ")}`
                                : ""}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {pendingQuery && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-border bg-background px-3.5 py-2.5 text-[11.5px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" /> Finding hospitals for “{pendingQuery}”…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="border-t border-border p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK_ASKS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={pendingQuery != null}
                  onClick={() => ask(prompt)}
                  className="rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                ask(input);
              }}
            >
              <Input
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Type your symptom or condition…"
                aria-label="Ask the care finder"
              />
              <Button
                type="submit"
                size="icon"
                className="size-9 shrink-0"
                disabled={pendingQuery != null || input.trim().length < 2}
                aria-label="Ask"
              >
                {pendingQuery ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </Button>
            </form>
          </div>
        </>
      )}
    </section>
  );
}
