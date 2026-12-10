import React from 'react';
import { formatRupiah } from '../../shared/domain';
import type { WorkStatusColor } from '../../shared/types';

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
      <div className="h-44 flex items-center justify-center text-xs text-[#172A3A]/55">
        Belum ada pekerjaan untuk ditampilkan pada grafik.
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
        <div className="absolute inset-5 rounded-full bg-white flex flex-col items-center justify-center shadow-inner">
          <span className="text-xl font-bold text-[#172A3A] tabular-nums">{total}</span>
          <span className="text-[10px] text-[#172A3A]/60">Pekerjaan</span>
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
                <span className="text-[#172A3A] truncate">{d.statusName}</span>
              </div>
              <span className="font-semibold text-[#172A3A] tabular-nums shrink-0">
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
  if (data.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-[#172A3A]/55">
        Belum ada histori tren bulanan.
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.incomingCount, d.completedCount]),
  );

  if (chartType === 'bar') {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-4 text-[11px] text-[#172A3A]/75">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#12695E]" /> Pekerjaan Masuk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" /> Pekerjaan Selesai
          </span>
        </div>
        <div className="grid grid-cols-6 gap-2 items-end h-40 pt-2">
          {data.map((d) => (
            <div key={d.monthKey} className="flex flex-col items-center gap-1.5 h-full justify-end">
              <div className="w-full flex items-end justify-center gap-1 flex-1">
                <div
                  title={`${d.label}: ${d.incomingCount} masuk`}
                  className="w-3.5 rounded-t bg-[#12695E] transition-all"
                  style={{ height: `${Math.max(4, Math.round((d.incomingCount / maxVal) * 100))}%` }}
                />
                <div
                  title={`${d.label}: ${d.completedCount} selesai`}
                  className="w-3.5 rounded-t bg-[#2563EB] transition-all"
                  style={{ height: `${Math.max(4, Math.round((d.completedCount / maxVal) * 100))}%` }}
                />
              </div>
              <span className="text-[10px] text-[#172A3A]/70 tabular-nums text-center">
                {d.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const w = 520;
  const h = 150;
  const padX = 28;
  const padY = 18;
  const stepX = data.length > 1 ? (w - padX * 2) / (data.length - 1) : 0;

  const toY = (val: number) => h - padY - (val / maxVal) * (h - padY * 2);

  const incomingPts = data
    .map((d, i) => `${padX + i * stepX},${toY(d.incomingCount).toFixed(1)}`)
    .join(' ');
  const completedPts = data
    .map((d, i) => `${padX + i * stepX},${toY(d.completedCount).toFixed(1)}`)
    .join(' ');

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#172A3A]/75">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#12695E]" /> Masuk ({data.reduce((s, d) => s + d.incomingCount, 0)})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" /> Selesai ({data.reduce((s, d) => s + d.completedCount, 0)})
          </span>
        </div>
        <span className="text-[10px] text-[#172A3A]/55">6 Bulan Terakhir</span>
      </div>

      <svg viewBox={`0 0 ${w} ${h + 20}`} className="w-full h-44 overflow-visible">
        {[0, 0.5, 1].map((frac) => {
          const gy = h - padY - frac * (h - padY * 2);
          return (
            <line
              key={frac}
              x1={padX}
              x2={w - padX}
              y1={gy}
              y2={gy}
              stroke="#E2E8F0"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          );
        })}

        <polyline fill="none" stroke="#12695E" strokeWidth="2.5" points={incomingPts} />
        <polyline fill="none" stroke="#2563EB" strokeWidth="2.5" points={completedPts} />

        {data.map((d, i) => {
          const cx = padX + i * stepX;
          const cyIn = toY(d.incomingCount);
          const cyOut = toY(d.completedCount);
          return (
            <g key={d.monthKey}>
              <circle cx={cx} cy={cyIn} r="4" fill="#12695E">
                <title>{`${d.label}: ${d.incomingCount} pekerjaan masuk`}</title>
              </circle>
              <circle cx={cx} cy={cyOut} r="4" fill="#2563EB">
                <title>{`${d.label}: ${d.completedCount} pekerjaan selesai`}</title>
              </circle>
              <text
                x={cx}
                y={h + 10}
                textAnchor="middle"
                fontSize="10"
                fill="#475569"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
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
