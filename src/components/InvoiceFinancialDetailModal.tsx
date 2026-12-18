import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Download,
  History,
  Lock,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useAppearance } from '../contexts/AppearanceContext';
import { api } from '../lib/api';
import { getContextualCopy } from '../shared/appearanceRegistry';
import {
  formatIndonesianLongDate,
  formatIndonesianShortDate,
  formatRupiah,
  formatRupiahInputDigits,
  getJakartaTodayIso,
  parseRupiahInteger,
  sanitizePdfFilename,
} from '../shared/domain';
import {
  COST_STATUS_LABELS,
  formatIndonesianPercent,
  PAYMENT_STATUS_LABELS,
} from '../shared/financialDomain';
import { formatIndonesianRate } from '../shared/invoiceAdjustmentDomain';
import type {
  BankAccount,
  CapitalCostItem,
  CostStatus,
  CostTemplate,
  EnrichedInvoiceFinancial,
  ExpenseCategory,
  FinancialAuditLog,
} from '../shared/types';
import {
  CapitalCostEditorSection,
  rowsFromCapitalCostItems,
  type EditableCostRow,
} from './CapitalCostEditorSection';

export type InvoiceModalTab = 'summary' | 'costs' | 'payments' | 'audit';

interface InvoiceFinancialDetailModalProps {
  invoice: EnrichedInvoiceFinancial;
  initialTab?: InvoiceModalTab;
  categories: ExpenseCategory[];
  templates: CostTemplate[];
  bankAccounts: BankAccount[];
  auditLogs: FinancialAuditLog[];
  onRefresh: () => Promise<void>;
  onCategoryCreated: (cat: ExpenseCategory) => void;
  onSaved?: (message: string) => void;
  onClose: () => void;
}

export function InvoiceFinancialDetailModal({
  invoice,
  initialTab = 'summary',
  categories,
  templates,
  bankAccounts,
  auditLogs,
  onRefresh,
  onCategoryCreated,
  onSaved,
  onClose,
}: InvoiceFinancialDetailModalProps) {
  const { activeConfig, triggerCelebration } = useAppearance();
  const [tab, setTab] = useState<InvoiceModalTab>(initialTab);

  // Lock background page scroll on mobile while modal is open so touch scrolling stays inside modal
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Cost editing state
  const [costRows, setCostRows] = useState<EditableCostRow[]>(() =>
    rowsFromCapitalCostItems(invoice.financial.costItems),
  );
  const [costStatus, setCostStatus] = useState<CostStatus>(invoice.financial.costStatus);
  const [internalNote, setInternalNote] = useState<string>(invoice.financial.internalNote);
  const [savingCosts, setSavingCosts] = useState(false);
  const [costFeedback, setCostFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Payment creation state
  const [payDate, setPayDate] = useState(getJakartaTodayIso());
  const [payAmount, setPayAmount] = useState(
    invoice.remainingReceivable > 0 ? invoice.remainingReceivable : 0,
  );
  const [payMethod, setPayMethod] = useState('Transfer Bank');
  const [payBankId, setPayBankId] = useState(() => {
    const def = bankAccounts.find((b) => b.isActive && b.isDefault) || bankAccounts.find((b) => b.isActive);
    return def?.id || '';
  });
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [savingPay, setSavingPay] = useState(false);
  const [cancellingPayId, setCancellingPayId] = useState<string | null>(null);
  const [confirmCancelPayId, setConfirmCancelPayId] = useState<string | null>(null);
  const [payFeedback, setPayFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const invoiceLogs = useMemo(
    () => auditLogs.filter((l) => l.invoiceId === invoice.document.id),
    [auditLogs, invoice.document.id],
  );

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const filename = sanitizePdfFilename(invoice.document.type, invoice.document.letterNumber);
      await api.downloadFinalPdf(invoice.document.id, filename);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSaveCosts = async () => {
    if (savingCosts) return;
    setSavingCosts(true);
    setCostFeedback(null);
    try {
      const resolvedItems: CapitalCostItem[] = [];
      const updatedRows = [...costRows];

      for (let i = 0; i < updatedRows.length; i++) {
        const row = updatedRows[i];
        let catId = row.categoryId;
        let catName = row.categoryName;

        if (row.categoryId === '__OTHER__') {
          const customLabel = row.customName.trim() || 'Lainnya';
          if (row.saveAsNewCategory && customLabel && customLabel !== 'Lainnya') {
            const created = await api.createExpenseCategory({
              scope: 'MODAL',
              name: customLabel,
            });
            catId = created.id;
            catName = created.name;
            onCategoryCreated(created);
            updatedRows[i] = {
              ...row,
              categoryId: created.id,
              categoryName: created.name,
              customName: '',
              saveAsNewCategory: false,
            };
          } else {
            catId = 'cat_modal_other';
            catName = customLabel;
          }
        }

        resolvedItems.push({
          id: row.id,
          categoryId: catId,
          categoryName: catName,
          amount: row.amount,
          note: row.note.trim(),
        });
      }

      setCostRows(updatedRows);

      await api.saveInvoiceCosts({
        invoiceId: invoice.document.id,
        costItems: resolvedItems,
        costStatus,
        internalNote,
        expectedVersion: invoice.financial.version > 0 ? invoice.financial.version : undefined,
      });

      await onRefresh();
      onSaved?.(
        `Biaya modal ${invoice.document.letterNumber} berhasil disimpan ke Dasbor Keuangan.`,
      );
      onClose();
    } catch (err) {
      setCostFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan biaya modal.',
      });
    } finally {
      setSavingCosts(false);
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPay) return;
    setSavingPay(true);
    setPayFeedback(null);
    try {
      const bank = bankAccounts.find((b) => b.id === payBankId);
      const paidSnapshot = payAmount;
      await api.createInvoicePayment({
        invoiceId: invoice.document.id,
        paymentDate: payDate,
        amount: paidSnapshot,
        paymentMethod: payMethod,
        bankAccountId: bank?.id || '',
        bankAccountLabel: bank ? `${bank.bankName} ${bank.accountNumber}` : '',
        referenceNumber: payRef,
        note: payNote,
      });
      setPayAmount(0);
      setPayRef('');
      setPayNote('');
      await onRefresh();
      const payCopy = getContextualCopy(activeConfig.themeId, 'success_payment');
      triggerCelebration({
        title: payCopy.title,
        subtitle: `${invoice.document.letterNumber} · ${formatRupiah(paidSnapshot)}`,
      });
      onSaved?.(
        `Pembayaran ${invoice.document.letterNumber} sebesar ${formatRupiah(paidSnapshot)} berhasil dicatat.`,
      );
      onClose();
    } catch (err) {
      setPayFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat pembayaran.',
      });
    } finally {
      setSavingPay(false);
    }
  };

  const handleCancelPayment = async (paymentId: string) => {
    setCancellingPayId(paymentId);
    setPayFeedback(null);
    try {
      await api.cancelInvoicePayment(paymentId);
      setConfirmCancelPayId(null);
      await onRefresh();
      setPayFeedback({ type: 'ok', text: 'Catatan pembayaran dibatalkan.' });
    } catch (err) {
      setPayFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membatalkan pembayaran.',
      });
    } finally {
      setCancellingPayId(null);
    }
  };

  const paymentBadgeClass =
    invoice.paymentStatus === 'LUNAS' || invoice.paymentStatus === 'LEBIH_BAYAR'
      ? 'bg-[#E6F6F0] text-[#0E6245]'
      : invoice.paymentStatus === 'DIBAYAR_SEBAGIAN'
        ? 'bg-[#FEF5E7] text-[#9A5B06]'
        : 'bg-slate-100 text-[#172A3A]/75';

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inv-fin-modal-title"
      className="fixed inset-0 z-[60] bg-[#172A3A]/55 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      <div className="bg-white rounded-t-[20px] sm:rounded-[20px] border border-slate-200 shadow-xl w-full max-w-3xl h-[92dvh] sm:h-auto sm:max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="inv-fin-modal-title" className="text-base sm:text-lg font-semibold text-[#172A3A] truncate">
                {invoice.document.letterNumber}
              </h2>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#E6F6F0] text-[#0E6245]">
                Final
              </span>
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${paymentBadgeClass}`}>
                {PAYMENT_STATUS_LABELS[invoice.paymentStatus]}
              </span>
            </div>
            <p className="text-xs text-[#172A3A]/70 truncate">
              {invoice.document.clientName} · {formatIndonesianLongDate(invoice.document.documentDate)}
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium text-[#172A3A] hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{downloadingPdf ? 'Mengunduh...' : 'PDF Invoice'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail keuangan invoice"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="w-4.5 h-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="shrink-0 px-4 sm:px-6 pt-2.5 sm:pt-3 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto bg-[#F8FAFC]">
          {(
            [
              { id: 'summary', label: 'Detail Keuangan' },
              { id: 'costs', label: `Kelola Biaya Modal (${invoice.financial.costItems.length})` },
              { id: 'payments', label: `Pembayaran (${invoice.payments.length})` },
              { id: 'audit', label: `Riwayat Audit (${invoiceLogs.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 sm:px-3.5 py-2 rounded-t-xl text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'border-[#12695E] text-[#12695E] bg-white'
                  : 'border-transparent text-[#172A3A]/65 hover:text-[#172A3A]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-5">
          {tab === 'summary' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3">
                  <p className="text-[11px] text-[#172A3A]/65">Total Tagihan</p>
                  <p className="text-sm font-bold text-[#172A3A] tabular-nums mt-1">
                    {formatRupiah(invoice.document.totalAmount)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3">
                  <p className="text-[11px] text-[#172A3A]/65">Total Biaya Modal</p>
                  <p className="text-sm font-bold text-[#172A3A] tabular-nums mt-1">
                    {formatRupiah(invoice.financial.totalCostAmount)}
                  </p>
                </div>
                <div
                  className={`rounded-xl border p-3 ${
                    invoice.isLoss
                      ? 'bg-[#FEF2F2] border-red-200'
                      : 'bg-[#E6F6F0]/80 border-emerald-200/80'
                  }`}
                >
                  <p className="text-[11px] text-[#172A3A]/75">
                    {invoice.isEstimatedProfit ? 'Estimasi Keuntungan' : 'Keuntungan Invoice'}
                  </p>
                  <p
                    className={`text-sm font-bold tabular-nums mt-1 ${
                      invoice.isLoss ? 'text-[#991B1B]' : 'text-[#0E6245]'
                    }`}
                  >
                    {formatRupiah(invoice.profit)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3">
                  <p className="text-[11px] text-[#172A3A]/65">Profit Margin</p>
                  <p className="text-sm font-bold text-[#12695E] tabular-nums mt-1">
                    {invoice.marginPercent === null
                      ? '—'
                      : `${formatIndonesianPercent(invoice.marginPercent)}%`}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#172A3A]/65">Perihal Invoice</span>
                  <span className="font-medium text-[#172A3A] text-right max-w-md">
                    {invoice.document.subject}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#172A3A]/65">Status Pencatatan Modal</span>
                  <span className="font-semibold text-[#172A3A]">
                    {COST_STATUS_LABELS[invoice.financial.costStatus]}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#172A3A]/65">Pembayaran Diterima</span>
                  <span className="font-semibold text-[#0E6245] tabular-nums">
                    {formatRupiah(invoice.paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#172A3A]/65">Sisa Piutang</span>
                  <span className="font-semibold text-[#9A5B06] tabular-nums">
                    {formatRupiah(invoice.remainingReceivable)}
                  </span>
                </div>
                {invoice.financial.internalNote && (
                  <div className="pt-2 border-t border-slate-100">
                    <span className="text-[#172A3A]/65 block">Catatan Internal:</span>
                    <span className="text-[#172A3A]">{invoice.financial.internalNote}</span>
                  </div>
                )}
              </div>

              {(invoice.adjustmentSummary.discountAmount > 0 ||
                invoice.adjustmentSummary.grossUpAmount > 0 ||
                invoice.adjustmentSummary.additionalChargesTotal !== 0 ||
                (invoice.document.invoiceAdjustments?.additionalCharges || []).some(
                  (c) => c.amount > 0,
                )) && (
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/50 p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-[var(--color-text-primary)]">
                      Rincian Penyesuaian Tagihan Invoice
                    </h3>
                    <span className="text-[11px] text-[var(--color-text-muted)]">
                      Terpisah dari Biaya Modal Internal
                    </span>
                  </div>

                  <div className="space-y-1.5 tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--color-text-secondary)]">Subtotal Nilai Jasa</span>
                      <span className="font-medium text-[var(--color-text-primary)]">
                        {formatRupiah(invoice.adjustmentSummary.subtotal)}
                      </span>
                    </div>

                    {invoice.adjustmentSummary.discountAmount > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--color-text-secondary)]">
                          Diskon
                          {invoice.document.invoiceAdjustments?.discount.type === 'PERCENTAGE'
                            ? ` (${formatIndonesianRate(invoice.document.invoiceAdjustments.discount.percentage)}%)`
                            : ' (Nominal)'}
                        </span>
                        <span className="font-semibold text-[var(--color-danger)]">
                          -{formatRupiah(invoice.adjustmentSummary.discountAmount)}
                        </span>
                      </div>
                    )}

                    {invoice.adjustmentSummary.discountAmount > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--color-text-secondary)]">
                          Nilai Jasa Setelah Diskon
                        </span>
                        <span className="font-medium text-[var(--color-text-primary)]">
                          {formatRupiah(invoice.adjustmentSummary.netServiceAmount)}
                        </span>
                      </div>
                    )}

                    {invoice.adjustmentSummary.grossUpAmount > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[var(--color-text-secondary)]">
                          PPh 21 Gross Up
                          {invoice.document.invoiceAdjustments?.pph21GrossUp
                            ? ` (${formatIndonesianRate(invoice.document.invoiceAdjustments.pph21GrossUp.ratePercent)}% · DPP ${formatRupiah(invoice.adjustmentSummary.grossUpTaxBase)})`
                            : ''}
                        </span>
                        <span className="font-semibold text-[var(--color-primary-text)]">
                          +{formatRupiah(invoice.adjustmentSummary.grossUpAmount)}
                        </span>
                      </div>
                    )}

                    {(invoice.adjustmentSummary.additionalChargesTotal !== 0 ||
                      (invoice.document.invoiceAdjustments?.additionalCharges || []).some(
                        (c) => c.amount > 0,
                      )) && (
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--color-text-secondary)]">
                            Biaya / Penyesuaian Lainnya (Neto)
                          </span>
                          <span
                            className={`font-semibold ${
                              invoice.adjustmentSummary.additionalChargesTotal < 0
                                ? 'text-[var(--color-danger)]'
                                : 'text-[var(--color-text-primary)]'
                            }`}
                          >
                            {invoice.adjustmentSummary.additionalChargesTotal < 0
                              ? `−${formatRupiah(Math.abs(invoice.adjustmentSummary.additionalChargesTotal))}`
                              : `+${formatRupiah(invoice.adjustmentSummary.additionalChargesTotal)}`}
                          </span>
                        </div>
                        {(invoice.document.invoiceAdjustments?.additionalCharges || [])
                          .filter((c) => c.amount > 0 || c.name.trim())
                          .map((c) => {
                            const isSub = c.effect === 'SUBTRACT';
                            return (
                              <div
                                key={c.id}
                                className="pl-3 flex items-center justify-between gap-2 text-[11px] text-[var(--color-text-muted)]"
                              >
                                <span className="truncate">
                                  • {c.name || (isSub ? 'Pengurang Lainnya' : 'Biaya Tambahan')}
                                  {isSub ? ' (pengurang)' : ''}
                                  {c.includeInGrossUp ? ' (masuk DPP Gross Up)' : ''}
                                </span>
                                <span
                                  className={`shrink-0 tabular-nums ${
                                    isSub ? 'text-[var(--color-danger)]' : ''
                                  }`}
                                >
                                  {isSub ? `−${formatRupiah(c.amount)}` : `+${formatRupiah(c.amount)}`}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    <div className="pt-2 border-t border-[var(--color-divider)] flex justify-between gap-2 font-bold text-[var(--color-text-primary)]">
                      <span>Grand Total Invoice</span>
                      <span>{formatRupiah(invoice.adjustmentSummary.grandTotal)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#172A3A]">Rincian Pos Biaya Modal</h3>
                  <button
                    type="button"
                    onClick={() => setTab('costs')}
                    className="text-xs font-semibold text-[#12695E] hover:underline"
                  >
                    Ubah Biaya Modal →
                  </button>
                </div>
                {invoice.financial.costItems.length === 0 ? (
                  <p className="text-xs text-[#172A3A]/65 bg-[#F8FAFC] rounded-xl p-3">
                    Belum ada pos biaya modal dicatat.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 text-xs">
                    {invoice.financial.costItems.map((it) => (
                      <div key={it.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[#172A3A]">{it.categoryName}</p>
                          {it.note && <p className="text-[#172A3A]/60">{it.note}</p>}
                        </div>
                        <span className="font-semibold text-[#172A3A] tabular-nums shrink-0">
                          {formatRupiah(it.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'costs' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#F3F6F9] px-3.5 py-2.5 text-xs text-[#172A3A]/80 flex items-start gap-2">
                <Lock className="w-4 h-4 text-[#12695E] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Perubahan biaya modal dapat dilakukan kapan saja meski Invoice sudah Final. Nomor Invoice, nilai tagihan resmi, tanggal dokumen, dan file PDF asli tetap terkunci dan tidak berubah.
                </span>
              </div>

              {costFeedback && (
                <div
                  role={costFeedback.type === 'err' ? 'alert' : 'status'}
                  className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                    costFeedback.type === 'ok'
                      ? 'bg-[#E6F6F0] text-[#0E6245]'
                      : 'bg-[#FEF2F2] border border-red-200 text-[#991B1B]'
                  }`}
                >
                  {costFeedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{costFeedback.text}</span>
                </div>
              )}

              <CapitalCostEditorSection
                revenueAmount={invoice.document.totalAmount}
                rows={costRows}
                costStatus={costStatus}
                internalNote={internalNote}
                categories={categories}
                templates={templates}
                onChangeRows={setCostRows}
                onChangeCostStatus={setCostStatus}
                onChangeInternalNote={setInternalNote}
                hideCollapsibleHeader
              />

              <div className="flex justify-end pt-1 pb-2">
                <button
                  type="button"
                  disabled={savingCosts}
                  onClick={handleSaveCosts}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{savingCosts ? 'Menyimpan...' : 'Simpan Biaya Modal'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3">
                  <p className="text-[#172A3A]/65">Tagihan Invoice</p>
                  <p className="font-bold text-[#172A3A] tabular-nums mt-0.5">
                    {formatRupiah(invoice.document.totalAmount)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#E6F6F0]/70 p-3">
                  <p className="text-[#172A3A]/65">Sudah Dibayar</p>
                  <p className="font-bold text-[#0E6245] tabular-nums mt-0.5">
                    {formatRupiah(invoice.paidAmount)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#FEF5E7]/80 p-3">
                  <p className="text-[#172A3A]/65">Sisa Piutang</p>
                  <p className="font-bold text-[#9A5B06] tabular-nums mt-0.5">
                    {formatRupiah(invoice.remainingReceivable)}
                  </p>
                </div>
              </div>

              {payFeedback && (
                <div
                  role={payFeedback.type === 'err' ? 'alert' : 'status'}
                  className={`rounded-xl px-3.5 py-2.5 text-xs ${
                    payFeedback.type === 'ok'
                      ? 'bg-[#E6F6F0] text-[#0E6245]'
                      : 'bg-[#FEF2F2] border border-red-200 text-[#991B1B]'
                  }`}
                >
                  {payFeedback.text}
                </div>
              )}

              <form
                onSubmit={handleCreatePayment}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3"
              >
                <h3 className="text-xs font-semibold text-[#172A3A] flex items-center gap-1.5">
                  <Banknote className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                  <span>Catat Pembayaran Baru (Penuh / Cicilan)</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="pay-date" className="block text-xs font-medium text-[#172A3A]/80">
                      Tanggal Pembayaran
                    </label>
                    <input
                      id="pay-date"
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pay-amount" className="block text-xs font-medium text-[#172A3A]/80">
                      Nominal Pembayaran (Rp)
                    </label>
                    <input
                      id="pay-amount"
                      type="text"
                      inputMode="numeric"
                      value={formatRupiahInputDigits(payAmount)}
                      onChange={(e) => {
                        const parsed = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                        if (parsed !== null) setPayAmount(parsed);
                      }}
                      placeholder="0"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-right tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pay-method" className="block text-xs font-medium text-[#172A3A]/80">
                      Metode Pembayaran
                    </label>
                    <select
                      id="pay-method"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="Tunai">Tunai</option>
                      <option value="QRIS">QRIS</option>
                      <option value="Virtual Account">Virtual Account</option>
                      <option value="Cek / Giro">Cek / Giro</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="pay-bank" className="block text-xs font-medium text-[#172A3A]/80">
                      Rekening Tujuan (Opsional)
                    </label>
                    <select
                      id="pay-bank"
                      value={payBankId}
                      onChange={(e) => setPayBankId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">— Tanpa pilihan rekening —</option>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bankName} — {b.accountNumber}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Nomor referensi / bukti transfer (opsional)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="Catatan pembayaran (misal: Termin 1 / Pelunasan)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPay || payAmount <= 0}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{savingPay ? 'Menyimpan...' : 'Catat Pembayaran'}</span>
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[#172A3A]">Riwayat Pembayaran Tercatat</h3>
                {invoice.payments.length === 0 ? (
                  <p className="text-xs text-[#172A3A]/65 bg-[#F8FAFC] rounded-xl p-3">
                    Belum ada pembayaran tercatat untuk Invoice ini.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden text-xs">
                    {invoice.payments.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-[#172A3A] tabular-nums">
                            {formatRupiah(p.amount)} · {p.paymentMethod}
                          </p>
                          <p className="text-[#172A3A]/65">
                            {formatIndonesianShortDate(p.paymentDate)}
                            {p.bankAccountLabel ? ` · ${p.bankAccountLabel}` : ''}
                            {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                          </p>
                          {p.note && <p className="text-[#172A3A]/75">{p.note}</p>}
                        </div>
                        {confirmCancelPayId === p.id ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={cancellingPayId === p.id}
                              onClick={() => handleCancelPayment(p.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#991B1B] text-white font-medium"
                            >
                              Ya, Batalkan
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelPayId(null)}
                              className="px-2 py-1 rounded-lg border border-slate-300"
                            >
                              Tutup
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelPayId(p.id)}
                            aria-label="Batalkan pembayaran"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#991B1B] hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'audit' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-[#172A3A]/70">
                <History className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                <span>Riwayat permanen setiap perubahan biaya modal atau pembayaran pada Invoice ini.</span>
              </div>
              {invoiceLogs.length === 0 ? (
                <p className="text-xs text-[#172A3A]/65 bg-[#F8FAFC] rounded-xl p-4">
                  Belum ada catatan audit tersimpan.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                  {invoiceLogs.map((log) => (
                    <div key={log.id} className="p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#172A3A]">{log.summary}</span>
                        <span className="text-[11px] text-[#172A3A]/60 tabular-nums shrink-0">
                          {log.changedAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#172A3A]/70 tabular-nums">
                        Oleh: {log.actorName} · Nominal: {formatRupiah(log.previousAmount)} →{' '}
                        <strong>{formatRupiah(log.newAmount)}</strong>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
