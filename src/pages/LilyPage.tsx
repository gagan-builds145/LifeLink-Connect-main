import { api } from "@/convex/_generated/api";
import { AppointmentBookingDialog } from "@/components/appointments/AppointmentBookingDialog";
import { LilyConversation } from "@/components/appointments/LilyConversation";
import { LilyIcon } from "@/components/appointments/LilyIcon";
import { LifeLinkLogo } from "@/components/lifelink/Logo";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  History,
  Plus,
  Send,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";

const SUGGESTED_PROMPTS = [
  "Find a doctor near me.",
  "Book a hospital appointment.",
  "Find blood donation camps.",
  "Help me understand my health reports.",
  "Explore LifeLink services.",
];

export default function LilyPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const me = useQuery(api.profiles.me);
  const [seed, setSeed] = useState<string | null>(null);
  const consumedRef = useRef(false);
  const [input, setInput] = useState("");
  const [bookingDoctor, setBookingDoctor] = useState<{
    doctorProfileId: string;
    doctorName?: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const displayName =
    me?.memberProfile?.fullName ?? me?.user.name ?? user?.name ?? "Member";

  useEffect(() => {
    if (consumedRef.current) return;
    consumedRef.current = true;
    let pending: string | null = null;
    try {
      pending = window.sessionStorage.getItem("lily.pendingMessage");
      if (pending) window.sessionStorage.removeItem("lily.pendingMessage");
    } catch {
      pending = null;
    }
    if (pending && pending.trim()) {
      setSeed(pending.trim());
    }
  }, []);

  useEffect(() => {
    if (seed === null) {
      window.setTimeout(() => textareaRef.current?.focus(), 120);
    }
  }, [seed]);

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSeed(trimmed);
    setInput("");
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit(input);
    }
  };

  const handleBackFromLily = () => {
    setSeed(null);
    setInput("");
  };

  if (seed !== null) {
    return (
      <main className="flex h-dvh flex-col overflow-hidden bg-[linear-gradient(180deg,#ffffff_0%,#eefbfa_42%,#eaf5fb_100%)]">
        <header className="shrink-0 border-b border-white/70 bg-white/85 backdrop-blur-xl">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate("/community/dashboard")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:border-teal-200 hover:text-teal-700"
              >
                <ArrowLeft className="size-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
                <span className="sm:hidden">Home</span>
              </button>
              <LifeLinkLogo compact className="shrink-0" />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSeed(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-[12px] font-semibold text-teal-700 transition hover:bg-teal-100"
              >
                <Plus className="size-3.5" />
                New Chat
              </button>
            </div>
          </div>
        </header>
        <div className="min-h-0 flex-1 px-4 pb-3 pt-3 sm:px-6">
          <LilyConversation
            key={seed}
            initialText={seed}
            onBack={handleBackFromLily}
            onChooseDoctor={(doctorProfileId, doctorName) =>
              setBookingDoctor({ doctorProfileId, doctorName })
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
    <main className="relative flex h-dvh flex-col overflow-hidden bg-[linear-gradient(180deg,#ffffff_0%,#eefbfa_42%,#eaf5fb_100%)]">
      <header className="shrink-0 border-b border-white/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/community/dashboard")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:border-teal-200 hover:text-teal-700"
            >
              <ArrowLeft className="size-3.5" />
              <span className="hidden sm:inline">Dashboard</span>
              <span className="sm:hidden">Home</span>
            </button>
            <LifeLinkLogo compact className="shrink-0" />
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-100 sm:inline-flex">
              <Sparkles className="size-3.5" />
              Lily AI
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-4 sm:px-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex size-16 items-center justify-center rounded-3xl bg-gradient-to-br from-teal-50 to-sky-100 ring-1 ring-teal-100">
            <LilyIcon className="size-12" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Hello, {displayName}! 👋
          </h1>
          <p className="mt-2 text-[15px] font-medium text-slate-700">
            How can I help you today?
          </p>
          <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-slate-500">
            I&apos;m Lily, your LifeLink AI assistant. I&apos;m here to help you navigate your
            healthcare needs.
          </p>
        </div>

        <div className="mt-8 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => submit(prompt)}
              className="group flex items-center gap-2 rounded-2xl border border-sky-100 bg-white/80 px-4 py-3 text-left text-[13px] font-medium text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-teal-200 hover:bg-teal-50/40"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-100 transition group-hover:bg-teal-600 group-hover:text-white">
                <Stethoscope className="size-4" />
              </span>
              <span className="min-w-0 flex-1">{prompt}</span>
            </button>
          ))}
        </div>

        <div className="mt-6 w-full rounded-2xl border border-sky-100 bg-white/60 p-2 text-left text-[10.5px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Sparkles className="size-3 text-teal-500" />
            General guidance only — not a diagnosis. Lily is an AI assistant, not a doctor.
          </span>
        </div>
      </div>

      {/* Bottom composer */}
      <div className="shrink-0 border-t border-white/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto w-full max-w-3xl px-4 py-3 sm:px-6">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit(input);
            }}
            className="flex items-end gap-2"
          >
            <label htmlFor="lily-composer" className="sr-only">
              Message Lily
            </label>
            <textarea
              id="lily-composer"
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Message Lily..."
              className="min-h-[44px] max-h-32 min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-base text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-400 focus:bg-white focus:ring-4 focus:ring-teal-500/10 sm:text-[14px]"
            />
            <button
              type="submit"
              aria-label="Send message to Lily"
              disabled={!input.trim()}
              className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm transition hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              <Send className="size-4" />
            </button>
          </form>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] leading-relaxed text-slate-400">
            <span className="inline-flex items-center gap-1">
              <History className="size-3" />
              New Chat resets this conversation view.
            </span>
          </p>
        </div>
      </div>
    </main>
  );
}
