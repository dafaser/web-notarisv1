import type {
  ContrastAuditResult,
  DynamicColorPalette,
  ResolvedAppearanceMode,
} from './appearanceTypes';

const HEX_6_RE = /^#[0-9A-F]{6}$/;

export function isValidHexColor(input: string): boolean {
  if (typeof input !== 'string') return false;
  const trimmed = input.trim().toUpperCase();
  if (HEX_6_RE.test(trimmed)) return true;
  if (/^#[0-9A-F]{3}$/.test(trimmed)) return true;
  return false;
}

export function normalizeHexColor(input: string, fallback = '#12695E'): string {
  if (typeof input !== 'string') return fallback;
  let clean = input.trim().toUpperCase();
  if (!clean.startsWith('#')) clean = `#${clean}`;
  if (/^#[0-9A-F]{3}$/.test(clean)) {
    const r = clean[1];
    const g = clean[2];
    const b = clean[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (HEX_6_RE.test(clean)) return clean;
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHexColor(hex);
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const toHex = (v: number) => clamp(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s: s * 100, l: l * 100 };
}

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;

  if (sn === 0) {
    const val = Math.round(ln * 255);
    return { r: val, g: val, b: val };
  }

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsl(r, g, b);
}

export function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const v = max;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: Math.round(h), s: Math.round(s * 100), v: Math.round(v * 100) };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsv(r, g, b);
}

export function hsvToHex(h: number, s: number, v: number): string {
  const { r, g, b } = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    a.r * (1 - w) + b.r * w,
    a.g * (1 - w) + b.g * w,
    a.b * (1 - w) + b.b * w,
  );
}

/**
 * WCAG 2.2 relative luminance calculation.
 */
export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Picks crisp accessible foreground (white or deep slate) for any button/badge fill.
 * Ensures soft pastel fills like Baby Pink (#EBA5BF) automatically receive dark high-contrast text.
 */
export function pickAccessibleForeground(bgHex: string): string {
  const whiteContrast = getContrastRatio('#FFFFFF', bgHex);
  const darkSlateContrast = getContrastRatio('#0F172A', bgHex);
  if (whiteContrast >= 4.5) return '#FFFFFF';
  return darkSlateContrast >= whiteContrast ? '#0F172A' : '#FFFFFF';
}

/**
 * Shifts lightness while preserving hue until fgHex meets minRatio against bgHex.
 */
export function ensureMinimumContrast(
  fgHex: string,
  bgHex: string,
  minRatio = 4.5,
): string {
  if (getContrastRatio(fgHex, bgHex) >= minRatio) {
    return normalizeHexColor(fgHex);
  }
  const bgLum = getRelativeLuminance(bgHex);
  const { h, s, l } = hexToHsl(fgHex);
  const step = bgLum > 0.45 ? -4 : 4;
  let candidateL = l;
  let bestHex = normalizeHexColor(fgHex);
  let bestRatio = getContrastRatio(bestHex, bgHex);

  for (let i = 0; i < 24; i += 1) {
    candidateL = Math.max(6, Math.min(96, candidateL + step));
    const candidate = hslToHex(h, Math.min(92, s), candidateL);
    const ratio = getContrastRatio(candidate, bgHex);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      bestHex = candidate;
    }
    if (ratio >= minRatio) {
      return candidate;
    }
  }
  return bestHex;
}

export function auditColorContrast(
  primaryHex: string,
  mode: ResolvedAppearanceMode = 'light',
): ContrastAuditResult {
  const norm = normalizeHexColor(primaryHex);
  const fg = pickAccessibleForeground(norm);
  const btnRatio = getContrastRatio(fg, norm);
  const surfaceBg = mode === 'dark' ? '#111827' : '#FFFFFF';
  const surfaceRatio = getContrastRatio(norm, surfaceBg);
  const effectiveRatio = Math.min(btnRatio, Math.max(surfaceRatio, 3.0));

  let level: ContrastAuditResult['level'] = 'FAIL';
  if (btnRatio >= 7 && surfaceRatio >= 4.5) level = 'AAA';
  else if (btnRatio >= 4.5 && surfaceRatio >= 3.0) level = 'AA';
  else if (btnRatio >= 3.0) level = 'AA-Large';

  let warning: string | null = null;
  if (btnRatio < 4.5) {
    warning = `Kontras teks tombol (${btnRatio}:1) sedikit rendah; Theme Engine otomatis menyesuaikan warna teks dan shade agar tetap terbaca.`;
  } else if (surfaceRatio < 2.6) {
    warning =
      mode === 'light'
        ? 'Warna ini sangat terang di Mode Terang; aksen teks & tautan otomatis dipergelap agar tetap memenuhi WCAG AA.'
        : 'Warna ini sangat gelap di Mode Gelap; aksen teks & tautan otomatis diterangkan agar tetap memenuhi WCAG AA.';
  }

  return {
    ratio: Number(effectiveRatio.toFixed(2)),
    level,
    foreground: fg,
    warning,
  };
}

export const STANDARD_ANALYTICS_CHART_PALETTE_LIGHT: [string, string, string, string, string] = [
  '#172A3A',
  '#12695E',
  '#2563EB',
  '#D97706',
  '#7C3AED',
];

export const STANDARD_ANALYTICS_CHART_PALETTE_DARK: [string, string, string, string, string] = [
  '#60A5FA',
  '#34D399',
  '#FBBF24',
  '#A78BFA',
  '#F472B6',
];

/**
 * Generates a perceptually balanced, accessible dynamic palette from any primary HEX.
 */
export function generateDynamicPalette(
  rawPrimaryHex: string,
  mode: ResolvedAppearanceMode,
  deepShadeOverride?: string,
  softTintOverride?: string,
): DynamicColorPalette {
  const basePrimary = normalizeHexColor(rawPrimaryHex);
  const hsl = hexToHsl(basePrimary);
  const isDark = mode === 'dark';

  // In Dark Mode, lift overly dark primaries (like Midnight Navy #334155 or Graphite #52525B)
  // so primary buttons and interactive focus states stay crisp and recognizable.
  const primary = isDark && hsl.l < 42
    ? hslToHex(hsl.h, Math.min(82, Math.max(hsl.s, 22)), 58)
    : basePrimary;

  const primaryHsl = hexToHsl(primary);
  const primaryForeground = pickAccessibleForeground(primary);

  const primaryHover = isDark
    ? hslToHex(primaryHsl.h, Math.min(92, primaryHsl.s + 4), Math.min(78, primaryHsl.l + 7))
    : deepShadeOverride && getContrastRatio(deepShadeOverride, '#FFFFFF') > getContrastRatio(primary, '#FFFFFF')
      ? mixHex(primary, normalizeHexColor(deepShadeOverride), 0.55)
      : hslToHex(primaryHsl.h, Math.min(92, primaryHsl.s + 4), Math.max(16, primaryHsl.l - 8));

  const primaryActive = isDark
    ? hslToHex(primaryHsl.h, Math.min(95, primaryHsl.s + 6), Math.min(84, primaryHsl.l + 12))
    : hslToHex(primaryHsl.h, Math.min(95, primaryHsl.s + 6), Math.max(12, primaryHsl.l - 14));

  const primarySoft = isDark
    ? hexToRgba(primary, 0.18)
    : softTintOverride
      ? normalizeHexColor(softTintOverride)
      : hslToHex(primaryHsl.h, Math.min(68, Math.max(24, primaryHsl.s * 0.72)), 95);

  const secondary = isDark
    ? hslToHex((primaryHsl.h + 26) % 360, Math.min(72, Math.max(28, primaryHsl.s * 0.85)), 66)
    : deepShadeOverride
      ? normalizeHexColor(deepShadeOverride)
      : hslToHex((primaryHsl.h + 22) % 360, Math.min(72, Math.max(25, primaryHsl.s * 0.9)), Math.max(24, primaryHsl.l - 14));

  const accent = isDark
    ? hslToHex((primaryHsl.h + 330) % 360, Math.min(80, Math.max(35, primaryHsl.s)), 68)
    : ensureMinimumContrast(
        hslToHex((primaryHsl.h + 335) % 360, Math.min(82, Math.max(32, primaryHsl.s)), Math.min(54, primaryHsl.l)),
        '#FFFFFF',
        3.2,
      );

  const borderTint = isDark
    ? hexToRgba(primary, 0.34)
    : hexToRgba(primary, 0.24);

  const backgroundTint = isDark
    ? mixHex('#0F172A', primary, 0.09)
    : mixHex('#F8FAFC', primary, 0.05);

  const focusRing = hexToRgba(primary, isDark ? 0.55 : 0.42);
  const disabled = isDark ? '#334155' : '#CBD5E1';

  // Generate 5 perceptually distinct chart colors derived from primary hue
  const chartBaseL = isDark ? 64 : Math.max(34, Math.min(52, primaryHsl.l));
  const chartBaseS = Math.max(40, Math.min(76, primaryHsl.s || 48));
  const chart: [string, string, string, string, string] = [
    ensureMinimumContrast(primary, isDark ? '#111827' : '#FFFFFF', 3.0),
    hslToHex((primaryHsl.h + 38) % 360, Math.min(75, chartBaseS), chartBaseL),
    hslToHex((primaryHsl.h + 150) % 360, Math.min(72, Math.max(42, chartBaseS - 6)), isDark ? 62 : 42),
    hslToHex((primaryHsl.h + 215) % 360, Math.min(74, Math.max(44, chartBaseS)), isDark ? 66 : 46),
    hslToHex((primaryHsl.h + 285) % 360, Math.min(70, Math.max(40, chartBaseS - 4)), isDark ? 68 : 48),
  ];

  return {
    primary,
    primaryHover,
    primaryActive,
    primarySoft,
    primaryForeground,
    secondary,
    accent,
    borderTint,
    backgroundTint,
    focusRing,
    disabled,
    chart,
    contrastAudit: auditColorContrast(primary, mode),
  };
}
