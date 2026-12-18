import type { User } from 'firebase/auth';
import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  type DocumentData,
  type DocumentSnapshot,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  buildArchiveFilename,
  calculateItemsTotal,
  extractUsernameFromEmail,
  formatIndonesianFullDayDate,
  getCalendarMonthRange,
  getJakartaTodayIso,
  getMondayWeekRange,
  getTodayRange,
  isValidIsoDate,
  isValidYearMonth,
  normalizeLetterNumber,
  normalizeWhitespaceAndCase,
  sanitizePdfFilename,
  validateFinalDocumentPayload,
} from '../shared/domain';
import { calculateCostItemsTotal } from '../shared/financialDomain';
import {
  calculateInvoiceAdjustments,
  hasActiveAdjustments,
  sanitizePdfAdjustmentDisplay,
} from '../shared/invoiceAdjustmentDomain';
import type {
  ArchivePeriodMode,
  ArchiveSummaryResponse,
  ArchiveTypeFilter,
  AuthAccount,
  BankAccount,
  CapitalCostItem,
  CostStatus,
  DashboardSummary,
  DocumentLineItem,
  DocumentPayload,
  DocumentType,
  FrozenBankAccount,
  FrozenDocumentSnapshot,
  InvoiceAdjustments,
  NotaryDocument,
  NotaryProfile,
  PdfAdjustmentDisplaySettings,
  Recipient,
  SettingsBundle,
  StampMetadata,
} from '../shared/types';
import {
  auth,
  db,
  ensureFirestoreNetworkReady,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  buildArchiveZipBytes,
  validateAndInspectImageBytes,
} from './clientBinary';
import { generateDocumentPdfBytes } from './clientPdfGenerator';
import { invoiceSettingsStore } from './invoiceSettingsStore';

const CHUNK_SIZE_BYTES = 400 * 1024;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_STAMP_BYTES = 2 * 1024 * 1024;

export class StoreError extends Error {
  status: number;
  code?: string;
  fieldErrors?: Record<string, string>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function createDocumentId(): string {
  const randomBytes = new Uint8Array(12);
  crypto.getRandomValues(randomBytes);
  return Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const bufferCopy = new Uint8Array(bytes.byteLength);
  bufferCopy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', bufferCopy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256HexString(input: string): Promise<string> {
  return sha256HexBytes(new TextEncoder().encode(input));
}

function splitBytesIntoChunks(bytes: Uint8Array): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE_BYTES) {
    chunks.push(bytes.subarray(offset, Math.min(offset + CHUNK_SIZE_BYTES, bytes.length)));
  }
  return chunks;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function chunkDocId(index: number): string {
  return String(index).padStart(4, '0');
}

function isFirestorePermissionOrQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  return (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'resource-exhausted' ||
    code === 'failed-precondition' ||
    code === 'unavailable'
  );
}

interface DevFirestoreDiagnosticContext {
  operation: 'saveDraft' | 'finalizeDocument' | 'updateFinalDocument';
  stage: string;
  operationType: OperationType;
  primaryPath: string;
  pathsTouched: string[];
  documentSummary: {
    type: DocumentType;
    targetStatus: 'DRAFT' | 'FINAL';
    isExistingDoc?: boolean;
    nextVersion?: number;
    itemCount: number;
    hasAdjustments: boolean;
    discountEnabled: boolean;
    discountType: string | null;
    pph21Enabled: boolean;
    additionalChargesCount: number;
    subtotal: number;
    discountAmount: number;
    grossUpAmount: number;
    additionalChargesTotal: number;
    grandTotal: number;
    hasInternalCosts: boolean;
    costItemsCount: number;
    includeStamp: boolean;
    pdfSizeBytes: number | null;
    pdfChunkCount: number | null;
  };
}

function logFirestoreDiagnosticDev(err: unknown, ctx: DevFirestoreDiagnosticContext): void {
  const isDev = Boolean(
    typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { DEV?: boolean } }).env?.DEV,
  );
  if (!isDev) return;

  const currentUser = auth.currentUser;
  const errorCode =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || 'unknown')
      : err instanceof StoreError
        ? err.code || 'STORE_ERROR'
        : 'unknown';
  const errorMessage = err instanceof Error ? err.message : String(err);

  // Strictly technical diagnostics only — never log passwords, tokens, PDF bytes, or client PII.
  console.error('[Notara][DEV][FirestoreDiagnostic]', {
    operation: ctx.operation,
    stage: ctx.stage,
    operationType: ctx.operationType,
    primaryPath: ctx.primaryPath,
    pathsTouched: ctx.pathsTouched,
    auth: {
      signedIn: Boolean(currentUser),
      uid: currentUser?.uid ?? null,
      emailVerified: Boolean(currentUser?.emailVerified),
      providers: currentUser?.providerData.map((p) => p.providerId) ?? [],
    },
    documentSummary: ctx.documentSummary,
    error: {
      code: errorCode,
      message: errorMessage,
    },
  });
}

function mapFirestoreFailure(err: unknown, op: OperationType, path: string): never {
  if (err instanceof StoreError) {
    throw err;
  }
  if (isFirestorePermissionOrQuotaError(err)) {
    handleFirestoreError(err, op, path);
  }
  throw err;
}

function requireCurrentUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new StoreError(
      401,
      'UNAUTHORIZED',
      'Sesi autentikasi belum aktif. Silakan masuk terlebih dahulu.',
    );
  }
  return uid;
}

function defaultProfile(): NotaryProfile {
  return {
    fullName: '',
    titleRegion: '',
    skText: '',
    skNumber: '',
    city: 'Jakarta',
  };
}

function mapNotaryDocument(id: string, data: Record<string, unknown>): NotaryDocument {
  const type: DocumentType = data.type === 'KWITANSI' ? 'KWITANSI' : 'INVOICE';
  const items: DocumentLineItem[] = Array.isArray(data.items)
    ? (data.items as Array<{ description?: unknown; amount?: unknown }>).map((item) => ({
        description: String(item.description ?? ''),
        amount: typeof item.amount === 'number' && Number.isFinite(item.amount) ? Math.round(item.amount) : 0,
      }))
    : [{ description: '', amount: 0 }];
  const rawAdj = data.invoiceAdjustments as Partial<InvoiceAdjustments> | null | undefined;
  const invoiceAdjustments: InvoiceAdjustments | null =
    type === 'INVOICE' && rawAdj && typeof rawAdj === 'object'
      ? calculateInvoiceAdjustments(calculateItemsTotal(items), rawAdj)
      : null;

  return {
    id,
    accountId: String(data.ownerId ?? ''),
    type,
    status: data.status === 'FINAL' ? 'FINAL' : 'DRAFT',
    version: typeof data.version === 'number' ? data.version : 1,
    letterNumber: String(data.letterNumber ?? ''),
    normalizedLetterNumber: String(data.normalizedLetterNumber ?? ''),
    clientName: String(data.clientName ?? ''),
    recipientName: String(data.recipientName ?? ''),
    city: String(data.city ?? ''),
    documentDate: String(data.documentDate ?? getJakartaTodayIso()),
    items,
    totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
    terbilang: String(data.terbilang ?? ''),
    subject: String(data.subject ?? ''),
    selectedBankIds: Array.isArray(data.selectedBankIds)
      ? (data.selectedBankIds as unknown[]).map((b) => String(b))
      : [],
    includeStamp: Boolean(data.includeStamp),
    invoiceAdjustments,
    frozenSnapshot: (data.frozenSnapshot as FrozenDocumentSnapshot | null) ?? null,
    pdfSizeBytes: typeof data.pdfSizeBytes === 'number' ? data.pdfSizeBytes : null,
    pdfChunkCount: typeof data.pdfChunkCount === 'number' ? data.pdfChunkCount : null,
    pdfSha256: typeof data.pdfSha256 === 'string' ? data.pdfSha256 : null,
    finalizedAt: data.finalizedAt ? timestampToIso(data.finalizedAt) : null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function sanitizeDraftItems(items: DocumentLineItem[]): DocumentLineItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    return [{ description: '', amount: 0 }];
  }
  return items.slice(0, 200).map((item) => ({
    description: String(item?.description ?? '').slice(0, 1000),
    amount:
      typeof item?.amount === 'number' && Number.isFinite(item.amount) && item.amount >= 0
        ? Math.round(item.amount)
        : 0,
  }));
}

function sanitizeAdjustmentsForFirestore(
  adj: InvoiceAdjustments | null,
): InvoiceAdjustments | null {
  if (!adj) return null;
  const safeRate = Number.isFinite(adj.pph21GrossUp.ratePercent)
    ? Math.min(99.9999, Math.max(0, Math.round(adj.pph21GrossUp.ratePercent * 10000) / 10000))
    : 0;
  const safePct = Number.isFinite(adj.discount.percentage)
    ? Math.min(100, Math.max(0, Math.round(adj.discount.percentage * 10000) / 10000))
    : 0;
  const safeFixed = Number.isFinite(adj.discount.fixedAmount)
    ? Math.max(0, Math.round(adj.discount.fixedAmount))
    : 0;
  const safeCharges = (Array.isArray(adj.additionalCharges) ? adj.additionalCharges : [])
    .slice(0, 50)
    .map((item, idx) => ({
      id:
        String(item?.id || `chg_${idx + 1}`)
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 128) || `chg_${idx + 1}`,
      name: String(item?.name ?? '').slice(0, 200),
      effect: (item?.effect === 'SUBTRACT' ? 'SUBTRACT' : 'ADD') as 'ADD' | 'SUBTRACT',
      amount:
        typeof item?.amount === 'number' && Number.isFinite(item.amount)
          ? Math.max(0, Math.round(item.amount))
          : 0,
      includeInGrossUp: Boolean(item?.includeInGrossUp),
      notes: String(item?.notes ?? '').slice(0, 500),
      sortOrder:
        typeof item?.sortOrder === 'number' && Number.isFinite(item.sortOrder)
          ? Math.max(0, Math.trunc(item.sortOrder))
          : idx,
    }));

  return {
    pph21GrossUp: {
      enabled: Boolean(adj.pph21GrossUp.enabled),
      ratePercent: safeRate,
      includeAdditionalChargesByDefault: Boolean(adj.pph21GrossUp.includeAdditionalChargesByDefault),
      taxBaseMode:
        adj.pph21GrossUp.taxBaseMode === 'SUBTOTAL_PLUS_TAXABLE_CHARGES'
          ? 'SUBTOTAL_PLUS_TAXABLE_CHARGES'
          : 'NET_PLUS_TAXABLE_CHARGES',
      customLabel: String(adj.pph21GrossUp.customLabel ?? '').slice(0, 120),
      taxBase: Math.max(0, Math.round(Number(adj.pph21GrossUp.taxBase) || 0)),
      amount: Math.max(0, Math.round(Number(adj.pph21GrossUp.amount) || 0)),
    },
    discount: {
      enabled: Boolean(adj.discount.enabled),
      type: adj.discount.type === 'FIXED_AMOUNT' ? 'FIXED_AMOUNT' : 'PERCENTAGE',
      percentage: safePct,
      fixedAmount: safeFixed,
      computedAmount: Math.max(0, Math.round(Number(adj.discount.computedAmount) || 0)),
      customLabel: String(adj.discount.customLabel ?? '').slice(0, 120),
    },
    additionalCharges: safeCharges,
    summary: {
      subtotal: Math.max(0, Math.round(Number(adj.summary.subtotal) || 0)),
      discountAmount: Math.max(0, Math.round(Number(adj.summary.discountAmount) || 0)),
      netServiceAmount: Math.max(0, Math.round(Number(adj.summary.netServiceAmount) || 0)),
      additionalChargesTotal: Math.round(Number(adj.summary.additionalChargesTotal) || 0),
      taxableAdditionalChargesTotal: Math.round(
        Number(adj.summary.taxableAdditionalChargesTotal) || 0,
      ),
      nonTaxableAdditionalChargesTotal: Math.round(
        Number(adj.summary.nonTaxableAdditionalChargesTotal) || 0,
      ),
      grossUpTaxBase: Math.max(0, Math.round(Number(adj.summary.grossUpTaxBase) || 0)),
      grossUpAmount: Math.max(0, Math.round(Number(adj.summary.grossUpAmount) || 0)),
      grandTotal: Math.max(0, Math.round(Number(adj.summary.grandTotal) || 0)),
    },
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Permintaan pratinjau dibatalkan.', 'AbortError');
  }
}

function sanitizeOptionalCostItems(raw?: CapitalCostItem[]): CapitalCostItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).map((item) => ({
    id: String(item?.id || createDocumentId()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || createDocumentId(),
    categoryId: String(item?.categoryId || 'cat_modal_operasional').trim().slice(0, 128) || 'cat_modal_operasional',
    categoryName: String(item?.categoryName || 'Operasional').trim().slice(0, 100) || 'Operasional',
    amount:
      typeof item?.amount === 'number' && Number.isFinite(item.amount) && item.amount >= 0
        ? Math.round(item.amount)
        : 0,
    note: String(item?.note || '').trim().slice(0, 500),
  }));
}

function resolveOptionalCostStatus(raw: unknown, costItems: CapitalCostItem[]): CostStatus {
  if (
    raw === 'BELUM_DICATAT' ||
    raw === 'SEBAGIAN_DICATAT' ||
    raw === 'LENGKAP' ||
    raw === 'TANPA_BIAYA_MODAL'
  ) {
    return raw;
  }
  return costItems.length > 0 ? 'LENGKAP' : 'BELUM_DICATAT';
}

export const firestoreStore = {
  // =========================================================================
  // ACCOUNT INITIALIZATION ON GOOGLE SIGN-IN
  // =========================================================================

  async ensureUserAccount(user: User, preferredUsername?: string): Promise<AuthAccount> {
    const uid = user.uid;
    const email = (user.email || '').trim().slice(0, 254);
    const cleanUsername = (
      preferredUsername?.trim() ||
      user.displayName?.trim() ||
      extractUsernameFromEmail(email) ||
      'notaris'
    ).slice(0, 160);
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);

    const isOfflineErr = (err: unknown): boolean => {
      if (!err || typeof err !== 'object') return false;
      const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      return code === 'unavailable' || msg.includes('client is offline');
    };

    try {
      let snap;
      try {
        snap = await getDoc(userRef);
      } catch (firstErr) {
        if (!isOfflineErr(firstErr)) throw firstErr;
        await ensureFirestoreNetworkReady();
        await new Promise((resolve) => setTimeout(resolve, 450));
        snap = await getDoc(userRef);
      }
      if (!snap.exists()) {
        await setDoc(userRef, {
          ownerId: uid,
          email,
          displayName: cleanUsername,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {
          id: uid,
          username: cleanUsername,
          email,
          displayName: cleanUsername,
          createdAt: new Date().toISOString(),
        };
      }

      const existing = snap.data();
      const storedDisplay = String(existing.displayName || cleanUsername);
      if (existing.email !== email || (preferredUsername && existing.displayName !== cleanUsername)) {
        await setDoc(userRef, {
          ownerId: uid,
          email,
          displayName: cleanUsername,
          createdAt: existing.createdAt,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        id: uid,
        username: preferredUsername ? cleanUsername : storedDisplay,
        email,
        displayName: preferredUsername ? cleanUsername : storedDisplay,
        createdAt: timestampToIso(existing.createdAt),
      };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.WRITE, userPath);
    }
  },

  // =========================================================================
  // SETTINGS: PROFILE, RECIPIENTS, BANK ACCOUNTS, STAMP
  // =========================================================================

  async getProfile(uid: string): Promise<NotaryProfile> {
    const path = `users/${uid}/profile/default`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'profile', 'default'));
      if (!snap.exists()) return defaultProfile();
      const d = snap.data();
      return {
        fullName: String(d.fullName ?? ''),
        titleRegion: String(d.titleRegion ?? ''),
        skText: String(d.skText ?? ''),
        skNumber: String(d.skNumber ?? ''),
        city: String(d.city ?? 'Jakarta'),
        updatedAt: timestampToIso(d.updatedAt),
      };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.GET, path);
    }
  },

  async saveProfile(profile: NotaryProfile): Promise<NotaryProfile> {
    const uid = requireCurrentUid();
    const fullName = String(profile.fullName ?? '').trim();
    const titleRegion = String(profile.titleRegion ?? '').trim();
    const skText = String(profile.skText ?? '').trim();
    const skNumber = String(profile.skNumber ?? '').trim();
    const city = String(profile.city ?? '').trim();

    const fieldErrors: Record<string, string> = {};
    if (!fullName) fieldErrors.fullName = 'Nama lengkap & gelar notaris wajib diisi.';
    if (!city) fieldErrors.city = 'Kota default dokumen wajib diisi.';
    if (Object.keys(fieldErrors).length > 0) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Lengkapi data profil notaris yang wajib diisi.', fieldErrors);
    }

    const path = `users/${uid}/profile/default`;
    try {
      await setDoc(doc(db, 'users', uid, 'profile', 'default'), {
        ownerId: uid,
        fullName: fullName.slice(0, 160),
        titleRegion: titleRegion.slice(0, 200),
        skText: skText.slice(0, 200),
        skNumber: skNumber.slice(0, 120),
        city: city.slice(0, 80),
        updatedAt: serverTimestamp(),
      });

      return {
        fullName: fullName.slice(0, 160),
        titleRegion: titleRegion.slice(0, 200),
        skText: skText.slice(0, 200),
        skNumber: skNumber.slice(0, 120),
        city: city.slice(0, 80),
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.WRITE, path);
    }
  },

  async listRecipients(uid: string): Promise<Recipient[]> {
    const path = `users/${uid}/recipients`;
    try {
      const q = query(collection(db, 'users', uid, 'recipients'), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name ?? ''),
            normalizedName: String(data.normalizedName ?? ''),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
    } catch (err) {
      mapFirestoreFailure(err, OperationType.LIST, path);
    }
  },

  async addRecipient(rawName: string): Promise<Recipient> {
    const uid = requireCurrentUid();
    const name = rawName.trim().replace(/\s+/g, ' ');
    if (!name) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama penerima pembayaran wajib diisi.');
    }
    if (name.length > 160) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama penerima maksimal 160 karakter.');
    }

    const normalizedName = normalizeWhitespaceAndCase(name);
    const id = (await sha256HexString(normalizedName)).slice(0, 32);
    const path = `users/${uid}/recipients/${id}`;
    const ref = doc(db, 'users', uid, 'recipients', id);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists()) {
          throw new StoreError(
            409,
            'DUPLICATE_RECIPIENT',
            `Penerima pembayaran "${name}" sudah terdaftar.`,
          );
        }
        tx.set(ref, {
          ownerId: uid,
          id,
          name,
          normalizedName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      const now = new Date().toISOString();
      return { id, name, normalizedName, createdAt: now, updatedAt: now };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.CREATE, path);
    }
  },

  async deleteRecipient(id: string): Promise<void> {
    const uid = requireCurrentUid();
    const path = `users/${uid}/recipients/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'recipients', id));
    } catch (err) {
      mapFirestoreFailure(err, OperationType.DELETE, path);
    }
  },

  async listBankAccounts(uid: string): Promise<BankAccount[]> {
    const path = `users/${uid}/bankAccounts`;
    try {
      const q = query(collection(db, 'users', uid, 'bankAccounts'), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            bankName: String(data.bankName ?? ''),
            accountNumber: String(data.accountNumber ?? ''),
            accountHolder: String(data.accountHolder ?? ''),
            isDefault: Boolean(data.isDefault),
            isActive: Boolean(data.isActive),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        })
        .sort((a, b) => {
          if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
          if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
          return a.bankName.localeCompare(b.bankName, 'id-ID');
        });
    } catch (err) {
      mapFirestoreFailure(err, OperationType.LIST, path);
    }
  },

  async createBankAccount(input: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    isDefault: boolean;
  }): Promise<BankAccount> {
    const uid = requireCurrentUid();
    const bankName = input.bankName.trim();
    const accountNumber = input.accountNumber.trim();
    const accountHolder = input.accountHolder.trim();

    const fieldErrors: Record<string, string> = {};
    if (!bankName) fieldErrors.bankName = 'Nama bank wajib diisi.';
    if (!accountNumber || !/^[0-9\-\s]{4,40}$/.test(accountNumber)) {
      fieldErrors.accountNumber = 'Nomor rekening harus berupa 4–40 karakter angka, spasi, atau tanda hubung.';
    }
    if (!accountHolder) fieldErrors.accountHolder = 'Nama pemilik rekening wajib diisi.';
    if (Object.keys(fieldErrors).length > 0) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Periksa kembali data rekening pembayaran.', fieldErrors);
    }

    const id = createDocumentId();
    const path = `users/${uid}/bankAccounts/${id}`;
    const ref = doc(db, 'users', uid, 'bankAccounts', id);

    try {
      await setDoc(ref, {
        ownerId: uid,
        id,
        bankName: bankName.slice(0, 120),
        accountNumber: accountNumber.slice(0, 40),
        accountHolder: accountHolder.slice(0, 160),
        isDefault: Boolean(input.isDefault),
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const now = new Date().toISOString();
      return {
        id,
        bankName: bankName.slice(0, 120),
        accountNumber: accountNumber.slice(0, 40),
        accountHolder: accountHolder.slice(0, 160),
        isDefault: Boolean(input.isDefault),
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.CREATE, path);
    }
  },

  async updateBankAccount(
    id: string,
    input: Partial<{
      bankName: string;
      accountNumber: string;
      accountHolder: string;
      isDefault: boolean;
      isActive: boolean;
    }>,
  ): Promise<BankAccount> {
    const uid = requireCurrentUid();
    const path = `users/${uid}/bankAccounts/${id}`;
    const ref = doc(db, 'users', uid, 'bankAccounts', id);

    try {
      let updated: BankAccount | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Rekening pembayaran tidak ditemukan.');
        }
        const existing = snap.data();
        const bankName =
          input.bankName !== undefined ? input.bankName.trim() : String(existing.bankName ?? '');
        const accountNumber =
          input.accountNumber !== undefined
            ? input.accountNumber.trim()
            : String(existing.accountNumber ?? '');
        const accountHolder =
          input.accountHolder !== undefined
            ? input.accountHolder.trim()
            : String(existing.accountHolder ?? '');
        const isActive =
          input.isActive !== undefined ? Boolean(input.isActive) : Boolean(existing.isActive);
        const isDefault = !isActive
          ? false
          : input.isDefault !== undefined
            ? Boolean(input.isDefault)
            : Boolean(existing.isDefault);

        if (!bankName || !accountHolder || !/^[0-9\-\s]{4,40}$/.test(accountNumber)) {
          throw new StoreError(
            400,
            'VALIDATION_ERROR',
            'Data rekening tidak valid. Pastikan nomor rekening terdiri dari 4–40 angka.',
          );
        }

        tx.set(ref, {
          ownerId: uid,
          id,
          bankName: bankName.slice(0, 120),
          accountNumber: accountNumber.slice(0, 40),
          accountHolder: accountHolder.slice(0, 160),
          isDefault,
          isActive,
          createdAt: existing.createdAt,
          updatedAt: serverTimestamp(),
        });

        updated = {
          id,
          bankName: bankName.slice(0, 120),
          accountNumber: accountNumber.slice(0, 40),
          accountHolder: accountHolder.slice(0, 160),
          isDefault,
          isActive,
          createdAt: timestampToIso(existing.createdAt),
          updatedAt: new Date().toISOString(),
        };
      });

      return updated!;
    } catch (err) {
      mapFirestoreFailure(err, OperationType.UPDATE, path);
    }
  },

  async getStampMetadata(uid: string): Promise<StampMetadata | null> {
    const path = `users/${uid}/stampMeta/default`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'stampMeta', 'default'));
      if (!snap.exists()) return null;
      const d = snap.data();
      return {
        mimeType: d.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png',
        sizeBytes: Number(d.sizeBytes ?? 0),
        chunkCount: Number(d.chunkCount ?? 0),
        width: Number(d.width ?? 0),
        height: Number(d.height ?? 0),
        sha256: String(d.sha256 ?? ''),
        updatedAt: timestampToIso(d.updatedAt),
      };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.GET, path);
    }
  },

  async getStampBinary(uid: string): Promise<{ metadata: StampMetadata; bytes: Uint8Array } | null> {
    const metadata = await this.getStampMetadata(uid);
    if (!metadata) return null;

    const path = `users/${uid}/stampChunks`;
    try {
      const q = query(collection(db, 'users', uid, 'stampChunks'), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      if (snap.empty) return null;

      const ordered = snap.docs
        .map((d) => {
          const data = d.data();
          const raw = data.data as Bytes;
          return {
            index: Number(data.index ?? 0),
            bytes: raw.toUint8Array(),
          };
        })
        .sort((a, b) => a.index - b.index);

      const bytes = concatChunks(ordered.map((c) => c.bytes));
      return { metadata, bytes };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.LIST, path);
    }
  },

  async uploadStamp(file: File): Promise<StampMetadata> {
    const uid = requireCurrentUid();
    if (file.size > MAX_STAMP_BYTES) {
      throw new StoreError(400, 'FILE_TOO_LARGE', 'Ukuran berkas stempel melebihi batas maksimum 2 MB.');
    }

    // Validate real PNG/JPG magic bytes, dimensions, and SHA-256 locally in browser
    const bytes = new Uint8Array(await file.arrayBuffer());
    let validated;
    try {
      validated = await validateAndInspectImageBytes(bytes);
    } catch (imgErr) {
      throw new StoreError(
        400,
        'INVALID_STAMP_FILE',
        imgErr instanceof Error
          ? imgErr.message
          : 'Berkas gambar stempel tidak valid. Unggah PNG atau JPG maksimal 2 MB.',
      );
    }

    const chunks = splitBytesIntoChunks(bytes);
    const path = `users/${uid}/stampMeta/default`;

    try {
      const existingChunksSnap = await getDocs(
        query(collection(db, 'users', uid, 'stampChunks'), where('ownerId', '==', uid)),
      );

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid, 'stampMeta', 'default'), {
        ownerId: uid,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        chunkCount: chunks.length,
        width: validated.width,
        height: validated.height,
        sha256: validated.sha256,
        updatedAt: serverTimestamp(),
      });

      chunks.forEach((chunk, index) => {
        batch.set(doc(db, 'users', uid, 'stampChunks', chunkDocId(index)), {
          ownerId: uid,
          index,
          data: Bytes.fromUint8Array(chunk),
          createdAt: serverTimestamp(),
        });
      });

      const validIds = new Set(chunks.map((_, idx) => chunkDocId(idx)));
      existingChunksSnap.docs.forEach((d) => {
        if (!validIds.has(d.id)) {
          batch.delete(d.ref);
        }
      });

      await batch.commit();

      return {
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        chunkCount: chunks.length,
        width: validated.width,
        height: validated.height,
        sha256: validated.sha256,
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.WRITE, path);
    }
  },

  async deleteStamp(): Promise<void> {
    const uid = requireCurrentUid();
    const path = `users/${uid}/stampMeta/default`;
    try {
      const existingChunksSnap = await getDocs(
        query(collection(db, 'users', uid, 'stampChunks'), where('ownerId', '==', uid)),
      );
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid, 'stampMeta', 'default'));
      existingChunksSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    } catch (err) {
      mapFirestoreFailure(err, OperationType.DELETE, path);
    }
  },

  async getSettingsBundle(): Promise<SettingsBundle> {
    const uid = requireCurrentUid();
    const [profile, recipients, bankAccounts, stamp] = await Promise.all([
      this.getProfile(uid),
      this.listRecipients(uid),
      this.listBankAccounts(uid),
      this.getStampMetadata(uid),
    ]);
    return { profile, recipients, bankAccounts, stamp };
  },

  // =========================================================================
  // DOCUMENTS: LIST, GET, DRAFT, PREVIEW, FINALIZE, STORED PDF
  // =========================================================================

  async listDocuments(filters?: {
    search?: string;
    status?: string;
    type?: string;
  }): Promise<NotaryDocument[]> {
    const uid = requireCurrentUid();
    const path = `users/${uid}/documents`;
    try {
      const q = query(collection(db, 'users', uid, 'documents'), where('ownerId', '==', uid));
      const snap = await getDocs(q);
      let docs = snap.docs.map((d) => mapNotaryDocument(d.id, d.data()));

      if (filters?.status && filters.status !== 'ALL') {
        docs = docs.filter((d) => d.status === filters.status);
      }
      if (filters?.type && filters.type !== 'ALL') {
        docs = docs.filter((d) => d.type === filters.type);
      }
      if (filters?.search?.trim()) {
        const needle = filters.search.trim().toLowerCase();
        docs = docs.filter(
          (d) =>
            d.letterNumber.toLowerCase().includes(needle) ||
            d.clientName.toLowerCase().includes(needle) ||
            d.recipientName.toLowerCase().includes(needle) ||
            d.subject.toLowerCase().includes(needle),
        );
      }

      docs.sort((a, b) => {
        const dateDiff = b.documentDate.localeCompare(a.documentDate);
        if (dateDiff !== 0) return dateDiff;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
      return docs;
    } catch (err) {
      mapFirestoreFailure(err, OperationType.LIST, path);
    }
  },

  async getDocument(id: string): Promise<NotaryDocument> {
    const uid = requireCurrentUid();
    const path = `users/${uid}/documents/${id}`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'documents', id));
      if (!snap.exists()) {
        throw new StoreError(404, 'NOT_FOUND', 'Dokumen tidak ditemukan.');
      }
      return mapNotaryDocument(snap.id, snap.data());
    } catch (err) {
      mapFirestoreFailure(err, OperationType.GET, path);
    }
  },

  async saveDraft(payload: DocumentPayload): Promise<NotaryDocument> {
    const uid = requireCurrentUid();
    const docId = payload.id?.trim() || createDocumentId();
    const path = `users/${uid}/documents/${docId}`;
    const docRef = doc(db, 'users', uid, 'documents', docId);
    const finRef = doc(db, 'users', uid, 'invoiceFinancials', docId);

    const type: DocumentType = payload.type === 'KWITANSI' ? 'KWITANSI' : 'INVOICE';
    const letterNumber = String(payload.letterNumber ?? '').trim().slice(0, 100);
    const normalizedLetterNumber = normalizeLetterNumber(letterNumber).slice(0, 100);
    const letterNumberKey = normalizedLetterNumber
      ? (await sha256HexString(normalizedLetterNumber)).slice(0, 48)
      : '';
    const documentDate = isValidIsoDate(String(payload.documentDate ?? ''))
      ? payload.documentDate
      : getJakartaTodayIso();
    const items = sanitizeDraftItems(payload.items);
    const itemsSubtotal = calculateItemsTotal(items);
    const invoiceAdjustments: InvoiceAdjustments | null =
      type === 'INVOICE' && payload.invoiceAdjustments && hasActiveAdjustments(payload.invoiceAdjustments)
        ? sanitizeAdjustmentsForFirestore(
            calculateInvoiceAdjustments(itemsSubtotal, payload.invoiceAdjustments),
          )
        : null;
    const totalAmount = invoiceAdjustments ? invoiceAdjustments.summary.grandTotal : itemsSubtotal;
    const selectedBankIds = Array.isArray(payload.selectedBankIds)
      ? Array.from(
          new Set(
            payload.selectedBankIds.map((b) => String(b).trim().slice(0, 128)).filter(Boolean),
          ),
        ).slice(0, 50)
      : [];

    let stage = 'transaction_reads';
    const pathsTouched = [path];
    let isExistingDoc = false;
    let nextVersionForLog = 1;

    try {
      let savedDoc: NotaryDocument | null = null;
      await runTransaction(db, async (tx) => {
        stage = 'transaction_reads';
        const snap = await tx.get(docRef);
        const finSnap = type === 'INVOICE' ? await tx.get(finRef) : null;
        if (type === 'INVOICE') {
          pathsTouched.push(`users/${uid}/invoiceFinancials/${docId}`);
        }
        const nowIso = new Date().toISOString();
        stage = 'transaction_writes';

        if (snap.exists()) {
          isExistingDoc = true;
          const existing = snap.data();
          if (existing.status === 'FINAL') {
            throw new StoreError(
              409,
              'DOCUMENT_IMMUTABLE',
              'Dokumen yang sudah berstatus Final bersifat permanen dan tidak dapat diubah.',
            );
          }
          const currentVersion = typeof existing.version === 'number' ? existing.version : 1;
          if (
            typeof payload.expectedVersion === 'number' &&
            payload.expectedVersion !== currentVersion
          ) {
            throw new StoreError(
              409,
              'VERSION_CONFLICT',
              'Draft ini telah diperbarui di tab atau perangkat lain. Muat ulang dokumen sebelum menyimpan kembali.',
            );
          }

          const nextVersion = currentVersion + 1;
          nextVersionForLog = nextVersion;
          tx.set(docRef, {
            ownerId: uid,
            id: docId,
            type,
            status: 'DRAFT',
            version: nextVersion,
            letterNumber,
            normalizedLetterNumber,
            letterNumberKey,
            clientName: String(payload.clientName ?? '').trim().slice(0, 200),
            recipientName: String(payload.recipientName ?? '').trim().slice(0, 160),
            city: String(payload.city ?? '').trim().slice(0, 80),
            documentDate,
            items,
            totalAmount,
            terbilang: String(payload.terbilang ?? '').trim().slice(0, 500),
            subject: String(payload.subject ?? '').trim().slice(0, 1000),
            selectedBankIds,
            includeStamp: Boolean(payload.includeStamp),
            invoiceAdjustments,
            frozenSnapshot: null,
            pdfSizeBytes: null,
            pdfChunkCount: null,
            pdfSha256: null,
            finalizedAt: null,
            createdAt: existing.createdAt,
            updatedAt: serverTimestamp(),
          });

          savedDoc = {
            id: docId,
            accountId: uid,
            type,
            status: 'DRAFT',
            version: nextVersion,
            letterNumber,
            normalizedLetterNumber,
            clientName: String(payload.clientName ?? '').trim().slice(0, 200),
            recipientName: String(payload.recipientName ?? '').trim().slice(0, 160),
            city: String(payload.city ?? '').trim().slice(0, 80),
            documentDate,
            items,
            totalAmount,
            terbilang: String(payload.terbilang ?? '').trim().slice(0, 500),
            subject: String(payload.subject ?? '').trim().slice(0, 1000),
            selectedBankIds,
            includeStamp: Boolean(payload.includeStamp),
            invoiceAdjustments,
            frozenSnapshot: null,
            pdfSizeBytes: null,
            pdfChunkCount: null,
            pdfSha256: null,
            finalizedAt: null,
            createdAt: timestampToIso(existing.createdAt),
            updatedAt: nowIso,
          };
        } else {
          tx.set(docRef, {
            ownerId: uid,
            id: docId,
            type,
            status: 'DRAFT',
            version: 1,
            letterNumber,
            normalizedLetterNumber,
            letterNumberKey,
            clientName: String(payload.clientName ?? '').trim().slice(0, 200),
            recipientName: String(payload.recipientName ?? '').trim().slice(0, 160),
            city: String(payload.city ?? '').trim().slice(0, 80),
            documentDate,
            items,
            totalAmount,
            terbilang: String(payload.terbilang ?? '').trim().slice(0, 500),
            subject: String(payload.subject ?? '').trim().slice(0, 1000),
            selectedBankIds,
            includeStamp: Boolean(payload.includeStamp),
            invoiceAdjustments,
            frozenSnapshot: null,
            pdfSizeBytes: null,
            pdfChunkCount: null,
            pdfSha256: null,
            finalizedAt: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          savedDoc = {
            id: docId,
            accountId: uid,
            type,
            status: 'DRAFT',
            version: 1,
            letterNumber,
            normalizedLetterNumber,
            clientName: String(payload.clientName ?? '').trim().slice(0, 200),
            recipientName: String(payload.recipientName ?? '').trim().slice(0, 160),
            city: String(payload.city ?? '').trim().slice(0, 80),
            documentDate,
            items,
            totalAmount,
            terbilang: String(payload.terbilang ?? '').trim().slice(0, 500),
            subject: String(payload.subject ?? '').trim().slice(0, 1000),
            selectedBankIds,
            includeStamp: Boolean(payload.includeStamp),
            invoiceAdjustments,
            frozenSnapshot: null,
            pdfSizeBytes: null,
            pdfChunkCount: null,
            pdfSha256: null,
            finalizedAt: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        }

        if (type === 'INVOICE' && (payload.internalCostItems !== undefined || finSnap?.exists())) {
          const existingFin = finSnap?.exists() ? finSnap.data() : null;
          const nextCostItems =
            payload.internalCostItems !== undefined
              ? sanitizeOptionalCostItems(payload.internalCostItems)
              : sanitizeOptionalCostItems(existingFin?.costItems as CapitalCostItem[] | undefined);
          const nextTotalCost = calculateCostItemsTotal(nextCostItems);
          const nextCostStatus =
            payload.internalCostStatus !== undefined
              ? resolveOptionalCostStatus(payload.internalCostStatus, nextCostItems)
              : resolveOptionalCostStatus(existingFin?.costStatus, nextCostItems);
          const nextInternalNote =
            payload.internalNote !== undefined
              ? String(payload.internalNote).trim().slice(0, 2000)
              : String(existingFin?.internalNote ?? '').trim().slice(0, 2000);

          tx.set(finRef, {
            ownerId: uid,
            invoiceId: docId,
            letterNumber,
            clientName: String(payload.clientName ?? '').trim().slice(0, 200),
            subject: String(payload.subject ?? '').trim().slice(0, 1000),
            documentDate,
            documentStatus: 'DRAFT',
            revenueAmount: totalAmount,
            costItems: nextCostItems,
            totalCostAmount: nextTotalCost,
            costStatus: nextCostStatus,
            internalNote: nextInternalNote,
            version: existingFin ? (Number(existingFin.version ?? 1) + 1) : 1,
            createdAt: existingFin ? existingFin.createdAt : serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        stage = 'transaction_commit';
      });

      return savedDoc!;
    } catch (err) {
      logFirestoreDiagnosticDev(err, {
        operation: 'saveDraft',
        stage,
        operationType: isExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
        primaryPath: path,
        pathsTouched: Array.from(new Set(pathsTouched)),
        documentSummary: {
          type,
          targetStatus: 'DRAFT',
          isExistingDoc,
          nextVersion: nextVersionForLog,
          itemCount: items.length,
          hasAdjustments: Boolean(invoiceAdjustments),
          discountEnabled: Boolean(invoiceAdjustments?.discount.enabled),
          discountType: invoiceAdjustments?.discount.type ?? null,
          pph21Enabled: Boolean(invoiceAdjustments?.pph21GrossUp.enabled),
          additionalChargesCount: invoiceAdjustments?.additionalCharges.length ?? 0,
          subtotal: itemsSubtotal,
          discountAmount: invoiceAdjustments?.summary.discountAmount ?? 0,
          grossUpAmount: invoiceAdjustments?.summary.grossUpAmount ?? 0,
          additionalChargesTotal: invoiceAdjustments?.summary.additionalChargesTotal ?? 0,
          grandTotal: totalAmount,
          hasInternalCosts: (payload.internalCostItems?.length ?? 0) > 0,
          costItemsCount: payload.internalCostItems?.length ?? 0,
          includeStamp: Boolean(payload.includeStamp),
          pdfSizeBytes: null,
          pdfChunkCount: null,
        },
      });
      mapFirestoreFailure(err, OperationType.WRITE, path);
    }
  },

  async deleteDraft(id: string): Promise<void> {
    return this.deleteDocument(id);
  },

  async deleteDocument(id: string): Promise<void> {
    const uid = requireCurrentUid();
    const path = `users/${uid}/documents/${id}`;
    const docRef = doc(db, 'users', uid, 'documents', id);
    const finRef = doc(db, 'users', uid, 'invoiceFinancials', id);
    try {
      const [chunkSnap, paymentSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'users', uid, 'documents', id, 'pdfChunks'), where('ownerId', '==', uid)),
        ),
        getDocs(
          query(collection(db, 'users', uid, 'payments'), where('ownerId', '==', uid)),
        ),
      ]);
      const matchingPaymentRefs = paymentSnap.docs
        .filter((d) => String(d.data().invoiceId || '') === id)
        .map((d) => d.ref);

      await runTransaction(db, async (tx) => {
        const docSnap = await tx.get(docRef);
        if (!docSnap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Dokumen tidak ditemukan.');
        }
        const docData = docSnap.data();
        const status = docData.status === 'FINAL' ? 'FINAL' : 'DRAFT';
        const docType: DocumentType = docData.type === 'KWITANSI' ? 'KWITANSI' : 'INVOICE';
        const letterNumberKey = String(docData.letterNumberKey || '');
        const docDate = String(docData.documentDate || '');
        const docAmount = Number(docData.totalAmount ?? 0);

        const finSnap = await tx.get(finRef);
        const lockSnap =
          status === 'FINAL' && letterNumberKey
            ? await tx.get(doc(db, 'users', uid, 'finalLetterNumbers', letterNumberKey))
            : null;
        const aggSnap =
          status === 'FINAL' && docType === 'INVOICE' && isValidIsoDate(docDate)
            ? await tx.get(doc(db, 'users', uid, 'dailyInvoiceAggregates', docDate))
            : null;

        tx.delete(docRef);
        chunkSnap.docs.forEach((d) => tx.delete(d.ref));
        if (lockSnap?.exists()) {
          tx.delete(lockSnap.ref);
        }
        if (finSnap.exists()) {
          tx.delete(finRef);
        }
        matchingPaymentRefs.forEach((ref) => tx.delete(ref));

        if (aggSnap?.exists()) {
          const prevCount = Number(aggSnap.data().invoiceCount ?? 0);
          const prevAmount = Number(aggSnap.data().totalAmount ?? 0);
          const nextCount = Math.max(0, prevCount - 1);
          const nextAmount = Math.max(0, prevAmount - docAmount);
          if (nextCount <= 0) {
            tx.delete(aggSnap.ref);
          } else {
            tx.set(aggSnap.ref, {
              ownerId: uid,
              date: docDate,
              totalAmount: nextAmount,
              invoiceCount: nextCount,
              updatedAt: serverTimestamp(),
            });
          }
        }
      });
    } catch (err) {
      mapFirestoreFailure(err, OperationType.DELETE, path);
    }
  },

  async updateFinalDocument(payload: DocumentPayload): Promise<NotaryDocument> {
    const uid = requireCurrentUid();
    const docId = payload.id?.trim();
    if (!docId) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'ID dokumen wajib ada saat menyimpan perubahan.');
    }

    const [profile, allBanks, stampBinary, invoiceAdjSettings] = await Promise.all([
      this.getProfile(uid),
      this.listBankAccounts(uid),
      payload.includeStamp ? this.getStampBinary(uid) : Promise.resolve(null),
      payload.type === 'INVOICE' && !payload.pdfAdjustmentDisplay
        ? invoiceSettingsStore.getSettings(uid)
        : Promise.resolve(null),
    ]);

    const activeBankIds = new Set(allBanks.filter((b) => b.isActive).map((b) => b.id));
    const fieldErrors = validateFinalDocumentPayload(payload, profile.fullName, activeBankIds);
    if (Object.keys(fieldErrors).length > 0) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        fieldErrors.profile ||
          'Lengkapi seluruh kolom wajib sebelum menyimpan perubahan dokumen.',
        fieldErrors,
      );
    }

    if (payload.includeStamp && !stampBinary) {
      throw new StoreError(
        400,
        'STAMP_NOT_FOUND',
        'Opsi stempel diaktifkan, tetapi stempel resmi belum diunggah di menu Pengaturan.',
      );
    }

    const bankById = new Map(allBanks.map((b) => [b.id, b]));
    const selectedBankIds = Array.from(
      new Set((payload.selectedBankIds || []).map((id) => String(id).trim()).filter(Boolean)),
    );
    const frozenBanks: FrozenBankAccount[] = selectedBankIds
      .map((id) => bankById.get(id))
      .filter((b): b is BankAccount => Boolean(b))
      .map((b) => ({
        id: b.id,
        bankName: b.bankName,
        accountNumber: b.accountNumber,
        accountHolder: b.accountHolder,
      }));

    if (payload.type === 'INVOICE' && frozenBanks.length === 0) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        'Pilih minimal satu rekening pembayaran yang valid untuk Invoice.',
        { selectedBankIds: 'Pilih minimal satu rekening pembayaran yang tersedia.' },
      );
    }

    const letterNumber = payload.letterNumber.trim().slice(0, 100);
    const normalizedLetterNumber = normalizeLetterNumber(letterNumber).slice(0, 100);
    const newLetterNumberKey = (await sha256HexString(normalizedLetterNumber)).slice(0, 48);
    const safeClientName = payload.clientName.trim().slice(0, 200);
    const safeRecipientName = payload.recipientName.trim().slice(0, 160);
    const safeCity = payload.city.trim().slice(0, 80);
    const safeTerbilang = payload.terbilang.trim().slice(0, 500);
    const safeSubject = payload.subject.trim().slice(0, 1000);
    const safeSelectedBankIds = frozenBanks.map((b) => b.id.slice(0, 128)).slice(0, 50);

    const items = payload.items.slice(0, 200).map((item) => ({
      description: item.description.trim().slice(0, 1000),
      amount: Math.max(0, Math.round(item.amount)),
    }));
    const itemsSubtotal = calculateItemsTotal(items);
    const invoiceAdjustments: InvoiceAdjustments | null =
      payload.type === 'INVOICE' && payload.invoiceAdjustments && hasActiveAdjustments(payload.invoiceAdjustments)
        ? sanitizeAdjustmentsForFirestore(
            calculateInvoiceAdjustments(itemsSubtotal, payload.invoiceAdjustments),
          )
        : null;
    const pdfAdjustmentDisplay: PdfAdjustmentDisplaySettings | null =
      payload.type === 'INVOICE'
        ? sanitizePdfAdjustmentDisplay(payload.pdfAdjustmentDisplay || invoiceAdjSettings?.pdfDisplay)
        : null;
    const totalAmount = invoiceAdjustments ? invoiceAdjustments.summary.grandTotal : itemsSubtotal;

    const frozenProfile: NotaryProfile = {
      fullName: profile.fullName.trim(),
      titleRegion: profile.titleRegion.trim(),
      skText: profile.skText.trim(),
      skNumber: profile.skNumber.trim(),
      city: profile.city.trim() || 'Jakarta',
    };

    const pdfBytes = await generateDocumentPdfBytes({
      type: payload.type,
      letterNumber,
      clientName: safeClientName,
      recipientName: safeRecipientName,
      city: safeCity,
      documentDate: payload.documentDate,
      items,
      terbilang: safeTerbilang,
      subject: safeSubject,
      profile: frozenProfile,
      banks: frozenBanks,
      includeStamp: Boolean(payload.includeStamp && stampBinary),
      stampBytes: stampBinary ? stampBinary.bytes : null,
      stampDimensions: stampBinary
        ? { width: stampBinary.metadata.width, height: stampBinary.metadata.height }
        : null,
      invoiceAdjustments,
      pdfAdjustmentDisplay,
    });

    if (pdfBytes.length === 0 || pdfBytes.length > MAX_PDF_BYTES) {
      throw new StoreError(
        400,
        'PDF_TOO_LARGE',
        'Ukuran berkas PDF melebihi batas maksimum 4 MB.',
      );
    }

    const pdfSha256 = await sha256HexBytes(pdfBytes);
    const pdfChunks = splitBytesIntoChunks(pdfBytes);

    const docPath = `users/${uid}/documents/${docId}`;
    const docRef = doc(db, 'users', uid, 'documents', docId);
    const newLockRef = doc(db, 'users', uid, 'finalLetterNumbers', newLetterNumberKey);
    const finRef = doc(db, 'users', uid, 'invoiceFinancials', docId);

    const frozenSnapshot: FrozenDocumentSnapshot = {
      profile: frozenProfile,
      banks: frozenBanks,
      hasStamp: Boolean(payload.includeStamp && stampBinary),
      stampSha256: stampBinary ? stampBinary.metadata.sha256 : null,
      invoiceAdjustments,
      pdfAdjustmentDisplay,
    };

    try {
      let updatedDoc: NotaryDocument | null = null;

      await runTransaction(db, async (tx) => {
        const existingDocSnap = await tx.get(docRef);
        if (!existingDocSnap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Dokumen tidak ditemukan.');
        }

        const existing = existingDocSnap.data();
        if (existing.status !== 'FINAL') {
          throw new StoreError(
            409,
            'INVALID_STATUS',
            'Dokumen ini belum berstatus Final.',
          );
        }

        const currentVersion = typeof existing.version === 'number' ? existing.version : 1;
        if (
          typeof payload.expectedVersion === 'number' &&
          payload.expectedVersion !== currentVersion
        ) {
          throw new StoreError(
            409,
            'VERSION_CONFLICT',
            'Dokumen telah diperbarui di tab atau perangkat lain. Muat ulang sebelum menyimpan perubahan.',
          );
        }

        const oldType: DocumentType = existing.type === 'KWITANSI' ? 'KWITANSI' : 'INVOICE';
        const oldDate = String(existing.documentDate || '');
        const oldAmount = Number(existing.totalAmount ?? 0);
        const oldLetterNumberKey = String(existing.letterNumberKey || '');
        const oldChunkCount = Number(existing.pdfChunkCount ?? 0);
        const letterKeyChanged = newLetterNumberKey !== oldLetterNumberKey;

        const newLockSnap = await tx.get(newLockRef);
        if (letterKeyChanged && newLockSnap.exists()) {
          throw new StoreError(
            409,
            'DUPLICATE_LETTER_NUMBER',
            `Nomor surat "${letterNumber}" sudah digunakan oleh dokumen Final lain.`,
            { letterNumber: 'Nomor surat sudah terpakai pada dokumen Final.' },
          );
        }

        const oldLockRef =
          letterKeyChanged && oldLetterNumberKey
            ? doc(db, 'users', uid, 'finalLetterNumbers', oldLetterNumberKey)
            : null;
        const oldLockSnap = oldLockRef ? await tx.get(oldLockRef) : null;

        const aggregateDates = new Set<string>();
        if (oldType === 'INVOICE' && isValidIsoDate(oldDate)) {
          aggregateDates.add(oldDate);
        }
        if (payload.type === 'INVOICE' && isValidIsoDate(payload.documentDate)) {
          aggregateDates.add(payload.documentDate);
        }

        const aggSnaps = new Map<string, DocumentSnapshot<DocumentData>>();
        for (const dateKey of aggregateDates) {
          const ref = doc(db, 'users', uid, 'dailyInvoiceAggregates', dateKey);
          aggSnaps.set(dateKey, await tx.get(ref));
        }

        const existingFinSnap =
          oldType === 'INVOICE' || payload.type === 'INVOICE' ? await tx.get(finRef) : null;

        // ALL WRITES SECOND
        if (letterKeyChanged) {
          if (oldLockSnap?.exists() && oldLockRef) {
            tx.delete(oldLockRef);
          }
          tx.set(newLockRef, {
            ownerId: uid,
            documentId: docId,
            letterNumber,
            normalizedLetterNumber,
            type: payload.type,
            finalizedAt: serverTimestamp(),
          });
        } else if (!newLockSnap.exists()) {
          tx.set(newLockRef, {
            ownerId: uid,
            documentId: docId,
            letterNumber,
            normalizedLetterNumber,
            type: payload.type,
            finalizedAt: serverTimestamp(),
          });
        }

        pdfChunks.forEach((chunk, index) => {
          tx.set(doc(db, 'users', uid, 'documents', docId, 'pdfChunks', chunkDocId(index)), {
            ownerId: uid,
            index,
            data: Bytes.fromUint8Array(chunk),
            createdAt: serverTimestamp(),
          });
        });

        for (let i = pdfChunks.length; i < oldChunkCount; i++) {
          tx.delete(doc(db, 'users', uid, 'documents', docId, 'pdfChunks', chunkDocId(i)));
        }

        for (const dateKey of aggregateDates) {
          const aggRef = doc(db, 'users', uid, 'dailyInvoiceAggregates', dateKey);
          const aggSnap = aggSnaps.get(dateKey);
          const prevAmount = aggSnap?.exists() ? Number(aggSnap.data().totalAmount ?? 0) : 0;
          const prevCount = aggSnap?.exists() ? Number(aggSnap.data().invoiceCount ?? 0) : 0;

          const isTargetInvoiceDate = payload.type === 'INVOICE' && payload.documentDate === dateKey;
          const addAmount = isTargetInvoiceDate ? totalAmount : 0;
          const addCount = isTargetInvoiceDate ? 1 : 0;
          const subAmount = oldType === 'INVOICE' && oldDate === dateKey ? oldAmount : 0;
          const subCount = oldType === 'INVOICE' && oldDate === dateKey ? 1 : 0;

          const nextAmount = isTargetInvoiceDate
            ? Math.max(totalAmount, prevAmount + addAmount - subAmount)
            : Math.max(0, prevAmount + addAmount - subAmount);
          const nextCount = isTargetInvoiceDate
            ? Math.max(1, prevCount + addCount - subCount)
            : Math.max(0, prevCount + addCount - subCount);

          if (nextCount <= 0) {
            if (aggSnap?.exists()) {
              tx.delete(aggRef);
            }
          } else {
            tx.set(aggRef, {
              ownerId: uid,
              date: dateKey,
              totalAmount: nextAmount,
              invoiceCount: nextCount,
              updatedAt: serverTimestamp(),
            });
          }
        }

        const nextVersion = currentVersion + 1;
        tx.set(docRef, {
          ownerId: uid,
          id: docId,
          type: payload.type,
          status: 'FINAL',
          version: nextVersion,
          letterNumber,
          normalizedLetterNumber,
          letterNumberKey: newLetterNumberKey,
          clientName: safeClientName,
          recipientName: safeRecipientName,
          city: safeCity,
          documentDate: payload.documentDate,
          items,
          totalAmount,
          terbilang: safeTerbilang,
          subject: safeSubject,
          selectedBankIds: safeSelectedBankIds,
          includeStamp: Boolean(payload.includeStamp && stampBinary),
          invoiceAdjustments,
          frozenSnapshot,
          pdfSizeBytes: pdfBytes.length,
          pdfChunkCount: pdfChunks.length,
          pdfSha256,
          finalizedAt: existing.finalizedAt,
          createdAt: existing.createdAt,
          updatedAt: serverTimestamp(),
        });

        if (payload.type === 'INVOICE') {
          const existingFin = existingFinSnap?.exists() ? existingFinSnap.data() : null;
          const nextCostItems =
            payload.internalCostItems !== undefined
              ? sanitizeOptionalCostItems(payload.internalCostItems)
              : sanitizeOptionalCostItems(existingFin?.costItems as CapitalCostItem[] | undefined);
          const nextTotalCost = calculateCostItemsTotal(nextCostItems);
          const nextCostStatus =
            payload.internalCostStatus !== undefined
              ? resolveOptionalCostStatus(payload.internalCostStatus, nextCostItems)
              : resolveOptionalCostStatus(existingFin?.costStatus, nextCostItems);
          const nextInternalNote =
            payload.internalNote !== undefined
              ? String(payload.internalNote).trim().slice(0, 2000)
              : String(existingFin?.internalNote ?? '').trim().slice(0, 2000);

          tx.set(finRef, {
            ownerId: uid,
            invoiceId: docId,
            letterNumber,
            clientName: safeClientName,
            subject: safeSubject,
            documentDate: payload.documentDate,
            documentStatus: 'FINAL',
            revenueAmount: totalAmount,
            costItems: nextCostItems,
            totalCostAmount: nextTotalCost,
            costStatus: nextCostStatus,
            internalNote: nextInternalNote,
            version: existingFin ? Number(existingFin.version ?? 1) + 1 : 1,
            createdAt: existingFin ? existingFin.createdAt : serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (existingFinSnap?.exists()) {
          tx.delete(finRef);
        }

        const nowIso = new Date().toISOString();
        updatedDoc = {
          id: docId,
          accountId: uid,
          type: payload.type,
          status: 'FINAL',
          version: nextVersion,
          letterNumber,
          normalizedLetterNumber,
          clientName: payload.clientName.trim(),
          recipientName: payload.recipientName.trim(),
          city: payload.city.trim(),
          documentDate: payload.documentDate,
          items,
          totalAmount,
          terbilang: payload.terbilang.trim(),
          subject: payload.subject.trim(),
          selectedBankIds: frozenBanks.map((b) => b.id),
          includeStamp: Boolean(payload.includeStamp && stampBinary),
          invoiceAdjustments,
          frozenSnapshot,
          pdfSizeBytes: pdfBytes.length,
          pdfChunkCount: pdfChunks.length,
          pdfSha256,
          finalizedAt: existing.finalizedAt ? timestampToIso(existing.finalizedAt) : nowIso,
          createdAt: timestampToIso(existing.createdAt),
          updatedAt: nowIso,
        };
      });

      return updatedDoc!;
    } catch (err) {
      logFirestoreDiagnosticDev(err, {
        operation: 'updateFinalDocument',
        stage: 'transaction_commit',
        operationType: OperationType.UPDATE,
        primaryPath: docPath,
        pathsTouched: [
          docPath,
          `users/${uid}/finalLetterNumbers/${newLetterNumberKey}`,
          `users/${uid}/documents/${docId}/pdfChunks/0000..${chunkDocId(Math.max(0, pdfChunks.length - 1))}`,
          `users/${uid}/dailyInvoiceAggregates/${payload.documentDate}`,
          `users/${uid}/invoiceFinancials/${docId}`,
        ],
        documentSummary: {
          type: payload.type,
          targetStatus: 'FINAL',
          isExistingDoc: true,
          itemCount: items.length,
          hasAdjustments: Boolean(invoiceAdjustments),
          discountEnabled: Boolean(invoiceAdjustments?.discount.enabled),
          discountType: invoiceAdjustments?.discount.type ?? null,
          pph21Enabled: Boolean(invoiceAdjustments?.pph21GrossUp.enabled),
          additionalChargesCount: invoiceAdjustments?.additionalCharges.length ?? 0,
          subtotal: itemsSubtotal,
          discountAmount: invoiceAdjustments?.summary.discountAmount ?? 0,
          grossUpAmount: invoiceAdjustments?.summary.grossUpAmount ?? 0,
          additionalChargesTotal: invoiceAdjustments?.summary.additionalChargesTotal ?? 0,
          grandTotal: totalAmount,
          hasInternalCosts: (payload.internalCostItems?.length ?? 0) > 0,
          costItemsCount: payload.internalCostItems?.length ?? 0,
          includeStamp: Boolean(payload.includeStamp && stampBinary),
          pdfSizeBytes: pdfBytes.length,
          pdfChunkCount: pdfChunks.length,
        },
      });
      mapFirestoreFailure(err, OperationType.WRITE, docPath);
    }
  },

  async renderPreviewPdf(payload: DocumentPayload, signal?: AbortSignal): Promise<Uint8Array> {
    const uid = requireCurrentUid();
    const docType: DocumentType = payload.type === 'KWITANSI' ? 'KWITANSI' : 'INVOICE';
    const [profile, allBanks, stampBinary, invoiceAdjSettings] = await Promise.all([
      this.getProfile(uid),
      this.listBankAccounts(uid),
      payload.includeStamp ? this.getStampBinary(uid) : Promise.resolve(null),
      docType === 'INVOICE' && !payload.pdfAdjustmentDisplay
        ? invoiceSettingsStore.getSettings(uid)
        : Promise.resolve(null),
    ]);

    const bankById = new Map(allBanks.map((b) => [b.id, b]));
    const selectedBanks: FrozenBankAccount[] = (payload.selectedBankIds || [])
      .map((id) => bankById.get(id))
      .filter((b): b is BankAccount => Boolean(b))
      .map((b) => ({
        id: b.id,
        bankName: b.bankName,
        accountNumber: b.accountNumber,
        accountHolder: b.accountHolder,
      }));

    const items = sanitizeDraftItems(payload.items);
    const itemsSubtotal = calculateItemsTotal(items);
    const invoiceAdjustments: InvoiceAdjustments | null =
      docType === 'INVOICE' && payload.invoiceAdjustments && hasActiveAdjustments(payload.invoiceAdjustments)
        ? calculateInvoiceAdjustments(itemsSubtotal, payload.invoiceAdjustments)
        : null;
    const pdfAdjustmentDisplay: PdfAdjustmentDisplaySettings | null =
      docType === 'INVOICE'
        ? sanitizePdfAdjustmentDisplay(payload.pdfAdjustmentDisplay || invoiceAdjSettings?.pdfDisplay)
        : null;
    const documentDate = isValidIsoDate(String(payload.documentDate ?? ''))
      ? payload.documentDate
      : getJakartaTodayIso();

    throwIfAborted(signal);
    const pdfBytes = await generateDocumentPdfBytes({
      type: docType,
      letterNumber: String(payload.letterNumber ?? '').trim().slice(0, 100),
      clientName: String(payload.clientName ?? '').trim().slice(0, 200),
      recipientName: String(payload.recipientName ?? '').trim().slice(0, 160),
      city: String(payload.city ?? '').trim().slice(0, 80) || profile.city || 'Jakarta',
      documentDate,
      items,
      terbilang: String(payload.terbilang ?? '').trim().slice(0, 500),
      subject: String(payload.subject ?? '').trim().slice(0, 1000),
      profile: {
        fullName: profile.fullName,
        titleRegion: profile.titleRegion,
        skText: profile.skText,
        skNumber: profile.skNumber,
        city: profile.city || 'Jakarta',
      },
      banks: selectedBanks,
      includeStamp: Boolean(payload.includeStamp && stampBinary),
      stampBytes: stampBinary ? stampBinary.bytes : null,
      stampDimensions: stampBinary
        ? { width: stampBinary.metadata.width, height: stampBinary.metadata.height }
        : null,
      invoiceAdjustments,
      pdfAdjustmentDisplay,
    });
    throwIfAborted(signal);
    return pdfBytes;
  },

  async finalizeDocument(payload: DocumentPayload): Promise<NotaryDocument> {
    const uid = requireCurrentUid();
    const [profile, allBanks, stampBinary, invoiceAdjSettings] = await Promise.all([
      this.getProfile(uid),
      this.listBankAccounts(uid),
      payload.includeStamp ? this.getStampBinary(uid) : Promise.resolve(null),
      payload.type === 'INVOICE' && !payload.pdfAdjustmentDisplay
        ? invoiceSettingsStore.getSettings(uid)
        : Promise.resolve(null),
    ]);

    const activeBankIds = new Set(allBanks.filter((b) => b.isActive).map((b) => b.id));
    const fieldErrors = validateFinalDocumentPayload(payload, profile.fullName, activeBankIds);
    if (Object.keys(fieldErrors).length > 0) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        fieldErrors.profile ||
          'Lengkapi seluruh kolom wajib sebelum menyimpan dokumen sebagai Final.',
        fieldErrors,
      );
    }

    if (payload.includeStamp && !stampBinary) {
      throw new StoreError(
        400,
        'STAMP_NOT_FOUND',
        'Opsi stempel diaktifkan, tetapi stempel resmi belum diunggah di menu Pengaturan.',
      );
    }

    const bankById = new Map(allBanks.map((b) => [b.id, b]));
    const selectedBankIds = Array.from(
      new Set((payload.selectedBankIds || []).map((id) => String(id).trim()).filter(Boolean)),
    );
    const frozenBanks: FrozenBankAccount[] = selectedBankIds
      .map((id) => bankById.get(id))
      .filter((b): b is BankAccount => Boolean(b))
      .map((b) => ({
        id: b.id,
        bankName: b.bankName,
        accountNumber: b.accountNumber,
        accountHolder: b.accountHolder,
      }));

    if (payload.type === 'INVOICE' && frozenBanks.length === 0) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        'Pilih minimal satu rekening pembayaran yang valid untuk Invoice.',
        { selectedBankIds: 'Pilih minimal satu rekening pembayaran yang tersedia.' },
      );
    }

    const letterNumber = payload.letterNumber.trim().slice(0, 100);
    const normalizedLetterNumber = normalizeLetterNumber(letterNumber).slice(0, 100);
    const letterNumberKey = (await sha256HexString(normalizedLetterNumber)).slice(0, 48);
    const safeClientName = payload.clientName.trim().slice(0, 200);
    const safeRecipientName = payload.recipientName.trim().slice(0, 160);
    const safeCity = payload.city.trim().slice(0, 80);
    const safeTerbilang = payload.terbilang.trim().slice(0, 500);
    const safeSubject = payload.subject.trim().slice(0, 1000);
    const safeSelectedBankIds = frozenBanks.map((b) => b.id.slice(0, 128)).slice(0, 50);

    // Pre-check duplicate letter number before spending client PDF generation work
    const lockPath = `users/${uid}/finalLetterNumbers/${letterNumberKey}`;
    const lockRef = doc(db, 'users', uid, 'finalLetterNumbers', letterNumberKey);
    let preLockSnap;
    try {
      preLockSnap = await getDoc(lockRef);
    } catch (err) {
      logFirestoreDiagnosticDev(err, {
        operation: 'finalizeDocument',
        stage: 'precheck_lock',
        operationType: OperationType.GET,
        primaryPath: lockPath,
        pathsTouched: [lockPath],
        documentSummary: {
          type: payload.type,
          targetStatus: 'FINAL',
          itemCount: payload.items.length,
          hasAdjustments: Boolean(payload.invoiceAdjustments && hasActiveAdjustments(payload.invoiceAdjustments)),
          discountEnabled: Boolean(payload.invoiceAdjustments?.discount?.enabled),
          discountType: payload.invoiceAdjustments?.discount?.type ?? null,
          pph21Enabled: Boolean(payload.invoiceAdjustments?.pph21GrossUp?.enabled),
          additionalChargesCount: payload.invoiceAdjustments?.additionalCharges?.length ?? 0,
          subtotal: calculateItemsTotal(payload.items),
          discountAmount: 0,
          grossUpAmount: 0,
          additionalChargesTotal: 0,
          grandTotal: 0,
          hasInternalCosts: (payload.internalCostItems?.length ?? 0) > 0,
          costItemsCount: payload.internalCostItems?.length ?? 0,
          includeStamp: Boolean(payload.includeStamp && stampBinary),
          pdfSizeBytes: null,
          pdfChunkCount: null,
        },
      });
      mapFirestoreFailure(err, OperationType.GET, lockPath);
    }
    if (preLockSnap.exists()) {
      throw new StoreError(
        409,
        'DUPLICATE_LETTER_NUMBER',
        `Nomor surat "${letterNumber}" sudah digunakan oleh dokumen Final lain. Gunakan nomor surat yang berbeda.`,
        { letterNumber: 'Nomor surat sudah terpakai pada dokumen Final.' },
      );
    }

    const items = payload.items.slice(0, 200).map((item) => ({
      description: item.description.trim().slice(0, 1000),
      amount: Math.max(0, Math.round(item.amount)),
    }));
    const itemsSubtotal = calculateItemsTotal(items);
    const invoiceAdjustments: InvoiceAdjustments | null =
      payload.type === 'INVOICE' && payload.invoiceAdjustments && hasActiveAdjustments(payload.invoiceAdjustments)
        ? sanitizeAdjustmentsForFirestore(
            calculateInvoiceAdjustments(itemsSubtotal, payload.invoiceAdjustments),
          )
        : null;
    const pdfAdjustmentDisplay: PdfAdjustmentDisplaySettings | null =
      payload.type === 'INVOICE'
        ? sanitizePdfAdjustmentDisplay(payload.pdfAdjustmentDisplay || invoiceAdjSettings?.pdfDisplay)
        : null;
    const totalAmount = invoiceAdjustments ? invoiceAdjustments.summary.grandTotal : itemsSubtotal;

    const frozenProfile: NotaryProfile = {
      fullName: profile.fullName.trim(),
      titleRegion: profile.titleRegion.trim(),
      skText: profile.skText.trim(),
      skNumber: profile.skNumber.trim(),
      city: profile.city.trim() || 'Jakarta',
    };

    // 1. Render authoritative A4 PDF bytes FIRST (if this fails, Draft remains untouched!)
    const pdfBytes = await generateDocumentPdfBytes({
      type: payload.type,
      letterNumber,
      clientName: safeClientName,
      recipientName: safeRecipientName,
      city: safeCity,
      documentDate: payload.documentDate,
      items,
      terbilang: safeTerbilang,
      subject: safeSubject,
      profile: frozenProfile,
      banks: frozenBanks,
      includeStamp: Boolean(payload.includeStamp && stampBinary),
      stampBytes: stampBinary ? stampBinary.bytes : null,
      stampDimensions: stampBinary
        ? { width: stampBinary.metadata.width, height: stampBinary.metadata.height }
        : null,
      invoiceAdjustments,
      pdfAdjustmentDisplay,
    });

    if (pdfBytes.length === 0 || pdfBytes.length > MAX_PDF_BYTES) {
      throw new StoreError(
        400,
        'PDF_TOO_LARGE',
        'Ukuran berkas PDF melebihi batas maksimum 4 MB.',
      );
    }

    const pdfSha256 = await sha256HexBytes(pdfBytes);
    const pdfChunks = splitBytesIntoChunks(pdfBytes);

    const docId = payload.id?.trim() || createDocumentId();
    const docPath = `users/${uid}/documents/${docId}`;
    const docRef = doc(db, 'users', uid, 'documents', docId);
    const aggRef = doc(db, 'users', uid, 'dailyInvoiceAggregates', payload.documentDate);
    const finRef = doc(db, 'users', uid, 'invoiceFinancials', docId);

    const frozenSnapshot: FrozenDocumentSnapshot = {
      profile: frozenProfile,
      banks: frozenBanks,
      hasStamp: Boolean(payload.includeStamp && stampBinary),
      stampSha256: stampBinary ? stampBinary.metadata.sha256 : null,
      invoiceAdjustments,
      pdfAdjustmentDisplay,
    };

    // 2. Commit everything atomically in ONE Firestore transaction
    let finalizeStage = 'transaction_reads';
    let finalizeIsExistingDoc = false;
    let finalizeNextVersion = 1;
    const finalizePathsTouched = [
      docPath,
      lockPath,
      `users/${uid}/documents/${docId}/pdfChunks/0000..${chunkDocId(Math.max(0, pdfChunks.length - 1))}`,
      ...(payload.type === 'INVOICE'
        ? [
            `users/${uid}/dailyInvoiceAggregates/${payload.documentDate}`,
            `users/${uid}/invoiceFinancials/${docId}`,
          ]
        : []),
    ];

    try {
      let finalizedDoc: NotaryDocument | null = null;

      await runTransaction(db, async (tx) => {
        // ALL READS FIRST
        finalizeStage = 'transaction_reads';
        const existingDocSnap = await tx.get(docRef);
        const existingLockSnap = await tx.get(lockRef);
        const existingAggSnap = payload.type === 'INVOICE' ? await tx.get(aggRef) : null;
        const existingFinSnap = payload.type === 'INVOICE' ? await tx.get(finRef) : null;

        if (existingLockSnap.exists()) {
          throw new StoreError(
            409,
            'DUPLICATE_LETTER_NUMBER',
            `Nomor surat "${letterNumber}" sudah digunakan oleh dokumen Final lain.`,
            { letterNumber: 'Nomor surat sudah terpakai pada dokumen Final.' },
          );
        }

        let nextVersion = 1;
        let createdAtValue: unknown = serverTimestamp();
        let createdAtIso = new Date().toISOString();

        if (existingDocSnap.exists()) {
          finalizeIsExistingDoc = true;
          const existing = existingDocSnap.data();
          if (existing.status === 'FINAL') {
            throw new StoreError(
              409,
              'DOCUMENT_IMMUTABLE',
              'Dokumen ini sudah difinalisasi sebelumnya.',
            );
          }
          const currentVersion = typeof existing.version === 'number' ? existing.version : 1;
          if (
            typeof payload.expectedVersion === 'number' &&
            payload.expectedVersion !== currentVersion
          ) {
            throw new StoreError(
              409,
              'VERSION_CONFLICT',
              'Draft telah berubah di sesi lain. Muat ulang sebelum memfinalisasi.',
            );
          }
          nextVersion = currentVersion + 1;
          finalizeNextVersion = nextVersion;
          createdAtValue = existing.createdAt;
          createdAtIso = timestampToIso(existing.createdAt);
        }

        // ALL WRITES SECOND
        finalizeStage = 'transaction_writes';
        tx.set(lockRef, {
          ownerId: uid,
          documentId: docId,
          letterNumber,
          normalizedLetterNumber,
          type: payload.type,
          finalizedAt: serverTimestamp(),
        });

        pdfChunks.forEach((chunk, index) => {
          tx.set(doc(db, 'users', uid, 'documents', docId, 'pdfChunks', chunkDocId(index)), {
            ownerId: uid,
            index,
            data: Bytes.fromUint8Array(chunk),
            createdAt: serverTimestamp(),
          });
        });

        if (payload.type === 'INVOICE') {
          if (existingAggSnap && existingAggSnap.exists()) {
            const aggData = existingAggSnap.data();
            const prevAmount = Math.max(0, Math.round(Number(aggData.totalAmount ?? 0)));
            const prevCount = Math.max(0, Math.round(Number(aggData.invoiceCount ?? 0)));
            tx.set(aggRef, {
              ownerId: uid,
              date: payload.documentDate,
              totalAmount: prevAmount + totalAmount,
              invoiceCount: prevCount + 1,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(aggRef, {
              ownerId: uid,
              date: payload.documentDate,
              totalAmount,
              invoiceCount: 1,
              updatedAt: serverTimestamp(),
            });
          }
        }

        tx.set(docRef, {
          ownerId: uid,
          id: docId,
          type: payload.type,
          status: 'FINAL',
          version: nextVersion,
          letterNumber,
          normalizedLetterNumber,
          letterNumberKey,
          clientName: safeClientName,
          recipientName: safeRecipientName,
          city: safeCity,
          documentDate: payload.documentDate,
          items,
          totalAmount,
          terbilang: safeTerbilang,
          subject: safeSubject,
          selectedBankIds: safeSelectedBankIds,
          includeStamp: Boolean(payload.includeStamp && stampBinary),
          invoiceAdjustments,
          frozenSnapshot,
          pdfSizeBytes: pdfBytes.length,
          pdfChunkCount: pdfChunks.length,
          pdfSha256,
          finalizedAt: serverTimestamp(),
          createdAt: createdAtValue,
          updatedAt: serverTimestamp(),
        });

        if (payload.type === 'INVOICE') {
          const existingFin = existingFinSnap?.exists() ? existingFinSnap.data() : null;
          const nextCostItems =
            payload.internalCostItems !== undefined
              ? sanitizeOptionalCostItems(payload.internalCostItems)
              : sanitizeOptionalCostItems(existingFin?.costItems as CapitalCostItem[] | undefined);
          const nextTotalCost = calculateCostItemsTotal(nextCostItems);
          const nextCostStatus =
            payload.internalCostStatus !== undefined
              ? resolveOptionalCostStatus(payload.internalCostStatus, nextCostItems)
              : resolveOptionalCostStatus(existingFin?.costStatus, nextCostItems);
          const nextInternalNote =
            payload.internalNote !== undefined
              ? String(payload.internalNote).trim().slice(0, 2000)
              : String(existingFin?.internalNote ?? '').trim().slice(0, 2000);

          tx.set(finRef, {
            ownerId: uid,
            invoiceId: docId,
            letterNumber,
            clientName: safeClientName,
            subject: safeSubject,
            documentDate: payload.documentDate,
            documentStatus: 'FINAL',
            revenueAmount: totalAmount,
            costItems: nextCostItems,
            totalCostAmount: nextTotalCost,
            costStatus: nextCostStatus,
            internalNote: nextInternalNote,
            version: existingFin ? (Number(existingFin.version ?? 1) + 1) : 1,
            createdAt: existingFin ? existingFin.createdAt : serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const nowIso = new Date().toISOString();
        finalizedDoc = {
          id: docId,
          accountId: uid,
          type: payload.type,
          status: 'FINAL',
          version: nextVersion,
          letterNumber,
          normalizedLetterNumber,
          clientName: payload.clientName.trim(),
          recipientName: payload.recipientName.trim(),
          city: payload.city.trim(),
          documentDate: payload.documentDate,
          items,
          totalAmount,
          terbilang: payload.terbilang.trim(),
          subject: payload.subject.trim(),
          selectedBankIds: frozenBanks.map((b) => b.id),
          includeStamp: Boolean(payload.includeStamp && stampBinary),
          invoiceAdjustments,
          frozenSnapshot,
          pdfSizeBytes: pdfBytes.length,
          pdfChunkCount: pdfChunks.length,
          pdfSha256,
          finalizedAt: nowIso,
          createdAt: createdAtIso,
          updatedAt: nowIso,
        };
        finalizeStage = 'transaction_commit';
      });

      return finalizedDoc!;
    } catch (err) {
      logFirestoreDiagnosticDev(err, {
        operation: 'finalizeDocument',
        stage: finalizeStage,
        operationType: finalizeIsExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
        primaryPath: docPath,
        pathsTouched: finalizePathsTouched,
        documentSummary: {
          type: payload.type,
          targetStatus: 'FINAL',
          isExistingDoc: finalizeIsExistingDoc,
          nextVersion: finalizeNextVersion,
          itemCount: items.length,
          hasAdjustments: Boolean(invoiceAdjustments),
          discountEnabled: Boolean(invoiceAdjustments?.discount.enabled),
          discountType: invoiceAdjustments?.discount.type ?? null,
          pph21Enabled: Boolean(invoiceAdjustments?.pph21GrossUp.enabled),
          additionalChargesCount: invoiceAdjustments?.additionalCharges.length ?? 0,
          subtotal: itemsSubtotal,
          discountAmount: invoiceAdjustments?.summary.discountAmount ?? 0,
          grossUpAmount: invoiceAdjustments?.summary.grossUpAmount ?? 0,
          additionalChargesTotal: invoiceAdjustments?.summary.additionalChargesTotal ?? 0,
          grandTotal: totalAmount,
          hasInternalCosts: (payload.internalCostItems?.length ?? 0) > 0,
          costItemsCount: payload.internalCostItems?.length ?? 0,
          includeStamp: Boolean(payload.includeStamp && stampBinary),
          pdfSizeBytes: pdfBytes.length,
          pdfChunkCount: pdfChunks.length,
        },
      });
      mapFirestoreFailure(err, OperationType.WRITE, docPath);
    }
  },

  async getFinalizedPdfBinary(id: string): Promise<{ document: NotaryDocument; bytes: Uint8Array }> {
    const uid = requireCurrentUid();
    const document = await this.getDocument(id);
    if (document.status !== 'FINAL') {
      throw new StoreError(400, 'NOT_FINAL', 'PDF permanen hanya tersedia untuk dokumen berstatus Final.');
    }

    const path = `users/${uid}/documents/${id}/pdfChunks`;
    try {
      const q = query(
        collection(db, 'users', uid, 'documents', id, 'pdfChunks'),
        where('ownerId', '==', uid),
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        throw new StoreError(404, 'PDF_MISSING', 'Berkas PDF tersimpan tidak ditemukan di Cloud Firestore.');
      }

      const ordered = snap.docs
        .map((d) => {
          const data = d.data();
          const raw = data.data as Bytes;
          return {
            index: Number(data.index ?? 0),
            bytes: raw.toUint8Array(),
          };
        })
        .sort((a, b) => a.index - b.index);

      const bytes = concatChunks(ordered.map((c) => c.bytes));
      if (document.pdfSha256) {
        const digest = await sha256HexBytes(bytes);
        if (digest !== document.pdfSha256) {
          throw new StoreError(
            500,
            'PDF_INTEGRITY_ERROR',
            'Integritas berkas PDF tersimpan tidak cocok dengan hash SHA-256.',
          );
        }
      }

      return { document, bytes };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.LIST, path);
    }
  },

  // =========================================================================
  // DASHBOARD SUMMARY (Asia/Jakarta, FINAL INVOICE ONLY)
  // =========================================================================

  async getDashboardSummary(now: Date = new Date()): Promise<DashboardSummary> {
    const uid = requireCurrentUid();
    const jakartaToday = getJakartaTodayIso(now);
    const todayRange = getTodayRange(jakartaToday);
    const weekRange = getMondayWeekRange(jakartaToday);
    const monthRange = getCalendarMonthRange(jakartaToday.slice(0, 7));

    const path = `users/${uid}/dailyInvoiceAggregates`;
    try {
      const q = query(
        collection(db, 'users', uid, 'dailyInvoiceAggregates'),
        where('ownerId', '==', uid),
      );
      const snap = await getDocs(q);

      const rows = snap.docs.map((d) => {
        const data = d.data();
        return {
          date: String(data.date ?? d.id),
          totalAmount: Number(data.totalAmount ?? 0),
          invoiceCount: Number(data.invoiceCount ?? 0),
        };
      });

      const sumRange = (startDate: string, endDateExclusive: string) => {
        let totalAmount = 0;
        let invoiceCount = 0;
        for (const row of rows) {
          if (row.date >= startDate && row.date < endDateExclusive) {
            totalAmount += row.totalAmount;
            invoiceCount += row.invoiceCount;
          }
        }
        return { totalAmount, invoiceCount };
      };

      const todayTotals = sumRange(todayRange.startDate, todayRange.endDateExclusive);
      const weekTotals = sumRange(weekRange.startDate, weekRange.endDateExclusive);
      const monthTotals = sumRange(monthRange.startDate, monthRange.endDateExclusive);

      return {
        jakartaToday,
        jakartaDateFormatted: formatIndonesianFullDayDate(jakartaToday),
        today: {
          label: 'Hari Ini',
          ...todayRange,
          ...todayTotals,
        },
        week: {
          label: 'Minggu Ini',
          ...weekRange,
          ...weekTotals,
        },
        month: {
          label: 'Bulan Ini',
          ...monthRange,
          ...monthTotals,
        },
      };
    } catch (err) {
      mapFirestoreFailure(err, OperationType.LIST, path);
    }
  },

  // =========================================================================
  // ARCHIVE SUMMARY & ZIP DOWNLOAD (STORED FINAL PDFs ONLY)
  // =========================================================================

  async listFinalDocumentsForArchive(
    mode: ArchivePeriodMode,
    period: string,
    type: ArchiveTypeFilter,
  ) {
    const jakartaToday = getJakartaTodayIso();
    const safeMode: ArchivePeriodMode = mode === 'weekly' ? 'weekly' : 'monthly';
    const safeType: ArchiveTypeFilter =
      type === 'INVOICE' || type === 'KWITANSI' ? type : 'ALL';

    let periodValue: string;
    let range: ReturnType<typeof getCalendarMonthRange>;
    if (safeMode === 'monthly') {
      periodValue = isValidYearMonth(period) ? period : jakartaToday.slice(0, 7);
      range = getCalendarMonthRange(periodValue);
    } else {
      periodValue = isValidIsoDate(period) ? period : jakartaToday;
      range = getMondayWeekRange(periodValue);
    }

    const queryInfo = {
      mode: safeMode,
      periodValue,
      type: safeType,
      ...range,
      suggestedFilename: buildArchiveFilename(
        safeMode,
        periodValue,
        range.startDate,
        range.endDateInclusive,
        safeType,
      ),
    };

    const allFinal = await this.listDocuments({ status: 'FINAL' });
    const matching = allFinal.filter((doc) => {
      const inRange =
        doc.documentDate >= queryInfo.startDate && doc.documentDate < queryInfo.endDateExclusive;
      if (!inRange) return false;
      if (queryInfo.type === 'ALL') return true;
      return doc.type === queryInfo.type;
    });

    matching.sort((a, b) => {
      const d = a.documentDate.localeCompare(b.documentDate);
      if (d !== 0) return d;
      return a.letterNumber.localeCompare(b.letterNumber, 'id-ID');
    });

    return { queryInfo, documents: matching };
  },

  async getArchiveSummary(
    mode: ArchivePeriodMode,
    period: string,
    type: ArchiveTypeFilter,
  ): Promise<ArchiveSummaryResponse> {
    const { queryInfo, documents } = await this.listFinalDocumentsForArchive(mode, period, type);
    const invoiceCount = documents.filter((d) => d.type === 'INVOICE').length;
    const kwitansiCount = documents.filter((d) => d.type === 'KWITANSI').length;
    const totalFiles = documents.length;

    return {
      mode: queryInfo.mode,
      periodValue: queryInfo.periodValue,
      type: queryInfo.type,
      startDate: queryInfo.startDate,
      endDateExclusive: queryInfo.endDateExclusive,
      endDateInclusive: queryInfo.endDateInclusive,
      rangeDisplay: queryInfo.rangeDisplay,
      totalFiles,
      invoiceCount,
      kwitansiCount,
      suggestedFilename: queryInfo.suggestedFilename,
      emptyReason:
        totalFiles === 0
          ? `Belum ada PDF berstatus Final yang cocok pada periode ${queryInfo.rangeDisplay}.`
          : null,
    };
  },

  async buildArchiveZipBlob(
    mode: ArchivePeriodMode,
    period: string,
    type: ArchiveTypeFilter,
    onProgress?: (bytesReceived: number) => void,
  ): Promise<{ blob: Blob; filename: string }> {
    const { queryInfo, documents } = await this.listFinalDocumentsForArchive(mode, period, type);
    if (documents.length === 0) {
      throw new StoreError(
        404,
        'ARCHIVE_EMPTY',
        `Tidak ada PDF final yang cocok pada periode ${queryInfo.rangeDisplay}.`,
      );
    }

    const entries: Array<{ type: DocumentType; letterNumber: string; bytes: Uint8Array }> = [];
    let fetchedBytes = 0;
    for (const docItem of documents) {
      const { bytes } = await this.getFinalizedPdfBinary(docItem.id);
      entries.push({
        type: docItem.type,
        letterNumber: docItem.letterNumber,
        bytes,
      });
      fetchedBytes += bytes.length;
      onProgress?.(fetchedBytes);
    }

    let zipBytes: Uint8Array;
    try {
      zipBytes = buildArchiveZipBytes(entries);
    } catch (zipErr) {
      throw new StoreError(
        500,
        'ZIP_BUILD_FAILED',
        zipErr instanceof Error ? zipErr.message : 'Gagal menyusun arsip ZIP.',
      );
    }

    onProgress?.(zipBytes.length);
    const filename = queryInfo.suggestedFilename || sanitizePdfFilename('INVOICE', 'Arsip');

    return {
      blob: new Blob([zipBytes as BlobPart], { type: 'application/zip' }),
      filename,
    };
  },

  async buildArchiveZipBlobFromDocuments(
    documents: NotaryDocument[],
    filename: string,
    onProgress?: (bytesReceived: number) => void,
  ): Promise<{ blob: Blob; filename: string }> {
    const finalDocs = documents.filter(
      (d) => d.status === 'FINAL' && (d.type === 'INVOICE' || d.type === 'KWITANSI'),
    );
    if (finalDocs.length === 0) {
      throw new StoreError(
        404,
        'ARCHIVE_EMPTY',
        'Tidak ada PDF berstatus Final yang dipilih untuk diunduh.',
      );
    }

    const entries: Array<{ type: DocumentType; letterNumber: string; bytes: Uint8Array }> = [];
    let fetchedBytes = 0;
    for (const docItem of finalDocs) {
      const { bytes } = await this.getFinalizedPdfBinary(docItem.id);
      entries.push({
        type: docItem.type,
        letterNumber: docItem.letterNumber,
        bytes,
      });
      fetchedBytes += bytes.length;
      onProgress?.(fetchedBytes);
    }

    let zipBytes: Uint8Array;
    try {
      zipBytes = buildArchiveZipBytes(entries);
    } catch (zipErr) {
      throw new StoreError(
        500,
        'ZIP_BUILD_FAILED',
        zipErr instanceof Error ? zipErr.message : 'Gagal menyusun arsip ZIP.',
      );
    }

    onProgress?.(zipBytes.length);
    return {
      blob: new Blob([zipBytes as BlobPart], { type: 'application/zip' }),
      filename: filename || 'Arsip_Invoice-Kwitansi.zip',
    };
  },
};
