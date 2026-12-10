import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CloudUpload,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  WorkDocumentCategory,
  WorkVirtualFolder,
} from '../../shared/types';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  extractFileExtension,
  formatFileSize,
} from '../../shared/workDomain';

export interface UploadedWorkFileDraftItem {
  localKey: string;
  documentId: string;
  versionId: string;
  originalFileName: string;
  displayName: string;
  fileExtension: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  storagePath: string;
  categoryId: string;
  categoryNameSnapshot: string;
  folderId: string;
  notes: string;
  status: 'UPLOADING' | 'UPLOADED' | 'FAILED';
  progressPercent: number;
  errorMessage?: string;
}

interface WorkDocumentUploadZoneProps {
  targetWorkId: string;
  documentCategories: WorkDocumentCategory[];
  folders: WorkVirtualFolder[];
  maxSizeMb: number;
  allowedExtensions: string[];
  /**
   * When true, uploads are immediately committed to Firestore subcollection as WorkDocument records
   * (used inside WorkDetailPage). When false, staged items are reported via onStagedItemsChange (used inside WorkFormPage).
   */
  autoCommitToFirestore?: boolean;
  onCommittedDocument?: () => Promise<void> | void;
  stagedItems?: UploadedWorkFileDraftItem[];
  onStagedItemsChange?: React.Dispatch<React.SetStateAction<UploadedWorkFileDraftItem[]>>;
}

function makeUploadIds() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return {
    localKey: `up_${rand}`,
    documentId: `wdoc_${rand}`,
    versionId: `ver_1_${rand}`,
  };
}

export function WorkDocumentUploadZone({
  targetWorkId,
  documentCategories,
  folders,
  maxSizeMb,
  allowedExtensions,
  autoCommitToFirestore = false,
  onCommittedDocument,
  stagedItems: externalStagedItems,
  onStagedItemsChange,
}: WorkDocumentUploadZoneProps) {
  const [internalItems, setInternalItems] = useState<UploadedWorkFileDraftItem[]>([]);
  const items = externalStagedItems ?? internalItems;
  const setItems = onStagedItemsChange ?? setInternalItems;

  const activeDocCategories = documentCategories.filter((c) => c.isActive);
  const defaultCat = activeDocCategories[0] || documentCategories[0];
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    defaultCat?.id || 'dcat_persyaratan',
  );
  const [selectedFolderId, setSelectedFolderId] = useState(
    defaultCat?.defaultFolderId || folders[0]?.id || 'fld_02_persyaratan',
  );

  const [dragActive, setDragActive] = useState(false);
  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const cameraPickerRef = useRef<HTMLInputElement | null>(null);
  const activeHandlesRef = useRef<Record<string, { cancel: () => void; file: File }>>({});

  useEffect(() => {
    const found = documentCategories.find((c) => c.id === selectedCategoryId);
    if (found?.defaultFolderId && folders.some((f) => f.id === found.defaultFolderId)) {
      setSelectedFolderId(found.defaultFolderId);
    }
  }, [selectedCategoryId, documentCategories, folders]);

  const startSingleUpload = async (
    file: File,
    existingKey?: string,
    overrideCatId?: string,
    overrideFolderId?: string,
  ) => {
    const ids = makeUploadIds();
    const key = existingKey || ids.localKey;
    const catId = overrideCatId || selectedCategoryId;
    const folderId = overrideFolderId || selectedFolderId || folders[0]?.id || 'fld_02_persyaratan';
    const cat = documentCategories.find((c) => c.id === catId);
    const catName = cat?.name || 'Dokumen Persyaratan';
    const ext = extractFileExtension(file.name);

    const validation = await api.validateWorkUploadFile(
      file,
      maxSizeMb,
      allowedExtensions.length > 0 ? allowedExtensions : ALLOWED_UPLOAD_EXTENSIONS,
    );

    if (!validation.ok) {
      const failedItem: UploadedWorkFileDraftItem = {
        localKey: key,
        documentId: ids.documentId,
        versionId: ids.versionId,
        originalFileName: file.name,
        displayName: file.name.replace(/\.[^.]+$/, ''),
        fileExtension: ext,
        mimeType: file.type || 'application/octet-stream',
        fileSize: file.size,
        sha256: '',
        storagePath: '',
        categoryId: catId,
        categoryNameSnapshot: catName,
        folderId,
        notes: '',
        status: 'FAILED',
        progressPercent: 0,
        errorMessage: validation.error || 'Berkas tidak lolos validasi keamanan.',
      };
      setItems((prev) =>
        existingKey
          ? prev.map((it) => (it.localKey === key ? failedItem : it))
          : [failedItem, ...prev],
      );
      return;
    }

    const baseDraft: UploadedWorkFileDraftItem = {
      localKey: key,
      documentId: ids.documentId,
      versionId: ids.versionId,
      originalFileName: file.name,
      displayName: file.name.replace(/\.[^.]+$/, ''),
      fileExtension: validation.extension,
      mimeType: validation.detectedMime,
      fileSize: file.size,
      sha256: '',
      storagePath: '',
      categoryId: catId,
      categoryNameSnapshot: catName,
      folderId,
      notes: '',
      status: 'UPLOADING',
      progressPercent: 5,
    };

    setItems((prev) =>
      existingKey
        ? prev.map((it) => (it.localKey === key ? baseDraft : it))
        : [baseDraft, ...prev],
    );

    const handle = api.startWorkFileUpload({
      file,
      workId: targetWorkId,
      documentId: ids.documentId,
      versionId: ids.versionId,
      maxSizeMb,
      allowedExtensions,
      onProgress: (percent) => {
        setItems((prev) =>
          prev.map((it) => (it.localKey === key ? { ...it, progressPercent: percent } : it)),
        );
      },
    });

    activeHandlesRef.current[key] = { cancel: handle.cancel, file };

    try {
      const res = await handle.promise;
      if (autoCommitToFirestore) {
        await api.saveUploadedWorkDocument({
          workId: targetWorkId,
          documentId: ids.documentId,
          versionId: ids.versionId,
          originalFileName: file.name,
          displayName: baseDraft.displayName,
          fileExtension: validation.extension,
          mimeType: res.mimeType,
          fileSize: res.fileSize,
          sha256: res.sha256,
          storagePath: res.storagePath,
          categoryId: catId,
          categoryNameSnapshot: catName,
          folderId,
          notes: '',
        });
        setItems((prev) => prev.filter((it) => it.localKey !== key));
        delete activeHandlesRef.current[key];
        await onCommittedDocument?.();
      } else {
        setItems((prev) =>
          prev.map((it) =>
            it.localKey === key
              ? {
                  ...it,
                  status: 'UPLOADED',
                  progressPercent: 100,
                  storagePath: res.storagePath,
                  sha256: res.sha256,
                  mimeType: res.mimeType,
                  fileSize: res.fileSize,
                  errorMessage: undefined,
                }
              : it,
          ),
        );
      }
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError';
      const msg = aborted
        ? 'Unggahan dibatalkan.'
        : err instanceof Error
          ? err.message
          : 'Gagal mengunggah file dokumen.';
      setItems((prev) =>
        prev.map((it) =>
          it.localKey === key
            ? {
                ...it,
                status: 'FAILED',
                progressPercent: 0,
                errorMessage: msg,
              }
            : it,
        ),
      );
    }
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    Array.from(fileList).forEach((file) => {
      void startSingleUpload(file);
    });
  };

  const handleCancelOrRemove = async (item: UploadedWorkFileDraftItem) => {
    const active = activeHandlesRef.current[item.localKey];
    if (item.status === 'UPLOADING' && active) {
      active.cancel();
    }
    if (item.storagePath) {
      await api.deleteWorkStorageObjectSafe(item.storagePath);
    }
    delete activeHandlesRef.current[item.localKey];
    setItems((prev) => prev.filter((it) => it.localKey !== item.localKey));
  };

  const handleRetry = (item: UploadedWorkFileDraftItem) => {
    const active = activeHandlesRef.current[item.localKey];
    if (!active?.file) return;
    void startSingleUpload(active.file, item.localKey, item.categoryId, item.folderId);
  };

  return (
    <div className="space-y-3">
      {/* Default Category & Folder Before Upload */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className="text-xs font-medium text-[#172A3A] space-y-1">
          <span>Kategori Dokumen Default</span>
          <select
            value={selectedCategoryId}
            onChange={(e) => setSelectedCategoryId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            {activeDocCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-medium text-[#172A3A] space-y-1">
          <span>Simpan ke Folder</span>
          <select
            value={selectedFolderId}
            onChange={(e) => setSelectedFolderId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            {[...folders]
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
        </label>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFilesSelected(e.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
          dragActive
            ? 'border-[#12695E] bg-[#12695E]/8'
            : 'border-slate-300 bg-[#F8FAFC] hover:border-slate-400'
        }`}
      >
        <input
          ref={filePickerRef}
          type="file"
          multiple
          accept={allowedExtensions.map((ext) => `.${ext}`).join(',')}
          onChange={(e) => {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={cameraPickerRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-[#12695E] flex items-center justify-center mx-auto mb-2.5">
          <CloudUpload className="w-5 h-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-[#172A3A]">
          Seret &amp; lepas file berkas di sini
        </p>
        <p className="text-xs text-[#172A3A]/65 mt-1">
          Mendukung PDF, DOC/DOCX, XLS/XLSX, JPG, PNG, WEBP · Maks. {maxSizeMb} MB per file
        </p>

        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => filePickerRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium min-h-[40px]"
          >
            <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pilih File</span>
          </button>

          <button
            type="button"
            onClick={() => cameraPickerRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#172A3A] text-xs font-medium min-h-[40px]"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Foto Kamera (HP)</span>
          </button>
        </div>
      </div>

      {/* Upload Queue / Staged Files */}
      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.localKey}
              className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  {item.status === 'UPLOADED' && !autoCommitToFirestore ? (
                    <input
                      type="text"
                      aria-label="Judul tampilan dokumen"
                      value={item.displayName}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it) =>
                            it.localKey === item.localKey ? { ...it, displayName: e.target.value } : it,
                          ),
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#172A3A]"
                    />
                  ) : (
                    <p className="text-xs font-semibold text-[#172A3A] truncate">
                      {item.displayName || item.originalFileName}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#172A3A]/65 tabular-nums">
                    <span>{item.originalFileName}</span>
                    <span>· {formatFileSize(item.fileSize)}</span>
                    {item.status === 'UPLOADED' && (
                      <span className="inline-flex items-center gap-1 text-[#0E6245] font-medium">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Siap ditautkan
                      </span>
                    )}
                    {item.status === 'UPLOADING' && (
                      <span className="text-[#12695E] font-medium">
                        Mengunggah {item.progressPercent}%
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {item.status === 'FAILED' && activeHandlesRef.current[item.localKey]?.file && (
                    <button
                      type="button"
                      onClick={() => handleRetry(item)}
                      className="px-2.5 py-1 rounded-lg bg-[#12695E]/10 text-[#12695E] text-[11px] font-medium hover:bg-[#12695E]/15"
                    >
                      Coba Ulang
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCancelOrRemove(item)}
                    aria-label="Hapus atau batalkan unggahan"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-[#991B1B] hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {item.status === 'UPLOADING' && (
                <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-[#12695E] transition-all"
                    style={{ width: `${item.progressPercent}%` }}
                  />
                </div>
              )}

              {item.status === 'FAILED' && item.errorMessage && (
                <p className="text-[11px] text-[#991B1B] bg-red-50 rounded-lg px-2.5 py-1.5">
                  {item.errorMessage}
                </p>
              )}

              {item.status === 'UPLOADED' && !autoCommitToFirestore && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <select
                    aria-label="Kategori file"
                    value={item.categoryId}
                    onChange={(e) => {
                      const cat = documentCategories.find((c) => c.id === e.target.value);
                      setItems((prev) =>
                        prev.map((it) =>
                          it.localKey === item.localKey
                            ? {
                                ...it,
                                categoryId: e.target.value,
                                categoryNameSnapshot: cat?.name || it.categoryNameSnapshot,
                              }
                            : it,
                        ),
                      );
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] bg-white"
                  >
                    {activeDocCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Folder file"
                    value={item.folderId}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it) =>
                          it.localKey === item.localKey ? { ...it, folderId: e.target.value } : it,
                        ),
                      )
                    }
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] bg-white"
                  >
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    aria-label="Catatan file"
                    value={item.notes}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it) =>
                          it.localKey === item.localKey ? { ...it, notes: e.target.value } : it,
                        ),
                      )
                    }
                    placeholder="Catatan singkat file..."
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px]"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

    </div>
  );
}
