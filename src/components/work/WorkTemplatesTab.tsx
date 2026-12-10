import React, { useState } from 'react';
import {
  Copy,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatRupiah, formatRupiahInputDigits, parseRupiahInteger } from '../../shared/domain';
import type {
  WorkDataBundle,
  WorkEstimatedCostItem,
  WorkPriority,
  WorkTemplate,
  WorkTemplateChecklistItemDef,
} from '../../shared/types';
import {
  calculateEstimatedModalTotal,
  DEFAULT_REMINDER_CONFIG,
  DEFAULT_VIRTUAL_FOLDERS,
  WORK_PRIORITY_LABELS,
} from '../../shared/workDomain';

interface WorkTemplatesTabProps {
  bundle: WorkDataBundle;
  onUseTemplate: (templateId: string) => void;
  onRefresh: () => Promise<void>;
}

function uid(prefix: string) {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`;
}

export function WorkTemplatesTab({
  bundle,
  onUseTemplate,
  onRefresh,
}: WorkTemplatesTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<WorkTemplate | null>(null);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    workCategoryId: bundle.categories[0]?.id || 'wcat_pt',
    description: '',
    estimatedDurationDays: 14,
    estimatedServiceValue: 0,
    defaultPriority: 'NORMAL' as WorkPriority,
    workflowId: bundle.workflows[0]?.id || 'wf_default',
    isActive: true,
    checklistItems: [] as WorkTemplateChecklistItemDef[],
    estimatedCostItems: [] as WorkEstimatedCostItem[],
  });

  const modalCategories = bundle.expenseCategories.filter((c) => c.scope === 'MODAL' && c.isActive);

  const openCreateModal = () => {
    setEditingTpl(null);
    setErrMsg(null);
    setForm({
      name: '',
      workCategoryId: bundle.categories[0]?.id || 'wcat_pt',
      description: '',
      estimatedDurationDays: 14,
      estimatedServiceValue: 0,
      defaultPriority: 'NORMAL',
      workflowId: bundle.workflows[0]?.id || 'wf_default',
      isActive: true,
      checklistItems: [
        {
          id: uid('tchk'),
          groupId: 'grp_persyaratan',
          groupName: 'Pengumpulan Persyaratan',
          title: 'Verifikasi identitas & dokumen klien',
          description: '',
          isRequired: true,
          requiresVerification: true,
          relativeDueDays: 2,
          sortOrder: 1,
        },
      ],
      estimatedCostItems: [],
    });
    setModalOpen(true);
  };

  const openEditModal = (tpl: WorkTemplate) => {
    setEditingTpl(tpl);
    setErrMsg(null);
    setForm({
      name: tpl.name,
      workCategoryId: tpl.workCategoryId,
      description: tpl.description,
      estimatedDurationDays: tpl.estimatedDurationDays,
      estimatedServiceValue: tpl.estimatedServiceValue,
      defaultPriority: tpl.defaultPriority,
      workflowId: tpl.workflowId,
      isActive: tpl.isActive,
      checklistItems: tpl.checklistItems.map((c) => ({ ...c })),
      estimatedCostItems: tpl.estimatedCostItems.map((c) => ({ ...c })),
    });
    setModalOpen(true);
  };

  const handleDuplicateTemplate = async (tpl: WorkTemplate) => {
    await api.saveWorkTemplate({
      id: uid('wtpl'),
      name: `${tpl.name} (Salinan)`,
      workCategoryId: tpl.workCategoryId,
      description: tpl.description,
      estimatedDurationDays: tpl.estimatedDurationDays,
      estimatedServiceValue: tpl.estimatedServiceValue,
      estimatedCostItems: tpl.estimatedCostItems,
      defaultPriority: tpl.defaultPriority,
      workflowId: tpl.workflowId,
      checklistItems: tpl.checklistItems,
      documentCategoryIds: tpl.documentCategoryIds,
      folderStructure: tpl.folderStructure,
      reminderConfig: tpl.reminderConfig,
      isDefault: false,
      isActive: true,
    });
    await onRefresh();
  };

  const handleDeleteTemplate = async (tpl: WorkTemplate) => {
    setErrMsg(null);
    const usedCount = bundle.works.filter((w) => w.templateId === tpl.id).length;
    try {
      await api.deleteWorkTemplate(tpl.id, usedCount);
      await onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal menghapus template.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setErrMsg('Nama template wajib diisi.');
      return;
    }
    setSaving(true);
    setErrMsg(null);
    try {
      await api.saveWorkTemplate({
        id: editingTpl?.id || uid('wtpl'),
        name: form.name.trim(),
        workCategoryId: form.workCategoryId,
        description: form.description,
        estimatedDurationDays: Math.max(1, form.estimatedDurationDays),
        estimatedServiceValue: Math.max(0, form.estimatedServiceValue),
        estimatedCostItems: form.estimatedCostItems,
        defaultPriority: form.defaultPriority,
        workflowId: form.workflowId,
        checklistItems: form.checklistItems.map((c, idx) => ({ ...c, sortOrder: idx + 1 })),
        documentCategoryIds: editingTpl?.documentCategoryIds || [],
        folderStructure:
          editingTpl?.folderStructure || DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
        reminderConfig: editingTpl?.reminderConfig || { ...DEFAULT_REMINDER_CONFIG },
        isDefault: editingTpl?.isDefault ?? false,
        isActive: form.isActive,
      });
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal menyimpan template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#172A3A]">
            Perpustakaan Template Pekerjaan Notaris
          </h2>
          <p className="text-xs text-[#172A3A]/65 mt-0.5">
            Gunakan template standar untuk mengisi checklist, estimasi biaya modal, dan target penyelesaian otomatis.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Buat Template Baru</span>
        </button>
      </div>

      {errMsg && !modalOpen && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-[#991B1B]">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {bundle.templates.map((tpl) => {
          const catName =
            bundle.categories.find((c) => c.id === tpl.workCategoryId)?.name || 'Layanan Notaris';
          const estModal = calculateEstimatedModalTotal(tpl.estimatedCostItems);
          const usedCount = bundle.works.filter((w) => w.templateId === tpl.id).length;

          return (
            <div
              key={tpl.id}
              className={`rounded-2xl border bg-white p-5 flex flex-col justify-between gap-4 ${
                tpl.isActive ? 'border-slate-200/90' : 'border-slate-200 opacity-70'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-[#12695E]">{catName}</span>
                    <h3 className="text-sm font-semibold text-[#172A3A] mt-0.5">{tpl.name}</h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      tpl.isActive ? 'bg-emerald-50 text-[#0E6245]' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tpl.isActive ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>

                {tpl.description && (
                  <p className="text-xs text-[#172A3A]/70 line-clamp-2">{tpl.description}</p>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs pt-1 tabular-nums">
                  <div className="rounded-xl bg-[#F8FAFC] p-2.5">
                    <span className="block text-[10px] text-[#172A3A]/60">Estimasi Durasi</span>
                    <strong className="text-[#172A3A]">{tpl.estimatedDurationDays} hari</strong>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] p-2.5">
                    <span className="block text-[10px] text-[#172A3A]/60">Checklist</span>
                    <strong className="text-[#172A3A] inline-flex items-center gap-1">
                      <ListChecks className="w-3.5 h-3.5 text-[#12695E]" aria-hidden="true" />
                      {tpl.checklistItems.length} langkah
                    </strong>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] p-2.5">
                    <span className="block text-[10px] text-[#172A3A]/60">Est. Nilai Jasa</span>
                    <strong className="text-[#172A3A]">{formatRupiah(tpl.estimatedServiceValue)}</strong>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] p-2.5">
                    <span className="block text-[10px] text-[#172A3A]/60">Est. Biaya Modal</span>
                    <strong className="text-[#172A3A]">{formatRupiah(estModal)}</strong>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!tpl.isActive}
                  onClick={() => onUseTemplate(tpl.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium disabled:opacity-45"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Gunakan Template Ini</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(tpl)}
                    aria-label={`Edit template ${tpl.name}`}
                    className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicateTemplate(tpl)}
                    aria-label={`Duplikasi template ${tpl.name}`}
                    className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  {usedCount === 0 && !tpl.isDefault && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl)}
                      aria-label={`Hapus template ${tpl.name}`}
                      className="p-2 rounded-lg text-slate-500 hover:text-[#991B1B] hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create / Edit Template Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#F8FAFC]">
              <h3 className="text-base font-semibold text-[#172A3A]">
                {editingTpl ? 'Edit Template Pekerjaan' : 'Buat Template Pekerjaan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {errMsg && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-[#991B1B]">
                  {errMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Nama Template *</span>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Kategori Layanan</span>
                  <select
                    value={form.workCategoryId}
                    onChange={(e) => setForm((f) => ({ ...f, workCategoryId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {bundle.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.groupName} — {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Estimasi Durasi (Hari)</span>
                  <input
                    type="number"
                    min={1}
                    value={form.estimatedDurationDays}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, estimatedDurationDays: Number(e.target.value) }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs tabular-nums"
                  />
                </label>

                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Estimasi Nilai Jasa (Rp)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      form.estimatedServiceValue
                        ? formatRupiahInputDigits(form.estimatedServiceValue)
                        : ''
                    }
                    onChange={(e) => {
                      const p = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                      if (p !== null) setForm((f) => ({ ...f, estimatedServiceValue: p }));
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs tabular-nums"
                  />
                </label>

                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Prioritas Default</span>
                  <select
                    value={form.defaultPriority}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, defaultPriority: e.target.value as WorkPriority }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {(['LOW', 'NORMAL', 'HIGH', 'URGENT'] as WorkPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {WORK_PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                    className="w-4 h-4 accent-[#12695E]"
                  />
                  <span>Template Aktif</span>
                </label>
              </div>

              <label className="block font-medium text-[#172A3A] space-y-1">
                <span>Deskripsi Template</span>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>

              {/* Checklist Steps */}
              <div className="space-y-2 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#172A3A]">
                    Langkah Checklist Standar ({form.checklistItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        checklistItems: [
                          ...f.checklistItems,
                          {
                            id: uid('tchk'),
                            groupId: 'grp_persyaratan',
                            groupName: 'Pengumpulan Persyaratan',
                            title: '',
                            description: '',
                            isRequired: true,
                            requiresVerification: false,
                            relativeDueDays: 3,
                            sortOrder: f.checklistItems.length + 1,
                          },
                        ],
                      }))
                    }
                    className="text-[#12695E] font-semibold hover:underline"
                  >
                    + Tambah Langkah
                  </button>
                </div>

                {form.checklistItems.map((c) => (
                  <div key={c.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={c.groupName}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          checklistItems: f.checklistItems.map((x) =>
                            x.id === c.id ? { ...x, groupName: e.target.value } : x,
                          ),
                        }))
                      }
                      placeholder="Tahap"
                      className="col-span-4 rounded-lg border border-slate-300 px-2 py-1.5"
                    />
                    <input
                      type="text"
                      value={c.title}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          checklistItems: f.checklistItems.map((x) =>
                            x.id === c.id ? { ...x, title: e.target.value } : x,
                          ),
                        }))
                      }
                      placeholder="Judul langkah..."
                      className="col-span-6 rounded-lg border border-slate-300 px-2 py-1.5"
                    />
                    <input
                      type="number"
                      value={c.relativeDueDays ?? 0}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          checklistItems: f.checklistItems.map((x) =>
                            x.id === c.id
                              ? { ...x, relativeDueDays: Number(e.target.value) }
                              : x,
                          ),
                        }))
                      }
                      title="Target hari ke-N sejak masuk"
                      className="col-span-1 rounded-lg border border-slate-300 px-1.5 py-1.5 text-center tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          checklistItems: f.checklistItems.filter((x) => x.id !== c.id),
                        }))
                      }
                      className="col-span-1 text-slate-400 hover:text-[#991B1B]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Estimated Modal Costs */}
              <div className="space-y-2 border-t border-slate-200 pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#172A3A]">
                    Estimasi Biaya Modal Default
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const first = modalCategories[0];
                      setForm((f) => ({
                        ...f,
                        estimatedCostItems: [
                          ...f.estimatedCostItems,
                          {
                            id: uid('est'),
                            categoryId: first?.id || 'cat_modal_pnbp',
                            categoryName: first?.name || 'Voucher PNBP',
                            amount: 0,
                            note: '',
                          },
                        ],
                      }));
                    }}
                    className="text-[#12695E] font-semibold hover:underline"
                  >
                    + Tambah Pos Modal
                  </button>
                </div>

                {form.estimatedCostItems.map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={row.categoryId}
                      onChange={(e) => {
                        const cat = modalCategories.find((c) => c.id === e.target.value);
                        setForm((f) => ({
                          ...f,
                          estimatedCostItems: f.estimatedCostItems.map((x) =>
                            x.id === row.id
                              ? {
                                  ...x,
                                  categoryId: e.target.value,
                                  categoryName: cat?.name || 'Lainnya',
                                }
                              : x,
                          ),
                        }));
                      }}
                      className="col-span-6 rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      {modalCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={row.amount ? formatRupiahInputDigits(row.amount) : ''}
                      onChange={(e) => {
                        const p = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                        if (p !== null) {
                          setForm((f) => ({
                            ...f,
                            estimatedCostItems: f.estimatedCostItems.map((x) =>
                              x.id === row.id ? { ...x, amount: p } : x,
                            ),
                          }));
                        }
                      }}
                      placeholder="Nominal Rp"
                      className="col-span-5 rounded-lg border border-slate-300 px-2 py-1.5 tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          estimatedCostItems: f.estimatedCostItems.filter((x) => x.id !== row.id),
                        }))
                      }
                      className="col-span-1 text-slate-400 hover:text-[#991B1B]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#12695E] text-white font-medium disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
