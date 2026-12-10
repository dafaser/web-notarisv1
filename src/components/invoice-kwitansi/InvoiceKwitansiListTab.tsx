import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Columns3,
  Copy,
  Download,
  Eye,
  FileCheck2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
} from '../../shared/domain';
import { PAYMENT_STATUS_LABELS } from '../../shared/financialDomain';
import {
  filterAndSortDocuments,
  type DocumentPeriodFilter,
  type DocumentSortKey,
  type InvoiceKwitansiPresetFilter,
  type MonthlyReportLinkFilter,
} from '../../shared/invoiceKwitansiDomain';
import type {
  DocumentStatus,
  EnrichedInvoiceFinancial,
  NotaryDocument,
  PaymentStatus,
  WorkItem,
} from '../../shared/types';

type OptionalInvoiceColumn = 'paymentStatus' | 'monthlyReport' | 'workLink';

interface InvoiceKwitansiListTabProps {
  mode: 'invoice' | 'kwitansi';
  documents: NotaryDocument[];
  loading: boolean;
  presetFilter?: InvoiceKwitansiPresetFilter;
  enrichedFinancialById: Record<string, EnrichedInvoiceFinancial>;
  workByInvoiceId: Record<string, WorkItem>;
  monthlyRecordedInvoiceIds: ReadonlySet<string>;
  downloadingId: string | null;
  duplicatingId: string | null;
  onCreateNew: () => void;
  onOpenDocument: (doc: NotaryDocument) => void;
  onPreviewDocument: (doc: NotaryDocument) => void;
  onDownloadPdf: (doc: NotaryDocument) => void;
  onDuplicateDocument: (doc: NotaryDocument) => void;
  onRequestDelete: (doc: NotaryDocument) => void;
  onOpenFinancialModal?: (invoiceId: string, tab: 'costs' | 'payments') => void;
  onOpenMonthlyActivityModal?: (doc: NotaryDocument) => void;
  onOpenLinkedWork?: (workId: string) => void;
}

const PERIOD_OPTIONS: Array<{ value: DocumentPeriodFilter; label: string }> = [
  { value: 'ALL', label: 'Semua Periode' },
  { value: 'TODAY', label: 'Hari Ini' },
  { value: 'THIS_WEEK', label: 'Minggu Ini' },
  { value: 'THIS_MONTH', label: 'Bulan Ini' },
  { value: 'LAST_MONTH', label: 'Bulan Lalu' },
  { value: 'THIS_YEAR', label: 'Tahun Ini' },
  { value: 'CUSTOM', label: 'Rentang Kustom' },
];

const SORT_OPTIONS: Array<{ value: DocumentSortKey; label: string }> = [
  { value: 'date_desc', label: 'Tanggal Terbaru' },
  { value: 'date_asc', label: 'Tanggal Terlama' },
  { value: 'amount_desc', label: 'Nominal Tertinggi' },
  { value: 'amount_asc', label: 'Nominal Terendah' },
  { value: 'updated_desc', label: 'Terakhir Diubah' },
];

const PAGE_SIZE = 10;

export function InvoiceKwitansiListTab({
  mode,
  documents,
  loading,
  presetFilter,
  enrichedFinancialById,
  workByInvoiceId,
  monthlyRecordedInvoiceIds,
  downloadingId,
  duplicatingId,
  onCreateNew,
  onOpenDocument,
  onPreviewDocument,
  onDownloadPdf,
  onDuplicateDocument,
  onRequestDelete,
  onOpenFinancialModal,
  onOpenMonthlyActivityModal,
  onOpenLinkedWork,
}: InvoiceKwitansiListTabProps) {
  const isInvoice = mode === 'invoice';
  const jakartaToday = getJakartaTodayIso();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DocumentStatus>('ALL');
  const [periodFilter, setPeriodFilter] = useState<DocumentPeriodFilter>('ALL');
  const [customStart, setCustomStart] = useState(`${jakartaToday.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(jakartaToday);
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [monthlyFilter, setMonthlyFilter] = useState<MonthlyReportLinkFilter>('ALL');
  const [sortKey, setSortKey] = useState<DocumentSortKey>('date_desc');
  const [page, setPage] = useState(1);

  // Optional columns for Invoice tab
  const [optionalCols, setOptionalCols] = useState<Set<OptionalInvoiceColumn>>(
    () => new Set(['paymentStatus', 'monthlyReport']),
  );
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [openActionRowId, setOpenActionRowId] = useState<string | null>(null);
  const colMenuRef = useRef<HTMLDivElement | null>(null);

  // Apply preset filter when navigated from Ringkasan KPI cards
  useEffect(() => {
    if (!presetFilter?.nonce) return;
    if (presetFilter.status) {
      setStatusFilter(presetFilter.status);
      setPage(1);
    }
  }, [presetFilter?.nonce, presetFilter?.status]);

  // Close menus on outside click / Escape
  useEffect(() => {
    if (!colMenuOpen && !openActionRowId) return;
    const onDocClick = (e: MouseEvent) => {
      if (colMenuOpen && colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setColMenuOpen(false);
      }
      if (openActionRowId && !(e.target as HTMLElement).closest('[data-row-action-menu]')) {
        setOpenActionRowId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setColMenuOpen(false);
        setOpenActionRowId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [colMenuOpen, openActionRowId]);

  const paymentStatusByInvoiceId = useMemo(() => {
    const map: Record<string, PaymentStatus> = {};
    for (const [id, fin] of Object.entries(enrichedFinancialById)) {
      map[id] = fin.paymentStatus;
    }
    return map;
  }, [enrichedFinancialById]);

  const filteredDocs = useMemo(
    () =>
      filterAndSortDocuments(documents, {
        docType: isInvoice ? 'INVOICE' : 'KWITANSI',
        status: statusFilter,
        search,
        period: periodFilter,
        customStart,
        customEnd,
        jakartaToday,
        paymentStatusFilter: isInvoice ? paymentFilter : 'ALL',
        paymentStatusByInvoiceId: isInvoice ? paymentStatusByInvoiceId : undefined,
        monthlyReportFilter: isInvoice ? monthlyFilter : 'ALL',
        monthlyRecordedInvoiceIds: isInvoice ? monthlyRecordedInvoiceIds : undefined,
        sortKey,
      }),
    [
      documents,
      isInvoice,
      statusFilter,
      search,
      periodFilter,
      customStart,
      customEnd,
      jakartaToday,
      paymentFilter,
      paymentStatusByInvoiceId,
      monthlyFilter,
      monthlyRecordedInvoiceIds,
      sortKey,
    ],
  );

  const totalPages = Math.max(1, Math.ceil(filteredDocs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedDocs = useMemo(
    () => filteredDocs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredDocs, safePage],
  );

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'ALL' ||
    periodFilter !== 'ALL' ||
    (isInvoice && paymentFilter !== 'ALL') ||
    (isInvoice && monthlyFilter !== 'ALL');

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setPeriodFilter('ALL');
    setPaymentFilter('ALL');
    setMonthlyFilter('ALL');
    setSortKey('date_desc');
    setPage(1);
  };

  const toggleOptionalColumn = (col: OptionalInvoiceColumn) => {
    setOptionalCols((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });
  };

  const renderPaymentStatusText = (doc: NotaryDocument) => {
    if (doc.status !== 'FINAL') {
      return (
        <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          —
        </span>
      );
    }
    const enriched = enrichedFinancialById[doc.id];
    const st: PaymentStatus = enriched?.paymentStatus ?? 'BELUM_DIBAYAR';
    const color =
      st === 'LUNAS' || st === 'LEBIH_BAYAR'
        ? 'var(--color-success, #16A34A)'
        : st === 'DIBAYAR_SEBAGIAN'
          ? 'var(--color-warning, #D97706)'
          : 'var(--color-text-secondary)';
    return (
      <span className="text-xs font-medium whitespace-nowrap" style={{ color }}>
        {PAYMENT_STATUS_LABELS[st]}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Subtle Kwitansi Business Rule Note */}
      {!isInvoice && (
        <div
          className="px-4 py-3 border text-xs flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text-secondary)',
            borderRadius: 'var(--radius-card)',
          }}
        >
          <span>
            Kwitansi dicatat sebagai dokumen bukti pembayaran resmi dan tidak dihitung sebagai tambahan nilai tagihan atau omzet Invoice.
          </span>
        </div>
      )}

      {/* Filter & Toolbar */}
      <section
        aria-label={isInvoice ? 'Filter daftar invoice' : 'Filter daftar kwitansi'}
        className="p-4 border space-y-3"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--color-text-muted)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                isInvoice
                  ? 'Cari nomor invoice, klien, atau perihal...'
                  : 'Cari nomor kwitansi, klien, penerima, atau perihal...'
              }
              className="w-full h-10 pl-9 pr-3 text-xs border focus:outline-none"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-primary)',
                borderRadius: 'var(--radius-button)',
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter */}
            <select
              aria-label="Filter status dokumen"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | DocumentStatus);
                setPage(1);
              }}
              className="h-10 px-3 text-xs border"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-primary)',
                borderRadius: 'var(--radius-button)',
              }}
            >
              <option value="ALL">Semua Status</option>
              <option value="FINAL">Final</option>
              <option value="DRAFT">Draft</option>
            </select>

            {/* Period Filter */}
            <select
              aria-label="Filter periode tanggal"
              value={periodFilter}
              onChange={(e) => {
                setPeriodFilter(e.target.value as DocumentPeriodFilter);
                setPage(1);
              }}
              className="h-10 px-3 text-xs border"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-primary)',
                borderRadius: 'var(--radius-button)',
              }}
            >
              {PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Invoice-only filters */}
            {isInvoice && (
              <>
                <select
                  aria-label="Filter status pembayaran"
                  value={paymentFilter}
                  onChange={(e) => {
                    setPaymentFilter(e.target.value as 'ALL' | PaymentStatus);
                    setPage(1);
                  }}
                  className="h-10 px-3 text-xs border"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-text-primary)',
                    borderRadius: 'var(--radius-button)',
                  }}
                >
                  <option value="ALL">Semua Pembayaran</option>
                  <option value="BELUM_DIBAYAR">Belum Dibayar</option>
                  <option value="DIBAYAR_SEBAGIAN">Dibayar Sebagian</option>
                  <option value="LUNAS">Lunas</option>
                  <option value="LEBIH_BAYAR">Lebih Bayar</option>
                </select>

                <select
                  aria-label="Filter pencatatan laporan bulanan"
                  value={monthlyFilter}
                  onChange={(e) => {
                    setMonthlyFilter(e.target.value as MonthlyReportLinkFilter);
                    setPage(1);
                  }}
                  className="h-10 px-3 text-xs border"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-text-primary)',
                    borderRadius: 'var(--radius-button)',
                  }}
                >
                  <option value="ALL">Laporan Bulanan: Semua</option>
                  <option value="RECORDED">Sudah Dicatat</option>
                  <option value="UNRECORDED">Belum Dicatat</option>
                </select>
              </>
            )}

            {/* Sort */}
            <select
              aria-label="Urutkan dokumen"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as DocumentSortKey)}
              className="h-10 px-3 text-xs border"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-primary)',
                borderRadius: 'var(--radius-button)',
              }}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Optional Columns Selector (Invoice desktop) */}
            {isInvoice && (
              <div ref={colMenuRef} className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setColMenuOpen((prev) => !prev)}
                  className="h-10 inline-flex items-center gap-1.5 px-3 text-xs font-medium border whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-text-primary)',
                    borderRadius: 'var(--radius-button)',
                  }}
                >
                  <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Kolom</span>
                </button>
                {colMenuOpen && (
                  <div
                    className="absolute right-0 mt-1.5 w-60 p-2.5 border shadow-lg z-30 space-y-1.5"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      borderColor: 'var(--color-border)',
                      borderRadius: 'var(--radius-card)',
                    }}
                  >
                    <p
                      className="px-1.5 py-1 text-[11px] font-semibold"
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      Kolom Tambahan Invoice
                    </p>
                    {(
                      [
                        { id: 'paymentStatus', label: 'Status Pembayaran' },
                        { id: 'monthlyReport', label: 'Pencatatan Laporan Bulanan' },
                        { id: 'workLink', label: 'Work Management Terhubung' },
                      ] as const
                    ).map((col) => (
                      <label
                        key={col.id}
                        className="flex items-center gap-2 px-1.5 py-1.5 text-xs rounded-lg cursor-pointer"
                        style={{ color: 'var(--color-text-primary)' }}
                      >
                        <input
                          type="checkbox"
                          checked={optionalCols.has(col.id)}
                          onChange={() => toggleOptionalColumn(col.id)}
                          className="rounded accent-[var(--color-primary)]"
                        />
                        <span>{col.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-10 inline-flex items-center gap-1.5 px-3 text-xs font-medium border whitespace-nowrap"
                style={{
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-secondary)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Custom Date Range Row */}
        {periodFilter === 'CUSTOM' && (
          <div
            className="pt-3 border-t flex flex-wrap items-center gap-3 text-xs"
            style={{ borderColor: 'var(--color-divider)' }}
          >
            <label className="flex items-center gap-2">
              <span style={{ color: 'var(--color-text-muted)' }}>Dari</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  setPage(1);
                }}
                className="h-9 px-2.5 border tabular-nums"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              />
            </label>
            <label className="flex items-center gap-2">
              <span style={{ color: 'var(--color-text-muted)' }}>Sampai</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  setPage(1);
                }}
                className="h-9 px-2.5 border tabular-nums"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              />
            </label>
          </div>
        )}
      </section>

      {/* Main List Container */}
      <section
        className="border overflow-visible"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between gap-2 text-xs"
          style={{ borderColor: 'var(--color-divider)', color: 'var(--color-text-muted)' }}
        >
          <span className="tabular-nums">
            Menampilkan <strong style={{ color: 'var(--color-text-primary)' }}>{filteredDocs.length}</strong>{' '}
            {isInvoice ? 'Invoice' : 'Kwitansi'}
          </span>
          {totalPages > 1 && (
            <span className="tabular-nums">
              Halaman {safePage} dari {totalPages}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-12 rounded-xl"
                style={{ backgroundColor: 'var(--color-surface-elevated)' }}
              />
            ))}
          </div>
        ) : paginatedDocs.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
              {hasActiveFilters
                ? `Tidak ada ${isInvoice ? 'Invoice' : 'Kwitansi'} yang sesuai dengan filter.`
                : `Belum ada ${isInvoice ? 'Invoice' : 'Kwitansi'}.`}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-4 py-2 text-xs font-medium border"
                  style={{
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-text-primary)',
                    borderRadius: 'var(--radius-button)',
                  }}
                >
                  Reset Filter
                </button>
              )}
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-foreground)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Buat {isInvoice ? 'Invoice' : 'Kwitansi'}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className="border-b text-xs font-medium"
                    style={{
                      borderColor: 'var(--color-divider)',
                      backgroundColor: 'var(--color-surface-elevated)',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    <th className="py-3 pl-5 pr-3 whitespace-nowrap">
                      {isInvoice ? 'Nomor Invoice' : 'Nomor Kwitansi'}
                    </th>
                    <th className="py-3 px-3 whitespace-nowrap">
                      {isInvoice ? 'Tanggal Invoice' : 'Tanggal Kwitansi'}
                    </th>
                    <th className="py-3 px-3">
                      {isInvoice ? 'Ditagihkan Kepada' : 'Nama Klien'}
                    </th>
                    {!isInvoice && <th className="py-3 px-3">Penerima Pembayaran</th>}
                    <th className="py-3 px-3">Perihal</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">
                      {isInvoice ? 'Total Tagihan' : 'Total Nominal'}
                    </th>
                    <th className="py-3 px-3 whitespace-nowrap">Status Dokumen</th>
                    {isInvoice && optionalCols.has('paymentStatus') && (
                      <th className="py-3 px-3 whitespace-nowrap">Pembayaran</th>
                    )}
                    {isInvoice && optionalCols.has('monthlyReport') && (
                      <th className="py-3 px-3 whitespace-nowrap">Laporan Bulanan</th>
                    )}
                    {isInvoice && optionalCols.has('workLink') && (
                      <th className="py-3 px-3 whitespace-nowrap">Pekerjaan</th>
                    )}
                    <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedDocs.map((doc) => {
                    const linkedWork = isInvoice ? workByInvoiceId[doc.id] : undefined;
                    const isMonthlyRecorded = isInvoice && monthlyRecordedInvoiceIds.has(doc.id);
                    const menuOpen = openActionRowId === doc.id;

                    return (
                      <tr
                        key={doc.id}
                        className="border-b last:border-b-0 transition-colors"
                        style={{ borderColor: 'var(--color-divider)' }}
                      >
                        <td className="py-3.5 pl-5 pr-3 align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="text-sm font-semibold hover:underline text-left"
                            style={{ color: 'var(--color-text-primary)' }}
                          >
                            {doc.letterNumber || '(Draft tanpa nomor)'}
                          </button>
                        </td>
                        <td
                          className="py-3.5 px-3 align-top text-xs whitespace-nowrap tabular-nums"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          {formatIndonesianShortDate(doc.documentDate)}
                        </td>
                        <td
                          className="py-3.5 px-3 align-top text-sm font-medium max-w-[180px] truncate"
                          style={{ color: 'var(--color-text-primary)' }}
                        >
                          {doc.clientName || '—'}
                        </td>
                        {!isInvoice && (
                          <td
                            className="py-3.5 px-3 align-top text-xs max-w-[160px] truncate"
                            style={{ color: 'var(--color-text-secondary)' }}
                          >
                            {doc.recipientName || '—'}
                          </td>
                        )}
                        <td
                          className="py-3.5 px-3 align-top text-xs max-w-[220px] truncate"
                          style={{ color: 'var(--color-text-secondary)' }}
                          title={doc.subject}
                        >
                          {doc.subject || '—'}
                        </td>
                        <td
                          className="py-3.5 px-3 align-top text-sm font-semibold text-right whitespace-nowrap tabular-nums"
                          style={{ color: 'var(--color-text-primary)' }}
                        >
                          {formatRupiah(doc.totalAmount)}
                        </td>
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          <span
                            className="text-xs font-medium"
                            style={{
                              color:
                                doc.status === 'FINAL'
                                  ? 'var(--color-success, #16A34A)'
                                  : 'var(--color-warning, #D97706)',
                            }}
                          >
                            {doc.status === 'FINAL' ? 'Final' : 'Draft'}
                          </span>
                        </td>

                        {isInvoice && optionalCols.has('paymentStatus') && (
                          <td className="py-3.5 px-3 align-top">
                            {renderPaymentStatusText(doc)}
                          </td>
                        )}

                        {isInvoice && optionalCols.has('monthlyReport') && (
                          <td className="py-3.5 px-3 align-top whitespace-nowrap">
                            <span
                              className="text-xs font-medium"
                              style={{
                                color: isMonthlyRecorded
                                  ? 'var(--color-success, #16A34A)'
                                  : 'var(--color-text-muted)',
                              }}
                            >
                              {isMonthlyRecorded ? 'Tercatat' : 'Belum'}
                            </span>
                          </td>
                        )}

                        {isInvoice && optionalCols.has('workLink') && (
                          <td className="py-3.5 px-3 align-top whitespace-nowrap">
                            {linkedWork && onOpenLinkedWork ? (
                              <button
                                type="button"
                                onClick={() => onOpenLinkedWork(linkedWork.id)}
                                className="text-xs font-medium hover:underline truncate max-w-[130px] block"
                                style={{ color: 'var(--color-primary-text)' }}
                                title={`${linkedWork.workNumber} — ${linkedWork.workName}`}
                              >
                                {linkedWork.workNumber}
                              </button>
                            ) : (
                              <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                                —
                              </span>
                            )}
                          </td>
                        )}

                        <td className="py-3.5 pl-3 pr-5 align-top">
                          <div
                            data-row-action-menu
                            className="relative flex items-center justify-end gap-1"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenDocument(doc)}
                              className="px-2.5 py-1.5 text-xs font-medium border whitespace-nowrap"
                              style={{
                                borderColor: 'var(--color-border)',
                                color: 'var(--color-text-primary)',
                                borderRadius: 'var(--radius-button)',
                              }}
                            >
                              {doc.status === 'FINAL' ? 'Detail' : 'Edit'}
                            </button>

                            <button
                              type="button"
                              title="Preview PDF"
                              aria-label={`Preview PDF ${doc.letterNumber || doc.clientName}`}
                              onClick={() => onPreviewDocument(doc)}
                              className="p-1.5 border"
                              style={{
                                borderColor: 'var(--color-border)',
                                color: 'var(--color-text-secondary)',
                                borderRadius: 'var(--radius-button)',
                              }}
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>

                            {doc.status === 'FINAL' && (
                              <button
                                type="button"
                                title="Unduh PDF"
                                aria-label={`Unduh PDF ${doc.letterNumber || doc.clientName}`}
                                disabled={downloadingId === doc.id}
                                onClick={() => onDownloadPdf(doc)}
                                className="p-1.5 border disabled:opacity-50"
                                style={{
                                  borderColor: 'var(--color-border)',
                                  color: 'var(--color-primary-text)',
                                  borderRadius: 'var(--radius-button)',
                                }}
                              >
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}

                            <button
                              type="button"
                              aria-label="Aksi lainnya"
                              aria-expanded={menuOpen}
                              onClick={() => setOpenActionRowId(menuOpen ? null : doc.id)}
                              className="p-1.5 border"
                              style={{
                                borderColor: 'var(--color-border)',
                                color: 'var(--color-text-secondary)',
                                borderRadius: 'var(--radius-button)',
                              }}
                            >
                              <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>

                            {menuOpen && (
                              <div
                                role="menu"
                                className="absolute right-0 top-9 w-60 py-1.5 border shadow-xl z-40"
                                style={{
                                  backgroundColor: 'var(--color-surface)',
                                  borderColor: 'var(--color-border)',
                                  borderRadius: 'var(--radius-card)',
                                }}
                              >
                                {doc.status === 'DRAFT' ? (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenActionRowId(null);
                                        onOpenDocument(doc);
                                      }}
                                      className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80"
                                      style={{ color: 'var(--color-text-primary)' }}
                                    >
                                      <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>Edit &amp; Lanjutkan Draft</span>
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenActionRowId(null);
                                        onOpenDocument(doc);
                                      }}
                                      className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80"
                                      style={{ color: 'var(--color-primary-text)' }}
                                    >
                                      <FileCheck2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>Finalisasi Dokumen</span>
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={duplicatingId === doc.id}
                                      onClick={() => {
                                        setOpenActionRowId(null);
                                        onDuplicateDocument(doc);
                                      }}
                                      className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80 disabled:opacity-50"
                                      style={{ color: 'var(--color-text-primary)' }}
                                    >
                                      <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>Duplikasi sebagai Draft Baru</span>
                                    </button>
                                    <div
                                      className="my-1 border-t"
                                      style={{ borderColor: 'var(--color-divider)' }}
                                    />
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenActionRowId(null);
                                        onRequestDelete(doc);
                                      }}
                                      className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80"
                                      style={{ color: 'var(--color-danger, #DC2626)' }}
                                    >
                                      <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>Hapus Draft</span>
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={duplicatingId === doc.id}
                                      onClick={() => {
                                        setOpenActionRowId(null);
                                        onDuplicateDocument(doc);
                                      }}
                                      className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80 disabled:opacity-50"
                                      style={{ color: 'var(--color-text-primary)' }}
                                    >
                                      <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>
                                        {duplicatingId === doc.id
                                          ? 'Menduplikasi...'
                                          : 'Duplikasi sebagai Draft Baru'}
                                      </span>
                                    </button>

                                    {isInvoice && onOpenFinancialModal && (
                                      <>
                                        <div
                                          className="my-1 border-t"
                                          style={{ borderColor: 'var(--color-divider)' }}
                                        />
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            setOpenActionRowId(null);
                                            onOpenFinancialModal(doc.id, 'costs');
                                          }}
                                          className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80"
                                          style={{ color: 'var(--color-text-primary)' }}
                                        >
                                          <Wallet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                          <span>Kelola Biaya Modal</span>
                                        </button>
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            setOpenActionRowId(null);
                                            onOpenFinancialModal(doc.id, 'payments');
                                          }}
                                          className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80"
                                          style={{ color: 'var(--color-text-primary)' }}
                                        >
                                          <Banknote className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                          <span>Catat Pembayaran</span>
                                        </button>
                                      </>
                                    )}

                                    {isInvoice && onOpenMonthlyActivityModal && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenActionRowId(null);
                                          onOpenMonthlyActivityModal(doc);
                                        }}
                                        className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80"
                                        style={{ color: 'var(--color-text-primary)' }}
                                      >
                                        <ClipboardList className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        <span>Kelola Pencatatan Laporan Bulanan</span>
                                      </button>
                                    )}

                                    {isInvoice && linkedWork && onOpenLinkedWork && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenActionRowId(null);
                                          onOpenLinkedWork(linkedWork.id);
                                        }}
                                        className="w-full px-3.5 py-2 text-xs text-left flex items-center gap-2 hover:opacity-80"
                                        style={{ color: 'var(--color-primary-text)' }}
                                      >
                                        <BriefcaseBusiness
                                          className="w-3.5 h-3.5 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span>Lihat Pekerjaan Terhubung</span>
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--color-divider)' }}>
              {paginatedDocs.map((doc) => {
                const linkedWork = isInvoice ? workByInvoiceId[doc.id] : undefined;
                const isMonthlyRecorded = isInvoice && monthlyRecordedInvoiceIds.has(doc.id);
                return (
                  <div key={doc.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className="text-sm font-semibold truncate"
                          style={{ color: 'var(--color-text-primary)' }}
                        >
                          {doc.letterNumber || '(Draft tanpa nomor)'}
                        </p>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                          <span className="tabular-nums">
                            {formatIndonesianShortDate(doc.documentDate)}
                          </span>{' '}
                          ·{' '}
                          <span
                            className="font-medium"
                            style={{
                              color:
                                doc.status === 'FINAL'
                                  ? 'var(--color-success, #16A34A)'
                                  : 'var(--color-warning, #D97706)',
                            }}
                          >
                            {doc.status === 'FINAL' ? 'Final' : 'Draft'}
                          </span>
                          {isInvoice && doc.status === 'FINAL' && (
                            <>
                              {' '}
                              · {renderPaymentStatusText(doc)}
                            </>
                          )}
                        </p>
                      </div>
                      <p
                        className="text-sm font-semibold tabular-nums shrink-0"
                        style={{ color: 'var(--color-text-primary)' }}
                      >
                        {formatRupiah(doc.totalAmount)}
                      </p>
                    </div>

                    <p className="text-xs truncate" style={{ color: 'var(--color-text-secondary)' }}>
                      {doc.clientName || '—'}
                      {!isInvoice && doc.recipientName ? ` · Penerima: ${doc.recipientName}` : ''}
                    </p>
                    <p className="text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>
                      {doc.subject || 'Tanpa perihal'}
                      {isInvoice && isMonthlyRecorded ? ' · Tercatat di Laporan Bulanan' : ''}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc)}
                        className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                        style={{
                          borderColor: 'var(--color-border)',
                          color: 'var(--color-text-primary)',
                          borderRadius: 'var(--radius-button)',
                        }}
                      >
                        {doc.status === 'FINAL' ? 'Detail' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewDocument(doc)}
                        className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                        style={{
                          borderColor: 'var(--color-border)',
                          color: 'var(--color-text-secondary)',
                          borderRadius: 'var(--radius-button)',
                        }}
                      >
                        Preview
                      </button>
                      {doc.status === 'FINAL' ? (
                        <>
                          <button
                            type="button"
                            disabled={downloadingId === doc.id}
                            onClick={() => onDownloadPdf(doc)}
                            className="min-h-[40px] px-3 py-1.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--color-primary)',
                              color: 'var(--color-primary-foreground)',
                              borderRadius: 'var(--radius-button)',
                            }}
                          >
                            Unduh PDF
                          </button>
                          <button
                            type="button"
                            disabled={duplicatingId === doc.id}
                            onClick={() => onDuplicateDocument(doc)}
                            className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                            style={{
                              borderColor: 'var(--color-border)',
                              color: 'var(--color-text-secondary)',
                              borderRadius: 'var(--radius-button)',
                            }}
                          >
                            Duplikasi
                          </button>
                          {isInvoice && onOpenFinancialModal && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenFinancialModal(doc.id, 'costs')}
                                className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                                style={{
                                  borderColor: 'var(--color-border)',
                                  color: 'var(--color-text-primary)',
                                  borderRadius: 'var(--radius-button)',
                                }}
                              >
                                Biaya Modal
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenFinancialModal(doc.id, 'payments')}
                                className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                                style={{
                                  borderColor: 'var(--color-border)',
                                  color: 'var(--color-text-primary)',
                                  borderRadius: 'var(--radius-button)',
                                }}
                              >
                                Pembayaran
                              </button>
                            </>
                          )}
                          {isInvoice && onOpenMonthlyActivityModal && (
                            <button
                              type="button"
                              onClick={() => onOpenMonthlyActivityModal(doc)}
                              className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                              style={{
                                borderColor: 'var(--color-border)',
                                color: 'var(--color-text-primary)',
                                borderRadius: 'var(--radius-button)',
                              }}
                            >
                              Laporan Bulanan
                            </button>
                          )}
                          {isInvoice && linkedWork && onOpenLinkedWork && (
                            <button
                              type="button"
                              onClick={() => onOpenLinkedWork(linkedWork.id)}
                              className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                              style={{
                                borderColor: 'var(--color-border)',
                                color: 'var(--color-primary-text)',
                                borderRadius: 'var(--radius-button)',
                              }}
                            >
                              Pekerjaan
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRequestDelete(doc)}
                          className="min-h-[40px] px-3 py-1.5 text-xs font-medium border"
                          style={{
                            borderColor: 'var(--color-border)',
                            color: 'var(--color-danger, #DC2626)',
                            borderRadius: 'var(--radius-button)',
                          }}
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div
                className="px-5 py-3.5 border-t flex items-center justify-between gap-3 text-xs"
                style={{ borderColor: 'var(--color-divider)' }}
              >
                <span className="tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                  {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filteredDocs.length)} dari {filteredDocs.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-9 px-3 inline-flex items-center gap-1 border disabled:opacity-40"
                    style={{
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-text-primary)',
                      borderRadius: 'var(--radius-button)',
                    }}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sebelumnya</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-9 px-3 inline-flex items-center gap-1 border disabled:opacity-40"
                    style={{
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-text-primary)',
                      borderRadius: 'var(--radius-button)',
                    }}
                  >
                    <span>Berikutnya</span>
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
