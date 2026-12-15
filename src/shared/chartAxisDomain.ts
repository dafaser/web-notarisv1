/**
 * Adaptive Responsive Chart Axis Domain Utilities
 *
 * Pure, deterministic helpers shared by all time-series charts across Notara
 * (Dasbor Keuangan, Work Management, and any future date-axis charts).
 *
 * Responsibilities:
 * - Adaptive tick selection based on actual container pixel width (never drops data points).
 * - Compact Indonesian date tick formatting (omitting redundant year when single-year).
 * - Clean period subtitles ("Desember 2026", "November 2026 – Januari 2027").
 * - Full human-readable tooltip dates ("22 Desember 2026").
 * - Compact Y-Axis formatters ("Rp0", "Rp500 rb", "Rp1 jt", "Rp2,5 jt", "Rp1 M", "0%..100%").
 * - Nice Y-Axis scale calculation handling negative values and all-zero actual data.
 */

import type { ChartGranularity } from './types';

export type AdaptiveChartUnit = 'currency' | 'percent' | 'count';

export interface AdaptiveDateContext {
  sameYear: boolean;
  spanDays: number;
  pointCount: number;
}

export interface NiceYAxisScale {
  min: number;
  max: number;
  ticks: number[];
}

const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const MONTHS_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAYS_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function parseIsoParts(key: string): {
  year: number;
  month: number;
  day: number | null;
  time: string | null;
} | null {
  const trimmed = (key || '').trim();
  // Hourly ISO: YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
  const dtMatch = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})/.exec(trimmed);
  if (dtMatch) {
    return {
      year: Number(dtMatch[1]),
      month: Number(dtMatch[2]),
      day: Number(dtMatch[3]),
      time: dtMatch[4],
    };
  }
  // Pure HH:mm
  const timeMatch = /^(\d{2}:\d{2})$/.exec(trimmed);
  if (timeMatch) {
    return { year: 0, month: 0, day: null, time: timeMatch[1] };
  }
  // YYYY-MM-DD
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dMatch) {
    return {
      year: Number(dMatch[1]),
      month: Number(dMatch[2]),
      day: Number(dMatch[3]),
      time: null,
    };
  }
  // YYYY-MM
  const ymMatch = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (ymMatch) {
    return {
      year: Number(ymMatch[1]),
      month: Number(ymMatch[2]),
      day: null,
      time: null,
    };
  }
  // YYYY
  const yMatch = /^(\d{4})$/.exec(trimmed);
  if (yMatch) {
    return {
      year: Number(yMatch[1]),
      month: 0,
      day: null,
      time: null,
    };
  }
  return null;
}

function toUtcMs(year: number, month: number, day: number): number {
  return Date.UTC(year, Math.max(0, month - 1), Math.max(1, day));
}

function getLastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addDaysUtc(year: number, month: number, day: number, delta: number): {
  year: number;
  month: number;
  day: number;
} {
  const dt = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

/**
 * Computes series-level date context (same year, total day span, point count)
 * so tick formatting can automatically omit redundant year labels.
 */
export function analyzeChartDateContext(keys: string[]): AdaptiveDateContext {
  const years = new Set<number>();
  let minMs = Number.POSITIVE_INFINITY;
  let maxMs = Number.NEGATIVE_INFINITY;

  for (const key of keys) {
    const p = parseIsoParts(key);
    if (!p || p.year === 0) continue;
    years.add(p.year);
    const ms = toUtcMs(p.year, p.month || 1, p.day || 1);
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }

  const spanDays =
    Number.isFinite(minMs) && Number.isFinite(maxMs)
      ? Math.max(0, Math.round((maxMs - minMs) / (24 * 60 * 60 * 1000)))
      : 0;

  return {
    sameYear: years.size <= 1,
    spanDays,
    pointCount: keys.length,
  };
}

/**
 * Formats an X-Axis tick label concisely according to granularity, period span,
 * and whether all points share the same calendar year.
 */
export function formatAdaptiveChartTickLabel(
  key: string,
  granularity: ChartGranularity,
  context: AdaptiveDateContext,
  fallbackLabel?: string,
): string {
  const p = parseIsoParts(key);
  if (!p) return fallbackLabel || key;

  // Hourly intraday points
  if (p.time) {
    return p.time;
  }

  if (granularity === 'yearly' || (p.month === 0 && p.year > 0)) {
    return String(p.year);
  }

  const monthShort = MONTHS_SHORT_ID[Math.max(0, Math.min(11, p.month - 1))];

  if (granularity === 'monthly' || p.day === null) {
    if (context.sameYear) {
      return monthShort;
    }
    return `${monthShort} '${String(p.year).slice(-2)}`;
  }

  if (granularity === 'daily') {
    // 7-day weekly window -> concise weekday abbreviations: Sen, Sel, Rab, Kam, Jum, Sab, Min
    if (context.spanDays > 0 && context.spanDays <= 6 && context.pointCount <= 7) {
      const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
      return DAYS_SHORT_ID[dow];
    }
    if (context.sameYear) {
      return `${p.day} ${monthShort}`;
    }
    return `${p.day} ${monthShort} '${String(p.year).slice(-2)}`;
  }

  // Weekly buckets (key is Monday YYYY-MM-DD)
  if (context.sameYear) {
    return `${p.day} ${monthShort}`;
  }
  return `${p.day} ${monthShort} '${String(p.year).slice(-2)}`;
}

/**
 * Formats a complete, human-readable date for interactive chart tooltips.
 * Always includes full day (when applicable), full month name, and 4-digit year.
 */
export function formatChartTooltipDate(
  key: string,
  granularity: ChartGranularity,
  fallbackLabel?: string,
): string {
  const p = parseIsoParts(key);
  if (!p) return fallbackLabel || key;

  if (p.time && p.year === 0) {
    return `Pukul ${p.time} WIB`;
  }

  if (granularity === 'yearly' || p.month === 0) {
    return `Tahun ${p.year}`;
  }

  const monthFull = MONTHS_FULL_ID[Math.max(0, Math.min(11, p.month - 1))];

  if (granularity === 'monthly' || p.day === null) {
    return `${monthFull} ${p.year}`;
  }

  if (p.time) {
    return `${p.day} ${monthFull} ${p.year}, ${p.time}`;
  }

  if (granularity === 'weekly') {
    const end = addDaysUtc(p.year, p.month, p.day, 6);
    const endMonthFull = MONTHS_FULL_ID[Math.max(0, Math.min(11, end.month - 1))];
    if (end.year !== p.year) {
      return `${p.day} ${monthFull} ${p.year} – ${end.day} ${endMonthFull} ${end.year}`;
    }
    if (end.month !== p.month) {
      return `${p.day} ${monthFull} – ${end.day} ${endMonthFull} ${p.year}`;
    }
    return `${p.day} – ${end.day} ${monthFull} ${p.year}`;
  }

  return `${p.day} ${monthFull} ${p.year}`;
}

/**
 * Formats the chart's single-line period subtitle shown beneath the chart title.
 * Examples:
 * - "Desember 2026"
 * - "15 Desember 2026"
 * - "Oktober – Desember 2026"
 * - "November 2026 – Januari 2027"
 */
export function formatChartPeriodSubtitle(
  keys: string[],
  range?: { startDate?: string | null; endDateInclusive?: string | null } | null,
): string {
  const startRaw = range?.startDate || keys[0] || '';
  const endRaw = range?.endDateInclusive || keys[keys.length - 1] || startRaw;

  const s = parseIsoParts(startRaw);
  const e = parseIsoParts(endRaw);
  if (!s || !e || s.year === 0 || e.year === 0) {
    return '';
  }

  if (s.month === 0 || e.month === 0) {
    return s.year === e.year ? `Tahun ${s.year}` : `${s.year} – ${e.year}`;
  }

  const sMonth = MONTHS_FULL_ID[Math.max(0, Math.min(11, s.month - 1))];
  const eMonth = MONTHS_FULL_ID[Math.max(0, Math.min(11, e.month - 1))];

  // Month-level keys (YYYY-MM)
  if (s.day === null || e.day === null) {
    if (s.year === e.year && s.month === e.month) {
      return `${sMonth} ${s.year}`;
    }
    if (s.year === e.year) {
      return `${sMonth} – ${eMonth} ${s.year}`;
    }
    return `${sMonth} ${s.year} – ${eMonth} ${e.year}`;
  }

  // Exact single day
  if (s.year === e.year && s.month === e.month && s.day === e.day) {
    return `${s.day} ${sMonth} ${s.year}`;
  }

  // Same calendar month & year
  if (s.year === e.year && s.month === e.month) {
    const lastDay = getLastDayOfMonth(s.year, s.month);
    if (s.day === 1 && e.day >= lastDay - 1) {
      return `${sMonth} ${s.year}`;
    }
    return `${s.day} – ${e.day} ${sMonth} ${s.year}`;
  }

  // Full calendar year (1 Jan .. 31 Des)
  if (s.year === e.year && s.month === 1 && s.day === 1 && e.month === 12 && e.day === 31) {
    return `Januari – Desember ${s.year}`;
  }

  // Multi-month same year
  if (s.year === e.year) {
    return `${sMonth} – ${eMonth} ${s.year}`;
  }

  // Cross-year range
  return `${sMonth} ${s.year} – ${eMonth} ${e.year}`;
}

/**
 * Determines the maximum number of X-Axis labels allowed for a given container width,
 * following mobile (4–5), tablet (6–8), and desktop (6–12) adaptive caps.
 */
export function getAdaptiveMaxTickCount(containerWidth: number): number {
  if (containerWidth < 340) return 4;
  if (containerWidth < 480) return 5;
  if (containerWidth < 620) return 6;
  if (containerWidth < 768) return 8;
  if (containerWidth < 960) return 9;
  if (containerWidth < 1180) return 10;
  return 12;
}

/**
 * Selects evenly distributed X-Axis tick indices based on the actual container width
 * and plot width, prioritizing start and end points while guaranteeing zero label collisions.
 * Never removes data points — only controls which indices render text labels.
 */
export function selectAdaptiveTickIndices(params: {
  totalPoints: number;
  containerWidth: number;
  plotWidth: number;
  estimatedLabelPx?: number;
  barMode?: boolean;
}): number[] {
  const { totalPoints, containerWidth, plotWidth, estimatedLabelPx = 46, barMode = false } = params;

  if (totalPoints <= 0) return [];
  if (totalPoints === 1) return [0];

  const widthCap = getAdaptiveMaxTickCount(containerWidth);
  const minGapPx = Math.max(38, estimatedLabelPx + 12);
  const geometryCap = Math.max(2, Math.floor(Math.max(plotWidth, 1) / minGapPx) + 1);
  const maxTicks = Math.min(totalPoints, widthCap, geometryCap);

  if (maxTicks >= totalPoints) {
    return Array.from({ length: totalPoints }, (_, i) => i);
  }

  const getCenterX = (idx: number): number => {
    if (barMode) {
      const slotW = plotWidth / totalPoints;
      return idx * slotW + slotW / 2;
    }
    return (idx / (totalPoints - 1)) * plotWidth;
  };

  if (maxTicks <= 2) {
    const startX = getCenterX(0);
    const endX = getCenterX(totalPoints - 1);
    return endX - startX >= minGapPx * 0.7 ? [0, totalPoints - 1] : [0];
  }

  // Evenly distribute `maxTicks` across [0 .. totalPoints - 1], starting at 0 and ending at n - 1
  const candidates: number[] = [];
  const step = (totalPoints - 1) / (maxTicks - 1);
  for (let i = 0; i < maxTicks; i += 1) {
    const idx = i === maxTicks - 1 ? totalPoints - 1 : Math.round(i * step);
    if (candidates.length === 0 || candidates[candidates.length - 1] !== idx) {
      candidates.push(idx);
    }
  }

  // Enforce strict collision guard while prioritizing both first (0) and last (totalPoints - 1)
  const selected: number[] = [candidates[0]];
  const lastIdx = totalPoints - 1;
  const lastX = getCenterX(lastIdx);

  for (let i = 1; i < candidates.length - 1; i += 1) {
    const idx = candidates[i];
    const cx = getCenterX(idx);
    const prevX = getCenterX(selected[selected.length - 1]);
    // Keep only if comfortably separated from previous tick AND leaves room for the final tick
    if (cx - prevX >= minGapPx && lastX - cx >= minGapPx) {
      selected.push(idx);
    }
  }

  // Add end tick if it does not collide with the last kept tick
  const prevFinalX = getCenterX(selected[selected.length - 1]);
  if (lastIdx !== selected[selected.length - 1] && lastX - prevFinalX >= minGapPx * 0.75) {
    selected.push(lastIdx);
  }

  return selected;
}

function formatCompactDecimal(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.001) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(1).replace('.', ',');
}

/**
 * Formats currency values concisely for Y-Axis ticks:
 * Rp0, Rp500 rb, Rp1 jt, Rp2,5 jt, Rp10 jt, Rp1 M (with negative support).
 */
export function formatCompactRupiahAxis(val: number): string {
  if (!Number.isFinite(val) || Math.abs(val) < 0.5) return 'Rp0';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);

  if (abs >= 1_000_000_000_000) {
    return `${sign}Rp${formatCompactDecimal(abs / 1_000_000_000_000)} T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${formatCompactDecimal(abs / 1_000_000_000)} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${formatCompactDecimal(abs / 1_000_000)} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${formatCompactDecimal(abs / 1_000)} rb`;
  }
  return `${sign}Rp${Math.round(abs)}`;
}

/**
 * Formats percentage values cleanly for Y-Axis ticks: 0%, 25%, -25%, 50%, 100%.
 */
export function formatPercentAxis(val: number): string {
  if (!Number.isFinite(val) || Math.abs(val) < 0.05) return '0%';
  const rounded = Math.round(val * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.001) {
    return `${Math.round(rounded)}%`;
  }
  return `${rounded.toFixed(1).replace('.', ',')}%`;
}

/**
 * Formats count values cleanly for Work Management Y-Axis ticks (integers only).
 */
export function formatCountAxis(val: number): string {
  if (!Number.isFinite(val) || Math.abs(val) < 0.5) return '0';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000) {
    return `${sign}${formatCompactDecimal(abs / 1_000)} rb`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function formatYAxisValue(val: number, unit: AdaptiveChartUnit): string {
  if (unit === 'currency') return formatCompactRupiahAxis(val);
  if (unit === 'percent') return formatPercentAxis(val);
  return formatCountAxis(val);
}

function niceStepNumber(rawStep: number): number {
  if (rawStep <= 0 || !Number.isFinite(rawStep)) return 1;
  const exponent = Math.floor(Math.log10(rawStep));
  const magnitude = 10 ** exponent;
  const fraction = rawStep / magnitude;
  let niceFraction: number;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;
  return niceFraction * magnitude;
}

/**
 * Computes a clean, uncluttered Y-Axis scale (4–5 evenly spaced nice ticks)
 * supporting currency, percent (including negative margins), and integer counts,
 * as well as all-zero actual data.
 */
export function computeNiceYAxisScale(params: {
  values: number[];
  unit: AdaptiveChartUnit;
  targetTickCount?: number;
}): NiceYAxisScale {
  const { values, unit, targetTickCount = 4 } = params;
  const finite = values.filter((v) => Number.isFinite(v));

  let dataMin = finite.length > 0 ? Math.min(0, ...finite) : 0;
  let dataMax = finite.length > 0 ? Math.max(0, ...finite) : 0;

  // Handle all-zero actual data with a sensible default scale matching the unit
  if (dataMin === 0 && dataMax === 0) {
    if (unit === 'percent') {
      return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
    }
    if (unit === 'currency') {
      return { min: 0, max: 1_000_000, ticks: [0, 250_000, 500_000, 750_000, 1_000_000] };
    }
    return { min: 0, max: 4, ticks: [0, 1, 2, 3, 4] };
  }

  // Profit Margin standard 0..100% scale when all values are positive within 0..100%
  if (unit === 'percent' && dataMin >= 0 && dataMax <= 100) {
    return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
  }

  // Ensure a small headroom on positive/negative extremes
  const rawSpan = Math.max(1e-6, dataMax - dataMin);
  let step = niceStepNumber(rawSpan / Math.max(2, targetTickCount));

  if (unit === 'count') {
    step = Math.max(1, Math.ceil(step));
  } else if (unit === 'percent') {
    step = Math.max(5, step);
  }

  let niceMin = dataMin < 0 ? Math.floor(dataMin / step) * step : 0;
  let niceMax = dataMax > 0 ? Math.ceil(dataMax / step) * step : 0;

  if (niceMax === niceMin) {
    niceMax = niceMin + step * 2;
  }

  // Keep tick count uncluttered (max 5–6 ticks)
  let guard = 0;
  while (Math.round((niceMax - niceMin) / step) > 5 && guard < 8) {
    step = niceStepNumber(step * 1.6);
    if (unit === 'count') step = Math.max(1, Math.ceil(step));
    niceMin = dataMin < 0 ? Math.floor(dataMin / step) * step : 0;
    niceMax = dataMax > 0 ? Math.ceil(dataMax / step) * step : 0;
    guard += 1;
  }

  const ticks: number[] = [];
  const stepsCount = Math.round((niceMax - niceMin) / step);
  for (let i = 0; i <= stepsCount; i += 1) {
    const tVal = niceMin + i * step;
    // Avoid floating point noise like -0 or 0.0000000001
    ticks.push(Math.abs(tVal) < 1e-9 ? 0 : Math.round(tVal * 100) / 100);
  }

  return { min: niceMin, max: niceMax, ticks };
}
