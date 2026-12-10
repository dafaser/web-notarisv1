import React from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
import type {
  AppearanceConfigPayload,
  CelebrationEffect,
  CelebrationTriggerPayload,
} from '../../shared/appearanceTypes';
import { NotaraMascot } from './NotaraMascot';

interface CelebrationOverlayProps {
  event: CelebrationTriggerPayload | null;
  config: AppearanceConfigPayload;
  primaryHex: string;
  onDismiss: () => void;
}

const PARTICLES = [
  { left: '12%', delay: '0ms', color: '#EC4899' },
  { left: '24%', delay: '90ms', color: '#10B981' },
  { left: '36%', delay: '160ms', color: '#F59E0B' },
  { left: '48%', delay: '40ms', color: '#3B82F6' },
  { left: '60%', delay: '130ms', color: '#8B5CF6' },
  { left: '72%', delay: '70ms', color: '#EC4899' },
  { left: '84%', delay: '180ms', color: '#14B8A6' },
];

export function CelebrationOverlay({
  event,
  config,
  primaryHex,
  onDismiss,
}: CelebrationOverlayProps) {
  if (!event) return null;

  const effect: CelebrationEffect = event.effectOverride || config.animation.celebrationEffect;
  const reducedMotion = config.animation.mode === 'off' || config.animation.mode === 'reduced';
  const showMascot =
    effect === 'mascot-celebration' ||
    (config.mascot.enabled &&
      config.mascot.mascotId !== 'none' &&
      config.mascot.placements.successState);

  return (
    <div className="fixed inset-x-0 top-16 z-50 flex justify-center px-4 pointer-events-none">
      {/* Subtle Non-Blocking Particle Burst */}
      {!reducedMotion && effect !== 'soft-glow' && (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
          {PARTICLES.map((p, idx) => (
            <span
              key={idx}
              className="notara-celebration-particle absolute top-14"
              style={{
                left: p.left,
                animationDelay: p.delay,
                color: p.color,
              }}
            >
              {effect === 'floating-hearts' ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 21 C5 15 2 11 2 7.5 C2 4.5 4.5 2.5 7.2 2.5 C9.2 2.5 11 3.7 12 5.3 C13 3.7 14.8 2.5 16.8 2.5 C19.5 2.5 22 4.5 22 7.5 C22 11 19 15 12 21 Z" />
                </svg>
              ) : effect === 'flower-petals' ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 3 C17 8 18 15 12 21 C6 15 7 8 12 3 Z" />
                </svg>
              ) : effect === 'star-burst' || effect === 'sparkles' ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2 Q12 12 22 12 Q12 12 12 22 Q12 12 2 12 Q12 12 12 2 Z" />
                </svg>
              ) : (
                <span
                  className="inline-block w-2.5 h-2.5 rounded-xs"
                  style={{ backgroundColor: idx % 2 === 0 ? primaryHex : p.color }}
                />
              )}
            </span>
          ))}
        </div>
      )}

      {/* Celebratory Toast Card */}
      <div
        role="status"
        aria-live="polite"
        onClick={onDismiss}
        className="pointer-events-auto cursor-pointer flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-xl max-w-md transition-all"
        style={{
          backgroundColor: 'var(--color-surface-elevated, #FFFFFF)',
          borderColor: 'var(--color-border-tint, #CBD5E1)',
          color: 'var(--color-text-primary, #172A3A)',
          boxShadow:
            effect === 'soft-glow'
              ? `0 0 0 3px var(--color-focus-ring), 0 16px 36px rgba(15,23,42,0.16)`
              : 'var(--shadow-modal)',
        }}
      >
        {showMascot ? (
          <NotaraMascot
            mascotId={config.mascot.mascotId === 'none' ? 'bunny' : config.mascot.mascotId}
            expression="celebrating"
            size={46}
            accentColor={config.mascot.accentColor || primaryHex}
            animated={!reducedMotion}
          />
        ) : (
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-success-background, #ECFDF5)',
              color: 'var(--color-success, #0E6245)',
            }}
          >
            {effect === 'sparkles' || effect === 'star-burst' ? (
              <Sparkles className="w-4.5 h-4.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4.5 h-4.5" aria-hidden="true" />
            )}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-snug">{event.title}</p>
          {event.subtitle && (
            <p className="text-xs opacity-75 mt-0.5 leading-snug">{event.subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}
