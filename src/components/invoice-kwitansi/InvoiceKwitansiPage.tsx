import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ChevronDown,
  Download,
  FilePenLine,
  FilePlus2,
  FileText,
  LayoutGrid,
  Plus,
  ReceiptText,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAppearance } from '../../contexts/AppearanceContext';
import { api } from '../../lib/api';
import {
  formatIndonesianFullDayDate,
  getJakartaTodayIso,
  sanitizePdfFilename,
} from '../../shared/domain';
import { buildEnrichedFinalInvoices } from '../../shared/financialDomain';
import {
  buildDuplicateDraftPayload,
  buildExtendedArchiveFilename,
  computeOverviewDocumentCounts,
  computeRecentDocuments,
  type InvoiceKwitansiPresetFilter,
  type InvoiceKwitansiTab,
} from '../../shared/invoiceKwitansiDomain';
import type {
  DashboardSummary,
  DocumentPayload,
  DocumentType,
  EnrichedInvoiceFinancial,
  ExpenseCategory,
  FinancialDataBundle,
  NotaryDocument,
  WorkItem,
} from '../../shared/types';
import { NotaraMascot } from '../appearance/NotaraMascot';
import {
  InvoiceFinancialDetailModal,
  type InvoiceModalTab,
} from '../InvoiceFinancialDetailModal';
import { InvoiceMonthlyActivitySection } from '../monthly-report/InvoiceMonthlyActivitySection';
import { PdfCanvasPreview } from '../PdfCanvasPreview';
import { InvoiceKwitansiArchiveTab } from './InvoiceKwitansiArchiveTab';
import { InvoiceKwitansiDraftTab } from './InvoiceKwitansiDraftTab';
import { InvoiceKwitansiListTab } from './InvoiceKwitansiListTab';
import { InvoiceKwitansiOverviewTab } from './InvoiceKwitansiOverviewTab';

interface InvoiceKwitansiPageProps {
  activeTab: InvoiceKwitansiTab;
  presetFilter?: InvoiceKwitansiPresetFilter;
  onChangeTab: (tab: InvoiceKwitansiTab, preset?: InvoiceKwitansiPresetFilter) => void;
  onCreateDocument: (docType: DocumentType) => void;
  onOpenDocument: (doc: NotaryDocument) => void;
  onOpenLinkedWork: (workId: string) => void;
}

const TABS: Array<{
  id: InvoiceKwitansiTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutGrid },
  { id: 'invoice', label: 'Invoice', icon: FileText },
  { id: 'kwitansi', label: 'Kwitansi', icon: ReceiptText },
  { id: 'draft', label: 'Draft', icon: FilePenLine },
  { id: 'archive', label: 'Arsip PDF', icon: Archive },
];

export function InvoiceKwitansiPage({
  activeTab,
  presetFilter,
  onChangeTab,
  onCreateDocument,
  onOpenDocument,
  onOpenLinkedWork,
}: InvoiceKwitansiPageProps) {
  const { activeConfig, tokens } = useAppearance();
  const jakartaToday = getJakartaTodayIso();

  // Core shared Firestore data
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [documents, setDocuments] = useState<NotaryDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cross-module enrichment (Financial, Work Management, Monthly Report)
  const [financialBundle, setFinancialBundle] = useState<FinancialDataBundle | null>(null);
  const [workByInvoiceId, setWorkByInvoiceId] = useState<Record<string, WorkItem>>({});
  const [monthlyRecordedInvoiceIds, setMonthlyRecordedInvoiceIds] = useState<Set<string>>(
    () => new Set(),
  );

  // Header mobile "+ Buat Baru" dropdown
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);

  // Busy & toast states
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingMonthlyArchive, setDownloadingMonthlyArchive] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Quick PDF Preview Modal state
  const [previewDoc, setPreviewDoc] = useState<NotaryDocument | null>(null);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);

  // Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<NotaryDocument | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Cross-module Financial Detail Modal (Biaya Modal / Pembayaran)
  const [selectedFinancialModal, setSelectedFinancialModal] = useState<{
    invoiceId: string;
    tab: InvoiceModalTab;
  } | null>(null);

  // Cross-module Monthly Report Activity Modal
  const [monthlyActivityDoc, setMonthlyActivityDoc] = useState<NotaryDocument | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Close mobile "+ Buat Baru" menu on outside click / Escape
  useEffect(() => {
    if (!createMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [createMenuOpen]);

  const mountedRef = useRef(true);
  const loadInFlightRef = useRef(false);
  const queuedRefreshRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadAllData = useCallback(async (isRefresh = false) => {
    if (loadInFlightRef.current) {
      if (isRefresh) queuedRefreshRef.current = true;
      return;
    }
    loadInFlightRef.current = true;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      // Stage 1: Core Invoice & Kwitansi data (2 lightweight queries)
      const [summaryData, docsData] = await Promise.all([
        api.getDashboardSummary(),
        api.listDocuments(),
      ]);

      if (!mountedRef.current) return;
      setSummary(summaryData);
      setDocuments(docsData.documents);
      setLoading(false);

      // Stage 2: Cross-module enrichment loaded sequentially using lightweight endpoints
      // to keep Firestore Watch stream targets low and prevent concurrent target bursts.
      try {
        const finData = await api.getFinancialDataBundle();
        if (mountedRef.current) setFinancialBundle(finData);
      } catch {
        // Non-blocking enrichment
      }

      try {
        const workIndex = await api.getWorkInvoiceLinksIndex();
        if (mountedRef.current) setWorkByInvoiceId(workIndex);
      } catch {
        // Non-blocking enrichment
      }

      try {
        const recordedIds = await api.getMonthlyRecordedInvoiceIds();
        if (mountedRef.current) setMonthlyRecordedInvoiceIds(new Set(recordedIds));
      } catch {
        // Non-blocking enrichment
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Gagal memuat data Invoice & Kwitansi.');
      }
    } finally {
      loadInFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
        if (queuedRefreshRef.current) {
          queuedRefreshRef.current = false;
          void loadAllData(true);
        }
      }
    }
  }, []);

  useEffect(() => {
    void loadAllData(false);
  }, [loadAllData]);

  // Quick PDF Preview Loader
  useEffect(() => {
    if (!previewDoc) {
      setPreviewBytes(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }

    const controller = new AbortController();
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewBytes(null);

    const run = async () => {
      try {
        if (previewDoc.status === 'FINAL') {
          const bytes = await api.fetchFinalPdfBytes(previewDoc.id, controller.signal);
          if (!controller.signal.aborted) setPreviewBytes(bytes);
        } else {
          const payload: DocumentPayload = {
            id: previewDoc.id,
            type: previewDoc.type,
            letterNumber: previewDoc.letterNumber,
            clientName: previewDoc.clientName,
            recipientName: previewDoc.recipientName,
            city: previewDoc.city,
            documentDate: previewDoc.documentDate,
            items:
              previewDoc.items.length > 0
                ? previewDoc.items
                : [{ description: '', amount: 0 }],
            terbilang: previewDoc.terbilang,
            subject: previewDoc.subject,
            selectedBankIds: previewDoc.selectedBankIds || [],
            includeStamp: previewDoc.includeStamp,
          };
          const bytes = await api.fetchPreviewPdfBytes(payload, controller.signal);
          if (!controller.signal.aborted) setPreviewBytes(bytes);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setPreviewError(err instanceof Error ? err.message : 'Gagal memuat pratinjau PDF.');
        }
      } finally {
        if (!controller.signal.aborted) setPreviewLoading(false);
      }
    };

    void run();
    return () => controller.abort();
  }, [previewDoc, previewNonce]);

  const counts = useMemo(
    () => computeOverviewDocumentCounts(documents, summary?.jakartaToday || jakartaToday),
    [documents, summary?.jakartaToday, jakartaToday],
  );

  const recentDocuments = useMemo(
    () => computeRecentDocuments(documents, 10),
    [documents],
  );

  const invoiceCountTotal = useMemo(
    () => documents.filter((d) => d.type === 'INVOICE').length,
    [documents],
  );
  const kwitansiCountTotal = useMemo(
    () => documents.filter((d) => d.type === 'KWITANSI').length,
    [documents],
  );

  const enrichedFinancialById = useMemo<Record<string, EnrichedInvoiceFinancial>>(() => {
    if (!financialBundle) return {};
    const enrichedList = buildEnrichedFinalInvoices(
      documents,
      financialBundle.invoiceFinancials,
      financialBundle.payments,
    );
    const out: Record<string, EnrichedInvoiceFinancial> = {};
    for (const item of enrichedList) {
      out[item.document.id] = item;
    }
    return out;
  }, [financialBundle, documents]);

  const activeFinancialInvoice = useMemo(() => {
    if (!selectedFinancialModal) return null;
    return enrichedFinancialById[selectedFinancialModal.invoiceId] || null;
  }, [selectedFinancialModal, enrichedFinancialById]);

  const handleDownloadPdf = async (doc: NotaryDocument) => {
    if (doc.status !== 'FINAL' || downloadingId) return;
    setDownloadingId(doc.id);
    try {
      const filename = sanitizePdfFilename(doc.type, doc.letterNumber);
      await api.downloadFinalPdf(doc.id, filename);
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh berkas PDF final.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadCurrentMonthArchive = async () => {
    if (downloadingMonthlyArchive || counts.monthlyFinalTotal === 0) return;
    setDownloadingMonthlyArchive(true);
    try {
      const monthKey = counts.currentMonthKey;
      const filename = buildExtendedArchiveFilename({
        mode: 'monthly',
        periodValue: monthKey,
        startDate: `${monthKey}-01`,
        endDateInclusive: counts.jakartaToday,
        type: 'ALL',
      });
      await api.downloadArchiveZip('monthly', monthKey, 'ALL', filename);
      setToast({
        type: 'ok',
        text: `Arsip PDF bulan ${counts.currentMonthRangeDisplay} berhasil diunduh.`,
      });
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh arsip PDF bulan ini.',
      });
    } finally {
      setDownloadingMonthlyArchive(false);
    }
  };

  const handleDuplicateDocument = async (source: NotaryDocument) => {
    if (duplicatingId) return;
    setDuplicatingId(source.id);
    try {
      const payload = buildDuplicateDraftPayload(source, jakartaToday);
      const res = await api.saveDraft(payload);
      setToast({
        type: 'ok',
        text: `${source.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'} berhasil diduplikasi sebagai Draft baru.`,
      });
      onOpenDocument(res.document);
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menduplikasi dokumen.',
      });
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      if (deleteTarget.status === 'DRAFT') {
        await api.deleteDraft(deleteTarget.id);
      } else {
        await api.deleteDocument(deleteTarget.id);
      }
      setDeleteTarget(null);
      setToast({
        type: 'ok',
        text: 'Dokumen berhasil dihapus.',
      });
      await loadAllData(true);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus dokumen.');
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenFinancialModal = (invoiceId: string, tab: 'costs' | 'payments') => {
    if (!enrichedFinancialById[invoiceId]) {
      setToast({
        type: 'err',
        text: 'Data keuangan untuk invoice ini sedang dimuat. Silakan coba sesaat lagi.',
      });
      return;
    }
    setSelectedFinancialModal({ invoiceId, tab });
  };

  const handleCategoryCreated = (cat: ExpenseCategory) => {
    setFinancialBundle((prev) => {
      if (!prev) return prev;
      if (prev.categories.some((c) => c.id === cat.id)) return prev;
      return { ...prev, categories: [...prev.categories, cat] };
    });
  };

  const showBannerMascot =
    activeConfig.mascot.enabled &&
    activeConfig.mascot.mascotId !== 'none' &&
    activeConfig.mascot.placements.welcomeBanner &&
    activeConfig.mascot.placements.dashboard;

  const tabCountBadge = (tabId: InvoiceKwitansiTab): number | null => {
    if (loading) return null;
    if (tabId === 'invoice') return invoiceCountTotal;
    if (tabId === 'kwitansi') return kwitansiCountTotal;
    if (tabId === 'draft') return counts.totalDrafts;
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Header Banner (consistent with Dasbor Keuangan, Work Management, Laporan Bulanan) */}
      <section
        className="relative overflow-visible p-5 sm:p-6 text-white"
        style={{
          background: 'var(--color-banner-gradient)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-white/80 tabular-nums">
              {summary?.jakartaDateFormatted || formatIndonesianFullDayDate(jakartaToday)} · WIB
            </p>
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-white [text-wrap:balance]">
              Invoice &amp; Kwitansi
            </h1>
            <p className="text-xs sm:text-sm text-white/85 max-w-2xl leading-relaxed">
              Kelola tagihan, bukti pembayaran, dan arsip penerbitan dalam satu ruang kerja terintegrasi.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {showBannerMascot && (
              <div className="hidden xl:block shrink-0">
                <NotaraMascot
                  mascotId={activeConfig.mascot.mascotId}
                  expression="holding-document"
                  size={52}
                  accentColor={activeConfig.mascot.accentColor || tokens.primaryHex}
                  mascotName={activeConfig.mascot.mascotName}
                  animated={
                    activeConfig.mascot.animationEnabled &&
                    activeConfig.animation.mascotAnimation &&
                    activeConfig.animation.mode !== 'off' &&
                    activeConfig.animation.mode !== 'reduced'
                  }
                />
              </div>
            )}

            {/* Desktop Dual Action Buttons */}
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => onCreateDocument('KWITANSI')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/25 transition-colors whitespace-nowrap min-h-[42px]"
                style={{ borderRadius: 'var(--radius-button)' }}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Buat Kwitansi</span>
              </button>

              <button
                type="button"
                onClick={() => onCreateDocument('INVOICE')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white text-slate-900 hover:bg-white/90 transition-colors whitespace-nowrap min-h-[42px]"
                style={{ borderRadius: 'var(--radius-button)' }}
              >
                <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                <span>Buat Invoice</span>
              </button>
            </div>

            {/* Mobile Compact "+ Buat Baru" Dropdown */}
            <div ref={createMenuRef} className="relative sm:hidden w-full">
              <button
                type="button"
                onClick={() => setCreateMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={createMenuOpen}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-white text-slate-900 min-h-[44px]"
                style={{ borderRadius: 'var(--radius-button)' }}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Buat Baru</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${createMenuOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {createMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 right-0 mt-1.5 py-1.5 border shadow-xl z-40"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-border)',
                    borderRadius: 'var(--radius-card)',
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      onCreateDocument('INVOICE');
                    }}
                    className="w-full px-4 py-3 text-left text-xs font-medium flex items-center gap-2.5 min-h-[44px]"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    <FileText
                      className="w-4 h-4 shrink-0"
                      style={{ color: 'var(--color-primary-text)' }}
                      aria-hidden="true"
                    />
                    <span>Buat Invoice</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      onCreateDocument('KWITANSI');
                    }}
                    className="w-full px-4 py-3 text-left text-xs font-medium flex items-center gap-2.5 min-h-[44px]"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    <ReceiptText
                      className="w-4 h-4 shrink-0"
                      style={{ color: 'var(--color-primary-text)' }}
                      aria-hidden="true"
                    />
                    <span>Buat Kwitansi</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Horizontal Tab Bar (Zero Reload, Horizontal Scroll Only Within Tab Area on Mobile) */}
      <div
        className="border-b flex items-center justify-between gap-3"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div
          role="tablist"
          aria-label="Navigasi tab Invoice dan Kwitansi"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const badge = tabCountBadge(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeTab(tab.id)}
                className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                style={{
                  borderColor: active ? 'var(--color-primary)' : 'transparent',
                  color: active ? 'var(--color-primary-text)' : 'var(--color-text-secondary)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
                {badge !== null && (
                  <span
                    className="text-xs tabular-nums"
                    style={{
                      color: active ? 'var(--color-primary-text)' : 'var(--color-text-muted)',
                    }}
                  >
                    ({badge})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadAllData(true)}
          disabled={refreshing}
          title="Muat ulang data"
          aria-label="Muat ulang data Invoice dan Kwitansi"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border mb-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text-secondary)',
            borderRadius: 'var(--radius-button)',
          }}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Feedback Toast / Error Banner */}
      {toast && (
        <div
          role={toast.type === 'err' ? 'alert' : 'status'}
          className="px-4 py-3 border text-xs flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor:
              toast.type === 'err'
                ? 'var(--color-danger, #DC2626)'
                : 'var(--color-success, #16A34A)',
            color:
              toast.type === 'err'
                ? 'var(--color-danger, #DC2626)'
                : 'var(--color-success, #16A34A)',
            borderRadius: 'var(--radius-card)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {toast.type === 'err' ? (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="p-1 opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-danger, #DC2626)',
            color: 'var(--color-danger, #DC2626)',
            borderRadius: 'var(--radius-card)',
          }}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAllData(true)}
            className="px-3 py-1.5 font-medium border self-start sm:self-auto"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-primary)',
              borderRadius: 'var(--radius-button)',
            }}
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Active Tab Content */}
      {activeTab === 'overview' && (
        <InvoiceKwitansiOverviewTab
          summary={summary}
          counts={counts}
          recentDocuments={recentDocuments}
          loading={loading}
          downloadingId={downloadingId}
          downloadingMonthlyArchive={downloadingMonthlyArchive}
          onJumpToTab={onChangeTab}
          onOpenDocument={onOpenDocument}
          onPreviewDocument={setPreviewDoc}
          onDownloadPdf={handleDownloadPdf}
          onRequestDelete={setDeleteTarget}
          onDownloadCurrentMonthArchive={handleDownloadCurrentMonthArchive}
          onCreateInvoice={() => onCreateDocument('INVOICE')}
        />
      )}

      {activeTab === 'invoice' && (
        <InvoiceKwitansiListTab
          mode="invoice"
          documents={documents}
          loading={loading}
          presetFilter={presetFilter}
          enrichedFinancialById={enrichedFinancialById}
          workByInvoiceId={workByInvoiceId}
          monthlyRecordedInvoiceIds={monthlyRecordedInvoiceIds}
          downloadingId={downloadingId}
          duplicatingId={duplicatingId}
          onCreateNew={() => onCreateDocument('INVOICE')}
          onOpenDocument={onOpenDocument}
          onPreviewDocument={setPreviewDoc}
          onDownloadPdf={handleDownloadPdf}
          onDuplicateDocument={handleDuplicateDocument}
          onRequestDelete={setDeleteTarget}
          onOpenFinancialModal={handleOpenFinancialModal}
          onOpenMonthlyActivityModal={setMonthlyActivityDoc}
          onOpenLinkedWork={onOpenLinkedWork}
        />
      )}

      {activeTab === 'kwitansi' && (
        <InvoiceKwitansiListTab
          mode="kwitansi"
          documents={documents}
          loading={loading}
          presetFilter={presetFilter}
          enrichedFinancialById={enrichedFinancialById}
          workByInvoiceId={workByInvoiceId}
          monthlyRecordedInvoiceIds={monthlyRecordedInvoiceIds}
          downloadingId={downloadingId}
          duplicatingId={duplicatingId}
          onCreateNew={() => onCreateDocument('KWITANSI')}
          onOpenDocument={onOpenDocument}
          onPreviewDocument={setPreviewDoc}
          onDownloadPdf={handleDownloadPdf}
          onDuplicateDocument={handleDuplicateDocument}
          onRequestDelete={setDeleteTarget}
        />
      )}

      {activeTab === 'draft' && (
        <InvoiceKwitansiDraftTab
          documents={documents}
          loading={loading}
          presetFilter={presetFilter}
          duplicatingId={duplicatingId}
          onContinueDraft={onOpenDocument}
          onPreviewDocument={setPreviewDoc}
          onDuplicateDocument={handleDuplicateDocument}
          onRequestDelete={setDeleteTarget}
          onCreateNew={onCreateDocument}
        />
      )}

      {activeTab === 'archive' && (
        <InvoiceKwitansiArchiveTab
          documents={documents}
          loading={loading}
          downloadingId={downloadingId}
          onPreviewDocument={setPreviewDoc}
          onDownloadPdf={handleDownloadPdf}
        />
      )}

      {/* QUICK PDF PREVIEW MODAL */}
      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-preview-pdf-title"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] border shadow-2xl flex flex-col overflow-hidden"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              borderRadius: 'var(--radius-card)',
            }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--color-divider)' }}
            >
              <div className="min-w-0">
                <h2
                  id="quick-preview-pdf-title"
                  className="text-sm sm:text-base font-semibold truncate"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  Preview {previewDoc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'}{' '}
                  {previewDoc.letterNumber || '(Draft)'}
                </h2>
                <p className="text-xs truncate mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                  {previewDoc.clientName || 'Klien belum diisi'} ·{' '}
                  {previewDoc.status === 'FINAL' ? 'PDF Final Tersimpan' : 'Pratinjau Draft'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup pratinjau PDF"
                onClick={() => setPreviewDoc(null)}
                className="p-2 rounded-lg"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1">
              <PdfCanvasPreview
                pdfBytes={previewBytes}
                loading={previewLoading}
                error={previewError}
                onRetry={() => setPreviewNonce((n) => n + 1)}
                emptyMessage="Memuat pratinjau PDF..."
                maxHeightClass="max-h-[64vh]"
              />
            </div>

            <div
              className="px-5 py-3.5 border-t flex flex-wrap items-center justify-end gap-2"
              style={{
                borderColor: 'var(--color-divider)',
                backgroundColor: 'var(--color-surface-elevated)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  const target = previewDoc;
                  setPreviewDoc(null);
                  onOpenDocument(target);
                }}
                className="px-4 py-2 text-xs font-medium border"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                {previewDoc.status === 'FINAL' ? 'Buka Halaman Detail' : 'Lanjutkan di Editor'}
              </button>

              {previewDoc.status === 'FINAL' && (
                <button
                  type="button"
                  disabled={downloadingId === previewDoc.id}
                  onClick={() => handleDownloadPdf(previewDoc)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-foreground)',
                    borderRadius: 'var(--radius-button)',
                  }}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{downloadingId === previewDoc.id ? 'Mengunduh...' : 'Unduh PDF'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ik-delete-dialog-title"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div
            className="w-full max-w-md border shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              borderRadius: 'var(--radius-card)',
            }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--color-divider)' }}
            >
              <h2
                id="ik-delete-dialog-title"
                className="text-base font-semibold"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Hapus {deleteTarget.status === 'DRAFT' ? 'Draft ' : ''}
                {deleteTarget.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'}?
              </h2>
              <button
                type="button"
                disabled={deleting}
                aria-label="Tutup dialog hapus"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-sm">
              {deleteError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 border text-xs flex items-center gap-2"
                  style={{
                    borderColor: 'var(--color-danger, #DC2626)',
                    color: 'var(--color-danger, #DC2626)',
                    borderRadius: 'var(--radius-button)',
                  }}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{deleteError}</span>
                </div>
              )}

              <p style={{ color: 'var(--color-text-secondary)' }}>
                Anda akan menghapus{' '}
                <strong style={{ color: 'var(--color-text-primary)' }}>
                  {deleteTarget.letterNumber || deleteTarget.clientName || 'dokumen ini'}
                </strong>{' '}
                secara permanen. Tindakan ini tidak dapat dibatalkan.
              </p>
            </div>

            <div
              className="px-5 py-3.5 border-t flex items-center justify-end gap-2"
              style={{
                borderColor: 'var(--color-divider)',
                backgroundColor: 'var(--color-surface-elevated)',
              }}
            >
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium border"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50"
                style={{ borderRadius: 'var(--radius-button)' }}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{deleting ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REUSED FINANCIAL MODAL (Biaya Modal / Catat Pembayaran directly in place) */}
      {activeFinancialInvoice && selectedFinancialModal && financialBundle && (
        <InvoiceFinancialDetailModal
          invoice={activeFinancialInvoice}
          initialTab={selectedFinancialModal.tab}
          categories={financialBundle.categories}
          templates={financialBundle.costTemplates}
          bankAccounts={financialBundle.bankAccounts}
          auditLogs={financialBundle.auditLogs}
          onRefresh={() => loadAllData(true)}
          onCategoryCreated={handleCategoryCreated}
          onSaved={(msg) => setToast({ type: 'ok', text: msg })}
          onClose={() => setSelectedFinancialModal(null)}
        />
      )}

      {/* REUSED MONTHLY REPORT ACTIVITY MODAL */}
      {monthlyActivityDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ik-monthly-activity-title"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] border shadow-2xl flex flex-col overflow-hidden"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              borderRadius: 'var(--radius-card)',
            }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--color-divider)' }}
            >
              <div className="min-w-0">
                <h2
                  id="ik-monthly-activity-title"
                  className="text-base font-semibold truncate"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  Pencatatan Laporan Bulanan — {monthlyActivityDoc.letterNumber}
                </h2>
                <p className="text-xs truncate mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                  {monthlyActivityDoc.clientName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog pencatatan laporan bulanan"
                onClick={() => {
                  setMonthlyActivityDoc(null);
                  void loadAllData(true);
                }}
                className="p-1.5 rounded-lg"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              <InvoiceMonthlyActivitySection
                invoiceId={monthlyActivityDoc.id}
                invoiceDate={monthlyActivityDoc.documentDate}
                clientName={monthlyActivityDoc.clientName}
                workId={workByInvoiceId[monthlyActivityDoc.id]?.id ?? null}
                isFinal
                defaultOpen
              />
            </div>

            <div
              className="px-5 py-3 border-t flex justify-end"
              style={{
                borderColor: 'var(--color-divider)',
                backgroundColor: 'var(--color-surface-elevated)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setMonthlyActivityDoc(null);
                  void loadAllData(true);
                }}
                className="px-4 py-2 text-xs font-medium border"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
