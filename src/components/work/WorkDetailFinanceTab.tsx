import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  FilePlus2,
  History,
  Link2,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  Unlink,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  formatIndonesianShortDate,
  formatRupiah,
  formatRupiahInputDigits,
  getJakartaTodayIso,
  parseRupiahInteger,
} from '../../shared/domain';
import { formatIndonesianPercent, PAYMENT_STATUS_LABELS } from '../../shared/financialDomain';
import type {
  EnrichedWorkItem,
  NotaryDocument,
  WorkActualCost,
  WorkBudgetRevision,
  WorkCostAllocation,
  WorkDataBundle,
  WorkEstimatedCostItem,
  WorkInvoicePrefillPayload,
} from '../../shared/types';
import { validateWorkCostAllocations } from '../../shared/workDomain';
import { WorkBudgetBar } from './WorkBadges';

interface WorkDetailFinanceTabProps {
  bundle: WorkDataBundle;
  enriched: EnrichedWorkItem;
  budgetRevisions: WorkBudgetRevision[];
  onCreateDocumentFromWork: (prefill: WorkInvoicePrefillPayload) => void;
  onOpenExistingDocument: (doc: NotaryDocument) => void;
  onRefresh: () => Promise<void>;
}

export function WorkDetailFinanceTab({
  bundle,
  enriched,
  budgetRevisions,
  onCreateDocumentFromWork,
  onOpenExistingDocument,
  onRefresh,
}: WorkDetailFinanceTabProps) {
  const { work, financialSummary: fs } = enriched;
  const modalCategories = useMemo(
    () => bundle.expenseCategories.filter((c) => c.scope === 'MODAL' && c.isActive),
    [bundle.expenseCategories],
  );

  // Link existing invoice modal
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [finErr, setFinErr] = useState<string | null>(null);

  // Budget revision modal
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetItemsDraft, setBudgetItemsDraft] = useState<WorkEstimatedCostItem[]>([]);
  const [budgetReason, setBudgetReason] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);

  // Direct actual capital cost modal
  const [costModalOpen, setCostModalOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<WorkActualCost | null>(null);
  const [costForm, setCostForm] = useState({
    categoryId: modalCategories[0]?.id || 'cat_modal_pnbp',
    categoryName: modalCategories[0]?.name || 'Voucher PNBP',
    name: '',
    amount: 0,
    expenseDate: getJakartaTodayIso(),
    paymentMethod: 'Transfer Bank',
    note: '',
    allocations: [] as WorkCostAllocation[],
  });
  const [savingCost, setSavingCost] = useState(false);

  // Payment modal for linked final invoice
  const [payInvoiceId, setPayInvoiceId] = useState<string | null>(null);
  const [payForm, setPayForm] = useState({
    paymentDate: getJakartaTodayIso(),
    amount: 0,
    paymentMethod: 'Transfer Bank',
    referenceNumber: '',
    note: '',
  });
  const [savingPay, setSavingPay] = useState(false);

  const directWorkCosts = useMemo(
    () =>
      bundle.workActualCosts.filter(
        (c) => c.workId === work.id && c.costStatus !== 'DIBATALKAN',
      ),
    [bundle.workActualCosts, work.id],
  );

  // Invoices already locked to ANY active work link
  const lockedInvoiceIds = useMemo(
    () =>
      new Set(
        bundle.invoiceLinks
          .filter((l) => l.linkStatus === 'ACTIVE')
          .map((l) => l.invoiceId),
      ),
    [bundle.invoiceLinks],
  );

  const linkableDocuments = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return bundle.documents.filter((d) => {
      if (lockedInvoiceIds.has(d.id)) return false;
      if (!q) return true;
      return (
        d.letterNumber.toLowerCase().includes(q) ||
        d.clientName.toLowerCase().includes(q) ||
        d.subject.toLowerCase().includes(q)
      );
    });
  }, [bundle.documents, lockedInvoiceIds, linkSearch]);

  const handleLinkInvoice = async (invoiceId: string) => {
    setLinkingId(invoiceId);
    setFinErr(null);
    try {
      await api.linkInvoiceToWork(work.id, invoiceId);
      setLinkModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFinErr(err instanceof Error ? err.message : 'Gagal menautkan invoice.');
    } finally {
      setLinkingId(null);
    }
  };

  const handleUnlink = async (invoiceId: string) => {
    await api.unlinkInvoiceFromWork(work.id, invoiceId);
    await onRefresh();
  };

  const handleSaveBudgetRevision = async () => {
    setSavingBudget(true);
    setFinErr(null);
    try {
      await api.updateWorkBudgetRevision({
        workId: work.id,
        items: budgetItemsDraft,
        reason: budgetReason || 'Penyesuaian anggaran biaya modal',
      });
      setBudgetModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFinErr(err instanceof Error ? err.message : 'Gagal memperbarui anggaran.');
    } finally {
      setSavingBudget(false);
    }
  };

  const openCostModal = (existing?: WorkActualCost) => {
    setFinErr(null);
    if (existing) {
      setEditingCost(existing);
      setCostForm({
        categoryId: existing.categoryId,
        categoryName: existing.categoryName,
        name: existing.name,
        amount: existing.amount,
        expenseDate: existing.expenseDate,
        paymentMethod: existing.paymentMethod,
        note: existing.note,
        allocations: existing.allocations.map((a) => ({ ...a })),
      });
    } else {
      setEditingCost(null);
      setCostForm({
        categoryId: modalCategories[0]?.id || 'cat_modal_pnbp',
        categoryName: modalCategories[0]?.name || 'Voucher PNBP',
        name: '',
        amount: 0,
        expenseDate: getJakartaTodayIso(),
        paymentMethod: 'Transfer Bank',
        note: '',
        allocations: [],
      });
    }
    setCostModalOpen(true);
  };

  const handleSaveWorkActualCost = async (e: React.FormEvent) => {
    e.preventDefault();
    setFinErr(null);
    const val = validateWorkCostAllocations(costForm.amount, costForm.allocations);
    if (!val.valid) {
      setFinErr(val.error || 'Alokasi melebihi nominal biaya modal.');
      return;
    }
    setSavingCost(true);
    try {
      await api.saveWorkActualCost({
        id: editingCost?.id,
        workId: work.id,
        categoryId: costForm.categoryId,
        categoryName: costForm.categoryName,
        name: costForm.name.trim(),
        amount: costForm.amount,
        expenseDate: costForm.expenseDate,
        paymentMethod: costForm.paymentMethod,
        note: costForm.note,
        allocations: costForm.allocations.filter((a) => a.amount > 0),
      });
      setCostModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFinErr(err instanceof Error ? err.message : 'Gagal menyimpan biaya modal.');
    } finally {
      setSavingCost(false);
    }
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoiceId || payForm.amount <= 0) return;
    setSavingPay(true);
    try {
      await api.createInvoicePayment({
        invoiceId: payInvoiceId,
        paymentDate: payForm.paymentDate,
        amount: payForm.amount,
        paymentMethod: payForm.paymentMethod,
        referenceNumber: payForm.referenceNumber,
        note: payForm.note,
      });
      setPayInvoiceId(null);
      await onRefresh();
    } finally {
      setSavingPay(false);
    }
  };

  const buildPrefill = (docType: 'INVOICE' | 'KWITANSI'): WorkInvoicePrefillPayload => ({
    workId: work.id,
    workNumber: work.workNumber,
    workName: work.workName,
    type: docType,
    clientName: work.clientSnapshot.name,
    subject: work.workName,
    lineItems: [
      {
        description: `${work.workCategoryNameSnapshot} — ${work.workName}`,
        amount: fs.effectiveServiceValue,
      },
    ],
    estimatedCostItems: work.estimatedCostItems.map((c) => ({
      id: c.id,
      categoryId: c.categoryId,
      categoryName: c.categoryName,
      amount: c.amount,
      note: c.note,
    })),
  });

  return (
    <div className="space-y-5">
      {finErr && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-[#991B1B] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{finErr}</span>
        </div>
      )}

      {/* Non-Double Counting & Provisional Profit Notice */}
      <div className="rounded-2xl border border-[#12695E]/25 bg-[#12695E]/[0.05] px-4 py-3 text-xs text-[#172A3A]/85 leading-relaxed">
        <strong>Integritas Akuntansi Notara:</strong> Nilai Estimasi Jasa dan Draft tidak menambah omzet Dasbor Keuangan. Omzet resmi hanya berasal dari <strong>Invoice Final</strong>, dan biaya modal langsung pada pekerjaan ini tidak digandakan dengan biaya modal pada Invoice.
        {fs.isProvisionalProfit && (
          <span className="block mt-1 font-medium text-amber-800">
            Catatan: Pekerjaan ini belum memiliki Invoice Final (atau masih terdapat draft), sehingga keuntungan aktual masih bersifat sementara.
          </span>
        )}
      </div>

      {/* 12 Financial KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {[
          { label: 'Estimasi Nilai Jasa', val: formatRupiah(fs.estimatedServiceValue) },
          {
            label: 'Nilai Jasa Disepakati',
            val: fs.agreedServiceValue !== null ? formatRupiah(fs.agreedServiceValue) : '—',
          },
          { label: 'Total Invoice Final', val: formatRupiah(fs.totalInvoiceFinal) },
          { label: 'Invoice Draft', val: formatRupiah(fs.totalInvoiceDraft) },
          { label: 'Belum Ditagihkan', val: formatRupiah(fs.unbilledValue) },
          { label: 'Estimasi Biaya Modal', val: formatRupiah(fs.estimatedModalCost) },
          { label: 'Modal Aktual Total', val: formatRupiah(fs.totalActualModalCost) },
          {
            label: fs.budgetOverrun > 0 ? 'Kelebihan Anggaran' : 'Sisa Anggaran Modal',
            val: formatRupiah(fs.budgetOverrun > 0 ? fs.budgetOverrun : fs.budgetRemaining),
            tone: fs.budgetOverrun > 0 ? 'text-[#991B1B]' : 'text-[#0E6245]',
          },
          { label: 'Pembayaran Diterima', val: formatRupiah(fs.paymentsReceived) },
          { label: 'Sisa Piutang', val: formatRupiah(fs.remainingReceivable) },
          {
            label: 'Keuntungan (Invoice - Modal)',
            val: formatRupiah(fs.invoiceBasedProfit),
            tone: fs.invoiceBasedProfit >= 0 ? 'text-[#0E6245]' : 'text-[#991B1B]',
          },
          {
            label: 'Profit Margin',
            val: fs.profitMarginPercent === null ? '—' : formatIndonesianPercent(fs.profitMarginPercent),
          },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200/90 bg-white p-3.5">
            <p className="text-[11px] text-[#172A3A]/60">{k.label}</p>
            <p className={`text-base font-bold mt-1 tabular-nums ${k.tone || 'text-[#172A3A]'}`}>
              {k.val}
            </p>
          </div>
        ))}
      </div>

      {/* Budget Monitoring & Category Comparison */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#172A3A]">
              Pemantauan Anggaran Modal Pekerjaan
            </h3>
            <p className="text-xs text-[#172A3A]/65">
              Peringatan otomatis aktif pada ambang batas {bundle.settings.overBudgetWarningPercent}% dari estimasi anggaran.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setBudgetItemsDraft(work.estimatedCostItems.map((c) => ({ ...c })));
              setBudgetReason('');
              setBudgetModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-medium hover:bg-slate-50"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Revisi Anggaran Modal</span>
          </button>
        </div>

        <WorkBudgetBar summary={fs} />

        {fs.categoryBudgetComparisons.length > 0 && (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8FAFC] border-y border-slate-200 text-[#172A3A]/75">
                <tr>
                  <th className="px-3 py-2 font-semibold">Kategori Biaya Modal</th>
                  <th className="px-3 py-2 font-semibold text-right">Estimasi</th>
                  <th className="px-3 py-2 font-semibold text-right">Realisasi Aktual</th>
                  <th className="px-3 py-2 font-semibold text-right">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {fs.categoryBudgetComparisons.map((row) => (
                  <tr key={row.categoryId}>
                    <td className="px-3 py-2 font-medium text-[#172A3A]">{row.categoryName}</td>
                    <td className="px-3 py-2 text-right">{formatRupiah(row.estimatedAmount)}</td>
                    <td className="px-3 py-2 text-right">{formatRupiah(row.actualAmount)}</td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        row.difference < 0 ? 'text-[#991B1B]' : 'text-[#0E6245]'
                      }`}
                    >
                      {formatRupiah(row.difference)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {budgetRevisions.length > 0 && (
          <details className="pt-2 border-t border-slate-100 text-xs">
            <summary className="cursor-pointer font-medium text-[#12695E] inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Riwayat Revisi Anggaran ({budgetRevisions.length})</span>
            </summary>
            <ul className="mt-2 space-y-1.5 pl-4 text-[11px] text-[#172A3A]/75 tabular-nums">
              {budgetRevisions.map((r) => (
                <li key={r.id}>
                  <strong>{formatIndonesianShortDate(r.changedAt.slice(0, 10))}</strong>:{' '}
                  {formatRupiah(r.previousAmount)} → {formatRupiah(r.newAmount)} ({r.reason})
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {/* Linked Invoices & Kwitansi */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#172A3A]">
              Invoice &amp; Kwitansi Terhubung
            </h3>
            <p className="text-xs text-[#172A3A]/65">
              Satu Invoice hanya dapat terhubung sebagai invoice utama ke satu pekerjaan agar omzet tidak pernah ganda.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLinkSearch('');
                setLinkModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium hover:bg-slate-50"
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hubungkan Invoice Existing</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateDocumentFromWork(buildPrefill('KWITANSI'))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium hover:bg-slate-50"
            >
              <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Buat Kwitansi</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateDocumentFromWork(buildPrefill('INVOICE'))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium"
            >
              <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Buat Invoice</span>
            </button>
          </div>
        </div>

        {fs.linkedInvoices.length === 0 &&
        fs.linkedDraftDocuments.length === 0 &&
        fs.linkedKwitansiDocuments.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#172A3A]/55">
            Belum ada Invoice atau Kwitansi terhubung dengan pekerjaan ini.
          </p>
        ) : (
          <div className="space-y-3">
            {fs.linkedInvoices.map((inv) => (
              <div
                key={inv.document.id}
                className="rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#172A3A]">
                      Invoice {inv.document.letterNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#0E6245] text-[10px] font-semibold">
                      Final
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">
                      {PAYMENT_STATUS_LABELS[inv.paymentStatus]}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#172A3A]/70 tabular-nums">
                    Tanggal {formatIndonesianShortDate(inv.document.documentDate)} · Omzet:{' '}
                    <strong>{formatRupiah(inv.document.totalAmount)}</strong> · Modal Invoice:{' '}
                    <strong>{formatRupiah(inv.financial.totalCostAmount)}</strong> · Dibayar:{' '}
                    <strong>{formatRupiah(inv.paidAmount)}</strong> · Sisa Piutang:{' '}
                    <strong>{formatRupiah(inv.remainingReceivable)}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {inv.remainingReceivable > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayInvoiceId(inv.document.id);
                        setPayForm({
                          paymentDate: getJakartaTodayIso(),
                          amount: inv.remainingReceivable,
                          paymentMethod: 'Transfer Bank',
                          referenceNumber: '',
                          note: '',
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] text-[11px] font-medium"
                    >
                      <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Catat Bayar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onOpenExistingDocument(inv.document);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium hover:bg-slate-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Buka</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUnlink(inv.document.id)}
                    aria-label="Putuskan tautan invoice"
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-[#991B1B]"
                  >
                    <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}

            {[...fs.linkedDraftDocuments, ...fs.linkedKwitansiDocuments].map((docObj) => (
              <div
                key={docObj.id}
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-semibold text-[#172A3A]">
                    {docObj.type} {docObj.letterNumber || '(Draft)'} · {docObj.status}
                  </p>
                  <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                    {formatRupiah(docObj.totalAmount)} · Tidak dihitung sebagai omzet sebelum Final Invoice.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenExistingDocument(docObj)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-medium"
                  >
                    Buka
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUnlink(docObj.id)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-[#991B1B]"
                  >
                    <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Direct Work Capital Costs (Non-Double-Counted) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#172A3A]">
              Biaya Modal Aktual Pekerjaan (Langsung)
            </h3>
            <p className="text-xs text-[#172A3A]/65">
              Catat biaya modal yang dikeluarkan sebelum atau di luar Invoice. Porsi yang dialokasikan ke Invoice tidak dihitung ganda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCostModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Catat Biaya Modal</span>
          </button>
        </div>

        {directWorkCosts.length === 0 ? (
          <p className="py-5 text-center text-xs text-[#172A3A]/55">
            Belum ada biaya modal langsung yang dicatat di level pekerjaan ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {directWorkCosts.map((c) => {
              const allocated = c.allocations.reduce((s, a) => s + a.amount, 0);
              return (
                <div
                  key={c.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#172A3A]">
                      {c.name}{' '}
                      <span className="font-normal text-[#172A3A]/65">({c.categoryName})</span>
                    </p>
                    <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                      {formatIndonesianShortDate(c.expenseDate)} · {c.paymentMethod} · Nominal:{' '}
                      <strong>{formatRupiah(c.amount)}</strong> · Teralokasi ke Invoice:{' '}
                      <strong>{formatRupiah(allocated)}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openCostModal(c)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteWorkActualCost(work.id, c.id);
                        await onRefresh();
                      }}
                      className="p-1.5 rounded-lg border border-red-200 text-[#991B1B] hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Link Existing Invoice */}
      {linkModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">Hubungkan Invoice atau Kwitansi Existing</h3>
              <button type="button" onClick={() => setLinkModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <input
                type="text"
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
                placeholder="Cari nomor surat, nama klien, atau perihal..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {linkableDocuments.length === 0 ? (
                  <p className="p-4 text-center text-[#172A3A]/60">Tidak ada dokumen tersedia yang belum tertaut.</p>
                ) : (
                  linkableDocuments.map((d) => (
                    <div key={d.id} className="p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#172A3A] truncate">
                          {d.type} {d.letterNumber || '(Draft)'} · {d.clientName}
                        </p>
                        <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                          {d.status} · {formatRupiah(d.totalAmount)} · {formatIndonesianShortDate(d.documentDate)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={linkingId === d.id}
                        onClick={() => void handleLinkInvoice(d.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#12695E] text-white font-medium shrink-0 disabled:opacity-50"
                      >
                        {linkingId === d.id ? '...' : 'Hubungkan'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Budget Revision */}
      {budgetModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">Revisi Estimasi Anggaran Biaya Modal</h3>
              <button type="button" onClick={() => setBudgetModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[65vh] overflow-y-auto">
              <button
                type="button"
                onClick={() =>
                  setBudgetItemsDraft((prev) => [
                    ...prev,
                    {
                      id: `eb_${Date.now()}`,
                      categoryId: modalCategories[0]?.id || 'cat_modal_pnbp',
                      categoryName: modalCategories[0]?.name || 'Voucher PNBP',
                      amount: 0,
                      note: '',
                    },
                  ])
                }
                className="text-[#12695E] font-semibold hover:underline"
              >
                + Tambah Pos Anggaran
              </button>

              {budgetItemsDraft.map((row) => (
                <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={row.categoryId}
                    onChange={(e) => {
                      const cat = modalCategories.find((c) => c.id === e.target.value);
                      setBudgetItemsDraft((prev) =>
                        prev.map((x) =>
                          x.id === row.id
                            ? { ...x, categoryId: e.target.value, categoryName: cat?.name || 'Lainnya' }
                            : x,
                        ),
                      );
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
                        setBudgetItemsDraft((prev) =>
                          prev.map((x) => (x.id === row.id ? { ...x, amount: p } : x)),
                        );
                      }
                    }}
                    className="col-span-5 rounded-lg border border-slate-300 px-2 py-1.5 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setBudgetItemsDraft((prev) => prev.filter((x) => x.id !== row.id))
                    }
                    className="col-span-1 text-slate-400 hover:text-[#991B1B]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}

              <label className="block font-medium space-y-1 pt-2">
                <span>Alasan Revisi Anggaran</span>
                <input
                  type="text"
                  value={budgetReason}
                  onChange={(e) => setBudgetReason(e.target.value)}
                  placeholder="Contoh: Penyesuaian tarif PNBP atau tambahan dokumen..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button type="button" onClick={() => setBudgetModalOpen(false)} className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs">
                Batal
              </button>
              <button
                type="button"
                disabled={savingBudget}
                onClick={() => void handleSaveBudgetRevision()}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium disabled:opacity-50"
              >
                {savingBudget ? 'Menyimpan...' : 'Simpan Revisi Anggaran'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Record/Edit Direct Work Actual Cost */}
      {costModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">
                {editingCost ? 'Edit Biaya Modal Pekerjaan' : 'Catat Biaya Modal Aktual Pekerjaan'}
              </h3>
              <button type="button" onClick={() => setCostModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveWorkActualCost} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="font-medium space-y-1">
                  <span>Kategori Biaya Modal</span>
                  <select
                    value={costForm.categoryId}
                    onChange={(e) => {
                      const cat = modalCategories.find((c) => c.id === e.target.value);
                      setCostForm((f) => ({
                        ...f,
                        categoryId: e.target.value,
                        categoryName: cat?.name || 'Lainnya',
                      }));
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    {modalCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="font-medium space-y-1">
                  <span>Tanggal Pengeluaran</span>
                  <input
                    type="date"
                    required
                    value={costForm.expenseDate}
                    onChange={(e) => setCostForm((f) => ({ ...f, expenseDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>

              <label className="block font-medium space-y-1">
                <span>Keterangan Pengeluaran *</span>
                <input
                  type="text"
                  required
                  value={costForm.name}
                  onChange={(e) => setCostForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Contoh: Pembelian voucher AHU pendirian PT..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="font-medium space-y-1">
                  <span>Nominal (Rp) *</span>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={costForm.amount ? formatRupiahInputDigits(costForm.amount) : ''}
                    onChange={(e) => {
                      const p = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                      if (p !== null) setCostForm((f) => ({ ...f, amount: p }));
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 tabular-nums"
                  />
                </label>
                <label className="font-medium space-y-1">
                  <span>Metode Pembayaran</span>
                  <input
                    type="text"
                    value={costForm.paymentMethod}
                    onChange={(e) => setCostForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>

              {fs.linkedInvoices.length > 0 && (
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3 space-y-2">
                  <p className="font-semibold text-[#172A3A]">
                    Alokasikan ke Invoice Terhubung (Opsional — Total tidak boleh melebihi {formatRupiah(costForm.amount)})
                  </p>
                  {fs.linkedInvoices.map((inv) => {
                    const existingAlloc =
                      costForm.allocations.find((a) => a.invoiceId === inv.document.id)?.amount || 0;
                    return (
                      <div key={inv.document.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{inv.document.letterNumber}</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={existingAlloc ? formatRupiahInputDigits(existingAlloc) : ''}
                          onChange={(e) => {
                            const p = parseRupiahInteger(e.target.value.replace(/[^\d]/g, '')) ?? 0;
                            setCostForm((f) => {
                              const others = f.allocations.filter(
                                (a) => a.invoiceId !== inv.document.id,
                              );
                              return {
                                ...f,
                                allocations:
                                  p > 0 ? [...others, { invoiceId: inv.document.id, amount: p }] : others,
                              };
                            });
                          }}
                          placeholder="0"
                          className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-right tabular-nums"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setCostModalOpen(false)} className="px-3.5 py-2 rounded-xl border border-slate-300">
                  Batal
                </button>
                <button type="submit" disabled={savingCost} className="px-4 py-2 rounded-xl bg-[#12695E] text-white font-medium disabled:opacity-50">
                  {savingCost ? 'Menyimpan...' : 'Simpan Biaya Modal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Record Payment */}
      {payInvoiceId && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">Catat Pembayaran Invoice</h3>
              <button type="button" onClick={() => setPayInvoiceId(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSavePayment} className="p-5 space-y-3 text-xs">
              <label className="block font-medium space-y-1">
                <span>Tanggal Pembayaran</span>
                <input
                  type="date"
                  required
                  value={payForm.paymentDate}
                  onChange={(e) => setPayForm((f) => ({ ...f, paymentDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block font-medium space-y-1">
                <span>Nominal Diterima (Rp)</span>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={payForm.amount ? formatRupiahInputDigits(payForm.amount) : ''}
                  onChange={(e) => {
                    const p = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                    if (p !== null) setPayForm((f) => ({ ...f, amount: p }));
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 tabular-nums"
                />
              </label>
              <label className="block font-medium space-y-1">
                <span>Metode Pembayaran</span>
                <input
                  type="text"
                  value={payForm.paymentMethod}
                  onChange={(e) => setPayForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block font-medium space-y-1">
                <span>Nomor Referensi / Catatan</span>
                <input
                  type="text"
                  value={payForm.note}
                  onChange={(e) => setPayForm((f) => ({ ...f, note: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setPayInvoiceId(null)} className="px-3.5 py-2 rounded-xl border border-slate-300">
                  Batal
                </button>
                <button type="submit" disabled={savingPay} className="px-4 py-2 rounded-xl bg-[#12695E] text-white font-medium disabled:opacity-50">
                  {savingPay ? 'Menyimpan...' : 'Simpan Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
