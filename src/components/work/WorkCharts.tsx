import React, { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import { useAppearance } from '../../contexts/AppearanceContext';
import { formatRupiah } from '../../shared/domain';
import type { WorkStatusColor } from '../../shared/types';
import {
  AdaptiveTimeSeriesChart,
  type AdaptiveChartDatum,
  type AdaptiveChartSeriesConfig,
} from '../charts/AdaptiveTimeSeriesChart';

const STATUS_HEX: Record<WorkStatusColor, string> = {
  slate: '#64748B',
  amber: '#D97706',
  blue: '#2563EB',
  purple: '#7C3AED',
  cyan: '#0891B2',
  teal: '#12695E',
  green: '#0E6245',
  gray: '#4B5563',
  red: '#991B1B',
};

export function WorkStatusDonutChart({
  data,
}: {
  data: Array<{ statusId: string; statusName: string; color: WorkStatusColor; count: number }>;
}) {
  const nonZero = data.filter((d) => d.count > 0);
  const total = nonZero.reduce((s, d) => s + d.count, 0);

  if (total === 0) {
    return (
      <div
        className="h-44 rounded-xl border border-dashed flex flex-col items-center justify-center gap-2 px-4 text-center"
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
        <p className="text-xs font-medium">Belum ada data pada periode ini.</p>
      </div>
    );
  }

  let acc = 0;
  const segments = nonZero.map((d) => {
    const startPct = (acc / total) * 100;
    acc += d.count;
    const endPct = (acc / total) * 100;
    return `${STATUS_HEX[d.color] || '#64748B'} ${startPct.toFixed(2)}% ${endPct.toFixed(2)}%`;
  });

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-36 h-36 shrink-0">
        <div
          className="w-full h-full rounded-full"
          style={{ background: `conic-gradient(${segments.join(', ')})` }}
          role="img"
          aria-label={`Distribusi ${total} pekerjaan`}
        />
        <div
          className="absolute inset-5 rounded-full flex flex-col items-center justify-center shadow-inner"
          style={{ backgroundColor: 'var(--color-surface)' }}
        >
          <span
            className="text-xl font-bold tabular-nums"
            style={{ color: 'var(--color-text-primary)' }}
          >
            {total}
          </span>
          <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
            Pekerjaan
          </span>
        </div>
      </div>

      <div className="flex-1 min-w-0 w-full space-y-1.5">
        {nonZero.map((d) => {
          const pct = Math.round((d.count / total) * 100);
          return (
            <div key={d.statusId} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: STATUS_HEX[d.color] || '#64748B' }}
                />
                <span className="truncate" style={{ color: 'var(--color-text-primary)' }}>
                  {d.statusName}
                </span>
              </div>
              <span
                className="font-semibold tabular-nums shrink-0"
                style={{ color: 'var(--color-text-primary)' }}
              >
                {d.count} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WorkMonthlyTrendChart({
  data,
  chartType = 'line',
}: {
  data: Array<{ monthKey: string; label: string; incomingCount: number; completedCount: number }>;
  chartType?: 'bar' | 'line' | 'donut' | 'progress' | 'table';
}) {
  const { tokens } = useAppearance();
  const cIncoming = tokens.chartColors[0] || '#12695E';
  const cCompleted = tokens.chartColors[1] || '#2563EB';

  const hasData = useMemo(
    () => data.some((d) => d.incomingCount > 0 || d.completedCount > 0),
    [data],
  );

  const totalIncoming = useMemo(
    () => data.reduce((s, d) => s + d.incomingCount, 0),
    [data],
  );
  const totalCompleted = useMemo(
    () => data.reduce((s, d) => s + d.completedCount, 0),
    [data],
  );

  const chartData = useMemo<AdaptiveChartDatum[]>(
    () =>
      data.map((d) => ({
        key: d.monthKey,
        fallbackLabel: d.label,
        values: {
          incomingCount: d.incomingCount,
          completedCount: d.completedCount,
        },
      })),
    [data],
  );

  const seriesConfig = useMemo<AdaptiveChartSeriesConfig[]>(
    () => [
      {
        key: 'incomingCount',
        label: 'Pekerjaan Masuk',
        color: cIncoming,
        formatTooltipValue: (v) => `${v} pekerjaan`,
      },
      {
        key: 'completedCount',
        label: 'Pekerjaan Selesai',
        color: cCompleted,
        formatTooltipValue: (v) => `${v} pekerjaan`,
      },
    ],
    [cIncoming, cCompleted],
  );

  const headerSlot = (
    <div
      className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
      style={{ color: 'var(--color-text-secondary)' }}
    >
      <div className="flex flex-wrap items-center gap-3.5">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: cIncoming }}
          />
          Masuk ({totalIncoming})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: cCompleted }}
          />
          Selesai ({totalCompleted})
        </span>
      </div>
    </div>
  );

  return (
    <AdaptiveTimeSeriesChart
      data={chartData}
      series={seriesConfig}
      granularity="monthly"
      unit="count"
      chartType={chartType === 'bar' ? 'bar' : 'line'}
      hasData={hasData}
      emptyMessage="Belum ada data pada periode ini."
      ariaLabel="Grafik tren pekerjaan masuk dan selesai bulanan"
      headerSlot={headerSlot}
      compact
    />
  );
}

export function WorkHorizontalBarList({
  rows,
  valueFormatter = (v: number) => `${v}`,
  barColorClass = 'bg-[#12695E]',
}: {
  rows: Array<{ id: string; label: string; value: number; subtitle?: string }>;
  valueFormatter?: (v: number) => string;
  barColorClass?: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-[#172A3A]/55">
        Belum ada data untuk kategori ini.
      </p>
    );
  }
  const maxVal = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.id} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#172A3A] truncate">{r.label}</span>
            <span className="font-semibold text-[#172A3A] tabular-nums shrink-0">
              {valueFormatter(r.value)}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full ${barColorClass}`}
              style={{ width: `${Math.max(4, Math.round((r.value / maxVal) * 100))}%` }}
            />
          </div>
          {r.subtitle && (
            <p className="text-[11px] text-[#172A3A]/60 tabular-nums">{r.subtitle}</p>
          )}
        </div>
      ))}
    </div>
  );
}

export function formatValueByServiceRow(value: number): string {
  return formatRupiah(value);
}
