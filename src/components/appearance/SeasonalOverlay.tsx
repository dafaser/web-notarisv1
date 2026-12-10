import React, { useEffect, useState } from 'react';
import { isSeasonalActiveNow } from '../../shared/appearanceRegistry';
import type { AppearanceConfigPayload } from '../../shared/appearanceTypes';

interface SeasonalOverlayProps {
  config: AppearanceConfigPayload;
  contained?: boolean;
}

export function SeasonalOverlay({ config, contained = false }: SeasonalOverlayProps) {
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  if (!isSeasonalActiveNow(config) || config.seasonal.intensity === 'none') {
    return null;
  }

  const colId = config.seasonal.collectionId;
  if (!colId) return null;

  const animate =
    tabVisible && config.animation.mode !== 'off' && config.animation.mode !== 'reduced';
  const intensity = config.seasonal.intensity;
  const opacity = intensity === 'full' ? 0.55 : intensity === 'playful' ? 0.4 : 0.25;
  const posClass = contained ? 'absolute inset-0' : 'fixed inset-0';

  return (
    <div
      aria-hidden="true"
      className={`${posClass} pointer-events-none overflow-hidden z-[1] select-none`}
      style={{ opacity }}
    >
      {colId === 'ramadan-eid' && (
        <>
          <svg className="absolute top-3 right-6 w-20 h-20" viewBox="0 0 80 80" fill="none">
            <path d="M52 16 A20 20 0 1 0 64 50 A16 16 0 1 1 52 16 Z" fill="#AD8C51" opacity="0.85" />
            <circle cx="58" cy="24" r="2.2" fill="#059669" />
            <circle cx="66" cy="34" r="1.6" fill="#AD8C51" />
          </svg>
          <svg className="absolute top-0 right-28 w-10 h-20" viewBox="0 0 40 80" fill="none">
            <line x1="20" y1="0" x2="20" y2="26" stroke="#AD8C51" strokeWidth="1.5" />
            <polygon points="20,26 30,42 20,62 10,42" fill="#059669" opacity="0.45" stroke="#AD8C51" strokeWidth="1.5" />
          </svg>
        </>
      )}

      {colId === 'sakura' && (
        <div className={animate ? 'notara-seasonal-drift' : ''}>
          {[
            { top: '8%', right: '8%', rot: 15 },
            { top: '18%', right: '22%', rot: 45 },
            { bottom: '14%', left: '12%', rot: -20 },
            { top: '38%', right: '5%', rot: 70 },
          ].map((p, idx) => (
            <svg
              key={idx}
              className="absolute w-7 h-7"
              style={{ top: p.top, right: p.right, bottom: p.bottom, left: p.left, transform: `rotate(${p.rot}deg)` }}
              viewBox="0 0 32 32"
              fill="none"
            >
              <path d="M16 4 C22 10 24 20 16 28 C8 20 10 10 16 4 Z" fill="#F472B6" opacity="0.7" />
              <path d="M16 4 L16 14" stroke="#FFF1F7" strokeWidth="1.5" />
            </svg>
          ))}
        </div>
      )}

      {colId === 'valentine' && (
        <div className={animate ? 'notara-seasonal-drift' : ''}>
          {[
            { top: '10%', right: '10%', size: 18 },
            { top: '20%', right: '20%', size: 12 },
            { bottom: '16%', left: '14%', size: 15 },
          ].map((h, idx) => (
            <svg
              key={idx}
              className="absolute"
              width={h.size}
              height={h.size}
              style={{ top: h.top, right: h.right, bottom: h.bottom, left: h.left }}
              viewBox="0 0 24 24"
              fill="#EC4899"
            >
              <path d="M12 21 C5 15 2 11 2 7.5 C2 4.5 4.5 2.5 7.2 2.5 C9.2 2.5 11 3.7 12 5.3 C13 3.7 14.8 2.5 16.8 2.5 C19.5 2.5 22 4.5 22 7.5 C22 11 19 15 12 21 Z" />
            </svg>
          ))}
        </div>
      )}

      {colId === 'christmas-winter' && (
        <div className={animate ? 'notara-seasonal-drift' : ''}>
          {[
            { top: '10%', right: '12%' },
            { top: '24%', right: '26%' },
            { bottom: '18%', left: '15%' },
            { top: '42%', right: '7%' },
          ].map((s, idx) => (
            <svg
              key={idx}
              className="absolute w-6 h-6"
              style={s}
              viewBox="0 0 24 24"
              fill="none"
              stroke="#38BDF8"
              strokeWidth="1.6"
              strokeLinecap="round"
            >
              <line x1="12" y1="2" x2="12" y2="22" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <line x1="5" y1="5" x2="19" y2="19" />
              <line x1="19" y1="5" x2="5" y2="19" />
            </svg>
          ))}
        </div>
      )}

      {colId === 'new-year' && (
        <div className={animate ? 'notara-seasonal-drift' : ''}>
          {[
            { top: '9%', right: '10%', color: '#EAB308', size: 22 },
            { top: '18%', right: '24%', color: '#F59E0B', size: 14 },
            { bottom: '16%', left: '16%', color: '#EAB308', size: 18 },
          ].map((st, idx) => (
            <svg
              key={idx}
              className="absolute"
              width={st.size}
              height={st.size}
              style={{ top: st.top, right: st.right, bottom: st.bottom, left: st.left }}
              viewBox="0 0 24 24"
              fill={st.color}
            >
              <path d="M12 2 Q12 12 22 12 Q12 12 12 22 Q12 12 2 12 Q12 12 12 2 Z" />
            </svg>
          ))}
        </div>
      )}

      {colId === 'indonesia-merdeka' && (
        <svg className="absolute top-0 right-0 w-40 h-20" viewBox="0 0 160 80" fill="none">
          <path d="M20 0 C65 30 110 18 160 44 L160 0 Z" fill="#DC2626" opacity="0.65" />
          <path d="M40 0 C85 26 120 18 160 36 L160 22 C120 8 85 16 55 0 Z" fill="#FFFFFF" opacity="0.85" />
        </svg>
      )}

      {colId === 'autumn' && (
        <div className={animate ? 'notara-seasonal-drift' : ''}>
          {[
            { top: '10%', right: '10%', color: '#C2410C', rot: 12 },
            { top: '24%', right: '24%', color: '#D97706', rot: -24 },
            { bottom: '16%', left: '14%', color: '#9A3412', rot: 30 },
          ].map((lf, idx) => (
            <svg
              key={idx}
              className="absolute w-7 h-7"
              style={{ top: lf.top, right: lf.right, bottom: lf.bottom, left: lf.left, transform: `rotate(${lf.rot}deg)` }}
              viewBox="0 0 28 28"
              fill={lf.color}
            >
              <path d="M14 2 C21 8 23 16 14 24 C5 16 7 8 14 2 Z" />
            </svg>
          ))}
        </div>
      )}

      {colId === 'birthday' && (
        <div className={animate ? 'notara-seasonal-drift' : ''}>
          <svg className="absolute top-6 right-8 w-16 h-20" viewBox="0 0 64 80" fill="none">
            <ellipse cx="22" cy="24" rx="12" ry="15" fill="#EC4899" opacity="0.7" />
            <path d="M22 39 Q20 55 24 72" stroke="#94A3B8" strokeWidth="1.2" />
            <ellipse cx="44" cy="30" rx="11" ry="14" fill="#8B5CF6" opacity="0.7" />
            <path d="M44 44 Q46 58 42 74" stroke="#94A3B8" strokeWidth="1.2" />
          </svg>
        </div>
      )}
    </div>
  );
}
