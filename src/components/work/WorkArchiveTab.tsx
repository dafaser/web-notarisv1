import React, { useMemo, useState } from 'react';
import {
  ArchiveRestore,
  Download,
  Eye,
  FolderArchive,
  Search,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatIndonesianShortDate, formatRupiah, normalizeWhitespaceAndCase } from '../../shared/domain';
import type { EnrichedWorkItem, WorkDocument } from '../../shared/types';
import { WorkStatusBadge } from './WorkBadges';

interface WorkArchiveTabProps {
  archivedWorks: EnrichedWorkItem[];
  documentsByWorkId: Record<string, WorkDocument[]>;
  onOpenWork: (workId: string) => void;
  onRefresh: () => Promise<void>;
}

export function WorkArchiveTab({
  archivedWorks,
  documentsByWorkId,
  onOpenWork,
  onRefresh,
}: WorkArchiveTabProps) {
  const [search, setSearch] = useState('');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [downloadingZipId, setDownloadingZipId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = normalizeWhitespaceAndCase(search);
    if (!q) return archivedWorks;
    return archivedWorks.filter(
      (e) =>
        normalizeWhitespaceAndCase(e.work.workNumber).includes(q) ||
        normalizeWhitespaceAndCase(e.work.workName).includes(q) ||
        normalizeWhitespaceAndCase(e.work.clientSnapshot.name).includes(q) ||
        normalizeWhitespaceAndCase(e.work.workCategoryNameSnapshot).includes(q),
    );
  }, [archivedWorks, search]);

  const handleRestore = async (workId: string) => {
    setRestoringId(workId);
    try {
      await api.archiveOrRestoreWork({ workId, archive: false });
      await onRefresh();
    } finally {
      setRestoringId(null);
    }
  };

  const handleDownloadZip = async (item: EnrichedWorkItem) => {
    const docs = (documentsByWorkId[item.work.id] || []).filter((d) => !d.isArchived);
    if (docs.length === 0) {
      setNotice(`Pekerjaan ${item.work.workNumber} belum memiliki dokumen tersimpan.`);
      return;
    }
    setDownloadingZipId(item.work.id);
    setNotice(null);
    try {
      await api.downloadWorkDocumentsZip({
        workNumber: item.work.workNumber,
        documents: docs,
        folders: item.work.folderStructure,
      });
      setNotice(`Arsip ZIP untuk ${item.work.workNumber} berhasil diunduh.`);
    } finally {
      setDownloadingZipId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#172A3A]">
            Arsip Pekerjaan ({archivedWorks.length})
          </h2>
          <p className="text-xs text-[#172A3A]/65 mt-0.5">
            Pekerjaan selesai atau dibatalkan yang diarsipkan. Dokumen, histori, dan data keuangan tetap tersimpan aman dan dapat dipulihkan kapan saja.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari arsip pekerjaan / klien..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-[#E6F6F0] px-4 py-2.5 text-xs text-[#0E6245]">
          {notice}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-10 text-center space-y-2">
          <FolderArchive className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#172A3A]">Belum ada pekerjaan diarsipkan</p>
          <p className="text-xs text-[#172A3A]/60">
            Pekerjaan berstatus Selesai atau Dibatalkan dapat diarsipkan dari halaman Detail Pekerjaan atau Tabel.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[#172A3A]/75">
                <tr>
                  <th className="px-4 py-3 font-semibold">Nomor &amp; Nama Pekerjaan</th>
                  <th className="px-4 py-3 font-semibold">Klien &amp; Layanan</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Dokumen</th>
                  <th className="px-4 py-3 font-semibold">Total Invoice Final</th>
                  <th className="px-4 py-3 font-semibold">Keuntungan</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.work.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#12695E] tabular-nums">
                        {item.work.workNumber}
                      </p>
                      <p className="font-semibold text-[#172A3A] mt-0.5">{item.work.workName}</p>
                      {item.work.archivedAt && (
                        <p className="text-[11px] text-[#172A3A]/55 tabular-nums">
                          Diarsipkan {formatIndonesianShortDate(item.work.archivedAt.slice(0, 10))}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#172A3A]">{item.work.clientSnapshot.name}</p>
                      <p className="text-[11px] text-[#172A3A]/65">
                        {item.work.workCategoryNameSnapshot}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <WorkStatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {item.docVerifiedCount}/{item.docTotalCount} file
                    </td>
                    <td className="px-4 py-3 font-medium tabular-nums whitespace-nowrap">
                      {formatRupiah(item.financialSummary.totalInvoiceFinal)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0E6245] tabular-nums whitespace-nowrap">
                      {formatRupiah(item.financialSummary.invoiceBasedProfit)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenWork(item.work.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] font-medium"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Lihat</span>
                        </button>
                        {item.docTotalCount > 0 && (
                          <button
                            type="button"
                            disabled={downloadingZipId === item.work.id}
                            onClick={() => void handleDownloadZip(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-[#172A3A] hover:bg-slate-50 font-medium disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{downloadingZipId === item.work.id ? 'ZIP...' : 'ZIP'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={restoringId === item.work.id}
                          onClick={() => void handleRestore(item.work.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-[#172A3A] hover:bg-slate-50 font-medium disabled:opacity-50"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{restoringId === item.work.id ? 'Memulihkan...' : 'Pulihkan'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
