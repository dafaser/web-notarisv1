import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getBytes,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import { getJakartaTodayIso, isValidIsoDate } from '../shared/domain';
import {
  buildRegisterScope,
  CATEGORY_BY_ID,
  computeHybridFinalCounts,
  createDefaultMonthlyReportSettings,
  createDefaultMonthlyReportTemplate,
  createEmptyAdjustmentReasons,
  createZeroAdjustments,
  createZeroCounts,
  extractYearMonthFromIso,
  formatReportNumberPattern,
  getMonthlyPeriodBounds,
  normalizeReportNumber,
  sumMonthlyCounts,
  validateActivityQuantity,
} from '../shared/monthlyReportDomain';
import type {
  ActivityDateDefaultMode,
  ActivityEntryType,
  ActivitySourceType,
  ActivityVerificationStatus,
  InvoiceReportClassificationStatus,
  InvoiceReportMeta,
  MonthlyActivityAdjustmentReasons,
  MonthlyActivityAdjustments,
  MonthlyActivityCategoryId,
  MonthlyActivityCounts,
  MonthlyReportAttachment,
  MonthlyReportAuditEventType,
  MonthlyReportAuditLog,
  MonthlyReportFrozenSnapshot,
  MonthlyReportRecipient,
  MonthlyReportRecord,
  MonthlyReportSettings,
  MonthlyReportSubmissionStatus,
  MonthlyReportTemplate,
  NotaryActivityInvoiceLink,
  NotaryActivityRecord,
  NotaryActivityWorkLink,
} from '../shared/monthlyReportTypes';
import type { NotaryDocument, NotaryProfile, StampMetadata } from '../shared/types';
import { sha256HexFromUint8, validateAndInspectImageBytes } from './clientBinary';
import {
  auth,
  checkCloudStorageStatus,
  db,
  handleFirestoreError,
  markCloudStorageUnavailable,
  OperationType,
  storage,
} from './firebase';
import { firestoreStore, StoreError } from './firestoreStore';
import { generateMonthlyReportPdfBytes } from './monthlyReportPdfGenerator';

const CHUNK_SIZE_BYTES = 400 * 1024;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MiB

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function requireUid(): string {
  const user = auth.currentUser;
  if (!user) {
    throw new StoreError(401, 'UNAUTHORIZED', 'Sesi login tidak ditemukan. Silakan masuk kembali.');
  }
  return user.uid;
}

function actorDisplayName(): string {
  const user = auth.currentUser;
  return user?.displayName?.trim() || user?.email?.split('@')[0] || 'Notaris';
}

function createId(prefix: string): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

async function sha256String(input: string): Promise<string> {
  return sha256HexFromUint8(new TextEncoder().encode(input));
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function splitChunks(bytes: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE_BYTES) {
    out.push(bytes.subarray(offset, Math.min(offset + CHUNK_SIZE_BYTES, bytes.length)));
  }
  return out;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

function mapActivityDoc(data: Record<string, unknown>): NotaryActivityRecord {
  return {
    id: String(data.id || ''),
    categoryId: (data.categoryId as MonthlyActivityCategoryId) || 'NOTARIAL_DEED',
    quantity: Number(data.quantity || 0),
    activityDate: String(data.activityDate || getJakartaTodayIso()),
    activityYear: Number(data.activityYear || 2026),
    activityMonth: Number(data.activityMonth || 1),
    registerNumber: String(data.registerNumber || ''),
    registerNumbers: Array.isArray(data.registerNumbers)
      ? data.registerNumbers.map((x) => String(x))
      : [],
    registerScope: String(data.registerScope || ''),
    entryType: (data.entryType as ActivityEntryType) || 'AGGREGATE',
    sourceType: (data.sourceType as ActivitySourceType) || 'MANUAL',
    clientReference: String(data.clientReference || ''),
    description: String(data.description || ''),
    verificationStatus:
      (data.verificationStatus as ActivityVerificationStatus) || 'PENDING_CONFIRMATION',
    verifiedAt: data.verifiedAt ? tsToIso(data.verifiedAt) : null,
    verifiedBy: data.verifiedBy ? String(data.verifiedBy) : null,
    status: (data.status as 'ACTIVE' | 'CANCELLED') || 'ACTIVE',
    version: Number(data.version || 1),
    createdAt: tsToIso(data.createdAt),
    createdBy: String(data.createdBy || ''),
    updatedAt: tsToIso(data.updatedAt),
    updatedBy: String(data.updatedBy || ''),
  };
}

function mapInvoiceLinkDoc(data: Record<string, unknown>): NotaryActivityInvoiceLink {
  return {
    id: String(data.id || ''),
    invoiceId: String(data.invoiceId || ''),
    activityId: String(data.activityId || ''),
    linkedAt: tsToIso(data.linkedAt),
    linkedBy: String(data.linkedBy || ''),
    status: (data.status as 'ACTIVE' | 'CANCELLED') || 'ACTIVE',
  };
}

function mapWorkLinkDoc(data: Record<string, unknown>): NotaryActivityWorkLink {
  return {
    id: String(data.id || ''),
    workId: String(data.workId || ''),
    activityId: String(data.activityId || ''),
    linkedAt: tsToIso(data.linkedAt),
    linkedBy: String(data.linkedBy || ''),
    status: (data.status as 'ACTIVE' | 'CANCELLED') || 'ACTIVE',
  };
}

function mapInvoiceMetaDoc(data: Record<string, unknown>): InvoiceReportMeta {
  return {
    invoiceId: String(data.invoiceId || ''),
    included: Boolean(data.included),
    classificationStatus:
      (data.classificationStatus as InvoiceReportClassificationStatus) || 'UNCLASSIFIED',
    activityDateMode: (data.activityDateMode as ActivityDateDefaultMode) || 'INVOICE_DATE',
    defaultActivityDate: String(data.defaultActivityDate || getJakartaTodayIso()),
    separatePerCategory: Boolean(data.separatePerCategory),
    note: String(data.note || ''),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapRecipientDoc(data: Record<string, unknown>): MonthlyReportRecipient {
  return {
    id: String(data.id || ''),
    recipientName: String(data.recipientName || ''),
    position: String(data.position || ''),
    institution: String(data.institution || ''),
    region: String(data.region || ''),
    address: String(data.address || ''),
    city: String(data.city || ''),
    province: String(data.province || ''),
    postalCode: String(data.postalCode || ''),
    notes: String(data.notes || ''),
    isActive: data.isActive !== false,
    isDefault: Boolean(data.isDefault),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapTemplateDoc(data: Record<string, unknown>, profile?: NotaryProfile): MonthlyReportTemplate {
  const def = createDefaultMonthlyReportTemplate(profile);
  return {
    ...def,
    ...(data as Partial<MonthlyReportTemplate>),
    id: String(data.id || def.id),
    name: String(data.name || def.name),
    description: String(data.description || ''),
    version: Number(data.version || 1),
    isDefault: Boolean(data.isDefault),
    isActive: data.isActive !== false,
    letterheadConfig: {
      ...def.letterheadConfig,
      ...((data.letterheadConfig as Record<string, unknown>) || {}),
    },
    numberingConfig: {
      ...def.numberingConfig,
      ...((data.numberingConfig as Record<string, unknown>) || {}),
    },
    categoryLabels: {
      ...def.categoryLabels,
      ...((data.categoryLabels as Record<string, string>) || {}),
    },
    categoryUnits: {
      ...def.categoryUnits,
      ...((data.categoryUnits as Record<string, string>) || {}),
    },
    signatureConfig: {
      ...def.signatureConfig,
      ...((data.signatureConfig as Record<string, unknown>) || {}),
    },
    stampConfig: {
      ...def.stampConfig,
      ...((data.stampConfig as Record<string, unknown>) || {}),
    },
    footerConfig: {
      ...def.footerConfig,
      ...((data.footerConfig as Record<string, unknown>) || {}),
    },
    pageLayout: {
      ...def.pageLayout,
      ...((data.pageLayout as Record<string, unknown>) || {}),
    },
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapReportDoc(data: Record<string, unknown>, profile?: NotaryProfile): MonthlyReportRecord {
  const defTpl = createDefaultMonthlyReportTemplate(profile);
  const autoCounts = (data.automaticCounts as MonthlyActivityCounts) || createZeroCounts();
  const manCounts = (data.manualCounts as MonthlyActivityCounts) || createZeroCounts();
  const adjCounts = (data.adjustments as MonthlyActivityAdjustments) || createZeroAdjustments();
  const adjReasons =
    (data.adjustmentReasons as MonthlyActivityAdjustmentReasons) || createEmptyAdjustmentReasons();
  const finCounts = (data.finalCounts as MonthlyActivityCounts) || createZeroCounts();

  return {
    id: String(data.id || ''),
    reportNumber: String(data.reportNumber || ''),
    normalizedReportNumber: String(data.normalizedReportNumber || ''),
    reportNumberKey: String(data.reportNumberKey || ''),
    reportMonth: Number(data.reportMonth || 1),
    reportYear: Number(data.reportYear || 2026),
    reportDate: String(data.reportDate || getJakartaTodayIso()),
    city: String(data.city || profile?.city || 'Jakarta'),
    periodStart: String(data.periodStart || ''),
    periodEndExclusive: String(data.periodEndExclusive || ''),
    entryMode: (data.entryMode as MonthlyReportRecord['entryMode']) || 'HYBRID',
    sourceMode: (data.sourceMode as MonthlyReportRecord['sourceMode']) || 'ALL_CONFIRMED',
    templateId: data.templateId ? String(data.templateId) : null,
    templateName: String(data.templateName || defTpl.name),
    templateVersion: Number(data.templateVersion || 1),
    recipientId: data.recipientId ? String(data.recipientId) : null,
    recipientSummary: String(data.recipientSummary || ''),
    recipientSnapshot: (data.recipientSnapshot as MonthlyReportFrozenSnapshot['recipient']) || {
      id: null,
      recipientName: '',
      position: '',
      institution: '',
      region: '',
      address: '',
      city: '',
      province: '',
      postalCode: '',
    },
    letterheadOverride:
      (data.letterheadOverride as MonthlyReportRecord['letterheadOverride']) || null,
    subjectLine1: String(data.subjectLine1 || defTpl.subjectLine1),
    subjectLine2: String(data.subjectLine2 || defTpl.subjectLine2),
    openingSalutation: String(data.openingSalutation || defTpl.openingSalutation),
    openingParagraph: String(data.openingParagraph || defTpl.openingParagraph),
    closingParagraph: String(data.closingParagraph || defTpl.closingParagraph),
    categoryLabels: {
      ...defTpl.categoryLabels,
      ...((data.categoryLabels as Record<string, string>) || {}),
    },
    categoryUnits: {
      ...defTpl.categoryUnits,
      ...((data.categoryUnits as Record<string, string>) || {}),
    },
    categoryOrder:
      Array.isArray(data.categoryOrder) && data.categoryOrder.length === 4
        ? (data.categoryOrder as MonthlyActivityCategoryId[])
        : defTpl.categoryOrder,
    showTotalRow: Boolean(data.showTotalRow),
    totalRowLabel: String(data.totalRowLabel || defTpl.totalRowLabel),
    useAutoTerbilang: data.useAutoTerbilang !== false,
    manualTerbilangOverrides:
      (data.manualTerbilangOverrides as Partial<Record<MonthlyActivityCategoryId, string>>) || {},
    zeroValueFormat: (data.zeroValueFormat as MonthlyReportRecord['zeroValueFormat']) || 'DASH_NIHIL_AKTA',
    customZeroValueText: String(data.customZeroValueText || '-(Nihil) Akta'),
    signatureConfig: {
      ...defTpl.signatureConfig,
      ...((data.signatureConfig as Record<string, unknown>) || {}),
    },
    stampConfig: {
      ...defTpl.stampConfig,
      ...((data.stampConfig as Record<string, unknown>) || {}),
    },
    footerConfig: {
      ...defTpl.footerConfig,
      ...((data.footerConfig as Record<string, unknown>) || {}),
    },
    pageLayout: {
      ...defTpl.pageLayout,
      ...((data.pageLayout as Record<string, unknown>) || {}),
    },
    automaticCounts: autoCounts,
    manualCounts: manCounts,
    adjustments: adjCounts,
    adjustmentReasons: adjReasons,
    finalCounts: finCounts,
    totalCount: Number(data.totalCount ?? sumMonthlyCounts(finCounts)),
    nilConfirmedCategories: Array.isArray(data.nilConfirmedCategories)
      ? (data.nilConfirmedCategories as MonthlyActivityCategoryId[])
      : [],
    registerChecked: Boolean(data.registerChecked),
    calculationSnapshot:
      (data.calculationSnapshot as MonthlyReportRecord['calculationSnapshot']) || null,
    attachmentMode: (data.attachmentMode as MonthlyReportRecord['attachmentMode']) || 'NONE',
    attachmentCount: Number(data.attachmentCount || 0),
    attachmentLabel: String(data.attachmentLabel || '1 (satu) berkas'),
    frozenSnapshot: (data.frozenSnapshot as MonthlyReportFrozenSnapshot | null) || null,
    pdfHash: data.pdfHash ? String(data.pdfHash) : null,
    pdfSize: typeof data.pdfSize === 'number' ? data.pdfSize : null,
    pdfChunkCount: typeof data.pdfChunkCount === 'number' ? data.pdfChunkCount : null,
    status: (data.status as 'DRAFT' | 'FINAL') || 'DRAFT',
    submissionStatus:
      (data.submissionStatus as MonthlyReportSubmissionStatus) || 'BELUM_DIKIRIM',
    revisionNumber: Number(data.revisionNumber || 0),
    previousReportId: data.previousReportId ? String(data.previousReportId) : null,
    revisionReason: String(data.revisionReason || ''),
    isActiveVersion: data.isActiveVersion !== false,
    supersededByReportId: data.supersededByReportId ? String(data.supersededByReportId) : null,
    version: Number(data.version || 1),
    createdAt: tsToIso(data.createdAt),
    createdBy: String(data.createdBy || ''),
    updatedAt: tsToIso(data.updatedAt),
    finalizedAt: data.finalizedAt ? tsToIso(data.finalizedAt) : null,
    submittedAt: data.submittedAt ? tsToIso(data.submittedAt) : null,
    receivedAt: data.receivedAt ? tsToIso(data.receivedAt) : null,
  };
}

function mapAuditLogDoc(data: Record<string, unknown>): MonthlyReportAuditLog {
  return {
    id: String(data.id || ''),
    referenceId: String(data.referenceId || ''),
    eventType: (data.eventType as MonthlyReportAuditEventType) || 'REPORT_UPDATED',
    actorUid: String(data.actorUid || ''),
    actorName: String(data.actorName || ''),
    previousValue: String(data.previousValue || ''),
    newValue: String(data.newValue || ''),
    reason: String(data.reason || ''),
    createdAt: tsToIso(data.createdAt),
  };
}

async function appendAuditEvent(
  uid: string,
  payload: {
    referenceId: string;
    eventType: MonthlyReportAuditEventType;
    previousValue?: string;
    newValue?: string;
    reason?: string;
  },
): Promise<void> {
  const id = createId('mraud');
  const logPath = `users/${uid}/monthlyReportAuditLogs/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'monthlyReportAuditLogs', id), {
      ownerId: uid,
      id,
      referenceId: payload.referenceId.slice(0, 128),
      eventType: payload.eventType,
      actorUid: uid,
      actorName: actorDisplayName().slice(0, 160),
      previousValue: (payload.previousValue || '').slice(0, 500),
      newValue: (payload.newValue || '').slice(0, 500),
      reason: (payload.reason || '').slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }
}

export interface MonthlyReportBundle {
  activities: NotaryActivityRecord[];
  invoiceLinks: NotaryActivityInvoiceLink[];
  workLinks: NotaryActivityWorkLink[];
  invoiceReportMetas: InvoiceReportMeta[];
  reports: MonthlyReportRecord[];
  templates: MonthlyReportTemplate[];
  recipients: MonthlyReportRecipient[];
  settings: MonthlyReportSettings;
  auditLogs: MonthlyReportAuditLog[];
  profile: NotaryProfile;
  documents: NotaryDocument[];
  stamp: StampMetadata | null;
  customStamp: StampMetadata | null;
}

export interface SaveActivityInput {
  id?: string;
  categoryId: MonthlyActivityCategoryId;
  quantity: number;
  activityDate: string;
  registerNumber?: string;
  registerNumbers?: string[];
  entryType?: ActivityEntryType;
  sourceType: ActivitySourceType;
  clientReference?: string;
  description?: string;
  verificationStatus?: ActivityVerificationStatus;
  linkedInvoiceId?: string;
  linkedWorkId?: string;
}

const pendingMonthlyBundleByUid = new Map<string, Promise<MonthlyReportBundle>>();
const pendingRecordedInvoiceIdsByUid = new Map<string, Promise<string[]>>();

export const monthlyReportStore = {
  async getBundle(): Promise<MonthlyReportBundle> {
    const uid = requireUid();
    const existing = pendingMonthlyBundleByUid.get(uid);
    if (existing) return existing;

    const task = (async (): Promise<MonthlyReportBundle> => {
      const [
        settingsBundle,
        documents,
        activitiesSnap,
        invLinksSnap,
        workLinksSnap,
        invMetasSnap,
        reportsSnap,
        templatesSnap,
        recipientsSnap,
        prefSnap,
        auditSnap,
        customStampSnap,
      ] = await Promise.all([
        firestoreStore.getSettingsBundle(),
        firestoreStore.listDocuments(),
        getDocs(
          query(collection(db, 'users', uid, 'notaryActivities'), where('ownerId', '==', uid), limit(1500)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notaryActivities`)),
        getDocs(
          query(collection(db, 'users', uid, 'notaryActivityInvoiceLinks'), where('ownerId', '==', uid), limit(2000)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notaryActivityInvoiceLinks`)),
        getDocs(
          query(collection(db, 'users', uid, 'notaryActivityWorkLinks'), where('ownerId', '==', uid), limit(2000)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notaryActivityWorkLinks`)),
        getDocs(
          query(collection(db, 'users', uid, 'invoiceReportMeta'), where('ownerId', '==', uid), limit(1500)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/invoiceReportMeta`)),
        getDocs(
          query(collection(db, 'users', uid, 'monthlyReports'), where('ownerId', '==', uid), limit(500)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/monthlyReports`)),
        getDocs(
          query(collection(db, 'users', uid, 'monthlyReportTemplates'), where('ownerId', '==', uid), limit(100)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/monthlyReportTemplates`)),
        getDocs(
          query(collection(db, 'users', uid, 'monthlyReportRecipients'), where('ownerId', '==', uid), limit(200)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/monthlyReportRecipients`)),
        getDoc(doc(db, 'users', uid, 'monthlyReportSettings', 'preferences')).catch((err) =>
          handleFirestoreError(err, OperationType.GET, `users/${uid}/monthlyReportSettings/preferences`),
        ),
        getDocs(
          query(collection(db, 'users', uid, 'monthlyReportAuditLogs'), where('ownerId', '==', uid), limit(300)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/monthlyReportAuditLogs`)),
        getDoc(doc(db, 'users', uid, 'monthlyReportStampMeta', 'custom')).catch(() => null),
      ]);

      const profile = settingsBundle.profile;
      const activities = activitiesSnap.docs
        .map((d) => mapActivityDoc(d.data()))
        .sort((a, b) => b.activityDate.localeCompare(a.activityDate) || b.updatedAt.localeCompare(a.updatedAt));

      const invoiceLinks = invLinksSnap.docs.map((d) => mapInvoiceLinkDoc(d.data()));
      const workLinks = workLinksSnap.docs.map((d) => mapWorkLinkDoc(d.data()));
      const invoiceReportMetas = invMetasSnap.docs.map((d) => mapInvoiceMetaDoc(d.data()));
      const reports = reportsSnap.docs
        .map((d) => mapReportDoc(d.data(), profile))
        .sort(
          (a, b) =>
            b.reportYear - a.reportYear ||
            b.reportMonth - a.reportMonth ||
            b.revisionNumber - a.revisionNumber ||
            b.updatedAt.localeCompare(a.updatedAt),
        );

      let templates = templatesSnap.docs.map((d) => mapTemplateDoc(d.data(), profile));
      if (templates.length === 0) {
        templates = [createDefaultMonthlyReportTemplate(profile)];
      }

      const recipients = recipientsSnap.docs
        .map((d) => mapRecipientDoc(d.data()))
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.recipientName.localeCompare(b.recipientName, 'id'));

      const defSettings = createDefaultMonthlyReportSettings();
      const settings: MonthlyReportSettings = prefSnap.exists()
        ? {
            ...defSettings,
            ...(prefSnap.data() as Partial<MonthlyReportSettings>),
            numberingPreferences: {
              ...defSettings.numberingPreferences,
              ...((prefSnap.data().numberingPreferences as Record<string, unknown>) || {}),
            },
            reminderPreferences: {
              ...defSettings.reminderPreferences,
              ...((prefSnap.data().reminderPreferences as Record<string, unknown>) || {}),
            },
            updatedAt: tsToIso(prefSnap.data().updatedAt),
          }
        : defSettings;

      const auditLogs = auditSnap.docs
        .map((d) => mapAuditLogDoc(d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const customStamp: StampMetadata | null =
        customStampSnap && customStampSnap.exists()
          ? {
              mimeType: customStampSnap.data().mimeType as 'image/png' | 'image/jpeg',
              sizeBytes: Number(customStampSnap.data().sizeBytes || 0),
              chunkCount: Number(customStampSnap.data().chunkCount || 0),
              width: Number(customStampSnap.data().width || 0),
              height: Number(customStampSnap.data().height || 0),
              sha256: String(customStampSnap.data().sha256 || ''),
              updatedAt: tsToIso(customStampSnap.data().updatedAt),
            }
          : null;

      return {
        activities,
        invoiceLinks,
        workLinks,
        invoiceReportMetas,
        reports,
        templates,
        recipients,
        settings,
        auditLogs,
        profile,
        documents,
        stamp: settingsBundle.stamp,
        customStamp,
      };
    })();

    pendingMonthlyBundleByUid.set(uid, task);
    try {
      return await task;
    } finally {
      pendingMonthlyBundleByUid.delete(uid);
    }
  },

  async getRecordedInvoiceIds(): Promise<string[]> {
    const uid = requireUid();
    const existing = pendingRecordedInvoiceIdsByUid.get(uid);
    if (existing) return existing;

    const task = (async (): Promise<string[]> => {
      const [activitiesSnap, invLinksSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'users', uid, 'notaryActivities'), where('ownerId', '==', uid), limit(1500)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notaryActivities`)),
        getDocs(
          query(collection(db, 'users', uid, 'notaryActivityInvoiceLinks'), where('ownerId', '==', uid), limit(2000)),
        ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notaryActivityInvoiceLinks`)),
      ]);

      const activeActivityIds = new Set(
        activitiesSnap.docs
          .map((d) => mapActivityDoc(d.data()))
          .filter((a) => a.status !== 'CANCELLED')
          .map((a) => a.id),
      );
      const recorded = new Set<string>();
      for (const d of invLinksSnap.docs) {
        const link = mapInvoiceLinkDoc(d.data());
        if (link.status !== 'CANCELLED' && activeActivityIds.has(link.activityId) && link.invoiceId) {
          recorded.add(link.invoiceId);
        }
      }
      return Array.from(recorded);
    })();

    pendingRecordedInvoiceIdsByUid.set(uid, task);
    try {
      return await task;
    } finally {
      pendingRecordedInvoiceIdsByUid.delete(uid);
    }
  },

  async saveActivity(input: SaveActivityInput): Promise<NotaryActivityRecord> {
    const uid = requireUid();
    const qtyCheck = validateActivityQuantity(input.quantity);
    if (!qtyCheck.valid || qtyCheck.value <= 0) {
      throw new StoreError(400, 'INVALID_QUANTITY', qtyCheck.error || 'Jumlah kegiatan harus lebih dari 0.');
    }
    if (!isValidIsoDate(input.activityDate)) {
      throw new StoreError(400, 'INVALID_DATE', 'Tanggal kegiatan tidak valid.');
    }

    const { year, month } = extractYearMonthFromIso(input.activityDate);
    const registerNumbers = Array.from(
      new Set((input.registerNumbers || []).map((s) => s.trim()).filter(Boolean)),
    ).slice(0, 100);
    const registerNumber = (input.registerNumber || registerNumbers[0] || '').trim().slice(0, 120);
    const entryType: ActivityEntryType =
      input.entryType || (registerNumbers.length === qtyCheck.value && registerNumbers.length > 0 ? 'INDIVIDUAL' : 'AGGREGATE');
    const registerScope = buildRegisterScope(input.categoryId, year);
    const verificationStatus: ActivityVerificationStatus =
      input.verificationStatus ||
      (entryType === 'AGGREGATE' && qtyCheck.value > 1 && registerNumbers.length === 0
        ? 'NEEDS_RECONCILIATION'
        : 'CONFIRMED');

    const isUpdate = Boolean(input.id);
    const id = input.id || createId('act');
    const actRef = doc(db, 'users', uid, 'notaryActivities', id);
    const path = `users/${uid}/notaryActivities/${id}`;

    try {
      const batch = writeBatch(db);
      let existingVersion = 0;
      let prevSummary = '';

      if (isUpdate) {
        const snap = await getDoc(actRef);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Data kegiatan tidak ditemukan.');
        }
        const prev = snap.data();
        existingVersion = Number(prev.version || 1);
        prevSummary = `${prev.categoryId} qty=${prev.quantity} tgl=${prev.activityDate}`;

        batch.update(actRef, {
          categoryId: input.categoryId,
          quantity: qtyCheck.value,
          activityDate: input.activityDate,
          activityYear: year,
          activityMonth: month,
          registerNumber,
          registerNumbers,
          registerScope,
          entryType,
          clientReference: (input.clientReference || '').trim().slice(0, 200),
          description: (input.description || '').trim().slice(0, 600),
          verificationStatus,
          verifiedAt: verificationStatus === 'CONFIRMED' ? serverTimestamp() : null,
          verifiedBy: verificationStatus === 'CONFIRMED' ? uid : null,
          version: existingVersion + 1,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } else {
        batch.set(actRef, {
          ownerId: uid,
          id,
          categoryId: input.categoryId,
          quantity: qtyCheck.value,
          activityDate: input.activityDate,
          activityYear: year,
          activityMonth: month,
          registerNumber,
          registerNumbers,
          registerScope,
          entryType,
          sourceType: input.sourceType,
          clientReference: (input.clientReference || '').trim().slice(0, 200),
          description: (input.description || '').trim().slice(0, 600),
          verificationStatus,
          verifiedAt: verificationStatus === 'CONFIRMED' ? serverTimestamp() : null,
          verifiedBy: verificationStatus === 'CONFIRMED' ? uid : null,
          status: 'ACTIVE',
          version: 1,
          createdAt: serverTimestamp(),
          createdBy: uid,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      if (input.linkedInvoiceId) {
        const linkId = `${id}__${input.linkedInvoiceId}`;
        batch.set(doc(db, 'users', uid, 'notaryActivityInvoiceLinks', linkId), {
          ownerId: uid,
          id: linkId,
          invoiceId: input.linkedInvoiceId,
          activityId: id,
          linkedAt: serverTimestamp(),
          linkedBy: uid,
          status: 'ACTIVE',
        });
      }

      if (input.linkedWorkId) {
        const wLinkId = `${id}__${input.linkedWorkId}`;
        batch.set(doc(db, 'users', uid, 'notaryActivityWorkLinks', wLinkId), {
          ownerId: uid,
          id: wLinkId,
          workId: input.linkedWorkId,
          activityId: id,
          linkedAt: serverTimestamp(),
          linkedBy: uid,
          status: 'ACTIVE',
        });
      }

      await batch.commit();

      await appendAuditEvent(uid, {
        referenceId: id,
        eventType: isUpdate ? 'ACTIVITY_UPDATED' : 'ACTIVITY_CREATED',
        previousValue: prevSummary,
        newValue: `${CATEGORY_BY_ID[input.categoryId].shortName} (${qtyCheck.value}) · ${input.activityDate}`,
        reason: input.description || '',
      });

      const savedSnap = await getDoc(actRef);
      return mapActivityDoc(savedSnap.data() || {});
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  },

  async confirmActivity(activityId: string): Promise<void> {
    const uid = requireUid();
    const ref = doc(db, 'users', uid, 'notaryActivities', activityId);
    const path = `users/${uid}/notaryActivities/${activityId}`;
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Kegiatan tidak ditemukan.');
      const prev = snap.data();
      await updateDoc(ref, {
        verificationStatus: 'CONFIRMED',
        verifiedAt: serverTimestamp(),
        verifiedBy: uid,
        version: Number(prev.version || 1) + 1,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
      await appendAuditEvent(uid, {
        referenceId: activityId,
        eventType: 'ACTIVITY_CONFIRMED',
        previousValue: String(prev.verificationStatus || ''),
        newValue: 'CONFIRMED',
        reason: 'Dikonfirmasi pengguna untuk perhitungan laporan bulanan.',
      });
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  },

  async cancelActivity(activityId: string, reason = ''): Promise<void> {
    const uid = requireUid();
    const ref = doc(db, 'users', uid, 'notaryActivities', activityId);
    const path = `users/${uid}/notaryActivities/${activityId}`;
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Kegiatan tidak ditemukan.');
      const prev = snap.data();
      await updateDoc(ref, {
        status: 'CANCELLED',
        version: Number(prev.version || 1) + 1,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
      await appendAuditEvent(uid, {
        referenceId: activityId,
        eventType: 'ACTIVITY_CANCELLED',
        previousValue: 'ACTIVE',
        newValue: 'CANCELLED',
        reason: reason || 'Dibatalkan oleh pengguna (soft cancel).',
      });
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  },

  async linkActivityToInvoice(activityId: string, invoiceId: string): Promise<NotaryActivityInvoiceLink> {
    const uid = requireUid();
    const linkId = `${activityId}__${invoiceId}`;
    const ref = doc(db, 'users', uid, 'notaryActivityInvoiceLinks', linkId);
    try {
      await setDoc(ref, {
        ownerId: uid,
        id: linkId,
        invoiceId,
        activityId,
        linkedAt: serverTimestamp(),
        linkedBy: uid,
        status: 'ACTIVE',
      });
      await appendAuditEvent(uid, {
        referenceId: activityId,
        eventType: 'INVOICE_LINKED',
        newValue: `Invoice ${invoiceId}`,
      });
      return {
        id: linkId,
        invoiceId,
        activityId,
        linkedAt: new Date().toISOString(),
        linkedBy: uid,
        status: 'ACTIVE',
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/notaryActivityInvoiceLinks/${linkId}`);
    }
  },

  async unlinkActivityFromInvoice(activityId: string, invoiceId: string): Promise<void> {
    const uid = requireUid();
    const linkId = `${activityId}__${invoiceId}`;
    const ref = doc(db, 'users', uid, 'notaryActivityInvoiceLinks', linkId);
    try {
      await updateDoc(ref, { status: 'CANCELLED' });
      await appendAuditEvent(uid, {
        referenceId: activityId,
        eventType: 'INVOICE_UNLINKED',
        previousValue: `Invoice ${invoiceId}`,
        newValue: 'CANCELLED',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notaryActivityInvoiceLinks/${linkId}`);
    }
  },

  async linkActivityToWork(activityId: string, workId: string): Promise<NotaryActivityWorkLink> {
    const uid = requireUid();
    const linkId = `${activityId}__${workId}`;
    const ref = doc(db, 'users', uid, 'notaryActivityWorkLinks', linkId);
    try {
      await setDoc(ref, {
        ownerId: uid,
        id: linkId,
        workId,
        activityId,
        linkedAt: serverTimestamp(),
        linkedBy: uid,
        status: 'ACTIVE',
      });
      await appendAuditEvent(uid, {
        referenceId: activityId,
        eventType: 'ACTIVITY_UPDATED',
        newValue: `Terhubung ke Pekerjaan ${workId}`,
      });
      return {
        id: linkId,
        workId,
        activityId,
        linkedAt: new Date().toISOString(),
        linkedBy: uid,
        status: 'ACTIVE',
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/notaryActivityWorkLinks/${linkId}`);
    }
  },

  async unlinkActivityFromWork(activityId: string, workId: string): Promise<void> {
    const uid = requireUid();
    const linkId = `${activityId}__${workId}`;
    const ref = doc(db, 'users', uid, 'notaryActivityWorkLinks', linkId);
    try {
      await updateDoc(ref, { status: 'CANCELLED' });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notaryActivityWorkLinks/${linkId}`);
    }
  },

  /**
   * Saves the Invoice's "Pencatatan Laporan Bulanan" section WITHOUT touching the Invoice document or PDF!
   * Supports both recording new activities per category AND linking existing activity IDs (preventing double counting).
   */
  async saveInvoiceActivityRecording(input: {
    invoiceId: string;
    clientName: string;
    included: boolean;
    classificationStatus: InvoiceReportClassificationStatus;
    activityDateMode: ActivityDateDefaultMode;
    defaultActivityDate: string;
    separatePerCategory: boolean;
    note: string;
    entries: Array<{
      existingActivityId?: string;
      categoryId: MonthlyActivityCategoryId;
      quantity: number;
      activityDate: string;
      registerNumber: string;
      registerNumbers: string[];
      description: string;
      verificationStatus: ActivityVerificationStatus;
    }>;
    linkedExistingActivityIds: string[];
    workId?: string | null;
  }): Promise<void> {
    const uid = requireUid();
    const metaRef = doc(db, 'users', uid, 'invoiceReportMeta', input.invoiceId);

    try {
      // Load currently active links for this invoice so we can cleanly cancel unlinked ones
      const existingLinksSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'notaryActivityInvoiceLinks'),
          where('ownerId', '==', uid),
          where('invoiceId', '==', input.invoiceId),
        ),
      );

      const batch = writeBatch(db);
      batch.set(metaRef, {
        ownerId: uid,
        invoiceId: input.invoiceId,
        included: input.included,
        classificationStatus: input.included ? input.classificationStatus : 'NOT_INCLUDED',
        activityDateMode: input.activityDateMode,
        defaultActivityDate: isValidIsoDate(input.defaultActivityDate)
          ? input.defaultActivityDate
          : getJakartaTodayIso(),
        separatePerCategory: input.separatePerCategory,
        note: input.note.trim().slice(0, 600),
        updatedAt: serverTimestamp(),
      });

      const keptLinkIds = new Set<string>();

      if (input.included) {
        // 1. Link explicitly selected existing activities (no new activity record created -> zero double counting!)
        for (const existingActId of input.linkedExistingActivityIds) {
          const linkId = `${existingActId}__${input.invoiceId}`;
          keptLinkIds.add(linkId);
          batch.set(doc(db, 'users', uid, 'notaryActivityInvoiceLinks', linkId), {
            ownerId: uid,
            id: linkId,
            invoiceId: input.invoiceId,
            activityId: existingActId,
            linkedAt: serverTimestamp(),
            linkedBy: uid,
            status: 'ACTIVE',
          });
        }

        // 2. Create or update per-category activity records
        for (const entry of input.entries) {
          const qtyCheck = validateActivityQuantity(entry.quantity);
          if (!qtyCheck.valid || qtyCheck.value <= 0) continue;

          const safeDate = isValidIsoDate(entry.activityDate)
            ? entry.activityDate
            : input.defaultActivityDate;
          const { year, month } = extractYearMonthFromIso(safeDate);
          const regNums = Array.from(
            new Set(entry.registerNumbers.map((s) => s.trim()).filter(Boolean)),
          ).slice(0, 100);
          const regNum = (entry.registerNumber || regNums[0] || '').trim().slice(0, 120);
          const entryType: ActivityEntryType =
            regNums.length === qtyCheck.value && regNums.length > 0 ? 'INDIVIDUAL' : 'AGGREGATE';
          const actId = entry.existingActivityId || createId('act');
          const actRef = doc(db, 'users', uid, 'notaryActivities', actId);

          if (entry.existingActivityId) {
            const existingSnap = await getDoc(actRef);
            if (existingSnap.exists()) {
              const prev = existingSnap.data();
              batch.update(actRef, {
                categoryId: entry.categoryId,
                quantity: qtyCheck.value,
                activityDate: safeDate,
                activityYear: year,
                activityMonth: month,
                registerNumber: regNum,
                registerNumbers: regNums,
                registerScope: buildRegisterScope(entry.categoryId, year),
                entryType,
                clientReference: input.clientName.trim().slice(0, 200),
                description: entry.description.trim().slice(0, 600),
                verificationStatus: entry.verificationStatus,
                verifiedAt: entry.verificationStatus === 'CONFIRMED' ? serverTimestamp() : null,
                verifiedBy: entry.verificationStatus === 'CONFIRMED' ? uid : null,
                status: 'ACTIVE',
                version: Number(prev.version || 1) + 1,
                updatedAt: serverTimestamp(),
                updatedBy: uid,
              });
            }
          } else {
            batch.set(actRef, {
              ownerId: uid,
              id: actId,
              categoryId: entry.categoryId,
              quantity: qtyCheck.value,
              activityDate: safeDate,
              activityYear: year,
              activityMonth: month,
              registerNumber: regNum,
              registerNumbers: regNums,
              registerScope: buildRegisterScope(entry.categoryId, year),
              entryType,
              sourceType: 'INVOICE',
              clientReference: input.clientName.trim().slice(0, 200),
              description: entry.description.trim().slice(0, 600),
              verificationStatus: entry.verificationStatus,
              verifiedAt: entry.verificationStatus === 'CONFIRMED' ? serverTimestamp() : null,
              verifiedBy: entry.verificationStatus === 'CONFIRMED' ? uid : null,
              status: 'ACTIVE',
              version: 1,
              createdAt: serverTimestamp(),
              createdBy: uid,
              updatedAt: serverTimestamp(),
              updatedBy: uid,
            });
          }

          const linkId = `${actId}__${input.invoiceId}`;
          keptLinkIds.add(linkId);
          batch.set(doc(db, 'users', uid, 'notaryActivityInvoiceLinks', linkId), {
            ownerId: uid,
            id: linkId,
            invoiceId: input.invoiceId,
            activityId: actId,
            linkedAt: serverTimestamp(),
            linkedBy: uid,
            status: 'ACTIVE',
          });

          if (input.workId) {
            const wLinkId = `${actId}__${input.workId}`;
            batch.set(doc(db, 'users', uid, 'notaryActivityWorkLinks', wLinkId), {
              ownerId: uid,
              id: wLinkId,
              workId: input.workId,
              activityId: actId,
              linkedAt: serverTimestamp(),
              linkedBy: uid,
              status: 'ACTIVE',
            });
          }
        }
      }

      // Soft-cancel links that were removed from this invoice
      for (const linkDoc of existingLinksSnap.docs) {
        if (!keptLinkIds.has(linkDoc.id) && linkDoc.data().status === 'ACTIVE') {
          batch.update(linkDoc.ref, { status: 'CANCELLED' });
        }
      }

      await batch.commit();
      await appendAuditEvent(uid, {
        referenceId: input.invoiceId,
        eventType: 'INVOICE_LINKED',
        newValue: input.included
          ? `${keptLinkIds.size} kegiatan terhubung`
          : 'Tidak termasuk laporan bulanan',
        reason: input.note,
      });
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/invoiceReportMeta/${input.invoiceId}`);
    }
  },

  async saveRecipient(
    input: Omit<MonthlyReportRecipient, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<MonthlyReportRecipient> {
    const uid = requireUid();
    const isUpdate = Boolean(input.id);
    const id = input.id || createId('mrec');
    const ref = doc(db, 'users', uid, 'monthlyReportRecipients', id);

    try {
      const batch = writeBatch(db);
      if (input.isDefault) {
        const allSnap = await getDocs(
          query(collection(db, 'users', uid, 'monthlyReportRecipients'), where('ownerId', '==', uid)),
        );
        for (const d of allSnap.docs) {
          if (d.id !== id && d.data().isDefault) {
            batch.update(d.ref, { isDefault: false, updatedAt: serverTimestamp() });
          }
        }
      }

      const payload = {
        ownerId: uid,
        id,
        recipientName: input.recipientName.trim().slice(0, 180),
        position: input.position.trim().slice(0, 120),
        institution: input.institution.trim().slice(0, 180),
        region: input.region.trim().slice(0, 120),
        address: input.address.trim().slice(0, 400),
        city: input.city.trim().slice(0, 100),
        province: input.province.trim().slice(0, 100),
        postalCode: input.postalCode.trim().slice(0, 20),
        notes: input.notes.trim().slice(0, 400),
        isActive: input.isActive !== false,
        isDefault: Boolean(input.isDefault),
        updatedAt: serverTimestamp(),
      };

      if (isUpdate) {
        batch.update(ref, payload);
      } else {
        batch.set(ref, { ...payload, createdAt: serverTimestamp() });
      }
      await batch.commit();
      const saved = await getDoc(ref);
      return mapRecipientDoc(saved.data() || {});
    } catch (err) {
      handleFirestoreError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/monthlyReportRecipients/${id}`);
    }
  },

  async deleteRecipient(recipientId: string): Promise<void> {
    const uid = requireUid();
    try {
      await deleteDoc(doc(db, 'users', uid, 'monthlyReportRecipients', recipientId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/monthlyReportRecipients/${recipientId}`);
    }
  },

  async saveTemplate(
    input: Omit<MonthlyReportTemplate, 'createdAt' | 'updatedAt'> & { isNew?: boolean },
  ): Promise<MonthlyReportTemplate> {
    const uid = requireUid();
    const id = input.isNew ? createId('mtpl') : input.id || createId('mtpl');
    const ref = doc(db, 'users', uid, 'monthlyReportTemplates', id);

    try {
      const existingSnap = await getDoc(ref);
      const isUpdate = existingSnap.exists();
      const prevVersion = isUpdate ? Number(existingSnap.data().version || 1) : 0;

      const batch = writeBatch(db);
      if (input.isDefault) {
        const allSnap = await getDocs(
          query(collection(db, 'users', uid, 'monthlyReportTemplates'), where('ownerId', '==', uid)),
        );
        for (const d of allSnap.docs) {
          if (d.id !== id && d.data().isDefault) {
            batch.update(d.ref, { isDefault: false, updatedAt: serverTimestamp() });
          }
        }
      }

      const dataObj = {
        ownerId: uid,
        id,
        name: input.name.trim().slice(0, 120) || 'Template Laporan Bulanan',
        description: input.description.trim().slice(0, 300),
        version: isUpdate ? prevVersion + 1 : 1,
        isDefault: Boolean(input.isDefault),
        isActive: input.isActive !== false,
        letterheadConfig: input.letterheadConfig,
        defaultRecipientId: input.defaultRecipientId || null,
        numberingConfig: input.numberingConfig,
        defaultAttachmentLabel: input.defaultAttachmentLabel.trim().slice(0, 120),
        subjectLine1: input.subjectLine1.trim().slice(0, 200),
        subjectLine2: input.subjectLine2.trim().slice(0, 200),
        openingSalutation: input.openingSalutation.trim().slice(0, 120),
        openingParagraph: input.openingParagraph.slice(0, 3000),
        categoryLabels: input.categoryLabels,
        categoryUnits: input.categoryUnits,
        categoryOrder: input.categoryOrder,
        showTotalRow: Boolean(input.showTotalRow),
        totalRowLabel: input.totalRowLabel.trim().slice(0, 120),
        useAutoTerbilang: input.useAutoTerbilang !== false,
        zeroValueFormat: input.zeroValueFormat,
        customZeroValueText: input.customZeroValueText.trim().slice(0, 80),
        closingParagraph: input.closingParagraph.slice(0, 3000),
        signatureConfig: input.signatureConfig,
        stampConfig: input.stampConfig,
        footerConfig: input.footerConfig,
        pageLayout: input.pageLayout,
        updatedAt: serverTimestamp(),
      };

      if (isUpdate) {
        batch.update(ref, dataObj);
      } else {
        batch.set(ref, { ...dataObj, createdAt: serverTimestamp() });
      }
      await batch.commit();

      await appendAuditEvent(uid, {
        referenceId: id,
        eventType: 'TEMPLATE_UPDATED',
        newValue: `${dataObj.name} (v${dataObj.version})`,
      });

      const saved = await getDoc(ref);
      return mapTemplateDoc(saved.data() || {});
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/monthlyReportTemplates/${id}`);
    }
  },

  async deleteTemplate(templateId: string): Promise<void> {
    const uid = requireUid();
    try {
      await deleteDoc(doc(db, 'users', uid, 'monthlyReportTemplates', templateId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/monthlyReportTemplates/${templateId}`);
    }
  },

  async saveSettings(settings: Omit<MonthlyReportSettings, 'updatedAt'>): Promise<MonthlyReportSettings> {
    const uid = requireUid();
    const ref = doc(db, 'users', uid, 'monthlyReportSettings', 'preferences');
    try {
      const payload = {
        ownerId: uid,
        defaultTemplateId: settings.defaultTemplateId || null,
        defaultRecipientId: settings.defaultRecipientId || null,
        defaultEntryMode: settings.defaultEntryMode,
        defaultSourceMode: settings.defaultSourceMode,
        defaultActivityDateMode: settings.defaultActivityDateMode,
        defaultReportPeriod: settings.defaultReportPeriod,
        enableInvoiceActivityByDefault: Boolean(settings.enableInvoiceActivityByDefault),
        requireActivityConfirmation: Boolean(settings.requireActivityConfirmation),
        defaultZeroValueFormat: settings.defaultZeroValueFormat,
        numberingPreferences: settings.numberingPreferences,
        reminderPreferences: settings.reminderPreferences,
        timezone: settings.timezone || 'Asia/Jakarta',
        schemaVersion: 1,
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return { ...settings, updatedAt: new Date().toISOString() };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/monthlyReportSettings/preferences`);
    }
  },

  async generateNextReportNumber(
    month: number,
    year: number,
    config: MonthlyReportSettings['numberingPreferences'],
  ): Promise<string> {
    const uid = requireUid();
    const counterId =
      config.resetCycle === 'MONTHLY'
        ? `MR_${year}_${String(month).padStart(2, '0')}`
        : `MR_${year}`;
    const counterRef = doc(db, 'users', uid, 'monthlyReportCounters', counterId);
    try {
      const nextSeq = await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const current = snap.exists() ? Number(snap.data().lastSequence || 0) : 0;
        const next = current + 1;
        tx.set(counterRef, {
          ownerId: uid,
          id: counterId,
          year,
          month: config.resetCycle === 'MONTHLY' ? month : 0,
          lastSequence: next,
          updatedAt: serverTimestamp(),
        });
        return next;
      });
      return formatReportNumberPattern({
        pattern: config.pattern,
        sequence: nextSeq,
        month,
        year,
        officeCode: config.officeCode,
        padding: config.sequencePadding,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/monthlyReportCounters/${counterId}`);
    }
  },

  async saveDraft(
    draft: Partial<MonthlyReportRecord> & {
      reportMonth: number;
      reportYear: number;
      reportDate: string;
    },
  ): Promise<MonthlyReportRecord> {
    const uid = requireUid();
    const id = draft.id || createId('mrep');
    const ref = doc(db, 'users', uid, 'monthlyReports', id);
    const { periodStart, periodEndExclusive } = getMonthlyPeriodBounds(
      draft.reportYear,
      draft.reportMonth,
    );

    const autoCounts = draft.automaticCounts || createZeroCounts();
    const manCounts = draft.manualCounts || createZeroCounts();
    const adjCounts = draft.adjustments || createZeroAdjustments();
    const entryMode = draft.entryMode || 'HYBRID';

    const finalCounts =
      entryMode === 'MANUAL'
        ? manCounts
        : entryMode === 'AUTOMATIC'
          ? autoCounts
          : computeHybridFinalCounts(autoCounts, adjCounts).finalCounts;

    const normalized = normalizeReportNumber(draft.reportNumber || '');
    const numberKey = normalized ? await sha256String(normalized) : '';

    let isUpdate = false;
    try {
      const existingSnap = await getDoc(ref);
      const existingData = existingSnap.exists() ? existingSnap.data() : undefined;
      isUpdate = Boolean(existingData);
      if (existingData?.status === 'FINAL') {
        throw new StoreError(
          409,
          'REPORT_IMMUTABLE',
          'Laporan berstatus FINAL tidak dapat diubah langsung. Gunakan fitur Buat Revisi Laporan.',
        );
      }

      const prevVersion = existingData ? Number(existingData.version || 1) : 0;

      const payload = {
        ownerId: uid,
        id,
        reportNumber: (draft.reportNumber || '').trim().slice(0, 100),
        normalizedReportNumber: normalized.slice(0, 100),
        reportNumberKey: numberKey,
        reportMonth: draft.reportMonth,
        reportYear: draft.reportYear,
        reportDate: isValidIsoDate(draft.reportDate) ? draft.reportDate : getJakartaTodayIso(),
        city: (draft.city || 'Jakarta').trim().slice(0, 80),
        periodStart,
        periodEndExclusive,
        entryMode,
        sourceMode: draft.sourceMode || 'ALL_CONFIRMED',
        templateId: draft.templateId || null,
        templateName: (draft.templateName || 'Template Standar').slice(0, 120),
        templateVersion: Number(draft.templateVersion || 1),
        recipientId: draft.recipientId || null,
        recipientSummary: (draft.recipientSummary || '').slice(0, 240),
        recipientSnapshot: draft.recipientSnapshot || {
          id: null,
          recipientName: '',
          position: '',
          institution: '',
          region: '',
          address: '',
          city: '',
          province: '',
          postalCode: '',
        },
        letterheadOverride: draft.letterheadOverride || null,
        subjectLine1: (draft.subjectLine1 || 'Laporan Bulanan Notaris').slice(0, 200),
        subjectLine2: (draft.subjectLine2 || '(Bulan {monthName} {year})').slice(0, 200),
        openingSalutation: (draft.openingSalutation || 'Dengan hormat,').slice(0, 120),
        openingParagraph: (draft.openingParagraph || '').slice(0, 3000),
        closingParagraph: (draft.closingParagraph || '').slice(0, 3000),
        categoryLabels: draft.categoryLabels || createDefaultMonthlyReportTemplate().categoryLabels,
        categoryUnits: draft.categoryUnits || createDefaultMonthlyReportTemplate().categoryUnits,
        categoryOrder: draft.categoryOrder || ['NOTARIAL_DEED', 'LEGALIZATION', 'WAARMERKING', 'PROTEST'],
        showTotalRow: Boolean(draft.showTotalRow),
        totalRowLabel: (draft.totalRowLabel || 'Total Seluruh Kegiatan').slice(0, 120),
        useAutoTerbilang: draft.useAutoTerbilang !== false,
        manualTerbilangOverrides: draft.manualTerbilangOverrides || {},
        zeroValueFormat: draft.zeroValueFormat || 'DASH_NIHIL_AKTA',
        customZeroValueText: (draft.customZeroValueText || '-(Nihil) Akta').slice(0, 80),
        signatureConfig: draft.signatureConfig || createDefaultMonthlyReportTemplate().signatureConfig,
        stampConfig: draft.stampConfig || createDefaultMonthlyReportTemplate().stampConfig,
        footerConfig: draft.footerConfig || createDefaultMonthlyReportTemplate().footerConfig,
        pageLayout: draft.pageLayout || createDefaultMonthlyReportTemplate().pageLayout,
        automaticCounts: autoCounts,
        manualCounts: manCounts,
        adjustments: adjCounts,
        adjustmentReasons: draft.adjustmentReasons || createEmptyAdjustmentReasons(),
        finalCounts,
        totalCount: sumMonthlyCounts(finalCounts),
        nilConfirmedCategories: draft.nilConfirmedCategories || [],
        registerChecked: Boolean(draft.registerChecked),
        calculationSnapshot: draft.calculationSnapshot || null,
        attachmentMode: draft.attachmentMode || 'NONE',
        attachmentCount: Math.max(0, Math.trunc(draft.attachmentCount || 0)),
        attachmentLabel: (draft.attachmentLabel || '1 (satu) berkas').slice(0, 120),
        frozenSnapshot: null,
        pdfHash: null,
        pdfSize: null,
        pdfChunkCount: null,
        status: 'DRAFT',
        submissionStatus: 'BELUM_DIKIRIM',
        revisionNumber: Number(draft.revisionNumber || 0),
        previousReportId: draft.previousReportId || null,
        revisionReason: (draft.revisionReason || '').slice(0, 500),
        isActiveVersion: true,
        supersededByReportId: null,
        version: isUpdate ? prevVersion + 1 : 1,
        createdBy: existingData ? String(existingData.createdBy || uid) : uid,
        updatedAt: serverTimestamp(),
        finalizedAt: null,
        submittedAt: null,
        receivedAt: null,
      };

      if (isUpdate) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }

      await appendAuditEvent(uid, {
        referenceId: id,
        eventType: isUpdate ? 'REPORT_UPDATED' : 'REPORT_CREATED',
        newValue: `Draft ${draft.reportMonth}/${draft.reportYear} (${entryMode})`,
      });

      const saved = await getDoc(ref);
      return mapReportDoc(saved.data() || {});
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/monthlyReports/${id}`);
    }
  },

  async deleteDraft(reportId: string): Promise<void> {
    const uid = requireUid();
    const ref = doc(db, 'users', uid, 'monthlyReports', reportId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      if (snap.data().status === 'FINAL') {
        throw new StoreError(409, 'REPORT_IMMUTABLE', 'Laporan FINAL tidak dapat dihapus.');
      }
      await deleteDoc(ref);
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/monthlyReports/${reportId}`);
    }
  },

  /**
   * Idempotent finalization by reportId:
   * 1. Generates formal A4 PDF bytes & SHA-256 hash.
   * 2. Locks unique reportNumber atomically via monthlyReportNumberLocks/{numberKey}.
   * 3. Writes PDF chunks 0000.. and locks document status to FINAL with frozenSnapshot.
   * 4. Marks previous active FINAL version of the same period as superseded (metadata only, PDF untouched).
   */
  async finalizeReport(opts: {
    draft: MonthlyReportRecord;
    profile: NotaryProfile;
    recapActivities?: NotaryActivityRecord[];
    attachmentsMeta?: Array<{ id: string; displayName: string; fileName: string; fileSize: number }>;
  }): Promise<MonthlyReportRecord> {
    const uid = requireUid();
    const draft = opts.draft;

    if (!draft.reportNumber.trim()) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nomor Surat wajib diisi sebelum finalisasi.');
    }
    if (!draft.registerChecked) {
      throw new StoreError(
        400,
        'VALIDATION_ERROR',
        'Centang konfirmasi pemeriksaan kesesuaian dengan register kantor sebelum finalisasi.',
      );
    }

    // Ensure draft exists first
    const savedDraft = draft.id ? await this.saveDraft(draft) : await this.saveDraft(draft);
    const reportId = savedDraft.id;
    const reportRef = doc(db, 'users', uid, 'monthlyReports', reportId);

    // Idempotency guard: if already FINAL, return existing record cleanly
    const currentSnap = await getDoc(reportRef);
    if (currentSnap.exists() && currentSnap.data().status === 'FINAL') {
      return mapReportDoc(currentSnap.data(), opts.profile);
    }

    // Load stamp bytes if stamp mode enabled
    let stampBytes: Uint8Array | null = null;
    let stampDims: { width: number; height: number } | null = null;
    let stampSha256: string | null = null;

    if (savedDraft.stampConfig.mode === 'EXISTING_OFFICE_STAMP') {
      const fetched = await firestoreStore.getStampBinary(uid);
      if (fetched) {
        stampBytes = fetched.bytes;
        stampDims = { width: fetched.metadata.width, height: fetched.metadata.height };
        stampSha256 = fetched.metadata.sha256;
      }
    } else if (savedDraft.stampConfig.mode === 'CUSTOM_REPORT_STAMP') {
      const customFetched = await this.fetchCustomReportStampBytes();
      if (customFetched) {
        stampBytes = customFetched.bytes;
        stampDims = customFetched.dimensions;
        stampSha256 = customFetched.sha256;
      }
    }

    const letterhead =
      savedDraft.letterheadOverride ||
      createDefaultMonthlyReportTemplate(opts.profile).letterheadConfig;

    const pdfBytes = await generateMonthlyReportPdfBytes({
      profile: opts.profile,
      letterhead,
      reportNumber: savedDraft.reportNumber,
      reportMonth: savedDraft.reportMonth,
      reportYear: savedDraft.reportYear,
      reportDate: savedDraft.reportDate,
      city: savedDraft.city,
      attachmentCount: savedDraft.attachmentCount,
      attachmentLabel: savedDraft.attachmentLabel,
      subjectLine1: savedDraft.subjectLine1,
      subjectLine2: savedDraft.subjectLine2,
      recipient: savedDraft.recipientSnapshot,
      openingSalutation: savedDraft.openingSalutation,
      openingParagraph: savedDraft.openingParagraph,
      counts: savedDraft.finalCounts,
      categoryLabels: savedDraft.categoryLabels,
      categoryUnits: savedDraft.categoryUnits,
      categoryOrder: savedDraft.categoryOrder,
      showTotalRow: savedDraft.showTotalRow,
      totalRowLabel: savedDraft.totalRowLabel,
      useAutoTerbilang: savedDraft.useAutoTerbilang,
      manualTerbilangOverrides: savedDraft.manualTerbilangOverrides,
      zeroValueFormat: savedDraft.zeroValueFormat,
      customZeroValueText: savedDraft.customZeroValueText,
      closingParagraph: savedDraft.closingParagraph,
      signatureConfig: savedDraft.signatureConfig,
      stampConfig: savedDraft.stampConfig,
      footerConfig: savedDraft.footerConfig,
      pageLayout: savedDraft.pageLayout,
      stampBytes,
      stampDimensions: stampDims,
      recapActivities: opts.recapActivities,
      includeActivityRecapPage: savedDraft.attachmentMode === 'ACTIVITY_RECAP',
    });

    const pdfHash = await sha256HexFromUint8(pdfBytes);
    const chunks = splitChunks(pdfBytes);
    const normalized = normalizeReportNumber(savedDraft.reportNumber);
    const numberKey = await sha256String(normalized);
    const lockRef = doc(db, 'users', uid, 'monthlyReportNumberLocks', numberKey);

    const frozenSnapshot: MonthlyReportFrozenSnapshot = {
      reportNumber: savedDraft.reportNumber,
      reportMonth: savedDraft.reportMonth,
      reportYear: savedDraft.reportYear,
      reportDate: savedDraft.reportDate,
      city: savedDraft.city,
      attachmentCount: savedDraft.attachmentCount,
      attachmentLabel: savedDraft.attachmentLabel,
      subjectLine1: savedDraft.subjectLine1,
      subjectLine2: savedDraft.subjectLine2,
      openingSalutation: savedDraft.openingSalutation,
      openingParagraph: savedDraft.openingParagraph,
      closingParagraph: savedDraft.closingParagraph,
      entryMode: savedDraft.entryMode,
      sourceMode: savedDraft.sourceMode,
      automaticCounts: savedDraft.automaticCounts,
      manualCounts: savedDraft.manualCounts,
      adjustments: savedDraft.adjustments,
      adjustmentReasons: savedDraft.adjustmentReasons,
      finalCounts: savedDraft.finalCounts,
      manualTerbilangOverrides: savedDraft.manualTerbilangOverrides,
      totalCount: savedDraft.totalCount,
      nilConfirmedCategories: savedDraft.nilConfirmedCategories,
      letterhead,
      recipient: savedDraft.recipientSnapshot,
      categoryLabels: savedDraft.categoryLabels,
      categoryUnits: savedDraft.categoryUnits,
      categoryOrder: savedDraft.categoryOrder,
      showTotalRow: savedDraft.showTotalRow,
      totalRowLabel: savedDraft.totalRowLabel,
      useAutoTerbilang: savedDraft.useAutoTerbilang,
      zeroValueFormat: savedDraft.zeroValueFormat,
      customZeroValueText: savedDraft.customZeroValueText,
      signatureConfig: savedDraft.signatureConfig,
      stampConfig: savedDraft.stampConfig,
      footerConfig: savedDraft.footerConfig,
      pageLayout: savedDraft.pageLayout,
      templateId: savedDraft.templateId,
      templateName: savedDraft.templateName,
      templateVersion: savedDraft.templateVersion,
      hasStamp: Boolean(stampBytes && stampBytes.length > 0),
      stampSha256,
      attachmentMode: savedDraft.attachmentMode,
      attachmentMeta: opts.attachmentsMeta || [],
      calculationSnapshot: savedDraft.calculationSnapshot,
    };

    try {
      // Find any prior active FINAL reports for this exact period so we can mark them superseded
      const samePeriodSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'monthlyReports'),
          where('ownerId', '==', uid),
          where('reportYear', '==', savedDraft.reportYear),
          where('reportMonth', '==', savedDraft.reportMonth),
        ),
      );

      await runTransaction(db, async (tx) => {
        const lockSnap = await tx.get(lockRef);
        if (lockSnap.exists() && lockSnap.data().reportId !== reportId) {
          throw new StoreError(
            409,
            'DUPLICATE_REPORT_NUMBER',
            `Nomor Surat "${savedDraft.reportNumber}" sudah digunakan oleh laporan FINAL lainnya. Gunakan nomor surat yang berbeda.`,
          );
        }

        const repSnap = await tx.get(reportRef);
        if (!repSnap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Draft laporan tidak ditemukan.');
        }
        if (repSnap.data().status === 'FINAL') return;

        // Write PDF chunks atomically inside the transaction
        for (let i = 0; i < chunks.length; i += 1) {
          const chunkId = String(i).padStart(4, '0');
          tx.set(doc(db, 'users', uid, 'monthlyReports', reportId, 'pdfChunks', chunkId), {
            ownerId: uid,
            index: i,
            data: Bytes.fromUint8Array(chunks[i]),
            createdAt: serverTimestamp(),
          });
        }

        // Write number uniqueness lock
        tx.set(lockRef, {
          ownerId: uid,
          reportId,
          reportNumber: savedDraft.reportNumber,
          normalizedReportNumber: normalized,
          finalizedAt: serverTimestamp(),
        });

        // Lock report to FINAL
        tx.update(reportRef, {
          reportNumber: savedDraft.reportNumber,
          normalizedReportNumber: normalized,
          reportNumberKey: numberKey,
          frozenSnapshot,
          pdfHash,
          pdfSize: pdfBytes.length,
          pdfChunkCount: chunks.length,
          status: 'FINAL',
          isActiveVersion: true,
          version: Number(repSnap.data().version || 1) + 1,
          finalizedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Mark previous FINAL reports of the same month as superseded (administrative metadata only)
        for (const d of samePeriodSnap.docs) {
          if (d.id !== reportId && d.data().status === 'FINAL' && d.data().isActiveVersion !== false) {
            tx.update(d.ref, {
              isActiveVersion: false,
              supersededByReportId: reportId,
              updatedAt: serverTimestamp(),
            });
          }
        }
      });

      await appendAuditEvent(uid, {
        referenceId: reportId,
        eventType: 'REPORT_FINALIZED',
        newValue: `${savedDraft.reportNumber} · SHA-256 ${pdfHash.slice(0, 12)}...`,
        reason: savedDraft.revisionReason || 'Finalisasi laporan bulanan resmi.',
      });

      const finalSnap = await getDoc(reportRef);
      return mapReportDoc(finalSnap.data() || {}, opts.profile);
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/monthlyReports/${reportId}`);
    }
  },

  async createRevisionFromFinal(
    finalReport: MonthlyReportRecord,
    revisionReason: string,
  ): Promise<MonthlyReportRecord> {
    const uid = requireUid();
    if (finalReport.status !== 'FINAL') {
      throw new StoreError(400, 'INVALID_STATE', 'Hanya laporan FINAL yang dapat dibuatkan revisi.');
    }
    const snap = finalReport.frozenSnapshot;
    const nextRev = (finalReport.revisionNumber || 0) + 1;
    const suggestedNum = finalReport.reportNumber
      ? `${finalReport.reportNumber}-REV${nextRev}`
      : '';

    const draft = await this.saveDraft({
      reportNumber: suggestedNum,
      reportMonth: finalReport.reportMonth,
      reportYear: finalReport.reportYear,
      reportDate: getJakartaTodayIso(),
      city: snap?.city || finalReport.city,
      entryMode: snap?.entryMode || finalReport.entryMode,
      sourceMode: snap?.sourceMode || finalReport.sourceMode,
      templateId: snap?.templateId ?? finalReport.templateId,
      templateName: snap?.templateName || finalReport.templateName,
      templateVersion: snap?.templateVersion || finalReport.templateVersion,
      recipientId: snap?.recipient?.id ?? finalReport.recipientId,
      recipientSummary: finalReport.recipientSummary,
      recipientSnapshot: snap?.recipient || finalReport.recipientSnapshot,
      letterheadOverride: snap?.letterhead || finalReport.letterheadOverride,
      subjectLine1: snap?.subjectLine1 || finalReport.subjectLine1,
      subjectLine2: snap?.subjectLine2 || finalReport.subjectLine2,
      openingSalutation: snap?.openingSalutation || finalReport.openingSalutation,
      openingParagraph: snap?.openingParagraph || finalReport.openingParagraph,
      closingParagraph: snap?.closingParagraph || finalReport.closingParagraph,
      categoryLabels: snap?.categoryLabels || finalReport.categoryLabels,
      categoryUnits: snap?.categoryUnits || finalReport.categoryUnits,
      categoryOrder: snap?.categoryOrder || finalReport.categoryOrder,
      showTotalRow: snap?.showTotalRow ?? finalReport.showTotalRow,
      totalRowLabel: snap?.totalRowLabel || finalReport.totalRowLabel,
      useAutoTerbilang: snap?.useAutoTerbilang ?? finalReport.useAutoTerbilang,
      manualTerbilangOverrides: snap?.manualTerbilangOverrides || finalReport.manualTerbilangOverrides,
      zeroValueFormat: snap?.zeroValueFormat || finalReport.zeroValueFormat,
      customZeroValueText: snap?.customZeroValueText || finalReport.customZeroValueText,
      signatureConfig: snap?.signatureConfig || finalReport.signatureConfig,
      stampConfig: snap?.stampConfig || finalReport.stampConfig,
      footerConfig: snap?.footerConfig || finalReport.footerConfig,
      pageLayout: snap?.pageLayout || finalReport.pageLayout,
      automaticCounts: snap?.automaticCounts || finalReport.automaticCounts,
      manualCounts: snap?.manualCounts || finalReport.manualCounts,
      adjustments: snap?.adjustments || finalReport.adjustments,
      adjustmentReasons: snap?.adjustmentReasons || finalReport.adjustmentReasons,
      finalCounts: snap?.finalCounts || finalReport.finalCounts,
      nilConfirmedCategories: snap?.nilConfirmedCategories || finalReport.nilConfirmedCategories,
      registerChecked: false,
      calculationSnapshot: snap?.calculationSnapshot || finalReport.calculationSnapshot,
      attachmentMode: snap?.attachmentMode || finalReport.attachmentMode,
      attachmentCount: snap?.attachmentCount ?? finalReport.attachmentCount,
      attachmentLabel: snap?.attachmentLabel || finalReport.attachmentLabel,
      revisionNumber: nextRev,
      previousReportId: finalReport.id,
      revisionReason: revisionReason.trim() || `Revisi ${nextRev}`,
    });

    await appendAuditEvent(uid, {
      referenceId: draft.id,
      eventType: 'REPORT_REVISED',
      previousValue: finalReport.id,
      newValue: `Revisi ${nextRev}`,
      reason: revisionReason.trim(),
    });

    return draft;
  },

  async updateSubmissionStatus(
    reportId: string,
    submissionStatus: MonthlyReportSubmissionStatus,
  ): Promise<void> {
    const uid = requireUid();
    const ref = doc(db, 'users', uid, 'monthlyReports', reportId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Laporan tidak ditemukan.');
      const prev = String(snap.data().submissionStatus || 'BELUM_DIKIRIM');
      await updateDoc(ref, {
        submissionStatus,
        submittedAt:
          submissionStatus === 'SUDAH_DIKIRIM' || submissionStatus === 'DITERIMA'
            ? snap.data().submittedAt || serverTimestamp()
            : null,
        receivedAt: submissionStatus === 'DITERIMA' ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
      await appendAuditEvent(uid, {
        referenceId: reportId,
        eventType: 'REPORT_SUBMISSION_UPDATED',
        previousValue: prev,
        newValue: submissionStatus,
      });
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/monthlyReports/${reportId}`);
    }
  },

  async fetchFinalPdfBytes(reportId: string): Promise<Uint8Array> {
    const uid = requireUid();
    try {
      const chunksSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'monthlyReports', reportId, 'pdfChunks'),
          where('ownerId', '==', uid),
        ),
      );
      if (chunksSnap.empty) {
        throw new StoreError(404, 'PDF_NOT_FOUND', 'Berkas PDF final laporan tidak ditemukan.');
      }
      const ordered = chunksSnap.docs
        .map((d) => ({
          index: Number(d.data().index ?? 0),
          bytes: (d.data().data as Bytes).toUint8Array(),
        }))
        .sort((a, b) => a.index - b.index);
      return concatChunks(ordered.map((o) => o.bytes));
    } catch (err) {
      if (err instanceof StoreError) throw err;
      handleFirestoreError(err, OperationType.LIST, `users/${uid}/monthlyReports/${reportId}/pdfChunks`);
    }
  },

  // ---------------------------------------------------------------------------
  // ATTACHMENTS (Hybrid: Cloud Storage when available -> Firestore Chunk Storage)
  // ---------------------------------------------------------------------------
  async listAttachments(reportId: string): Promise<MonthlyReportAttachment[]> {
    const uid = requireUid();
    try {
      const snap = await getDocs(
        query(
          collection(db, 'users', uid, 'monthlyReports', reportId, 'attachments'),
          where('ownerId', '==', uid),
        ),
      );
      return snap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            reportId,
            fileName: String(x.fileName || ''),
            displayName: String(x.displayName || x.fileName || ''),
            mimeType: String(x.mimeType || 'application/pdf'),
            fileSize: Number(x.fileSize || 0),
            storageMode: (x.storageMode as 'cloud_storage' | 'firestore_chunk') || 'firestore_chunk',
            storagePath: String(x.storagePath || ''),
            chunkCount: Number(x.chunkCount || 0),
            sha256: String(x.sha256 || ''),
            sortOrder: Number(x.sortOrder || 0),
            sourceWorkId: x.sourceWorkId ? String(x.sourceWorkId) : null,
            sourceWorkFileId: x.sourceWorkFileId ? String(x.sourceWorkFileId) : null,
            createdAt: tsToIso(x.createdAt),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `users/${uid}/monthlyReports/${reportId}/attachments`);
    }
  },

  async uploadAttachment(
    reportId: string,
    file: File,
    displayName?: string,
    sortOrder = 0,
  ): Promise<MonthlyReportAttachment> {
    const uid = requireUid();
    if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
      throw new StoreError(400, 'INVALID_FILE_SIZE', 'Ukuran lampiran harus antara 1 B hingga 10 MB.');
    }
    const mime = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
    if (!ALLOWED_ATTACHMENT_MIMES.has(mime)) {
      throw new StoreError(
        400,
        'INVALID_MIME',
        'Format lampiran harus PDF, DOC/DOCX, XLS/XLSX, atau gambar JPG/PNG/WEBP.',
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const sha256 = await sha256HexFromUint8(bytes);
    const id = createId('matt');
    const safeFileName = file.name.replace(/[/\\:*?"<>|]+/g, '-').slice(0, 180) || 'lampiran.pdf';
    const label = (displayName || safeFileName).trim().slice(0, 180);

    let storageMode: 'cloud_storage' | 'firestore_chunk' = 'firestore_chunk';
    let storagePath = `firestore://monthlyReports/${reportId}/attachments/${id}`;
    let chunkCount = 0;

    const status = await checkCloudStorageStatus(uid);
    if (status.reachable) {
      const cloudPath = `users/${uid}/monthly-reports/${reportId}/attachments/${id}_${safeFileName}`;
      try {
        await uploadBytes(storageRef(storage, cloudPath), bytes, { contentType: mime });
        storageMode = 'cloud_storage';
        storagePath = cloudPath;
      } catch (err) {
        const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : 'UPLOAD_FAIL';
        markCloudStorageUnavailable(uid, code);
        storageMode = 'firestore_chunk';
      }
    }

    if (storageMode === 'firestore_chunk') {
      const chunks = splitChunks(bytes);
      chunkCount = chunks.length;
      const batch = writeBatch(db);
      for (let i = 0; i < chunks.length; i += 1) {
        const chunkId = String(i).padStart(4, '0');
        batch.set(
          doc(db, 'users', uid, 'monthlyReports', reportId, 'attachments', id, 'chunks', chunkId),
          {
            ownerId: uid,
            index: i,
            data: Bytes.fromUint8Array(chunks[i]),
            createdAt: serverTimestamp(),
          },
        );
      }
      await batch.commit();
    }

    const attRef = doc(db, 'users', uid, 'monthlyReports', reportId, 'attachments', id);
    await setDoc(attRef, {
      ownerId: uid,
      id,
      reportId,
      fileName: safeFileName,
      displayName: label,
      mimeType: mime,
      fileSize: bytes.length,
      storageMode,
      storagePath,
      chunkCount,
      sha256,
      sortOrder,
      sourceWorkId: null,
      sourceWorkFileId: null,
      createdAt: serverTimestamp(),
    });

    return {
      id,
      reportId,
      fileName: safeFileName,
      displayName: label,
      mimeType: mime,
      fileSize: bytes.length,
      storageMode,
      storagePath,
      chunkCount,
      sha256,
      sortOrder,
      sourceWorkId: null,
      sourceWorkFileId: null,
      createdAt: new Date().toISOString(),
    };
  },

  async downloadAttachmentBytes(att: MonthlyReportAttachment): Promise<Uint8Array> {
    const uid = requireUid();
    if (att.storageMode === 'cloud_storage' && att.storagePath) {
      const buf = await getBytes(storageRef(storage, att.storagePath));
      return new Uint8Array(buf);
    }
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'monthlyReports', att.reportId, 'attachments', att.id, 'chunks'),
        where('ownerId', '==', uid),
      ),
    );
    const ordered = snap.docs
      .map((d) => ({
        index: Number(d.data().index ?? 0),
        bytes: (d.data().data as Bytes).toUint8Array(),
      }))
      .sort((a, b) => a.index - b.index);
    return concatChunks(ordered.map((o) => o.bytes));
  },

  async deleteAttachment(att: MonthlyReportAttachment): Promise<void> {
    const uid = requireUid();
    if (att.storageMode === 'cloud_storage' && att.storagePath) {
      try {
        await deleteObject(storageRef(storage, att.storagePath));
      } catch {
        // Ignore if already deleted
      }
    } else {
      const chunksSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'monthlyReports', att.reportId, 'attachments', att.id, 'chunks'),
          where('ownerId', '==', uid),
        ),
      );
      if (!chunksSnap.empty) {
        const batch = writeBatch(db);
        for (const d of chunksSnap.docs) batch.delete(d.ref);
        await batch.commit();
      }
    }
    await deleteDoc(doc(db, 'users', uid, 'monthlyReports', att.reportId, 'attachments', att.id));
  },

  async reorderAttachments(reportId: string, orderedIds: string[]): Promise<void> {
    const uid = requireUid();
    const batch = writeBatch(db);
    orderedIds.forEach((id, idx) => {
      batch.update(doc(db, 'users', uid, 'monthlyReports', reportId, 'attachments', id), {
        sortOrder: idx,
      });
    });
    await batch.commit();
  },

  // ---------------------------------------------------------------------------
  // CUSTOM REPORT STAMP (Optional separate stamp strictly for Laporan Bulanan)
  // ---------------------------------------------------------------------------
  async uploadCustomReportStamp(file: File): Promise<StampMetadata> {
    const uid = requireUid();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const inspected = await validateAndInspectImageBytes(bytes);
    const chunks = splitChunks(bytes);

    const existingChunks = await getDocs(
      query(collection(db, 'users', uid, 'monthlyReportStampChunks'), where('ownerId', '==', uid)),
    );
    const batch = writeBatch(db);
    for (const d of existingChunks.docs) batch.delete(d.ref);
    for (let i = 0; i < chunks.length; i += 1) {
      const chunkId = String(i).padStart(4, '0');
      batch.set(doc(db, 'users', uid, 'monthlyReportStampChunks', chunkId), {
        ownerId: uid,
        index: i,
        data: Bytes.fromUint8Array(chunks[i]),
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'users', uid, 'monthlyReportStampMeta', 'custom'), {
      ownerId: uid,
      mimeType: inspected.mimeType,
      sizeBytes: inspected.sizeBytes,
      chunkCount: chunks.length,
      width: inspected.width,
      height: inspected.height,
      sha256: inspected.sha256,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      ...inspected,
      chunkCount: chunks.length,
      updatedAt: new Date().toISOString(),
    };
  },

  async fetchCustomReportStampBytes(): Promise<{
    bytes: Uint8Array;
    dimensions: { width: number; height: number };
    sha256: string;
    mimeType: string;
  } | null> {
    const uid = requireUid();
    const metaSnap = await getDoc(doc(db, 'users', uid, 'monthlyReportStampMeta', 'custom'));
    if (!metaSnap.exists()) return null;
    const chunksSnap = await getDocs(
      query(collection(db, 'users', uid, 'monthlyReportStampChunks'), where('ownerId', '==', uid)),
    );
    if (chunksSnap.empty) return null;
    const ordered = chunksSnap.docs
      .map((d) => ({
        index: Number(d.data().index ?? 0),
        bytes: (d.data().data as Bytes).toUint8Array(),
      }))
      .sort((a, b) => a.index - b.index);
    return {
      bytes: concatChunks(ordered.map((o) => o.bytes)),
      dimensions: {
        width: Number(metaSnap.data().width || 200),
        height: Number(metaSnap.data().height || 200),
      },
      sha256: String(metaSnap.data().sha256 || ''),
      mimeType: String(metaSnap.data().mimeType || 'image/png'),
    };
  },

  async deleteCustomReportStamp(): Promise<void> {
    const uid = requireUid();
    const chunksSnap = await getDocs(
      query(collection(db, 'users', uid, 'monthlyReportStampChunks'), where('ownerId', '==', uid)),
    );
    const batch = writeBatch(db);
    for (const d of chunksSnap.docs) batch.delete(d.ref);
    batch.delete(doc(db, 'users', uid, 'monthlyReportStampMeta', 'custom'));
    await batch.commit();
  },
};
