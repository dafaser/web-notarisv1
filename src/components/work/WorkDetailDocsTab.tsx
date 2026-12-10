import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FolderOpen,
  FolderPlus,
  History,
  Link2,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, triggerBrowserDownload } from '../../lib/api';
import { formatIndonesianShortDate } from '../../shared/domain';
import type {
  WorkChecklistItem,
  WorkDataBundle,
  WorkDocument,
  WorkDocumentVersion,
  WorkItem,
  WorkVerificationStatus,
  WorkVirtualFolder,
} from '../../shared/types';
import {
  formatFileSize,
  VERIFICATION_STATUS_LABELS,
} from '../../shared/workDomain';
import { WorkConfirmModal, WorkVerificationBadge } from './WorkBadges';
import { WorkDocumentPreviewModal } from './WorkDocumentPreviewModal';
import { WorkDocumentUploadZone } from './WorkDocumentUploadZone';

interface WorkDetailDocsTabProps {
  bundle: WorkDataBundle;
  work: WorkItem;
  documents: WorkDocument[];
  checklists: WorkChecklistItem[];
  versionsByDocId: Record<string, WorkDocumentVersion[]>;
  onRefresh: () => Promise<void>;
}

export function WorkDetailDocsTab({
  bundle,
  work,
  documents,
  checklists,
  versionsByDocId,
  onRefresh,
}: WorkDetailDocsTabProps) {
  const [groupBy, setGroupBy] = useState<'folder' | 'category'>('folder');
  const [hideEmptyFolders, setHideEmptyFolders] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(new Set());
  const [zipBusy, setZipBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Preview Modal
  const [previewDoc, setPreviewDoc] = useState<WorkDocument | null>(null);
  const [previewPathOverride, setPreviewPathOverride] = useState<string | undefined>(undefined);
  const [previewVerLabel, setPreviewVerLabel] = useState<string | undefined>(undefined);

  // Manage Folders Modal
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [foldersDraft, setFoldersDraft] = useState<WorkVirtualFolder[]>(work.folderStructure);
  const [newFolderName, setNewFolderName] = useState('');

  // Verify Modal
  const [verifyDoc, setVerifyDoc] = useState<WorkDocument | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<WorkVerificationStatus>('VERIFIED_INTERNAL');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [savingVerify, setSavingVerify] = useState(false);

  // Version Modal & Upload New Version
  const [versionDoc, setVersionDoc] = useState<WorkDocument | null>(null);
  const [loadedVersions, setLoadedVersions] = useState<WorkDocumentVersion[]>([]);
  const [versionNote, setVersionNote] = useState('');
  const [uploadingVersion, setUploadingVersion] = useState(false);
  const [versionProgress, setVersionProgress] = useState(0);
  const versionInputRef = useRef<HTMLInputElement | null>(null);

  // Edit Metadata Modal
  const [editDoc, setEditDoc] = useState<WorkDocument | null>(null);
  const [editForm, setEditForm] = useState({
    displayName: '',
    categoryId: '',
    folderId: '',
    notes: '',
  });

  // Link Checklist Modal
  const [linkDoc, setLinkDoc] = useState<WorkDocument | null>(null);

  // Delete Permanent Confirm
  const [deleteTargetDoc, setDeleteTargetDoc] = useState<WorkDocument | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  const visibleDocs = useMemo(
    () => documents.filter((d) => !d.isArchived),
    [documents],
  );

  const sortedFolders = useMemo(
    () => [...work.folderStructure].sort((a, b) => a.sortOrder - b.sortOrder),
    [work.folderStructure],
  );

  const groupedSections = useMemo(() => {
    if (groupBy === 'folder') {
      const list = sortedFolders.map((f) => ({
        key: f.id,
        title: f.name,
        docs: visibleDocs.filter((d) => d.folderId === f.id),
      }));
      const orphanDocs = visibleDocs.filter(
        (d) => !sortedFolders.some((f) => f.id === d.folderId),
      );
      if (orphanDocs.length > 0) {
        list.push({ key: '_other', title: 'Folder Lainnya', docs: orphanDocs });
      }
      return hideEmptyFolders ? list.filter((g) => g.docs.length > 0) : list;
    }

    const catMap = new Map<string, WorkDocument[]>();
    for (const d of visibleDocs) {
      const label = d.categoryNameSnapshot || 'Lainnya';
      const arr = catMap.get(label) || [];
      arr.push(d);
      catMap.set(label, arr);
    }
    return Array.from(catMap.entries()).map(([title, docs]) => ({
      key: title,
      title,
      docs,
    }));
  }, [groupBy, sortedFolders, visibleDocs, hideEmptyFolders]);

  const toggleSelect = (id: string) => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownloadSingle = async (d: WorkDocument) => {
    setErrorMsg(null);
    try {
      const bytes = await api.downloadWorkFileBytes(d.currentStoragePath);
      triggerBrowserDownload(
        new Blob([bytes as BlobPart], { type: d.mimeType || 'application/octet-stream' }),
        d.originalFileName,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh file dokumen.');
    }
  };

  const handleDownloadZip = async (onlySelected: boolean) => {
    const targets = onlySelected
      ? visibleDocs.filter((d) => selectedDocIds.has(d.id))
      : visibleDocs;
    if (targets.length === 0) return;
    setZipBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await api.downloadWorkDocumentsZip({
        workNumber: work.workNumber,
        documents: targets,
        folders: work.folderStructure,
      });
      setNotice(
        res.skippedCount > 0
          ? `ZIP diunduh. ${res.skippedCount} file dilewati karena tidak ditemukan di Storage.`
          : `Berhasil mengunduh arsip ZIP (${targets.length} file).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat file ZIP dokumen.');
    } finally {
      setZipBusy(false);
    }
  };

  const handleSaveFolders = async () => {
    await api.updateWorkFolders(work.id, foldersDraft);
    setFolderModalOpen(false);
    await onRefresh();
  };

  const handleSaveVerification = async () => {
    if (!verifyDoc) return;
    setSavingVerify(true);
    try {
      await api.updateWorkDocumentMetadata({
        workId: work.id,
        documentId: verifyDoc.id,
        patch: {
          verificationStatus: verifyStatus,
          verificationNotes: verifyNotes,
        },
      });
      setVerifyDoc(null);
      await onRefresh();
    } finally {
      setSavingVerify(false);
    }
  };

  const openVersionsModal = async (d: WorkDocument) => {
    setVersionDoc(d);
    setVersionNote('');
    setLoadedVersions(versionsByDocId[d.id] || []);
    try {
      const fresh = await api.listWorkDocumentVersions(work.id, d.id);
      setLoadedVersions(fresh);
    } catch {
      // use cached versions
    }
  };

  const handleUploadNewVersionFile = async (file: File) => {
    if (!versionDoc) return;
    setUploadingVersion(true);
    setVersionProgress(5);
    setErrorMsg(null);
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const verId = `ver_${versionDoc.currentVersionNumber + 1}_${Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')}`;

    try {
      const handle = api.startWorkFileUpload({
        file,
        workId: work.id,
        documentId: versionDoc.id,
        versionId: verId,
        maxSizeMb: bundle.settings.maxUploadFileSizeMb,
        allowedExtensions: bundle.settings.allowedExtensions,
        onProgress: setVersionProgress,
      });
      const res = await handle.promise;
      await api.saveNewDocumentVersion({
        workId: work.id,
        documentId: versionDoc.id,
        versionId: verId,
        storagePath: res.storagePath,
        fileSize: res.fileSize,
        mimeType: res.mimeType,
        sha256: res.sha256,
        versionNotes:
          versionNote.trim() || `Pembaruan versi v${versionDoc.currentVersionNumber + 1}`,
      });
      const fresh = await api.listWorkDocumentVersions(work.id, versionDoc.id);
      setLoadedVersions(fresh);
      setVersionNote('');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah versi baru.');
    } finally {
      setUploadingVersion(false);
      setVersionProgress(0);
    }
  };

  const handleSaveEditMetadata = async () => {
    if (!editDoc) return;
    const cat = bundle.documentCategories.find((c) => c.id === editForm.categoryId);
    await api.updateWorkDocumentMetadata({
      workId: work.id,
      documentId: editDoc.id,
      patch: {
        displayName: editForm.displayName.trim() || editDoc.displayName,
        categoryId: editForm.categoryId,
        categoryNameSnapshot: cat?.name || editDoc.categoryNameSnapshot,
        folderId: editForm.folderId,
        notes: editForm.notes,
      },
    });
    setEditDoc(null);
    await onRefresh();
  };

  const handleConfirmDeletePermanent = async () => {
    if (!deleteTargetDoc) return;
    setDeletingDoc(true);
    try {
      const vers = await api.listWorkDocumentVersions(work.id, deleteTargetDoc.id);
      for (const v of vers) {
        if (v.storagePath) await api.deleteWorkStorageObjectSafe(v.storagePath);
      }
      if (deleteTargetDoc.currentStoragePath) {
        await api.deleteWorkStorageObjectSafe(deleteTargetDoc.currentStoragePath);
      }
      await api.deleteWorkDocumentPermanent({
        workId: work.id,
        documentId: deleteTargetDoc.id,
      });
      setDeleteTargetDoc(null);
      await onRefresh();
    } finally {
      setDeletingDoc(false);
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl bg-[#E6F6F0] px-4 py-2.5 text-xs text-[#0E6245] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      {/* Upload Dropzone */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#172A3A]">Unggah Dokumen Baru</h3>
            <p className="text-xs text-[#172A3A]/65">
              Berkas diunggah aman ke penyimpanan cloud pribadi dan otomatis masuk folder virtual.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFoldersDraft(work.folderStructure);
                setFolderModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium hover:bg-slate-50"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kelola Folder</span>
            </button>
            {selectedDocIds.size > 0 && (
              <button
                type="button"
                disabled={zipBusy}
                onClick={() => void handleDownloadZip(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#172A3A] text-white text-xs font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unduh ZIP Terpilih ({selectedDocIds.size})</span>
              </button>
            )}
            {visibleDocs.length > 0 && (
              <button
                type="button"
                disabled={zipBusy}
                onClick={() => void handleDownloadZip(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#12695E] text-white text-xs font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{zipBusy ? 'Menyiapkan ZIP...' : `Unduh Semua ZIP (${visibleDocs.length})`}</span>
              </button>
            )}
          </div>
        </div>

        <WorkDocumentUploadZone
          targetWorkId={work.id}
          documentCategories={bundle.documentCategories}
          folders={work.folderStructure}
          maxSizeMb={bundle.settings.maxUploadFileSizeMb}
          allowedExtensions={bundle.settings.allowedExtensions}
          autoCommitToFirestore
          onCommittedDocument={onRefresh}
        />
      </div>

      {/* Grouping & Visibility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setGroupBy('folder')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              groupBy === 'folder' ? 'bg-[#12695E] text-white' : 'text-[#172A3A]/75'
            }`}
          >
            Kelompokkan per Folder
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('category')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              groupBy === 'category' ? 'bg-[#12695E] text-white' : 'text-[#172A3A]/75'
            }`}
          >
            Kelompokkan per Kategori
          </button>
        </div>

        {groupBy === 'folder' && (
          <label className="inline-flex items-center gap-2 text-xs text-[#172A3A] cursor-pointer">
            <input
              type="checkbox"
              checked={hideEmptyFolders}
              onChange={(e) => setHideEmptyFolders(e.target.checked)}
              className="accent-[#12695E]"
            />
            <span>Sembunyikan folder kosong</span>
          </label>
        )}
      </div>

      {/* Document Folder Sections */}
      <div className="space-y-4">
        {groupedSections.map((section) => (
          <div
            key={section.key}
            className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden"
          >
            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                <h4 className="text-xs font-semibold text-[#172A3A]">{section.title}</h4>
              </div>
              <span className="text-[11px] font-medium text-[#172A3A]/65 tabular-nums">
                {section.docs.length} dokumen
              </span>
            </div>

            {section.docs.length === 0 ? (
              <p className="p-4 text-xs text-[#172A3A]/50">Belum ada file di folder ini.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {section.docs.map((d) => (
                  <div
                    key={d.id}
                    className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/60"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedDocIds.has(d.id)}
                        onChange={() => toggleSelect(d.id)}
                        aria-label={`Pilih ${d.displayName}`}
                        className="mt-1 w-4 h-4 accent-[#12695E] shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#172A3A]">
                            {d.displayName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-[#172A3A]">
                            v{d.currentVersionNumber}
                          </span>
                          <WorkVerificationBadge status={d.verificationStatus} />
                        </div>
                        <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                          {d.originalFileName} · {d.categoryNameSnapshot} · {formatFileSize(d.fileSize)} ·{' '}
                          {formatIndonesianShortDate(d.createdAt.slice(0, 10))}
                          {d.linkedChecklistIds.length > 0 && (
                            <span className="text-[#12695E] font-medium">
                              {' '}
                              · Tertaut {d.linkedChecklistIds.length} checklist
                            </span>
                          )}
                        </p>
                        {d.verificationNotes && (
                          <p className="text-[11px] text-[#0E6245] italic">
                            Catatan verifikasi: {d.verificationNotes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pl-7 lg:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewPathOverride(undefined);
                          setPreviewVerLabel(undefined);
                          setPreviewDoc(d);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] text-[11px] font-medium"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pratinjau</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownloadSingle(d)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unduh</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setVerifyDoc(d);
                          setVerifyStatus(d.verificationStatus);
                          setVerifyNotes(d.verificationNotes);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium hover:bg-slate-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Verifikasi</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void openVersionsModal(d)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium hover:bg-slate-50"
                      >
                        <History className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Versi</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLinkDoc(d)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium hover:bg-slate-50"
                      >
                        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Checklist</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditDoc(d);
                          setEditForm({
                            displayName: d.displayName,
                            categoryId: d.categoryId,
                            folderId: d.folderId,
                            notes: d.notes,
                          });
                        }}
                        aria-label={`Edit metadata ${d.displayName}`}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTargetDoc(d)}
                        aria-label={`Hapus permanen ${d.displayName}`}
                        className="p-1.5 rounded-lg border border-red-200 text-[#991B1B] hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Preview Modal */}
      <WorkDocumentPreviewModal
        open={Boolean(previewDoc)}
        document={previewDoc}
        storagePathOverride={previewPathOverride}
        versionLabel={previewVerLabel}
        onClose={() => setPreviewDoc(null)}
      />

      {/* Manage Folders Modal */}
      {folderModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">Kelola Folder Pekerjaan</h3>
              <button type="button" onClick={() => setFolderModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 space-y-3 max-h-[65vh] overflow-y-auto text-xs">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Nama folder baru..."
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newFolderName.trim()) return;
                    setFoldersDraft((prev) => [
                      ...prev,
                      {
                        id: `fld_c_${Date.now()}`,
                        name: newFolderName.trim(),
                        sortOrder: prev.length + 1,
                      },
                    ]);
                    setNewFolderName('');
                  }}
                  className="px-3 py-2 rounded-xl bg-[#12695E] text-white font-medium"
                >
                  Tambah
                </button>
              </div>
              {foldersDraft.map((f, idx) => (
                <div key={f.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={f.name}
                    onChange={(e) =>
                      setFoldersDraft((prev) =>
                        prev.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                  <span className="text-[11px] text-slate-400 tabular-nums">#{idx + 1}</span>
                </div>
              ))}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button type="button" onClick={() => setFolderModalOpen(false)} className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs">
                Batal
              </button>
              <button type="button" onClick={() => void handleSaveFolders()} className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium">
                Simpan Folder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Verify Document Modal */}
      {verifyDoc && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">Verifikasi Internal Dokumen</h3>
              <button type="button" onClick={() => setVerifyDoc(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="font-semibold text-[#172A3A]">{verifyDoc.displayName}</p>
              <label className="block font-medium space-y-1">
                <span>Status Verifikasi</span>
                <select
                  value={verifyStatus}
                  onChange={(e) => setVerifyStatus(e.target.value as WorkVerificationStatus)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                >
                  {Object.entries(VERIFICATION_STATUS_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block font-medium space-y-1">
                <span>Catatan Verifikasi Internal</span>
                <textarea
                  rows={3}
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  placeholder="Contoh: KTP dan NPWP sudah dicek sesuai nama di akta..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button type="button" onClick={() => setVerifyDoc(null)} className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs">
                Batal
              </button>
              <button
                type="button"
                disabled={savingVerify}
                onClick={() => void handleSaveVerification()}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium disabled:opacity-50"
              >
                {savingVerify ? 'Menyimpan...' : 'Simpan Verifikasi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Versions History & Upload New Version Modal */}
      {versionDoc && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#172A3A]">Riwayat Versi Dokumen</h3>
                <p className="text-xs text-[#172A3A]/65">{versionDoc.displayName}</p>
              </div>
              <button type="button" onClick={() => setVersionDoc(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs max-h-[70vh] overflow-y-auto">
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5">
                <p className="font-semibold text-[#172A3A]">
                  Unggah Versi Baru (v{versionDoc.currentVersionNumber + 1})
                </p>
                <input
                  type="text"
                  value={versionNote}
                  onChange={(e) => setVersionNote(e.target.value)}
                  placeholder="Catatan revisi/perubahan versi..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                />
                <input
                  ref={versionInputRef}
                  type="file"
                  accept={bundle.settings.allowedExtensions.map((ext) => `.${ext}`).join(',')}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleUploadNewVersionFile(f);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingVersion}
                  onClick={() => versionInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] text-white font-medium disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {uploadingVersion
                      ? `Mengunggah ${versionProgress}%...`
                      : 'Pilih File Versi Baru'}
                  </span>
                </button>
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {loadedVersions.map((v) => (
                  <div key={v.id} className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#172A3A]">
                        Versi v{v.versionNumber}{' '}
                        {v.id === versionDoc.currentVersionId && (
                          <span className="ml-1 px-1.5 py-0.5 rounded bg-[#12695E]/10 text-[#12695E] text-[10px]">
                            Aktif
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                        {formatFileSize(v.fileSize)} · {formatIndonesianShortDate(v.uploadedAt.slice(0, 10))}
                      </p>
                      {v.versionNotes && <p className="text-[11px] text-[#172A3A]/75 mt-0.5">{v.versionNotes}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewPathOverride(v.storagePath);
                        setPreviewVerLabel(`v${v.versionNumber}`);
                        setPreviewDoc(versionDoc);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-medium hover:bg-slate-50"
                    >
                      Lihat
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Link to Checklist Modal */}
      {linkDoc && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">Tautkan Dokumen ke Checklist</h3>
              <button type="button" onClick={() => setLinkDoc(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2 text-xs">
              {checklists.length === 0 ? (
                <p className="text-center py-6 text-[#172A3A]/60">Belum ada item checklist pada pekerjaan ini.</p>
              ) : (
                checklists.map((c) => {
                  const isLinked = linkDoc.linkedChecklistIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-2.5 cursor-pointer hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={isLinked}
                        onChange={async () => {
                          await api.linkDocumentToChecklist({
                            workId: work.id,
                            documentId: linkDoc.id,
                            checklistId: c.id,
                            link: !isLinked,
                          });
                          setLinkDoc((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  linkedChecklistIds: !isLinked
                                    ? [...prev.linkedChecklistIds, c.id]
                                    : prev.linkedChecklistIds.filter((id) => id !== c.id),
                                }
                              : null,
                          );
                          await onRefresh();
                        }}
                        className="mt-0.5 accent-[#12695E]"
                      />
                      <div>
                        <p className="font-semibold text-[#172A3A]">{c.title}</p>
                        <p className="text-[11px] text-[#172A3A]/60">{c.groupName}</p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-[#F8FAFC] flex justify-end">
              <button type="button" onClick={() => setLinkDoc(null)} className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium">
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editDoc && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#172A3A]">Edit Metadata Dokumen</h3>
              <button type="button" onClick={() => setEditDoc(null)} className="p-1 rounded-lg hover:bg-slate-100">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <label className="block font-medium space-y-1">
                <span>Nama Tampilan</span>
                <input
                  type="text"
                  value={editForm.displayName}
                  onChange={(e) => setEditForm((f) => ({ ...f, displayName: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block font-medium space-y-1">
                <span>Kategori Dokumen</span>
                <select
                  value={editForm.categoryId}
                  onChange={(e) => setEditForm((f) => ({ ...f, categoryId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                >
                  {bundle.documentCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block font-medium space-y-1">
                <span>Folder</span>
                <select
                  value={editForm.folderId}
                  onChange={(e) => setEditForm((f) => ({ ...f, folderId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                >
                  {sortedFolders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block font-medium space-y-1">
                <span>Catatan</span>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button type="button" onClick={() => setEditDoc(null)} className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs">
                Batal
              </button>
              <button type="button" onClick={() => void handleSaveEditMetadata()} className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium">
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}

      <WorkConfirmModal
        open={Boolean(deleteTargetDoc)}
        title="Hapus Dokumen Secara Permanen?"
        message={`Dokumen "${deleteTargetDoc?.displayName}" beserta seluruh riwayat versinya di Firebase Storage dan Firestore akan dihapus permanen.`}
        confirmLabel="Ya, Hapus Permanen"
        danger
        busy={deletingDoc}
        onConfirm={() => void handleConfirmDeletePermanent()}
        onClose={() => setDeleteTargetDoc(null)}
      />
    </div>
  );
}
