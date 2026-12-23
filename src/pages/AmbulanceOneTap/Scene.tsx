import { motion, useReducedMotion } from "framer-motion";
import { Siren } from "lucide-react";
import { cn } from "@/lib/utils";

export function SirenAmbulance({ moving }: { moving: boolean }) {
  return (
    <div className="relative mx-auto flex h-28 w-full max-w-sm items-center justify-center">
      <div aria-hidden className="eresp-road absolute inset-x-0 bottom-5 h-px bg-white/20" />
      <div aria-hidden className="eresp-speed absolute inset-x-8 top-1/2 flex flex-col gap-2">
        <span className="eresp-speed-line h-px w-full" />
        <span className="eresp-speed-line h-px w-2/3" />
        <span className="eresp-speed-line h-px w-1/2" />
      </div>
      <div className={moving ? "eresp-float relative" : "relative"}>
        <div className="relative flex size-20 items-center justify-center rounded-[1.75rem] border border-white/15 bg-white/10 shadow-2xl backdrop-blur">
          <Siren className="size-9 text-white" strokeWidth={1.6} />
          <span aria-hidden className="eresp-siren-light absolute -top-1 left-3 size-2.5 rounded-full bg-rose-500" />
          <span aria-hidden className="eresp-siren-light-alt absolute -top-1 right-3 size-2.5 rounded-full bg-sky-400" />
          <span aria-hidden className="eresp-pulse-ring absolute inset-0 rounded-[1.75rem] border border-primary/60" />
        </div>
      </div>
    </div>
  );
}
