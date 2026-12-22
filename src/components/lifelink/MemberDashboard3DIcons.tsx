import React from "react";

type IconProps = {
  className?: string;
};

export function AmbulanceIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="ambBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#f0f9ff" />
          <stop offset="100%" stopColor="#e0f2fe" />
        </linearGradient>
        <linearGradient id="ambCab" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <linearGradient id="ambLight" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f87171" />
          <stop offset="100%" stopColor="#dc2626" />
        </linearGradient>
        <filter id="ambShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="rgba(0,0,0,0.2)" />
        </filter>
      </defs>
      {/* Ambulance body */}
      <rect x="2" y="9" width="20" height="9" rx="2" fill="url(#ambBody)" filter="url(#ambShadow)" />
      {/* Cab */}
      <rect x="2" y="7" width="7" height="5" rx="1.5" fill="url(#ambCab)" />
      {/* Window */}
      <rect x="3" y="8" width="4" height="3" rx="0.5" fill="#bae6fd" opacity="0.9" />
      {/* Medical cross */}
      <rect x="12" y="11" width="6" height="2" rx="0.5" fill="#dc2626" />
      <rect x="14" y="9" width="2" height="6" rx="0.5" fill="#dc2626" />
      {/* Wheels */}
      <circle cx="6" cy="19" r="2.5" fill="#1e293b" />
      <circle cx="6" cy="19" r="1.2" fill="#64748b" />
      <circle cx="18" cy="19" r="2.5" fill="#1e293b" />
      <circle cx="18" cy="19" r="1.2" fill="#64748b" />
      {/* Emergency light bar */}
      <rect x="2" y="5" width="20" height="3" rx="1" fill="url(#ambLight)" className="animate-pulse" />
      {/* Highlight shine */}
      <rect x="3" y="9.5" width="18" height="1" rx="0.5" fill="rgba(255,255,255,0.5)" />
    </svg>
  );
}

export function CalendarIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="calBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f1f5f9" />
        </linearGradient>
        <linearGradient id="calHeader" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <filter id="calShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="rgba(0,0,0,0.15)" />
        </filter>
      </defs>
      {/* Calendar body */}
      <rect x="3" y="5" width="18" height="16" rx="2" fill="url(#calBody)" filter="url(#calShadow)" />
      {/* Header */}
      <rect x="3" y="5" width="18" height="5" rx="2" fill="url(#calHeader)" />
      <rect x="3" y="8" width="18" height="2" fill="url(#calHeader)" />
      {/* Binding rings */}
      <rect x="7" y="3" width="2" height="4" rx="1" fill="#0f172a" />
      <rect x="15" y="3" width="2" height="4" rx="1" fill="#0f172a" />
      {/* Grid */}
      <line x1="3" y1="12" x2="21" y2="12" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="3" y1="16" x2="21" y2="16" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="9" y1="10" x2="9" y2="21" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="15" y1="10" x2="15" y2="21" stroke="#cbd5e1" strokeWidth="0.5" />
      {/* Highlighted date */}
      <circle cx="6" cy="14" r="2" fill="#ef4444" className="animate-pulse" />
      <circle cx="12" cy="14" r="2" fill="#ef4444" className="animate-pulse" />
      {/* Clock icon */}
      <circle cx="18" cy="18" r="2.5" fill="#64748b" opacity="0.7" />
      <line x1="18" y1="18" x2="18" y2="16.5" stroke="#ffffff" strokeWidth="0.8" />
      <line x1="18" y1="18" x2="19.2" y2="18" stroke="#ffffff" strokeWidth="0.8" />
    </svg>
  );
}

export function BloodDropIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="dropGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f87171" />
          <stop offset="40%" stopColor="#ef4444" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <radialGradient id="dropShine" cx="35%" cy="30%" r="40%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.6)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </radialGradient>
        <filter id="dropShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="rgba(0,0,0,0.25)" />
        </filter>
      </defs>
      {/* Main blood drop - proper teardrop */}
      <path
        d="M12 2.5 C 12 2.5, 5 9, 5 13.5 C 5 17.64 8.13 21 12 21 C 15.87 21 19 17.64 19 13.5 C 19 9 12 2.5 12 2.5 Z"
        fill="url(#dropGrad)"
        filter="url(#dropShadow)"
      />
      {/* Shine highlight */}
      <ellipse cx="9" cy="9" rx="3" ry="4" fill="url(#dropShine)" />
      {/* Floating droplets */}
      <circle cx="19" cy="6" r="1.5" fill="#ef4444" opacity="0.7" className="animate-float-slow" />
      <circle cx="4" cy="17" r="1.2" fill="#ef4444" opacity="0.5" className="animate-float-slow" />
      <circle cx="21" cy="18" r="1" fill="#ef4444" opacity="0.4" className="animate-float-slow" />
    </svg>
  );
}

export function TestTubeIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="tube1" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id="tube2" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f472b6" />
          <stop offset="100%" stopColor="#db2777" />
        </linearGradient>
        <linearGradient id="tube3" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <filter id="tubeShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="1.5" floodColor="rgba(0,0,0,0.2)" />
        </filter>
      </defs>
      {/* Test tube 1 */}
      <rect x="3" y="3" width="5" height="17" rx="2.5" fill="url(#tube1)" filter="url(#tubeShadow)" />
      <rect x="3.5" y="8" width="4" height="8" rx="1" fill="rgba(255,255,255,0.3)" className="animate-pulse" />
      <circle cx="5.5" cy="5" r="0.6" fill="rgba(255,255,255,0.6)" />
      {/* Test tube 2 */}
      <rect x="9.5" y="3" width="5" height="17" rx="2.5" fill="url(#tube2)" filter="url(#tubeShadow)" />
      <rect x="10" y="10" width="4" height="6" rx="1" fill="rgba(255,255,255,0.3)" className="animate-pulse" />
      <circle cx="12" cy="5" r="0.6" fill="rgba(255,255,255,0.6)" />
      {/* Test tube 3 */}
      <rect x="16" y="3" width="5" height="17" rx="2.5" fill="url(#tube3)" filter="url(#tubeShadow)" />
      <rect x="16.5" y="6" width="4" height="9" rx="1" fill="rgba(255,255,255,0.3)" className="animate-pulse" />
      <circle cx="18.5" cy="5" r="0.6" fill="rgba(255,255,255,0.6)" />
      {/* Rack base */}
      <rect x="2" y="20" width="20" height="2" rx="1" fill="#94a3b8" />
    </svg>
  );
}

export function ReceiptIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="receiptBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#f8fafc" />
          <stop offset="100%" stopColor="#f1f5f9" />
        </linearGradient>
        <linearGradient id="receiptEdge" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <filter id="receiptShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="rgba(0,0,0,0.15)" />
        </filter>
      </defs>
      {/* Receipt body with zigzag bottom */}
      <path
        d="M5 2 L19 2 L19 20 L17 18 L15 20 L13 18 L11 20 L9 18 L7 20 L5 18 Z"
        fill="url(#receiptBody)"
        filter="url(#receiptShadow)"
      />
      {/* Header band */}
      <rect x="5" y="2" width="14" height="4" fill="url(#receiptEdge)" />
      {/* Currency symbol */}
      <text x="7" y="10" fontSize="8" fontWeight="bold" fill="#d97706" fontFamily="Georgia, serif" className="animate-pulse">$</text>
      <text x="7" y="14" fontSize="6" fill="#64748b" fontFamily="Georgia, serif">0.00</text>
      {/* Lines */}
      <line x1="7" y1="16" x2="17" y2="16" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="7" y1="17.5" x2="17" y2="17.5" stroke="#cbd5e1" strokeWidth="0.5" />
      {/* Shine */}
      <rect x="6" y="2.5" width="12" height="1" rx="0.5" fill="rgba(255,255,255,0.5)" />
    </svg>
  );
}

export function MedicalReportIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="reportBack" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id="reportFront" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f1f5f9" />
        </linearGradient>
        <linearGradient id="chartGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#14b8a6" />
        </linearGradient>
        <filter id="reportShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="rgba(0,0,0,0.15)" />
        </filter>
      </defs>
      {/* Back document */}
      <rect x="5" y="2" width="14" height="18" rx="2" fill="url(#reportBack)" filter="url(#reportShadow)" />
      {/* Front document */}
      <rect x="3" y="4" width="14" height="18" rx="2" fill="url(#reportFront)" filter="url(#reportShadow)" className="animate-float-slow" />
      {/* Lines */}
      <line x1="5" y1="7" x2="15" y2="7" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="5" y1="9" x2="15" y2="9" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="5" y1="11" x2="15" y2="11" stroke="#cbd5e1" strokeWidth="0.5" />
      {/* Chart line (ECG) */}
      <path
        d="M5 15 L7 15 L8 12 L9 17 L10 13 L11 15 L15 15"
        stroke="url(#chartGrad)"
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="ecg-line"
      />
      {/* Medical cross badge */}
      <circle cx="15" cy="6" r="2" fill="#dc2626" />
      <rect x="14" y="5" width="2" height="2" fill="#ffffff" />
      <rect x="14.5" y="4.5" width="1" height="3" fill="#ffffff" />
      {/* Shine */}
      <rect x="4" y="4.5" width="12" height="1" rx="0.5" fill="rgba(255,255,255,0.5)" />
    </svg>
  );
}

export function DonationHeartIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="heartGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="50%" stopColor="#f43f5e" />
          <stop offset="100%" stopColor="#be123c" />
        </linearGradient>
        <radialGradient id="heartShine" cx="40%" cy="30%" r="35%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.5)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </radialGradient>
        <filter id="heartShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="rgba(0,0,0,0.25)" />
        </filter>
      </defs>
      {/* Heart shape - proper heart */}
      <path
        d="M12 20.5 C 12 20.5, 3 14, 3 9 C 3 6, 5 4, 7.5 4 C 9.5 4, 11 5.5, 12 7 C 13 5.5, 14.5 4, 16.5 4 C 19 4, 21 6, 21 9 C 21 14, 12 20.5, 12 20.5 Z"
        fill="url(#heartGrad)"
        filter="url(#heartShadow)"
        className="animate-heartbeat"
      />
      {/* Shine */}
      <ellipse cx="8" cy="8" rx="3" ry="2.5" fill="url(#heartShine)" />
      {/* ECG line */}
      <path
        d="M4 12 L7 12 L8 9 L9.5 15 L11 11 L12.5 12 L20 12"
        stroke="#ffffff"
        strokeWidth="1.2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.9"
        className="ecg-line"
      />
    </svg>
  );
}

export function PrescriptionIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="prescBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f1f5f9" />
        </linearGradient>
        <linearGradient id="prescHeader" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <filter id="prescShadow">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="rgba(0,0,0,0.15)" />
        </filter>
      </defs>
      {/* Document body */}
      <rect x="4" y="2" width="16" height="20" rx="2" fill="url(#prescBody)" filter="url(#prescShadow)" className="animate-float-slow" />
      {/* Header */}
      <rect x="4" y="2" width="16" height="4" rx="2" fill="url(#prescHeader)" />
      <rect x="4" y="4" width="16" height="2" fill="url(#prescHeader)" />
      {/* Rx symbol */}
      <text x="6" y="10" fontSize="9" fontWeight="bold" fill="#059669" fontFamily="Georgia, serif">Rx</text>
      {/* Pill */}
      <ellipse cx="8" cy="15" rx="3" ry="1.5" fill="#ef4444" className="animate-float-slow" />
      <ellipse cx="8" cy="15" rx="2.2" ry="1" fill="#ffffff" className="animate-float-slow" />
      {/* Dosage lines */}
      <line x1="6" y1="12" x2="18" y2="12" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="6" y1="17" x2="18" y2="17" stroke="#cbd5e1" strokeWidth="0.5" />
      <line x1="6" y1="18.5" x2="16" y2="18.5" stroke="#cbd5e1" strokeWidth="0.5" />
      {/* Shine */}
      <rect x="5" y="2.5" width="14" height="1" rx="0.5" fill="rgba(255,255,255,0.5)" />
    </svg>
  );
}