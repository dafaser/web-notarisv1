import React, { useMemo } from 'react';
import {
  BACKGROUND_GALLERY,
  GRADIENT_PRESETS,
  THEME_REGISTRY,
} from '../../shared/appearanceRegistry';
import type {
  AppearanceConfigPayload,
  BackgroundPatternId,
  ResolvedAppearanceMode,
} from '../../shared/appearanceTypes';

interface BackgroundPatternLayerProps {
  config: AppearanceConfigPayload;
  resolvedMode: ResolvedAppearanceMode;
  primaryHex: string;
  customImageUrl?: string | null;
  contained?: boolean;
}

export function buildPatternSvgDataUri(
  patternId: BackgroundPatternId,
  color: string,
  spacing = 32,
  scale = 1,
): string | null {
  if (patternId === 'none') return null;
  const s = Math.max(16, Math.min(72, Math.round(spacing * scale)));
  const half = s / 2;
  const encColor = encodeURIComponent(color);
  let body = '';

  switch (patternId) {
    case 'dots':
      body = `<circle cx='${half}' cy='${half}' r='2' fill='${encColor}'/>`;
      break;
    case 'grid':
      body = `<path d='M ${s} 0 L 0 0 0 ${s}' fill='none' stroke='${encColor}' stroke-width='1'/>`;
      break;
    case 'soft-waves':
      body = `<path d='M0 ${half} Q${s * 0.25} ${half - 6} ${half} ${half} T${s} ${half}' fill='none' stroke='${encColor}' stroke-width='1.3'/>`;
      break;
    case 'botanical-leaves':
      body = `<path d='M${half} ${s * 0.2} C${s * 0.78} ${s * 0.35} ${s * 0.72} ${s * 0.7} ${half} ${s * 0.8} C${s * 0.28} ${s * 0.7} ${s * 0.22} ${s * 0.35} ${half} ${s * 0.2} Z' fill='none' stroke='${encColor}' stroke-width='1.2'/><line x1='${half}' y1='${s * 0.22}' x2='${half}' y2='${s * 0.8}' stroke='${encColor}' stroke-width='0.9'/>`;
      break;
    case 'tiny-hearts':
      body = `<path d='M${half} ${s * 0.66} C${s * 0.28} ${s * 0.5} ${s * 0.28} ${s * 0.32} ${s * 0.42} ${s * 0.32} C${s * 0.47} ${s * 0.32} ${half} ${s * 0.38} ${half} ${s * 0.42} C${half} ${s * 0.38} ${s * 0.53} ${s * 0.32} ${s * 0.58} ${s * 0.32} C${s * 0.72} ${s * 0.32} ${s * 0.72} ${s * 0.5} ${half} ${s * 0.66} Z' fill='${encColor}'/>`;
      break;
    case 'stars':
      body = `<path d='M${half} ${s * 0.22} L${s * 0.57} ${s * 0.42} L${s * 0.78} ${s * 0.45} L${s * 0.62} ${s * 0.59} L${s * 0.66} ${s * 0.78} L${half} ${s * 0.68} L${s * 0.34} ${s * 0.78} L${s * 0.38} ${s * 0.59} L${s * 0.22} ${s * 0.45} L${s * 0.43} ${s * 0.42} Z' fill='none' stroke='${encColor}' stroke-width='1.1'/>`;
      break;
    case 'clouds':
      body = `<path d='M${s * 0.25} ${s * 0.62} C${s * 0.16} ${s * 0.62} ${s * 0.16} ${s * 0.46} ${s * 0.28} ${s * 0.46} C${s * 0.32} ${s * 0.34} ${s * 0.55} ${s * 0.32} ${s * 0.62} ${s * 0.44} C${s * 0.78} ${s * 0.43} ${s * 0.82} ${s * 0.62} ${s * 0.68} ${s * 0.62} Z' fill='none' stroke='${encColor}' stroke-width='1.1'/>`;
      break;
    case 'sakura':
      body = `<circle cx='${half}' cy='${s * 0.36}' r='3' fill='${encColor}'/><circle cx='${s * 0.63}' cy='${s * 0.47}' r='3' fill='${encColor}'/><circle cx='${s * 0.58}' cy='${s * 0.62}' r='3' fill='${encColor}'/><circle cx='${s * 0.42}' cy='${s * 0.62}' r='3' fill='${encColor}'/><circle cx='${s * 0.37}' cy='${s * 0.47}' r='3' fill='${encColor}'/>`;
      break;
    case 'floral':
      body = `<circle cx='${half}' cy='${half}' r='2.2' fill='${encColor}'/><circle cx='${half}' cy='${half - 5}' r='2.5' fill='none' stroke='${encColor}' stroke-width='1'/><circle cx='${half + 5}' cy='${half}' r='2.5' fill='none' stroke='${encColor}' stroke-width='1'/><circle cx='${half}' cy='${half + 5}' r='2.5' fill='none' stroke='${encColor}' stroke-width='1'/><circle cx='${half - 5}' cy='${half}' r='2.5' fill='none' stroke='${encColor}' stroke-width='1'/>`;
      break;
    case 'checkerboard':
      body = `<rect x='0' y='0' width='${half}' height='${half}' fill='${encColor}' opacity='0.45'/><rect x='${half}' y='${half}' width='${half}' height='${half}' fill='${encColor}' opacity='0.45'/>`;
      break;
    case 'geometric-lines':
      body = `<path d='M0 ${half} L${half} 0 L${s} ${half} L${half} ${s} Z' fill='none' stroke='${encColor}' stroke-width='1'/>`;
      break;
    case 'elegant-marble':
      body = `<path d='M0 ${s * 0.3} C${s * 0.3} ${s * 0.1} ${s * 0.7} ${s * 0.8} ${s} ${s * 0.45}' fill='none' stroke='${encColor}' stroke-width='1.1' opacity='0.8'/><path d='M0 ${s * 0.78} C${s * 0.4} ${s * 0.6} ${s * 0.6} ${s * 0.95} ${s} ${s * 0.7}' fill='none' stroke='${encColor}' stroke-width='0.8' opacity='0.5'/>`;
      break;
    case 'abstract-shapes':
      body = `<circle cx='${s * 0.32}' cy='${s * 0.35}' r='4.2' fill='none' stroke='${encColor}' stroke-width='1.1'/><rect x='${s * 0.58}' y='${s * 0.56}' width='7' height='7' rx='2' fill='none' stroke='${encColor}' stroke-width='1.1'/>`;
      break;
    case 'minimal-sparkles':
      body = `<path d='M${half} ${s * 0.25} Q${half} ${half} ${s * 0.75} ${half} Q${half} ${half} ${half} ${s * 0.75} Q${half} ${half} ${s * 0.25} ${half} Q${half} ${half} ${half} ${s * 0.25} Z' fill='${encColor}'/>`;
      break;
    default:
      return null;
  }

  return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}' viewBox='0 0 ${s} ${s}'%3E${body}%3C/svg%3E")`;
}

export function BackgroundPatternLayer({
  config,
  resolvedMode,
  primaryHex,
  customImageUrl,
  contained = false,
}: BackgroundPatternLayerProps) {
  const isDark = resolvedMode === 'dark';
  const theme = THEME_REGISTRY[config.themeId] || THEME_REGISTRY.professional;
  const bg = config.background;

  const effectivePatternId: BackgroundPatternId = useMemo(() => {
    if (bg.type === 'pattern') return bg.patternId;
    if (bg.type === 'gallery' && bg.galleryItemId) {
      const gal = BACKGROUND_GALLERY.find((g) => g.id === bg.galleryItemId);
      if (gal?.patternId) return gal.patternId;
    }
    if (
      bg.type === 'theme-default' &&
      config.decoration.intensity !== 'none' &&
      config.decoration.backgroundDecoration
    ) {
      return theme.defaultPatternId;
    }
    return bg.patternId !== 'none' ? bg.patternId : 'none';
  }, [bg.type, bg.patternId, bg.galleryItemId, config.decoration, theme.defaultPatternId]);

  const patternColor = bg.patternColor || primaryHex;
  const patternUri = useMemo(
    () => buildPatternSvgDataUri(effectivePatternId, patternColor, bg.patternSpacing, bg.patternScale),
    [effectivePatternId, patternColor, bg.patternSpacing, bg.patternScale],
  );

  const gradientCss = useMemo(() => {
    if (bg.type === 'gradient') {
      if (bg.gradientId && bg.gradientId !== 'custom') {
        const preset = GRADIENT_PRESETS.find((g) => g.id === bg.gradientId);
        if (preset) {
          if (isDark) {
            return `linear-gradient(${bg.gradientDirection || preset.direction}deg, ${preset.darkStart} 0%, ${preset.darkEnd} 100%)`;
          }
          return preset.middle
            ? `linear-gradient(${bg.gradientDirection || preset.direction}deg, ${preset.start} 0%, ${preset.middle} 50%, ${preset.end} 100%)`
            : `linear-gradient(${bg.gradientDirection || preset.direction}deg, ${preset.start} 0%, ${preset.end} 100%)`;
        }
      }
      const s = bg.gradientStartColor || (isDark ? '#141B2D' : '#F3F6F9');
      const e = bg.gradientEndColor || (isDark ? '#1D1830' : '#EBF2FA');
      const m = bg.gradientMiddleColor;
      return m
        ? `linear-gradient(${bg.gradientDirection}deg, ${s} 0%, ${m} 50%, ${e} 100%)`
        : `linear-gradient(${bg.gradientDirection}deg, ${s} 0%, ${e} 100%)`;
    }

    if (bg.type === 'gallery' && bg.galleryItemId) {
      const gal = BACKGROUND_GALLERY.find((g) => g.id === bg.galleryItemId);
      if (gal) return isDark ? gal.darkCss : gal.lightCss;
    }

    if (bg.type === 'theme-default') {
      if (config.themeId === 'dreamy') {
        return isDark
          ? 'radial-gradient(circle at 85% 15%, rgba(150,113,207,0.18) 0%, transparent 45%), radial-gradient(circle at 12% 85%, rgba(92,166,205,0.14) 0%, transparent 48%)'
          : 'radial-gradient(circle at 85% 15%, rgba(150,113,207,0.12) 0%, transparent 45%), radial-gradient(circle at 12% 85%, rgba(92,166,205,0.12) 0%, transparent 48%)';
      }
      if (config.themeId === 'glassmorphism') {
        return isDark
          ? 'radial-gradient(circle at 18% 20%, rgba(54,117,200,0.22) 0%, transparent 42%), radial-gradient(circle at 82% 76%, rgba(16,185,129,0.14) 0%, transparent 45%)'
          : 'radial-gradient(circle at 18% 20%, rgba(54,117,200,0.14) 0%, transparent 42%), radial-gradient(circle at 82% 76%, rgba(16,185,129,0.10) 0%, transparent 45%)';
      }
      if (config.themeId === 'kawaii' && config.decoration.intensity !== 'none') {
        return isDark
          ? 'radial-gradient(circle at 90% 10%, rgba(219,99,152,0.14) 0%, transparent 42%)'
          : 'radial-gradient(circle at 90% 10%, rgba(235,165,191,0.22) 0%, transparent 42%)';
      }
    }

    return null;
  }, [bg, isDark, config.themeId, config.decoration.intensity]);

  const positionClass = contained ? 'absolute inset-0' : 'fixed inset-0';

  return (
    <div
      aria-hidden="true"
      className={`${positionClass} pointer-events-none overflow-hidden z-0`}
    >
      {/* Gradient or Gallery Backdrop */}
      {gradientCss && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            background: gradientCss,
            opacity: bg.type === 'gradient' ? bg.gradientOpacity : 1,
          }}
        />
      )}

      {/* Custom Uploaded Background Image */}
      {bg.type === 'custom-image' && customImageUrl && (
        <>
          <div
            className="absolute inset-0 bg-no-repeat"
            style={{
              backgroundImage: `url("${customImageUrl}")`,
              backgroundSize: bg.imageFit,
              backgroundPosition: bg.imagePosition,
              filter: `blur(${bg.blurIntensity}px) brightness(${bg.imageBrightness}) contrast(${bg.imageContrast})`,
              transform: bg.blurIntensity > 0 ? 'scale(1.04)' : undefined,
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: isDark ? '#0B1120' : bg.overlayColor || '#FFFFFF',
              opacity: Math.max(isDark ? 0.45 : 0.15, bg.overlayOpacity),
            }}
          />
        </>
      )}

      {/* Lightweight SVG Pattern Layer */}
      {patternUri && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: patternUri,
            backgroundRepeat: 'repeat',
            opacity: bg.patternOpacity,
          }}
        />
      )}
    </div>
  );
}
