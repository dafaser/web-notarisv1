import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  isValidUsername,
  sanitizePdfFilename,
  usernameToAuthEmail,
} from '../shared/domain';
import type {
  ApiErrorResponse,
  ArchivePeriodMode,
  ArchiveSummaryResponse,
  ArchiveTypeFilter,
  AuthAccount,
  BankAccount,
  CapitalCostItem,
  CostStatus,
  CostTemplate,
  CostTemplateItem,
  DashboardSettings,
  DashboardSummary,
  DocumentPayload,
  ExpenseCategory,
  ExpenseScope,
  FinancialAuditLog,
  FinancialDataBundle,
  FinancialSettings,
  GeneralExpense,
  InvoiceFinancial,
  InvoicePayment,
  NotaryDocument,
  NotaryProfile,
  Recipient,
  SettingsBundle,
  StampMetadata,
  StorageHealthStatus,
} from '../shared/types';
import { auth } from './firebase';
import { financialStore } from './financialStore';
import { firestoreStore, StoreError } from './firestoreStore';

export class ApiClientError extends Error {
  status: number;
  code?: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
  storage?: StorageHealthStatus;

  constructor(status: number, body: Partial<ApiErrorResponse>) {
    super(body.error || `Permintaan gagal dengan kode ${status}.`);
    this.status = status;
    this.code = body.code;
    this.fieldErrors = body.fieldErrors;
    this.retryAfterSeconds = body.retryAfterSeconds;
    this.storage = body.storage;
  }
}

function isOfflineFirestoreMessage(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes('client is offline') ||
    lower.includes('could not reach cloud firestore backend') ||
    lower.includes('unavailable')
  );
}

function toApiError(err: unknown): ApiClientError {
  if (err instanceof ApiClientError) return err;
  if (err instanceof StoreError) {
    return new ApiClientError(err.status, {
      error: err.message,
      code: err.code,
      fieldErrors: err.fieldErrors,
    });
  }
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (typeof parsed.error === 'string') {
        const lower = parsed.error.toLowerCase();
        if (isOfflineFirestoreMessage(parsed.error)) {
          return new ApiClientError(503, {
            code: 'FIRESTORE_OFFLINE',
            error:
              'Koneksi ke database Firestore terputus atau diblokir jaringan/browser. Periksa internet, matikan VPN atau pemblokir iklan (AdBlock/Shield), lalu coba lagi atau buka pratinjau di tab baru.',
          });
        }
        if (lower.includes('quota') || lower.includes('resource-exhausted')) {
          return new ApiClientError(429, {
            code: 'FIRESTORE_QUOTA_EXCEEDED',
            error:
              'Batas kuota operasi Cloud Firestore tercapai. Silakan coba lagi setelah reset harian.',
          });
        }
        if (lower.includes('permission') || lower.includes('insufficient permissions')) {
          return new ApiClientError(403, {
            code: 'PERMISSION_DENIED',
            error:
              'Akses ke Cloud Firestore ditolak oleh aturan keamanan. Muat ulang halaman lalu masuk kembali.',
          });
        }
        return new ApiClientError(500, { error: parsed.error });
      }
    } catch {
      // plain error message
    }
    if (isOfflineFirestoreMessage(err.message)) {
      return new ApiClientError(503, {
        code: 'FIRESTORE_OFFLINE',
        error:
          'Koneksi ke database Firestore terputus atau diblokir jaringan/browser. Periksa internet, matikan VPN atau pemblokir iklan (AdBlock/Shield), lalu coba lagi atau buka pratinjau di tab baru.',
      });
    }
    return new ApiClientError(500, { error: err.message });
  }
  return new ApiClientError(500, {
    error: 'Terjadi gangguan tak terduga. Silakan coba kembali.',
  });
}

function mapFirebaseAuthError(err: unknown): ApiClientError {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return new ApiClientError(503, {
      code: 'EMAIL_PASSWORD_DISABLED',
      error:
        'Metode masuk Username & Password (Email/Password) belum diaktifkan di Firebase Console proyek ini.',
    });
  }
  if (code === 'auth/email-already-in-use') {
    return new ApiClientError(409, {
      code,
      error: 'Username sudah terdaftar. Gunakan username lain atau pilih tab Masuk.',
      fieldErrors: { username: 'Username sudah digunakan.' },
    });
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-email'
  ) {
    return new ApiClientError(401, {
      code,
      error: 'Username atau password tidak cocok.',
    });
  }
  if (code === 'auth/weak-password') {
    return new ApiClientError(400, {
      code,
      error: 'Password minimal 6 karakter.',
      fieldErrors: { password: 'Password minimal 6 karakter.' },
    });
  }
  if (code === 'auth/too-many-requests') {
    return new ApiClientError(429, {
      code,
      error: 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.',
    });
  }
  if (code === 'auth/network-request-failed') {
    return new ApiClientError(503, {
      code,
      error: 'Koneksi jaringan ke layanan autentikasi terputus. Periksa internet Anda.',
    });
  }
  return toApiError(err);
}

async function runWrapped<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw toApiError(err);
  }
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}

export const api = {
  // Auth (Username + Password via Firebase Authentication)
  async register(input: { username: string; password: string }): Promise<AuthAccount> {
    const cleanUsername = input.username.trim();
    const fieldErrors: Record<string, string> = {};
    if (!isValidUsername(cleanUsername)) {
      fieldErrors.username =
        'Username 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).';
    }
    if (!input.password || input.password.length < 6) {
      fieldErrors.password = 'Password minimal 6 karakter.';
    }
    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiClientError(400, {
        code: 'VALIDATION_ERROR',
        error: 'Periksa kembali username dan password Anda.',
        fieldErrors,
      });
    }

    try {
      const authEmail = usernameToAuthEmail(cleanUsername);
      const cred = await createUserWithEmailAndPassword(auth, authEmail, input.password);
      await updateProfile(cred.user, { displayName: cleanUsername });
      return await firestoreStore.ensureUserAccount(cred.user, cleanUsername);
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  },

  async login(input: { username: string; password: string }): Promise<AuthAccount> {
    const cleanUsername = input.username.trim();
    const fieldErrors: Record<string, string> = {};
    if (!cleanUsername) {
      fieldErrors.username = 'Username wajib diisi.';
    }
    if (!input.password) {
      fieldErrors.password = 'Password wajib diisi.';
    }
    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiClientError(400, {
        code: 'VALIDATION_ERROR',
        error: 'Masukkan username dan password Anda.',
        fieldErrors,
      });
    }

    try {
      const authEmail = usernameToAuthEmail(cleanUsername);
      const cred = await signInWithEmailAndPassword(auth, authEmail, input.password);
      return await firestoreStore.ensureUserAccount(cred.user);
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  },

  async logout(): Promise<{ ok: boolean }> {
    await signOut(auth);
    return { ok: true };
  },

  // Dashboard
  getDashboardSummary(): Promise<DashboardSummary> {
    return runWrapped(() => firestoreStore.getDashboardSummary());
  },

  // Settings
  getSettings(): Promise<SettingsBundle> {
    return runWrapped(() => firestoreStore.getSettingsBundle());
  },

  saveProfile(profile: NotaryProfile): Promise<{ profile: NotaryProfile }> {
    return runWrapped(async () => ({
      profile: await firestoreStore.saveProfile(profile),
    }));
  },

  addRecipient(name: string): Promise<{ recipient: Recipient }> {
    return runWrapped(async () => ({
      recipient: await firestoreStore.addRecipient(name),
    }));
  },

  deleteRecipient(id: string): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await firestoreStore.deleteRecipient(id);
      return { ok: true };
    });
  },

  createBankAccount(input: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    isDefault: boolean;
  }): Promise<{ bankAccount: BankAccount }> {
    return runWrapped(async () => ({
      bankAccount: await firestoreStore.createBankAccount(input),
    }));
  },

  updateBankAccount(
    id: string,
    input: Partial<{
      bankName: string;
      accountNumber: string;
      accountHolder: string;
      isDefault: boolean;
      isActive: boolean;
    }>,
  ): Promise<{ bankAccount: BankAccount }> {
    return runWrapped(async () => ({
      bankAccount: await firestoreStore.updateBankAccount(id, input),
    }));
  },

  uploadStamp(file: File): Promise<{ stamp: StampMetadata }> {
    return runWrapped(async () => ({
      stamp: await firestoreStore.uploadStamp(file),
    }));
  },

  deleteStamp(): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await firestoreStore.deleteStamp();
      return { ok: true };
    });
  },

  async fetchStampBlobUrl(): Promise<string | null> {
    return runWrapped(async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) return null;
      const result = await firestoreStore.getStampBinary(uid);
      if (!result) return null;
      const blob = new Blob([result.bytes as BlobPart], {
        type: result.metadata.mimeType,
      });
      return URL.createObjectURL(blob);
    });
  },

  // Documents
  listDocuments(filters?: {
    search?: string;
    status?: string;
    type?: string;
  }): Promise<{ documents: NotaryDocument[] }> {
    return runWrapped(async () => ({
      documents: await firestoreStore.listDocuments(filters),
    }));
  },

  getDocument(id: string): Promise<{ document: NotaryDocument }> {
    return runWrapped(async () => ({
      document: await firestoreStore.getDocument(id),
    }));
  },

  saveDraft(payload: DocumentPayload): Promise<{ document: NotaryDocument }> {
    return runWrapped(async () => ({
      document: await firestoreStore.saveDraft(payload),
    }));
  },

  finalizeDocument(payload: DocumentPayload): Promise<{ document: NotaryDocument }> {
    return runWrapped(async () => ({
      document: await firestoreStore.finalizeDocument(payload),
    }));
  },

  updateFinalDocument(payload: DocumentPayload): Promise<{ document: NotaryDocument }> {
    return runWrapped(async () => ({
      document: await firestoreStore.updateFinalDocument(payload),
    }));
  },

  deleteDraft(id: string): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await firestoreStore.deleteDraft(id);
      return { ok: true };
    });
  },

  deleteDocument(id: string): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await firestoreStore.deleteDocument(id);
      return { ok: true };
    });
  },

  fetchPreviewPdfBytes(payload: DocumentPayload, signal?: AbortSignal): Promise<Uint8Array> {
    return runWrapped(() => firestoreStore.renderPreviewPdf(payload, signal));
  },

  fetchFinalPdfBytes(id: string, _signal?: AbortSignal): Promise<Uint8Array> {
    return runWrapped(async () => {
      const { bytes } = await firestoreStore.getFinalizedPdfBinary(id);
      return bytes;
    });
  },

  downloadFinalPdf(id: string, fallbackName: string): Promise<void> {
    return runWrapped(async () => {
      const { document, bytes } = await firestoreStore.getFinalizedPdfBinary(id);
      const filename =
        sanitizePdfFilename(document.type, document.letterNumber) || fallbackName;
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
      triggerBrowserDownload(blob, filename);
    });
  },

  // Archives
  getArchiveSummary(
    mode: ArchivePeriodMode,
    period: string,
    type: ArchiveTypeFilter,
  ): Promise<ArchiveSummaryResponse> {
    return runWrapped(() => firestoreStore.getArchiveSummary(mode, period, type));
  },

  downloadArchiveZip(
    mode: ArchivePeriodMode,
    period: string,
    type: ArchiveTypeFilter,
    fallbackName: string,
    onProgress?: (bytesReceived: number) => void,
  ): Promise<void> {
    return runWrapped(async () => {
      const { blob, filename } = await firestoreStore.buildArchiveZipBlob(
        mode,
        period,
        type,
        onProgress,
      );
      triggerBrowserDownload(blob, filename || fallbackName);
    });
  },

  // Financial Tracker & Dasbor Keuangan
  getFinancialDataBundle(): Promise<FinancialDataBundle> {
    return runWrapped(() => financialStore.getFinancialDataBundle());
  },

  ensureFinancialDefaults(): Promise<{
    categories: ExpenseCategory[];
    costTemplates: CostTemplate[];
  }> {
    return runWrapped(() => {
      const uid = auth.currentUser?.uid;
      if (!uid) {
        throw new StoreError(401, 'UNAUTHORIZED', 'Sesi autentikasi belum aktif.');
      }
      return financialStore.ensureFinancialDefaults(uid);
    });
  },

  getInvoiceFinancial(invoiceId: string): Promise<InvoiceFinancial | null> {
    return runWrapped(() => financialStore.getInvoiceFinancial(invoiceId));
  },

  saveInvoiceCosts(input: {
    invoiceId: string;
    costItems: CapitalCostItem[];
    costStatus: CostStatus;
    internalNote: string;
    expectedVersion?: number;
  }): Promise<{ financial: InvoiceFinancial; auditLog: FinancialAuditLog }> {
    return runWrapped(() => financialStore.saveInvoiceCosts(input));
  },

  createExpenseCategory(input: { scope: ExpenseScope; name: string }): Promise<ExpenseCategory> {
    return runWrapped(() => financialStore.createExpenseCategory(input));
  },

  updateExpenseCategory(
    id: string,
    patch: Partial<{ name: string; isActive: boolean; sortOrder: number }>,
  ): Promise<ExpenseCategory> {
    return runWrapped(() => financialStore.updateExpenseCategory(id, patch));
  },

  reorderExpenseCategories(orderedIds: string[]): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await financialStore.reorderExpenseCategories(orderedIds);
      return { ok: true };
    });
  },

  createGeneralExpense(input: {
    expenseDate: string;
    categoryId: string;
    categoryName: string;
    name: string;
    amount: number;
    paymentMethod: string;
    note: string;
  }): Promise<GeneralExpense> {
    return runWrapped(() => financialStore.createGeneralExpense(input));
  },

  updateGeneralExpense(
    id: string,
    input: {
      expenseDate: string;
      categoryId: string;
      categoryName: string;
      name: string;
      amount: number;
      paymentMethod: string;
      note: string;
    },
  ): Promise<GeneralExpense> {
    return runWrapped(() => financialStore.updateGeneralExpense(id, input));
  },

  cancelGeneralExpense(id: string): Promise<GeneralExpense> {
    return runWrapped(() => financialStore.cancelGeneralExpense(id));
  },

  deleteGeneralExpense(id: string): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await financialStore.deleteGeneralExpense(id);
      return { ok: true };
    });
  },

  saveCostTemplate(input: {
    id?: string;
    name: string;
    description: string;
    items: CostTemplateItem[];
    isActive?: boolean;
  }): Promise<CostTemplate> {
    return runWrapped(() => financialStore.saveCostTemplate(input));
  },

  deleteCostTemplate(id: string): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await financialStore.deleteCostTemplate(id);
      return { ok: true };
    });
  },

  saveFinancialSettings(input: Omit<FinancialSettings, 'updatedAt'>): Promise<FinancialSettings> {
    return runWrapped(() => financialStore.saveFinancialSettings(input));
  },

  saveDashboardSettings(input: Omit<DashboardSettings, 'updatedAt'>): Promise<DashboardSettings> {
    return runWrapped(() => financialStore.saveDashboardSettings(input));
  },

  createInvoicePayment(input: {
    invoiceId: string;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    bankAccountId?: string;
    bankAccountLabel?: string;
    referenceNumber?: string;
    note?: string;
  }): Promise<InvoicePayment> {
    return runWrapped(() => financialStore.createInvoicePayment(input));
  },

  cancelInvoicePayment(id: string): Promise<InvoicePayment> {
    return runWrapped(() => financialStore.cancelInvoicePayment(id));
  },
};
