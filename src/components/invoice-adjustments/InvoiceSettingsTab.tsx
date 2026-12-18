import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  Receipt,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatRupiah, formatRupiahInputDigits, parseRupiahInteger } from '../../shared/domain';
import {
  buildPdfAdjustmentRows,
  calculateInvoiceAdjustments,
  DEFAULT_INVOICE_ADJUSTMENT_SETTINGS,
  formatIndonesianRate,
  parseDecimalPercentInput,
  sanitizePdfAdjustmentDisplay,
} from '../../shared/invoiceAdjustmentDomain';
import type {
  AdjustmentRowKind,
  InvoiceAdditionalChargeEffect,
  InvoiceAdjustmentSettings,
  InvoiceChargeTemplate,
  InvoiceDiscountType,
} from '../../shared/types';

const ROW_KIND_LABELS: Record<AdjustmentRowKind, string> = {
  DISCOUNT: 'Diskon',
  PPH21_GROSS_UP: 'PPh 21 (Gross Up)',
  ADDITIONAL_CHARGES: 'Biaya Tambahan / Lainnya',
};

export function InvoiceSettingsTab() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Settings form state
  const [form, setForm] = useState<Omit<InvoiceAdjustmentSettings, 'updatedAt'>>({
    defaultPph21Enabled: DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.defaultPph21Enabled,
    defaultPph21RatePercent: DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.defaultPph21RatePercent,
    defaultPph21IncludeAdditionalCharges:
      DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.defaultPph21IncludeAdditionalCharges,
    defaultDiscountEnabled: DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.defaultDiscountEnabled,
    defaultDiscountType: DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.defaultDiscountType,
    defaultDiscountPercentage: DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.defaultDiscountPercentage,
    defaultDiscountFixedAmount: DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.defaultDiscountFixedAmount,
    pdfDisplay: sanitizePdfAdjustmentDisplay(DEFAULT_INVOICE_ADJUSTMENT_SETTINGS.pdfDisplay),
  });
  const [rateText, setRateText] = useState('2,5');
  const [discountPctText, setDiscountPctText] = useState('0');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Templates state
  const [templates, setTemplates] = useState<InvoiceChargeTemplate[]>([]);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplEffect, setTplEffect] = useState<InvoiceAdditionalChargeEffect>('ADD');
  const [tplAmount, setTplAmount] = useState(0);
  const [tplIncludeGrossUp, setTplIncludeGrossUp] = useState(false);
  const [tplNotes, setTplNotes] = useState('');
  const [tplActive, setTplActive] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);
  const [tplMsg, setTplMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const bundle = await api.getInvoiceSettingsBundle();
      setForm({
        defaultPph21Enabled: bundle.settings.defaultPph21Enabled,
        defaultPph21RatePercent: bundle.settings.defaultPph21RatePercent,
        defaultPph21IncludeAdditionalCharges: bundle.settings.defaultPph21IncludeAdditionalCharges,
        defaultDiscountEnabled: bundle.settings.defaultDiscountEnabled,
        defaultDiscountType: bundle.settings.defaultDiscountType,
        defaultDiscountPercentage: bundle.settings.defaultDiscountPercentage,
        defaultDiscountFixedAmount: bundle.settings.defaultDiscountFixedAmount,
        pdfDisplay: sanitizePdfAdjustmentDisplay(bundle.settings.pdfDisplay),
      });
      setRateText(formatIndonesianRate(bundle.settings.defaultPph21RatePercent, 4));
      setDiscountPctText(formatIndonesianRate(bundle.settings.defaultDiscountPercentage, 4));
      setTemplates(bundle.templates);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat pengaturan penyesuaian Invoice.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Live PDF table preview sample using Rp10.000.000
  const samplePreviewRows = useMemo(() => {
    const sampleCalc = calculateInvoiceAdjustments(10_000_000, {
      pph21GrossUp: {
        enabled: true,
        ratePercent:
          form.defaultPph21RatePercent > 0 && form.defaultPph21RatePercent < 100
            ? form.defaultPph21RatePercent
            : 2.5,
        includeAdditionalChargesByDefault: false,
        taxBaseMode: 'NET_PLUS_TAXABLE_CHARGES',
        customLabel: '',
        taxBase: 0,
        amount: 0,
      },
      discount: {
        enabled: true,
        type: 'PERCENTAGE',
        percentage: 10,
        fixedAmount: 0,
        computedAmount: 0,
        customLabel: '',
      },
      additionalCharges: [
        {
          id: 'sample_1',
          name: 'Biaya Administrasi & Materai',
          amount: 250_000,
          includeInGrossUp: false,
          notes: '',
          sortOrder: 0,
        },
      ],
    });
    return {
      rows: buildPdfAdjustmentRows(sampleCalc, form.pdfDisplay),
      grandTotal: sampleCalc.summary.grandTotal,
    };
  }, [form.defaultPph21RatePercent, form.pdfDisplay]);

  const handleMoveRowOrder = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= form.pdfDisplay.rowOrder.length) return;
    const nextOrder = [...form.pdfDisplay.rowOrder];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    setForm((prev) => ({
      ...prev,
      pdfDisplay: { ...prev.pdfDisplay, rowOrder: nextOrder },
    }));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const saved = await api.saveInvoiceAdjustmentSettings(form);
      setForm({
        defaultPph21Enabled: saved.defaultPph21Enabled,
        defaultPph21RatePercent: saved.defaultPph21RatePercent,
        defaultPph21IncludeAdditionalCharges: saved.defaultPph21IncludeAdditionalCharges,
        defaultDiscountEnabled: saved.defaultDiscountEnabled,
        defaultDiscountType: saved.defaultDiscountType,
        defaultDiscountPercentage: saved.defaultDiscountPercentage,
        defaultDiscountFixedAmount: saved.defaultDiscountFixedAmount,
        pdfDisplay: saved.pdfDisplay,
      });
      setSettingsMsg({
        type: 'ok',
        text: 'Pengaturan penyesuaian Invoice tersimpan. Perubahan berlaku untuk Invoice baru & Draft, tanpa mengubah Invoice Final sebelumnya.',
      });
    } catch (err) {
      setSettingsMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan Invoice.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const resetTemplateForm = () => {
    setEditingTemplateId(null);
    setTplName('');
    setTplEffect('ADD');
    setTplAmount(0);
    setTplIncludeGrossUp(false);
    setTplNotes('');
    setTplActive(true);
  };

  const startEditTemplate = (tpl: InvoiceChargeTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplName(tpl.name);
    setTplEffect(tpl.defaultEffect === 'SUBTRACT' ? 'SUBTRACT' : 'ADD');
    setTplAmount(tpl.defaultAmount);
    setTplIncludeGrossUp(tpl.defaultIncludeInGrossUp);
    setTplNotes(tpl.defaultNotes);
    setTplActive(tpl.isActive);
    setTplMsg(null);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTemplate || !tplName.trim()) return;
    setSavingTemplate(true);
    setTplMsg(null);
    try {
      const saved = await api.saveInvoiceChargeTemplate({
        id: editingTemplateId ?? undefined,
        name: tplName.trim(),
        defaultEffect: tplEffect,
        defaultAmount: tplAmount,
        defaultIncludeInGrossUp: tplIncludeGrossUp,
        defaultNotes: tplNotes.trim(),
        isActive: tplActive,
      });
      setTemplates((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        const next = exists ? prev.map((t) => (t.id === saved.id ? saved : t)) : [...prev, saved];
        return next.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
      });
      resetTemplateForm();
      setTplMsg({
        type: 'ok',
        text: `Template "${saved.name}" berhasil disimpan.`,
      });
    } catch (err) {
      setTplMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan template biaya tambahan.',
      });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setDeletingTemplateId(id);
    setTplMsg(null);
    try {
      await api.deleteInvoiceChargeTemplate(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      if (editingTemplateId === id) resetTemplateForm();
      setTplMsg({ type: 'ok', text: 'Template biaya tambahan berhasil dihapus.' });
    } catch (err) {
      setTplMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus template.',
      });
    } finally {
      setDeletingTemplateId(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 animate-pulse space-y-4">
        <div className="h-5 bg-[var(--color-background)] rounded w-56" />
        <div className="h-24 bg-[var(--color-background)] rounded-xl" />
        <div className="h-24 bg-[var(--color-background)] rounded-xl" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-[var(--color-danger)]/30 bg-[var(--color-surface)] p-6 space-y-3">
        <p className="text-sm text-[var(--color-danger)]">{loadError}</p>
        <button
          type="button"
          onClick={loadData}
          className="px-4 py-2 rounded-xl bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-xs font-medium"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  return (
    <div id="panel-invoice" role="tabpanel" aria-labelledby="tab-invoice" className="space-y-6">
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {settingsMsg && (
          <div
            role={settingsMsg.type === 'err' ? 'alert' : 'status'}
            className={`rounded-xl px-4 py-3 text-sm flex items-start gap-2.5 ${
              settingsMsg.type === 'ok'
                ? 'bg-[var(--color-success-background)] text-[var(--color-success)]'
                : 'bg-[var(--color-danger-background)] text-[var(--color-danger)]'
            }`}
          >
            {settingsMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{settingsMsg.text}</span>
          </div>
        )}

        {/* CARD 1: PENYESUAIAN TAGIHAN DEFAULT */}
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--color-primary-soft)] text-[var(--color-primary-text)] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
                Penyesuaian Tagihan Default
              </h2>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                Nilai awal otomatis saat membuat Invoice baru. Tidak mengubah Draft atau Invoice Final yang sudah ada.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* PPh 21 Defaults */}
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/55 p-4 space-y-3">
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                Default PPh 21 (Gross Up)
              </p>
              <label className="flex items-center gap-2.5 text-xs text-[var(--color-text-secondary)] min-h-[36px]">
                <input
                  type="checkbox"
                  checked={form.defaultPph21Enabled}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, defaultPph21Enabled: e.target.checked }))
                  }
                  className="w-4 h-4 rounded accent-[var(--color-primary)]"
                />
                <span>Aktifkan PPh 21 Gross Up secara otomatis pada Invoice baru</span>
              </label>

              <div className="space-y-1">
                <label
                  htmlFor="set-pph-rate"
                  className="block text-xs font-medium text-[var(--color-text-secondary)]"
                >
                  Tarif Default PPh 21 (%)
                </label>
                <div className="relative max-w-[180px]">
                  <input
                    id="set-pph-rate"
                    type="text"
                    inputMode="decimal"
                    value={rateText}
                    onChange={(e) => {
                      setRateText(e.target.value);
                      const parsed = parseDecimalPercentInput(e.target.value);
                      if (parsed !== null) {
                        setForm((prev) => ({ ...prev, defaultPph21RatePercent: parsed }));
                      }
                    }}
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] pl-3 pr-8 py-2 text-sm text-right tabular-nums"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-muted)]">
                    %
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[var(--color-text-secondary)] min-h-[36px]">
                <input
                  type="checkbox"
                  checked={form.defaultPph21IncludeAdditionalCharges}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      defaultPph21IncludeAdditionalCharges: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 rounded accent-[var(--color-primary)]"
                />
                <span>Centang otomatis "Sertakan dalam Gross Up" untuk Biaya Tambahan baru</span>
              </label>
            </div>

            {/* Discount Defaults */}
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/55 p-4 space-y-3">
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                Default Diskon
              </p>
              <label className="flex items-center gap-2.5 text-xs text-[var(--color-text-secondary)] min-h-[36px]">
                <input
                  type="checkbox"
                  checked={form.defaultDiscountEnabled}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, defaultDiscountEnabled: e.target.checked }))
                  }
                  className="w-4 h-4 rounded accent-[var(--color-primary)]"
                />
                <span>Aktifkan Diskon secara otomatis pada Invoice baru</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="set-disc-type"
                    className="block text-xs font-medium text-[var(--color-text-secondary)]"
                  >
                    Metode Default
                  </label>
                  <select
                    id="set-disc-type"
                    value={form.defaultDiscountType}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        defaultDiscountType: e.target.value as InvoiceDiscountType,
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-2.5 py-2 text-xs min-h-[38px]"
                  >
                    <option value="PERCENTAGE">Persentase (%)</option>
                    <option value="FIXED_AMOUNT">Nominal (Rp)</option>
                  </select>
                </div>

                {form.defaultDiscountType === 'PERCENTAGE' ? (
                  <div className="space-y-1">
                    <label
                      htmlFor="set-disc-pct"
                      className="block text-xs font-medium text-[var(--color-text-secondary)]"
                    >
                      Persentase Default (%)
                    </label>
                    <input
                      id="set-disc-pct"
                      type="text"
                      inputMode="decimal"
                      value={discountPctText}
                      onChange={(e) => {
                        setDiscountPctText(e.target.value);
                        const parsed = parseDecimalPercentInput(e.target.value);
                        if (parsed !== null) {
                          setForm((prev) => ({ ...prev, defaultDiscountPercentage: parsed }));
                        }
                      }}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-sm text-right tabular-nums"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label
                      htmlFor="set-disc-fixed"
                      className="block text-xs font-medium text-[var(--color-text-secondary)]"
                    >
                      Nominal Default (Rp)
                    </label>
                    <input
                      id="set-disc-fixed"
                      type="text"
                      inputMode="numeric"
                      value={formatRupiahInputDigits(form.defaultDiscountFixedAmount)}
                      onChange={(e) => {
                        const parsed = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                        if (parsed !== null) {
                          setForm((prev) => ({ ...prev, defaultDiscountFixedAmount: parsed }));
                        }
                      }}
                      placeholder="0"
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-sm text-right tabular-nums"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* CARD 2: KUSTOMISASI TAMPILAN PDF INVOICE */}
        <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--color-primary-soft)] text-[var(--color-primary-text)] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
                Tampilan Penyesuaian pada Tabel PDF Invoice
              </h2>
              <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                Sesuaikan format baris tambahan sebelum baris Total. Perubahan tidak memengaruhi Invoice Final historis.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              {/* Toggle options */}
              <div className="space-y-2">
                {(
                  [
                    {
                      key: 'showSubtotalOnPdf' as const,
                      label: 'Tampilkan baris Subtotal sebelum baris penyesuaian',
                    },
                    {
                      key: 'showDiscountPercentOnPdf' as const,
                      label: 'Tampilkan persentase pada label Diskon (contoh: Diskon (10%))',
                    },
                    {
                      key: 'showGrossUpPercentOnPdf' as const,
                      label: 'Tampilkan tarif pada label PPh 21 (contoh: PPh 21 (gross up 2,5%))',
                    },
                    {
                      key: 'showMinusSignOnDiscount' as const,
                      label: 'Tampilkan tanda minus (−) di depan nominal Diskon pada kolom Biaya',
                    },
                    {
                      key: 'hideZeroAdjustments' as const,
                      label: 'Sembunyikan baris penyesuaian bernilai Rp0 pada PDF',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2.5 text-xs text-[var(--color-text-secondary)] min-h-[32px]"
                  >
                    <input
                      type="checkbox"
                      checked={form.pdfDisplay[item.key]}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          pdfDisplay: {
                            ...prev.pdfDisplay,
                            [item.key]: e.target.checked,
                          },
                        }))
                      }
                      className="w-4 h-4 rounded accent-[var(--color-primary)] shrink-0"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>

              {/* Custom labels */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--color-divider)]">
                <div className="space-y-1">
                  <label
                    htmlFor="pdf-lbl-pph"
                    className="block text-xs font-medium text-[var(--color-text-secondary)]"
                  >
                    Label PPh 21
                  </label>
                  <input
                    id="pdf-lbl-pph"
                    type="text"
                    value={form.pdfDisplay.pph21Label}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        pdfDisplay: { ...prev.pdfDisplay, pph21Label: e.target.value.slice(0, 80) },
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="pdf-lbl-disc"
                    className="block text-xs font-medium text-[var(--color-text-secondary)]"
                  >
                    Label Diskon
                  </label>
                  <input
                    id="pdf-lbl-disc"
                    type="text"
                    value={form.pdfDisplay.discountLabel}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        pdfDisplay: {
                          ...prev.pdfDisplay,
                          discountLabel: e.target.value.slice(0, 80),
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="pdf-lbl-sub"
                    className="block text-xs font-medium text-[var(--color-text-secondary)]"
                  >
                    Label Subtotal
                  </label>
                  <input
                    id="pdf-lbl-sub"
                    type="text"
                    value={form.pdfDisplay.subtotalLabel}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        pdfDisplay: {
                          ...prev.pdfDisplay,
                          subtotalLabel: e.target.value.slice(0, 80),
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Row order */}
              <div className="space-y-2 pt-2 border-t border-[var(--color-divider)]">
                <p className="text-xs font-medium text-[var(--color-text-secondary)]">
                  Urutan Baris Penyesuaian di Tabel PDF
                </p>
                <div className="space-y-1.5">
                  {form.pdfDisplay.rowOrder.map((kind, idx) => (
                    <div
                      key={kind}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-background)]/55 px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-[var(--color-text-primary)]">
                        {idx + 1}. {ROW_KIND_LABELS[kind]}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveRowOrder(idx, -1)}
                          aria-label={`Naikkan urutan ${ROW_KIND_LABELS[kind]}`}
                          className="p-1 rounded hover:bg-[var(--color-surface)] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === form.pdfDisplay.rowOrder.length - 1}
                          onClick={() => handleMoveRowOrder(idx, 1)}
                          aria-label={`Turunkan urutan ${ROW_KIND_LABELS[kind]}`}
                          className="p-1 rounded hover:bg-[var(--color-surface)] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Live PDF Row Structure Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/60 p-4 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                  Simulasi Susunan Baris PDF (Contoh Jasa Rp10.000.000)
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse font-serif bg-white text-[#111827] border border-[#334E68]">
                    <thead>
                      <tr className="bg-[#D6E7FA] text-[#0F172A]">
                        <th className="border border-[#334E68] px-2 py-1.5 w-9 text-center">No.</th>
                        <th className="border border-[#334E68] px-2 py-1.5 text-center">Keterangan</th>
                        <th className="border border-[#334E68] px-2 py-1.5 text-center w-28">Biaya</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-[#334E68] px-2 py-1.5 text-center">1.</td>
                        <td className="border border-[#334E68] px-2 py-1.5">Jasa Pembuatan Akta</td>
                        <td className="border border-[#334E68] px-2 py-1.5 text-center tabular-nums">
                          Rp10.000.000
                        </td>
                      </tr>
                      {samplePreviewRows.rows.map((r, i) => (
                        <tr key={`${r.kind}_${i}`}>
                          <td
                            colSpan={2}
                            className={`border border-[#334E68] px-2 py-1.5 text-left ${
                              r.isSubtotal ? 'font-bold' : ''
                            }`}
                          >
                            {r.label}
                          </td>
                          <td
                            className={`border border-[#334E68] px-2 py-1.5 text-center tabular-nums ${
                              r.isSubtotal ? 'font-bold' : ''
                            }`}
                          >
                            {r.amountText}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[#E3EDF9] font-bold">
                        <td colSpan={2} className="border border-[#334E68] px-2 py-1.5 text-center">
                          Total
                        </td>
                        <td className="border border-[#334E68] px-2 py-1.5 text-center tabular-nums">
                          {formatRupiah(samplePreviewRows.grandTotal)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--color-divider)] flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-[var(--color-primary-foreground)] text-sm font-medium transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Invoice'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* CARD 3: TEMPLATE BIAYA TAMBAHAN (OTHER) */}
      <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--color-primary-soft)] text-[var(--color-primary-text)] flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
              Template Biaya Tambahan
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Simpan jenis biaya tambahan yang sering ditagihkan ke klien (contoh: Biaya Administrasi, Materai &amp; Kurir, Biaya Legalisasi) agar dapat dipilih cepat di editor Invoice.
            </p>
          </div>
        </div>

        {tplMsg && (
          <div
            role={tplMsg.type === 'err' ? 'alert' : 'status'}
            className={`rounded-xl px-4 py-3 text-xs flex items-center gap-2 ${
              tplMsg.type === 'ok'
                ? 'bg-[var(--color-success-background)] text-[var(--color-success)]'
                : 'bg-[var(--color-danger-background)] text-[var(--color-danger)]'
            }`}
          >
            <span>{tplMsg.text}</span>
          </div>
        )}

        <form
          onSubmit={handleSaveTemplate}
          className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/55 p-4 space-y-3"
        >
          <p className="text-xs font-semibold text-[var(--color-text-primary)]">
            {editingTemplateId ? 'Ubah Template Biaya Tambahan' : 'Tambah Template Baru'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4 space-y-1">
              <label
                htmlFor="tpl-charge-name"
                className="block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Nama Biaya / Pengurang <span className="text-[var(--color-danger)]">*</span>
              </label>
              <input
                id="tpl-charge-name"
                type="text"
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value.slice(0, 160))}
                placeholder={
                  tplEffect === 'SUBTRACT'
                    ? 'Contoh: Uang Muka (DP), Potongan PPh 23'
                    : 'Contoh: Biaya Administrasi & Materai'
                }
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="tpl-charge-effect"
                className="block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Efek ke Tagihan
              </label>
              <select
                id="tpl-charge-effect"
                value={tplEffect}
                onChange={(e) => setTplEffect(e.target.value === 'SUBTRACT' ? 'SUBTRACT' : 'ADD')}
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-2.5 py-2 text-sm"
              >
                <option value="ADD">+ Menambah Tagihan</option>
                <option value="SUBTRACT">− Mengurangi Tagihan</option>
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label
                htmlFor="tpl-charge-amount"
                className="block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Nominal Default (Rp)
              </label>
              <input
                id="tpl-charge-amount"
                type="text"
                inputMode="numeric"
                value={formatRupiahInputDigits(tplAmount)}
                onChange={(e) => {
                  const parsed = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                  if (parsed !== null) setTplAmount(parsed);
                }}
                placeholder="0"
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-sm text-right tabular-nums"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label
                htmlFor="tpl-charge-notes"
                className="block text-xs font-medium text-[var(--color-text-secondary)]"
              >
                Catatan Default (Opsional)
              </label>
              <input
                id="tpl-charge-notes"
                type="text"
                value={tplNotes}
                onChange={(e) => setTplNotes(e.target.value.slice(0, 300))}
                placeholder="Catatan internal..."
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                <input
                  type="checkbox"
                  checked={tplIncludeGrossUp}
                  onChange={(e) => setTplIncludeGrossUp(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--color-primary)]"
                />
                <span>Sertakan dalam Dasar Perhitungan Gross Up</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                <input
                  type="checkbox"
                  checked={tplActive}
                  onChange={(e) => setTplActive(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--color-primary)]"
                />
                <span>Aktif</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              {editingTemplateId && (
                <button
                  type="button"
                  onClick={resetTemplateForm}
                  className="px-3.5 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-xs font-medium text-[var(--color-text-secondary)]"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={savingTemplate || !tplName.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-[var(--color-primary-foreground)] text-xs font-medium disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {savingTemplate
                    ? 'Menyimpan...'
                    : editingTemplateId
                      ? 'Simpan Perubahan'
                      : 'Tambah Template'}
                </span>
              </button>
            </div>
          </div>
        </form>

        {templates.length === 0 ? (
          <p className="text-xs text-[var(--color-text-muted)] text-center py-4">
            Belum ada template biaya tambahan tersimpan.
          </p>
        ) : (
          <div className="divide-y divide-[var(--color-divider)] border border-[var(--color-border)] rounded-xl overflow-hidden">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="px-4 py-3 bg-[var(--color-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-sm font-medium text-[var(--color-text-primary)]">
                      {tpl.name}
                    </span>
                    <span
                      className={`text-xs font-semibold tabular-nums ${
                        tpl.defaultEffect === 'SUBTRACT'
                          ? 'text-[var(--color-danger)]'
                          : 'text-[var(--color-primary-text)]'
                      }`}
                    >
                      {tpl.defaultEffect === 'SUBTRACT' ? '−' : '+'}
                      {formatRupiah(tpl.defaultAmount)}
                    </span>
                    <span className="text-[11px] text-[var(--color-text-muted)]">
                      · {tpl.defaultEffect === 'SUBTRACT' ? 'Mengurangi Tagihan' : 'Menambah Tagihan'}
                    </span>
                    {!tpl.isActive && (
                      <span className="text-[11px] text-[var(--color-text-muted)]">· Nonaktif</span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
                    {tpl.defaultIncludeInGrossUp
                      ? 'Masuk dasar perhitungan PPh 21 Gross Up'
                      : 'Tidak masuk dasar perhitungan PPh 21 Gross Up'}
                    {tpl.defaultNotes ? ` · ${tpl.defaultNotes}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditTemplate(tpl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-background)]"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingTemplateId === tpl.id}
                    onClick={() => handleDeleteTemplate(tpl.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-background)] disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
