import { cn } from "@/lib/utils";
import "./lily.css";

export type LilyMood = "idle" | "listening" | "thinking" | "speaking" | "react";

/**
 * Lily is a self-contained SVG character with soft 3D-style gradients.
 * Subtle CSS animation gives her breathing, blinking, listening, thinking,
 * speaking and reaction states. She stays fixed inside her panel.
 */
export function LilyAssistant({
  mood = "idle",
  className,
}: {
  mood?: LilyMood;
  className?: string;
}) {
  return (
    <div
      className={cn("lily-wrap", `lily-mood-${mood}`, className)}
      aria-hidden="true"
      data-mood={mood}
    >
      <div className="lily-aura" />
      <svg viewBox="0 0 240 260" className="lily-svg" role="presentation">
        <defs>
          <linearGradient id="lily-skin" x1="88" y1="58" x2="156" y2="158" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffe9da" />
            <stop offset="0.62" stopColor="#fbd0b9" />
            <stop offset="1" stopColor="#f1b89f" />
          </linearGradient>
          <linearGradient id="lily-hair" x1="70" y1="45" x2="170" y2="150" gradientUnits="userSpaceOnUse">
            <stop stopColor="#365f78" />
            <stop offset="0.55" stopColor="#23465f" />
            <stop offset="1" stopColor="#163247" />
          </linearGradient>
          <linearGradient id="lily-coat" x1="58" y1="170" x2="186" y2="248" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" />
            <stop offset="0.62" stopColor="#effcfb" />
            <stop offset="1" stopColor="#cceff0" />
          </linearGradient>
          <linearGradient id="lily-teal" x1="72" y1="164" x2="170" y2="226" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3bc7bd" />
            <stop offset="1" stopColor="#0d9488" />
          </linearGradient>
          <linearGradient id="lily-iris" x1="101" y1="93" x2="113" y2="112" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38bdf8" />
            <stop offset="1" stopColor="#0f766e" />
          </linearGradient>
          <linearGradient id="lily-cap" x1="88" y1="34" x2="154" y2="64" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" />
            <stop offset="1" stopColor="#d9f5f4" />
          </linearGradient>
          <radialGradient id="lily-cheek" cx="0.5" cy="0.5" r="0.5">
            <stop stopColor="#f47288" stopOpacity="0.46" />
            <stop offset="1" stopColor="#f47288" stopOpacity="0" />
          </radialGradient>
          <filter id="lily-soft" x="-30%" y="-30%" width="160%" height="170%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>

        <ellipse cx="120" cy="243" rx="66" ry="9" fill="#0f5b64" opacity="0.14" filter="url(#lily-soft)" />

        <g className="lily-character">
          {/* Coat and shoulders */}
          <path d="M48 242C48 198 74 171 120 168C166 171 192 198 192 242Z" fill="url(#lily-coat)" />
          <path d="M48 242C48 215 59 194 79 180L93 197L86 242Z" fill="#d9f4f3" opacity="0.8" />
          <path d="M192 242C192 215 181 194 161 180L147 197L154 242Z" fill="#c8ecec" opacity="0.8" />

          {/* Scrub collar and medical badge */}
          <path d="M94 174L120 199L146 174L157 183L133 208L120 195L107 208L83 183Z" fill="url(#lily-teal)" />
          <path d="M110 199H130L127 228H113Z" fill="#0f8f87" opacity="0.68" />
          <rect x="154" y="207" width="26" height="20" rx="6" fill="#ffffff" stroke="#9edfdc" strokeWidth="1.4" />
          <path d="M167 211V223M161 217H173" stroke="#0d9488" strokeWidth="3" strokeLinecap="round" />

          {/* Stethoscope */}
          <path d="M86 180C84 207 90 228 106 236" fill="none" stroke="#0b6b77" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
          <circle cx="107" cy="237" r="7" fill="#ffffff" stroke="#0b6b77" strokeWidth="3.5" />
          <path d="M149 183C153 194 155 210 150 224" fill="none" stroke="#0b6b77" strokeWidth="3.5" strokeLinecap="round" opacity="0.7" />

          {/* Neck */}
          <rect x="106" y="150" width="28" height="32" rx="14" fill="#f3bda5" />

          {/* Back hair */}
          <path d="M66 100C61 62 85 35 120 35C155 35 179 62 174 100L181 142C170 154 153 159 143 154L143 112H97L97 154C87 159 70 154 59 142Z" fill="url(#lily-hair)" />

          {/* Ears */}
          <ellipse cx="67" cy="106" rx="10" ry="14" fill="#f6c2aa" />
          <ellipse cx="173" cy="106" rx="10" ry="14" fill="#f6c2aa" />
          <path d="M64 103C68 101 71 104 71 109" fill="none" stroke="#e19a82" strokeWidth="2" strokeLinecap="round" />
          <path d="M176 103C172 101 169 104 169 109" fill="none" stroke="#e19a82" strokeWidth="2" strokeLinecap="round" />

          {/* Head */}
          <path d="M69 97C69 63 91 45 120 45C149 45 171 63 171 97C171 130 151 157 120 158C89 157 69 130 69 97Z" fill="url(#lily-skin)" />
          <path d="M69 96C69 68 85 51 105 46C88 60 82 77 80 100C74 107 69 114 69 121Z" fill="#ffffff" opacity="0.18" />

          {/* Hair fringe */}
          <path d="M68 96C68 62 89 41 120 41C151 41 173 64 172 97C164 82 151 72 135 66C123 80 100 89 68 96Z" fill="url(#lily-hair)" />
          <path d="M85 64C98 52 117 47 136 52" fill="none" stroke="#7ca7bd" strokeWidth="3.5" strokeLinecap="round" opacity="0.4" />

          {/* Nurse cap with cross */}
          <path d="M86 51C95 36 108 30 120 30C132 30 145 36 154 51L151 66C140 55 128 51 120 51C112 51 100 55 89 66Z" fill="url(#lily-cap)" stroke="#9fdedb" strokeWidth="1.6" />
          <path d="M120 37V53M113 43H127M113 47H127" stroke="#0d9488" strokeWidth="3" strokeLinecap="round" transform="translate(0,-1)" />
          <path d="M120 37V53M112 45H128" stroke="#0f8f87" strokeWidth="3.2" strokeLinecap="round" />

          {/* Eyebrows */}
          <g className="lily-eyebrows">
            <path d="M94 87C99 83 106 83 111 86" fill="none" stroke="#1d3c52" strokeWidth="3" strokeLinecap="round" />
            <path d="M129 86C134 83 141 83 146 87" fill="none" stroke="#1d3c52" strokeWidth="3" strokeLinecap="round" />
          </g>

          {/* Eyes */}
          <g className="lily-eyes">
            <ellipse cx="102" cy="102" rx="12" ry="13.5" fill="#ffffff" />
            <ellipse cx="138" cy="102" rx="12" ry="13.5" fill="#ffffff" />
            <circle cx="103" cy="103" r="7.2" fill="url(#lily-iris)" />
            <circle cx="137" cy="103" r="7.2" fill="url(#lily-iris)" />
            <circle cx="103" cy="103" r="3.4" fill="#102b3c" />
            <circle cx="137" cy="103" r="3.4" fill="#102b3c" />
            <circle cx="100.4" cy="99.8" r="2.2" fill="#ffffff" />
            <circle cx="134.4" cy="99.8" r="2.2" fill="#ffffff" />
            <path d="M90 97C96 89 107 88 113 94" fill="none" stroke="#203f54" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M127 94C133 88 144 89 150 97" fill="none" stroke="#203f54" strokeWidth="2.4" strokeLinecap="round" />
          </g>

          {/* Cheeks and nose */}
          <ellipse cx="86" cy="121" rx="13" ry="8" fill="url(#lily-cheek)" />
          <ellipse cx="154" cy="121" rx="13" ry="8" fill="url(#lily-cheek)" />
          <path d="M120 112C118 117 119 120 123 120" fill="none" stroke="#d8937c" strokeWidth="2.2" strokeLinecap="round" />

          {/* Mouth: smile by default, animated oval while speaking */}
          <g className="lily-mouth">
            <path className="lily-smile" d="M107 129C112 136 128 136 133 129" fill="none" stroke="#a84257" strokeWidth="3.2" strokeLinecap="round" />
            <ellipse className="lily-talk-mouth" cx="120" cy="132" rx="8" ry="5.5" fill="#a84257" />
          </g>

          {/* Small sparkles on coat */}
          <circle cx="72" cy="211" r="2.4" fill="#5eead4" opacity="0.8" />
          <circle cx="177" cy="199" r="2" fill="#a5b4fc" opacity="0.8" />
        </g>

        {/* Listening arcs */}
        <g className="lily-listen-waves" fill="none" stroke="#2dd4bf" strokeLinecap="round">
          <path d="M190 108C198 116 198 132 190 140" strokeWidth="4" opacity="0.8" />
          <path d="M201 99C213 113 213 137 201 150" strokeWidth="3" opacity="0.5" />
        </g>

        {/* Thinking dots */}
        <g className="lily-thought-dots">
          <circle cx="196" cy="61" r="5" fill="#99f6e4" />
          <circle cx="211" cy="45" r="7" fill="#a5b4fc" />
          <circle cx="230" cy="27" r="9" fill="#bae6fd" />
        </g>
      </svg>
    </div>
  );
}
