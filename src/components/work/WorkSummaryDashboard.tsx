import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Filter,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { formatIndonesianShortDate, formatRupiah } from '../../shared/domain';
import { formatIndonesianPercent } from '../../shared/financialDomain';
import type {
  EnrichedWorkItem,
  FinancialPeriodPreset,
  WorkDataBundle,
  WorkDashboardFilterState,
  WorkDashboardWidgetConfig,
  WorkPriority,
} from '../../shared/types';
import {
  WORK_PRIORITY_LABELS,
  type WorkDashboardComputed,
} from '../../shared/workDomain';
import { WorkBudgetBar, WorkDeadlineBadge, WorkStatusBadge } from './WorkBadges';
import {
  WorkHorizontalBarList,
  WorkMonthlyTrendChart,
  WorkStatusDonutChart,
  formatValueByServiceRow,
} from './WorkCharts';

interface WorkSummaryDashboardProps {
  bundle: WorkDataBundle;
  computed: WorkDashboardComputed;
  filters: WorkDashboardFilterState;
  onChangeFilters: React.Dispatch<React.SetStateAction<WorkDashboardFilterState>>;
  onOpenWork: (workId: string) => void;
  onOpenCustomize: () => void;
}

const SIZE_COL_SPAN: Record<WorkDashboardWidgetConfig['size'], string> = {
  small: 'lg:col-span-4',
  medium: 'lg:col-span-6',
  large: 'lg:col-span-8',
  full: 'lg:col-span-12',
};

export function WorkSummaryDashboard({
  bundle,
  computed,
  filters,
  onChangeFilters,
  onOpenWork,
  onOpenCustomize,
}: WorkSummaryDashboardProps) {
  const [showAnalyticsSection, setShowAnalyticsSection] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const visibleKpis = bundle.dashboardSettings.visibleKpis
    .map((id) => computed.kpis[id])
    .filter(Boolean);

  const activeWidgets = [...bundle.dashboardSettings.widgets]
    .filter((w) => w.visible)
    .sort((a, b) => a.order - b.order);

  const resetFilters = () => {
    onChangeFilters({
      periodPreset: bundle.dashboardSettings.defaultPeriod || 'THIS_MONTH',
      customStart: '',
      customEnd: '',
      categoryId: 'ALL',
      statusId: 'ALL',
      priority: 'ALL',
      assigneeId: 'ALL',
      clientSearch: '',
    });
  };

  const renderWidgetBody = (w: WorkDashboardWidgetConfig) => {
    switch (w.kind) {
      case 'trend_received_completed':
        return (
          <WorkMonthlyTrendChart
            data={computed.analytics.monthlyIncomingAndCompleted}
            chartType={w.chartType}
          />
        );

      case 'distribution_status':
        return <WorkStatusDonutChart data={computed.statusDistribution} />;

      case 'distribution_service':
        return (
          <WorkHorizontalBarList
            rows={computed.analytics.topServicesByCount.slice(0, 7).map((s) => ({
              id: s.categoryId,
              label: s.categoryName,
              value: s.count,
              subtitle:
                s.avgDurationDays !== null
                  ? `Rata-rata selesai: ${s.avgDurationDays.toFixed(1)} hari`
                  : undefined,
            }))}
            valueFormatter={(v) => `${v} pek.`}
          />
        );

      case 'works_by_priority':
        return (
          <WorkHorizontalBarList
            rows={computed.priorityDistribution.map((p) => ({
              id: p.priority,
              label: p.label,
              value: p.count,
            }))}
            valueFormatter={(v) => `${v} aktif`}
            barColorClass="bg-amber-500"
          />
        );

      case 'nearest_deadlines':
        return computed.nearestDeadlines.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#172A3A]/55">
            Tidak ada pekerjaan aktif dengan target deadline.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {computed.nearestDeadlines.map((e) => (
              <button
                key={e.work.id}
                type="button"
                onClick={() => onOpenWork(e.work.id)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-lg px-2 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#172A3A] truncate">
                    {e.work.workNumber} · {e.work.workName}
                  </p>
                  <p className="text-[11px] text-[#172A3A]/65 truncate">
                    {e.work.clientSnapshot.name} · Target {formatIndonesianShortDate(e.work.targetDate)}
                  </p>
                </div>
                <WorkDeadlineBadge
                  classification={e.deadlineStatus}
                  daysToDeadline={e.daysToDeadline}
                />
              </button>
            ))}
          </div>
        );

      case 'overdue_list':
        return computed.overdueWorks.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#0E6245]">
            Tidak ada pekerjaan aktif yang melewati deadline.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {computed.overdueWorks.slice(0, 6).map((e) => (
              <button
                key={e.work.id}
                type="button"
                onClick={() => onOpenWork(e.work.id)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-red-50/40 rounded-lg px-2 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#991B1B] truncate">
                    {e.work.workNumber} · {e.work.workName}
                  </p>
                  <p className="text-[11px] text-[#172A3A]/65 truncate">
                    {e.work.clientSnapshot.name} · PIC: {e.assignee?.name || 'Belum Ditentukan'}
                  </p>
                </div>
                <WorkDeadlineBadge
                  classification={e.deadlineStatus}
                  daysToDeadline={e.daysToDeadline}
                />
              </button>
            ))}
          </div>
        );

      case 'avg_completion_duration':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3">
                <p className="text-[11px] text-[#172A3A]/60">Rata-rata Penyelesaian</p>
                <p className="text-lg font-bold text-[#172A3A] tabular-nums mt-0.5">
                  {computed.analytics.avgCompletionDays === null
                    ? '—'
                    : `${computed.analytics.avgCompletionDays.toFixed(1)} hari`}
                </p>
              </div>
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3">
                <p className="text-[11px] text-[#172A3A]/60">Median Durasi</p>
                <p className="text-lg font-bold text-[#172A3A] tabular-nums mt-0.5">
                  {computed.analytics.medianCompletionDays === null
                    ? '—'
                    : `${computed.analytics.medianCompletionDays.toFixed(1)} hari`}
                </p>
              </div>
            </div>
            <WorkHorizontalBarList
              rows={computed.analytics.avgDurationPerStatus.map((s) => ({
                id: s.statusName,
                label: s.statusName,
                value: Number(s.avgDays.toFixed(1)),
                subtitle: `${s.sampleCount} histori perpindahan`,
              }))}
              valueFormatter={(v) => `${v} hari`}
              barColorClass="bg-blue-600"
            />
          </div>
        );

      case 'on_time_completion_rate': {
        const rate = computed.analytics.onTimeRatePercent;
        return (
          <div className="space-y-3 py-2">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-2xl font-bold text-[#12695E] tabular-nums">
                  {rate === null ? '—' : formatIndonesianPercent(rate)}
                </p>
                <p className="text-xs text-[#172A3A]/65 mt-0.5 tabular-nums">
                  {computed.analytics.onTimeCompletedCount} dari{' '}
                  {computed.analytics.completedWithDeadlineCount} pekerjaan selesai tepat waktu
                </p>
              </div>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#12695E] rounded-full transition-all"
                style={{ width: `${rate !== null ? Math.min(100, Math.round(rate)) : 0}%` }}
              />
            </div>
          </div>
        );
      }

      case 'works_by_pic':
        return (
          <WorkHorizontalBarList
            rows={computed.analytics.picDistribution.map((p) => ({
              id: p.assigneeId,
              label: p.assigneeName,
              value: p.activeCount,
              subtitle: `Selesai: ${p.completedCount} · Terlambat: ${p.overdueCount}`,
            }))}
            valueFormatter={(v) => `${v} aktif`}
          />
        );

      case 'highest_progress':
        return computed.highestProgressWorks.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#172A3A]/55">
            Belum ada pekerjaan aktif.
          </p>
        ) : (
          <div className="space-y-2.5">
            {computed.highestProgressWorks.map((e) => (
              <button
                key={e.work.id}
                type="button"
                onClick={() => onOpenWork(e.work.id)}
                className="w-full text-left rounded-xl border border-slate-100 p-2.5 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#172A3A] truncate">
                    {e.work.workNumber} · {e.work.workName}
                  </span>
                  <span className="font-bold text-[#12695E] tabular-nums shrink-0">
                    {e.progressPercent}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 mt-1.5 overflow-hidden">
                  <div
                    className="h-full bg-[#12695E]"
                    style={{ width: `${e.progressPercent}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        );

      case 'stale_works':
        return computed.staleWorks.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#0E6245]">
            Semua pekerjaan aktif terpantau diperbarui secara berkala.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {computed.staleWorks.slice(0, 6).map((e) => (
              <button
                key={e.work.id}
                type="button"
                onClick={() => onOpenWork(e.work.id)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-lg px-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#172A3A] truncate">
                    {e.work.workNumber} · {e.work.workName}
                  </p>
                  <p className="text-[11px] text-[#172A3A]/65 truncate">
                    Update terakhir: {formatIndonesianShortDate(e.work.updatedAt.slice(0, 10))}
                  </p>
                </div>
                <WorkStatusBadge status={e.status} />
              </button>
            ))}
          </div>
        );

      case 'incomplete_documents':
        return computed.incompleteDocWorks.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#0E6245]">
            Seluruh berkas persyaratan pekerjaan aktif telah terverifikasi.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {computed.incompleteDocWorks.slice(0, 6).map((e) => (
              <button
                key={e.work.id}
                type="button"
                onClick={() => onOpenWork(e.work.id)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-lg px-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#172A3A] truncate">
                    {e.work.workNumber} · {e.work.workName}
                  </p>
                  <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                    Dokumen: {e.docVerifiedCount}/{e.docTotalCount} terverifikasi · Checklist wajib tersisa: {e.requiredIncompleteCount}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium shrink-0">
                  Perlu Berkas
                </span>
              </button>
            ))}
          </div>
        );

      case 'value_by_service':
        return (
          <WorkHorizontalBarList
            rows={computed.valueByService.slice(0, 6).map((v) => ({
              id: v.categoryId,
              label: v.categoryName,
              value: v.totalValue,
              subtitle: `${v.count} pekerjaan · Invoice Final: ${formatRupiah(v.totalInvoiced)}`,
            }))}
            valueFormatter={formatValueByServiceRow}
          />
        );

      case 'budget_vs_actual':
        return computed.budgetSummaryRows.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#172A3A]/55">
            Belum ada pekerjaan dengan anggaran atau realisasi biaya modal.
          </p>
        ) : (
          <div className="space-y-3">
            {computed.budgetSummaryRows.slice(0, 5).map((b) => (
              <button
                key={b.workId}
                type="button"
                onClick={() => onOpenWork(b.workId)}
                className="w-full text-left rounded-xl border border-slate-100 p-3 hover:bg-slate-50 transition-colors"
              >
                <p className="text-xs font-semibold text-[#172A3A] truncate mb-1.5">
                  {b.workNumber} · {b.workName}
                </p>
                <WorkBudgetBar
                  summary={{
                    estimatedModalCost: b.estimatedCost,
                    totalActualModalCost: b.actualCost,
                    budgetUtilizationPercent: b.utilizationPercent,
                    budgetStatus: b.budgetStatus,
                  }}
                />
              </button>
            ))}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#172A3A]">
              Filter Operasional &amp; Periode ({computed.rangeLabel})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-[#172A3A]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{mobileFiltersOpen ? 'Tutup Filter' : 'Filter Rinci'}</span>
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#172A3A]/75 hover:bg-slate-100"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Always-visible search + period on mobile, full grid on lg */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filters.clientSearch}
              onChange={(e) =>
                onChangeFilters((f) => ({ ...f, clientSearch: e.target.value }))
              }
              placeholder="Cari no. pekerjaan, nama pekerjaan, atau klien..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
            />
          </div>

          <select
            aria-label="Filter periode"
            value={filters.periodPreset}
            onChange={(e) =>
              onChangeFilters((f) => ({
                ...f,
                periodPreset: e.target.value as FinancialPeriodPreset,
              }))
            }
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="THIS_MONTH">Bulan Ini</option>
            <option value="LAST_30_DAYS">30 Hari Terakhir</option>
            <option value="THIS_QUARTER">Kuartal Ini</option>
            <option value="THIS_YEAR">Tahun Ini</option>
            <option value="ALL_TIME">Semua Periode</option>
            <option value="CUSTOM">Rentang Kustom</option>
          </select>

          <div className={`${mobileFiltersOpen ? 'contents' : 'hidden lg:contents'}`}>
            <select
              aria-label="Filter status pekerjaan"
              value={filters.statusId}
              onChange={(e) => onChangeFilters((f) => ({ ...f, statusId: e.target.value }))}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">Semua Status</option>
              {bundle.statuses
                .filter((s) => s.isActive)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>

            <select
              aria-label="Filter jenis layanan"
              value={filters.categoryId}
              onChange={(e) => onChangeFilters((f) => ({ ...f, categoryId: e.target.value }))}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">Semua Jenis Layanan</option>
              {bundle.categories
                .filter((c) => c.isActive)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>

            <select
              aria-label="Filter prioritas dan PIC"
              value={`${filters.priority}|${filters.assigneeId}`}
              onChange={(e) => {
                const [prio, pic] = e.target.value.split('|');
                onChangeFilters((f) => ({
                  ...f,
                  priority: prio as 'ALL' | WorkPriority,
                  assigneeId: pic || 'ALL',
                }));
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL|ALL">Semua Prioritas &amp; PIC</option>
              <optgroup label="Prioritas">
                {(['URGENT', 'HIGH', 'NORMAL', 'LOW'] as WorkPriority[]).map((p) => (
                  <option key={p} value={`${p}|ALL`}>
                    Prioritas: {WORK_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="PIC / Penanggung Jawab">
                {bundle.assignees
                  .filter((a) => a.isActive)
                  .map((a) => (
                    <option key={a.id} value={`ALL|${a.id}`}>
                      PIC: {a.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </div>
        </div>

        {filters.periodPreset === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label className="text-xs text-[#172A3A]/75 flex items-center gap-1.5">
              <span>Dari:</span>
              <input
                type="date"
                value={filters.customStart}
                onChange={(e) => onChangeFilters((f) => ({ ...f, customStart: e.target.value }))}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
              />
            </label>
            <label className="text-xs text-[#172A3A]/75 flex items-center gap-1.5">
              <span>Sampai:</span>
              <input
                type="date"
                value={filters.customEnd}
                onChange={(e) => onChangeFilters((f) => ({ ...f, customEnd: e.target.value }))}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
              />
            </label>
          </div>
        )}
      </div>

      {/* Customizable KPI Cards */}
      {visibleKpis.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {visibleKpis.map((kpi) => {
            const isOverdueAlert = kpi.id === 'overdue_works' && (kpi.value ?? 0) > 0;
            return (
              <div
                key={kpi.id}
                className={`rounded-2xl border p-4 bg-white ${
                  isOverdueAlert ? 'border-red-200 bg-red-50/40' : 'border-slate-200/90'
                }`}
              >
                <p className="text-[11px] font-medium text-[#172A3A]/65 truncate">{kpi.label}</p>
                <p
                  className={`text-xl font-bold mt-1 tabular-nums ${
                    isOverdueAlert ? 'text-[#991B1B]' : 'text-[#172A3A]'
                  }`}
                >
                  {kpi.formatted}
                </p>
                <p className="text-[11px] text-[#172A3A]/55 mt-0.5 truncate">{kpi.subtitle}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Customizable Widgets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {activeWidgets.map((w) => (
          <div
            key={w.id}
            className={`rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 flex flex-col ${SIZE_COL_SPAN[w.size]}`}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-[#172A3A]">{w.title}</h3>
              {w.kind === 'overdue_list' && computed.overdueWorks.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#991B1B]">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  {computed.overdueWorks.length}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0">{renderWidgetBody(w)}</div>
          </div>
        ))}
      </div>

      {/* Expandable Work Performance Analytics (Section 27) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAnalyticsSection((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 bg-[#F8FAFC] hover:bg-slate-100/70 transition-colors text-left"
        >
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-4.5 h-4.5 text-[#12695E]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#172A3A]">
                Analisis Performa Kerja &amp; Produktivitas
              </p>
              <p className="text-xs text-[#172A3A]/65">
                Layanan tersering, layanan paling menguntungkan, beban PIC, durasi tahapan, dan akar kendala.
              </p>
            </div>
          </div>
          {showAnalyticsSection ? (
            <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
          )}
        </button>

        {showAnalyticsSection && (
          <div className="p-5 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[#172A3A]/70">
                Layanan Paling Menguntungkan (Berbasis Invoice Final)
              </h4>
              <WorkHorizontalBarList
                rows={computed.analytics.topServicesByProfit.slice(0, 6).map((s) => ({
                  id: s.categoryId,
                  label: s.categoryName,
                  value: Math.max(0, s.actualProfit),
                  subtitle: `Omzet Invoice: ${formatRupiah(s.totalRevenue)} · Modal: ${formatRupiah(s.actualModalCost)}`,
                }))}
                valueFormatter={formatRupiah}
              />
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[#172A3A]/70">
                Penyebab Kendala / Hambatan Terbanyak
              </h4>
              <WorkHorizontalBarList
                rows={computed.analytics.blockerCauses.slice(0, 6).map((b) => ({
                  id: b.cause,
                  label: b.cause,
                  value: b.count,
                  subtitle: `${b.openCount} masih terbuka`,
                }))}
                valueFormatter={(v) => `${v} kasus`}
                barColorClass="bg-[#991B1B]"
              />
            </div>
          </div>
        )}
      </div>

      {activeWidgets.length === 0 && visibleKpis.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-[#172A3A]">Semua KPI dan widget disembunyikan</p>
          <button
            type="button"
            onClick={onOpenCustomize}
            className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium"
          >
            Atur Tampilan Dashboard
          </button>
        </div>
      )}
    </div>
  );
}
