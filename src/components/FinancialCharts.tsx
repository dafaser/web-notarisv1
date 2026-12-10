import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useAppearance } from '../contexts/AppearanceContext';
import { formatIndonesianShortDate, formatRupiah } from '../shared/domain';
import { formatIndonesianPercent, PAYMENT_STATUS_LABELS } from '../shared/financialDomain';
import type {
  CategoryBreakdownItem,
  ChartGranularity,
  DashboardWidgetChartType,
  EnrichedInvoiceFinancial,
  FinancialDashboardSummary,
  FinancialSettings,
  FinancialTrendPoint,
} from '../shared/types';

const EXTRA_PALETTE = [
  '#0E9F6E',
  '#D97706',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
];

function formatCompactRupiah(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')} Jt`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)} Rb`;
  return `${sign}${abs}`;
}

export function FinancialTrendChart({
  series,
  granularity,
  onChangeGranularity,
  chartType,
}: {
  series: FinancialTrendPoint[];
  granularity: ChartGranularity;
  onChangeGranularity: (g: ChartGranularity) => void;
  chartType: DashboardWidgetChartType;
}) {
  const { tokens, resolvedMode } = useAppearance();
  const isDark = resolvedMode === 'dark';
  const cRevenue = tokens.chartColors[1];
  const cModal = '#D97706';
  const cExpense = isDark ? '#94A3B8' : '#64748B';
  const cProfit = tokens.chartColors[0];
  const gridStroke = isDark ? '#273549' : '#E2E8F0';
  const hoverFill = isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9';

  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const visibleSeries = useMemo(() => series.slice(-14), [series]);

  const maxAbs = useMemo(() => {
    let m = 1;
    for (const pt of visibleSeries) {
      m = Math.max(m, pt.revenue, pt.modalCost, pt.generalExpense, Math.abs(pt.netProfit));
    }
    return m;
  }, [visibleSeries]);

  const width = 680;
  const height = 250;
  const padLeft = 58;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const activePoint = hoverIndex !== null ? visibleSeries[hoverIndex] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#172A3A]/80">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: cRevenue }} /> Omzet
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: cModal }} /> Biaya Modal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: cExpense }} /> Operasional
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: cProfit }} /> Laba Bersih
          </span>
        </div>

        <div className="inline-flex p-0.5 rounded-lg bg-[#F3F6F9]">
          {(
            [
              { id: 'daily', label: 'Harian' },
              { id: 'weekly', label: 'Mingguan' },
              { id: 'monthly', label: 'Bulanan' },
              { id: 'yearly', label: 'Tahunan' },
            ] as const
          ).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onChangeGranularity(g.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                granularity === g.id
                  ? 'bg-white text-[#172A3A] shadow-xs'
                  : 'text-[#172A3A]/65 hover:text-[#172A3A]'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {visibleSeries.length === 0 ? (
        <div className="h-[220px] rounded-xl bg-[#F8FAFC] border border-dashed border-slate-200 flex items-center justify-center text-xs text-[#172A3A]/60">
          Belum ada data transaksi keuangan pada periode terpilih.
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto overflow-visible"
            role="img"
            aria-label="Grafik tren keuangan"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padTop + plotH * (1 - t);
              return (
                <g key={t}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke={gridStroke}
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] tabular-nums"
                  >
                    {formatCompactRupiah(Math.round(maxAbs * t))}
                  </text>
                </g>
              );
            })}

            {chartType === 'line' ? (
              <>
                {(
                  [
                    { key: 'revenue', color: cRevenue },
                    { key: 'modalCost', color: cModal },
                    { key: 'generalExpense', color: cExpense },
                    { key: 'netProfit', color: cProfit },
                  ] as const
                ).map((seriesMeta) => {
                  const pts = visibleSeries
                    .map((pt, idx) => {
                      const x =
                        visibleSeries.length === 1
                          ? padLeft + plotW / 2
                          : padLeft + (idx / (visibleSeries.length - 1)) * plotW;
                      const val = Math.max(0, pt[seriesMeta.key]);
                      const y = padTop + plotH - (val / maxAbs) * plotH;
                      return `${x},${y}`;
                    })
                    .join(' ');
                  return (
                    <polyline
                      key={seriesMeta.key}
                      fill="none"
                      stroke={seriesMeta.color}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={pts}
                    />
                  );
                })}
                {visibleSeries.map((pt, idx) => {
                  const x =
                    visibleSeries.length === 1
                      ? padLeft + plotW / 2
                      : padLeft + (idx / (visibleSeries.length - 1)) * plotW;
                  return (
                    <g
                      key={pt.key}
                      onMouseEnter={() => setHoverIndex(idx)}
                      onMouseLeave={() => setHoverIndex(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x - Math.max(12, plotW / visibleSeries.length / 2)}
                        y={padTop}
                        width={Math.max(24, plotW / visibleSeries.length)}
                        height={plotH}
                        fill="transparent"
                      />
                      <circle
                        cx={x}
                        cy={padTop + plotH - (Math.max(0, pt.revenue) / maxAbs) * plotH}
                        r={hoverIndex === idx ? 5 : 3}
                        fill={cRevenue}
                      />
                      <circle
                        cx={x}
                        cy={padTop + plotH - (Math.max(0, pt.netProfit) / maxAbs) * plotH}
                        r={hoverIndex === idx ? 5 : 3}
                        fill={pt.netProfit < 0 ? '#DC2626' : cProfit}
                      />
                      {(visibleSeries.length <= 8 || idx % 2 === 0 || idx === visibleSeries.length - 1) && (
                        <text
                          x={x}
                          y={height - 12}
                          textAnchor="middle"
                          className="fill-slate-400 text-[10px]"
                        >
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </>
            ) : (
              visibleSeries.map((pt, idx) => {
                const slotW = plotW / visibleSeries.length;
                const groupW = Math.min(44, slotW * 0.78);
                const barW = Math.max(4, (groupW - 6) / 4);
                const xStart = padLeft + idx * slotW + (slotW - groupW) / 2;
                const bars = [
                  { val: pt.revenue, color: cRevenue },
                  { val: pt.modalCost, color: cModal },
                  { val: pt.generalExpense, color: cExpense },
                  { val: Math.max(0, pt.netProfit), color: pt.netProfit < 0 ? '#DC2626' : cProfit },
                ];
                return (
                  <g
                    key={pt.key}
                    onMouseEnter={() => setHoverIndex(idx)}
                    onMouseLeave={() => setHoverIndex(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={padLeft + idx * slotW}
                      y={padTop}
                      width={slotW}
                      height={plotH}
                      fill={hoverIndex === idx ? hoverFill : 'transparent'}
                      rx="4"
                    />
                    {bars.map((b, bi) => {
                      const h = Math.max(b.val > 0 ? 2 : 0, (b.val / maxAbs) * plotH);
                      return (
                        <rect
                          key={bi}
                          x={xStart + bi * (barW + 2)}
                          y={padTop + plotH - h}
                          width={barW}
                          height={h}
                          rx="2"
                          fill={b.color}
                        />
                      );
                    })}
                    {(visibleSeries.length <= 8 || idx % 2 === 0 || idx === visibleSeries.length - 1) && (
                      <text
                        x={padLeft + idx * slotW + slotW / 2}
                        y={height - 12}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px]"
                      >
                        {pt.label}
                      </text>
                    )}
                  </g>
                );
              })
            )}
          </svg>

          {activePoint && (
            <div className="mt-2 rounded-xl bg-[#F8FAFC] border border-slate-200 px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-3">
              <span className="font-semibold text-[#172A3A]">{activePoint.label}</span>
              <div className="flex flex-wrap gap-3 tabular-nums">
                <span>Omzet: <strong>{formatRupiah(activePoint.revenue)}</strong></span>
                <span>Modal: <strong>{formatRupiah(activePoint.modalCost)}</strong></span>
                <span>Operasional: <strong>{formatRupiah(activePoint.generalExpense)}</strong></span>
                <span className={activePoint.netProfit < 0 ? 'text-[#991B1B]' : 'text-[#0E6245]'}>
                  Laba Bersih: <strong>{formatRupiah(activePoint.netProfit)}</strong>
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function DonutCategoryChart({
  items,
  emptyText,
  chartType = 'donut',
}: {
  items: CategoryBreakdownItem[];
  emptyText: string;
  chartType?: DashboardWidgetChartType;
}) {
  const { tokens } = useAppearance();
  const chartPalette = useMemo(
    () => [...tokens.chartColors, ...EXTRA_PALETTE],
    [tokens.chartColors],
  );
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const topItems = useMemo(() => items.slice(0, 7), [items]);
  const total = useMemo(() => topItems.reduce((s, it) => s + it.amount, 0), [topItems]);

  if (topItems.length === 0 || total === 0) {
    return (
      <div className="h-[200px] rounded-xl bg-[#F8FAFC] border border-dashed border-slate-200 flex items-center justify-center p-4 text-center text-xs text-[#172A3A]/60">
        {emptyText}
      </div>
    );
  }

  if (chartType === 'bar' || chartType === 'horizontal_bar') {
    const maxVal = Math.max(1, ...topItems.map((i) => i.amount));
    return (
      <div className="space-y-2.5">
        {topItems.map((item, idx) => (
          <div key={item.categoryName} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#172A3A] truncate">{item.categoryName}</span>
              <span className="text-[#172A3A]/80 tabular-nums shrink-0">
                {formatRupiah(item.amount)} ({formatIndonesianPercent(item.percentage)}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(3, (item.amount / maxVal) * 100)}%`,
                  backgroundColor: chartPalette[idx % chartPalette.length],
                }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90">
          {topItems.map((item, idx) => {
            const pct = item.amount / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            return (
              <circle
                key={item.categoryName}
                cx="75"
                cy="75"
                r={radius}
                fill="none"
                stroke={chartPalette[idx % chartPalette.length]}
                strokeWidth={activeIdx === idx ? 22 : 18}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                className="cursor-pointer transition-all"
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
          <span className="text-[10px] text-[#172A3A]/60">
            {activeIdx !== null ? topItems[activeIdx].categoryName : 'Total'}
          </span>
          <span className="text-xs font-bold text-[#172A3A] tabular-nums">
            {formatCompactRupiah(activeIdx !== null ? topItems[activeIdx].amount : total)}
          </span>
        </div>
      </div>

      <ul className="flex-1 w-full space-y-1.5 text-xs">
        {topItems.map((item, idx) => (
          <li
            key={item.categoryName}
            onMouseEnter={() => setActiveIdx(idx)}
            onMouseLeave={() => setActiveIdx(null)}
            className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 transition-colors ${
              activeIdx === idx ? 'bg-slate-100' : ''
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: chartPalette[idx % chartPalette.length] }}
              />
              <span className="text-[#172A3A] truncate">{item.categoryName}</span>
            </div>
            <span className="font-medium text-[#172A3A] tabular-nums shrink-0">
              {formatRupiah(item.amount)} · {formatIndonesianPercent(item.percentage)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SingleMetricLineChart({
  series,
  mode,
  chartType = 'line',
}: {
  series: FinancialTrendPoint[];
  mode: 'profit' | 'margin';
  chartType?: DashboardWidgetChartType;
}) {
  const { tokens, resolvedMode } = useAppearance();
  const positiveStroke = mode === 'profit' ? tokens.chartColors[0] : tokens.chartColors[2];
  const zeroStroke = resolvedMode === 'dark' ? '#334155' : '#CBD5E1';
  const visible = useMemo(() => series.slice(-14), [series]);

  if (visible.length === 0) {
    return (
      <div className="h-[190px] rounded-xl bg-[#F8FAFC] border border-dashed border-slate-200 flex items-center justify-center text-xs text-[#172A3A]/60">
        Belum ada titik tren pada periode terpilih.
      </div>
    );
  }

  const values = visible.map((pt) =>
    mode === 'profit' ? pt.netProfit : (pt.marginPercent ?? 0),
  );
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(mode === 'margin' ? 100 : 1, ...values);
  const span = Math.max(1, maxVal - minVal);

  const width = 460;
  const height = 190;
  const padL = 52;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const zeroY = padT + ((maxVal - 0) / span) * plotH;

  const pointsStr = visible
    .map((pt, idx) => {
      const val = mode === 'profit' ? pt.netProfit : (pt.marginPercent ?? 0);
      const x =
        visible.length === 1 ? padL + plotW / 2 : padL + (idx / (visible.length - 1)) * plotW;
      const y = padT + ((maxVal - val) / span) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
      <line x1={padL} y1={zeroY} x2={width - padR} y2={zeroY} stroke={zeroStroke} strokeWidth="1" />
      <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
        {mode === 'profit' ? formatCompactRupiah(maxVal) : `${Math.round(maxVal)}%`}
      </text>
      <text x={padL - 6} y={zeroY + 3} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
        {mode === 'profit' ? '0' : '0%'}
      </text>

      {chartType === 'bar' ? (
        visible.map((pt, idx) => {
          const val = mode === 'profit' ? pt.netProfit : (pt.marginPercent ?? 0);
          const slotW = plotW / visible.length;
          const barW = Math.min(24, slotW * 0.6);
          const x = padL + idx * slotW + (slotW - barW) / 2;
          const yVal = padT + ((maxVal - val) / span) * plotH;
          const y = val >= 0 ? yVal : zeroY;
          const h = Math.max(2, Math.abs(zeroY - yVal));
          return (
            <g key={pt.key}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx="3"
                fill={val < 0 ? '#DC2626' : positiveStroke}
              />
              {(visible.length <= 7 || idx % 2 === 0 || idx === visible.length - 1) && (
                <text x={x + barW / 2} y={height - 10} textAnchor="middle" className="fill-slate-400 text-[10px]">
                  {pt.label}
                </text>
              )}
            </g>
          );
        })
      ) : (
        <>
          <polyline
            fill="none"
            stroke={positiveStroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={pointsStr}
          />
          {visible.map((pt, idx) => {
            const val = mode === 'profit' ? pt.netProfit : (pt.marginPercent ?? 0);
            const x =
              visible.length === 1 ? padL + plotW / 2 : padL + (idx / (visible.length - 1)) * plotW;
            const y = padT + ((maxVal - val) / span) * plotH;
            return (
              <g key={pt.key}>
                <circle
                  cx={x}
                  cy={y}
                  r="3.5"
                  fill={val < 0 ? '#DC2626' : positiveStroke}
                />
                {(visible.length <= 7 || idx % 2 === 0 || idx === visible.length - 1) && (
                  <text x={x} y={height - 10} textAnchor="middle" className="fill-slate-400 text-[10px]">
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })}
        </>
      )}
    </svg>
  );
}

export function InvoiceHighlightList({
  invoices,
  variant,
  onSelectInvoice,
}: {
  invoices: EnrichedInvoiceFinancial[];
  variant: 'top_profit' | 'loss';
  onSelectInvoice: (inv: EnrichedInvoiceFinancial) => void;
}) {
  if (invoices.length === 0) {
    return (
      <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-slate-200 p-5 text-center text-xs text-[#172A3A]/65">
        {variant === 'loss'
          ? 'Tidak ada Invoice yang mengalami kerugian pada periode terpilih.'
          : 'Belum ada Invoice Final dengan keuntungan tercatat pada periode terpilih.'}
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-100">
      {invoices.map((inv) => (
        <button
          key={inv.document.id}
          type="button"
          onClick={() => onSelectInvoice(inv)}
          className="w-full py-2.5 px-2 -mx-2 rounded-xl hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-3 text-left"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {variant === 'loss' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-[#991B1B] shrink-0" aria-hidden="true" />
              ) : (
                <TrendingUp className="w-3.5 h-3.5 text-[#12695E] shrink-0" aria-hidden="true" />
              )}
              <p className="text-xs font-semibold text-[#172A3A] truncate">
                {inv.document.letterNumber}
              </p>
            </div>
            <p className="text-[11px] text-[#172A3A]/70 truncate mt-0.5">
              {inv.document.clientName} · {formatIndonesianShortDate(inv.document.documentDate)}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p
              className={`text-xs font-bold tabular-nums ${
                inv.profit < 0 ? 'text-[#991B1B]' : 'text-[#0E6245]'
              }`}
            >
              {formatRupiah(inv.profit)}
            </p>
            <p className="text-[10px] text-[#172A3A]/60 tabular-nums">
              Margin {inv.marginPercent === null ? '—' : `${formatIndonesianPercent(inv.marginPercent)}%`}
            </p>
          </div>
        </button>
      ))}
    </div>
  );
}

export function PaymentSummaryWidget({
  summary,
  onSelectInvoice,
}: {
  summary: FinancialDashboardSummary;
  onSelectInvoice: (inv: EnrichedInvoiceFinancial) => void;
}) {
  const unpaid = useMemo(
    () =>
      summary.periodInvoices
        .filter((i) => i.paymentStatus === 'BELUM_DIBAYAR' || i.paymentStatus === 'DIBAYAR_SEBAGIAN')
        .slice(0, 4),
    [summary.periodInvoices],
  );

  const collectRate =
    summary.totalRevenue > 0
      ? Math.min(100, Math.round((summary.totalPaidReceived / summary.totalRevenue) * 100))
      : 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl bg-[#E6F6F0]/70 p-3">
          <p className="text-[#172A3A]/65 text-[11px]">Pembayaran Diterima</p>
          <p className="font-bold text-[#0E6245] tabular-nums mt-0.5">
            {formatRupiah(summary.totalPaidReceived)}
          </p>
        </div>
        <div className="rounded-xl bg-[#FEF5E7]/80 p-3">
          <p className="text-[#172A3A]/65 text-[11px]">Sisa Piutang</p>
          <p className="font-bold text-[#9A5B06] tabular-nums mt-0.5">
            {formatRupiah(summary.totalReceivables)}
          </p>
        </div>
        <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3">
          <p className="text-[#172A3A]/65 text-[11px]">Belum Lunas</p>
          <p className="font-bold text-[#172A3A] tabular-nums mt-0.5">
            {summary.unpaidInvoiceCount} Invoice
          </p>
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-[#172A3A]/75">
          <span>Rasio Penagihan Lunas</span>
          <span className="font-semibold tabular-nums">{collectRate}%</span>
        </div>
        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-[#12695E] rounded-full" style={{ width: `${collectRate}%` }} />
        </div>
      </div>

      {unpaid.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-semibold text-[#172A3A]/70">Piutang Terbuka</p>
          {unpaid.map((inv) => (
            <button
              key={inv.document.id}
              type="button"
              onClick={() => onSelectInvoice(inv)}
              className="w-full flex items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 px-2.5 py-1.5 text-xs text-left"
            >
              <div className="min-w-0">
                <span className="font-medium text-[#172A3A] truncate block">
                  {inv.document.letterNumber} — {inv.document.clientName}
                </span>
                <span className="text-[10px] text-[#9A5B06]">
                  {PAYMENT_STATUS_LABELS[inv.paymentStatus]}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0 text-[#12695E] font-semibold tabular-nums">
                <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{formatRupiah(inv.remainingReceivable)}</span>
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TargetProgressWidget({
  summary,
  settings,
}: {
  summary: FinancialDashboardSummary;
  settings: FinancialSettings;
}) {
  if (!settings.targetsEnabled) {
    return (
      <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-slate-200 p-4 text-xs text-[#172A3A]/70 flex items-center gap-2.5">
        <Target className="w-4 h-4 text-[#12695E] shrink-0" aria-hidden="true" />
        <span>
          Target keuangan bulanan belum diaktifkan. Aktifkan di halaman <strong>Pengaturan → Keuangan</strong> untuk memantau progres target omzet, laba, dan margin.
        </span>
      </div>
    );
  }

  const revPct =
    settings.monthlyRevenueTarget > 0
      ? Math.min(100, Math.round((summary.totalRevenue / settings.monthlyRevenueTarget) * 100))
      : 0;
  const profitPct =
    settings.monthlyProfitTarget > 0
      ? Math.min(100, Math.max(0, Math.round((summary.netProfit / settings.monthlyProfitTarget) * 100)))
      : 0;
  const currentMargin = summary.profitMarginPercent ?? 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 space-y-2">
        <div className="flex justify-between text-xs">
          <span className="font-medium text-[#172A3A]">Target Omzet</span>
          <span className="font-semibold text-[#12695E] tabular-nums">{revPct}%</span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
          <div className="h-full bg-[#12695E] rounded-full" style={{ width: `${revPct}%` }} />
        </div>
        <p className="text-[11px] text-[#172A3A]/70 tabular-nums">
          {formatRupiah(summary.totalRevenue)} / {formatRupiah(settings.monthlyRevenueTarget)}
        </p>
      </div>

      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 space-y-2">
        <div className="flex justify-between text-xs">
          <span className="font-medium text-[#172A3A]">Target Keuntungan Bersih</span>
          <span className="font-semibold text-[#0E6245] tabular-nums">{profitPct}%</span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
          <div className="h-full bg-[#0E6245] rounded-full" style={{ width: `${profitPct}%` }} />
        </div>
        <p className="text-[11px] text-[#172A3A]/70 tabular-nums">
          {formatRupiah(summary.netProfit)} / {formatRupiah(settings.monthlyProfitTarget)}
        </p>
      </div>

      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 space-y-2">
        <div className="flex justify-between text-xs">
          <span className="font-medium text-[#172A3A]">Target Profit Margin</span>
          <span className="font-semibold text-[#172A3A] tabular-nums">
            {summary.profitMarginPercent === null
              ? '—'
              : `${formatIndonesianPercent(currentMargin)}%`}
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full rounded-full ${
              currentMargin >= settings.profitMarginTargetPercent ? 'bg-[#0E6245]' : 'bg-[#D97706]'
            }`}
            style={{
              width: `${Math.min(
                100,
                settings.profitMarginTargetPercent > 0
                  ? Math.max(0, (currentMargin / settings.profitMarginTargetPercent) * 100)
                  : 0,
              )}%`,
            }}
          />
        </div>
        <p className="text-[11px] text-[#172A3A]/70 tabular-nums">
          Target minimal: {formatIndonesianPercent(settings.profitMarginTargetPercent)}%
        </p>
      </div>
    </div>
  );
}
