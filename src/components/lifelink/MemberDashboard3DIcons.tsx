import React from "react";

type IconProps = {
  className?: string;
};

/*
 * Eight premium 3D medical icons for the Member Dashboard.
 * Each icon has:
 *  - a clean themed outline that encloses only the illustration,
 *  - layered gradients, highlights and soft shadows for 3D depth,
 *  - stationary artwork. Only small internal elements animate.
 */

// ─── Ambulance — stationary van, emergency lights flash subtly ───────────────────
export function AmbulanceIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="ambBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="ambRoof" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id="ambCab" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#93c5fd" />
          <stop offset="45%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id="ambGlass" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f0f9ff" />
          <stop offset="55%" stopColor="#bae6fd" />
          <stop offset="100%" stopColor="#60a5fa" />
        </linearGradient>
        <linearGradient id="ambSiren" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="60%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
        <linearGradient id="ambTire" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id="ambRim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="ambCross" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
        <filter id="ambShadow" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="0.55" stdDeviation="0.6" floodColor="#0f172a" floodOpacity="0.32" />
        </filter>
      </defs>

      {/* Outline — rounded rectangle, blue, encloses only the van */}
      <rect x="1.15" y="1.15" width="21.7" height="21.7" rx="5.6" fill="none" stroke="#2563eb" strokeWidth="1.05" />

      {/* Ground shadow — static */}
      <ellipse cx="12" cy="20.1" rx="7.6" ry="1.0" fill="#0f172a" opacity="0.10" />

      {/* Van — stationary */}
      <g filter="url(#ambShadow)">
        {/* Roof cap */}
        <rect x="3.3" y="7.6" width="14.0" height="2.0" rx="0.95" fill="url(#ambRoof)" stroke="#cbd5e1" strokeWidth="0.2" />
        {/* Roof stripe: red + blue */}
        <rect x="12.0" y="7.72" width="2.5" height="1.75" rx="0.45" fill="#ef4444" />
        <rect x="14.5" y="7.72" width="2.2" height="1.75" rx="0.45" fill="#3b82f6" />
        {/* Main body */}
        <rect x="3.0" y="9.0" width="14.6" height="8.1" rx="2.0" fill="url(#ambBody)" stroke="#cbd5e1" strokeWidth="0.25" />
        {/* Blue cab at the front (right) */}
        <path
          d="M17.2 9.0 H19.6 Q21.0 9.0 21.2 10.5 L21.35 12.6 Q21.4 13.3 21.1 13.9 L20.5 16.1 Q20.3 17.1 19.2 17.1 H17.2 Z"
          fill="url(#ambCab)"
          stroke="#2563eb"
          strokeWidth="0.25"
        />
        {/* Windshield */}
        <path d="M17.8 10.0 H19.5 Q20.1 10.0 20.25 10.7 L20.45 12.3 H17.8 Z" fill="url(#ambGlass)" stroke="#e0f2fe" strokeWidth="0.25" />
        <path d="M18.2 10.4 H19.4" stroke="#ffffff" strokeWidth="0.4" strokeLinecap="round" opacity="0.8" />
        {/* Body highlight strip */}
        <rect x="3.5" y="9.25" width="13.4" height="0.7" rx="0.35" fill="#ffffff" opacity="0.55" />
        {/* Side window */}
        <rect x="14.1" y="10.5" width="2.6" height="2.5" rx="0.6" fill="url(#ambGlass)" stroke="#bfdbfe" strokeWidth="0.2" />
        {/* Blue medical cross on side */}
        <rect x="6.2" y="12.0" width="3.4" height="1.15" rx="0.35" fill="url(#ambCross)" />
        <rect x="7.32" y="10.88" width="1.15" height="3.4" rx="0.35" fill="url(#ambCross)" />
        <rect x="6.4" y="12.15" width="2.4" height="0.35" rx="0.17" fill="#bfdbfe" opacity="0.55" />
        {/* Headlight + bumper */}
        <circle cx="20.3" cy="14.5" r="0.58" fill="#fef08a" stroke="#f59e0b" strokeWidth="0.2" />
        <rect x="19.6" y="15.9" width="1.55" height="0.95" rx="0.42" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.2" />
        {/* Wheels — stationary */}
        <g>
          <circle cx="7.2" cy="17.7" r="2.15" fill="url(#ambTire)" stroke="#0f172a" strokeWidth="0.3" />
          <circle cx="7.2" cy="17.7" r="1.32" fill="url(#ambRim)" stroke="#64748b" strokeWidth="0.2" />
          <circle cx="7.2" cy="17.7" r="0.58" fill="#e2e8f0" stroke="#64748b" strokeWidth="0.2" />
          <circle cx="6.75" cy="17.2" r="0.22" fill="#ffffff" opacity="0.85" />
        </g>
        <g>
          <circle cx="17.0" cy="17.7" r="2.15" fill="url(#ambTire)" stroke="#0f172a" strokeWidth="0.3" />
          <circle cx="17.0" cy="17.7" r="1.32" fill="url(#ambRim)" stroke="#64748b" strokeWidth="0.2" />
          <circle cx="17.0" cy="17.7" r="0.58" fill="#e2e8f0" stroke="#64748b" strokeWidth="0.2" />
          <circle cx="16.55" cy="17.2" r="0.22" fill="#ffffff" opacity="0.85" />
        </g>
        {/* Siren base + dome */}
        <rect x="8.5" y="5.75" width="5.4" height="1.55" rx="0.77" fill="url(#ambSiren)" stroke="#1d4ed8" strokeWidth="0.2" />
        <rect x="9.3" y="4.15" width="3.8" height="2.2" rx="1.1" fill="url(#ambSiren)" stroke="#1d4ed8" strokeWidth="0.2" />
        <ellipse cx="10.3" cy="4.75" rx="0.9" ry="0.45" fill="#e0f2fe" opacity="0.75" />
        {/* Flashing emergency light segments — internal only */}
        <rect x="8.95" y="6.05" width="1.9" height="0.95" rx="0.47" fill="#ef4444" className="amb-light-red" />
        <rect x="11.55" y="6.05" width="1.9" height="0.95" rx="0.47" fill="#3b82f6" className="amb-light-blue" />
      </g>
    </svg>
  );
}

// ─── Appointment (Calendar) — stationary calendar, highlighted date pulses ───────
export function CalendarIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="calBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="60%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#bfdbfe" />
        </linearGradient>
        <linearGradient id="calHeader" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="55%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
        <linearGradient id="calTile" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#93c5fd" />
        </linearGradient>
        <linearGradient id="calRed" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="55%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <linearGradient id="calRing" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e0e7ff" />
          <stop offset="100%" stopColor="#818cf8" />
        </linearGradient>
        <filter id="calShadow" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="0.6" stdDeviation="0.65" floodColor="#1e3a8a" floodOpacity="0.3" />
        </filter>
      </defs>

      {/* Outline — rounded rectangle, blue */}
      <rect x="1.15" y="1.15" width="21.7" height="21.7" rx="5.6" fill="none" stroke="#2563eb" strokeWidth="1.05" />

      {/* Binding rings — behind the header */}
      <rect x="7.4" y="2.7" width="1.8" height="4.6" rx="0.9" fill="none" stroke="url(#calRing)" strokeWidth="1.15" />
      <rect x="14.8" y="2.7" width="1.8" height="4.6" rx="0.9" fill="none" stroke="url(#calRing)" strokeWidth="1.15" />

      <g filter="url(#calShadow)">
        {/* Calendar body */}
        <rect x="3.5" y="6.0" width="17.0" height="14.6" rx="2.6" fill="url(#calBody)" stroke="#93c5fd" strokeWidth="0.28" />
        {/* Bottom 3D edge */}
        <rect x="4.0" y="18.6" width="16.0" height="1.55" rx="0.8" fill="#93c5fd" opacity="0.5" />
        {/* Blue header */}
        <path
          d="M6.1 6.0 H17.9 Q20.5 6.0 20.5 8.6 V9.8 Q20.5 10.5 19.7 10.5 H4.3 Q3.5 10.5 3.5 9.8 V8.6 Q3.5 6.0 6.1 6.0 Z"
          fill="url(#calHeader)"
        />
        <rect x="5.0" y="6.55" width="14.0" height="0.7" rx="0.35" fill="#ffffff" opacity="0.4" />

        {/* Date tiles — row 1 */}
        <rect x="5.3" y="12.15" width="2.6" height="2.55" rx="0.65" fill="url(#calTile)" stroke="#60a5fa" strokeWidth="0.22" />
        <rect x="8.85" y="12.15" width="2.6" height="2.55" rx="0.65" fill="url(#calRed)" stroke="#dc2626" strokeWidth="0.22" className="cal-date-pulse" />
        <rect x="12.4" y="12.15" width="2.6" height="2.55" rx="0.65" fill="url(#calTile)" stroke="#60a5fa" strokeWidth="0.22" />
        <rect x="15.95" y="12.15" width="2.6" height="2.55" rx="0.65" fill="url(#calTile)" stroke="#60a5fa" strokeWidth="0.22" />
        {/* Date tiles — row 2 */}
        <rect x="5.3" y="15.55" width="2.6" height="2.55" rx="0.65" fill="url(#calTile)" stroke="#60a5fa" strokeWidth="0.22" />
        <rect x="8.85" y="15.55" width="2.6" height="2.55" rx="0.65" fill="url(#calTile)" stroke="#60a5fa" strokeWidth="0.22" />
        <rect x="12.4" y="15.55" width="2.6" height="2.55" rx="0.65" fill="url(#calTile)" stroke="#60a5fa" strokeWidth="0.22" />
        <rect x="15.95" y="15.55" width="2.6" height="2.55" rx="0.65" fill="url(#calTile)" stroke="#60a5fa" strokeWidth="0.22" />

        {/* Tile highlights */}
        <rect x="5.55" y="12.35" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.7" />
        <rect x="9.1" y="12.35" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.55" />
        <rect x="12.65" y="12.35" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.7" />
        <rect x="16.2" y="12.35" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.7" />
        <rect x="5.55" y="15.75" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.7" />
        <rect x="9.1" y="15.75" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.7" />
        <rect x="12.65" y="15.75" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.7" />
        <rect x="16.2" y="15.75" width="1.1" height="0.4" rx="0.2" fill="#ffffff" opacity="0.7" />
      </g>
    </svg>
  );
}

// ─── Blood Donation — stationary drop on a hand, shine gently moves ─────────────
export function BloodDropIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="dropGrad" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#fecdd3" />
          <stop offset="20%" stopColor="#fb7185" />
          <stop offset="55%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#9f1239" />
        </linearGradient>
        <radialGradient id="dropShine" cx="35%" cy="30%" r="45%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="dropSkin" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffe6d0" />
          <stop offset="60%" stopColor="#f7c9a8" />
          <stop offset="100%" stopColor="#e2a27c" />
        </linearGradient>
        <linearGradient id="dropCuff" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
        <filter id="dropShadow" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="0.6" stdDeviation="0.6" floodColor="#7f1d1d" floodOpacity="0.3" />
        </filter>
      </defs>

      {/* Outline — circle, rose */}
      <circle cx="12" cy="12" r="10.4" fill="none" stroke="#e11d48" strokeWidth="1.05" />

      {/* Blood drop */}
      <g filter="url(#dropShadow)">
        <path
          d="M12 3.4 C 12 3.4 6.3 9.2 6.3 12.8 C 6.3 16.0 8.7 18.1 12 18.1 C 15.3 18.1 17.7 16.0 17.7 12.8 C 17.7 9.2 12 3.4 12 3.4 Z"
          fill="url(#dropGrad)"
        />
        {/* Glossy highlight — subtle shine animation */}
        <ellipse cx="9.3" cy="8.9" rx="1.25" ry="2.1" fill="url(#dropShine)" transform="rotate(-20 9.3 8.9)" className="drop-shine" />
        <circle cx="10.5" cy="6.9" r="0.42" fill="#ffffff" opacity="0.85" />
        {/* Rim light */}
        <path d="M16.5 14.2 C 16.3 15.4 15.6 16.4 14.6 16.9" stroke="#fecdd3" strokeWidth="0.45" fill="none" strokeLinecap="round" opacity="0.6" />
        {/* White medical cross */}
        <g className="drop-cross-glow">
          <rect x="9.55" y="11.15" width="4.9" height="1.75" rx="0.55" fill="#ffffff" />
          <rect x="11.12" y="9.58" width="1.75" height="4.9" rx="0.55" fill="#ffffff" />
          <rect x="9.8" y="11.3" width="3.2" height="0.45" rx="0.22" fill="#fecdd3" opacity="0.45" />
        </g>
      </g>

      {/* Cupped hand — stationary */}
      <g>
        <path
          d="M5.0 16.4 C 6.4 15.8 8.6 17.2 12 17.2 C 15.4 17.2 17.6 15.8 19.0 16.4 C 20.0 16.85 20.6 17.75 20.3 18.55 C 20.05 19.25 19.3 19.65 18.4 19.65 H 5.6 C 4.7 19.65 3.95 19.25 3.7 18.55 C 3.4 17.75 4.0 16.85 5.0 16.4 Z"
          fill="url(#dropSkin)"
          stroke="#d99a7c"
          strokeWidth="0.25"
        />
        {/* Palm highlight */}
        <path d="M7.2 17.6 C 9.2 18.3 14.8 18.3 16.8 17.6" stroke="#fff4ea" strokeWidth="0.55" fill="none" strokeLinecap="round" opacity="0.65" />
        {/* Finger hints */}
        <path d="M10.6 18.55 C 11.2 18.15 11.5 17.8 11.7 17.4" stroke="#d99a7c" strokeWidth="0.35" fill="none" strokeLinecap="round" opacity="0.55" />
        <path d="M14.2 18.55 C 13.7 18.1 13.4 17.75 13.2 17.4" stroke="#d99a7c" strokeWidth="0.35" fill="none" strokeLinecap="round" opacity="0.55" />
        {/* Teal cuff */}
        <rect x="5.0" y="16.05" width="2.4" height="3.5" rx="0.9" fill="url(#dropCuff)" stroke="#0f766e" strokeWidth="0.22" />
        <path d="M5.75 16.3 V19.3 M6.35 16.2 V19.4" stroke="#99f6e4" strokeWidth="0.22" opacity="0.55" />
      </g>
    </svg>
  );
}

// ─── Lab Test — stationary test tube, liquid and bubbles move subtly ─────────────
export function TestTubeIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="tubeGlass" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="35%" stopColor="#e2e8f0" stopOpacity="0.55" />
          <stop offset="70%" stopColor="#cbd5e1" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.8" />
        </linearGradient>
        <linearGradient id="tubeCap" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="55%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#1e40af" />
        </linearGradient>
        <linearGradient id="tubeLiquid" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="45%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
        <linearGradient id="tubeLabel" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e2e8f0" />
        </linearGradient>
        <filter id="tubeShadow" x="-30%" y="-25%" width="160%" height="170%">
          <feDropShadow dx="0" dy="0.55" stdDeviation="0.6" floodColor="#0c4a6e" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Outline — rounded rectangle, cyan */}
      <rect x="1.15" y="1.15" width="21.7" height="21.7" rx="5.6" fill="none" stroke="#0891b2" strokeWidth="1.05" />

      {/* Ground shadow — static */}
      <ellipse cx="12" cy="20.9" rx="4.6" ry="0.85" fill="#0f172a" opacity="0.09" />

      {/* Tube — stationary, tilted group */}
      <g transform="rotate(22 12 11.5)" filter="url(#tubeShadow)">
        {/* Glass body */}
        <rect x="9.4" y="5.6" width="5.2" height="13.4" rx="2.6" fill="url(#tubeGlass)" stroke="#94a3b8" strokeWidth="0.32" />
        {/* Liquid */}
        <path
          d="M9.85 12.3 Q10.7 11.4 12 11.4 Q13.3 11.4 14.15 12.3 V16.4 C 14.15 17.7 13.15 18.5 12 18.5 C 10.85 18.5 9.85 17.7 9.85 16.4 Z"
          fill="url(#tubeLiquid)"
          className="tube-liquid-2"
        />
        {/* Liquid surface */}
        <ellipse cx="12" cy="11.9" rx="1.9" ry="0.42" fill="#bae6fd" opacity="0.8" />
        {/* Bubbles — subtle rise animation */}
        <circle cx="11.25" cy="16.6" r="0.36" fill="#ffffff" opacity="0.8" className="tube-bubble-1" />
        <circle cx="12.7" cy="15.0" r="0.29" fill="#ffffff" opacity="0.7" className="tube-bubble-2" />
        <circle cx="11.8" cy="17.6" r="0.26" fill="#ffffff" opacity="0.65" className="tube-bubble-3" />
        {/* Label on the tube */}
        <rect x="9.9" y="8.3" width="4.2" height="3.8" rx="0.55" fill="url(#tubeLabel)" stroke="#cbd5e1" strokeWidth="0.2" />
        <rect x="10.35" y="9.0" width="3.3" height="0.58" rx="0.29" fill="#2563eb" />
        <rect x="10.35" y="9.9" width="3.3" height="0.58" rx="0.29" fill="#2563eb" />
        <rect x="10.35" y="10.8" width="2.4" height="0.58" rx="0.29" fill="#3b82f6" />
        {/* Glass highlight */}
        <rect x="10.0" y="6.1" width="0.5" height="5.0" rx="0.25" fill="#ffffff" opacity="0.8" />
        {/* Cap */}
        <rect x="9.2" y="5.1" width="5.6" height="1.15" rx="0.5" fill="#38bdf8" stroke="#1d4ed8" strokeWidth="0.2" />
        <rect x="8.8" y="3.0" width="6.4" height="2.4" rx="1.0" fill="url(#tubeCap)" stroke="#1e40af" strokeWidth="0.22" />
        <rect x="9.3" y="3.35" width="5.4" height="0.5" rx="0.25" fill="#bfdbfe" opacity="0.6" />
        <rect x="10.1" y="3.9" width="0.55" height="1.1" rx="0.27" fill="#1e40af" opacity="0.55" />
        <rect x="11.2" y="3.9" width="0.55" height="1.1" rx="0.27" fill="#1e40af" opacity="0.55" />
        <rect x="12.3" y="3.9" width="0.55" height="1.1" rx="0.27" fill="#1e40af" opacity="0.55" />
      </g>
    </svg>
  );
}

// ─── Bills (Receipt) — stationary receipt, checkmark gently glows ───────────────
export function ReceiptIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="receiptPaper" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#bae6fd" />
          <stop offset="45%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id="receiptRed" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fca5a5" />
          <stop offset="55%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <linearGradient id="receiptCheck" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#86efac" />
          <stop offset="50%" stopColor="#22c55e" />
          <stop offset="100%" stopColor="#15803d" />
        </linearGradient>
        <filter id="receiptShadow" x="-30%" y="-25%" width="160%" height="170%">
          <feDropShadow dx="0" dy="0.55" stdDeviation="0.6" floodColor="#1e3a8a" floodOpacity="0.3" />
        </filter>
      </defs>

      {/* Outline — rounded rectangle, sky blue */}
      <rect x="1.15" y="1.15" width="21.7" height="21.7" rx="5.6" fill="none" stroke="#0284c7" strokeWidth="1.05" />

      {/* Ground shadow — static */}
      <ellipse cx="12" cy="20.8" rx="6.0" ry="0.8" fill="#0f172a" opacity="0.08" />

      <g filter="url(#receiptShadow)">
        {/* 3D paper thickness behind */}
        <rect x="5.1" y="4.2" width="13.2" height="15.9" rx="1.9" fill="#1d4ed8" opacity="0.5" />
        {/* Main paper */}
        <rect x="4.4" y="3.6" width="13.2" height="15.9" rx="1.9" fill="url(#receiptPaper)" stroke="#1d4ed8" strokeWidth="0.25" />
        {/* Top highlight */}
        <rect x="5.0" y="3.95" width="12.0" height="0.6" rx="0.3" fill="#e0f2fe" opacity="0.6" />

        {/* Red medical cross */}
        <rect x="7.7" y="6.25" width="4.8" height="1.65" rx="0.5" fill="url(#receiptRed)" />
        <rect x="9.32" y="4.7" width="1.65" height="4.8" rx="0.5" fill="url(#receiptRed)" />
        <rect x="7.95" y="6.4" width="3.0" height="0.4" rx="0.2" fill="#fecaca" opacity="0.5" />

        {/* White detail lines */}
        <rect x="5.8" y="11.0" width="10.4" height="1.1" rx="0.55" fill="#f0f9ff" opacity="0.95" />
        <rect x="5.8" y="13.05" width="10.4" height="1.1" rx="0.55" fill="#f0f9ff" opacity="0.92" />
        <rect x="5.8" y="15.1" width="5.2" height="1.1" rx="0.55" fill="#f0f9ff" opacity="0.9" />

        {/* Dollar sign */}
        <text x="12.6" y="16.7" fontSize="4.4" fontWeight="bold" fill="#ffffff" fontFamily="Georgia, serif">$</text>

        {/* Glowing check badge */}
        <circle cx="16.6" cy="17.3" r="3.0" fill="#4ade80" opacity="0.3" className="receipt-glow" />
        <g className="receipt-checkmark">
          <circle cx="16.6" cy="17.3" r="2.35" fill="url(#receiptCheck)" stroke="#166534" strokeWidth="0.25" />
          <path d="M15.55 17.35 L16.35 18.1 L17.7 16.45" stroke="#ffffff" strokeWidth="0.9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
}

// ─── Medical Report — stationary clipboard, ECG line draws subtly ───────────────
export function MedicalReportIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="reportBoard" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="55%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id="reportSheet" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ccfbf1" />
          <stop offset="55%" stopColor="#5eead4" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
        <linearGradient id="reportCream" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fef9e7" />
          <stop offset="100%" stopColor="#e7d3a8" />
        </linearGradient>
        <linearGradient id="reportTeal" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
        <filter id="reportShadow" x="-30%" y="-25%" width="160%" height="170%">
          <feDropShadow dx="0" dy="0.6" stdDeviation="0.6" floodColor="#0f172a" floodOpacity="0.32" />
        </filter>
      </defs>

      {/* Outline — rounded rectangle, teal */}
      <rect x="1.15" y="1.15" width="21.7" height="21.7" rx="5.6" fill="none" stroke="#0f766e" strokeWidth="1.05" />

      <g filter="url(#reportShadow)">
        {/* Clip base */}
        <rect x="4.2" y="3.4" width="15.6" height="17.4" rx="2.4" fill="url(#reportBoard)" stroke="#0f172a" strokeWidth="0.25" />
        {/* Board highlight */}
        <rect x="4.7" y="3.95" width="14.6" height="0.5" rx="0.25" fill="#94a3b8" opacity="0.35" />
        {/* Top clip */}
        <rect x="8.2" y="2.2" width="7.6" height="3.0" rx="1.2" fill="url(#reportCream)" stroke="#c9b184" strokeWidth="0.25" />
        <rect x="8.9" y="2.5" width="6.2" height="0.5" rx="0.25" fill="#ffffff" opacity="0.6" />
        <rect x="10.3" y="2.9" width="3.4" height="1.35" rx="0.67" fill="#475569" />
        {/* Sheet */}
        <rect x="5.9" y="5.8" width="12.2" height="13.4" rx="1.6" fill="url(#reportSheet)" stroke="#14b8a6" strokeWidth="0.25" />
        <rect x="6.45" y="6.35" width="11.1" height="12.3" rx="1.2" fill="none" stroke="#99f6e4" strokeWidth="0.28" opacity="0.7" />
        {/* Teal medical cross */}
        <rect x="9.3" y="8.35" width="5.4" height="1.75" rx="0.5" fill="url(#reportTeal)" />
        <rect x="11.12" y="6.55" width="1.75" height="5.4" rx="0.5" fill="url(#reportTeal)" />
        <rect x="9.55" y="8.5" width="3.2" height="0.4" rx="0.2" fill="#99f6e4" opacity="0.55" />
        {/* ECG line — draws subtly */}
        <path
          d="M7.2 14.6 H8.9 L9.7 12.8 L10.8 16.2 L11.9 13.6 L12.9 14.6 H14.6"
          stroke="#0f766e"
          strokeWidth="1.05"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="report-chart"
        />
        {/* Bottom detail lines */}
        <rect x="7.2" y="17.7" width="5.3" height="0.7" rx="0.35" fill="#0f766e" opacity="0.7" />
        <rect x="7.2" y="18.75" width="3.6" height="0.7" rx="0.35" fill="#0f766e" opacity="0.55" />
        {/* Cream check badge */}
        <circle cx="16.4" cy="17.0" r="2.5" fill="url(#reportCream)" stroke="#c9b184" strokeWidth="0.25" />
        <path d="M15.3 17.05 L16.1 17.8 L17.55 16.2" stroke="#0f766e" strokeWidth="1.05" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

// ─── History (Heart) — stationary heart, gentle heartbeat + ECG glow ────────────
export function DonationHeartIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="heartGrad" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#fecdd3" />
          <stop offset="22%" stopColor="#fb7185" />
          <stop offset="58%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#9f1239" />
        </linearGradient>
        <linearGradient id="heartDark" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#be123c" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
        <radialGradient id="heartShine" cx="40%" cy="30%" r="45%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <filter id="heartShadow" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="0.6" stdDeviation="0.65" floodColor="#7f1d1d" floodOpacity="0.3" />
        </filter>
      </defs>

      {/* Outline — circle, rose */}
      <circle cx="12" cy="12" r="10.4" fill="none" stroke="#e11d48" strokeWidth="1.05" />

      <g className="heart-beat" filter="url(#heartShadow)">
        {/* 3D back layer */}
        <path
          d="M12.3 20.7 C 12.3 20.7 3.9 15.3 3.9 9.8 C 3.9 6.7 6.2 4.5 8.9 4.5 C 10.6 4.5 11.8 5.4 12.3 6.5 C 12.8 5.4 14.0 4.5 15.7 4.5 C 18.4 4.5 20.7 6.7 20.7 9.8 C 20.7 15.3 12.3 20.7 12.3 20.7 Z"
          fill="url(#heartDark)"
        />
        {/* Main heart */}
        <path
          d="M12 20.2 C 12 20.2 3.6 14.8 3.6 9.3 C 3.6 6.2 5.9 4.0 8.6 4.0 C 10.3 4.0 11.5 4.9 12 6.0 C 12.5 4.9 13.7 4.0 15.4 4.0 C 18.1 4.0 20.4 6.2 20.4 9.3 C 20.4 14.8 12 20.2 12 20.2 Z"
          fill="url(#heartGrad)"
        />
        {/* Glossy highlight */}
        <ellipse cx="8.5" cy="8.0" rx="2.8" ry="1.85" fill="url(#heartShine)" transform="rotate(-25 8.5 8.0)" />
        <circle cx="7.4" cy="6.75" r="0.5" fill="#ffffff" opacity="0.8" />
        {/* ECG line shadow (static) + animated ECG line */}
        <path
          d="M4.4 12.2 H7.2 L8.4 9.6 L10.0 15.4 L11.5 11.2 L12.6 12.2 H19.6"
          stroke="#9f1239"
          strokeWidth="1.55"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.4"
          transform="translate(0 0.4)"
        />
        <path
          d="M4.4 12.2 H7.2 L8.4 9.6 L10.0 15.4 L11.5 11.2 L12.6 12.2 H19.6"
          stroke="#ffffff"
          strokeWidth="1.15"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="ecg-line"
        />
      </g>
    </svg>
  );
}

// ─── Prescriptions — stationary Rx pad + pen, medical cross gently glows ────────
export function PrescriptionIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="prescPaper" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="60%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id="prescInk" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id="prescTeal" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="50%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
        <linearGradient id="prescCross" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#6ee7b7" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id="prescTip" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <filter id="prescShadow" x="-30%" y="-25%" width="160%" height="170%">
          <feDropShadow dx="0" dy="0.55" stdDeviation="0.6" floodColor="#0f172a" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Outline — rounded rectangle, emerald */}
      <rect x="1.15" y="1.15" width="21.7" height="21.7" rx="5.6" fill="none" stroke="#059669" strokeWidth="1.05" />

      {/* Ground shadow — static */}
      <ellipse cx="12" cy="21.0" rx="6.2" ry="0.75" fill="#0f172a" opacity="0.08" />

      <g filter="url(#prescShadow)">
        {/* 3D paper edge */}
        <rect x="4.6" y="3.5" width="12.6" height="17.0" rx="2.0" fill="#94a3b8" opacity="0.55" />
        {/* Main paper */}
        <rect x="4.2" y="3.2" width="12.6" height="17.0" rx="2.0" fill="url(#prescPaper)" stroke="#cbd5e1" strokeWidth="0.25" />
        <rect x="4.8" y="3.75" width="11.4" height="0.55" rx="0.27" fill="#ffffff" opacity="0.85" />

        {/* Rx symbol — embossed */}
        <text x="6.25" y="10.15" fontSize="6.2" fontWeight="bold" fill="#047857" opacity="0.45" fontFamily="Georgia, serif">Rx</text>
        <text x="6.0" y="9.85" fontSize="6.2" fontWeight="bold" fill="#10b981" fontFamily="Georgia, serif">Rx</text>

        {/* Prescription lines */}
        <rect x="6.0" y="12.6" width="8.6" height="0.9" rx="0.45" fill="url(#prescInk)" />
        <rect x="6.0" y="14.35" width="7.0" height="0.9" rx="0.45" fill="url(#prescInk)" />
        <rect x="6.0" y="16.1" width="5.2" height="0.9" rx="0.45" fill="url(#prescInk)" />
        <rect x="6.2" y="12.75" width="6.2" height="0.25" rx="0.12" fill="#94a3b8" opacity="0.45" />

        {/* Glowing medical cross badge */}
        <g className="presc-cross-glow">
          <rect x="12.7" y="5.75" width="3.0" height="1.2" rx="0.35" fill="url(#prescCross)" />
          <rect x="13.6" y="4.85" width="1.2" height="3.0" rx="0.35" fill="url(#prescCross)" />
          <rect x="12.85" y="5.9" width="1.6" height="0.3" rx="0.15" fill="#d1fae5" opacity="0.65" />
        </g>
      </g>

      {/* Pen — stationary, tilted */}
      <g transform="rotate(22 17.4 15.2)" filter="url(#prescShadow)">
        {/* Pen body */}
        <rect x="16.2" y="11.6" width="2.8" height="6.4" rx="0.9" fill="url(#prescInk)" stroke="#0f172a" strokeWidth="0.2" />
        <rect x="16.55" y="12.2" width="0.5" height="4.6" rx="0.25" fill="#ffffff" opacity="0.35" />
        {/* Teal cap */}
        <rect x="15.8" y="9.0" width="3.6" height="3.4" rx="1.1" fill="url(#prescTeal)" stroke="#0f766e" strokeWidth="0.22" />
        <rect x="16.05" y="9.3" width="3.1" height="0.5" rx="0.25" fill="#ccfbf1" opacity="0.7" />
        <rect x="15.9" y="11.75" width="3.4" height="0.85" fill="#0f766e" opacity="0.7" />
        <rect x="18.3" y="9.35" width="0.5" height="2.5" rx="0.25" fill="#99f6e4" />
        {/* Metal tip */}
        <path d="M16.35 17.9 H18.85 L17.8 20.5 Q17.6 20.9 17.4 20.5 Z" fill="url(#prescTip)" stroke="#64748b" strokeWidth="0.18" />
      </g>
    </svg>
  );
}
