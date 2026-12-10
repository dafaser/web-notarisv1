import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import { isValidHexColor, normalizeHexColor } from '../shared/appearanceColorEngine';
import {
  APPEARANCE_SCHEMA_VERSION,
  createDefaultAppearancePreferences,
  resolveAppearanceTokens,
  sanitizeAppearanceConfig,
  sanitizeAppearancePreferences,
  serializePresetConfig,
} from '../shared/appearanceRegistry';
import type {
  AppearanceAsset,
  AppearanceBundle,
  AppearanceConfigPayload,
  AppearancePreferences,
  AppearancePreset,
  CustomColorItem,
} from '../shared/appearanceTypes';
import {
  auth,
  checkCloudStorageStatus,
  db,
  handleFirestoreError,
  markCloudStorageUnavailable,
  OperationType,
  storage,
} from './firebase';
import { StoreError } from './firestoreStore';

const CACHE_KEY_PREFIX = 'notara:appearance:v1:';
const MAX_BG_BYTES = 5 * 1024 * 1024;
const BG_CHUNK_SIZE = 400 * 1024;
const BG_FIRESTORE_PREFIX = 'firestore://';

const ALLOWED_BG_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function makeSafeId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 140);
  return cleaned || 'background.jpg';
}

// ============================================================================
// UID-ISOLATED LOCALSTORAGE CACHE (VISUAL CONFIG ONLY — ZERO BUSINESS DATA)
// ============================================================================

export function getAppearanceCacheKey(uid: string): string {
  return `${CACHE_KEY_PREFIX}${uid}`;
}

export function readAppearanceCache(uid: string): AppearancePreferences | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getAppearanceCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeAppearancePreferences(parsed);
  } catch {
    return null;
  }
}

export function writeAppearanceCache(uid: string, prefs: AppearancePreferences): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const sanitized = sanitizeAppearancePreferences(prefs);
    window.localStorage.setItem(getAppearanceCacheKey(uid), JSON.stringify(sanitized));
  } catch {
    // Ignore quota errors on localStorage cache
  }
}

export function clearAppearanceCache(uid?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      window.localStorage.removeItem(getAppearanceCacheKey(uid));
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

// ============================================================================
// MAGIC-BYTE IMAGE VALIDATION & OPTIONAL CLIENT COMPRESSION (MAX 5 MB)
// ============================================================================

async function detectRasterImageMime(
  file: File,
): Promise<'image/jpeg' | 'image/png' | 'image/webp' | null> {
  const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

async function prepareBackgroundImage(file: File): Promise<{
  bytes: Uint8Array;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
}> {
  if (file.size <= 0) {
    throw new StoreError(400, 'INVALID_IMAGE', 'File gambar kosong.');
  }
  if (file.size > MAX_BG_BYTES) {
    throw new StoreError(400, 'FILE_TOO_LARGE', 'Ukuran gambar latar maksimal 5 MB.');
  }
  const detectedMime = await detectRasterImageMime(file);
  if (!detectedMime || !ALLOWED_BG_MIMES.has(detectedMime)) {
    throw new StoreError(
      400,
      'INVALID_IMAGE_FORMAT',
      'Format gambar tidak didukung. Gunakan JPG, JPEG, PNG, atau WEBP asli.',
    );
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca dimensi gambar.'));
      el.src = objectUrl;
    });
    const naturalWidth = Math.max(1, Math.min(8000, img.naturalWidth || 1280));
    const naturalHeight = Math.max(1, Math.min(8000, img.naturalHeight || 720));

    // Compress / resize gently when very large (> 2400px or > 2.2 MB) for fast mobile rendering
    const maxDim = 2200;
    const needsResize = naturalWidth > maxDim || naturalHeight > maxDim || file.size > 2_200_000;
    if (needsResize && typeof document !== 'undefined') {
      const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
      const targetW = Math.max(1, Math.round(naturalWidth * scale));
      const targetH = Math.max(1, Math.round(naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outMime: 'image/jpeg' | 'image/webp' =
          detectedMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), outMime, 0.84),
        );
        if (blob && blob.size > 0 && blob.size <= MAX_BG_BYTES) {
          return {
            bytes: new Uint8Array(await blob.arrayBuffer()),
            mimeType: outMime,
            width: targetW,
            height: targetH,
          };
        }
      }
    }

    return {
      bytes: new Uint8Array(await file.arrayBuffer()),
      mimeType: detectedMime,
      width: naturalWidth,
      height: naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function parseFirestoreAssetBlobPath(storagePath: string, uid: string): string | null {
  const prefix = `${BG_FIRESTORE_PREFIX}users/${uid}/appearanceAssetBlobs/`;
  if (!storagePath.startsWith(prefix)) return null;
  const blobId = storagePath.slice(prefix.length);
  if (!blobId || blobId.includes('/') || !/^[a-zA-Z0-9_-]{1,128}$/.test(blobId)) return null;
  return blobId;
}

async function deleteAppearanceAssetBlobSafe(uid: string, blobId: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'appearanceAssetBlobs', blobId, 'chunks'),
        where('ownerId', '==', uid),
      ),
    );
    if (snap.docs.length > 0) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch {
    // Ignore missing chunks
  }
  try {
    await deleteDoc(doc(db, 'users', uid, 'appearanceAssetBlobs', blobId));
  } catch {
    // Ignore missing blob doc
  }
}

// ============================================================================
// FIRESTORE APPEARANCE STORE
// ============================================================================

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new StoreError(401, 'UNAUTHORIZED', 'Sesi login tidak aktif.');
  }
  return uid;
}

function mapDocToPreferences(data: Record<string, unknown>): AppearancePreferences {
  return sanitizeAppearancePreferences({
    ...data,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  });
}

function mapDocToPreset(id: string, data: Record<string, unknown>): AppearancePreset {
  const config = sanitizeAppearanceConfig(data.config);
  const tokens = resolveAppearanceTokens(config, config.appearanceMode === 'dark' ? 'dark' : 'light');
  const thumb = (data.thumbnail && typeof data.thumbnail === 'object' ? data.thumbnail : {}) as Record<
    string,
    unknown
  >;
  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Preset Tanpa Nama',
    description: typeof data.description === 'string' ? data.description : '',
    config,
    thumbnail: {
      themeId: config.themeId,
      primaryColor: typeof thumb.primaryColor === 'string' ? thumb.primaryColor : tokens.primaryHex,
      surfaceColor:
        typeof thumb.surfaceColor === 'string'
          ? thumb.surfaceColor
          : tokens.cssVars['--color-background'] || '#F3F6F9',
      mode: config.appearanceMode,
      mascotId: config.mascot.enabled ? config.mascot.mascotId : 'none',
    },
    isFavorite: Boolean(data.isFavorite),
    isDefault: Boolean(data.isDefault),
    schemaVersion: Number(data.schemaVersion || APPEARANCE_SCHEMA_VERSION),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapDocToCustomColor(id: string, data: Record<string, unknown>): CustomColorItem {
  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Warna Kustom',
    hexColor: normalizeHexColor(typeof data.hexColor === 'string' ? data.hexColor : '#12695E'),
    isFavorite: Boolean(data.isFavorite),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapDocToAsset(id: string, data: Record<string, unknown>): AppearanceAsset {
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    assetType: 'custom-background',
    storagePath: typeof data.storagePath === 'string' ? data.storagePath : '',
    fileName: typeof data.fileName === 'string' ? data.fileName : 'background.jpg',
    mimeType:
      data.mimeType === 'image/png' || data.mimeType === 'image/webp'
        ? data.mimeType
        : 'image/jpeg',
    fileSize: Number(data.fileSize || 0),
    width: Number(data.width || 0),
    height: Number(data.height || 0),
    status: data.status === 'DELETED' ? 'DELETED' : 'ACTIVE',
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export const appearanceStore = {
  async getPreferences(uid?: string): Promise<AppearancePreferences> {
    const targetUid = uid || requireUid();
    const prefPath = `users/${targetUid}/appearanceSettings/preferences`;
    try {
      const snap = await getDoc(doc(db, 'users', targetUid, 'appearanceSettings', 'preferences'));
      if (!snap.exists()) {
        return readAppearanceCache(targetUid) || createDefaultAppearancePreferences();
      }
      const mapped = mapDocToPreferences(snap.data() as Record<string, unknown>);
      writeAppearanceCache(targetUid, mapped);
      return mapped;
    } catch (err) {
      const cached = readAppearanceCache(targetUid);
      if (cached) return cached;
      handleFirestoreError(err, OperationType.GET, prefPath);
    }
  },

  subscribePreferences(
    uid: string,
    onUpdate: (prefs: AppearancePreferences) => void,
    onError?: (err: unknown) => void,
  ): () => void {
    const prefRef = doc(db, 'users', uid, 'appearanceSettings', 'preferences');
    return onSnapshot(
      prefRef,
      (snap) => {
        if (!snap.exists()) return;
        const mapped = mapDocToPreferences(snap.data() as Record<string, unknown>);
        writeAppearanceCache(uid, mapped);
        onUpdate(mapped);
      },
      (err) => {
        onError?.(err);
      },
    );
  },

  async getAppearanceBundle(uid?: string): Promise<AppearanceBundle> {
    const targetUid = uid || requireUid();
    const [prefSnap, presetsSnap, colorsSnap, assetsSnap] = await Promise.all([
      getDoc(doc(db, 'users', targetUid, 'appearanceSettings', 'preferences')).catch(() => null),
      getDocs(
        query(
          collection(db, 'users', targetUid, 'appearancePresets'),
          where('ownerId', '==', targetUid),
          limit(50),
        ),
      ).catch(() => null),
      getDocs(
        query(
          collection(db, 'users', targetUid, 'customColors'),
          where('ownerId', '==', targetUid),
          limit(50),
        ),
      ).catch(() => null),
      getDocs(
        query(
          collection(db, 'users', targetUid, 'appearanceAssets'),
          where('ownerId', '==', targetUid),
          limit(30),
        ),
      ).catch(() => null),
    ]);

    const preferences =
      prefSnap && prefSnap.exists()
        ? mapDocToPreferences(prefSnap.data() as Record<string, unknown>)
        : readAppearanceCache(targetUid) || createDefaultAppearancePreferences();

    writeAppearanceCache(targetUid, preferences);

    const presets = presetsSnap
      ? presetsSnap.docs
          .map((d) => mapDocToPreset(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || b.updatedAt.localeCompare(a.updatedAt))
      : [];

    const customColors = colorsSnap
      ? colorsSnap.docs
          .map((d) => mapDocToCustomColor(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || b.updatedAt.localeCompare(a.updatedAt))
      : [];

    const assets = assetsSnap
      ? assetsSnap.docs
          .map((d) => mapDocToAsset(d.id, d.data() as Record<string, unknown>))
          .filter((a) => a.status === 'ACTIVE')
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];

    return { preferences, presets, customColors, assets };
  },

  async savePreferences(
    config: AppearanceConfigPayload,
    activePresetId: string | null = null,
    currentVersion = 1,
  ): Promise<AppearancePreferences> {
    const uid = requireUid();
    const prefRef = doc(db, 'users', uid, 'appearanceSettings', 'preferences');
    const prefPath = `users/${uid}/appearanceSettings/preferences`;
    const clean = sanitizeAppearanceConfig(config);

    try {
      const existingSnap = await getDoc(prefRef);
      const nextVersion = existingSnap.exists()
        ? Math.max(Number(existingSnap.data()?.version || currentVersion) + 1, currentVersion + 1)
        : 1;

      const basePayload = {
        ownerId: uid,
        schemaVersion: APPEARANCE_SCHEMA_VERSION,
        themeId: clean.themeId,
        colorSchemeId: clean.colorSchemeId,
        customColorId: clean.customColorId,
        customPrimaryColor: clean.customPrimaryColor,
        colorApplicationLevel: clean.colorApplicationLevel,
        appearanceMode: clean.appearanceMode,
        typography: clean.typography,
        components: clean.components,
        mascot: clean.mascot,
        decoration: clean.decoration,
        background: clean.background,
        animation: clean.animation,
        seasonal: clean.seasonal,
        chartPreferences: clean.chartPreferences,
        activePresetId,
        version: nextVersion,
        updatedAt: serverTimestamp(),
      };

      if (existingSnap.exists()) {
        await updateDoc(prefRef, basePayload);
      } else {
        await setDoc(prefRef, {
          ...basePayload,
          createdAt: serverTimestamp(),
        });
      }

      const nowIso = new Date().toISOString();
      const saved: AppearancePreferences = {
        ...clean,
        activePresetId,
        version: nextVersion,
        createdAt: existingSnap.exists() ? toIso(existingSnap.data()?.createdAt) : nowIso,
        updatedAt: nowIso,
      };
      writeAppearanceCache(uid, saved);
      return saved;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, prefPath);
    }
  },

  async savePreset(input: {
    id?: string;
    name: string;
    description: string;
    config: AppearanceConfigPayload;
    isFavorite?: boolean;
    isDefault?: boolean;
  }): Promise<AppearancePreset> {
    const uid = requireUid();
    const name = input.name.trim().slice(0, 80);
    if (!name) {
      throw new StoreError(400, 'INVALID_PRESET_NAME', 'Nama preset wajib diisi.');
    }
    const description = (input.description || '').trim().slice(0, 240);
    const id = input.id ? input.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) : makeSafeId('prs');
    const cleanConfig = serializePresetConfig(input.config);
    const tokens = resolveAppearanceTokens(
      cleanConfig,
      cleanConfig.appearanceMode === 'dark' ? 'dark' : 'light',
    );
    const thumbnail = {
      themeId: cleanConfig.themeId,
      primaryColor: tokens.primaryHex,
      surfaceColor: tokens.cssVars['--color-background'] || '#F3F6F9',
      mode: cleanConfig.appearanceMode,
      mascotId: cleanConfig.mascot.enabled ? cleanConfig.mascot.mascotId : 'none',
    };

    const refDoc = doc(db, 'users', uid, 'appearancePresets', id);
    const path = `users/${uid}/appearancePresets/${id}`;
    try {
      const existing = await getDoc(refDoc);
      const isFavorite = Boolean(input.isFavorite);
      const isDefault = Boolean(input.isDefault);

      if (existing.exists()) {
        await updateDoc(refDoc, {
          name,
          description,
          config: cleanConfig,
          thumbnail,
          isFavorite,
          isDefault,
          schemaVersion: APPEARANCE_SCHEMA_VERSION,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(refDoc, {
          ownerId: uid,
          id,
          name,
          description,
          config: cleanConfig,
          thumbnail,
          isFavorite,
          isDefault,
          schemaVersion: APPEARANCE_SCHEMA_VERSION,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const nowIso = new Date().toISOString();
      return {
        id,
        name,
        description,
        config: cleanConfig,
        thumbnail,
        isFavorite,
        isDefault,
        schemaVersion: APPEARANCE_SCHEMA_VERSION,
        createdAt: existing.exists() ? toIso(existing.data()?.createdAt) : nowIso,
        updatedAt: nowIso,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  },

  async deletePreset(presetId: string): Promise<void> {
    const uid = requireUid();
    const path = `users/${uid}/appearancePresets/${presetId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'appearancePresets', presetId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  },

  async saveCustomColor(input: {
    id?: string;
    name: string;
    hexColor: string;
    isFavorite?: boolean;
  }): Promise<CustomColorItem> {
    const uid = requireUid();
    const name = input.name.trim().slice(0, 60);
    if (!name) {
      throw new StoreError(400, 'INVALID_COLOR_NAME', 'Nama warna wajib diisi.');
    }
    if (!isValidHexColor(input.hexColor)) {
      throw new StoreError(400, 'INVALID_HEX', 'Format kode warna HEX tidak valid (contoh: #DB6398).');
    }
    const hexColor = normalizeHexColor(input.hexColor);
    const id = input.id ? input.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) : makeSafeId('clr');
    const refDoc = doc(db, 'users', uid, 'customColors', id);
    const path = `users/${uid}/customColors/${id}`;

    try {
      const existing = await getDoc(refDoc);
      const isFavorite = Boolean(input.isFavorite);
      if (existing.exists()) {
        await updateDoc(refDoc, {
          name,
          hexColor,
          isFavorite,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(refDoc, {
          ownerId: uid,
          id,
          name,
          hexColor,
          isFavorite,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const nowIso = new Date().toISOString();
      return {
        id,
        name,
        hexColor,
        isFavorite,
        createdAt: existing.exists() ? toIso(existing.data()?.createdAt) : nowIso,
        updatedAt: nowIso,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  },

  async deleteCustomColor(colorId: string): Promise<void> {
    const uid = requireUid();
    const path = `users/${uid}/customColors/${colorId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'customColors', colorId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  },

  /**
   * Hybrid Custom Background Upload (max 5 MB, JPG/PNG/WEBP).
   * Primary: Firebase Cloud Storage if reachable.
   * Automatic Fallback: Firestore 400 KiB ordered binary chunks under users/{uid}/appearanceAssetBlobs/{assetId}.
   */
  async uploadBackgroundAsset(file: File): Promise<AppearanceAsset> {
    const uid = requireUid();
    const prepared = await prepareBackgroundImage(file);
    const assetId = makeSafeId('bg');
    const safeName = sanitizeFileName(file.name);
    let storagePath = '';

    const storageHealth = await checkCloudStorageStatus(uid);
    if (storageHealth.reachable && storageHealth.mode === 'cloud_storage') {
      const candidatePath = `users/${uid}/appearance-assets/${assetId}/${safeName}`;
      try {
        await uploadBytes(ref(storage, candidatePath), prepared.bytes, {
          contentType: prepared.mimeType,
          customMetadata: {
            assetId,
            assetType: 'custom-background',
          },
        });
        storagePath = candidatePath;
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || 'STORAGE_UPLOAD_FAILED')
            : 'STORAGE_UPLOAD_FAILED';
        markCloudStorageUnavailable(uid, code);
      }
    }

    if (!storagePath) {
      const chunkCount = Math.ceil(prepared.bytes.length / BG_CHUNK_SIZE);
      if (chunkCount < 1 || chunkCount > 15) {
        throw new StoreError(400, 'FILE_TOO_LARGE', 'Ukuran gambar melebihi batas penyimpanan 5 MB.');
      }

      try {
        for (let start = 0; start < chunkCount; start += 4) {
          const end = Math.min(chunkCount, start + 4);
          const batch = writeBatch(db);
          for (let idx = start; idx < end; idx += 1) {
            const slice = prepared.bytes.slice(
              idx * BG_CHUNK_SIZE,
              Math.min(prepared.bytes.length, (idx + 1) * BG_CHUNK_SIZE),
            );
            batch.set(
              doc(
                db,
                'users',
                uid,
                'appearanceAssetBlobs',
                assetId,
                'chunks',
                String(idx).padStart(4, '0'),
              ),
              {
                ownerId: uid,
                index: idx,
                data: Bytes.fromUint8Array(slice),
                createdAt: serverTimestamp(),
              },
            );
          }
          await batch.commit();
        }

        await setDoc(doc(db, 'users', uid, 'appearanceAssetBlobs', assetId), {
          ownerId: uid,
          id: assetId,
          fileName: safeName,
          mimeType: prepared.mimeType,
          fileSize: prepared.bytes.length,
          chunkCount,
          createdAt: serverTimestamp(),
        });

        storagePath = `${BG_FIRESTORE_PREFIX}users/${uid}/appearanceAssetBlobs/${assetId}`;
      } catch (err) {
        await deleteAppearanceAssetBlobSafe(uid, assetId);
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/appearanceAssetBlobs/${assetId}`);
      }
    }

    const metaPath = `users/${uid}/appearanceAssets/${assetId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'appearanceAssets', assetId), {
        ownerId: uid,
        id: assetId,
        assetType: 'custom-background',
        storagePath,
        fileName: safeName,
        mimeType: prepared.mimeType,
        fileSize: prepared.bytes.length,
        width: prepared.width,
        height: prepared.height,
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const nowIso = new Date().toISOString();
      return {
        id: assetId,
        ownerId: uid,
        assetType: 'custom-background',
        storagePath,
        fileName: safeName,
        mimeType: prepared.mimeType,
        fileSize: prepared.bytes.length,
        width: prepared.width,
        height: prepared.height,
        status: 'ACTIVE',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    } catch (err) {
      if (storagePath.startsWith(BG_FIRESTORE_PREFIX)) {
        await deleteAppearanceAssetBlobSafe(uid, assetId);
      } else {
        try {
          await deleteObject(ref(storage, storagePath));
        } catch {
          // Ignore cleanup error
        }
      }
      handleFirestoreError(err, OperationType.CREATE, metaPath);
    }
  },

  async loadAssetBlobUrl(storagePath: string, mimeType = 'image/jpeg'): Promise<string | null> {
    const uid = auth.currentUser?.uid;
    if (!uid || !storagePath) return null;

    if (storagePath.startsWith(BG_FIRESTORE_PREFIX)) {
      const blobId = parseFirestoreAssetBlobPath(storagePath, uid);
      if (!blobId) return null;
      const blobSnap = await getDoc(doc(db, 'users', uid, 'appearanceAssetBlobs', blobId));
      if (!blobSnap.exists()) return null;
      const chunksSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'appearanceAssetBlobs', blobId, 'chunks'),
          where('ownerId', '==', uid),
        ),
      );
      const ordered = chunksSnap.docs
        .map((d) => d.data() as { index: number; data: Bytes })
        .sort((a, b) => a.index - b.index);
      if (ordered.length === 0) return null;
      const arrays = ordered.map((item) => item.data.toUint8Array());
      const totalLength = arrays.reduce((sum, arr) => sum + arr.length, 0);
      const combined = new Uint8Array(totalLength);
      let offset = 0;
      for (const arr of arrays) {
        combined.set(arr, offset);
        offset += arr.length;
      }
      const blob = new Blob([combined as BlobPart], { type: mimeType });
      return URL.createObjectURL(blob);
    }

    if (!storagePath.startsWith(`users/${uid}/appearance-assets/`)) return null;
    try {
      const ab = await getBytes(ref(storage, storagePath));
      const blob = new Blob([new Uint8Array(ab) as BlobPart], { type: mimeType });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  },

  async deleteBackgroundAsset(asset: AppearanceAsset): Promise<void> {
    const uid = requireUid();
    if (asset.storagePath.startsWith(BG_FIRESTORE_PREFIX)) {
      const blobId = parseFirestoreAssetBlobPath(asset.storagePath, uid);
      if (blobId) await deleteAppearanceAssetBlobSafe(uid, blobId);
    } else if (asset.storagePath.startsWith(`users/${uid}/appearance-assets/`)) {
      try {
        await deleteObject(ref(storage, asset.storagePath));
      } catch {
        // Ignore missing cloud object
      }
    }
    const path = `users/${uid}/appearanceAssets/${asset.id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'appearanceAssets', asset.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  },
};
