import React from 'react';
import {
  Archive,
  ArrowRight,
  Download,
  Eye,
  FileCheck2,
  FilePenLine,
  FileText,
  FolderArchive,
  ReceiptText,
  Trash2,
} from 'lucide-react';
import {
  formatIndonesianShortDate,
  formatRupiah,
} from '../../shared/domain';
import type {
  InvoiceKwitansiPresetFilter,
  InvoiceKwitansiTab,
  OverviewDocumentCounts,
} from '../../shared/invoiceKwitansiDomain';
import type { DashboardSummary, NotaryDocument } from '../../shared/types';

interface InvoiceKwitansiOverviewTabProps {
  summary: DashboardSummary | null;
  counts: OverviewDocumentCounts;
  recentDocuments: NotaryDocument[];
  loading: boolean;
  downloadingId: string | null;
  downloadingMonthlyArchive: boolean;
  onJumpToTab: (tab: InvoiceKwitansiTab, preset?: InvoiceKwitansiPresetFilter) => void;
  onOpenDocument: (doc: NotaryDocument) => void;
  onPreviewDocument: (doc: NotaryDocument) => void;
  onDownloadPdf: (doc: NotaryDocument) => void;
  onRequestDelete: (doc: NotaryDocument) => void;
  onDownloadCurrentMonthArchive: () => void;
  onCreateInvoice: () => void;
}

export function InvoiceKwitansiOverviewTab({
  summary,
  counts,
  recentDocuments,
  loading,
  downloadingId,
  downloadingMonthlyArchive,
  onJumpToTab,
  onOpenDocument,
  onPreviewDocument,
  onDownloadPdf,
  onRequestDelete,
  onDownloadCurrentMonthArchive,
  onCreateInvoice,
}: InvoiceKwitansiOverviewTabProps) {
  const billingCards = summary
    ? [
        { key: 'today', data: summary.today },
        { key: 'week', data: summary.week },
        { key: 'month', data: summary.month },
      ]
    : [];

  const compactCountCards: Array<{
    id: string;
    label: string;
    count: number;
    periodHint: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
    onClick: () => void;
  }> = [
    {
      id: 'final-invoice',
      label: 'Invoice Terbit',
      count: counts.monthlyFinalInvoices,
      periodHint: `Bulan ini (${counts.currentMonthRangeDisplay})`,
      icon: FileCheck2,
      onClick: () => onJumpToTab('invoice', { status: 'FINAL', nonce: Date.now() }),
    },
    {
      id: 'final-kwitansi',
      label: 'Kwitansi Terbit',
      count: counts.monthlyFinalKwitansis,
      periodHint: `Bulan ini (${counts.currentMonthRangeDisplay})`,
      icon: ReceiptText,
      onClick: () => onJumpToTab('kwitansi', { status: 'FINAL', nonce: Date.now() }),
    },
    {
      id: 'draft-invoice',
      label: 'Draft Invoice',
      count: counts.activeDraftInvoices,
      periodHint: 'Semua draft aktif',
      icon: FilePenLine,
      onClick: () => onJumpToTab('draft', { docType: 'INVOICE', nonce: Date.now() }),
    },
    {
      id: 'draft-kwitansi',
      label: 'Draft Kwitansi',
      count: counts.activeDraftKwitansis,
      periodHint: 'Semua draft aktif',
      icon: FileText,
      onClick: () => onJumpToTab('draft', { docType: 'KWITANSI', nonce: Date.now() }),
    },
  ];

  return (
    <div className="space-y-6">
      {/* 5.1 Ringkasan Total Tagihan (FINAL Invoice Only, Asia/Jakarta) */}
      <section aria-label="Ringkasan total tagihan invoice final" className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            className="text-sm font-semibold"
            style={{ color: 'var(--color-text-primary)' }}
          >
            Ringkasan Total Tagihan
          </h2>
          <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Zona waktu WIB (Asia/Jakarta) · Hanya Invoice berstatus Final
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {loading || !summary
            ? [0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="p-5 border animate-pulse"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-border)',
                    borderRadius: 'var(--radius-card)',
                  }}
                >
                  <div
                    className="h-3.5 w-24 rounded mb-3"
                    style={{ backgroundColor: 'var(--color-surface-elevated)' }}
                  />
                  <div
                    className="h-7 w-40 rounded mb-3"
                    style={{ backgroundColor: 'var(--color-surface-elevated)' }}
                  />
                  <div
                    className="h-3 w-48 rounded"
                    style={{ backgroundColor: 'var(--color-surface-elevated)' }}
                  />
                </div>
              ))
            : billingCards.map(({ key, data }) => (
                <article
                  key={key}
                  className="p-5 border transition-colors"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    borderColor: 'var(--color-border)',
                    borderRadius: 'var(--radius-card)',
                  }}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3
                      className="text-sm font-semibold"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {data.label}
                    </h3>
                    <span
                      className="text-xs tabular-nums"
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      {data.rangeDisplay}
                    </span>
                  </div>

                  <p
                    className="mt-3 text-2xl sm:text-[26px] font-semibold tracking-tight tabular-nums"
                    style={{ color: 'var(--color-text-primary)' }}
                  >
                    {formatRupiah(data.totalAmount)}
                  </p>

                  <div
                    className="mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs"
                    style={{
                      borderColor: 'var(--color-divider)',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    <span className="font-medium tabular-nums">
                      {data.invoiceCount} Invoice Final
                    </span>
                    <span style={{ color: 'var(--color-text-muted)' }}>
                      Tidak termasuk Kwitansi dan Draft
                    </span>
                  </div>
                </article>
              ))}
        </div>
      </section>

      {/* 5.2 Ringkasan Jumlah Invoice dan Kwitansi (4 Compact Clickable KPIs) */}
      <section aria-label="Ringkasan jumlah invoice dan kwitansi" className="space-y-2.5">
        <h2
          className="text-sm font-semibold"
          style={{ color: 'var(--color-text-primary)' }}
        >
          Ringkasan Jumlah Dokumen
        </h2>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {compactCountCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className="group text-left p-4 border transition-all hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-border)',
                  borderRadius: 'var(--radius-card)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-medium"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {card.label}
                  </span>
                  <Icon
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--color-primary-text)' }}
                    aria-hidden="true"
                  />
                </div>
                <p
                  className="mt-2 text-2xl font-semibold tabular-nums"
                  style={{ color: 'var(--color-text-primary)' }}
                >
                  {loading ? '—' : card.count}
                </p>
                <p
                  className="mt-1 text-[11px] truncate"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  {card.periodHint}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5.4 Compact Arsip PDF Quick Card */}
      <section
        aria-label="Akses cepat arsip PDF"
        className="p-5 border flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-primary-soft)',
              color: 'var(--color-primary-text)',
            }}
          >
            <FolderArchive className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              className="text-sm font-semibold"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Arsip PDF Bulan Berjalan
            </h2>
            <p
              className="text-xs mt-1 leading-relaxed"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {loading ? (
                'Menghitung dokumen final bulan berjalan...'
              ) : (
                <>
                  <strong className="tabular-nums">{counts.monthlyFinalTotal} file PDF Final</strong>{' '}
                  tersedia untuk periode {counts.currentMonthRangeDisplay} (
                  <span className="tabular-nums">{counts.monthlyFinalInvoices} Invoice</span> ·{' '}
                  <span className="tabular-nums">{counts.monthlyFinalKwitansis} Kwitansi</span>).
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onJumpToTab('archive')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium border transition-colors whitespace-nowrap min-h-[40px]"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-primary)',
              borderRadius: 'var(--radius-button)',
            }}
          >
            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Buka Arsip PDF</span>
          </button>

          <button
            type="button"
            disabled={loading || counts.monthlyFinalTotal === 0 || downloadingMonthlyArchive}
            onClick={onDownloadCurrentMonthArchive}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold transition-opacity disabled:opacity-50 whitespace-nowrap min-h-[40px]"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-foreground)',
              borderRadius: 'var(--radius-button)',
            }}
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {downloadingMonthlyArchive ? 'Menyusun ZIP...' : 'Unduh Arsip Bulan Ini'}
            </span>
          </button>
        </div>
      </section>

      {/* 5.3 Invoice & Kwitansi Terbaru */}
      <section
        aria-label="Invoice dan Kwitansi terbaru"
        className="border overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--color-divider)' }}
        >
          <div>
            <h2
              className="text-base font-semibold"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Invoice &amp; Kwitansi Terbaru
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              Menampilkan hingga 10 dokumen terbaru yang dibuat atau diperbarui
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium">
            <button
              type="button"
              onClick={() => onJumpToTab('invoice')}
              className="inline-flex items-center gap-1 hover:underline whitespace-nowrap"
              style={{ color: 'var(--color-primary-text)' }}
            >
              <span>Lihat Semua Invoice</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <span aria-hidden="true" style={{ color: 'var(--color-border)' }}>
              |
            </span>
            <button
              type="button"
              onClick={() => onJumpToTab('kwitansi')}
              className="inline-flex items-center gap-1 hover:underline whitespace-nowrap"
              style={{ color: 'var(--color-primary-text)' }}
            >
              <span>Lihat Kwitansi</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-12 rounded-xl"
                style={{ backgroundColor: 'var(--color-surface-elevated)' }}
              />
            ))}
          </div>
        ) : recentDocuments.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p
              className="text-sm font-medium"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Belum ada Invoice atau Kwitansi yang tersimpan
            </p>
            <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--color-text-muted)' }}>
              Mulai buat Invoice tagihan atau Kwitansi bukti pembayaran pertama Anda dari ruang kerja ini.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onCreateInvoice}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-foreground)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                <span>+ Buat Invoice Pertama</span>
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
                    <th className="py-3 pl-5 pr-3">Jenis &amp; Nomor</th>
                    <th className="py-3 px-3">Klien / Perihal</th>
                    <th className="py-3 px-3">Tanggal</th>
                    <th className="py-3 px-3 text-right">Total</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 pl-3 pr-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {recentDocuments.map((doc) => (
                    <tr
                      key={doc.id}
                      className="border-b last:border-b-0 transition-colors"
                      style={{ borderColor: 'var(--color-divider)' }}
                    >
                      <td className="py-3.5 pl-5 pr-3 align-top">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc)}
                          className="text-left group"
                        >
                          <p
                            className="text-sm font-semibold group-hover:underline"
                            style={{ color: 'var(--color-text-primary)' }}
                          >
                            {doc.letterNumber || '(Belum ada nomor)'}
                          </p>
                          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                            {doc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'}
                          </p>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 align-top max-w-[280px]">
                        <p
                          className="text-sm font-medium truncate"
                          style={{ color: 'var(--color-text-primary)' }}
                        >
                          {doc.clientName || '—'}
                        </p>
                        <p
                          className="text-xs truncate mt-0.5"
                          style={{ color: 'var(--color-text-muted)' }}
                        >
                          {doc.subject || 'Tanpa perihal'}
                        </p>
                      </td>
                      <td
                        className="py-3.5 px-3 align-top text-xs whitespace-nowrap tabular-nums"
                        style={{ color: 'var(--color-text-secondary)' }}
                      >
                        {formatIndonesianShortDate(doc.documentDate)}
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
                      <td className="py-3.5 pl-3 pr-5 align-top">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="px-2.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap"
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
                            className="p-1.5 border transition-colors"
                            style={{
                              borderColor: 'var(--color-border)',
                              color: 'var(--color-text-secondary)',
                              borderRadius: 'var(--radius-button)',
                            }}
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>

                          {doc.status === 'FINAL' ? (
                            <button
                              type="button"
                              disabled={downloadingId === doc.id}
                              onClick={() => onDownloadPdf(doc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-opacity disabled:opacity-50 whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--color-primary-soft)',
                                color: 'var(--color-primary-text)',
                                borderRadius: 'var(--radius-button)',
                              }}
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{downloadingId === doc.id ? '...' : 'PDF'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              title="Hapus Draft"
                              aria-label={`Hapus draft ${doc.letterNumber || doc.clientName}`}
                              onClick={() => onRequestDelete(doc)}
                              className="p-1.5 border transition-colors"
                              style={{
                                borderColor: 'var(--color-border)',
                                color: 'var(--color-danger, #DC2626)',
                                borderRadius: 'var(--radius-button)',
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y" style={{ borderColor: 'var(--color-divider)' }}>
              {recentDocuments.map((doc) => (
                <div key={doc.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-sm font-semibold truncate"
                        style={{ color: 'var(--color-text-primary)' }}
                      >
                        {doc.letterNumber || '(Belum ada nomor)'}
                      </p>
                      <p
                        className="text-xs mt-0.5"
                        style={{ color: 'var(--color-text-muted)' }}
                      >
                        {doc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'} ·{' '}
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
                    {doc.clientName || '—'} · {doc.subject || 'Tanpa perihal'}
                  </p>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenDocument(doc)}
                      className="flex-1 min-h-[40px] px-3 py-2 text-xs font-medium border"
                      style={{
                        borderColor: 'var(--color-border)',
                        color: 'var(--color-text-primary)',
                        borderRadius: 'var(--radius-button)',
                      }}
                    >
                      {doc.status === 'FINAL' ? 'Lihat Detail' : 'Edit Draft'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewDocument(doc)}
                      className="min-h-[40px] px-3 py-2 text-xs font-medium border"
                      style={{
                        borderColor: 'var(--color-border)',
                        color: 'var(--color-text-secondary)',
                        borderRadius: 'var(--radius-button)',
                      }}
                    >
                      Preview
                    </button>
                    {doc.status === 'FINAL' ? (
                      <button
                        type="button"
                        disabled={downloadingId === doc.id}
                        onClick={() => onDownloadPdf(doc)}
                        className="min-h-[40px] px-3 py-2 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--color-primary)',
                          color: 'var(--color-primary-foreground)',
                          borderRadius: 'var(--radius-button)',
                        }}
                      >
                        Unduh
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestDelete(doc)}
                        className="min-h-[40px] px-3 py-2 text-xs font-medium border"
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
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
