import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useAppearance } from '../../contexts/AppearanceContext';
import {
  analyzeChartDateContext,
  computeNiceYAxisScale,
  formatAdaptiveChartTickLabel,
  formatChartPeriodSubtitle,
  formatChartTooltipDate,
  formatYAxisValue,
  selectAdaptiveTickIndices,
  type AdaptiveChartUnit,
} from '../../shared/chartAxisDomain';
import type { ChartGranularity } from '../../shared/types';

export interface AdaptiveChartSeriesConfig {
  key: string;
  label: string;
  color: string;
  negativeColor?: string;
  formatTooltipValue: (value: number) => string;
}

export interface AdaptiveChartDatum {
  key: string;
  fallbackLabel?: string;
  values: Record<string, number>;
}

export interface AdaptiveTimeSeriesChartProps {
  data: AdaptiveChartDatum[];
  series: AdaptiveChartSeriesConfig[];
  granularity: ChartGranularity;
  unit: AdaptiveChartUnit;
  chartType: 'line' | 'bar';
  hasData: boolean;
  emptyMessage?: string;
  periodRange?: { startDate?: string | null; endDateInclusive?: string | null } | null;
  periodSubtitleOverride?: string;
  ariaLabel: string;
  showAreaFill?: boolean;
  /** Optional top bar slot (e.g., legend + granularity switcher) */
  headerSlot?: React.ReactNode;
  /** Compact height variant for single-metric widgets */
  compact?: boolean;
}

/**
 * Reusable container-aware responsive time-series chart for Notara.
 *
 * - Measures actual container width via ResizeObserver (works on smartphones,
 *   tablets, desktops, foldables, and resizable dashboard widgets).
 * - Preserves 100% of data points while adaptively selecting non-overlapping X-axis ticks.
 * - Formats compact Y-Axis values (Rp0, Rp500 rb, Rp1 jt, Rp2,5 jt, Rp1 M, 0%..100%).
 * - Provides hover (desktop) & tap (smartphone) viewport-clamped tooltips with full dates & nominals.
 * - Renders an elegant Theme-Engine-aware empty state when `hasData` is false.
 */
export function AdaptiveTimeSeriesChart({
  data,
  series,
  granularity,
  unit,
  chartType,
  hasData,
  emptyMessage = 'Belum ada data pada periode ini.',
  periodRange,
  periodSubtitleOverride,
  ariaLabel,
  showAreaFill = false,
  headerSlot,
  compact = false,
}: AdaptiveTimeSeriesChartProps) {
  const { resolvedMode } = useAppearance();
  const isDark = resolvedMode === 'dark';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(360);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, '');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) {
        setContainerWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateWidth());
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Reset active tooltip when data length or granularity changes
  useEffect(() => {
    setActiveIndex(null);
  }, [data.length, granularity, chartType]);

  // Dismiss tapped tooltip on mobile when user taps outside the chart
  useEffect(() => {
    if (activeIndex === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActiveIndex(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [activeIndex]);

  const keys = useMemo(() => data.map((d) => d.key), [data]);
  const dateContext = useMemo(() => analyzeChartDateContext(keys), [keys]);

  const periodSubtitle = useMemo(() => {
    if (periodSubtitleOverride !== undefined) return periodSubtitleOverride;
    return formatChartPeriodSubtitle(keys, periodRange);
  }, [keys, periodRange, periodSubtitleOverride]);

  const allValues = useMemo(() => {
    const out: number[] = [];
    for (const d of data) {
      for (const s of series) {
        const v = d.values[s.key];
        if (typeof v === 'number' && Number.isFinite(v)) {
          out.push(v);
        }
      }
    }
    return out;
  }, [data, series]);

  const isMobile = containerWidth < 480;
  const isTablet = containerWidth >= 480 && containerWidth < 768;

  const yScale = useMemo(
    () =>
      computeNiceYAxisScale({
        values: allValues,
        unit,
        targetTickCount: isMobile ? 4 : 4,
      }),
    [allValues, unit, isMobile],
  );

  const formattedYTicks = useMemo(
    () => yScale.ticks.map((v) => ({ value: v, label: formatYAxisValue(v, unit) })),
    [yScale.ticks, unit],
  );

  // Adaptive chart dimensions based on actual measured container width
  const fontSizeAxis = isMobile ? 10 : 11;
  const longestYChars = useMemo(
    () => Math.max(3, ...formattedYTicks.map((t) => t.label.length)),
    [formattedYTicks],
  );

  const padLeft = Math.max(
    unit === 'count' ? 28 : 42,
    Math.min(76, Math.ceil(longestYChars * (isMobile ? 6.1 : 6.7)) + 10),
  );
  const padRight = isMobile ? 14 : 18;
  const padTop = 14;
  const padBottom = isMobile ? 28 : 32;

  const svgWidth = Math.max(220, containerWidth);
  const svgHeight = isMobile
    ? compact
      ? 172
      : 192
    : isTablet
      ? compact
        ? 196
        : 224
      : compact
        ? 210
        : 244;

  const plotW = Math.max(120, svgWidth - padLeft - padRight);
  const plotH = Math.max(96, svgHeight - padTop - padBottom);
  const ySpan = Math.max(1e-6, yScale.max - yScale.min);

  const valueToY = (val: number): number => {
    const clamped = Math.max(yScale.min, Math.min(yScale.max, val));
    return padTop + ((yScale.max - clamped) / ySpan) * plotH;
  };

  const zeroY = valueToY(0);

  const getPointX = (idx: number): number => {
    if (chartType === 'bar') {
      const slotW = plotW / Math.max(1, data.length);
      return padLeft + idx * slotW + slotW / 2;
    }
    if (data.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (data.length - 1)) * plotW;
  };

  // Precompute formatted tick labels so we know their pixel width accurately
  const formattedXLabels = useMemo(
    () =>
      data.map((d) =>
        formatAdaptiveChartTickLabel(d.key, granularity, dateContext, d.fallbackLabel),
      ),
    [data, granularity, dateContext],
  );

  const estimatedLabelPx = useMemo(() => {
    const maxLen = Math.max(3, ...formattedXLabels.map((l) => l.length));
    return Math.ceil(maxLen * (isMobile ? 6.2 : 6.8));
  }, [formattedXLabels, isMobile]);

  const visibleTickIndices = useMemo(
    () =>
      selectAdaptiveTickIndices({
        totalPoints: data.length,
        containerWidth: svgWidth,
        plotWidth: plotW,
        estimatedLabelPx,
        barMode: chartType === 'bar',
      }),
    [data.length, svgWidth, plotW, estimatedLabelPx, chartType],
  );

  // Theme-aware colors with accessible contrast in both Light and Dark Mode
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.34)';
  const zeroAxisStroke = isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.45)';
  const axisTextColor = 'var(--color-text-muted)';
  const hoverBandFill = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.04)';
  const guideStroke = isDark ? 'rgba(226, 232, 240, 0.28)' : 'rgba(23, 42, 58, 0.22)';

  const activeDatum =
    activeIndex !== null && activeIndex >= 0 && activeIndex < data.length
      ? data[activeIndex]
      : null;

  // Viewport-clamped floating tooltip horizontal coordinate
  const tooltipEstimatedW = isMobile ? Math.min(220, svgWidth - 16) : 235;
  const activeCenterX = activeIndex !== null ? getPointX(activeIndex) : 0;
  const tooltipLeft = Math.max(
    8,
    Math.min(svgWidth - tooltipEstimatedW - 8, activeCenterX - tooltipEstimatedW / 2),
  );

  const handlePointerSelect = (clientX: number) => {
    if (!containerRef.current || data.length === 0) return;
    const rect = containerRef.current.getBoundingClientRect();
    const relX = clientX - rect.left;
    if (chartType === 'bar') {
      const slotW = plotW / data.length;
      const idx = Math.floor((relX - padLeft) / slotW);
      const clamped = Math.max(0, Math.min(data.length - 1, idx));
      setActiveIndex(clamped);
      return;
    }
    if (data.length === 1) {
      setActiveIndex(0);
      return;
    }
    const frac = (relX - padLeft) / plotW;
    const idx = Math.round(frac * (data.length - 1));
    setActiveIndex(Math.max(0, Math.min(data.length - 1, idx)));
  };

  return (
    <div ref={containerRef} className="w-full space-y-2.5 min-w-0">
      {(periodSubtitle || headerSlot) && (
        <div className="space-y-2">
          {periodSubtitle && (
            <p
              className="text-xs font-medium -mt-2"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {periodSubtitle}
            </p>
          )}
          {headerSlot}
        </div>
      )}

      {!hasData || data.length === 0 ? (
        <div
          className="rounded-xl border border-dashed flex flex-col items-center justify-center gap-2 px-4 text-center"
          style={{
            height: `${isMobile ? 168 : 196}px`,
            backgroundColor: 'var(--color-surface-subtle)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text-muted)',
          }}
        >
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
            }}
          >
            <BarChart3 className="w-4 h-4 opacity-70" aria-hidden="true" />
          </div>
          <p className="text-xs font-medium">{emptyMessage}</p>
        </div>
      ) : (
        <div
          className="relative select-none"
          onMouseLeave={() => setActiveIndex(null)}
        >
          {/* Floating Viewport-Safe Interactive Tooltip */}
          {activeDatum && activeIndex !== null && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute top-1 z-20 rounded-xl border px-3 py-2 shadow-lg backdrop-blur-xs transition-transform duration-100"
              style={{
                left: `${tooltipLeft}px`,
                width: `${tooltipEstimatedW}px`,
                backgroundColor: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.97)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-primary)',
              }}
            >
              <p
                className="text-[11px] font-semibold pb-1 mb-1 border-b truncate"
                style={{
                  borderColor: 'var(--color-divider)',
                  color: 'var(--color-text-primary)',
                }}
              >
                {formatChartTooltipDate(activeDatum.key, granularity, activeDatum.fallbackLabel)}
              </p>
              <div className="space-y-1">
                {series.map((s) => {
                  const val = activeDatum.values[s.key] ?? 0;
                  const dotColor = val < 0 && s.negativeColor ? s.negativeColor : s.color;
                  return (
                    <div
                      key={s.key}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span
                        className="inline-flex items-center gap-1.5 min-w-0 truncate"
                        style={{ color: 'var(--color-text-secondary)' }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span className="truncate">{s.label}</span>
                      </span>
                      <span
                        className="font-semibold tabular-nums shrink-0"
                        style={{
                          color:
                            val < 0 && s.negativeColor
                              ? s.negativeColor
                              : 'var(--color-text-primary)',
                        }}
                      >
                        {s.formatTooltipValue(val)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <svg
            width={svgWidth}
            height={svgHeight}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full block touch-pan-y"
            role="img"
            aria-label={ariaLabel}
            onMouseMove={(e) => handlePointerSelect(e.clientX)}
            onClick={(e) => handlePointerSelect(e.clientX)}
          >
            {showAreaFill && series.length === 1 && chartType === 'line' && (
              <defs>
                <linearGradient id={`area-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={series[0].color} stopOpacity={isDark ? 0.28 : 0.18} />
                  <stop offset="100%" stopColor={series[0].color} stopOpacity={0.01} />
                </linearGradient>
              </defs>
            )}

            {/* Horizontal Gridlines & Compact Y-Axis Ticks */}
            {formattedYTicks.map((tick) => {
              const y = valueToY(tick.value);
              const isZero = tick.value === 0;
              return (
                <g key={tick.value}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke={isZero ? zeroAxisStroke : gridStroke}
                    strokeWidth={isZero ? 1.1 : 1}
                    strokeDasharray={isZero ? undefined : '3 3'}
                  />
                  <text
                    x={padLeft - 7}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize={fontSizeAxis}
                    fill={axisTextColor}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {tick.label}
                  </text>
                </g>
              );
            })}

            {/* Active Vertical Crosshair / Highlight Slot */}
            {activeIndex !== null && activeIndex >= 0 && activeIndex < data.length && (
              chartType === 'bar' ? (
                <rect
                  x={padLeft + activeIndex * (plotW / data.length)}
                  y={padTop}
                  width={plotW / data.length}
                  height={plotH}
                  rx="4"
                  fill={hoverBandFill}
                />
              ) : (
                <line
                  x1={getPointX(activeIndex)}
                  y1={padTop}
                  x2={getPointX(activeIndex)}
                  y2={padTop + plotH}
                  stroke={guideStroke}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
              )
            )}

            {/* Chart Plot Geometry */}
            {chartType === 'bar' ? (
              data.map((datum, idx) => {
                const slotW = plotW / data.length;
                const seriesCount = series.length;
                const innerGap = seriesCount > 1 ? (slotW < 18 ? 1 : 2) : 0;
                const maxGroupW = seriesCount === 1 ? 28 : 44;
                const groupW = Math.min(maxGroupW, Math.max(4, slotW * 0.76));
                const barW = Math.max(
                  2,
                  (groupW - innerGap * (seriesCount - 1)) / seriesCount,
                );
                const xStart = padLeft + idx * slotW + (slotW - groupW) / 2;

                return (
                  <g key={datum.key}>
                    {series.map((s, sIdx) => {
                      const val = datum.values[s.key] ?? 0;
                      const yVal = valueToY(val);
                      const yTop = val >= 0 ? yVal : zeroY;
                      const rawH = Math.abs(zeroY - yVal);
                      const barH = val === 0 ? 0 : Math.max(2, rawH);
                      const fill = val < 0 && s.negativeColor ? s.negativeColor : s.color;
                      return (
                        <rect
                          key={s.key}
                          x={xStart + sIdx * (barW + innerGap)}
                          y={yTop}
                          width={barW}
                          height={barH}
                          rx={barW >= 5 ? 2.5 : 1}
                          fill={fill}
                          opacity={activeIndex === null || activeIndex === idx ? 1 : 0.65}
                        />
                      );
                    })}
                  </g>
                );
              })
            ) : (
              <>
                {/* Subtle Area Fill for single-metric line charts */}
                {showAreaFill && series.length === 1 && data.length > 1 && (
                  <path
                    d={[
                      `M ${getPointX(0)},${zeroY}`,
                      ...data.map(
                        (d, idx) => `L ${getPointX(idx)},${valueToY(d.values[series[0].key] ?? 0)}`,
                      ),
                      `L ${getPointX(data.length - 1)},${zeroY}`,
                      'Z',
                    ].join(' ')}
                    fill={`url(#area-${gradientId})`}
                  />
                )}

                {/* Series Lines (ALL data points rendered without downsampling) */}
                {series.map((s) => {
                  const pts = data
                    .map((d, idx) => `${getPointX(idx).toFixed(1)},${valueToY(d.values[s.key] ?? 0).toFixed(1)}`)
                    .join(' ');
                  return (
                    <polyline
                      key={s.key}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={isMobile ? 2 : 2.3}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={pts}
                    />
                  );
                })}

                {/* Data Point Markers (clean & uncluttered; enlarged on active hover/tap) */}
                {data.map((d, idx) => {
                  const x = getPointX(idx);
                  const isActive = activeIndex === idx;
                  const showStaticDots = data.length <= 14 || isActive;
                  if (!showStaticDots) return null;

                  return (
                    <g key={d.key}>
                      {series.map((s) => {
                        const val = d.values[s.key] ?? 0;
                        const y = valueToY(val);
                        const dotColor = val < 0 && s.negativeColor ? s.negativeColor : s.color;
                        return (
                          <circle
                            key={s.key}
                            cx={x}
                            cy={y}
                            r={isActive ? 4.5 : data.length > 10 ? 2.4 : 3}
                            fill={dotColor}
                            stroke={isActive ? (isDark ? '#0F172A' : '#FFFFFF') : 'none'}
                            strokeWidth={isActive ? 1.8 : 0}
                          />
                        );
                      })}
                    </g>
                  );
                })}
              </>
            )}

            {/* Adaptive Horizontal X-Axis Labels (Zero Overlap, Zero Edge Clipping) */}
            {visibleTickIndices.map((idx) => {
              const x = getPointX(idx);
              const label = formattedXLabels[idx];
              const halfEst = (label.length * (isMobile ? 5.8 : 6.4)) / 2;
              let textAnchor: 'start' | 'middle' | 'end' = 'middle';
              let drawX = x;

              if (x - halfEst < padLeft - 4) {
                textAnchor = 'start';
                drawX = Math.max(padLeft, x);
              } else if (x + halfEst > svgWidth - 2) {
                textAnchor = 'end';
                drawX = Math.min(svgWidth - 2, x);
              }

              return (
                <text
                  key={`${data[idx].key}-${idx}`}
                  x={drawX}
                  y={svgHeight - (isMobile ? 8 : 10)}
                  textAnchor={textAnchor}
                  fontSize={fontSizeAxis}
                  fill={axisTextColor}
                >
                  {label}
                </text>
              );
            })}
          </svg>

          {/* Subtle tap hint on mobile when no tooltip is active */}
          {isMobile && activeIndex === null && (
            <p
              className="text-[10px] text-right mt-0.5"
              style={{ color: 'var(--color-text-muted)', opacity: 0.8 }}
            >
              Ketuk grafik untuk detail nilai
            </p>
          )}
        </div>
      )}
    </div>
  );
}
