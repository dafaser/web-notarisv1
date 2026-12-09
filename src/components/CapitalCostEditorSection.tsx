import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatRupiah, formatRupiahInputDigits, parseRupiahInteger } from '../shared/domain';
import {
  calculateCostItemsTotal,
  calculateInvoiceProfitMetrics,
  COST_STATUS_LABELS,
} from '../shared/financialDomain';
import type {
  CapitalCostItem,
  CostStatus,
  CostTemplate,
  ExpenseCategory,
} from '../shared/types';

export interface EditableCostRow {
  id: string;
  categoryId: string; // category ID or '__OTHER__'
  categoryName: string;
  customName: string;
  saveAsNewCategory: boolean;
  amount: number;
  note: string;
}

export function createNewCostRow(defaultCategory?: ExpenseCategory): EditableCostRow {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const randId = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    id: `cost_${randId}`,
    categoryId: defaultCategory?.id || 'cat_modal_pnbp',
    categoryName: defaultCategory?.name || 'Voucher PNBP',
    customName: '',
    saveAsNewCategory: false,
    amount: 0,
    note: '',
  };
}

export function rowsFromCapitalCostItems(items: CapitalCostItem[]): EditableCostRow[] {
  return items.map((it) => ({
    id: it.id,
    categoryId: it.categoryId,
    categoryName: it.categoryName,
    customName: it.categoryId === '__OTHER__' ? it.categoryName : '',
    saveAsNewCategory: false,
    amount: it.amount,
    note: it.note,
  }));
}

interface CapitalCostEditorSectionProps {
  revenueAmount: number;
  rows: EditableCostRow[];
  costStatus: CostStatus;
  internalNote: string;
  categories: ExpenseCategory[];
  templates: CostTemplate[];
  onChangeRows: (next: EditableCostRow[]) => void;
  onChangeCostStatus: (status: CostStatus) => void;
  onChangeInternalNote: (note: string) => void;
  defaultOpen?: boolean;
  hideCollapsibleHeader?: boolean;
}

export function CapitalCostEditorSection({
  revenueAmount,
  rows,
  costStatus,
  internalNote,
  categories,
  templates,
  onChangeRows,
  onChangeCostStatus,
  onChangeInternalNote,
  defaultOpen = true,
  hideCollapsibleHeader = false,
}: CapitalCostEditorSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  const modalCategories = useMemo(
    () =>
      categories
        .filter((c) => c.scope === 'MODAL' && c.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  // Include legacy category names if row references an inactive/archived category
  const allModalCategoriesById = useMemo(
    () => new Map(categories.filter((c) => c.scope === 'MODAL').map((c) => [c.id, c])),
    [categories],
  );

  const activeTemplates = useMemo(
    () => templates.filter((t) => t.isActive && t.items.length > 0),
    [templates],
  );

  const totalModalCost = useMemo(
    () =>
      calculateCostItemsTotal(
        rows.map((r) => ({
          id: r.id,
          categoryId: r.categoryId,
          categoryName: r.categoryId === '__OTHER__' ? r.customName || 'Lainnya' : r.categoryName,
          amount: r.amount,
          note: r.note,
        })),
      ),
    [rows],
  );

  const { profit, marginFormatted, isLoss } = useMemo(
    () => calculateInvoiceProfitMetrics(revenueAmount, totalModalCost),
    [revenueAmount, totalModalCost],
  );

  const isEstimated = costStatus === 'BELUM_DICATAT' || costStatus === 'SEBAGIAN_DICATAT';

  const handleAddRow = () => {
    const firstCat = modalCategories[0];
    const nextRows = [...rows, createNewCostRow(firstCat)];
    onChangeRows(nextRows);
    if (costStatus === 'BELUM_DICATAT' || costStatus === 'TANPA_BIAYA_MODAL') {
      onChangeCostStatus('LENGKAP');
    }
    if (!isOpen) setIsOpen(true);
  };

  const handleRemoveRow = (rowId: string) => {
    const nextRows = rows.filter((r) => r.id !== rowId);
    onChangeRows(nextRows);
    if (nextRows.length === 0 && costStatus === 'LENGKAP') {
      onChangeCostStatus('BELUM_DICATAT');
    }
  };

  const handleApplyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = activeTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    const mapped: EditableCostRow[] = tpl.items.map((it, idx) => ({
      id: `cost_${Date.now().toString(36)}_${idx}`,
      categoryId: it.categoryId,
      categoryName: it.categoryName,
      customName: '',
      saveAsNewCategory: false,
      amount: it.defaultAmount,
      note: it.note,
    }));
    onChangeRows([...rows, ...mapped]);
    if (costStatus === 'BELUM_DICATAT' || costStatus === 'TANPA_BIAYA_MODAL') {
      onChangeCostStatus('LENGKAP');
    }
    setIsOpen(true);
    setSelectedTemplateId('');
  };

  const handleCategoryChange = (rowId: string, selectedId: string) => {
    onChangeRows(
      rows.map((r) => {
        if (r.id !== rowId) return r;
        if (selectedId === '__OTHER__') {
          return {
            ...r,
            categoryId: '__OTHER__',
            categoryName: r.customName.trim() || 'Lainnya',
          };
        }
        const cat = allModalCategoriesById.get(selectedId);
        return {
          ...r,
          categoryId: selectedId,
          categoryName: cat?.name || r.categoryName,
          customName: '',
          saveAsNewCategory: false,
        };
      }),
    );
  };

  const handleRowPatch = (rowId: string, patch: Partial<EditableCostRow>) => {
    onChangeRows(rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  };

  return (
    <div className="space-y-4">
      {/* Collapsible Rincian Biaya Modal (Internal) */}
      <div className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs overflow-hidden">
        {!hideCollapsibleHeader ? (
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            aria-expanded={isOpen}
            className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[#172A3A]">
                  Rincian Biaya Modal (Internal)
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-[#172A3A]/75">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  <span>Tidak tercetak di PDF</span>
                </span>
              </div>
              <p className="text-xs text-[#172A3A]/65 tabular-nums">
                {rows.length} pos biaya · Total Modal {formatRupiah(totalModalCost)} · Status:{' '}
                {COST_STATUS_LABELS[costStatus]}
              </p>
            </div>
            <div className="p-1.5 rounded-lg bg-[#F3F6F9] text-[#172A3A]/75 shrink-0">
              {isOpen ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
          </button>
        ) : null}

        {(isOpen || hideCollapsibleHeader) && (
          <div
            className={`px-5 sm:px-6 pb-5 sm:pb-6 space-y-4 ${
              hideCollapsibleHeader ? 'pt-5 sm:pt-6' : 'pt-2 border-t border-slate-100'
            }`}
          >
            {/* Template & Add Row Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {activeTemplates.length > 0 ? (
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <Sparkles className="w-4 h-4 text-[#12695E] shrink-0" aria-hidden="true" />
                  <select
                    aria-label="Gunakan template biaya modal"
                    value={selectedTemplateId}
                    onChange={(e) => handleApplyTemplate(e.target.value)}
                    className="w-full sm:max-w-xs rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#172A3A] focus:border-[#12695E]"
                  >
                    <option value="">Terapkan Template Biaya Pekerjaan...</option>
                    {activeTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.items.length} pos)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#12695E] bg-[#12695E]/10 hover:bg-[#12695E]/15 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Biaya Modal</span>
              </button>
            </div>

            {/* Rows */}
            {rows.length === 0 ? (
              <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-slate-300 p-4 text-center space-y-2">
                <p className="text-xs text-[#172A3A]/70">
                  Belum ada rincian biaya modal dicatat. Anda tetap dapat menyimpan Draft atau Final dan menambahkan biaya modal kapan saja.
                </p>
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#12695E] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Pos Biaya Modal</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {rows.map((row, idx) => {
                  const isOther = row.categoryId === '__OTHER__';
                  const inactiveCat =
                    !isOther && !modalCategories.some((c) => c.id === row.categoryId)
                      ? allModalCategoriesById.get(row.categoryId)
                      : null;

                  return (
                    <div
                      key={row.id}
                      className="rounded-xl border border-slate-200/90 bg-[#F8FAFC] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#172A3A]/75">
                          Biaya Modal #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.id)}
                          aria-label={`Hapus biaya modal nomor ${idx + 1}`}
                          className="inline-flex items-center gap-1 text-xs text-[#991B1B] hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hapus</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-6 space-y-1">
                          <label
                            htmlFor={`cost-cat-${row.id}`}
                            className="block text-xs font-medium text-[#172A3A]/75"
                          >
                            Kategori Biaya
                          </label>
                          <select
                            id={`cost-cat-${row.id}`}
                            value={row.categoryId}
                            onChange={(e) => handleCategoryChange(row.id, e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172A3A]"
                          >
                            {modalCategories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                            {inactiveCat && (
                              <option value={inactiveCat.id}>
                                {inactiveCat.name} (Nonaktif)
                              </option>
                            )}
                            <option value="__OTHER__">Lainnya (Other)</option>
                          </select>
                        </div>

                        <div className="sm:col-span-6 space-y-1">
                          <label
                            htmlFor={`cost-amt-${row.id}`}
                            className="block text-xs font-medium text-[#172A3A]/75"
                          >
                            Nominal Biaya (Rp)
                          </label>
                          <div className="relative">
                            <span
                              aria-hidden="true"
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#172A3A]/60"
                            >
                              Rp
                            </span>
                            <input
                              id={`cost-amt-${row.id}`}
                              type="text"
                              inputMode="numeric"
                              value={formatRupiahInputDigits(row.amount)}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/[^\d]/g, '');
                                const parsed = parseRupiahInteger(digits);
                                if (parsed !== null) {
                                  handleRowPatch(row.id, { amount: parsed });
                                }
                              }}
                              placeholder="0"
                              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-right tabular-nums"
                            />
                          </div>
                        </div>
                      </div>

                      {isOther && (
                        <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-2">
                          <div className="space-y-1">
                            <label
                              htmlFor={`cost-custom-${row.id}`}
                              className="block text-xs font-medium text-[#172A3A]/80"
                            >
                              Nama Biaya Manual <span className="text-[#991B1B]">*</span>
                            </label>
                            <input
                              id={`cost-custom-${row.id}`}
                              type="text"
                              value={row.customName}
                              onChange={(e) =>
                                handleRowPatch(row.id, {
                                  customName: e.target.value,
                                  categoryName: e.target.value.trim() || 'Lainnya',
                                })
                              }
                              placeholder="Contoh: Legalisasi Kemenkumham / Konsultan"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                            />
                          </div>
                          <label className="flex items-center gap-2 text-xs text-[#172A3A]/85">
                            <input
                              type="checkbox"
                              checked={row.saveAsNewCategory}
                              onChange={(e) =>
                                handleRowPatch(row.id, { saveAsNewCategory: e.target.checked })
                              }
                              className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
                            />
                            <span>Simpan sebagai kategori baru untuk Invoice berikutnya</span>
                          </label>
                        </div>
                      )}

                      <div className="space-y-1">
                        <label
                          htmlFor={`cost-note-${row.id}`}
                          className="block text-xs font-medium text-[#172A3A]/75"
                        >
                          Keterangan Tambahan (Opsional)
                        </label>
                        <input
                          id={`cost-note-${row.id}`}
                          type="text"
                          value={row.note}
                          onChange={(e) => handleRowPatch(row.id, { note: e.target.value })}
                          placeholder="Nomor billing / catatan internal..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Completeness Status & Internal Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1">
                <label
                  htmlFor="invoice-cost-status"
                  className="block text-xs font-medium text-[#172A3A]"
                >
                  Status Pencatatan Modal
                </label>
                <select
                  id="invoice-cost-status"
                  value={costStatus}
                  onChange={(e) => onChangeCostStatus(e.target.value as CostStatus)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#172A3A]"
                >
                  <option value="BELUM_DICATAT">Belum Dicatat</option>
                  <option value="SEBAGIAN_DICATAT">Sebagian Dicatat</option>
                  <option value="LENGKAP">Lengkap</option>
                  <option value="TANPA_BIAYA_MODAL">Tanpa Biaya Modal</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="invoice-internal-note"
                  className="block text-xs font-medium text-[#172A3A]"
                >
                  Catatan Internal Invoice (Opsional)
                </label>
                <input
                  id="invoice-internal-note"
                  type="text"
                  value={internalNote}
                  onChange={(e) => onChangeInternalNote(e.target.value)}
                  placeholder="Catatan margin / biaya tambahan..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Ringkasan Keuangan Internal Card */}
      <div className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#172A3A]">Ringkasan Keuangan Internal</h3>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#172A3A]/60">
            <Lock className="w-3 h-3" aria-hidden="true" />
            <span>Hanya untuk internal kantor</span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 p-3">
            <p className="text-[11px] font-medium text-[#172A3A]/65">Total Tagihan (Omzet)</p>
            <p className="text-sm font-semibold text-[#172A3A] tabular-nums mt-1">
              {formatRupiah(revenueAmount)}
            </p>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 p-3">
            <p className="text-[11px] font-medium text-[#172A3A]/65">Total Biaya Modal</p>
            <p className="text-sm font-semibold text-[#172A3A] tabular-nums mt-1">
              {formatRupiah(totalModalCost)}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              isLoss
                ? 'bg-[#FEF2F2] border-red-200'
                : 'bg-[#E6F6F0]/80 border-emerald-200/80'
            }`}
          >
            <p className="text-[11px] font-medium text-[#172A3A]/75">
              {isEstimated ? 'Estimasi Keuntungan' : 'Keuntungan Invoice'}
            </p>
            <p
              className={`text-sm font-bold tabular-nums mt-1 ${
                isLoss ? 'text-[#991B1B]' : 'text-[#0E6245]'
              }`}
            >
              {formatRupiah(profit)}
            </p>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 p-3">
            <p className="text-[11px] font-medium text-[#172A3A]/65">Profit Margin</p>
            <p
              className={`text-sm font-bold tabular-nums mt-1 ${
                marginFormatted === '—'
                  ? 'text-[#172A3A]/60'
                  : isLoss
                    ? 'text-[#991B1B]'
                    : 'text-[#12695E]'
              }`}
            >
              {marginFormatted}
            </p>
          </div>
        </div>

        {isLoss && (
          <div
            role="status"
            className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B] flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Total biaya modal melebihi nominal tagihan Invoice (rugi{' '}
              <strong className="tabular-nums">{formatRupiah(Math.abs(profit))}</strong>). Anda
              tetap diperbolehkan melanjutkan penyimpanan.
            </span>
          </div>
        )}

        {isEstimated && !isLoss && (
          <p className="text-[11px] text-[#9A5B06] bg-[#FEF5E7] rounded-lg px-3 py-1.5">
            Status biaya modal masih <strong>{COST_STATUS_LABELS[costStatus]}</strong>, sehingga laba ditampilkan sebagai Estimasi Keuntungan.
          </p>
        )}
      </div>
    </div>
  );
}
