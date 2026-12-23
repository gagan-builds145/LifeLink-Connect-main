import { useEffect, useState } from "react";

const MESSAGES = [
  "Enter the hospital name…",
  "Enter the doctor name…",
  "Enter the type of doctor you need…",
  "Enter your symptoms…",
] as const;

type Phase = "typing" | "pausing" | "deleting";

/**
 * Typing/deleting placeholder shown only while the search input is empty.
 * It is purely visual and never intercepts pointer or keyboard events.
 */
export function AnimatedSearchPlaceholder() {
  const [messageIndex, setMessageIndex] = useState(0);
  const [visibleChars, setVisibleChars] = useState(0);
  const [phase, setPhase] = useState<Phase>("typing");

  useEffect(() => {
    const message = MESSAGES[messageIndex] ?? "";
    let delay = 55;
    if (phase === "typing") {
      if (visibleChars >= message.length) {
        delay = 1500;
      }
    } else if (phase === "pausing") {
      delay = 1500;
    } else if (visibleChars <= 0) {
      delay = 320;
    } else {
      delay = 28;
    }

    const timer = window.setTimeout(() => {
      if (phase === "typing") {
        if (visibleChars < message.length) {
          setVisibleChars((count) => count + 1);
        } else {
          setPhase("pausing");
        }
      } else if (phase === "pausing") {
        setPhase("deleting");
      } else if (visibleChars > 0) {
        setVisibleChars((count) => count - 1);
      } else {
        setMessageIndex((index) => (index + 1) % MESSAGES.length);
        setPhase("typing");
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [messageIndex, phase, visibleChars]);

  const message = MESSAGES[messageIndex] ?? "";

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-12 right-14 flex items-center overflow-hidden text-left text-[15px] font-normal text-slate-400 sm:left-14 sm:text-base"
    >
      <span className="truncate">
        {message.slice(0, visibleChars)}
        <span className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[2px] animate-pulse rounded-full bg-teal-500/70" />
      </span>
    </span>
  );
}
