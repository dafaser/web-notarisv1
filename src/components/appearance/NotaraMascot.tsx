import React from 'react';
import type { MascotExpression, MascotId, MascotSize } from '../../shared/appearanceTypes';

interface NotaraMascotProps {
  mascotId: MascotId;
  expression?: MascotExpression;
  size?: MascotSize | number;
  accentColor?: string | null;
  mascotName?: string;
  animated?: boolean;
  className?: string;
  decorative?: boolean;
}

const SIZE_PX: Record<MascotSize, number> = {
  small: 44,
  medium: 64,
  large: 88,
};

function renderEyesAndMouth(expression: MascotExpression, ink = '#2D2A32', cheek = '#F9A8D4') {
  const cheeks = (
    <>
      <ellipse cx="30" cy="56" rx="4.5" ry="2.6" fill={cheek} opacity="0.65" />
      <ellipse cx="70" cy="56" rx="4.5" ry="2.6" fill={cheek} opacity="0.65" />
    </>
  );

  switch (expression) {
    case 'happy':
    case 'celebrating':
      return (
        <>
          {cheeks}
          <path d="M35 49 Q39 44 43 49" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M57 49 Q61 44 65 49" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M44 56 Q50 63 56 56" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case 'excited':
      return (
        <>
          {cheeks}
          <circle cx="39" cy="48" r="3.4" fill={ink} />
          <circle cx="38" cy="46.8" r="1.2" fill="#FFFFFF" />
          <circle cx="61" cy="48" r="3.4" fill={ink} />
          <circle cx="60" cy="46.8" r="1.2" fill="#FFFFFF" />
          <path d="M45 55 Q50 64 55 55 Z" fill="#F472B6" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
        </>
      );
    case 'sleeping':
      return (
        <>
          {cheeks}
          <path d="M35 50 Q39 53 43 50" fill="none" stroke={ink} strokeWidth="2.3" strokeLinecap="round" />
          <path d="M57 50 Q61 53 65 50" fill="none" stroke={ink} strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="50" cy="57" r="2" fill="none" stroke={ink} strokeWidth="1.8" />
          <text x="75" y="30" fontSize="11" fontWeight="700" fill={ink} opacity="0.7">z</text>
          <text x="83" y="21" fontSize="13" fontWeight="700" fill={ink} opacity="0.55">Z</text>
        </>
      );
    case 'thinking':
      return (
        <>
          {cheeks}
          <circle cx="39" cy="49" r="2.8" fill={ink} />
          <circle cx="61" cy="49" r="2.8" fill={ink} />
          <path d="M46 57 Q50 55 54 57" fill="none" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="80" cy="27" r="2.4" fill={ink} opacity="0.45" />
          <circle cx="86" cy="20" r="3.6" fill={ink} opacity="0.32" />
        </>
      );
    case 'sad':
      return (
        <>
          <circle cx="39" cy="50" r="2.7" fill={ink} />
          <circle cx="61" cy="50" r="2.7" fill={ink} />
          <path d="M35 44 L42 46" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M65 44 L58 46" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M45 59 Q50 55 55 59" fill="none" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case 'confused':
      return (
        <>
          {cheeks}
          <circle cx="39" cy="49" r="2.8" fill={ink} />
          <circle cx="61" cy="48" r="3.3" fill={ink} />
          <path d="M46 57 Q49 55 51 57 T55 57" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <text x="78" y="29" fontSize="14" fontWeight="700" fill={ink} opacity="0.7">?</text>
        </>
      );
    case 'working':
      return (
        <>
          {cheeks}
          <circle cx="39" cy="49" r="2.8" fill={ink} />
          <circle cx="61" cy="49" r="2.8" fill={ink} />
          <rect x="33" y="44" width="12" height="9" rx="4" fill="none" stroke={ink} strokeWidth="1.7" />
          <rect x="55" y="44" width="12" height="9" rx="4" fill="none" stroke={ink} strokeWidth="1.7" />
          <line x1="45" y1="48.5" x2="55" y2="48.5" stroke={ink} strokeWidth="1.7" />
          <path d="M46 57 Q50 60 54 57" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    default:
      return (
        <>
          {cheeks}
          <circle cx="39" cy="49" r="3" fill={ink} />
          <circle cx="38" cy="47.8" r="1.1" fill="#FFFFFF" />
          <circle cx="61" cy="49" r="3" fill={ink} />
          <circle cx="60" cy="47.8" r="1.1" fill="#FFFFFF" />
          <path d="M46 56 Q50 60.5 54 56" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
        </>
      );
  }
}

function renderContextualProp(expression: MascotExpression, accent: string) {
  switch (expression) {
    case 'holding-document':
      return (
        <g transform="translate(65, 62)">
          <rect x="0" y="0" width="22" height="26" rx="4" fill="#FFFFFF" stroke="#475569" strokeWidth="2" />
          <line x1="5" y1="8" x2="17" y2="8" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <line x1="5" y1="14" x2="15" y2="14" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="5" y1="19" x2="13" y2="19" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
    case 'holding-money':
      return (
        <g transform="translate(64, 65)">
          <circle cx="13" cy="13" r="12" fill="#FDE68A" stroke="#B45309" strokeWidth="2" />
          <text x="13" y="17" textAnchor="middle" fontSize="11" fontWeight="700" fill="#92400E">Rp</text>
        </g>
      );
    case 'holding-calendar':
      return (
        <g transform="translate(64, 63)">
          <rect x="0" y="3" width="24" height="22" rx="4" fill="#FFFFFF" stroke="#475569" strokeWidth="2" />
          <rect x="0" y="3" width="24" height="7" rx="3" fill={accent} />
          <line x1="7" y1="0" x2="7" y2="6" stroke="#475569" strokeWidth="2" strokeLinecap="round" />
          <line x1="17" y1="0" x2="17" y2="6" stroke="#475569" strokeWidth="2" strokeLinecap="round" />
          <circle cx="8" cy="16" r="1.7" fill="#64748B" />
          <circle cx="16" cy="16" r="1.7" fill={accent} />
        </g>
      );
    case 'holding-checklist':
      return (
        <g transform="translate(65, 62)">
          <rect x="0" y="0" width="22" height="26" rx="4" fill="#FFFFFF" stroke="#475569" strokeWidth="2" />
          <path d="M5 10 L8 13 L14 7" fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M5 19 L8 22 L14 16" fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case 'celebrating':
      return (
        <g>
          <path d="M16 24 L20 14 L24 24 L14 18 L26 18 Z" fill="#FBBF24" />
          <circle cx="82" cy="24" r="3.2" fill={accent} />
          <circle cx="78" cy="36" r="2.2" fill="#34D399" />
          <circle cx="20" cy="38" r="2.2" fill="#F472B6" />
        </g>
      );
    case 'waving':
      return (
        <g>
          <path d="M84 42 Q90 36 86 30" fill="none" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M89 46 Q94 42 91 37" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </g>
      );
    default:
      return null;
  }
}

function renderCharacterBody(mascotId: MascotId, accent: string, expression: MascotExpression) {
  switch (mascotId) {
    case 'bunny':
      return (
        <>
          <ellipse cx="36" cy="22" rx="8.5" ry="20" transform="rotate(-10 36 22)" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <ellipse cx="36" cy="23" rx="4.2" ry="13" transform="rotate(-10 36 23)" fill={accent} opacity="0.55" />
          <ellipse cx="64" cy="22" rx="8.5" ry="20" transform="rotate(10 64 22)" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <ellipse cx="64" cy="23" rx="4.2" ry="13" transform="rotate(10 64 23)" fill={accent} opacity="0.55" />
          <ellipse cx="50" cy="56" rx="31" ry="28" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <ellipse cx="50" cy="79" rx="18" ry="10" fill={accent} opacity="0.22" />
          <circle cx="50" cy="53" r="2.1" fill={accent} />
          {renderEyesAndMouth(expression, '#2D2A32', accent)}
        </>
      );
    case 'kitty':
      return (
        <>
          <polygon points="24,42 29,16 47,32" fill="#FFFBF5" stroke="#D6C7BC" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="29,37 31,23 42,32" fill={accent} opacity="0.5" />
          <polygon points="76,42 71,16 53,32" fill="#FFFBF5" stroke="#D6C7BC" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="71,37 69,23 58,32" fill={accent} opacity="0.5" />
          <ellipse cx="50" cy="56" rx="30" ry="27" fill="#FFFBF5" stroke="#D6C7BC" strokeWidth="2" />
          <line x1="16" y1="53" x2="27" y2="55" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="16" y1="59" x2="27" y2="59" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="84" y1="53" x2="73" y2="55" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="84" y1="59" x2="73" y2="59" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
          <polygon points="48,52 52,52 50,55" fill={accent} />
          {renderEyesAndMouth(expression, '#33292F', accent)}
        </>
      );
    case 'teddy':
      return (
        <>
          <circle cx="27" cy="31" r="11" fill="#C9936B" stroke="#9A6B49" strokeWidth="2" />
          <circle cx="27" cy="31" r="5.5" fill="#F3D8C1" />
          <circle cx="73" cy="31" r="11" fill="#C9936B" stroke="#9A6B49" strokeWidth="2" />
          <circle cx="73" cy="31" r="5.5" fill="#F3D8C1" />
          <ellipse cx="50" cy="56" rx="31" ry="28" fill="#D5A077" stroke="#9A6B49" strokeWidth="2" />
          <ellipse cx="50" cy="58" rx="12" ry="9" fill="#F7E3D2" />
          <ellipse cx="50" cy="54" rx="3.4" ry="2.4" fill="#5B3A24" />
          <path d="M40 80 Q50 86 60 80" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" />
          {renderEyesAndMouth(expression, '#3D2516', '#F4A6B8')}
        </>
      );
    case 'panda':
      return (
        <>
          <circle cx="27" cy="30" r="10.5" fill="#27272A" />
          <circle cx="73" cy="30" r="10.5" fill="#27272A" />
          <ellipse cx="50" cy="56" rx="31" ry="28" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <ellipse cx="38" cy="49" rx="8" ry="6.5" transform="rotate(-14 38 49)" fill="#27272A" opacity="0.88" />
          <ellipse cx="62" cy="49" rx="8" ry="6.5" transform="rotate(14 62 49)" fill="#27272A" opacity="0.88" />
          <circle cx="39" cy="48.5" r="2.2" fill="#FFFFFF" />
          <circle cx="61" cy="48.5" r="2.2" fill="#FFFFFF" />
          <ellipse cx="50" cy="54" rx="3.2" ry="2.2" fill="#27272A" />
          <path d="M46 58 Q50 61.5 54 58" fill="none" stroke="#27272A" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="29" cy="57" rx="4.2" ry="2.5" fill={accent} opacity="0.55" />
          <ellipse cx="71" cy="57" rx="4.2" ry="2.5" fill={accent} opacity="0.55" />
        </>
      );
    case 'capybara':
      return (
        <>
          <ellipse cx="29" cy="35" rx="6.5" ry="5.5" fill="#9D724B" stroke="#7A5636" strokeWidth="1.8" />
          <ellipse cx="71" cy="35" rx="6.5" ry="5.5" fill="#9D724B" stroke="#7A5636" strokeWidth="1.8" />
          <rect x="20" y="33" width="60" height="50" rx="24" fill="#BA8E64" stroke="#7A5636" strokeWidth="2" />
          {/* Little signature citrus yuzu on head */}
          <circle cx="50" cy="26" r="8.5" fill="#F59E0B" stroke="#B45309" strokeWidth="1.6" />
          <ellipse cx="55" cy="18" rx="4" ry="2" transform="rotate(-20 55 18)" fill="#16A34A" />
          <ellipse cx="50" cy="58" rx="14" ry="9" fill="#D4AD86" />
          <line x1="35" y1="48" x2="43" y2="48" stroke="#3D2817" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="57" y1="48" x2="65" y2="48" stroke="#3D2817" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M46 58 Q50 61 54 58" fill="none" stroke="#3D2817" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="30" cy="56" rx="4.2" ry="2.4" fill={accent} opacity="0.5" />
          <ellipse cx="70" cy="56" rx="4.2" ry="2.4" fill={accent} opacity="0.5" />
        </>
      );
    case 'strawberry':
      return (
        <>
          <path
            d="M50 86 C26 84 18 58 22 40 C26 26 38 24 50 24 C62 24 74 26 78 40 C82 58 74 84 50 86 Z"
            fill="#F4728A"
            stroke="#BE3F5B"
            strokeWidth="2"
          />
          {/* Leafy crown */}
          <path d="M32 28 Q41 14 50 24 Q59 14 68 28 Q58 31 50 27 Q42 31 32 28 Z" fill="#34D399" stroke="#059669" strokeWidth="1.6" />
          <path d="M50 23 L50 15" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="31" cy="65" r="1.4" fill="#FDE68A" />
          <circle cx="69" cy="65" r="1.4" fill="#FDE68A" />
          <circle cx="40" cy="74" r="1.4" fill="#FDE68A" />
          <circle cx="60" cy="74" r="1.4" fill="#FDE68A" />
          {renderEyesAndMouth(expression, '#3B1822', '#FBCFE8')}
        </>
      );
    case 'cloudy':
      return (
        <>
          <path
            d="M27 72 C17 72 12 64 14 55 C16 47 22 43 29 44 C31 32 41 25 52 27 C61 28 68 34 70 43 C79 42 86 49 86 58 C86 67 79 72 70 72 Z"
            fill="#FFFFFF"
            stroke="#CBD5E1"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M27 72 L70 72" stroke={accent} strokeWidth="2.5" strokeLinecap="round" opacity="0.35" />
          {renderEyesAndMouth(expression, '#334155', accent)}
        </>
      );
    case 'little-star':
      return (
        <>
          <path
            d="M50 14 L60 36 L84 39 L66 56 L71 80 L50 68 L29 80 L34 56 L16 39 L40 36 Z"
            fill="#FDE68A"
            stroke="#D97706"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {renderEyesAndMouth(expression, '#451A03', accent)}
        </>
      );
    default:
      return null;
  }
}

export function NotaraMascot({
  mascotId,
  expression = 'default',
  size = 'medium',
  accentColor,
  mascotName,
  animated = true,
  className = '',
  decorative = true,
}: NotaraMascotProps) {
  if (mascotId === 'none') return null;

  const px = typeof size === 'number' ? size : SIZE_PX[size];
  const accent = accentColor || 'var(--color-primary, #DB6398)';

  return (
    <div
      aria-hidden={decorative ? 'true' : undefined}
      className={`inline-flex flex-col items-center select-none ${
        decorative ? 'pointer-events-none' : ''
      } ${animated ? 'notara-mascot-float' : ''} ${className}`}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_3px_6px_rgba(15,23,42,0.08)]"
      >
        {renderCharacterBody(mascotId, accent, expression)}
        {renderContextualProp(expression, accent)}
      </svg>
      {mascotName && mascotName.trim() && (
        <span
          className="mt-0.5 text-[10px] font-semibold tracking-tight px-1.5 py-0.5 rounded-md"
          style={{
            backgroundColor: 'var(--color-primary-soft, #FCE7F3)',
            color: 'var(--color-primary-text, #9D3564)',
          }}
        >
          {mascotName.trim()}
        </span>
      )}
    </div>
  );
}
