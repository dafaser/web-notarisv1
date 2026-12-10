import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FileArchive,
  FilePlus2,
  FileText,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppearance } from '../contexts/AppearanceContext';
import { api, ApiClientError } from '../lib/api';
import { getContextualCopy } from '../shared/appearanceRegistry';
import { NotaraMascot } from './appearance/NotaraMascot';
import {
  formatIndonesianFullDayDate,
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
  getMondayWeekRange,
  sanitizePdfFilename,
} from '../shared/domain';
import type {
  ArchivePeriodMode,
  ArchiveSummaryResponse,
  ArchiveTypeFilter,
  DashboardSummary,
  NotaryDocument,
} from '../shared/types';

interface DashboardPageProps {
  onCreateDocument: () => void;
  onOpenDocument: (doc: NotaryDocument) => void;
}

export function DashboardPage({ onCreateDocument, onOpenDocument }: DashboardPageProps) {
  const { activeConfig, tokens } = useAppearance();
  const jakartaToday = getJakartaTodayIso();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Archive state
  const [archiveMode, setArchiveMode] = useState<ArchivePeriodMode>('monthly');
  const [archiveMonth, setArchiveMonth] = useState<string>(jakartaToday.slice(0, 7));
  const [archiveWeekRef, setArchiveWeekRef] = useState<string>(jakartaToday);
  const [archiveType, setArchiveType] = useState<ArchiveTypeFilter>('ALL');
  const [archiveSummary, setArchiveSummary] = useState<ArchiveSummaryResponse | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(true);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [zipDownloading, setZipDownloading] = useState(false);
  const [zipBytesReceived, setZipBytesReceived] = useState(0);
  const [zipError, setZipError] = useState<string | null>(null);

  // Document list state
  const [documents, setDocuments] = useState<NotaryDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'FINAL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'INVOICE' | 'KWITANSI'>('ALL');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadDocError, setDownloadDocError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const data = await api.getDashboardSummary();
      setSummary(data);
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : 'Gagal memuat ringkasan invoice.',
      );
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const loadDocuments = useCallback(async () => {
    setDocsLoading(true);
    setDocsError(null);
    try {
      const res = await api.listDocuments({
        search: searchQuery,
        status: statusFilter,
        type: typeFilter,
      });
      setDocuments(res.documents);
    } catch (err) {
      setDocsError(
        err instanceof Error ? err.message : 'Gagal memuat daftar dokumen.',
      );
    } finally {
      setDocsLoading(false);
    }
  }, [searchQuery, statusFilter, typeFilter]);

  const activeArchivePeriod = archiveMode === 'monthly' ? archiveMonth : archiveWeekRef;

  const loadArchiveSummary = useCallback(async () => {
    if (!activeArchivePeriod) return;
    setArchiveLoading(true);
    setArchiveError(null);
    try {
      const res = await api.getArchiveSummary(archiveMode, activeArchivePeriod, archiveType);
      setArchiveSummary(res);
    } catch (err) {
      setArchiveSummary(null);
      setArchiveError(
        err instanceof Error ? err.message : 'Gagal memuat ringkasan arsip PDF.',
      );
    } finally {
      setArchiveLoading(false);
    }
  }, [archiveMode, activeArchivePeriod, archiveType]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDocuments();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadDocuments]);

  useEffect(() => {
    loadArchiveSummary();
  }, [loadArchiveSummary]);

  const handleDownloadZip = async () => {
    if (!archiveSummary || archiveSummary.totalFiles === 0 || zipDownloading) return;
    setZipDownloading(true);
    setZipBytesReceived(0);
    setZipError(null);
    try {
      await api.downloadArchiveZip(
        archiveMode,
        activeArchivePeriod,
        archiveType,
        archiveSummary.suggestedFilename,
        (bytes) => setZipBytesReceived(bytes),
      );
    } catch (err) {
      setZipError(
        err instanceof ApiClientError
          ? err.message
          : 'Gagal mengunduh arsip ZIP. Periksa koneksi dan coba lagi.',
      );
    } finally {
      setZipDownloading(false);
    }
  };

  const handleDownloadSinglePdf = async (doc: NotaryDocument) => {
    if (downloadingId) return;
    setDownloadingId(doc.id);
    setDownloadDocError(null);
    try {
      const fallbackName = sanitizePdfFilename(doc.type, doc.letterNumber);
      await api.downloadFinalPdf(doc.id, fallbackName);
    } catch (err) {
      setDownloadDocError(
        err instanceof Error ? err.message : 'Gagal mengunduh PDF dokumen.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteDraft = async (docId: string) => {
    if (deletingId) return;
    setDeletingId(docId);
    setDownloadDocError(null);
    try {
      await api.deleteDraft(docId);
      setConfirmDeleteId(null);
      await loadDocuments();
    } catch (err) {
      setDownloadDocError(
        err instanceof Error ? err.message : 'Gagal menghapus draft dokumen.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const selectedWeekPreview = archiveWeekRef ? getMondayWeekRange(archiveWeekRef) : null;

  const summaryCards = summary
    ? [summary.today, summary.week, summary.month]
    : [
        { label: 'Hari Ini', totalAmount: 0, invoiceCount: 0, rangeDisplay: '—' },
        { label: 'Minggu Ini', totalAmount: 0, invoiceCount: 0, rangeDisplay: '—' },
        { label: 'Bulan Ini', totalAmount: 0, invoiceCount: 0, rangeDisplay: '—' },
      ];

  return (
    <div className="space-y-6">
      {/* Navy-to-Teal Header Banner */}
      <section className="notary-banner-bg rounded-[18px] text-white p-6 sm:p-7 relative overflow-hidden shadow-xs">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 w-[340px] h-[340px] opacity-[0.14]"
          viewBox="0 0 320 320"
          fill="none"
        >
          <circle cx="160" cy="160" r="55" stroke="white" strokeWidth="1" />
          <circle cx="160" cy="160" r="92" stroke="white" strokeWidth="1" />
          <circle cx="160" cy="160" r="128" stroke="white" strokeWidth="1" />
          <circle cx="160" cy="160" r="156" stroke="white" strokeWidth="1" />
        </svg>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-medium text-white/75">
              {summary?.jakartaDateFormatted || formatIndonesianFullDayDate(jakartaToday)} (WIB)
            </p>
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-white">
              Dasbor Dokumen
            </h1>
            <p className="text-sm text-white/85 leading-relaxed">
              Pantau total tagihan invoice final, unduh arsip PDF berkala, dan kelola draft dokumen kantor notaris.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeConfig.mascot.enabled &&
              activeConfig.mascot.mascotId !== 'none' &&
              (activeConfig.mascot.placements.welcomeBanner || activeConfig.mascot.placements.dashboard) && (
                <div className="hidden sm:flex items-center justify-center rounded-2xl bg-white/15 backdrop-blur-xs p-1.5 border border-white/20">
                  <NotaraMascot
                    mascotId={activeConfig.mascot.mascotId}
                    expression="holding-document"
                    size={activeConfig.mascot.size === 'large' ? 68 : activeConfig.mascot.size === 'small' ? 46 : 56}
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
            <button
              type="button"
              onClick={onCreateDocument}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-[#172A3A] hover:bg-slate-100 text-sm font-semibold shadow-xs transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
              <span>Invoice & Kwitansi</span>
            </button>
          </div>
        </div>
      </section>

      {/* Three Invoice Summary Cards (Final Invoices ONLY) */}
      <section aria-label="Ringkasan nominal invoice final" className="space-y-3">
        {summaryError && (
          <div
            role="alert"
            className="rounded-2xl bg-[#FEF2F2] border border-red-200 px-4 py-3 text-sm text-[#991B1B] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{summaryError}</span>
            </div>
            <button
              type="button"
              onClick={loadSummary}
              className="text-xs font-semibold underline whitespace-nowrap"
            >
              Muat Ulang
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {summaryCards.map((card) => (
            <article
              key={card.label}
              className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-medium text-[#172A3A]/75">{card.label}</h2>
                <span className="text-xs text-[#172A3A]/55 tabular-nums">{card.rangeDisplay}</span>
              </div>

              {summaryLoading ? (
                <div className="space-y-2 py-1 animate-pulse">
                  <div className="h-7 bg-slate-200 rounded w-44" />
                  <div className="h-4 bg-slate-100 rounded w-28" />
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#172A3A] tabular-nums break-words">
                    {formatRupiah(card.totalAmount)}
                  </p>
                  <p className="text-xs text-[#172A3A]/65 tabular-nums">
                    {card.invoiceCount} invoice final · Tidak termasuk kwitansi &amp; draft
                  </p>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* Kartu Arsip PDF (Bulanan / Mingguan + Unduh ZIP) */}
      <section
        aria-label="Arsip PDF dan unduhan massal ZIP"
        className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#12695E]/10 text-[#12695E] flex items-center justify-center shrink-0">
              <FileArchive className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">Arsip PDF</h2>
              <p className="text-xs text-[#172A3A]/65">
                Unduh kumpulan PDF final tersimpan dalam satu arsip ZIP terstruktur.
              </p>
            </div>
          </div>

          {/* Period Mode Toggle */}
          <div
            role="group"
            aria-label="Mode periode arsip"
            className="inline-flex p-1 rounded-xl bg-[#F3F6F9] self-start sm:self-auto"
          >
            <button
              type="button"
              onClick={() => {
                setArchiveMode('monthly');
                setZipError(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                archiveMode === 'monthly'
                  ? 'bg-white text-[#172A3A] shadow-xs'
                  : 'text-[#172A3A]/65 hover:text-[#172A3A]'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => {
                setArchiveMode('weekly');
                setZipError(null);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                archiveMode === 'weekly'
                  ? 'bg-white text-[#172A3A] shadow-xs'
                  : 'text-[#172A3A]/65 hover:text-[#172A3A]'
              }`}
            >
              Mingguan
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Period Input */}
          <div className="md:col-span-4 space-y-1.5">
            {archiveMode === 'monthly' ? (
              <>
                <label
                  htmlFor="archive-month-picker"
                  className="block text-xs font-medium text-[#172A3A]/80"
                >
                  Pilih Bulan
                </label>
                <input
                  id="archive-month-picker"
                  type="month"
                  value={archiveMonth}
                  onChange={(e) => {
                    setArchiveMonth(e.target.value);
                    setZipError(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172A3A] focus:border-[#12695E]"
                />
              </>
            ) : (
              <>
                <label
                  htmlFor="archive-week-picker"
                  className="block text-xs font-medium text-[#172A3A]/80"
                >
                  Tanggal Acuan Minggu (Senin–Minggu)
                </label>
                <input
                  id="archive-week-picker"
                  type="date"
                  value={archiveWeekRef}
                  onChange={(e) => {
                    setArchiveWeekRef(e.target.value);
                    setZipError(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172A3A] focus:border-[#12695E]"
                />
              </>
            )}
          </div>

          {/* Document Type Filter */}
          <div className="md:col-span-4 space-y-1.5">
            <label
              htmlFor="archive-type-select"
              className="block text-xs font-medium text-[#172A3A]/80"
            >
              Jenis Dokumen
            </label>
            <select
              id="archive-type-select"
              value={archiveType}
              onChange={(e) => {
                setArchiveType(e.target.value as ArchiveTypeFilter);
                setZipError(null);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-8 py-2 text-sm text-[#172A3A] focus:border-[#12695E]"
            >
              <option value="ALL">Invoice &amp; Kwitansi</option>
              <option value="INVOICE">Invoice</option>
              <option value="KWITANSI">Kwitansi</option>
            </select>
          </div>

          {/* Count & Action */}
          <div className="md:col-span-4 flex flex-col sm:flex-row md:flex-col lg:flex-row sm:items-center lg:items-center justify-between gap-3">
            <div className="min-w-0">
              {archiveLoading ? (
                <p className="text-xs text-[#172A3A]/60">Menghitung file PDF...</p>
              ) : archiveSummary ? (
                <div>
                  <p className="text-sm font-semibold text-[#172A3A] tabular-nums">
                    {archiveSummary.totalFiles} file PDF final
                  </p>
                  <p className="text-xs text-[#172A3A]/60 tabular-nums">
                    {archiveSummary.rangeDisplay}
                  </p>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={
                archiveLoading ||
                zipDownloading ||
                !archiveSummary ||
                archiveSummary.totalFiles === 0
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>
                {zipDownloading
                  ? zipBytesReceived > 0
                    ? `Mengunduh (${Math.max(1, Math.round(zipBytesReceived / 1024))} KB)...`
                    : 'Menyiapkan ZIP...'
                  : 'Unduh ZIP'}
              </span>
            </button>
          </div>
        </div>

        {/* Selected Week Explicit Monday-Sunday Indicator */}
        {archiveMode === 'weekly' && selectedWeekPreview && (
          <p className="text-xs text-[#172A3A]/70 tabular-nums">
            Rentang terpilih: Senin, {formatIndonesianShortDate(selectedWeekPreview.startDate)} – Minggu,{' '}
            {formatIndonesianShortDate(selectedWeekPreview.endDateInclusive)}
          </p>
        )}

        {/* Empty Reason */}
        {!archiveLoading && archiveSummary && archiveSummary.totalFiles === 0 && archiveSummary.emptyReason && (
          <p className="text-xs text-[#172A3A]/70 bg-[#F3F6F9] rounded-xl px-3.5 py-2.5">
            {archiveSummary.emptyReason}
          </p>
        )}

        {/* Archive Summary Error */}
        {archiveError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B] flex items-center justify-between gap-2"
          >
            <span>{archiveError}</span>
            <button
              type="button"
              onClick={loadArchiveSummary}
              className="font-semibold underline whitespace-nowrap"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* ZIP Download Failure */}
        {zipError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{zipError}</span>
            </div>
            <button
              type="button"
              onClick={handleDownloadZip}
              className="font-semibold underline whitespace-nowrap"
            >
              Coba Unduh Lagi
            </button>
          </div>
        )}
      </section>

      {/* Daftar Dokumen */}
      <section
        aria-label="Daftar dokumen invoice dan kwitansi"
        className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs overflow-hidden"
      >
        <div className="p-5 sm:p-6 border-b border-slate-200/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">Daftar Dokumen</h2>
              <p className="text-xs text-[#172A3A]/65">
                Cari nomor surat atau nama klien, lalu filter menurut status dan jenis dokumen.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                loadSummary();
                loadDocuments();
                loadArchiveSummary();
              }}
              aria-label="Muat ulang daftar dokumen"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#172A3A]/75 hover:bg-slate-100 self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Segarkan</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <label htmlFor="doc-search" className="sr-only">
                Cari nomor surat atau nama klien
              </label>
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="doc-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor surat atau nama klien..."
                className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2 text-sm text-[#172A3A] placeholder:text-slate-400 focus:border-[#12695E]"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="doc-filter-status" className="sr-only">
                Filter status dokumen
              </label>
              <select
                id="doc-filter-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'DRAFT' | 'FINAL')}
                className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-8 py-2 text-sm text-[#172A3A] focus:border-[#12695E]"
              >
                <option value="ALL">Semua Status</option>
                <option value="FINAL">Final</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="doc-filter-type" className="sr-only">
                Filter jenis dokumen
              </label>
              <select
                id="doc-filter-type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'INVOICE' | 'KWITANSI')}
                className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-8 py-2 text-sm text-[#172A3A] focus:border-[#12695E]"
              >
                <option value="ALL">Semua Jenis</option>
                <option value="INVOICE">Invoice</option>
                <option value="KWITANSI">Kwitansi</option>
              </select>
            </div>
          </div>

          {downloadDocError && (
            <div
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B] flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{downloadDocError}</span>
            </div>
          )}
        </div>

        {/* Loading / Error / Empty / Data */}
        {docsLoading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-xl w-full" />
            ))}
          </div>
        ) : docsError ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-[#991B1B]">{docsError}</p>
            <button
              type="button"
              onClick={loadDocuments}
              className="px-4 py-2 rounded-xl bg-[#172A3A] text-white text-xs font-medium hover:bg-[#233D52]"
            >
              Coba Muat Ulang
            </button>
          </div>
        ) : documents.length === 0 ? (
          (() => {
            const hasFilter = Boolean(searchQuery || statusFilter !== 'ALL' || typeFilter !== 'ALL');
            const emptyCopy = getContextualCopy(activeConfig.themeId, 'empty_invoices');
            const showEmptyMascot =
              activeConfig.mascot.enabled &&
              activeConfig.mascot.mascotId !== 'none' &&
              activeConfig.mascot.placements.emptyState;
            return (
              <div className="p-10 text-center space-y-3">
                {showEmptyMascot ? (
                  <div className="flex justify-center">
                    <NotaraMascot
                      mascotId={activeConfig.mascot.mascotId}
                      expression={hasFilter ? 'confused' : 'thinking'}
                      size={activeConfig.mascot.size}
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
                ) : (
                  <div className="w-11 h-11 rounded-2xl bg-[#F3F6F9] text-[#172A3A]/55 flex items-center justify-center mx-auto">
                    <FileText className="w-5 h-5" aria-hidden="true" />
                  </div>
                )}
                <div className="space-y-1 max-w-sm mx-auto">
                  <p className="text-sm font-semibold text-[#172A3A]">
                    {hasFilter ? 'Tidak ada dokumen yang cocok' : emptyCopy.title}
                  </p>
                  <p className="text-xs text-[#172A3A]/65">
                    {hasFilter
                      ? 'Ubah kata kunci pencarian atau setel ulang filter status dan jenis.'
                      : emptyCopy.subtitle}
                  </p>
                </div>
                {!hasFilter && (
                  <button
                    type="button"
                    onClick={onCreateDocument}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Buat Invoice & Kwitansi Pertama</span>
                  </button>
                )}
              </div>
            );
          })()
        ) : (
          <>
            {/* Desktop / Tablet Controlled Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#172A3A]/70">
                    <th className="py-3 px-5">Nomor Surat</th>
                    <th className="py-3 px-4">Klien</th>
                    <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                    <th className="py-3 px-4 whitespace-nowrap">Jenis</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-5 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {documents.map((doc) => {
                    const isFinal = doc.status === 'FINAL';
                    return (
                      <tr key={doc.id} className="hover:bg-[#F8FAFC]/80 transition-colors">
                        <td className="py-3.5 px-5 font-medium text-[#172A3A] whitespace-nowrap">
                          {doc.letterNumber || <span className="text-slate-400 italic">Belum bernomor</span>}
                        </td>
                        <td className="py-3.5 px-4 text-[#172A3A]/85 max-w-[240px] truncate">
                          {doc.clientName || <span className="text-slate-400 italic">Belum diisi</span>}
                        </td>
                        <td className="py-3.5 px-4 text-[#172A3A]/75 whitespace-nowrap tabular-nums">
                          {formatIndonesianShortDate(doc.documentDate)}
                        </td>
                        <td className="py-3.5 px-4 text-[#172A3A]/80 whitespace-nowrap">
                          {doc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-medium text-[#172A3A] whitespace-nowrap tabular-nums">
                          {formatRupiah(doc.totalAmount)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-medium ${
                              isFinal
                                ? 'bg-[#E6F6F0] text-[#0E6245]'
                                : 'bg-[#FEF5E7] text-[#9A5B06]'
                            }`}
                          >
                            {isFinal ? 'Final' : 'Draft'}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {isFinal ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenDocument(doc)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#172A3A] hover:bg-slate-100 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Lihat</span>
                              </button>
                              <button
                                type="button"
                                disabled={downloadingId === doc.id}
                                onClick={() => handleDownloadSinglePdf(doc)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#12695E] bg-[#12695E]/10 hover:bg-[#12695E]/15 transition-colors disabled:opacity-50"
                              >
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{downloadingId === doc.id ? 'Mengunduh...' : 'Unduh PDF'}</span>
                              </button>
                            </div>
                          ) : confirmDeleteId === doc.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === doc.id}
                                onClick={() => handleDeleteDraft(doc.id)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#991B1B] text-white hover:bg-red-900"
                              >
                                {deletingId === doc.id ? 'Menghapus...' : 'Ya, Hapus'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#172A3A]/70 hover:bg-slate-100"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenDocument(doc)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#12695E] bg-[#12695E]/10 hover:bg-[#12695E]/15 transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Lanjutkan</span>
                              </button>
                              <button
                                type="button"
                                aria-label={`Hapus draft ${doc.letterNumber || doc.clientName || 'tanpa judul'}`}
                                onClick={() => setConfirmDeleteId(doc.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#991B1B] hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (readable, non-truncated rupiah, >= 44px touch targets) */}
            <div className="md:hidden divide-y divide-slate-100">
              {documents.map((doc) => {
                const isFinal = doc.status === 'FINAL';
                return (
                  <article key={doc.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#172A3A] break-words">
                          {doc.letterNumber || 'Draft belum bernomor'}
                        </p>
                        <p className="text-xs text-[#172A3A]/75 mt-0.5 break-words">
                          {doc.clientName || 'Klien belum diisi'}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-medium shrink-0 ${
                          isFinal
                            ? 'bg-[#E6F6F0] text-[#0E6245]'
                            : 'bg-[#FEF5E7] text-[#9A5B06]'
                        }`}
                      >
                        {isFinal ? 'Final' : 'Draft'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#172A3A]/65">
                      <span>
                        {doc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'} ·{' '}
                        {formatIndonesianShortDate(doc.documentDate)}
                      </span>
                      <span className="text-sm font-semibold text-[#172A3A] tabular-nums">
                        {formatRupiah(doc.totalAmount)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {isFinal ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#172A3A]"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Lihat</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === doc.id}
                            onClick={() => handleDownloadSinglePdf(doc)}
                            className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{downloadingId === doc.id ? 'Mengunduh...' : 'Unduh PDF'}</span>
                          </button>
                        </>
                      ) : confirmDeleteId === doc.id ? (
                        <>
                          <button
                            type="button"
                            disabled={deletingId === doc.id}
                            onClick={() => handleDeleteDraft(doc.id)}
                            className="flex-1 min-h-[40px] rounded-xl bg-[#991B1B] text-white text-xs font-medium"
                          >
                            {deletingId === doc.id ? 'Menghapus...' : 'Ya, Hapus Draft'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="flex-1 min-h-[40px] rounded-xl border border-slate-200 text-xs font-medium text-[#172A3A]"
                          >
                            Batal
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Lanjutkan Draft</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus draft ${doc.letterNumber || 'ini'}`}
                            onClick={() => setConfirmDeleteId(doc.id)}
                            className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-[#991B1B]"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
