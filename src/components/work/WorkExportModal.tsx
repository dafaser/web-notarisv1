import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import { triggerBrowserDownload } from '../../lib/api';
import {
  ALL_WORK_EXCEL_SHEETS,
  buildWorkCsvString,
  buildWorkExcelReportBytes,
  buildWorkReportPdfBytes,
  type WorkExcelSheetKey,
} from '../../lib/workExport';
import { getJakartaTodayIso } from '../../shared/domain';
import type { EnrichedWorkItem, WorkDataBundle } from '../../shared/types';
import type { WorkDashboardComputed } from '../../shared/workDomain';

interface WorkExportModalProps {
  open: boolean;
  bundle: WorkDataBundle;
  computed: WorkDashboardComputed;
  filteredWorks: EnrichedWorkItem[];
  allEnrichedWorks: EnrichedWorkItem[];
  onClose: () => void;
}

export function WorkExportModal({
  open,
  bundle,
  computed,
  filteredWorks,
  allEnrichedWorks,
  onClose,
}: WorkExportModalProps) {
  const [format, setFormat] = useState<'xlsx' | 'csv' | 'pdf'>('xlsx');
  const [scope, setScope] = useState<'FILTERED' | 'ALL'>('FILTERED');
  const [includeFinancial, setIncludeFinancial] = useState(true);
  const [includeClientContact, setIncludeClientContact] = useState(false);
  const [selectedSheets, setSelectedSheets] = useState<Set<WorkExcelSheetKey>>(
    new Set(ALL_WORK_EXCEL_SHEETS.map((s) => s.key)),
  );
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const targetWorks =
    scope === 'FILTERED' ? filteredWorks : allEnrichedWorks.filter((e) => !e.work.isDraft);

  const toggleSheet = (key: WorkExcelSheetKey) => {
    setSelectedSheets((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setError(null);
    const today = getJakartaTodayIso();

    try {
      if (format === 'xlsx') {
        if (selectedSheets.size === 0) {
          setError('Pilih minimal satu sheet Excel untuk diunduh.');
          setExporting(false);
          return;
        }
        const bytes = buildWorkExcelReportBytes({
          profile: bundle.profile,
          computed,
          worksForReport: targetWorks,
          checklistsByWorkId: bundle.checklistsByWorkId,
          documentsByWorkId: bundle.documentsByWorkId,
          blockersByWorkId: bundle.blockersByWorkId,
          activitiesByWorkId: bundle.activitiesByWorkId,
          workActualCosts: bundle.workActualCosts,
          options: {
            selectedSheets,
            includeFinancial,
            includeClientContact,
          },
        });
        triggerBrowserDownload(
          new Blob([bytes as BlobPart], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          }),
          `Laporan-Work-Management-${today}.xlsx`,
        );
      } else if (format === 'csv') {
        const csv = buildWorkCsvString(targetWorks, includeFinancial, includeClientContact);
        triggerBrowserDownload(
          new Blob([csv], { type: 'text/csv;charset=utf-8' }),
          `Daftar-Pekerjaan-${today}.csv`,
        );
      } else {
        const pdfBytes = await buildWorkReportPdfBytes({
          profile: bundle.profile,
          computed,
          worksForReport: targetWorks,
          includeFinancial,
        });
        triggerBrowserDownload(
          new Blob([pdfBytes as BlobPart], { type: 'application/pdf' }),
          `Laporan-Work-Management-Internal-${today}.pdf`,
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat file laporan.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="work-export-modal-title"
      className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-[20px] border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#F8FAFC]">
          <div>
            <h2 id="work-export-modal-title" className="text-base font-semibold text-[#172A3A]">
              Unduh Laporan Work Management
            </h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Dokumen laporan internal (tidak mengubah template PDF Invoice/Kwitansi klien).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[76vh] overflow-y-auto">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          {/* Format selector */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#172A3A]">Format Laporan</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'xlsx' as const, label: 'Excel (.xlsx)', sub: 'Multi-sheet', icon: FileSpreadsheet },
                { id: 'csv' as const, label: 'CSV (.csv)', sub: 'Tabel daftar', icon: FileSpreadsheet },
                { id: 'pdf' as const, label: 'PDF Internal', sub: 'Ringkasan A4', icon: FileText },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active ? 'border-[#12695E] bg-[#12695E]/8' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#12695E] mb-1" aria-hidden="true" />
                    <p className="text-xs font-semibold text-[#172A3A]">{opt.label}</p>
                    <p className="text-[11px] text-[#172A3A]/60">{opt.sub}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scope */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#172A3A]">Cakupan Data</span>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs cursor-pointer">
                <input
                  type="radio"
                  name="export-scope"
                  checked={scope === 'FILTERED'}
                  onChange={() => setScope('FILTERED')}
                  className="accent-[#12695E]"
                />
                <span>Sesuai Filter Aktif ({filteredWorks.length})</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs cursor-pointer">
                <input
                  type="radio"
                  name="export-scope"
                  checked={scope === 'ALL'}
                  onChange={() => setScope('ALL')}
                  className="accent-[#12695E]"
                />
                <span>Semua Pekerjaan ({allEnrichedWorks.filter((e) => !e.work.isDraft).length})</span>
              </label>
            </div>
          </div>

          {/* Privacy / Data Toggles */}
          <div className="space-y-2 rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3">
            <span className="text-xs font-semibold text-[#172A3A]">Kontrol Privasi Laporan</span>
            <label className="flex items-center gap-2 text-xs text-[#172A3A] cursor-pointer">
              <input
                type="checkbox"
                checked={includeFinancial}
                onChange={(e) => setIncludeFinancial(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
              />
              <span>Sertakan nilai jasa, invoice, biaya modal, dan keuntungan</span>
            </label>
            {format !== 'pdf' && (
              <label className="flex items-center gap-2 text-xs text-[#172A3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeClientContact}
                  onChange={(e) => setIncludeClientContact(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
                />
                <span>Sertakan rincian kontak klien (PIC, telepon, email)</span>
              </label>
            )}
          </div>

          {/* Excel Sheet Selection */}
          {format === 'xlsx' && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-[#172A3A]">
                Pilih Sheet Excel ({selectedSheets.size}/{ALL_WORK_EXCEL_SHEETS.length})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {ALL_WORK_EXCEL_SHEETS.map((s) => (
                  <label
                    key={s.key}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs cursor-pointer hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSheets.has(s.key)}
                      onChange={() => toggleSheet(s.key)}
                      className="w-3.5 h-3.5 rounded accent-[#12695E]"
                    />
                    <span className="truncate">{s.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{exporting ? 'Menyiapkan File...' : 'Unduh Laporan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
