import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  FolderArchive,
  PackageCheck,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
  getMondayWeekRange,
  sanitizePdfFilename,
} from '../../shared/domain';
import {
  buildExtendedArchiveFilename,
  filterArchiveFinalDocuments,
  type ArchiveExtendedPeriodMode,
} from '../../shared/invoiceKwitansiDomain';
import type { ArchiveTypeFilter, NotaryDocument } from '../../shared/types';

interface InvoiceKwitansiArchiveTabProps {
  documents: NotaryDocument[];
  loading: boolean;
  downloadingId: string | null;
  onPreviewDocument: (doc: NotaryDocument) => void;
  onDownloadPdf: (doc: NotaryDocument) => void;
}

export function InvoiceKwitansiArchiveTab({
  documents,
  loading,
  downloadingId,
  onPreviewDocument,
  onDownloadPdf,
}: InvoiceKwitansiArchiveTabProps) {
  const jakartaToday = getJakartaTodayIso();
  const [periodMode, setPeriodMode] = useState<ArchiveExtendedPeriodMode>('monthly');
  const [monthValue, setMonthValue] = useState(jakartaToday.slice(0, 7));
  const [weekRefDate, setWeekRefDate] = useState(jakartaToday);
  const [customStart, setCustomStart] = useState(`${jakartaToday.slice(0, 7)}-01`);
  const [customEnd, setCustomEnd] = useState(jakartaToday);
  const [typeFilter, setTypeFilter] = useState<ArchiveTypeFilter>('ALL');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [zipDownloading, setZipDownloading] = useState(false);
  const [zipProgressBytes, setZipProgressBytes] = useState(0);
  const [zipError, setZipError] = useState<string | null>(null);

  const archiveResult = useMemo(
    () =>
      filterArchiveFinalDocuments({
        documents,
        mode: periodMode,
        monthValue,
        weekRefDate,
        customStart,
        customEnd,
        typeFilter,
        jakartaToday,
      }),
    [documents, periodMode, monthValue, weekRefDate, customStart, customEnd, typeFilter, jakartaToday],
  );

  // Keep selectedIds synced with currently matched files
  useEffect(() => {
    const validIds = new Set(archiveResult.documents.map((d) => d.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next;
    });
  }, [archiveResult.documents]);

  const selectedWeekPreview = useMemo(
    () => (weekRefDate ? getMondayWeekRange(weekRefDate) : null),
    [weekRefDate],
  );

  const allSelected =
    archiveResult.documents.length > 0 && selectedIds.size === archiveResult.documents.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(archiveResult.documents.map((d) => d.id)));
    }
  };

  const toggleSelectOne = (docId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) next.delete(docId);
      else next.add(docId);
      return next;
    });
  };

  const handleDownloadZip = async (onlySelected: boolean) => {
    if (zipDownloading || !archiveResult.valid) return;
    const targetDocs = onlySelected
      ? archiveResult.documents.filter((d) => selectedIds.has(d.id))
      : archiveResult.documents;
    if (targetDocs.length === 0) return;

    setZipDownloading(true);
    setZipProgressBytes(0);
    setZipError(null);
    try {
      const periodValue =
        periodMode === 'monthly'
          ? monthValue
          : periodMode === 'weekly'
            ? weekRefDate
            : `${archiveResult.startDate}_${archiveResult.endDateInclusive}`;
      const filename = buildExtendedArchiveFilename({
        mode: periodMode,
        periodValue,
        startDate: archiveResult.startDate,
        endDateInclusive: archiveResult.endDateInclusive,
        type: typeFilter,
        selectedSubset: onlySelected,
      });

      if (!onlySelected && (periodMode === 'monthly' || periodMode === 'weekly')) {
        // Reuse existing exact monthly/weekly archive flow
        await api.downloadArchiveZip(
          periodMode,
          periodValue,
          typeFilter,
          filename,
          (bytes) => setZipProgressBytes(bytes),
        );
      } else {
        // Selective or custom date range ZIP directly from stored FINAL PDF chunks
        await api.downloadSelectedArchiveZip(targetDocs, filename, (bytes) =>
          setZipProgressBytes(bytes),
        );
      }
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Gagal menyusun arsip ZIP PDF.');
    } finally {
      setZipDownloading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & Period Controls */}
      <section
        aria-label="Pengaturan arsip PDF"
        className="p-5 border space-y-4"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--color-primary-soft)',
                color: 'var(--color-primary-text)',
              }}
            >
              <FolderArchive className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                className="text-base font-semibold"
                style={{ color: 'var(--color-text-primary)' }}
              >
                Arsip PDF Invoice &amp; Kwitansi
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                Mengunduh berkas PDF berstatus Final yang tersimpan permanen tanpa meregenerasi file asli (hash SHA-256 terjaga).
              </p>
            </div>
          </div>

          {/* Period Mode Segmented Control */}
          <div
            className="inline-flex p-1 border self-start"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-border)',
              borderRadius: 'var(--radius-button)',
            }}
          >
            {(
              [
                { id: 'monthly', label: 'Bulanan' },
                { id: 'weekly', label: 'Mingguan' },
                { id: 'custom', label: 'Rentang Kustom' },
              ] as const
            ).map((opt) => {
              const active = periodMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPeriodMode(opt.id);
                    setZipError(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--color-surface)' : 'transparent',
                    color: active ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
                    borderRadius: 'calc(var(--radius-button) - 2px)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Period & Type Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {periodMode === 'monthly' && (
            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ik-archive-month"
                className="block text-xs font-medium"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Pilih Bulan
              </label>
              <input
                id="ik-archive-month"
                type="month"
                value={monthValue}
                onChange={(e) => setMonthValue(e.target.value)}
                className="w-full h-10 px-3 text-xs border tabular-nums"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              />
            </div>
          )}

          {periodMode === 'weekly' && (
            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="ik-archive-week"
                className="block text-xs font-medium"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Tanggal Referensi Minggu (Senin–Minggu)
              </label>
              <input
                id="ik-archive-week"
                type="date"
                value={weekRefDate}
                onChange={(e) => setWeekRefDate(e.target.value)}
                className="w-full h-10 px-3 text-xs border tabular-nums"
                style={{
                  backgroundColor: 'var(--color-background)',
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              />
            </div>
          )}

          {periodMode === 'custom' && (
            <>
              <div className="md:col-span-3 space-y-1.5">
                <label
                  htmlFor="ik-archive-start"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Tanggal Mulai
                </label>
                <input
                  id="ik-archive-start"
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full h-10 px-3 text-xs border tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-text-primary)',
                    borderRadius: 'var(--radius-button)',
                  }}
                />
              </div>
              <div className="md:col-span-3 space-y-1.5">
                <label
                  htmlFor="ik-archive-end"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Tanggal Akhir
                </label>
                <input
                  id="ik-archive-end"
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full h-10 px-3 text-xs border tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-background)',
                    borderColor: 'var(--color-border)',
                    color: 'var(--color-text-primary)',
                    borderRadius: 'var(--radius-button)',
                  }}
                />
              </div>
            </>
          )}

          <div className={periodMode === 'custom' ? 'md:col-span-3 space-y-1.5' : 'md:col-span-4 space-y-1.5'}>
            <label
              htmlFor="ik-archive-type"
              className="block text-xs font-medium"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Jenis Dokumen
            </label>
            <select
              id="ik-archive-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as ArchiveTypeFilter)}
              className="w-full h-10 px-3 text-xs border"
              style={{
                backgroundColor: 'var(--color-background)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-primary)',
                borderRadius: 'var(--radius-button)',
              }}
            >
              <option value="ALL">Invoice &amp; Kwitansi</option>
              <option value="INVOICE">Invoice saja</option>
              <option value="KWITANSI">Kwitansi saja</option>
            </select>
          </div>

          <div
            className={
              periodMode === 'custom'
                ? 'md:col-span-3 flex items-center justify-end gap-2'
                : 'md:col-span-4 flex items-center justify-end gap-2'
            }
          >
            <button
              type="button"
              disabled={
                loading ||
                zipDownloading ||
                !archiveResult.valid ||
                archiveResult.totalFiles === 0
              }
              onClick={() => handleDownloadZip(false)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold transition-opacity disabled:opacity-50 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-primary-foreground)',
                borderRadius: 'var(--radius-button)',
              }}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>
                {zipDownloading
                  ? zipProgressBytes > 0
                    ? `Menyusun (${Math.max(1, Math.round(zipProgressBytes / 1024))} KB)...`
                    : 'Menyusun ZIP...'
                  : `Unduh Semua (${archiveResult.totalFiles})`}
              </span>
            </button>
          </div>
        </div>

        {periodMode === 'weekly' && selectedWeekPreview && (
          <p className="text-xs tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
            Rentang minggu WIB: {selectedWeekPreview.rangeDisplay}
          </p>
        )}

        {archiveResult.error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 border text-xs flex items-center gap-2"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-danger, #DC2626)',
              color: 'var(--color-danger, #DC2626)',
              borderRadius: 'var(--radius-button)',
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{archiveResult.error}</span>
          </div>
        )}

        {zipError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 border text-xs flex items-center gap-2"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-danger, #DC2626)',
              color: 'var(--color-danger, #DC2626)',
              borderRadius: 'var(--radius-button)',
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{zipError}</span>
          </div>
        )}

        {/* Summary Counts Strip */}
        <div
          className="pt-3 border-t flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{ borderColor: 'var(--color-divider)' }}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span style={{ color: 'var(--color-text-secondary)' }}>
              Periode: <strong style={{ color: 'var(--color-text-primary)' }}>{archiveResult.rangeDisplay}</strong>
            </span>
            <span className="tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
              Invoice: <strong style={{ color: 'var(--color-text-primary)' }}>{archiveResult.invoiceCount}</strong>
            </span>
            <span className="tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
              Kwitansi: <strong style={{ color: 'var(--color-text-primary)' }}>{archiveResult.kwitansiCount}</strong>
            </span>
            <span className="tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
              Total: <strong style={{ color: 'var(--color-text-primary)' }}>{archiveResult.totalFiles} file</strong>
            </span>
          </div>

          {selectedIds.size > 0 && (
            <button
              type="button"
              disabled={zipDownloading}
              onClick={() => handleDownloadZip(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border transition-colors disabled:opacity-50 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--color-primary-soft)',
                borderColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
                borderRadius: 'var(--radius-button)',
              }}
            >
              <PackageCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unduh Terpilih ({selectedIds.size})</span>
            </button>
          )}
        </div>
      </section>

      {/* File List Table with Checkboxes */}
      <section
        className="border overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-12 rounded-xl"
                style={{ backgroundColor: 'var(--color-surface-elevated)' }}
              />
            ))}
          </div>
        ) : archiveResult.documents.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
              Belum ada PDF Final pada periode ini
            </p>
            <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--color-text-muted)' }}>
              Hanya Invoice dan Kwitansi yang sudah difinalisasi yang termasuk dalam Arsip PDF. Dokumen Draft tidak diarsipkan.
            </p>
          </div>
        ) : (
          <>
            <div
              className="px-5 py-3 border-b flex items-center justify-between gap-2 text-xs"
              style={{
                borderColor: 'var(--color-divider)',
                backgroundColor: 'var(--color-surface-elevated)',
              }}
            >
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="rounded accent-[var(--color-primary)]"
                />
                <span style={{ color: 'var(--color-text-primary)' }}>
                  Pilih Semua ({archiveResult.documents.length} file)
                </span>
              </label>
              <span className="text-[11px] font-mono truncate max-w-[260px]" style={{ color: 'var(--color-text-muted)' }}>
                {archiveResult.suggestedFilename}
              </span>
            </div>

            <div className="divide-y" style={{ borderColor: 'var(--color-divider)' }}>
              {archiveResult.documents.map((doc) => {
                const checked = selectedIds.has(doc.id);
                const pdfName = sanitizePdfFilename(doc.type, doc.letterNumber);
                const sizeKb = doc.pdfSizeBytes
                  ? `${Math.max(1, Math.round(doc.pdfSizeBytes / 1024))} KB`
                  : 'PDF Final';

                return (
                  <div
                    key={doc.id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${pdfName}`}
                        checked={checked}
                        onChange={() => toggleSelectOne(doc.id)}
                        className="mt-1 rounded accent-[var(--color-primary)]"
                      />
                      <div className="min-w-0">
                        <p
                          className="text-sm font-semibold truncate"
                          style={{ color: 'var(--color-text-primary)' }}
                        >
                          {doc.letterNumber}
                        </p>
                        <p
                          className="text-xs truncate mt-0.5"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          {doc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'} · {doc.clientName} ·{' '}
                          <span className="tabular-nums">
                            {formatIndonesianShortDate(doc.documentDate)}
                          </span>
                        </p>
                        <p
                          className="text-[11px] tabular-nums mt-0.5 truncate"
                          style={{ color: 'var(--color-text-muted)' }}
                        >
                          {pdfName} · {sizeKb} · {formatRupiah(doc.totalAmount)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => onPreviewDocument(doc)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border whitespace-nowrap min-h-[38px]"
                        style={{
                          borderColor: 'var(--color-border)',
                          color: 'var(--color-text-primary)',
                          borderRadius: 'var(--radius-button)',
                        }}
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Preview</span>
                      </button>

                      <button
                        type="button"
                        disabled={downloadingId === doc.id}
                        onClick={() => onDownloadPdf(doc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap min-h-[38px]"
                        style={{
                          backgroundColor: 'var(--color-primary-soft)',
                          color: 'var(--color-primary-text)',
                          borderRadius: 'var(--radius-button)',
                        }}
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{downloadingId === doc.id ? 'Mengunduh...' : 'Unduh PDF'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
