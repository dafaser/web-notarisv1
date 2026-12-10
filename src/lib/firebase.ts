import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getMetadata, getStorage, ref, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const FIREBASE_PROJECT_INFO = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
  storageBucket: firebaseConfig.storageBucket || `${firebaseConfig.projectId}.firebasestorage.app`,
} as const;

export const firebaseApp = initializeApp(firebaseConfig);

function initFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      firebaseApp,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = initFirestoreClient();
export const auth = getAuth(firebaseApp);
export const storage: FirebaseStorage = getStorage(
  firebaseApp,
  FIREBASE_PROJECT_INFO.storageBucket ? `gs://${FIREBASE_PROJECT_INFO.storageBucket}` : undefined,
);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface CloudStorageStatusResult {
  configured: boolean;
  reachable: boolean;
  mode: 'cloud_storage' | 'firestore_chunk';
  bucketName: string;
  errorCode: string | null;
  message: string;
}

const CLOUD_STORAGE_CACHE_TTL_MS = 60_000;
const CLOUD_STORAGE_PROBE_TIMEOUT_MS = 2_500;

interface CachedCloudStorageStatus {
  key: string;
  checkedAt: number;
  result: CloudStorageStatusResult;
}

let cachedCloudStorageStatus: CachedCloudStorageStatus | null = null;

export function markCloudStorageUnavailable(uid?: string, errorCode = 'STORAGE_UNAVAILABLE'): void {
  const key = uid || '_anon';
  cachedCloudStorageStatus = {
    key,
    checkedAt: Date.now(),
    result: {
      configured: Boolean(FIREBASE_PROJECT_INFO.storageBucket),
      reachable: false,
      mode: 'firestore_chunk',
      bucketName: FIREBASE_PROJECT_INFO.storageBucket,
      errorCode,
      message:
        'Penyimpanan dokumen aktif otomatis melalui Firestore Chunk Storage (maks. 10 MB/file). Firebase Cloud Storage opsional dan belum aktif.',
    },
  };
}

export async function checkCloudStorageStatus(
  uid?: string,
  forceRefresh = false,
): Promise<CloudStorageStatusResult> {
  const key = uid || '_anon';
  if (
    !forceRefresh &&
    cachedCloudStorageStatus &&
    cachedCloudStorageStatus.key === key &&
    Date.now() - cachedCloudStorageStatus.checkedAt < CLOUD_STORAGE_CACHE_TTL_MS
  ) {
    return cachedCloudStorageStatus.result;
  }

  const bucketName = FIREBASE_PROJECT_INFO.storageBucket;
  if (!bucketName) {
    const result: CloudStorageStatusResult = {
      configured: false,
      reachable: false,
      mode: 'firestore_chunk',
      bucketName: '',
      errorCode: 'NO_BUCKET',
      message:
        'Penyimpanan dokumen aktif otomatis melalui Firestore Chunk Storage (maks. 10 MB/file). Bucket Cloud Storage belum dikonfigurasi.',
    };
    cachedCloudStorageStatus = { key, checkedAt: Date.now(), result };
    return result;
  }

  const probePath = uid ? `users/${uid}/work-files/_healthcheck` : 'users/_healthcheck';
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject({ code: 'storage/probe-timeout' });
      }, CLOUD_STORAGE_PROBE_TIMEOUT_MS);
    });
    await Promise.race([getMetadata(ref(storage, probePath)), timeoutPromise]);
    const result: CloudStorageStatusResult = {
      configured: true,
      reachable: true,
      mode: 'cloud_storage',
      bucketName,
      errorCode: null,
      message: 'Firebase Cloud Storage aktif dan digunakan sebagai penyimpanan utama dokumen.',
    };
    cachedCloudStorageStatus = { key, checkedAt: Date.now(), result };
    return result;
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'storage/object-not-found') {
      const result: CloudStorageStatusResult = {
        configured: true,
        reachable: true,
        mode: 'cloud_storage',
        bucketName,
        errorCode: null,
        message: 'Firebase Cloud Storage aktif dan terhubung sebagai penyimpanan utama dokumen.',
      };
      cachedCloudStorageStatus = { key, checkedAt: Date.now(), result };
      return result;
    }
    const result: CloudStorageStatusResult = {
      configured: true,
      reachable: false,
      mode: 'firestore_chunk',
      bucketName,
      errorCode: code || 'STORAGE_UNAVAILABLE',
      message:
        'Penyimpanan dokumen aktif otomatis melalui Firestore Chunk Storage (maks. 10 MB/file). Firebase Cloud Storage opsional dan belum aktif atau rules/CORS belum terpasang.',
    };
    cachedCloudStorageStatus = { key, checkedAt: Date.now(), result };
    return result;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

let firestoreNetworkEnsured = false;

export async function ensureFirestoreNetworkReady(): Promise<void> {
  if (firestoreNetworkEnsured) return;
  firestoreNetworkEnsured = true;
  try {
    await enableNetwork(db);
  } catch {
    // Ignore errors when network enable is already active or unsupported
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error(
        'Please check your Firebase configuration. Client Firestore cannot reach the backend.',
      );
    }
    // Permission errors on test/connection are expected and confirm live network reachability.
  }
}

void testConnection();
