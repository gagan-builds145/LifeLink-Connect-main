import { cn } from "@/lib/utils";

/** Compact Lily face icon used for assistant entry points. */
export function LilyIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <defs>
        <linearGradient id="lily-icon-bg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ccfbf1" />
          <stop offset="1" stopColor="#dbeafe" />
        </linearGradient>
        <linearGradient id="lily-icon-hair" x1="14" y1="10" x2="35" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#365f78" />
          <stop offset="1" stopColor="#163247" />
        </linearGradient>
        <linearGradient id="lily-icon-skin" x1="17" y1="13" x2="31" y2="33" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffe9da" />
          <stop offset="1" stopColor="#f3bfa6" />
        </linearGradient>
        <linearGradient id="lily-icon-iris" x1="20" y1="22" x2="23" y2="26" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38bdf8" />
          <stop offset="1" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="24" fill="url(#lily-icon-bg)" />
      <path d="M9 45c1.8-7 8-10.5 15-10.5S37.2 38 39 45Z" fill="#ffffff" />
      <path d="M19 35l5 6 5-6 4 2.5-5.5 7.5h-7L15 37.5Z" fill="#14b8a6" />
      <path
        d="M12 24c0-7.4 5-12.8 12-12.8S36 16.6 36 24v6.5c-1.8 2.3-4.2 3.2-6.4 2.5V26h-1.1v8.6c-3.8 2.7-10.7 2.7-14.5 0V26h-1.1v7c-2.2.7-4.6-.2-6.4-2.5Z"
        fill="url(#lily-icon-hair)"
      />
      <ellipse cx="24" cy="25.2" rx="10.4" ry="11.2" fill="url(#lily-icon-skin)" />
      <path
        d="M13.5 24.5c0-6.3 4.2-10.8 10.5-10.8s10.5 4.5 10.5 10.8c-1.6-3.3-4.3-5.3-7.2-6-2.7 3-7.7 4.8-13.8 6Z"
        fill="url(#lily-icon-hair)"
      />
      <path
        d="M17 15.5c1.7-2.8 3.9-4.1 7-4.1s5.3 1.3 7 4.1l-.7 3.2c-2-1.9-4.2-2.6-6.3-2.6s-4.3.7-6.3 2.6Z"
        fill="#ffffff"
        stroke="#9fdedb"
        strokeWidth="0.7"
      />
      <path d="M24 13.8v4.4M21.8 16h4.4" stroke="#0d9488" strokeWidth="1.3" strokeLinecap="round" />
      <ellipse cx="19.8" cy="25.2" rx="2.6" ry="2.9" fill="#ffffff" />
      <ellipse cx="28.2" cy="25.2" rx="2.6" ry="2.9" fill="#ffffff" />
      <circle cx="20.1" cy="25.4" r="1.6" fill="url(#lily-icon-iris)" />
      <circle cx="27.9" cy="25.4" r="1.6" fill="url(#lily-icon-iris)" />
      <circle cx="20.1" cy="25.4" r="0.75" fill="#102b3c" />
      <circle cx="27.9" cy="25.4" r="0.75" fill="#102b3c" />
      <path d="M22.2 30.6c1 1.3 2.6 1.3 3.6 0" fill="none" stroke="#a84257" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
