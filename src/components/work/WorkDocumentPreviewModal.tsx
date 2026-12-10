import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  FileText,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
} from 'lucide-react';
import { api, triggerBrowserDownload } from '../../lib/api';
import { formatIndonesianShortDate } from '../../shared/domain';
import type { WorkDocument } from '../../shared/types';
import { formatFileSize } from '../../shared/workDomain';
import { PdfCanvasPreview } from '../PdfCanvasPreview';
import { WorkVerificationBadge } from './WorkBadges';

interface WorkDocumentPreviewModalProps {
  open: boolean;
  document: WorkDocument | null;
  storagePathOverride?: string;
  versionLabel?: string;
  onClose: () => void;
}

export function WorkDocumentPreviewModal({
  open,
  document: workDoc,
  storagePathOverride,
  versionLabel,
  onClose,
}: WorkDocumentPreviewModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const effectivePath = storagePathOverride || workDoc?.currentStoragePath || '';
  const ext = (workDoc?.fileExtension || '').toLowerCase();
  const mime = (workDoc?.mimeType || '').toLowerCase();
  const isPdf = ext === 'pdf' || mime === 'application/pdf';
  const isImage =
    ['jpg', 'jpeg', 'png', 'webp'].includes(ext) || mime.startsWith('image/');

  useEffect(() => {
    if (!open || !workDoc || !effectivePath) return;

    let active = true;
    let localUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBytes(null);
    setZoom(1);
    setImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    if (!isPdf && !isImage) {
      setLoading(false);
      return;
    }

    api
      .downloadWorkFileBytes(effectivePath)
      .then((downloaded) => {
        if (!active) return;
        setBytes(downloaded);
        if (isImage) {
          const blob = new Blob([downloaded as BlobPart], {
            type: workDoc.mimeType || 'image/png',
          });
          localUrl = URL.createObjectURL(blob);
          setImageUrl(localUrl);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat file dokumen dari penyimpanan cloud.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [open, workDoc, effectivePath, isPdf, isImage]);

  if (!open || !workDoc) return null;

  const handleDownload = async () => {
    try {
      const dlBytes = bytes || (await api.downloadWorkFileBytes(effectivePath));
      const blob = new Blob([dlBytes as BlobPart], {
        type: workDoc.mimeType || 'application/octet-stream',
      });
      triggerBrowserDownload(blob, workDoc.originalFileName || `${workDoc.displayName}.${ext || 'bin'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh file dokumen.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="work-doc-preview-title"
      className="fixed inset-0 z-50 bg-[#172A3A]/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white rounded-[20px] border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#F8FAFC]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="work-doc-preview-title" className="text-base font-semibold text-[#172A3A] truncate">
                {workDoc.displayName}
              </h3>
              <span className="px-2 py-0.5 rounded bg-slate-200/80 text-[11px] font-semibold text-[#172A3A]">
                {versionLabel || `v${workDoc.currentVersionNumber}`}
              </span>
              <WorkVerificationBadge status={workDoc.verificationStatus} />
            </div>
            <p className="text-xs text-[#172A3A]/65 truncate mt-0.5 tabular-nums">
              {workDoc.categoryNameSnapshot} · {workDoc.originalFileName} ·{' '}
              {formatFileSize(workDoc.fileSize)} · Diunggah{' '}
              {formatIndonesianShortDate(workDoc.createdAt.slice(0, 10))}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isImage && imageUrl && (
              <div className="hidden sm:flex items-center gap-1 border border-slate-200 bg-white rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  aria-label="Perkecil gambar"
                  className="p-1.5 rounded text-[#172A3A]/75 hover:bg-slate-100"
                >
                  <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span className="text-[11px] font-medium px-1 tabular-nums">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  aria-label="Perbesar gambar"
                  className="p-1.5 rounded text-[#172A3A]/75 hover:bg-slate-100"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset zoom gambar"
                  className="p-1.5 rounded text-[#172A3A]/75 hover:bg-slate-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Unduh</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F3F6F9]">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-[#991B1B] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {!error && isPdf && (
            <PdfCanvasPreview
              pdfBytes={bytes}
              loading={loading}
              error={error}
              emptyMessage="Memuat pratinjau PDF..."
              maxHeightClass="max-h-[68vh]"
            />
          )}

          {!error && isImage && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 min-h-[300px] flex items-center justify-center overflow-auto">
              {loading || !imageUrl ? (
                <p className="text-xs text-[#172A3A]/65">Memuat gambar...</p>
              ) : (
                <img
                  src={imageUrl}
                  alt={workDoc.displayName}
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                  className="max-h-[64vh] max-w-full object-contain transition-transform"
                />
              )}
            </div>
          )}

          {!error && !isPdf && !isImage && (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4 max-w-lg mx-auto my-6">
              <div className="w-12 h-12 rounded-2xl bg-[#12695E]/10 text-[#12695E] flex items-center justify-center mx-auto">
                {ext === 'xls' || ext === 'xlsx' ? (
                  <FileSpreadsheet className="w-6 h-6" aria-hidden="true" />
                ) : (
                  <FileText className="w-6 h-6" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#172A3A]">
                  Pratinjau langsung hanya tersedia untuk PDF dan Gambar
                </p>
                <p className="text-xs text-[#172A3A]/70 leading-relaxed">
                  File Office (.{ext || 'doc'}) disimpan aman di penyimpanan cloud pribadi Anda tanpa melalui viewer pihak ketiga. Silakan unduh berkas untuk membukanya.
                </p>
              </div>
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-left text-xs space-y-1">
                <p>
                  <span className="text-[#172A3A]/60">Nama File Asli:</span>{' '}
                  <strong className="text-[#172A3A]">{workDoc.originalFileName}</strong>
                </p>
                <p>
                  <span className="text-[#172A3A]/60">Ukuran:</span>{' '}
                  <strong className="text-[#172A3A] tabular-nums">{formatFileSize(workDoc.fileSize)}</strong>
                </p>
                {workDoc.notes && (
                  <p>
                    <span className="text-[#172A3A]/60">Catatan:</span>{' '}
                    <span className="text-[#172A3A]">{workDoc.notes}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Unduh File ({ext.toUpperCase()})</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
