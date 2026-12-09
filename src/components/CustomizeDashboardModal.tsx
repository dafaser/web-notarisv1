import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  ALL_KPI_DEFINITIONS,
  buildPresetDashboardSettings,
  getDefaultDashboardSettings,
  PERIOD_PRESET_LABELS,
} from '../shared/financialDomain';
import type {
  DashboardPreset,
  DashboardSettings,
  DashboardWidgetChartType,
  DashboardWidgetConfig,
  DashboardWidgetKind,
  DashboardWidgetSize,
  FinancialKpiId,
  FinancialPeriodPreset,
} from '../shared/types';

interface CustomizeDashboardModalProps {
  initialSettings: DashboardSettings;
  onSave: (next: Omit<DashboardSettings, 'updatedAt'>) => Promise<void>;
  onClose: () => void;
}

const COMPATIBLE_CHART_TYPES: Record<
  DashboardWidgetKind,
  Array<{ value: DashboardWidgetChartType; label: string }>
> = {
  trend_financial: [
    { value: 'bar', label: 'Batang (Bar)' },
    { value: 'line', label: 'Garis (Line)' },
  ],
  modal_composition: [
    { value: 'donut', label: 'Donut Chart' },
    { value: 'bar', label: 'Batang Kategori' },
  ],
  profit_trend: [
    { value: 'line', label: 'Garis (Line)' },
    { value: 'bar', label: 'Batang (Bar)' },
  ],
  margin_trend: [
    { value: 'line', label: 'Garis (Line)' },
    { value: 'bar', label: 'Batang (Bar)' },
  ],
  top_expense_categories: [
    { value: 'horizontal_bar', label: 'Bar Horizontal' },
    { value: 'donut', label: 'Donut Chart' },
  ],
  top_profitable_invoices: [{ value: 'list', label: 'Daftar Peringkat' }],
  loss_invoices: [{ value: 'list', label: 'Daftar Peringkat' }],
  payment_summary: [{ value: 'card', label: 'Ringkasan Kartu' }],
  target_progress: [{ value: 'card', label: 'Progres Target' }],
};

export function CustomizeDashboardModal({
  initialSettings,
  onSave,
  onClose,
}: CustomizeDashboardModalProps) {
  const [draft, setDraft] = useState<DashboardSettings>(() => ({
    ...initialSettings,
    widgets: [...initialSettings.widgets].sort((a, b) => a.order - b.order),
    visibleKpis: [...initialSettings.visibleKpis],
  }));
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleApplyPreset = (preset: DashboardPreset) => {
    if (preset === 'CUSTOM') {
      setDraft((prev) => ({ ...prev, preset: 'CUSTOM' }));
      return;
    }
    setDraft(buildPresetDashboardSettings(preset, draft));
  };

  const toggleKpi = (id: FinancialKpiId) => {
    setDraft((prev) => {
      const exists = prev.visibleKpis.includes(id);
      const next = exists
        ? prev.visibleKpis.filter((k) => k !== id)
        : [...prev.visibleKpis, id];
      return { ...prev, preset: 'CUSTOM', visibleKpis: next };
    });
  };

  const updateWidget = (id: string, patch: Partial<DashboardWidgetConfig>) => {
    setDraft((prev) => ({
      ...prev,
      preset: 'CUSTOM',
      widgets: prev.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    }));
  };

  const moveWidget = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= draft.widgets.length || fromIndex === toIndex) return;
    const next = [...draft.widgets];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setDraft((prev) => ({
      ...prev,
      preset: 'CUSTOM',
      widgets: next.map((w, idx) => ({ ...w, order: idx + 1 })),
    }));
  };

  const handleResetDefault = () => {
    setDraft(getDefaultDashboardSettings());
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave({
        preset: draft.preset,
        defaultPeriod: draft.defaultPeriod,
        visibleKpis: draft.visibleKpis,
        widgets: draft.widgets.map((w, idx) => ({ ...w, order: idx + 1 })),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan dasbor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-dashboard-title"
      className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="customize-dashboard-title" className="text-lg font-semibold text-[#172A3A]">
              Atur Tampilan Dasbor Keuangan
            </h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Pilih preset, atur KPI yang tampil, ubah ukuran/jenis grafik, dan susun urutan widget tanpa menghapus data transaksi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan dasbor"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4.5 h-4.5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div role="alert" className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          {/* Presets & Default Period */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="dash-preset" className="block text-xs font-semibold text-[#172A3A]">
                Preset Tampilan
              </label>
              <select
                id="dash-preset"
                value={draft.preset}
                onChange={(e) => handleApplyPreset(e.target.value as DashboardPreset)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172A3A]"
              >
                <option value="RINGKASAN">Ringkasan Keuangan (Default)</option>
                <option value="PENGELUARAN">Analisis Pengeluaran</option>
                <option value="PROFITABILITAS">Analisis Profitabilitas</option>
                <option value="CUSTOM">Custom Dashboard</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dash-default-period" className="block text-xs font-semibold text-[#172A3A]">
                Periode Default Saat Dibuka
              </label>
              <select
                id="dash-default-period"
                value={draft.defaultPeriod}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultPeriod: e.target.value as FinancialPeriodPreset,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172A3A]"
              >
                {(Object.keys(PERIOD_PRESET_LABELS) as FinancialPeriodPreset[])
                  .filter((p) => p !== 'CUSTOM')
                  .map((p) => (
                    <option key={p} value={p}>
                      {PERIOD_PRESET_LABELS[p]}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* KPI Visibility */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#172A3A]/70">
              Kartu KPI yang Ditampilkan ({draft.visibleKpis.length} aktif)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_KPI_DEFINITIONS.map((kpi) => {
                const checked = draft.visibleKpis.includes(kpi.id);
                return (
                  <label
                    key={kpi.id}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer transition-colors ${
                      checked ? 'border-[#12695E] bg-[#12695E]/6' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleKpi(kpi.id)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#12695E]"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#172A3A]">{kpi.label}</p>
                      <p className="text-[11px] text-[#172A3A]/65">{kpi.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Widgets Reorder, Size, Chart Type & Toggle */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#172A3A]/70">
              Susunan &amp; Ukuran Widget Grafik (Seret atau Gunakan Panah)
            </h3>
            <div className="space-y-2">
              {draft.widgets.map((w, idx) => {
                const chartOptions = COMPATIBLE_CHART_TYPES[w.kind] || [];
                return (
                  <div
                    key={w.id}
                    draggable
                    onDragStart={() => setDraggedId(w.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (!draggedId) return;
                      const fromIdx = draft.widgets.findIndex((x) => x.id === draggedId);
                      moveWidget(fromIdx, idx);
                      setDraggedId(null);
                    }}
                    className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      w.visible ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200/70 opacity-70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GripVertical
                        className="w-4 h-4 text-slate-400 cursor-grab shrink-0"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() => updateWidget(w.id, { visible: !w.visible })}
                        aria-label={w.visible ? `Sembunyikan ${w.title}` : `Tampilkan ${w.title}`}
                        className={`p-1.5 rounded-lg shrink-0 ${
                          w.visible
                            ? 'bg-[#12695E]/10 text-[#12695E]'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {w.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <span className="text-xs font-semibold text-[#172A3A] truncate">
                        {w.title}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {chartOptions.length > 1 && (
                        <select
                          aria-label={`Jenis grafik ${w.title}`}
                          value={w.chartType}
                          onChange={(e) =>
                            updateWidget(w.id, {
                              chartType: e.target.value as DashboardWidgetChartType,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        >
                          {chartOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      )}

                      <select
                        aria-label={`Ukuran ${w.title}`}
                        value={w.size}
                        onChange={(e) =>
                          updateWidget(w.id, { size: e.target.value as DashboardWidgetSize })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        <option value="small">Small</option>
                        <option value="medium">Medium</option>
                        <option value="large">Large</option>
                        <option value="full">Full Width</option>
                      </select>

                      <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveWidget(idx, idx - 1)}
                          aria-label={`Naikkan ${w.title}`}
                          className="p-1.5 hover:bg-slate-100 disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.widgets.length - 1}
                          onClick={() => moveWidget(idx, idx + 1)}
                          aria-label={`Turunkan ${w.title}`}
                          className="p-1.5 hover:bg-slate-100 disabled:opacity-35 border-l border-slate-200"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-100"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset ke Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleConfirmSave}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Tampilan'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
