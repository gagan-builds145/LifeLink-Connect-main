import { LifeLinkMark } from "@/components/lifelink/Logo";
import { Building2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";

export const HOSPITAL_LOADING_MESSAGES = [
  "Verifying your hospital account",
  "Loading the registered hospital profile",
  "Checking your hospital admin session",
  "Retrieving beds, medical staff and patient records",
  "Preparing your Hospital Command Centre",
];

/**
 * Hospital-specific loading screen. It never shows sample metrics: only the
 * LifeLink brand, the loading stage and a healthcare pulse animation.
 */
export function HospitalLoadingScreen({
  hospitalName,
  messages = HOSPITAL_LOADING_MESSAGES,
  minHeightClass = "min-h-screen",
}: {
  hospitalName?: string | null;
  messages?: string[];
  minHeightClass?: string;
}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (messages.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % messages.length);
    }, 1300);
    return () => window.clearInterval(timer);
  }, [messages.length]);

  const message = messages[Math.min(index, messages.length - 1)] ?? "Loading hospital records";

  return (
    <div
      className={`relative flex ${minHeightClass} w-full items-center justify-center overflow-hidden bg-[linear-gradient(160deg,#f5fafd_0%,#ffffff_46%,#eef9f7_100%)] px-4 py-10`}
      role="status"
      aria-live="polite"
      aria-label="Loading hospital workspace"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70 [background-image:linear-gradient(to_right,rgba(11,31,58,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(11,31,58,0.035)_1px,transparent_1px)] [background-size:38px_38px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-sky-200/30 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 -left-20 size-72 rounded-full bg-teal-200/30 blur-3xl"
      />

      <div className="ll-fade-up relative w-full max-w-md">
        <div className="rounded-3xl border border-sky-100 bg-white/95 p-6 shadow-[0_32px_80px_-52px_rgba(8,26,48,0.55)] backdrop-blur sm:p-8">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-2xl border border-sky-100 bg-sky-50/70">
              <LifeLinkMark className="size-7" />
            </span>
            <div className="leading-none">
              <p className="font-display text-[19px] font-extrabold tracking-tight text-[#0b1f3a]">
                Life<span className="text-sky-700">Link</span>
              </p>
              <p className="mt-1 text-[8.5px] font-bold uppercase tracking-[0.22em] text-slate-400">
                Hospital network
              </p>
            </div>
            <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2 py-1 text-[8.5px] font-bold uppercase tracking-[0.1em] text-teal-800">
              <ShieldCheck className="size-3" />
              Secure
            </span>
          </div>

          <div className="relative mx-auto mt-7 flex size-32 items-center justify-center">
            <span aria-hidden className="ll-soft-pulse absolute size-24 rounded-full bg-sky-100/70" />
            <span
              aria-hidden
              className="animate-loader-orbit absolute size-32 rounded-full border border-transparent border-t-sky-500/45 border-r-teal-400/30"
            />
            <span
              aria-hidden
              className="animate-loader-orbit-slow absolute size-24 rounded-full border border-transparent border-b-teal-400/40 border-l-sky-300/30"
            />
            <span className="relative flex size-16 items-center justify-center rounded-2xl border border-sky-200 bg-gradient-to-br from-white to-sky-50 shadow-[0_18px_35px_-22px_rgba(3,105,161,0.6)]">
              <Building2 className="size-7 text-sky-700" />
              <span className="absolute -bottom-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-teal-600 text-white ring-2 ring-white">
                <svg viewBox="0 0 12 12" aria-hidden className="size-2.5">
                  <path d="M5 1h2v4h4v2H7v4H5V7H1V5h4V1Z" fill="currentColor" />
                </svg>
              </span>
            </span>
          </div>

          <div className="mx-auto mt-4 h-8 w-full max-w-[260px]">
            <svg viewBox="0 0 260 32" aria-hidden className="h-full w-full">
              <path
                d="M0 18h66l8-9 8 18 9-22 10 24 9-11h150"
                fill="none"
                stroke="#0d9488"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="ll-ecg-path"
              />
            </svg>
          </div>

          <div className="mt-3 text-center">
            <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-sky-700">
              {hospitalName ? "Opening hospital workspace" : "Preparing hospital workspace"}
            </p>
            <h1 className="mt-1.5 break-words font-display text-[20px] font-extrabold leading-tight text-[#0b1f3a]">
              {hospitalName ? hospitalName : "Hospital Command Centre"}
            </h1>
            <p
              key={message}
              className="ll-message-in mx-auto mt-2 flex min-h-[36px] max-w-xs items-center justify-center text-[11.5px] leading-4 text-slate-500"
            >
              {message}…
            </p>
          </div>

          <div className="relative mx-auto mt-4 h-1.5 w-full max-w-[240px] overflow-hidden rounded-full bg-slate-100">
            <span className="ll-sheen absolute inset-y-0 block w-1/2 rounded-full bg-gradient-to-r from-sky-400 via-teal-400 to-sky-400" />
          </div>

          <p className="mt-4 text-center text-[9.5px] leading-4 text-slate-400">
            Only records registered to your hospital account are loaded.
          </p>
        </div>
      </div>
    </div>
  );
}
