import React from 'react';
import { Check, Eye } from 'lucide-react';
import { COLOR_SCHEME_REGISTRY, type ThemeDefinition } from '../../shared/appearanceRegistry';
import type { ResolvedAppearanceMode } from '../../shared/appearanceTypes';
import { NotaraMascot } from './NotaraMascot';

interface ThemeThumbnailCardProps {
  theme: ThemeDefinition;
  selected: boolean;
  previewMode: ResolvedAppearanceMode;
  activeColorHex: string;
  keepCurrentColor: boolean;
  onSelect: () => void;
  onPreview: () => void;
}

export function ThemeThumbnailCard({
  theme,
  selected,
  previewMode,
  activeColorHex,
  keepCurrentColor,
  onSelect,
  onPreview,
}: ThemeThumbnailCardProps) {
  const effectiveMode: ResolvedAppearanceMode =
    theme.id === 'modern-dark' ? 'dark' : previewMode;
  const surfaceSet = effectiveMode === 'dark' ? theme.dark : theme.light;
  const recommendedHex =
    COLOR_SCHEME_REGISTRY[theme.defaultColorSchemeId]?.primary || '#12695E';
  const accent = keepCurrentColor ? activeColorHex : recommendedHex;

  const isKawaii = theme.id === 'kawaii';
  const isLuxury = theme.id === 'luxury';
  const isMinimal = theme.id === 'minimalist';
  const isGlass = theme.id === 'glassmorphism';
  const isDreamy = theme.id === 'dreamy';
  const isNature = theme.id === 'nature';

  const cardRadius =
    theme.defaultCardRadius === 'soft-bubble'
      ? '14px'
      : theme.defaultCardRadius === 'extra-rounded'
        ? '10px'
        : theme.defaultCardRadius === 'standard'
          ? '4px'
          : '8px';

  const bgPreviewStyle: React.CSSProperties = isDreamy
    ? {
        background:
          effectiveMode === 'dark'
            ? 'linear-gradient(135deg, #17122B 0%, #24193E 55%, #19253B 100%)'
            : 'linear-gradient(135deg, #FBF5FF 0%, #F0F6FF 55%, #FFF4F8 100%)',
      }
    : isGlass
      ? {
          background:
            effectiveMode === 'dark'
              ? 'linear-gradient(135deg, #0D1628 0%, #172742 50%, #102A3A 100%)'
              : 'linear-gradient(135deg, #E2ECFA 0%, #F1E8FA 52%, #E1F5F2 100%)',
        }
      : { backgroundColor: surfaceSet.background };

  return (
    <div
      className={`group rounded-2xl border p-3 transition-all flex flex-col justify-between gap-2.5 ${
        selected ? 'ring-2' : 'hover:shadow-sm'
      }`}
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
        boxShadow: selected ? '0 0 0 1px var(--color-primary)' : undefined,
      }}
    >
      {/* Realistic Miniature Notara Dashboard Thumbnail */}
      <button
        type="button"
        onClick={onSelect}
        className="w-full text-left focus:outline-none"
        aria-label={`Pilih theme ${theme.name}`}
      >
        <div
          className="relative h-[108px] w-full rounded-xl overflow-hidden border p-2 flex gap-1.5"
          style={{
            ...bgPreviewStyle,
            borderColor: isLuxury ? accent : surfaceSet.border,
          }}
        >
          {/* Miniature Sidebar */}
          <div
            className="w-[26%] h-full flex flex-col justify-between p-1.5 border"
            style={{
              backgroundColor: surfaceSet.sidebar,
              borderColor: surfaceSet.border,
              borderRadius: isKawaii ? '10px' : '6px',
            }}
          >
            <div className="flex items-center gap-1">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: accent }}
              />
              <span
                className="h-1.5 w-8 rounded-full opacity-75"
                style={{ backgroundColor: surfaceSet.textPrimary }}
              />
            </div>
            <div className="space-y-1">
              <div
                className="h-2 w-full rounded-sm"
                style={{ backgroundColor: accent, opacity: 0.2 }}
              />
              <div
                className="h-1.5 w-4/5 rounded-sm opacity-35"
                style={{ backgroundColor: surfaceSet.textMuted }}
              />
              <div
                className="h-1.5 w-3/4 rounded-sm opacity-25"
                style={{ backgroundColor: surfaceSet.textMuted }}
              />
            </div>
            <div className="h-1.5 w-1/2 rounded-full opacity-20" style={{ backgroundColor: surfaceSet.textMuted }} />
          </div>

          {/* Miniature Workspace Main */}
          <div className="flex-1 flex flex-col gap-1.5 min-w-0">
            {/* Mini Header */}
            <div
              className="h-4 px-1.5 flex items-center justify-between border"
              style={{
                backgroundColor: isLuxury && effectiveMode === 'light' ? '#FFFCF5' : surfaceSet.surface,
                borderColor: isMinimal ? 'transparent' : surfaceSet.border,
                borderRadius: isKawaii ? '8px' : '4px',
              }}
            >
              <span
                className="h-1.5 w-10 rounded-full opacity-70"
                style={{ backgroundColor: surfaceSet.textPrimary }}
              />
              <span
                className="h-2.5 px-1.5 rounded-full flex items-center"
                style={{ backgroundColor: accent }}
              />
            </div>

            {/* Mini KPI Row */}
            <div className="grid grid-cols-3 gap-1">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="p-1 border"
                  style={{
                    backgroundColor: surfaceSet.surface,
                    borderColor: isLuxury && idx === 0 ? accent : surfaceSet.border,
                    borderRadius: cardRadius,
                  }}
                >
                  <div
                    className="h-1 w-6 rounded-full opacity-40 mb-1"
                    style={{ backgroundColor: surfaceSet.textMuted }}
                  />
                  <div
                    className="h-2 w-8 rounded-full"
                    style={{ backgroundColor: idx === 0 ? accent : surfaceSet.textPrimary, opacity: idx === 0 ? 0.9 : 0.7 }}
                  />
                </div>
              ))}
            </div>

            {/* Mini Chart & List Area */}
            <div
              className="flex-1 p-1.5 border flex items-end justify-between gap-1 relative overflow-hidden"
              style={{
                backgroundColor: surfaceSet.surface,
                borderColor: surfaceSet.border,
                borderRadius: cardRadius,
              }}
            >
              <div className="flex items-end gap-1 h-full pt-1">
                {[42, 74, 58, 92, 66].map((pct, i) => (
                  <span
                    key={i}
                    className="w-2 rounded-t-xs"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: i % 2 === 0 ? accent : surfaceSet.textMuted,
                      opacity: i % 2 === 0 ? 0.85 : 0.25,
                    }}
                  />
                ))}
              </div>
              {isKawaii && (
                <div className="shrink-0 -mr-0.5 -mb-0.5">
                  <NotaraMascot
                    mascotId="bunny"
                    expression="happy"
                    size={26}
                    accentColor={accent}
                  />
                </div>
              )}
              {isNature && (
                <svg className="w-5 h-5 opacity-45 shrink-0" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 3C16.5 6.5 18 11.5 12 20C6 11.5 7.5 6.5 12 3Z"
                    stroke={accent}
                    strokeWidth="1.8"
                  />
                </svg>
              )}
            </div>
          </div>

          {/* Selected checkmark */}
          {selected && (
            <span
              className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center shadow-xs"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-foreground)',
              }}
            >
              <Check className="w-3 h-3" aria-hidden="true" />
            </span>
          )}
        </div>
      </button>

      {/* Title & description */}
      <div className="space-y-0.5">
        <div className="flex items-center justify-between gap-1.5">
          <h4 className="text-xs font-semibold truncate" style={{ color: 'var(--color-text-primary)' }}>
            {theme.name}
          </h4>
          <span
            className="text-[10px] font-medium shrink-0"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {theme.shortTag}
          </span>
        </div>
        <p
          className="text-[11px] leading-snug line-clamp-2"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {theme.description}
        </p>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onPreview}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap"
          style={{
            borderColor: 'var(--color-border)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <Eye className="w-3 h-3" aria-hidden="true" />
          <span>Pratinjau</span>
        </button>
        <button
          type="button"
          onClick={onSelect}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap"
          style={{
            backgroundColor: selected ? 'var(--color-primary-soft)' : 'var(--color-primary)',
            color: selected ? 'var(--color-primary-text)' : 'var(--color-primary-foreground)',
          }}
        >
          {selected ? 'Dipilih' : 'Gunakan'}
        </button>
      </div>
    </div>
  );
}
