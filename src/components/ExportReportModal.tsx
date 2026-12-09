import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText, Lock, X } from 'lucide-react';
import { triggerBrowserDownload } from '../lib/api';
import {
  ALL_REPORT_SECTIONS,
  buildFinancialCsvBytes,
  buildMultiSheetXlsxBytes,
  buildReportSheets,
  generateInternalFinancialReportPdfBytes,
  type ReportSectionKey,
} from '../lib/financialExport';
import type { FinancialDashboardSummary, NotaryProfile } from '../shared/types';

interface ExportReportModalProps {
  summary: FinancialDashboardSummary;
  profile: NotaryProfile;
  onClose: () => void;
}

type ExportFormat = 'xlsx' | 'csv' | 'pdf';

export function ExportReportModal({ summary, profile, onClose }: ExportReportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [selectedSections, setSelectedSections] = useState<Set<ReportSectionKey>>(
    () => new Set(ALL_REPORT_SECTIONS.map((s) => s.key)),
  );
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSection = (key: ReportSectionKey) => {
    setSelectedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleDownload = async () => {
    if (exporting || selectedSections.size === 0) return;
    setExporting(true);
    setError(null);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      const notaryName = profile.fullName || 'Kantor Notaris';

      if (format === 'xlsx') {
        const sheets = buildReportSheets(summary, selectedSections, notaryName);
        const bytes = buildMultiSheetXlsxBytes(sheets);
        const blob = new Blob([bytes as BlobPart], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        triggerBrowserDownload(blob, `Laporan_Keuangan_Internal_${dateTag}.xlsx`);
      } else if (format === 'csv') {
        const bytes = buildFinancialCsvBytes(summary, selectedSections, notaryName);
        const blob = new Blob([bytes as BlobPart], { type: 'text/csv;charset=utf-8;' });
        triggerBrowserDownload(blob, `Laporan_Keuangan_Internal_${dateTag}.csv`);
      } else {
        const pdfBytes = await generateInternalFinancialReportPdfBytes(
          summary,
          selectedSections,
          profile,
        );
        const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
        triggerBrowserDownload(blob, `Laporan_Keuangan_Internal_${dateTag}.pdf`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat file laporan keuangan.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-report-title"
      className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="export-report-title" className="text-lg font-semibold text-[#172A3A]">
              Unduh Laporan Keuangan Internal
            </h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Periode aktif: <strong>{summary.rangeLabel}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog unduh laporan"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4.5 h-4.5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="rounded-xl bg-[#F3F6F9] px-3.5 py-2.5 text-xs text-[#172A3A]/80 flex items-start gap-2">
            <Lock className="w-4 h-4 text-[#12695E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Laporan ini bersifat rahasia internal kantor (memuat modal, laba, dan pengeluaran operasional) dan terpisah sepenuhnya dari PDF/ZIP pelanggan.
            </span>
          </div>

          {error && (
            <div role="alert" className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          {/* Format Selection */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#172A3A]">Pilih Format Laporan</p>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'xlsx' as const, label: 'Excel (.xlsx)', desc: 'Multi-sheet', icon: FileSpreadsheet },
                  { id: 'pdf' as const, label: 'PDF Internal', desc: 'Kop Notaris', icon: FileText },
                  { id: 'csv' as const, label: 'CSV (.csv)', desc: 'Data tabular', icon: FileSpreadsheet },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-[#12695E] bg-[#12695E]/8'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-[#12695E]' : 'text-[#172A3A]/60'}`}
                      aria-hidden="true"
                    />
                    <p className="text-xs font-semibold text-[#172A3A] mt-1.5">{opt.label}</p>
                    <p className="text-[11px] text-[#172A3A]/60">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section Checkboxes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#172A3A]">Komponen Laporan yang Disertakan</p>
              <button
                type="button"
                onClick={() =>
                  setSelectedSections(
                    selectedSections.size === ALL_REPORT_SECTIONS.length
                      ? new Set(['summary'])
                      : new Set(ALL_REPORT_SECTIONS.map((s) => s.key)),
                  )
                }
                className="text-[11px] font-medium text-[#12695E] hover:underline"
              >
                {selectedSections.size === ALL_REPORT_SECTIONS.length
                  ? 'Pilih Ringkasan Saja'
                  : 'Pilih Semua'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_REPORT_SECTIONS.map((sec) => {
                const checked = selectedSections.has(sec.key);
                return (
                  <label
                    key={sec.key}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer ${
                      checked ? 'border-[#12695E] bg-[#12695E]/6' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSection(sec.key)}
                      className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
                    />
                    <span className="font-medium text-[#172A3A]">{sec.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={exporting || selectedSections.size === 0}
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{exporting ? 'Menyusun Laporan...' : 'Unduh Sekarang'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
