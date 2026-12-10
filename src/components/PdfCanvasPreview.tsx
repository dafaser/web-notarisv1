import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, RefreshCw } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasPreviewProps {
  pdfBytes: Uint8Array | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
  maxHeightClass?: string;
}

export function PdfCanvasPreview({
  pdfBytes,
  loading,
  error,
  onRetry,
  emptyMessage = 'Pratinjau A4 akan muncul otomatis saat formulir diisi.',
  maxHeightClass = 'max-h-[calc(100vh-140px)]',
}: PdfCanvasPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function renderPdf() {
      const container = containerRef.current;
      if (!container) return;

      if (!pdfBytes || pdfBytes.length === 0) {
        container.innerHTML = '';
        setPageCount(0);
        setRenderError(null);
        return;
      }

      setRendering(true);
      setRenderError(null);

      try {
        // Clone bytes because pdf.js may transfer the underlying ArrayBuffer to the worker
        const copy = new Uint8Array(pdfBytes);
        loadingTask = pdfjsLib.getDocument({ data: copy });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setPageCount(pdfDoc.numPages);
        const targetWidth = Math.max(300, Math.min(container.clientWidth - 24, 620));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const fragment = document.createDocumentFragment();
        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
          const page = await pdfDoc.getPage(pageNum);
          if (cancelled) {
            await loadingTask.destroy();
            return;
          }

          const unscaledViewport = page.getViewport({ scale: 1 });
          const cssScale = targetWidth / unscaledViewport.width;
          const viewport = page.getViewport({ scale: cssScale * dpr });

          const wrapper = document.createElement('div');
          wrapper.className = 'mb-4 last:mb-0 flex flex-col items-center';

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = `${Math.floor(unscaledViewport.width * cssScale)}px`;
          canvas.style.height = `${Math.floor(unscaledViewport.height * cssScale)}px`;
          canvas.className = 'notara-pdf-isolated shadow-sm border border-slate-200 rounded-[2px] block';
          canvas.setAttribute('aria-label', `Halaman ${pageNum} dari ${pdfDoc.numPages}`);

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          }

          wrapper.appendChild(canvas);

          if (pdfDoc.numPages > 1) {
            const caption = document.createElement('span');
            caption.className = 'mt-1.5 text-[11px] text-[#172A3A]/60 tabular-nums';
            caption.textContent = `Halaman ${pageNum} dari ${pdfDoc.numPages}`;
            wrapper.appendChild(caption);
          }

          fragment.appendChild(wrapper);
        }

        if (!cancelled) {
          container.innerHTML = '';
          container.appendChild(fragment);
        }
        await pdfDoc.cleanup();
        await loadingTask.destroy();
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error
              ? `Gagal menampilkan pratinjau PDF: ${err.message}`
              : 'Gagal menampilkan pratinjau PDF.',
          );
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    }

    renderPdf();

    return () => {
      cancelled = true;
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
    };
  }, [pdfBytes]);

  const effectiveError = error || renderError;

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-white rounded-t-2xl">
        <div>
          <h3 className="text-sm font-semibold text-[#172A3A]">Pratinjau Dokumen A4</h3>
          <p className="text-xs text-[#172A3A]/60">
            {loading || rendering
              ? 'Menyusun pratinjau dokumen A4...'
              : pageCount > 0
                ? `${pageCount} halaman A4 potret · Format PDF resmi`
                : 'Format A4 potret · Tipografi serif formal'}
          </p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            aria-label="Segarkan pratinjau PDF"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#172A3A]/75 hover:text-[#172A3A] hover:bg-slate-100 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Segarkan</span>
          </button>
        )}
      </div>

      <div
        className={`bg-[#E9EFF4] dark:bg-slate-900/90 p-3 sm:p-4 overflow-y-auto rounded-b-2xl border-x border-b border-slate-200 ${maxHeightClass} min-h-[420px]`}
      >
        {effectiveError ? (
          <div className="bg-[#FEF2F2] border border-red-200 rounded-xl p-4 text-sm text-[#991B1B] flex flex-col gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
              <p>{effectiveError}</p>
            </div>
            {onRetry && (
              <div>
                <button
                  type="button"
                  onClick={onRetry}
                  className="px-3 py-1.5 rounded-lg bg-[#991B1B] text-white text-xs font-medium hover:bg-red-900 transition-colors"
                >
                  Coba Muat Ulang Pratinjau
                </button>
              </div>
            )}
          </div>
        ) : !pdfBytes && loading ? (
          <div className="w-full aspect-[1/1.414] max-w-[540px] mx-auto bg-white border border-slate-200 rounded-sm p-8 animate-pulse space-y-4">
            <div className="h-4 bg-slate-200 rounded w-2/3 mx-auto" />
            <div className="h-3 bg-slate-200 rounded w-1/2 mx-auto" />
            <div className="h-px bg-slate-300 my-4" />
            <div className="h-4 bg-slate-200 rounded w-1/4 mx-auto" />
            <div className="space-y-2 pt-6">
              <div className="h-3 bg-slate-100 rounded w-full" />
              <div className="h-3 bg-slate-100 rounded w-5/6" />
              <div className="h-3 bg-slate-100 rounded w-4/6" />
            </div>
          </div>
        ) : !pdfBytes ? (
          <div className="py-16 text-center text-sm text-[#172A3A]/60">{emptyMessage}</div>
        ) : null}

        <div
          ref={containerRef}
          data-testid="pdf-canvas-container"
          className={effectiveError ? 'hidden' : 'w-full'}
        />
      </div>
    </div>
  );
}
