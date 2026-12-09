import React from 'react';

interface MobileCinematicBackdropProps {
  /** Renders extra static emblem silhouette when WebGL hero is unavailable */
  showStaticHeroFallback?: boolean;
}

/**
 * Architectural dark-luxury notary office backdrop for mobile/tablet portrait authentication.
 * Zero external image requests — instant first paint and smooth transition from ceiling coves
 * and glass skyline walls down into the dark marble workspace and midnight obsidian base.
 */
export function MobileCinematicBackdrop({
  showStaticHeroFallback = false,
}: MobileCinematicBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#031218]"
    >
      {/* Unified Ambient Radial & Linear Depth Base */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(120% 55% at 50% 28%, rgba(18, 105, 94, 0.34) 0%, rgba(11, 38, 51, 0.45) 45%, rgba(3, 18, 24, 0) 80%)',
            'radial-gradient(65% 36% at 15% 12%, rgba(214, 183, 122, 0.16) 0%, rgba(214, 183, 122, 0) 70%)',
            'radial-gradient(70% 42% at 88% 30%, rgba(25, 184, 154, 0.18) 0%, rgba(7, 29, 38, 0) 72%)',
            'linear-gradient(180deg, #061A22 0%, #071D26 32%, #05161D 62%, #031218 100%)',
          ].join(', '),
        }}
      />

      {/* Architectural SVG Composition: Curved Gold Ceiling Soffit, Bookshelf Depth, Skyline Glass & Marble Horizon */}
      <svg
        viewBox="0 0 430 932"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-90"
      >
        <defs>
          <linearGradient id="coveGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5DEAA" stopOpacity="0.88" />
            <stop offset="55%" stopColor="#D6B77A" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#D6B77A" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="skylineGlow" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#12695E" stopOpacity="0.18" />
            <stop offset="65%" stopColor="#0B2633" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#031218" stopOpacity="0.95" />
          </linearGradient>

          <linearGradient id="marbleSurface" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0D2F3B" stopOpacity="0.85" />
            <stop offset="50%" stopColor="#071D26" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#031218" stopOpacity="0.98" />
          </linearGradient>

          <linearGradient id="emeraldRibbon" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#19B89A" stopOpacity="0" />
            <stop offset="45%" stopColor="#19B89A" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#12695E" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="glassPartition" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#19B89A" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#064E46" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {/* Top-left curved architectural ceiling soffit & warm gold cove light */}
        <path
          d="M -20 0 C 35 72, 118 112, 232 108 L 232 0 Z"
          fill="#031218"
          fillOpacity="0.55"
        />
        <path
          d="M 18 -10 C 42 74, 114 114, 218 116"
          fill="none"
          stroke="url(#coveGold)"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M 32 -12 C 56 64, 122 102, 212 104"
          fill="none"
          stroke="url(#coveGold)"
          strokeWidth="1"
          strokeOpacity="0.45"
        />

        {/* Left recessed law library shelves silhouette */}
        <g opacity="0.52">
          <rect x="10" y="136" width="84" height="196" rx="4" fill="#04151C" stroke="#D6B77A" strokeOpacity="0.16" />
          <line x1="16" y1="184" x2="88" y2="184" stroke="#D6B77A" strokeOpacity="0.28" strokeWidth="1.2" />
          <line x1="16" y1="234" x2="88" y2="234" stroke="#D6B77A" strokeOpacity="0.24" strokeWidth="1.2" />
          <line x1="16" y1="284" x2="88" y2="284" stroke="#19B89A" strokeOpacity="0.2" strokeWidth="1" />
          {/* Subtle law book spines */}
          <g fill="#0F3542">
            <rect x="22" y="150" width="7" height="32" rx="1" />
            <rect x="31" y="153" width="8" height="29" rx="1" />
            <rect x="41" y="148" width="7" height="34" rx="1" />
            <rect x="50" y="152" width="9" height="30" rx="1" />
            <rect x="22" y="200" width="8" height="32" rx="1" />
            <rect x="32" y="203" width="7" height="29" rx="1" />
            <rect x="42" y="198" width="9" height="34" rx="1" />
          </g>
        </g>

        {/* Right glass curtain wall & modern city skyline silhouette */}
        <g opacity="0.72">
          <rect x="308" y="42" width="132" height="310" fill="url(#skylineGlow)" />
          {/* Skyline towers */}
          <rect x="324" y="182" width="22" height="150" fill="#041821" stroke="#19B89A" strokeOpacity="0.14" />
          <rect x="352" y="138" width="28" height="194" fill="#051E29" stroke="#19B89A" strokeOpacity="0.18" />
          <rect x="386" y="164" width="26" height="168" fill="#041720" stroke="#D6B77A" strokeOpacity="0.12" />
          {/* Soft city window lights */}
          <g fill="#A8C0C7" fillOpacity="0.32">
            <rect x="358" y="152" width="4" height="3" />
            <rect x="366" y="152" width="4" height="3" />
            <rect x="358" y="164" width="4" height="3" />
            <rect x="366" y="176" width="4" height="3" />
            <rect x="330" y="198" width="4" height="3" />
            <rect x="392" y="180" width="5" height="3" />
          </g>
          {/* Curtain wall mullions */}
          <line x1="344" y1="36" x2="344" y2="352" stroke="#78929C" strokeOpacity="0.16" strokeWidth="1" />
          <line x1="392" y1="36" x2="392" y2="352" stroke="#78929C" strokeOpacity="0.14" strokeWidth="1" />
          <line x1="308" y1="220" x2="430" y2="220" stroke="#19B89A" strokeOpacity="0.18" strokeWidth="1" />
        </g>

        {/* Angled translucent emerald architectural glass fin right-mid */}
        <polygon
          points="296,158 408,116 408,364 296,356"
          fill="url(#glassPartition)"
          stroke="#19B89A"
          strokeOpacity="0.28"
          strokeWidth="1"
        />

        {/* Dark veined marble desk plane transition */}
        <path d="M 0 348 L 430 348 L 430 460 L 0 460 Z" fill="url(#marbleSurface)" />
        <line x1="0" y1="348" x2="430" y2="348" stroke="#19B89A" strokeOpacity="0.22" strokeWidth="1" />
        <path
          d="M 18 392 Q 140 364 260 398 T 418 378"
          fill="none"
          stroke="#78929C"
          strokeOpacity="0.12"
          strokeWidth="1"
        />

        {/* Subtle flowing emerald light ribbons framing the lower glass card */}
        <path
          d="M -30 780 Q 120 715 245 645 T 465 495"
          fill="none"
          stroke="url(#emeraldRibbon)"
          strokeWidth="44"
          strokeLinecap="round"
        />
        <path
          d="M -40 835 Q 130 770 285 690 T 470 555"
          fill="none"
          stroke="#19B89A"
          strokeOpacity="0.14"
          strokeWidth="2"
        />

        {/* Static fallback centerpiece silhouette when WebGL is disabled */}
        {showStaticHeroFallback && (
          <g transform="translate(215, 290)" opacity="0.88">
            <ellipse cx="0" cy="48" rx="84" ry="16" fill="#092731" stroke="#D6B77A" strokeOpacity="0.45" />
            <rect x="-26" y="16" width="52" height="26" rx="6" fill="#064E46" stroke="#D6B77A" strokeWidth="1.5" />
            <ellipse cx="0" cy="14" rx="22" ry="7" fill="#D6B77A" fillOpacity="0.85" />
            <path d="M -8 10 L -11 -18 C -11 -28 11 -28 11 -18 L 8 10 Z" fill="#D6B77A" />
            <circle cx="0" cy="-24" r="11" fill="#D6B77A" />
          </g>
        )}
      </svg>

      {/* Dark Scrim & Soft Edge Vignette Masking for Crisp Text & Card Legibility */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(3,18,24,0.68) 0%, rgba(3,18,24,0.16) 24%, rgba(3,18,24,0.12) 42%, rgba(3,18,24,0.68) 65%, rgba(3,18,24,0.92) 100%)',
        }}
      />
    </div>
  );
}
