import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useAppearance } from '../contexts/AppearanceContext';
import { formatCompactRupiahAxis } from '../shared/chartAxisDomain';
import { formatIndonesianShortDate, formatRupiah } from '../shared/domain';
import {
  formatIndonesianPercent,
  PAYMENT_STATUS_LABELS,
  type FinancialDateRange,
} from '../shared/financialDomain';
import type {
  CategoryBreakdownItem,
  ChartGranularity,
  DashboardWidgetChartType,
  EnrichedInvoiceFinancial,
  FinancialDashboardSummary,
  FinancialSettings,
  FinancialTrendPoint,
} from '../shared/types';
import {
  AdaptiveTimeSeriesChart,
  type AdaptiveChartDatum,
  type AdaptiveChartSeriesConfig,
} from './charts/AdaptiveTimeSeriesChart';

const EXTRA_PALETTE = [
  '#0E9F6E',
  '#D97706',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
];

export function FinancialTrendChart({
  series,
  granularity,
  onChangeGranularity,
  chartType,
  dateRange,
  hasData,
}: {
  series: FinancialTrendPoint[];
  granularity: ChartGranularity;
  onChangeGranularity: (g: ChartGranularity) => void;
  chartType: DashboardWidgetChartType;
  dateRange?: FinancialDateRange;
  hasData?: boolean;
}) {
  const { tokens, resolvedMode } = useAppearance();
  const isDark = resolvedMode === 'dark';
  const cRevenue = tokens.chartColors[1];
  const cModal = '#D97706';
  const cExpense = isDark ? '#94A3B8' : '#64748B';
  const cProfit = tokens.chartColors[0];
  const cLoss = '#DC2626';

  const resolvedHasData = useMemo(() => {
    if (typeof hasData === 'boolean') return hasData;
    return series.some(
      (pt) =>
        pt.invoiceCount > 0 ||
        pt.revenue !== 0 ||
        pt.modalCost !== 0 ||
        pt.generalExpense !== 0 ||
        pt.netProfit !== 0,
    );
  }, [hasData, series]);

  const chartData = useMemo<AdaptiveChartDatum[]>(
    () =>
      series.map((pt) => ({
        key: pt.key,
        fallbackLabel: pt.label,
        values: {
          revenue: pt.revenue,
          modalCost: pt.modalCost,
          generalExpense: pt.generalExpense,
          netProfit: pt.netProfit,
        },
      })),
    [series],
  );

  const seriesConfig = useMemo<AdaptiveChartSeriesConfig[]>(
    () => [
      {
        key: 'revenue',
        label: 'Omzet',
        color: cRevenue,
        formatTooltipValue: (v) => formatRupiah(v),
      },
      {
        key: 'modalCost',
        label: 'Biaya Modal',
        color: cModal,
        formatTooltipValue: (v) => formatRupiah(v),
      },
      {
        key: 'generalExpense',
        label: 'Operasional',
        color: cExpense,
        formatTooltipValue: (v) => formatRupiah(v),
      },
      {
        key: 'netProfit',
        label: 'Keuntungan Bersih',
        color: cProfit,
        negativeColor: cLoss,
        formatTooltipValue: (v) => formatRupiah(v),
      },
    ],
    [cRevenue, cModal, cExpense, cProfit],
  );

  const headerSlot = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
        style={{ color: 'var(--color-text-secondary)' }}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: cRevenue }} />
          Omzet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: cModal }} />
          Biaya Modal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: cExpense }} />
          Operasional
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: cProfit }} />
          Laba Bersih
        </span>
      </div>

      <div
        className="inline-flex p-0.5 rounded-lg"
        style={{ backgroundColor: 'var(--color-surface-subtle)' }}
      >
        {(
          [
            { id: 'daily', label: 'Harian' },
            { id: 'weekly', label: 'Mingguan' },
            { id: 'monthly', label: 'Bulanan' },
            { id: 'yearly', label: 'Tahunan' },
          ] as const
        ).map((g) => {
          const isActive = granularity === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => onChangeGranularity(g.id)}
              className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                isActive ? 'shadow-xs' : 'hover:opacity-90'
              }`}
              style={{
                backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
                color: isActive ? 'var(--color-text-primary)' : 'var(--color-text-muted)',
              }}
            >
              {g.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <AdaptiveTimeSeriesChart
      data={chartData}
      series={seriesConfig}
      granularity={granularity}
      unit="currency"
      chartType={chartType === 'line' ? 'line' : 'bar'}
      hasData={resolvedHasData}
      emptyMessage="Belum ada data pada periode ini."
      periodRange={dateRange}
      ariaLabel="Grafik tren keuangan"
      headerSlot={headerSlot}
    />
  );
}

export function DonutCategoryChart({
  items,
  emptyText = 'Belum ada data pada periode ini.',
  chartType = 'donut',
}: {
  items: CategoryBreakdownItem[];
  emptyText?: string;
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
      <div
        className="h-[180px] rounded-xl border border-dashed flex flex-col items-center justify-center gap-2 p-4 text-center"
        style={{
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
        <p className="text-xs font-medium">{emptyText}</p>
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
    <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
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
                onClick={() => setActiveIdx((prev) => (prev === idx ? null : idx))}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
          <span
            className="text-[10px] truncate max-w-[84px]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {activeIdx !== null ? topItems[activeIdx].categoryName : 'Total'}
          </span>
          <span
            className="text-xs font-bold tabular-nums"
            style={{ color: 'var(--color-text-primary)' }}
          >
            {formatCompactRupiahAxis(activeIdx !== null ? topItems[activeIdx].amount : total)}
          </span>
        </div>
      </div>

      <ul className="flex-1 w-full space-y-1.5 text-xs">
        {topItems.map((item, idx) => (
          <li
            key={item.categoryName}
            onMouseEnter={() => setActiveIdx(idx)}
            onMouseLeave={() => setActiveIdx(null)}
            onClick={() => setActiveIdx((prev) => (prev === idx ? null : idx))}
            className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 transition-colors cursor-pointer"
            style={{
              backgroundColor: activeIdx === idx ? 'var(--color-surface-subtle)' : 'transparent',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: chartPalette[idx % chartPalette.length] }}
              />
              <span className="truncate" style={{ color: 'var(--color-text-primary)' }}>
                {item.categoryName}
              </span>
            </div>
            <span
              className="font-medium tabular-nums shrink-0"
              style={{ color: 'var(--color-text-secondary)' }}
            >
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
  granularity = 'daily',
  dateRange,
  hasData,
}: {
  series: FinancialTrendPoint[];
  mode: 'profit' | 'margin' | 'revenue' | 'expense';
  chartType?: DashboardWidgetChartType;
  granularity?: ChartGranularity;
  dateRange?: FinancialDateRange;
  hasData?: boolean;
}) {
  const { tokens, resolvedMode } = useAppearance();
  const isDark = resolvedMode === 'dark';

  const resolvedHasData = useMemo(() => {
    if (typeof hasData === 'boolean') return hasData;
    if (mode === 'margin') {
      return series.some((pt) => pt.invoiceCount > 0 || pt.revenue > 0 || pt.marginPercent !== null);
    }
    if (mode === 'revenue') {
      return series.some((pt) => pt.invoiceCount > 0 || pt.revenue !== 0);
    }
    if (mode === 'expense') {
      return series.some((pt) => pt.modalCost !== 0 || pt.generalExpense !== 0);
    }
    return series.some(
      (pt) =>
        pt.invoiceCount > 0 ||
        pt.revenue !== 0 ||
        pt.modalCost !== 0 ||
        pt.generalExpense !== 0 ||
        pt.netProfit !== 0,
    );
  }, [hasData, mode, series]);

  const metricMeta = useMemo(() => {
    if (mode === 'margin') {
      return {
        label: 'Profit Margin',
        color: tokens.chartColors[2] || tokens.chartColors[0],
        negativeColor: '#DC2626',
        unit: 'percent' as const,
        ariaLabel: 'Grafik tren profit margin',
        formatTooltipValue: (v: number) => `${formatIndonesianPercent(v)}%`,
      };
    }
    if (mode === 'revenue') {
      return {
        label: 'Omzet',
        color: tokens.chartColors[1] || tokens.chartColors[0],
        negativeColor: undefined,
        unit: 'currency' as const,
        ariaLabel: 'Grafik tren omzet',
        formatTooltipValue: (v: number) => formatRupiah(v),
      };
    }
    if (mode === 'expense') {
      return {
        label: 'Pengeluaran',
        color: isDark ? '#F59E0B' : '#D97706',
        negativeColor: undefined,
        unit: 'currency' as const,
        ariaLabel: 'Grafik tren pengeluaran',
        formatTooltipValue: (v: number) => formatRupiah(v),
      };
    }
    return {
      label: 'Keuntungan Bersih',
      color: tokens.chartColors[0],
      negativeColor: '#DC2626',
      unit: 'currency' as const,
      ariaLabel: 'Grafik tren keuntungan bersih',
      formatTooltipValue: (v: number) => formatRupiah(v),
    };
  }, [mode, tokens.chartColors, isDark]);

  const chartData = useMemo<AdaptiveChartDatum[]>(
    () =>
      series.map((pt) => {
        let val = 0;
        if (mode === 'margin') val = pt.marginPercent ?? 0;
        else if (mode === 'revenue') val = pt.revenue;
        else if (mode === 'expense') val = pt.modalCost + pt.generalExpense;
        else val = pt.netProfit;

        return {
          key: pt.key,
          fallbackLabel: pt.label,
          values: { metric: val },
        };
      }),
    [series, mode],
  );

  const seriesConfig = useMemo<AdaptiveChartSeriesConfig[]>(
    () => [
      {
        key: 'metric',
        label: metricMeta.label,
        color: metricMeta.color,
        negativeColor: metricMeta.negativeColor,
        formatTooltipValue: metricMeta.formatTooltipValue,
      },
    ],
    [metricMeta],
  );

  return (
    <AdaptiveTimeSeriesChart
      data={chartData}
      series={seriesConfig}
      granularity={granularity}
      unit={metricMeta.unit}
      chartType={chartType === 'bar' ? 'bar' : 'line'}
      hasData={resolvedHasData}
      emptyMessage="Belum ada data pada periode ini."
      periodRange={dateRange}
      ariaLabel={metricMeta.ariaLabel}
      showAreaFill
      compact
    />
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
