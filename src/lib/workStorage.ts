import { zipSync } from 'fflate';
import {
  Bytes,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytesResumable, type UploadTask } from 'firebase/storage';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  sanitizeUploadFileName,
  sanitizeZipSegment,
  validateUploadFileBytes,
} from '../shared/workDomain';
import type { WorkDocument, WorkVirtualFolder } from '../shared/workTypes';
import {
  auth,
  checkCloudStorageStatus,
  db,
  markCloudStorageUnavailable,
  storage,
} from './firebase';
import { StoreError } from './firestoreStore';

const WORK_CHUNK_SIZE_BYTES = 400 * 1024;
const WORK_CHUNK_BATCH_SIZE = 4;
const MAX_WORK_FILE_BYTES = 10 * 1024 * 1024;
const MAX_WORK_CHUNK_COUNT = 30;
const CLOUD_UPLOAD_STALL_TIMEOUT_MS = 8_000;
const FIRESTORE_BLOB_PREFIX = 'firestore://';

export interface StorageUploadHandle {
  cancel: () => void;
  promise: Promise<{
    storagePath: string;
    fileSize: number;
    mimeType: string;
    sha256: string;
  }>;
}

function sanitizeRuleId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function buildWorkStoragePath(params: {
  uid: string;
  workId: string;
  documentId: string;
  versionId: string;
  fileName: string;
}): string {
  const safeFile = sanitizeUploadFileName(params.fileName);
  return `users/${params.uid}/work-files/${params.workId}/${params.documentId}/${params.versionId}/${safeFile}`;
}

export function buildFirestoreWorkBlobPath(uid: string, blobId: string): string {
  return `${FIRESTORE_BLOB_PREFIX}users/${uid}/workFileBlobs/${blobId}`;
}

export function isFirestoreWorkBlobPath(storagePath: string): boolean {
  return storagePath.startsWith(FIRESTORE_BLOB_PREFIX);
}

function parseFirestoreWorkBlobPath(storagePath: string, uid: string): string | null {
  const prefix = `${FIRESTORE_BLOB_PREFIX}users/${uid}/workFileBlobs/`;
  if (!storagePath.startsWith(prefix)) return null;
  const blobId = storagePath.slice(prefix.length);
  if (!blobId || blobId.includes('/') || !/^[a-zA-Z0-9_-]{1,128}$/.test(blobId)) {
    return null;
  }
  return blobId;
}

export async function readFileHeaderBytes(file: File, byteCount = 16): Promise<Uint8Array> {
  const slice = file.slice(0, byteCount);
  const buf = await slice.arrayBuffer();
  return new Uint8Array(buf);
}

export async function computeFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function validateWorkUploadFile(
  file: File,
  maxSizeMb: number = 10,
  allowedExtensions: readonly string[] = ALLOWED_UPLOAD_EXTENSIONS,
): Promise<{ ok: boolean; error?: string; extension: string; detectedMime: string }> {
  const header = await readFileHeaderBytes(file, 16);
  return validateUploadFileBytes(
    { name: file.name, type: file.type, size: file.size },
    header,
    maxSizeMb,
    allowedExtensions,
  );
}

async function deleteWorkFileBlobByIdSafe(uid: string, blobId: string): Promise<void> {
  try {
    const chunksCol = collection(db, 'users', uid, 'workFileBlobs', blobId, 'chunks');
    const snap = await getDocs(query(chunksCol, where('ownerId', '==', uid)));
    const chunkDocs = snap.docs;
    for (let i = 0; i < chunkDocs.length; i += 200) {
      const batch = writeBatch(db);
      chunkDocs.slice(i, i + 200).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch {
    // Ignore missing/already cleaned up chunks during compensating cleanup
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'workFileBlobs', blobId));
    await batch.commit();
  } catch {
    // Ignore missing/already cleaned up blob metadata doc
  }
}

async function uploadWorkFileToFirestoreChunks(params: {
  uid: string;
  file: File;
  workId: string;
  documentId: string;
  versionId: string;
  mimeType: string;
  sha256: string;
  isCancelled: () => boolean;
  onProgress?: (percent: number) => void;
}): Promise<{
  storagePath: string;
  fileSize: number;
  mimeType: string;
  sha256: string;
}> {
  if (params.file.size <= 0 || params.file.size > MAX_WORK_FILE_BYTES) {
    throw new StoreError(400, 'FILE_TOO_LARGE', 'Ukuran file melebihi batas maksimum 10 MB.');
  }

  const rawBytes = new Uint8Array(await params.file.arrayBuffer());
  if (params.isCancelled()) {
    throw new DOMException('Upload dibatalkan oleh pengguna.', 'AbortError');
  }

  const chunkCount = Math.ceil(rawBytes.length / WORK_CHUNK_SIZE_BYTES);
  if (chunkCount < 1 || chunkCount > MAX_WORK_CHUNK_COUNT) {
    throw new StoreError(400, 'FILE_TOO_LARGE', 'Jumlah potongan file melebihi batas sistem.');
  }

  const safeWorkId = sanitizeRuleId(params.workId, 'wrk_draft');
  const safeDocId = sanitizeRuleId(params.documentId, 'wdoc');
  const safeVerId = sanitizeRuleId(params.versionId, 'ver_1');
  const blobId = sanitizeRuleId(`${safeDocId}_${safeVerId}`, 'wblob');
  const safeFileName = (sanitizeUploadFileName(params.file.name) || 'dokumen').slice(0, 180);

  let uploadedChunks = 0;
  try {
    for (let start = 0; start < chunkCount; start += WORK_CHUNK_BATCH_SIZE) {
      if (params.isCancelled()) {
        await deleteWorkFileBlobByIdSafe(params.uid, blobId);
        throw new DOMException('Upload dibatalkan oleh pengguna.', 'AbortError');
      }

      const end = Math.min(chunkCount, start + WORK_CHUNK_BATCH_SIZE);
      const batch = writeBatch(db);
      for (let idx = start; idx < end; idx += 1) {
        const slice = rawBytes.slice(
          idx * WORK_CHUNK_SIZE_BYTES,
          Math.min(rawBytes.length, (idx + 1) * WORK_CHUNK_SIZE_BYTES),
        );
        const chunkRef = doc(
          db,
          'users',
          params.uid,
          'workFileBlobs',
          blobId,
          'chunks',
          String(idx).padStart(4, '0'),
        );
        batch.set(chunkRef, {
          ownerId: params.uid,
          index: idx,
          data: Bytes.fromUint8Array(slice),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      uploadedChunks = end;
      const pct = Math.min(95, 10 + Math.round((uploadedChunks / chunkCount) * 85));
      params.onProgress?.(pct);
    }

    if (params.isCancelled()) {
      await deleteWorkFileBlobByIdSafe(params.uid, blobId);
      throw new DOMException('Upload dibatalkan oleh pengguna.', 'AbortError');
    }

    const metaBatch = writeBatch(db);
    metaBatch.set(doc(db, 'users', params.uid, 'workFileBlobs', blobId), {
      ownerId: params.uid,
      id: blobId,
      workId: safeWorkId,
      documentId: safeDocId,
      versionId: safeVerId,
      fileName: safeFileName,
      mimeType: params.mimeType,
      fileSize: rawBytes.length,
      chunkCount,
      sha256: params.sha256,
      createdAt: serverTimestamp(),
    });
    await metaBatch.commit();

    params.onProgress?.(100);
    return {
      storagePath: buildFirestoreWorkBlobPath(params.uid, blobId),
      fileSize: rawBytes.length,
      mimeType: params.mimeType,
      sha256: params.sha256,
    };
  } catch (err) {
    if (uploadedChunks > 0) {
      await deleteWorkFileBlobByIdSafe(params.uid, blobId);
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof StoreError) {
      throw err;
    }
    throw new StoreError(
      503,
      'FIRESTORE_UPLOAD_FAILED',
      'Gagal menyimpan dokumen ke penyimpanan Firestore. Periksa koneksi internet Anda lalu coba ulang.',
    );
  }
}

async function uploadWorkFileToCloudStorage(params: {
  uid: string;
  file: File;
  workId: string;
  documentId: string;
  versionId: string;
  mimeType: string;
  sha256: string;
  setTask: (task: UploadTask | null) => void;
  isCancelled: () => boolean;
  onProgress?: (percent: number) => void;
}): Promise<{
  storagePath: string;
  fileSize: number;
  mimeType: string;
  sha256: string;
}> {
  const storagePath = buildWorkStoragePath({
    uid: params.uid,
    workId: params.workId,
    documentId: params.documentId,
    versionId: params.versionId,
    fileName: params.file.name,
  });

  const storageRef = ref(storage, storagePath);
  const uploadTask = uploadBytesResumable(storageRef, params.file, {
    contentType: params.mimeType,
    customMetadata: {
      workId: params.workId,
      documentId: params.documentId,
      versionId: params.versionId,
      sha256: params.sha256,
    },
  });
  params.setTask(uploadTask);

  return await new Promise((resolve, reject) => {
    let settled = false;
    let madeProgress = false;
    const stallTimer = setTimeout(() => {
      if (!settled && !madeProgress) {
        settled = true;
        try {
          uploadTask.cancel();
        } catch {
          // Ignore cancel error on stalled task
        }
        reject({ code: 'storage/stall-timeout' });
      }
    }, CLOUD_UPLOAD_STALL_TIMEOUT_MS);

    const finish = () => {
      clearTimeout(stallTimer);
      params.setTask(null);
    };

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.bytesTransferred > 0) {
          madeProgress = true;
        }
        if (snapshot.totalBytes > 0) {
          const pct = Math.min(99, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          params.onProgress?.(pct);
        }
      },
      (err) => {
        if (settled) return;
        settled = true;
        finish();
        const code =
          err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
        if (code === 'storage/canceled' && params.isCancelled()) {
          reject(new DOMException('Upload dibatalkan.', 'AbortError'));
          return;
        }
        reject(err);
      },
      () => {
        if (settled) return;
        settled = true;
        finish();
        params.onProgress?.(100);
        resolve({
          storagePath,
          fileSize: params.file.size,
          mimeType: params.mimeType,
          sha256: params.sha256,
        });
      },
    );
  });
}

export function startWorkFileUpload(params: {
  file: File;
  workId: string;
  documentId: string;
  versionId: string;
  maxSizeMb?: number;
  allowedExtensions?: readonly string[];
  onProgress?: (percent: number) => void;
}): StorageUploadHandle {
  let task: UploadTask | null = null;
  let cancelled = false;

  const promise = (async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      throw new StoreError(401, 'UNAUTHORIZED', 'Sesi login tidak aktif.');
    }

    const validation = await validateWorkUploadFile(
      params.file,
      params.maxSizeMb ?? 10,
      params.allowedExtensions ?? ALLOWED_UPLOAD_EXTENSIONS,
    );
    if (!validation.ok) {
      throw new StoreError(400, 'INVALID_FILE', validation.error || 'File tidak valid.');
    }

    if (cancelled) {
      throw new DOMException('Upload dibatalkan oleh pengguna.', 'AbortError');
    }

    params.onProgress?.(6);
    const sha256 = await computeFileSha256(params.file);
    if (cancelled) {
      throw new DOMException('Upload dibatalkan oleh pengguna.', 'AbortError');
    }
    params.onProgress?.(9);

    // Hybrid Strategy: Use Firebase Cloud Storage if activated & reachable;
    // otherwise transparently store encrypted-in-transit 400 KiB chunks in Firestore.
    const storageHealth = await checkCloudStorageStatus(uid);
    if (cancelled) {
      throw new DOMException('Upload dibatalkan oleh pengguna.', 'AbortError');
    }

    if (storageHealth.reachable && storageHealth.mode === 'cloud_storage') {
      try {
        return await uploadWorkFileToCloudStorage({
          uid,
          file: params.file,
          workId: params.workId,
          documentId: params.documentId,
          versionId: params.versionId,
          mimeType: validation.detectedMime,
          sha256,
          setTask: (nextTask) => {
            task = nextTask;
          },
          isCancelled: () => cancelled,
          onProgress: params.onProgress,
        });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
          throw new DOMException('Upload dibatalkan oleh pengguna.', 'AbortError');
        }
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || 'STORAGE_UPLOAD_FAILED')
            : 'STORAGE_UPLOAD_FAILED';
        markCloudStorageUnavailable(uid, code);
        // Seamless automatic fallback to Firestore Chunk Storage
      }
    }

    return await uploadWorkFileToFirestoreChunks({
      uid,
      file: params.file,
      workId: params.workId,
      documentId: params.documentId,
      versionId: params.versionId,
      mimeType: validation.detectedMime,
      sha256,
      isCancelled: () => cancelled,
      onProgress: params.onProgress,
    });
  })();

  return {
    cancel: () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        // Ignore cancellation if not started
      }
    },
    promise,
  };
}

/**
 * Authenticated SDK download — supports both Firestore Chunk Storage and Firebase Cloud Storage.
 * NEVER relies on persistent public download URLs.
 */
export async function downloadWorkFileBytes(storagePath: string): Promise<Uint8Array> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new StoreError(401, 'UNAUTHORIZED', 'Sesi login tidak aktif.');
  }

  if (isFirestoreWorkBlobPath(storagePath)) {
    const blobId = parseFirestoreWorkBlobPath(storagePath, uid);
    if (!blobId) {
      throw new StoreError(403, 'FORBIDDEN_PATH', 'Akses ke path file ditolak demi isolasi akun.');
    }

    const blobSnap = await getDoc(doc(db, 'users', uid, 'workFileBlobs', blobId));
    if (!blobSnap.exists()) {
      throw new StoreError(404, 'FILE_NOT_FOUND', 'File biner tidak ditemukan di penyimpanan Firestore.');
    }

    const meta = blobSnap.data() as { chunkCount?: number };
    const expectedChunks = Number(meta.chunkCount || 0);
    const chunksSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'workFileBlobs', blobId, 'chunks'),
        where('ownerId', '==', uid),
      ),
    );
    const ordered = chunksSnap.docs
      .map((d) => d.data() as { index: number; data: Bytes })
      .sort((a, b) => a.index - b.index);

    if (ordered.length === 0 || (expectedChunks > 0 && ordered.length < expectedChunks)) {
      throw new StoreError(500, 'FILE_CORRUPTED', 'Potongan file dokumen tidak lengkap.');
    }

    const arrays = ordered.map((item) => item.data.toUint8Array());
    const totalLength = arrays.reduce((sum, arr) => sum + arr.length, 0);
    const combined = new Uint8Array(totalLength);
    let offset = 0;
    for (const arr of arrays) {
      combined.set(arr, offset);
      offset += arr.length;
    }
    return combined;
  }

  if (!storagePath.startsWith(`users/${uid}/work-files/`)) {
    throw new StoreError(403, 'FORBIDDEN_PATH', 'Akses ke path file ditolak demi isolasi akun.');
  }
  try {
    const ab = await getBytes(ref(storage, storagePath));
    return new Uint8Array(ab);
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'storage/object-not-found') {
      throw new StoreError(404, 'FILE_NOT_FOUND', 'File binary tidak ditemukan di Firebase Cloud Storage.');
    }
    if (code === 'storage/unauthorized') {
      throw new StoreError(403, 'STORAGE_UNAUTHORIZED', 'Akses baca ke file Storage ditolak oleh aturan keamanan.');
    }
    throw new StoreError(503, 'STORAGE_DOWNLOAD_FAILED', 'Gagal mengunduh file dari Firebase Cloud Storage.');
  }
}

export async function deleteWorkStorageObjectSafe(storagePath: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  if (isFirestoreWorkBlobPath(storagePath)) {
    const blobId = parseFirestoreWorkBlobPath(storagePath, uid);
    if (!blobId) return;
    await deleteWorkFileBlobByIdSafe(uid, blobId);
    return;
  }

  if (!storagePath.startsWith(`users/${uid}/work-files/`)) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore missing/already cleaned up object during compensating cleanup
  }
}

export async function buildWorkDocumentsZipBlob(params: {
  workNumber: string;
  documents: WorkDocument[];
  folders: WorkVirtualFolder[];
  onProgress?: (completed: number, total: number) => void;
}): Promise<{ blob: Blob; filename: string; skippedCount: number }> {
  const rootFolder = sanitizeZipSegment(params.workNumber.replace(/\//g, '-'));
  const folderNameById = new Map(
    params.folders.map((f) => [f.id, sanitizeZipSegment(f.name)]),
  );

  const zipFiles: Record<string, Uint8Array> = {};
  const usedPaths = new Set<string>();
  let skippedCount = 0;

  const docs = params.documents.filter(
    (d) => !d.isArchived && d.currentStoragePath && d.uploadStatus !== 'FAILED' && d.uploadStatus !== 'PENDING_DELETE',
  );

  for (let i = 0; i < docs.length; i += 1) {
    const d = docs[i];
    try {
      const bytes = await downloadWorkFileBytes(d.currentStoragePath);
      const folderName = folderNameById.get(d.folderId) || '08. Dokumen Lainnya';
      const safeName = sanitizeZipSegment(d.displayName || d.originalFileName || `dokumen_${d.id}`);
      const ext = d.fileExtension ? `.${d.fileExtension.replace(/[^a-z0-9]/gi, '')}` : '';
      const hasExt = ext && safeName.toLowerCase().endsWith(ext.toLowerCase());
      const finalBase = hasExt ? safeName : `${safeName}${ext}`;

      const dotIdx = finalBase.lastIndexOf('.');
      const stem = dotIdx > 0 ? finalBase.slice(0, dotIdx) : finalBase;
      const suffix = dotIdx > 0 ? finalBase.slice(dotIdx) : '';

      let entryPath = `${rootFolder}/${folderName}/${stem}${suffix}`;
      let dup = 2;
      while (usedPaths.has(entryPath.toLowerCase())) {
        entryPath = `${rootFolder}/${folderName}/${stem}_(${dup})${suffix}`;
        dup += 1;
      }
      usedPaths.add(entryPath.toLowerCase());
      zipFiles[entryPath] = bytes;
    } catch {
      skippedCount += 1;
    }
    params.onProgress?.(i + 1, docs.length);
  }

  if (Object.keys(zipFiles).length === 0) {
    zipFiles[`${rootFolder}/README.txt`] = new TextEncoder().encode(
      'Tidak ada dokumen biner yang tersedia untuk diarsipkan pada pekerjaan ini.\n',
    );
  }

  const zipped = zipSync(zipFiles, { level: 6 });
  const blob = new Blob([zipped as BlobPart], { type: 'application/zip' });
  return {
    blob,
    filename: `Dokumen_${rootFolder}.zip`,
    skippedCount,
  };
}
