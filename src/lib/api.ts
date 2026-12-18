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
  AppearanceAsset,
  AppearanceBundle,
  AppearanceConfigPayload,
  AppearancePreferences,
  AppearancePreset,
  ArchivePeriodMode,
  ArchiveSummaryResponse,
  ArchiveTypeFilter,
  AuthAccount,
  BankAccount,
  CapitalCostItem,
  CostStatus,
  CostTemplate,
  CostTemplateItem,
  CustomColorItem,
  DashboardSettings,
  DashboardSummary,
  DocumentPayload,
  ExpenseCategory,
  ExpenseScope,
  FinancialAuditLog,
  FinancialDataBundle,
  FinancialSettings,
  GeneralExpense,
  InvoiceAdjustmentSettings,
  InvoiceChargeTemplate,
  InvoiceFinancial,
  InvoicePayment,
  NotaryDocument,
  NotaryProfile,
  Recipient,
  SettingsBundle,
  StampMetadata,
  StorageHealthStatus,
  ChecklistStatus,
  WorkActivity,
  WorkActivityEventType,
  WorkActualCost,
  WorkAgendaStatus,
  WorkAgendaType,
  WorkAssignee,
  WorkBlocker,
  WorkBlockerStatus,
  WorkBudgetRevision,
  WorkCalendarEvent,
  WorkCategory,
  WorkChecklistItem,
  WorkClientType,
  WorkContact,
  WorkCostAllocation,
  WorkDashboardSettings,
  WorkDataBundle,
  WorkDocument,
  WorkDocumentCategory,
  WorkDocumentVersion,
  WorkEstimatedCostItem,
  WorkInvoiceLink,
  WorkItem,
  WorkNote,
  WorkNoteType,
  WorkPriority,
  WorkProgressMode,
  WorkServiceGroup,
  WorkSettings,
  WorkStatus,
  WorkStatusClassification,
  WorkStatusColor,
  WorkTemplate,
  WorkVerificationStatus,
  WorkVirtualFolder,
  WorkWorkflow,
} from '../shared/types';
import { auth, checkCloudStorageStatus, type CloudStorageStatusResult } from './firebase';
import { appearanceStore } from './appearanceStore';
import { financialStore } from './financialStore';
import { firestoreStore, StoreError } from './firestoreStore';
import { invoiceSettingsStore } from './invoiceSettingsStore';
import {
  buildWorkDocumentsZipBlob,
  deleteWorkStorageObjectSafe,
  downloadWorkFileBytes,
  startWorkFileUpload,
  validateWorkUploadFile,
  type StorageUploadHandle,
} from './workStorage';
import { workStore } from './workStore';
import {
  monthlyReportStore,
  type MonthlyReportBundle,
  type SaveActivityInput,
} from './monthlyReportStore';
import type {
  MonthlyReportAttachment,
  MonthlyReportRecipient,
  MonthlyReportRecord,
  MonthlyReportSettings,
  MonthlyReportSubmissionStatus,
  MonthlyReportTemplate,
  NotaryActivityInvoiceLink,
  NotaryActivityRecord,
  NotaryActivityWorkLink,
} from '../shared/monthlyReportTypes';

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

function isFirestoreInternalAssertionMessage(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes('internal assertion failed') ||
    lower.includes('unexpected state (id: b815)') ||
    lower.includes('unexpected state (id: ca9)')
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
        if (isFirestoreInternalAssertionMessage(parsed.error)) {
          return new ApiClientError(503, {
            code: 'FIRESTORE_SYNC_RESET',
            error:
              'Koneksi sinkronisasi Cloud Firestore mengalami gangguan sementara. Silakan muat ulang halaman untuk memulihkan koneksi.',
          });
        }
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
    if (isFirestoreInternalAssertionMessage(err.message)) {
      return new ApiClientError(503, {
        code: 'FIRESTORE_SYNC_RESET',
        error:
          'Koneksi sinkronisasi Cloud Firestore mengalami gangguan sementara. Silakan muat ulang halaman untuk memulihkan koneksi.',
      });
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

  // Invoice Adjustment Settings & Additional Charge Templates
  getInvoiceSettingsBundle(): Promise<{
    settings: InvoiceAdjustmentSettings;
    templates: InvoiceChargeTemplate[];
  }> {
    return runWrapped(() => invoiceSettingsStore.getBundle());
  },

  getInvoiceAdjustmentSettings(): Promise<InvoiceAdjustmentSettings> {
    return runWrapped(() => invoiceSettingsStore.getSettings());
  },

  saveInvoiceAdjustmentSettings(
    input: Omit<InvoiceAdjustmentSettings, 'updatedAt'>,
  ): Promise<InvoiceAdjustmentSettings> {
    return runWrapped(() => invoiceSettingsStore.saveSettings(input));
  },

  listInvoiceChargeTemplates(): Promise<InvoiceChargeTemplate[]> {
    return runWrapped(() => invoiceSettingsStore.listChargeTemplates());
  },

  saveInvoiceChargeTemplate(input: {
    id?: string;
    name: string;
    defaultEffect?: 'ADD' | 'SUBTRACT';
    defaultAmount: number;
    defaultIncludeInGrossUp: boolean;
    defaultNotes?: string;
    isActive?: boolean;
  }): Promise<InvoiceChargeTemplate> {
    return runWrapped(() => invoiceSettingsStore.saveChargeTemplate(input));
  },

  deleteInvoiceChargeTemplate(id: string): Promise<{ ok: boolean }> {
    return runWrapped(async () => {
      await invoiceSettingsStore.deleteChargeTemplate(id);
      return { ok: true };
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

  downloadSelectedArchiveZip(
    documents: NotaryDocument[],
    filename: string,
    onProgress?: (bytesReceived: number) => void,
  ): Promise<void> {
    return runWrapped(async () => {
      const res = await firestoreStore.buildArchiveZipBlobFromDocuments(
        documents,
        filename,
        onProgress,
      );
      triggerBrowserDownload(res.blob, res.filename);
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

  // Work Management & Cloud Storage
  checkWorkCloudStorage(forceRefresh = false): Promise<CloudStorageStatusResult> {
    return checkCloudStorageStatus(auth.currentUser?.uid, forceRefresh);
  },

  validateWorkUploadFile(
    file: File,
    maxSizeMb?: number,
    allowedExtensions?: readonly string[],
  ) {
    return validateWorkUploadFile(file, maxSizeMb, allowedExtensions);
  },

  startWorkFileUpload(params: {
    file: File;
    workId: string;
    documentId: string;
    versionId: string;
    maxSizeMb?: number;
    allowedExtensions?: readonly string[];
    onProgress?: (percent: number) => void;
  }): StorageUploadHandle {
    return startWorkFileUpload(params);
  },

  downloadWorkFileBytes(storagePath: string): Promise<Uint8Array> {
    return runWrapped(() => downloadWorkFileBytes(storagePath));
  },

  deleteWorkStorageObjectSafe(storagePath: string): Promise<void> {
    return deleteWorkStorageObjectSafe(storagePath);
  },

  downloadWorkDocumentsZip(params: {
    workNumber: string;
    documents: WorkDocument[];
    folders: WorkVirtualFolder[];
    onProgress?: (completed: number, total: number) => void;
  }): Promise<{ skippedCount: number }> {
    return runWrapped(async () => {
      const res = await buildWorkDocumentsZipBlob(params);
      triggerBrowserDownload(res.blob, res.filename);
      return { skippedCount: res.skippedCount };
    });
  },

  getWorkDataBundle(): Promise<WorkDataBundle> {
    return runWrapped(() => workStore.getWorkDataBundle());
  },

  getWorkInvoiceLinksIndex(): Promise<Record<string, WorkItem>> {
    return runWrapped(() => workStore.getWorkInvoiceLinksIndex());
  },

  getWorkDetailExtras(workId: string): Promise<{
    notes: WorkNote[];
    activities: WorkActivity[];
    budgetRevisions: WorkBudgetRevision[];
    versionsByDocId: Record<string, WorkDocumentVersion[]>;
  }> {
    return runWrapped(() => workStore.getWorkDetailExtras(workId));
  },

  listWorkDocumentVersions(workId: string, documentId: string): Promise<WorkDocumentVersion[]> {
    return runWrapped(() => workStore.listWorkDocumentVersions(workId, documentId));
  },

  previewNextWorkNumber(prefix?: string, dateIso?: string): Promise<string> {
    return runWrapped(() => workStore.previewNextWorkNumber(prefix, dateIso));
  },

  saveWork(input: Parameters<typeof workStore.saveWork>[0]): Promise<WorkItem> {
    return runWrapped(() => workStore.saveWork(input));
  },

  changeWorkStatus(input: {
    workId: string;
    newStatusId: string;
    newStatusName: string;
    newClassification: WorkStatusClassification;
    previousStatusName: string;
    note?: string;
    boardOrder?: number;
  }): Promise<WorkItem> {
    return runWrapped(() => workStore.changeWorkStatus(input));
  },

  archiveOrRestoreWork(input: { workId: string; archive: boolean }): Promise<WorkItem> {
    return runWrapped(() => workStore.archiveOrRestoreWork(input));
  },

  updateWorkManualProgress(input: {
    workId: string;
    progressMode: WorkProgressMode;
    manualProgress: number;
    note?: string;
  }): Promise<WorkItem> {
    return runWrapped(() => workStore.updateWorkManualProgress(input));
  },

  updateWorkFolders(workId: string, folders: WorkVirtualFolder[]): Promise<void> {
    return runWrapped(() => workStore.updateWorkFolders(workId, folders));
  },

  updateWorkBudgetRevision(input: {
    workId: string;
    items: WorkEstimatedCostItem[];
    reason: string;
  }): Promise<{ estimatedCostAmount: number; items: WorkEstimatedCostItem[]; revision: WorkBudgetRevision }> {
    return runWrapped(() => workStore.updateWorkBudgetRevision(input));
  },

  saveChecklistItem(input: {
    id?: string;
    workId: string;
    groupId: string;
    groupName: string;
    title: string;
    description: string;
    isRequired: boolean;
    requiresVerification: boolean;
    status: ChecklistStatus;
    assigneeId: string;
    dueDate: string;
    notes: string;
    documentRefs?: string[];
    sortOrder?: number;
  }): Promise<WorkChecklistItem> {
    return runWrapped(() => workStore.saveChecklistItem(input));
  },

  deleteChecklistItem(workId: string, checklistId: string): Promise<void> {
    return runWrapped(() => workStore.deleteChecklistItem(workId, checklistId));
  },

  reorderChecklists(
    workId: string,
    orderedItems: Array<{ id: string; groupId?: string; groupName?: string; sortOrder: number }>,
  ): Promise<void> {
    return runWrapped(() => workStore.reorderChecklists(workId, orderedItems));
  },

  applyChecklistTemplateItems(
    workId: string,
    templateItems: WorkTemplate['checklistItems'],
    defaultAssigneeId: string,
    receivedDate: string,
  ): Promise<WorkChecklistItem[]> {
    return runWrapped(() =>
      workStore.applyChecklistTemplateItems(workId, templateItems, defaultAssigneeId, receivedDate),
    );
  },

  saveUploadedWorkDocument(input: Parameters<typeof workStore.saveUploadedWorkDocument>[0]): Promise<WorkDocument> {
    return runWrapped(() => workStore.saveUploadedWorkDocument(input));
  },

  saveNewDocumentVersion(input: Parameters<typeof workStore.saveNewDocumentVersion>[0]): Promise<WorkDocument> {
    return runWrapped(() => workStore.saveNewDocumentVersion(input));
  },

  updateWorkDocumentMetadata(input: {
    workId: string;
    documentId: string;
    patch: Partial<{
      displayName: string;
      categoryId: string;
      categoryNameSnapshot: string;
      folderId: string;
      notes: string;
      verificationStatus: WorkVerificationStatus;
      verificationNotes: string;
      isArchived: boolean;
      linkedChecklistIds: string[];
    }>;
  }): Promise<WorkDocument> {
    return runWrapped(() => workStore.updateWorkDocumentMetadata(input));
  },

  linkDocumentToChecklist(input: {
    workId: string;
    documentId: string;
    checklistId: string;
    link: boolean;
  }): Promise<void> {
    return runWrapped(() => workStore.linkDocumentToChecklist(input));
  },

  deleteWorkDocumentPermanent(input: { workId: string; documentId: string }): Promise<void> {
    return runWrapped(() => workStore.deleteWorkDocumentPermanent(input));
  },

  saveWorkNote(input: {
    id?: string;
    workId: string;
    title: string;
    content: string;
    noteType: WorkNoteType;
    noteDate: string;
    isPinned: boolean;
    attachmentNames?: string[];
  }): Promise<WorkNote> {
    return runWrapped(() => workStore.saveWorkNote(input));
  },

  deleteWorkNote(workId: string, noteId: string): Promise<void> {
    return runWrapped(() => workStore.deleteWorkNote(workId, noteId));
  },

  saveWorkBlocker(input: {
    id?: string;
    workId: string;
    title: string;
    description: string;
    cause: string;
    occurredDate: string;
    assigneeId: string;
    followUpPlan: string;
    targetResolutionDate: string;
    status: WorkBlockerStatus;
  }): Promise<WorkBlocker> {
    return runWrapped(() => workStore.saveWorkBlocker(input));
  },

  deleteWorkBlocker(workId: string, blockerId: string): Promise<void> {
    return runWrapped(() => workStore.deleteWorkBlocker(workId, blockerId));
  },

  linkInvoiceToWork(workId: string, invoiceId: string): Promise<WorkInvoiceLink> {
    return runWrapped(() => workStore.linkInvoiceToWork(workId, invoiceId));
  },

  unlinkInvoiceFromWork(workId: string, invoiceId: string): Promise<void> {
    return runWrapped(() => workStore.unlinkInvoiceFromWork(workId, invoiceId));
  },

  saveWorkActualCost(input: {
    id?: string;
    workId: string;
    categoryId: string;
    categoryName: string;
    name: string;
    amount: number;
    expenseDate: string;
    paymentMethod: string;
    note: string;
    proofDocumentId?: string;
    invoiceId?: string;
    allocations?: WorkCostAllocation[];
  }): Promise<WorkActualCost> {
    return runWrapped(() => workStore.saveWorkActualCost(input));
  },

  deleteWorkActualCost(workId: string, costId: string): Promise<void> {
    return runWrapped(() => workStore.deleteWorkActualCost(workId, costId));
  },

  saveWorkContact(input: {
    id?: string;
    clientType: WorkClientType;
    name: string;
    contactPerson: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
  }): Promise<WorkContact> {
    return runWrapped(() => workStore.saveWorkContact(input));
  },

  saveWorkAssignee(input: {
    id?: string;
    name: string;
    roleTitle: string;
    contactInfo: string;
    isActive: boolean;
  }): Promise<WorkAssignee> {
    return runWrapped(() => workStore.saveWorkAssignee(input));
  },

  saveWorkCategory(input: {
    id?: string;
    groupName: WorkServiceGroup;
    name: string;
    workflowId: string;
    isActive: boolean;
    sortOrder?: number;
  }): Promise<WorkCategory> {
    return runWrapped(() => workStore.saveWorkCategory(input));
  },

  saveWorkStatus(input: {
    id?: string;
    name: string;
    classification: WorkStatusClassification;
    color: WorkStatusColor;
    sortOrder: number;
    isActive: boolean;
  }): Promise<WorkStatus> {
    return runWrapped(() => workStore.saveWorkStatus(input));
  },

  saveWorkWorkflow(input: Omit<WorkWorkflow, 'createdAt' | 'updatedAt'>): Promise<WorkWorkflow> {
    return runWrapped(() => workStore.saveWorkWorkflow(input));
  },

  saveWorkDocumentCategory(input: {
    id?: string;
    name: string;
    defaultFolderId: string;
    isActive: boolean;
    sortOrder?: number;
  }): Promise<WorkDocumentCategory> {
    return runWrapped(() => workStore.saveWorkDocumentCategory(input));
  },

  saveWorkTemplate(input: Omit<WorkTemplate, 'createdAt' | 'updatedAt'>): Promise<WorkTemplate> {
    return runWrapped(() => workStore.saveWorkTemplate(input));
  },

  deleteWorkTemplate(templateId: string, usedInWorksCount: number): Promise<void> {
    return runWrapped(() => workStore.deleteWorkTemplate(templateId, usedInWorksCount));
  },

  saveWorkCalendarEvent(input: {
    id?: string;
    title: string;
    agendaType: WorkAgendaType;
    workId: string;
    eventDate: string;
    startTime: string;
    endTime: string;
    location: string;
    assigneeId: string;
    notes: string;
    status: WorkAgendaStatus;
  }): Promise<WorkCalendarEvent> {
    return runWrapped(() => workStore.saveWorkCalendarEvent(input));
  },

  deleteWorkCalendarEvent(eventId: string): Promise<void> {
    return runWrapped(() => workStore.deleteWorkCalendarEvent(eventId));
  },

  saveReminderStates(
    states: Array<{ id: string; isRead: boolean; snoozedUntil: string | null }>,
  ): Promise<void> {
    return runWrapped(() => workStore.saveReminderStates(states));
  },

  saveWorkSettings(input: Omit<WorkSettings, 'updatedAt'>): Promise<WorkSettings> {
    return runWrapped(() => workStore.saveWorkSettings(input));
  },

  saveWorkDashboardSettings(
    input: Omit<WorkDashboardSettings, 'updatedAt'>,
  ): Promise<WorkDashboardSettings> {
    return runWrapped(() => workStore.saveWorkDashboardSettings(input));
  },

  appendWorkActivity(input: {
    workId: string;
    eventType: WorkActivityEventType;
    previousValue?: string;
    newValue?: string;
    referenceId?: string;
    description: string;
  }): Promise<WorkActivity> {
    return runWrapped(() => workStore.appendWorkActivity(input));
  },

  // Personalization & Dynamic Theme Engine
  getAppearanceBundle(): Promise<AppearanceBundle> {
    return runWrapped(() => appearanceStore.getAppearanceBundle());
  },

  saveAppearancePreferences(
    config: AppearanceConfigPayload,
    activePresetId: string | null = null,
    currentVersion = 1,
  ): Promise<AppearancePreferences> {
    return runWrapped(() =>
      appearanceStore.savePreferences(config, activePresetId, currentVersion),
    );
  },

  saveAppearancePreset(input: {
    id?: string;
    name: string;
    description: string;
    config: AppearanceConfigPayload;
    isFavorite?: boolean;
    isDefault?: boolean;
  }): Promise<AppearancePreset> {
    return runWrapped(() => appearanceStore.savePreset(input));
  },

  deleteAppearancePreset(presetId: string): Promise<void> {
    return runWrapped(() => appearanceStore.deletePreset(presetId));
  },

  saveCustomColor(input: {
    id?: string;
    name: string;
    hexColor: string;
    isFavorite?: boolean;
  }): Promise<CustomColorItem> {
    return runWrapped(() => appearanceStore.saveCustomColor(input));
  },

  deleteCustomColor(colorId: string): Promise<void> {
    return runWrapped(() => appearanceStore.deleteCustomColor(colorId));
  },

  uploadAppearanceBackground(file: File): Promise<AppearanceAsset> {
    return runWrapped(() => appearanceStore.uploadBackgroundAsset(file));
  },

  loadAppearanceAssetBlobUrl(storagePath: string, mimeType?: string): Promise<string | null> {
    return runWrapped(() => appearanceStore.loadAssetBlobUrl(storagePath, mimeType));
  },

  deleteAppearanceBackground(asset: AppearanceAsset): Promise<void> {
    return runWrapped(() => appearanceStore.deleteBackgroundAsset(asset));
  },

  // Laporan Bulanan Notaris
  getMonthlyReportBundle(): Promise<MonthlyReportBundle> {
    return runWrapped(() => monthlyReportStore.getBundle());
  },

  getMonthlyRecordedInvoiceIds(): Promise<string[]> {
    return runWrapped(() => monthlyReportStore.getRecordedInvoiceIds());
  },

  saveNotaryActivity(input: SaveActivityInput): Promise<NotaryActivityRecord> {
    return runWrapped(() => monthlyReportStore.saveActivity(input));
  },

  confirmNotaryActivity(activityId: string): Promise<void> {
    return runWrapped(() => monthlyReportStore.confirmActivity(activityId));
  },

  cancelNotaryActivity(activityId: string, reason?: string): Promise<void> {
    return runWrapped(() => monthlyReportStore.cancelActivity(activityId, reason));
  },

  linkActivityToInvoice(activityId: string, invoiceId: string): Promise<NotaryActivityInvoiceLink> {
    return runWrapped(() => monthlyReportStore.linkActivityToInvoice(activityId, invoiceId));
  },

  unlinkActivityFromInvoice(activityId: string, invoiceId: string): Promise<void> {
    return runWrapped(() => monthlyReportStore.unlinkActivityFromInvoice(activityId, invoiceId));
  },

  linkActivityToWork(activityId: string, workId: string): Promise<NotaryActivityWorkLink> {
    return runWrapped(() => monthlyReportStore.linkActivityToWork(activityId, workId));
  },

  unlinkActivityFromWork(activityId: string, workId: string): Promise<void> {
    return runWrapped(() => monthlyReportStore.unlinkActivityFromWork(activityId, workId));
  },

  saveInvoiceActivityRecording(
    input: Parameters<typeof monthlyReportStore.saveInvoiceActivityRecording>[0],
  ): Promise<void> {
    return runWrapped(() => monthlyReportStore.saveInvoiceActivityRecording(input));
  },

  saveMonthlyReportRecipient(
    input: Parameters<typeof monthlyReportStore.saveRecipient>[0],
  ): Promise<MonthlyReportRecipient> {
    return runWrapped(() => monthlyReportStore.saveRecipient(input));
  },

  deleteMonthlyReportRecipient(recipientId: string): Promise<void> {
    return runWrapped(() => monthlyReportStore.deleteRecipient(recipientId));
  },

  saveMonthlyReportTemplate(
    input: Parameters<typeof monthlyReportStore.saveTemplate>[0],
  ): Promise<MonthlyReportTemplate> {
    return runWrapped(() => monthlyReportStore.saveTemplate(input));
  },

  deleteMonthlyReportTemplate(templateId: string): Promise<void> {
    return runWrapped(() => monthlyReportStore.deleteTemplate(templateId));
  },

  saveMonthlyReportSettings(
    settings: Omit<MonthlyReportSettings, 'updatedAt'>,
  ): Promise<MonthlyReportSettings> {
    return runWrapped(() => monthlyReportStore.saveSettings(settings));
  },

  generateNextMonthlyReportNumber(
    month: number,
    year: number,
    config: MonthlyReportSettings['numberingPreferences'],
  ): Promise<string> {
    return runWrapped(() => monthlyReportStore.generateNextReportNumber(month, year, config));
  },

  saveMonthlyReportDraft(
    draft: Parameters<typeof monthlyReportStore.saveDraft>[0],
  ): Promise<MonthlyReportRecord> {
    return runWrapped(() => monthlyReportStore.saveDraft(draft));
  },

  deleteMonthlyReportDraft(reportId: string): Promise<void> {
    return runWrapped(() => monthlyReportStore.deleteDraft(reportId));
  },

  finalizeMonthlyReport(
    opts: Parameters<typeof monthlyReportStore.finalizeReport>[0],
  ): Promise<MonthlyReportRecord> {
    return runWrapped(() => monthlyReportStore.finalizeReport(opts));
  },

  createMonthlyReportRevision(
    finalReport: MonthlyReportRecord,
    revisionReason: string,
  ): Promise<MonthlyReportRecord> {
    return runWrapped(() => monthlyReportStore.createRevisionFromFinal(finalReport, revisionReason));
  },

  updateMonthlyReportSubmissionStatus(
    reportId: string,
    submissionStatus: MonthlyReportSubmissionStatus,
  ): Promise<void> {
    return runWrapped(() => monthlyReportStore.updateSubmissionStatus(reportId, submissionStatus));
  },

  fetchMonthlyReportFinalPdfBytes(reportId: string): Promise<Uint8Array> {
    return runWrapped(() => monthlyReportStore.fetchFinalPdfBytes(reportId));
  },

  listMonthlyReportAttachments(reportId: string): Promise<MonthlyReportAttachment[]> {
    return runWrapped(() => monthlyReportStore.listAttachments(reportId));
  },

  uploadMonthlyReportAttachment(
    reportId: string,
    file: File,
    displayName?: string,
    sortOrder?: number,
  ): Promise<MonthlyReportAttachment> {
    return runWrapped(() =>
      monthlyReportStore.uploadAttachment(reportId, file, displayName, sortOrder),
    );
  },

  downloadMonthlyReportAttachmentBytes(att: MonthlyReportAttachment): Promise<Uint8Array> {
    return runWrapped(() => monthlyReportStore.downloadAttachmentBytes(att));
  },

  deleteMonthlyReportAttachment(att: MonthlyReportAttachment): Promise<void> {
    return runWrapped(() => monthlyReportStore.deleteAttachment(att));
  },

  reorderMonthlyReportAttachments(reportId: string, orderedIds: string[]): Promise<void> {
    return runWrapped(() => monthlyReportStore.reorderAttachments(reportId, orderedIds));
  },

  uploadCustomMonthlyReportStamp(file: File): Promise<StampMetadata> {
    return runWrapped(() => monthlyReportStore.uploadCustomReportStamp(file));
  },

  fetchCustomMonthlyReportStampBytes(): ReturnType<
    typeof monthlyReportStore.fetchCustomReportStampBytes
  > {
    return runWrapped(() => monthlyReportStore.fetchCustomReportStampBytes());
  },

  deleteCustomMonthlyReportStamp(): Promise<void> {
    return runWrapped(() => monthlyReportStore.deleteCustomReportStamp());
  },

  async fetchOfficeStampBinary(): Promise<{
    bytes: Uint8Array;
    dimensions: { width: number; height: number };
    sha256: string;
    mimeType: string;
  } | null> {
    return runWrapped(async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) return null;
      const res = await firestoreStore.getStampBinary(uid);
      if (!res) return null;
      return {
        bytes: res.bytes,
        dimensions: { width: res.metadata.width, height: res.metadata.height },
        sha256: res.metadata.sha256,
        mimeType: res.metadata.mimeType,
      };
    });
  },
};

