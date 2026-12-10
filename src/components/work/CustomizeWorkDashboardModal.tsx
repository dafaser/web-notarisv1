import React, { useEffect, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical, RotateCcw, Save, X } from 'lucide-react';
import { api } from '../../lib/api';
import type {
  FinancialPeriodPreset,
  WorkDashboardPreset,
  WorkDashboardSettings,
  WorkDashboardWidgetConfig,
  WorkKpiId,
  WorkListDisplayMode,
  WorkWidgetChartType,
  WorkWidgetSize,
} from '../../shared/types';
import {
  ALL_WORK_KPI_DEFINITIONS,
  buildPresetWorkDashboardSettings,
} from '../../shared/workDomain';

interface CustomizeWorkDashboardModalProps {
  open: boolean;
  currentSettings: WorkDashboardSettings;
  onSaved: (next: WorkDashboardSettings) => void;
  onClose: () => void;
}

const PRESET_OPTIONS: Array<{ id: WorkDashboardPreset; label: string; desc: string }> = [
  { id: 'OPERATIONAL_OVERVIEW', label: 'Ringkasan Operasional', desc: 'Seimbang antara progres, deadline, dan distribusi pekerjaan.' },
  { id: 'DEADLINE_MONITORING', label: 'Pemantauan Deadline', desc: 'Prioritaskan tenggat terdekat, pekerjaan terlambat, dan stagnan.' },
  { id: 'DOCUMENT_COMPLETION', label: 'Kelengkapan Dokumen', desc: 'Fokus pada dokumen belum lengkap/verifikasi dan status berkas.' },
  { id: 'WORK_PERFORMANCE', label: 'Performa Kerja & PIC', desc: 'Sorot rata-rata durasi, SLA tepat waktu, dan beban kerja PIC.' },
  { id: 'FINANCIAL_OVERVIEW', label: 'Ringkasan Nilai & Modal', desc: 'Sorot nilai pekerjaan per layanan serta anggaran vs realisasi modal.' },
  { id: 'CUSTOM', label: 'Kustomisasi Bebas', desc: 'Atur manual kombinasi KPI dan widget pilihan Anda.' },
];

function SortableWidgetRow({
  widget,
  index,
  total,
  onToggleVisible,
  onChangeSize,
  onChangeChartType,
  onMove,
}: {
  widget: WorkDashboardWidgetConfig;
  index: number;
  total: number;
  onToggleVisible: (id: string) => void;
  onChangeSize: (id: string, size: WorkWidgetSize) => void;
  onChangeChartType: (id: string, chartType: WorkWidgetChartType) => void;
  onMove: (index: number, delta: -1 | 1) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: widget.id,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Geser urutan ${widget.title}`}
          className="p-1.5 rounded-lg text-slate-400 hover:text-[#172A3A] hover:bg-slate-100 cursor-grab shrink-0"
        >
          <GripVertical className="w-4 h-4" aria-hidden="true" />
        </button>

        <input
          type="checkbox"
          checked={widget.visible}
          onChange={() => onToggleVisible(widget.id)}
          aria-label={`Tampilkan widget ${widget.title}`}
          className="w-4 h-4 rounded border-slate-300 accent-[#12695E] shrink-0"
        />

        <span className="text-xs font-medium text-[#172A3A] truncate">{widget.title}</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pl-7 sm:pl-0 shrink-0">
        <select
          aria-label={`Ukuran widget ${widget.title}`}
          value={widget.size}
          onChange={(e) => onChangeSize(widget.id, e.target.value as WorkWidgetSize)}
          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
        >
          <option value="small">Kecil (1/3)</option>
          <option value="medium">Sedang (1/2)</option>
          <option value="large">Besar (2/3)</option>
          <option value="full">Penuh (1/1)</option>
        </select>

        {(widget.kind === 'trend_received_completed' ||
          widget.kind === 'distribution_status' ||
          widget.kind === 'distribution_service' ||
          widget.kind === 'works_by_pic') && (
          <select
            aria-label={`Jenis grafik ${widget.title}`}
            value={widget.chartType}
            onChange={(e) => onChangeChartType(widget.id, e.target.value as WorkWidgetChartType)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
          >
            <option value="line">Garis</option>
            <option value="bar">Batang</option>
            <option value="donut">Donut</option>
            <option value="table">Tabel</option>
          </select>
        )}

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            aria-label={`Naikkan ${widget.title}`}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            aria-label={`Turunkan ${widget.title}`}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function CustomizeWorkDashboardModal({
  open,
  currentSettings,
  onSaved,
  onClose,
}: CustomizeWorkDashboardModalProps) {
  const [draft, setDraft] = useState<WorkDashboardSettings>(currentSettings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  useEffect(() => {
    if (open) {
      setDraft({
        ...currentSettings,
        visibleKpis: [...currentSettings.visibleKpis],
        widgets: [...currentSettings.widgets].sort((a, b) => a.order - b.order),
      });
      setError(null);
    }
  }, [open, currentSettings]);

  if (!open) return null;

  const handleApplyPreset = (preset: WorkDashboardPreset) => {
    setDraft(buildPresetWorkDashboardSettings(preset, draft));
  };

  const handleToggleKpi = (kpiId: WorkKpiId) => {
    setDraft((prev) => {
      const exists = prev.visibleKpis.includes(kpiId);
      const next = exists
        ? prev.visibleKpis.filter((id) => id !== kpiId)
        : [...prev.visibleKpis, kpiId];
      return { ...prev, activePreset: 'CUSTOM', visibleKpis: next };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDraft((prev) => {
      const oldIdx = prev.widgets.findIndex((w) => w.id === active.id);
      const newIdx = prev.widgets.findIndex((w) => w.id === over.id);
      if (oldIdx < 0 || newIdx < 0) return prev;
      const moved = arrayMove(prev.widgets, oldIdx, newIdx).map((w, idx) => ({
        ...w,
        order: idx + 1,
      }));
      return { ...prev, activePreset: 'CUSTOM', widgets: moved };
    });
  };

  const handleMoveWidget = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.widgets.length) return;
    setDraft((prev) => {
      const moved = arrayMove(prev.widgets, index, target).map((w, idx) => ({
        ...w,
        order: idx + 1,
      }));
      return { ...prev, activePreset: 'CUSTOM', widgets: moved };
    });
  };

  const handleReset = () => {
    setDraft(buildPresetWorkDashboardSettings('OPERATIONAL_OVERVIEW'));
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await api.saveWorkDashboardSettings({
        activePreset: draft.activePreset,
        visibleKpis: draft.visibleKpis,
        widgets: draft.widgets.map((w, idx) => ({ ...w, order: idx + 1 })),
        defaultPeriod: draft.defaultPeriod,
        defaultView: draft.defaultView,
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan dashboard.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-work-dash-title"
      className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white rounded-[20px] border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#F8FAFC]">
          <div>
            <h2 id="customize-work-dash-title" className="text-base font-semibold text-[#172A3A]">
              Atur Tampilan Dashboard Work Management
            </h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Pilih preset layout, atur kartu KPI, ukuran widget, dan urutan tampilan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          {/* Presets */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#172A3A]/70">
              1. Preset Tampilan Cepat
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {PRESET_OPTIONS.map((p) => {
                const active = draft.activePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleApplyPreset(p.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-[#12695E] bg-[#12695E]/8'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#172A3A]">{p.label}</p>
                    <p className="text-[11px] text-[#172A3A]/65 mt-0.5 leading-snug">{p.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Default Period & View */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-medium text-[#172A3A] space-y-1">
              <span>Periode Default Saat Membuka Halaman</span>
              <select
                value={draft.defaultPeriod}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    defaultPeriod: e.target.value as FinancialPeriodPreset,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="THIS_MONTH">Bulan Ini</option>
                <option value="LAST_30_DAYS">30 Hari Terakhir</option>
                <option value="THIS_QUARTER">Kuartal Ini</option>
                <option value="THIS_YEAR">Tahun Ini</option>
                <option value="ALL_TIME">Semua Periode</option>
              </select>
            </label>

            <label className="text-xs font-medium text-[#172A3A] space-y-1">
              <span>Tampilan Daftar Pekerjaan Default</span>
              <select
                value={draft.defaultView}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    defaultView: e.target.value as WorkListDisplayMode,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="board">Kanban Board</option>
                <option value="table">Tabel Rinci</option>
                <option value="card">Kartu / Grid</option>
                <option value="timeline">Timeline / Gantt</option>
              </select>
            </label>
          </section>

          {/* KPI Selection */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#172A3A]/70">
              2. Kartu KPI yang Ditampilkan ({draft.visibleKpis.length} aktif)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_WORK_KPI_DEFINITIONS.map((k) => {
                const checked = draft.visibleKpis.includes(k.id);
                return (
                  <label
                    key={k.id}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 cursor-pointer ${
                      checked ? 'border-[#12695E]/40 bg-[#12695E]/[0.04]' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleKpi(k.id)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#12695E]"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#172A3A]">{k.label}</p>
                      <p className="text-[11px] text-[#172A3A]/60">{k.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>

          {/* Widgets Sortable */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#172A3A]/70">
              3. Widget Grafik &amp; Daftar (Seret atau Gunakan Tombol Atas/Bawah)
            </h3>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={draft.widgets.map((w) => w.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {draft.widgets.map((w, idx) => (
                    <SortableWidgetRow
                      key={w.id}
                      widget={w}
                      index={idx}
                      total={draft.widgets.length}
                      onToggleVisible={(id) =>
                        setDraft((prev) => ({
                          ...prev,
                          activePreset: 'CUSTOM',
                          widgets: prev.widgets.map((x) =>
                            x.id === id ? { ...x, visible: !x.visible } : x,
                          ),
                        }))
                      }
                      onChangeSize={(id, size) =>
                        setDraft((prev) => ({
                          ...prev,
                          activePreset: 'CUSTOM',
                          widgets: prev.widgets.map((x) => (x.id === id ? { ...x, size } : x)),
                        }))
                      }
                      onChangeChartType={(id, chartType) =>
                        setDraft((prev) => ({
                          ...prev,
                          activePreset: 'CUSTOM',
                          widgets: prev.widgets.map((x) =>
                            x.id === id ? { ...x, chartType } : x,
                          ),
                        }))
                      }
                      onMove={handleMoveWidget}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset ke Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A]"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Tampilan'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
