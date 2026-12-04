import fs from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
  authDomain?: string;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

let cachedConfig: FirebaseAppletConfig | null = null;
let cachedAdminApp: App | null = null;

export function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Berkas konfigurasi firebase-applet-config.json tidak ditemukan.');
  }

  const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Partial<FirebaseAppletConfig>;
  const projectId = String(raw.projectId || '').trim();
  const firestoreDatabaseId = String(raw.firestoreDatabaseId || '').trim();

  if (
    !projectId ||
    projectId.toLowerCase().includes('placeholder') ||
    projectId.toLowerCase().includes('your-project')
  ) {
    throw new Error('Project ID Firebase pada firebase-applet-config.json tidak valid.');
  }

  cachedConfig = {
    projectId,
    firestoreDatabaseId,
    authDomain: raw.authDomain,
  };
  return cachedConfig;
}

function getFirebaseAdminAuthApp(): App {
  if (cachedAdminApp) return cachedAdminApp;
  const existing = getApps();
  if (existing.length > 0) {
    cachedAdminApp = existing[0];
    return cachedAdminApp;
  }

  const config = loadFirebaseAppletConfig();
  // Starter Tier compatible: initialize with projectId ONLY (no IAM / no Firestore Admin SDK).
  // verifyIdToken() verifies JWT signatures against Google public keys without requiring IAM.
  cachedAdminApp = initializeApp({ projectId: config.projectId });
  return cachedAdminApp;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  const token = idToken.trim();
  if (!token) {
    throw new Error('Token autentikasi tidak ditemukan.');
  }

  const app = getFirebaseAdminAuthApp();
  const decoded = await getAuth(app).verifyIdToken(token);

  const isPasswordProvider = decoded.firebase?.sign_in_provider === 'password';
  if (decoded.email_verified !== true && !isPasswordProvider) {
    throw new Error('Akun belum terverifikasi.');
  }

  return {
    uid: decoded.uid,
    email: typeof decoded.email === 'string' ? decoded.email : '',
    displayName: typeof decoded.name === 'string' ? decoded.name : '',
    emailVerified: decoded.email_verified === true || isPasswordProvider,
  };
}
