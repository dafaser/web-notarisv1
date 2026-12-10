import {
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
  getJakartaTodayIso,
  isValidIsoDate,
  normalizeWhitespaceAndCase,
} from '../shared/domain';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  buildPresetWorkDashboardSettings,
  calculateEstimatedModalTotal,
  createDefaultWorkSettings,
  createDefaultWorkTemplates,
  DEFAULT_DOCUMENT_CATEGORIES,
  DEFAULT_REMINDER_CONFIG,
  DEFAULT_SERVICE_CATEGORIES,
  DEFAULT_VIRTUAL_FOLDERS,
  DEFAULT_WORK_STATUSES,
  DEFAULT_WORK_WORKFLOWS,
  formatWorkNumber,
  normalizeWorkNumber,
  sanitizeUploadFileName,
  validateWorkCostAllocations,
} from '../shared/workDomain';
import type {
  ChecklistStatus,
  WorkActivity,
  WorkActivityEventType,
  WorkActualCost,
  WorkActualCostStatus,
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
  WorkReminderConfig,
  WorkReminderState,
  WorkServiceGroup,
  WorkSettings,
  WorkStatus,
  WorkStatusClassification,
  WorkStatusColor,
  WorkTemplate,
  WorkUploadStatus,
  WorkVerificationStatus,
  WorkVirtualFolder,
  WorkWorkflow,
} from '../shared/workTypes';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { financialStore } from './financialStore';
import { firestoreStore, StoreError } from './firestoreStore';
import { deleteWorkStorageObjectSafe } from './workStorage';

const pendingWorkDefaultsByUid = new Map<
  string,
  Promise<{
    categories: WorkCategory[];
    statuses: WorkStatus[];
    workflows: WorkWorkflow[];
    documentCategories: WorkDocumentCategory[];
    templates: WorkTemplate[];
    settings: WorkSettings;
    dashboardSettings: WorkDashboardSettings;
  }>
>();

const pendingWorkBundleByUid = new Map<string, Promise<WorkDataBundle>>();
const pendingWorkInvoiceLinksByUid = new Map<string, Promise<Record<string, WorkItem>>>();

function createId(prefix = ''): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return prefix ? `${prefix}_${hex}` : hex;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function isFirestorePermOrQuota(err: unknown): boolean {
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

function mapFailure(err: unknown, op: OperationType, path: string): never {
  if (err instanceof StoreError) throw err;
  if (isFirestorePermOrQuota(err)) {
    handleFirestoreError(err, op, path);
  }
  throw err;
}

function requireUid(): { uid: string; actorName: string } {
  const user = auth.currentUser;
  if (!user?.uid) {
    throw new StoreError(401, 'UNAUTHORIZED', 'Sesi autentikasi belum aktif. Silakan masuk kembali.');
  }
  return {
    uid: user.uid,
    actorName: user.displayName || user.email || 'Notaris',
  };
}

// ============================================================================
// MAPPERS
// ============================================================================

function mapCategory(id: string, d: Record<string, unknown>): WorkCategory {
  return {
    id,
    groupName: (d.groupName as WorkServiceGroup) || 'Lainnya',
    name: String(d.name ?? ''),
    normalizedName: String(d.normalizedName ?? ''),
    workflowId: String(d.workflowId ?? 'wf_default'),
    isDefault: Boolean(d.isDefault),
    isActive: d.isActive !== false,
    sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapStatus(id: string, d: Record<string, unknown>): WorkStatus {
  return {
    id,
    name: String(d.name ?? ''),
    normalizedName: String(d.normalizedName ?? ''),
    classification: (d.classification as WorkStatusClassification) || 'ACTIVE',
    color: (d.color as WorkStatusColor) || 'slate',
    sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
    isDefault: Boolean(d.isDefault),
    isActive: d.isActive !== false,
    isInitialDefault: Boolean(d.isInitialDefault),
    isCompletedDefault: Boolean(d.isCompletedDefault),
    isCancelledDefault: Boolean(d.isCancelledDefault),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapWorkflow(id: string, d: Record<string, unknown>): WorkWorkflow {
  return {
    id,
    name: String(d.name ?? ''),
    description: String(d.description ?? ''),
    statusIds: Array.isArray(d.statusIds) ? (d.statusIds as string[]) : [],
    initialStatusId: String(d.initialStatusId ?? 'st_new'),
    completedStatusIds: Array.isArray(d.completedStatusIds) ? (d.completedStatusIds as string[]) : ['st_done'],
    cancelledStatusIds: Array.isArray(d.cancelledStatusIds) ? (d.cancelledStatusIds as string[]) : ['st_cancelled'],
    categoryIds: Array.isArray(d.categoryIds) ? (d.categoryIds as string[]) : [],
    isDefault: Boolean(d.isDefault),
    isActive: d.isActive !== false,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapDocumentCategory(id: string, d: Record<string, unknown>): WorkDocumentCategory {
  return {
    id,
    name: String(d.name ?? ''),
    normalizedName: String(d.normalizedName ?? ''),
    defaultFolderId: String(d.defaultFolderId ?? 'fld_08_lainnya'),
    isDefault: Boolean(d.isDefault),
    isActive: d.isActive !== false,
    sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapTemplate(id: string, d: Record<string, unknown>): WorkTemplate {
  return {
    id,
    name: String(d.name ?? ''),
    workCategoryId: String(d.workCategoryId ?? 'wcat_lainnya'),
    description: String(d.description ?? ''),
    estimatedDurationDays: typeof d.estimatedDurationDays === 'number' ? d.estimatedDurationDays : 7,
    estimatedServiceValue: typeof d.estimatedServiceValue === 'number' ? d.estimatedServiceValue : 0,
    estimatedCostItems: Array.isArray(d.estimatedCostItems)
      ? (d.estimatedCostItems as WorkEstimatedCostItem[])
      : [],
    defaultPriority: (d.defaultPriority as WorkPriority) || 'NORMAL',
    workflowId: String(d.workflowId ?? 'wf_default'),
    checklistItems: Array.isArray(d.checklistItems)
      ? (d.checklistItems as WorkTemplate['checklistItems'])
      : [],
    documentCategoryIds: Array.isArray(d.documentCategoryIds)
      ? (d.documentCategoryIds as string[])
      : [],
    folderStructure: Array.isArray(d.folderStructure) && d.folderStructure.length > 0
      ? (d.folderStructure as WorkVirtualFolder[])
      : DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
    reminderConfig: (d.reminderConfig as WorkReminderConfig) || { ...DEFAULT_REMINDER_CONFIG },
    isDefault: Boolean(d.isDefault),
    isActive: d.isActive !== false,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapContact(id: string, d: Record<string, unknown>): WorkContact {
  return {
    id,
    clientType: d.clientType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL',
    name: String(d.name ?? ''),
    normalizedName: String(d.normalizedName ?? ''),
    contactPerson: String(d.contactPerson ?? ''),
    phone: String(d.phone ?? ''),
    email: String(d.email ?? ''),
    address: String(d.address ?? ''),
    notes: String(d.notes ?? ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapAssignee(id: string, d: Record<string, unknown>): WorkAssignee {
  return {
    id,
    name: String(d.name ?? ''),
    normalizedName: String(d.normalizedName ?? ''),
    roleTitle: String(d.roleTitle ?? ''),
    contactInfo: String(d.contactInfo ?? ''),
    isActive: d.isActive !== false,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapWorkItem(id: string, d: Record<string, unknown>): WorkItem {
  const clientSnap = (d.clientSnapshot as Record<string, unknown>) || {};
  const wfSnap = (d.workflowSnapshot as Record<string, unknown>) || {};
  return {
    id,
    workNumber: String(d.workNumber ?? ''),
    normalizedWorkNumber: String(d.normalizedWorkNumber ?? ''),
    workNumberKey: String(d.workNumberKey ?? ''),
    workName: String(d.workName ?? ''),
    workCategoryId: String(d.workCategoryId ?? 'wcat_lainnya'),
    workCategoryNameSnapshot: String(d.workCategoryNameSnapshot ?? 'Lainnya'),
    workflowId: String(d.workflowId ?? 'wf_default'),
    workflowSnapshot: {
      id: String(wfSnap.id ?? d.workflowId ?? 'wf_default'),
      name: String(wfSnap.name ?? 'Workflow Standar'),
      statusIds: Array.isArray(wfSnap.statusIds) ? (wfSnap.statusIds as string[]) : [],
    },
    templateId: String(d.templateId ?? ''),
    clientId: String(d.clientId ?? ''),
    clientSnapshot: {
      id: String(clientSnap.id ?? d.clientId ?? ''),
      clientType: clientSnap.clientType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL',
      name: String(clientSnap.name ?? ''),
      contactPerson: String(clientSnap.contactPerson ?? ''),
      phone: String(clientSnap.phone ?? ''),
      email: String(clientSnap.email ?? ''),
      address: String(clientSnap.address ?? ''),
      notes: String(clientSnap.notes ?? ''),
    },
    description: String(d.description ?? ''),
    externalRef: String(d.externalRef ?? ''),
    tags: Array.isArray(d.tags) ? (d.tags as string[]) : [],
    internalNotes: String(d.internalNotes ?? ''),
    additionalInfo: String(d.additionalInfo ?? ''),
    specialInstructions: String(d.specialInstructions ?? ''),
    initialObstacles: String(d.initialObstacles ?? ''),
    financialInternalNote: String(d.financialInternalNote ?? ''),
    statusId: String(d.statusId ?? 'st_new'),
    statusClassification: (d.statusClassification as WorkStatusClassification) || 'NOT_STARTED',
    priority: (d.priority as WorkPriority) || 'NORMAL',
    assigneeId: String(d.assigneeId ?? ''),
    receivedDate: String(d.receivedDate ?? getJakartaTodayIso()),
    startDate: String(d.startDate ?? ''),
    targetDate: String(d.targetDate ?? ''),
    followUpDate: String(d.followUpDate ?? ''),
    completedAt: typeof d.completedAt === 'string' ? d.completedAt : null,
    estimatedServiceValue: typeof d.estimatedServiceValue === 'number' ? d.estimatedServiceValue : 0,
    agreedServiceValue: typeof d.agreedServiceValue === 'number' ? d.agreedServiceValue : null,
    estimatedCostAmount: typeof d.estimatedCostAmount === 'number' ? d.estimatedCostAmount : 0,
    estimatedCostItems: Array.isArray(d.estimatedCostItems)
      ? (d.estimatedCostItems as WorkEstimatedCostItem[])
      : [],
    progressMode: d.progressMode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC',
    manualProgress: typeof d.manualProgress === 'number' ? d.manualProgress : 0,
    manualProgressNote: String(d.manualProgressNote ?? ''),
    folderStructure: Array.isArray(d.folderStructure) && d.folderStructure.length > 0
      ? (d.folderStructure as WorkVirtualFolder[])
      : DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
    reminderConfig: (d.reminderConfig as WorkReminderConfig) || { ...DEFAULT_REMINDER_CONFIG },
    boardOrder: typeof d.boardOrder === 'number' ? d.boardOrder : 0,
    isDraft: Boolean(d.isDraft),
    isArchived: Boolean(d.isArchived),
    archivedAt: d.archivedAt ? tsToIso(d.archivedAt) : null,
    version: typeof d.version === 'number' ? d.version : 1,
    createdAt: tsToIso(d.createdAt),
    createdBy: String(d.createdBy ?? ''),
    updatedAt: tsToIso(d.updatedAt),
    updatedBy: String(d.updatedBy ?? ''),
  };
}

function mapChecklist(id: string, workId: string, d: Record<string, unknown>): WorkChecklistItem {
  return {
    id,
    workId,
    groupId: String(d.groupId ?? 'grp_persyaratan'),
    groupName: String(d.groupName ?? 'Pengumpulan Persyaratan'),
    title: String(d.title ?? ''),
    description: String(d.description ?? ''),
    isRequired: Boolean(d.isRequired),
    requiresVerification: Boolean(d.requiresVerification),
    status: (d.status as ChecklistStatus) || 'NOT_STARTED',
    assigneeId: String(d.assigneeId ?? ''),
    dueDate: String(d.dueDate ?? ''),
    completedAt: typeof d.completedAt === 'string' ? d.completedAt : null,
    documentRefs: Array.isArray(d.documentRefs) ? (d.documentRefs as string[]) : [],
    notes: String(d.notes ?? ''),
    sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 0,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapWorkDoc(id: string, workId: string, d: Record<string, unknown>): WorkDocument {
  return {
    id,
    workId,
    originalFileName: String(d.originalFileName ?? ''),
    displayName: String(d.displayName ?? ''),
    fileExtension: String(d.fileExtension ?? ''),
    mimeType: String(d.mimeType ?? ''),
    fileSize: typeof d.fileSize === 'number' ? d.fileSize : 0,
    categoryId: String(d.categoryId ?? 'dcat_lainnya'),
    categoryNameSnapshot: String(d.categoryNameSnapshot ?? 'Lainnya'),
    folderId: String(d.folderId ?? 'fld_08_lainnya'),
    currentVersionId: String(d.currentVersionId ?? ''),
    currentVersionNumber: typeof d.currentVersionNumber === 'number' ? d.currentVersionNumber : 1,
    currentStoragePath: String(d.currentStoragePath ?? ''),
    verificationStatus: (d.verificationStatus as WorkVerificationStatus) || 'UNVERIFIED',
    verificationNotes: String(d.verificationNotes ?? ''),
    verifiedAt: d.verifiedAt ? tsToIso(d.verifiedAt) : null,
    verifiedBy: typeof d.verifiedBy === 'string' ? d.verifiedBy : null,
    linkedChecklistIds: Array.isArray(d.linkedChecklistIds) ? (d.linkedChecklistIds as string[]) : [],
    uploadStatus: (d.uploadStatus as WorkUploadStatus) || 'LINKED',
    notes: String(d.notes ?? ''),
    isArchived: Boolean(d.isArchived),
    uploadedBy: String(d.uploadedBy ?? ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapWorkDocVersion(id: string, documentId: string, d: Record<string, unknown>): WorkDocumentVersion {
  return {
    id,
    documentId,
    versionNumber: typeof d.versionNumber === 'number' ? d.versionNumber : 1,
    storagePath: String(d.storagePath ?? ''),
    fileSize: typeof d.fileSize === 'number' ? d.fileSize : 0,
    mimeType: String(d.mimeType ?? ''),
    sha256: String(d.sha256 ?? ''),
    versionNotes: String(d.versionNotes ?? ''),
    uploadedBy: String(d.uploadedBy ?? ''),
    uploadedAt: tsToIso(d.uploadedAt),
  };
}

function mapNote(id: string, workId: string, d: Record<string, unknown>): WorkNote {
  return {
    id,
    workId,
    title: String(d.title ?? ''),
    content: String(d.content ?? ''),
    noteType: (d.noteType as WorkNoteType) || 'GENERAL',
    noteDate: String(d.noteDate ?? getJakartaTodayIso()),
    isPinned: Boolean(d.isPinned),
    attachmentNames: Array.isArray(d.attachmentNames) ? (d.attachmentNames as string[]) : [],
    isArchived: Boolean(d.isArchived),
    createdBy: String(d.createdBy ?? ''),
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapBlocker(id: string, workId: string, d: Record<string, unknown>): WorkBlocker {
  return {
    id,
    workId,
    title: String(d.title ?? ''),
    description: String(d.description ?? ''),
    cause: String(d.cause ?? ''),
    occurredDate: String(d.occurredDate ?? getJakartaTodayIso()),
    assigneeId: String(d.assigneeId ?? ''),
    followUpPlan: String(d.followUpPlan ?? ''),
    targetResolutionDate: String(d.targetResolutionDate ?? ''),
    status: (d.status as WorkBlockerStatus) || 'OPEN',
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapActivity(id: string, workId: string, d: Record<string, unknown>): WorkActivity {
  return {
    id,
    workId,
    eventType: (d.eventType as WorkActivityEventType) || 'WORK_EDITED',
    actorUid: String(d.actorUid ?? ''),
    actorName: String(d.actorName ?? 'Notaris'),
    previousValue: String(d.previousValue ?? ''),
    newValue: String(d.newValue ?? ''),
    referenceId: String(d.referenceId ?? ''),
    description: String(d.description ?? ''),
    createdAt: tsToIso(d.createdAt),
  };
}

function mapInvoiceLink(id: string, workId: string, d: Record<string, unknown>): WorkInvoiceLink {
  return {
    id,
    workId,
    invoiceId: String(d.invoiceId ?? id),
    linkedAt: tsToIso(d.linkedAt),
    linkedBy: String(d.linkedBy ?? ''),
    linkStatus: d.linkStatus === 'UNLINKED' ? 'UNLINKED' : 'ACTIVE',
  };
}

function mapActualCost(id: string, d: Record<string, unknown>): WorkActualCost {
  return {
    id,
    workId: String(d.workId ?? ''),
    categoryId: String(d.categoryId ?? 'cat_modal_operasional'),
    categoryName: String(d.categoryName ?? 'Operasional'),
    name: String(d.name ?? ''),
    amount: typeof d.amount === 'number' ? d.amount : 0,
    expenseDate: String(d.expenseDate ?? getJakartaTodayIso()),
    paymentMethod: String(d.paymentMethod ?? 'Transfer Bank'),
    note: String(d.note ?? ''),
    proofDocumentId: String(d.proofDocumentId ?? ''),
    invoiceId: String(d.invoiceId ?? ''),
    allocations: Array.isArray(d.allocations) ? (d.allocations as WorkCostAllocation[]) : [],
    costStatus: (d.costStatus as WorkActualCostStatus) || 'TERCATAT',
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapCalendarEvent(id: string, d: Record<string, unknown>): WorkCalendarEvent {
  return {
    id,
    title: String(d.title ?? ''),
    agendaType: (d.agendaType as WorkAgendaType) || 'CUSTOM',
    workId: String(d.workId ?? ''),
    eventDate: String(d.eventDate ?? getJakartaTodayIso()),
    startTime: String(d.startTime ?? '09:00'),
    endTime: String(d.endTime ?? ''),
    location: String(d.location ?? ''),
    assigneeId: String(d.assigneeId ?? ''),
    notes: String(d.notes ?? ''),
    status: (d.status as WorkAgendaStatus) || 'TERJADWAL',
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

function sanitizeEstimatedItems(items: WorkEstimatedCostItem[]): WorkEstimatedCostItem[] {
  return (items || []).slice(0, 100).map((it) => ({
    id: String(it.id || createId('est')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || createId('est'),
    categoryId: String(it.categoryId || 'cat_modal_operasional').slice(0, 128),
    categoryName: String(it.categoryName || 'Operasional').trim().slice(0, 100) || 'Operasional',
    amount: Math.max(0, Math.round(Number(it.amount || 0))),
    note: String(it.note || '').trim().slice(0, 500),
  }));
}

// ============================================================================
// WORK STORE SERVICE
// ============================================================================

export const workStore = {
  // -------------------------------------------------------------------------
  // IDEMPOTENT DEFAULT SEEDING
  // -------------------------------------------------------------------------

  async ensureWorkDefaults(uid: string): Promise<{
    categories: WorkCategory[];
    statuses: WorkStatus[];
    workflows: WorkWorkflow[];
    documentCategories: WorkDocumentCategory[];
    templates: WorkTemplate[];
    settings: WorkSettings;
    dashboardSettings: WorkDashboardSettings;
  }> {
    const existingInFlight = pendingWorkDefaultsByUid.get(uid);
    if (existingInFlight) {
      return existingInFlight;
    }

    const task = (async () => {
      let currentOp: OperationType = OperationType.LIST;
      let currentPath = `users/${uid}/workCategories`;
      try {
        const [
          catSnap,
          statusSnap,
          wfSnap,
          docCatSnap,
          tplSnap,
          settingsSnap,
          dashSnap,
        ] = await Promise.all([
          getDocs(query(collection(db, 'users', uid, 'workCategories'), where('ownerId', '==', uid))).catch((e) => {
            currentOp = OperationType.LIST;
            currentPath = `users/${uid}/workCategories`;
            throw e;
          }),
          getDocs(query(collection(db, 'users', uid, 'workStatuses'), where('ownerId', '==', uid))).catch((e) => {
            currentOp = OperationType.LIST;
            currentPath = `users/${uid}/workStatuses`;
            throw e;
          }),
          getDocs(query(collection(db, 'users', uid, 'workWorkflows'), where('ownerId', '==', uid))).catch((e) => {
            currentOp = OperationType.LIST;
            currentPath = `users/${uid}/workWorkflows`;
            throw e;
          }),
          getDocs(query(collection(db, 'users', uid, 'workDocumentCategories'), where('ownerId', '==', uid))).catch((e) => {
            currentOp = OperationType.LIST;
            currentPath = `users/${uid}/workDocumentCategories`;
            throw e;
          }),
          getDocs(query(collection(db, 'users', uid, 'workTemplates'), where('ownerId', '==', uid))).catch((e) => {
            currentOp = OperationType.LIST;
            currentPath = `users/${uid}/workTemplates`;
            throw e;
          }),
          getDoc(doc(db, 'users', uid, 'workSettings', 'preferences')).catch((e) => {
            currentOp = OperationType.GET;
            currentPath = `users/${uid}/workSettings/preferences`;
            throw e;
          }),
          getDoc(doc(db, 'users', uid, 'workDashboardSettings', 'layout')).catch((e) => {
            currentOp = OperationType.GET;
            currentPath = `users/${uid}/workDashboardSettings/layout`;
            throw e;
          }),
        ]);

      const batch = writeBatch(db);
      let hasWrites = false;

      const existingCatIds = new Set(catSnap.docs.map((d) => d.id));
      const seededCategories: WorkCategory[] = catSnap.docs.map((d) => mapCategory(d.id, d.data()));
      const nowIso = new Date().toISOString();

      for (const c of DEFAULT_SERVICE_CATEGORIES) {
        if (!existingCatIds.has(c.id)) {
          hasWrites = true;
          const norm = normalizeWhitespaceAndCase(c.name);
          batch.set(doc(db, 'users', uid, 'workCategories', c.id), {
            ownerId: uid,
            id: c.id,
            groupName: c.groupName,
            name: c.name,
            normalizedName: norm,
            workflowId: c.workflowId,
            isDefault: true,
            isActive: true,
            sortOrder: c.sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          seededCategories.push({
            ...c,
            normalizedName: norm,
            isDefault: true,
            isActive: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      const existingStatusIds = new Set(statusSnap.docs.map((d) => d.id));
      const seededStatuses: WorkStatus[] = statusSnap.docs.map((d) => mapStatus(d.id, d.data()));
      for (const s of DEFAULT_WORK_STATUSES) {
        if (!existingStatusIds.has(s.id)) {
          hasWrites = true;
          const norm = normalizeWhitespaceAndCase(s.name);
          batch.set(doc(db, 'users', uid, 'workStatuses', s.id), {
            ownerId: uid,
            id: s.id,
            name: s.name,
            normalizedName: norm,
            classification: s.classification,
            color: s.color,
            sortOrder: s.sortOrder,
            isDefault: true,
            isActive: true,
            isInitialDefault: Boolean(s.isInitialDefault),
            isCompletedDefault: Boolean(s.isCompletedDefault),
            isCancelledDefault: Boolean(s.isCancelledDefault),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          seededStatuses.push({
            ...s,
            normalizedName: norm,
            isDefault: true,
            isActive: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      const existingWfIds = new Set(wfSnap.docs.map((d) => d.id));
      const seededWorkflows: WorkWorkflow[] = wfSnap.docs.map((d) => mapWorkflow(d.id, d.data()));
      for (const wf of DEFAULT_WORK_WORKFLOWS) {
        if (!existingWfIds.has(wf.id)) {
          hasWrites = true;
          batch.set(doc(db, 'users', uid, 'workWorkflows', wf.id), {
            ownerId: uid,
            ...wf,
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          seededWorkflows.push({
            ...wf,
            isActive: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      const existingDocCatIds = new Set(docCatSnap.docs.map((d) => d.id));
      const seededDocCats: WorkDocumentCategory[] = docCatSnap.docs.map((d) =>
        mapDocumentCategory(d.id, d.data()),
      );
      for (const dc of DEFAULT_DOCUMENT_CATEGORIES) {
        if (!existingDocCatIds.has(dc.id)) {
          hasWrites = true;
          const norm = normalizeWhitespaceAndCase(dc.name);
          batch.set(doc(db, 'users', uid, 'workDocumentCategories', dc.id), {
            ownerId: uid,
            id: dc.id,
            name: dc.name,
            normalizedName: norm,
            defaultFolderId: dc.defaultFolderId,
            isDefault: true,
            isActive: true,
            sortOrder: dc.sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          seededDocCats.push({
            ...dc,
            normalizedName: norm,
            isDefault: true,
            isActive: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      const seededTemplates: WorkTemplate[] = tplSnap.docs.map((d) => mapTemplate(d.id, d.data()));
      if (tplSnap.empty) {
        const defs = createDefaultWorkTemplates();
        for (const t of defs) {
          hasWrites = true;
          batch.set(doc(db, 'users', uid, 'workTemplates', t.id), {
            ownerId: uid,
            ...t,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          seededTemplates.push({ ...t, createdAt: nowIso, updatedAt: nowIso });
        }
      }

      let settings: WorkSettings;
      if (!settingsSnap.exists()) {
        settings = createDefaultWorkSettings();
        hasWrites = true;
        batch.set(doc(db, 'users', uid, 'workSettings', 'preferences'), {
          ownerId: uid,
          ...settings,
          updatedAt: serverTimestamp(),
        });
      } else {
        const sd = settingsSnap.data();
        const def = createDefaultWorkSettings();
        settings = {
          ...def,
          ...(sd as Partial<WorkSettings>),
          tablePreferences: {
            ...def.tablePreferences,
            ...((sd.tablePreferences as Partial<WorkSettings['tablePreferences']>) || {}),
          },
          defaultReminderConfig: {
            ...def.defaultReminderConfig,
            ...((sd.defaultReminderConfig as Partial<WorkReminderConfig>) || {}),
          },
          defaultFolderStructure:
            Array.isArray(sd.defaultFolderStructure) && sd.defaultFolderStructure.length > 0
              ? (sd.defaultFolderStructure as WorkVirtualFolder[])
              : def.defaultFolderStructure,
          updatedAt: tsToIso(sd.updatedAt),
        };
      }

      let dashboardSettings: WorkDashboardSettings;
      if (!dashSnap.exists()) {
        dashboardSettings = buildPresetWorkDashboardSettings('OPERATIONAL_OVERVIEW');
        hasWrites = true;
        batch.set(doc(db, 'users', uid, 'workDashboardSettings', 'layout'), {
          ownerId: uid,
          ...dashboardSettings,
          updatedAt: serverTimestamp(),
        });
      } else {
        const dd = dashSnap.data();
        const defDash = buildPresetWorkDashboardSettings('OPERATIONAL_OVERVIEW');
        dashboardSettings = {
          activePreset: (dd.activePreset as WorkDashboardSettings['activePreset']) || 'OPERATIONAL_OVERVIEW',
          visibleKpis: Array.isArray(dd.visibleKpis)
            ? (dd.visibleKpis as WorkDashboardSettings['visibleKpis'])
            : defDash.visibleKpis,
          widgets:
            Array.isArray(dd.widgets) && dd.widgets.length > 0
              ? (dd.widgets as WorkDashboardSettings['widgets']).sort((a, b) => a.order - b.order)
              : defDash.widgets,
          defaultPeriod: (dd.defaultPeriod as WorkDashboardSettings['defaultPeriod']) || 'THIS_MONTH',
          defaultView: (dd.defaultView as WorkDashboardSettings['defaultView']) || 'board',
          updatedAt: tsToIso(dd.updatedAt),
        };
      }

      if (hasWrites) {
        currentOp = OperationType.WRITE;
        currentPath = `users/${uid}/workDefaults`;
        await batch.commit();
      }

      return {
        categories: seededCategories.sort((a, b) => a.sortOrder - b.sortOrder),
        statuses: seededStatuses.sort((a, b) => a.sortOrder - b.sortOrder),
        workflows: seededWorkflows,
        documentCategories: seededDocCats.sort((a, b) => a.sortOrder - b.sortOrder),
        templates: seededTemplates.sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
        settings,
        dashboardSettings,
      };
    } catch (err) {
      mapFailure(err, currentOp, currentPath);
    }
    })();

    pendingWorkDefaultsByUid.set(uid, task);
    try {
      return await task;
    } finally {
      pendingWorkDefaultsByUid.delete(uid);
    }
  },

  // -------------------------------------------------------------------------
  // FULL WORK BUNDLE
  // -------------------------------------------------------------------------

  async getWorkDataBundle(): Promise<WorkDataBundle> {
    const { uid } = requireUid();
    const existing = pendingWorkBundleByUid.get(uid);
    if (existing) {
      return existing;
    }

    const task = (async (): Promise<WorkDataBundle> => {
      try {
        const [
          defaults,
          worksSnap,
          contactsSnap,
          assigneesSnap,
          eventsSnap,
          remindersSnap,
          actualCostsSnap,
          finBundle,
        ] = await Promise.all([
          this.ensureWorkDefaults(uid),
          getDocs(query(collection(db, 'users', uid, 'works'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'workContacts'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'workAssignees'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'workCalendarEvents'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'workReminders'), where('ownerId', '==', uid))),
          getDocs(query(collection(db, 'users', uid, 'workActualCosts'), where('ownerId', '==', uid))),
          financialStore.getFinancialDataBundle(),
        ]);

        const works = worksSnap.docs
          .map((d) => mapWorkItem(d.id, d.data()))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

        const checklistsByWorkId: Record<string, WorkChecklistItem[]> = {};
        const documentsByWorkId: Record<string, WorkDocument[]> = {};
        const blockersByWorkId: Record<string, WorkBlocker[]> = {};
        const notesByWorkId: Record<string, WorkNote[]> = {};
        const activitiesByWorkId: Record<string, WorkActivity[]> = {};
        const budgetRevisionsByWorkId: Record<string, WorkBudgetRevision[]> = {};
        const invoiceLinks: WorkInvoiceLink[] = [];

        // Fetch operational subcollections (checklists, documents, blockers, invoiceLinks)
        // in small batches to avoid saturating Firestore's watch stream targets.
        const BATCH_SIZE = 3;
        for (let i = 0; i < works.length; i += BATCH_SIZE) {
          const slice = works.slice(i, i + BATCH_SIZE);
          await Promise.all(
            slice.map(async (w) => {
              const [cSnap, dSnap, bSnap, lSnap] = await Promise.all([
                getDocs(query(collection(db, 'users', uid, 'works', w.id, 'checklists'), where('ownerId', '==', uid))),
                getDocs(query(collection(db, 'users', uid, 'works', w.id, 'documents'), where('ownerId', '==', uid))),
                getDocs(query(collection(db, 'users', uid, 'works', w.id, 'blockers'), where('ownerId', '==', uid))),
                getDocs(query(collection(db, 'users', uid, 'works', w.id, 'invoiceLinks'), where('ownerId', '==', uid))),
              ]);
              checklistsByWorkId[w.id] = cSnap.docs
                .map((x) => mapChecklist(x.id, w.id, x.data()))
                .sort((a, b) => a.sortOrder - b.sortOrder);
              documentsByWorkId[w.id] = dSnap.docs
                .map((x) => mapWorkDoc(x.id, w.id, x.data()))
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
              blockersByWorkId[w.id] = bSnap.docs
                .map((x) => mapBlocker(x.id, w.id, x.data()))
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
              for (const lk of lSnap.docs) {
                invoiceLinks.push(mapInvoiceLink(lk.id, w.id, lk.data()));
              }
            }),
          );
        }

        return {
          works,
          categories: defaults.categories,
          statuses: defaults.statuses,
          workflows: defaults.workflows,
          documentCategories: defaults.documentCategories,
          templates: defaults.templates,
          contacts: contactsSnap.docs
            .map((d) => mapContact(d.id, d.data()))
            .sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
          assignees: assigneesSnap.docs
            .map((d) => mapAssignee(d.id, d.data()))
            .sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
          calendarEvents: eventsSnap.docs
            .map((d) => mapCalendarEvent(d.id, d.data()))
            .sort((a, b) => a.eventDate.localeCompare(b.eventDate)),
          reminderStates: remindersSnap.docs.map((d) => ({
            id: d.id,
            isRead: Boolean(d.data().isRead),
            snoozedUntil: typeof d.data().snoozedUntil === 'string' ? d.data().snoozedUntil : null,
            updatedAt: tsToIso(d.data().updatedAt),
          })),
          invoiceLinks,
          workActualCosts: actualCostsSnap.docs
            .map((d) => mapActualCost(d.id, d.data()))
            .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
          checklistsByWorkId,
          documentsByWorkId,
          blockersByWorkId,
          notesByWorkId,
          activitiesByWorkId,
          budgetRevisionsByWorkId,
          settings: defaults.settings,
          dashboardSettings: defaults.dashboardSettings,
          documents: finBundle.documents,
          invoiceFinancials: finBundle.invoiceFinancials,
          payments: finBundle.payments,
          expenseCategories: finBundle.categories,
          profile: finBundle.profile,
        };
      } catch (err) {
        mapFailure(err, OperationType.LIST, `users/${uid}/works`);
      }
    })();

    pendingWorkBundleByUid.set(uid, task);
    try {
      return await task;
    } finally {
      pendingWorkBundleByUid.delete(uid);
    }
  },

  async getWorkInvoiceLinksIndex(): Promise<Record<string, WorkItem>> {
    const { uid } = requireUid();
    const existing = pendingWorkInvoiceLinksByUid.get(uid);
    if (existing) {
      return existing;
    }

    const task = (async (): Promise<Record<string, WorkItem>> => {
      try {
        const worksSnap = await getDocs(
          query(collection(db, 'users', uid, 'works'), where('ownerId', '==', uid)),
        );
        const works = worksSnap.docs.map((d) => mapWorkItem(d.id, d.data()));
        const byInvoiceId: Record<string, WorkItem> = {};
        const BATCH_SIZE = 4;
        for (let i = 0; i < works.length; i += BATCH_SIZE) {
          const slice = works.slice(i, i + BATCH_SIZE);
          await Promise.all(
            slice.map(async (w) => {
              const lSnap = await getDocs(
                query(
                  collection(db, 'users', uid, 'works', w.id, 'invoiceLinks'),
                  where('ownerId', '==', uid),
                ),
              );
              for (const lk of lSnap.docs) {
                const link = mapInvoiceLink(lk.id, w.id, lk.data());
                if (link.invoiceId) {
                  byInvoiceId[link.invoiceId] = w;
                }
              }
            }),
          );
        }
        return byInvoiceId;
      } catch (err) {
        mapFailure(err, OperationType.LIST, `users/${uid}/works`);
      }
    })();

    pendingWorkInvoiceLinksByUid.set(uid, task);
    try {
      return await task;
    } finally {
      pendingWorkInvoiceLinksByUid.delete(uid);
    }
  },

  async getWorkDetailExtras(workId: string): Promise<{
    notes: WorkNote[];
    activities: WorkActivity[];
    budgetRevisions: WorkBudgetRevision[];
    versionsByDocId: Record<string, WorkDocumentVersion[]>;
  }> {
    const { uid } = requireUid();
    try {
      const [notesSnap, actSnap, budSnap, docsSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'works', workId, 'notes'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'users', uid, 'works', workId, 'activities'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'users', uid, 'works', workId, 'budgets'), where('ownerId', '==', uid))),
        getDocs(query(collection(db, 'users', uid, 'works', workId, 'documents'), where('ownerId', '==', uid))),
      ]);

      const versionsByDocId: Record<string, WorkDocumentVersion[]> = {};
      await Promise.all(
        docsSnap.docs.map(async (d) => {
          const vSnap = await getDocs(
            query(collection(db, 'users', uid, 'works', workId, 'documents', d.id, 'versions'), where('ownerId', '==', uid)),
          );
          versionsByDocId[d.id] = vSnap.docs
            .map((v) => mapWorkDocVersion(v.id, d.id, v.data()))
            .sort((a, b) => b.versionNumber - a.versionNumber);
        }),
      );

      return {
        notes: notesSnap.docs
          .map((d) => mapNote(d.id, workId, d.data()))
          .sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return b.updatedAt.localeCompare(a.updatedAt);
          }),
        activities: actSnap.docs
          .map((d) => mapActivity(d.id, workId, d.data()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        budgetRevisions: budSnap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              workId,
              previousAmount: typeof data.previousAmount === 'number' ? data.previousAmount : 0,
              newAmount: typeof data.newAmount === 'number' ? data.newAmount : 0,
              items: Array.isArray(data.items) ? (data.items as WorkEstimatedCostItem[]) : [],
              reason: String(data.reason ?? ''),
              changedBy: String(data.changedBy ?? ''),
              changedAt: tsToIso(data.changedAt),
            };
          })
          .sort((a, b) => b.changedAt.localeCompare(a.changedAt)),
        versionsByDocId,
      };
    } catch (err) {
      mapFailure(err, OperationType.LIST, `users/${uid}/works/${workId}`);
    }
  },

  async listWorkDocumentVersions(workId: string, documentId: string): Promise<WorkDocumentVersion[]> {
    const { uid } = requireUid();
    try {
      const vSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'works', workId, 'documents', documentId, 'versions'),
          where('ownerId', '==', uid),
        ),
      );
      return vSnap.docs
        .map((v) => mapWorkDocVersion(v.id, documentId, v.data()))
        .sort((a, b) => b.versionNumber - a.versionNumber);
    } catch (err) {
      mapFailure(err, OperationType.LIST, `users/${uid}/works/${workId}/documents/${documentId}/versions`);
    }
  },

  async previewNextWorkNumber(prefix?: string, dateIso?: string): Promise<string> {
    const { uid } = requireUid();
    const safeDate = isValidIsoDate(dateIso || '') ? dateIso! : getJakartaTodayIso();
    const year = safeDate.slice(0, 4);
    try {
      const counterSnap = await getDoc(doc(db, 'users', uid, 'workCounters', `wrk_${year}`));
      const lastSeq = counterSnap.exists() && typeof counterSnap.data().seq === 'number'
        ? counterSnap.data().seq
        : 0;
      return formatWorkNumber(prefix || 'NTR/WRK', safeDate, lastSeq + 1);
    } catch {
      return formatWorkNumber(prefix || 'NTR/WRK', safeDate, 1);
    }
  },

  // -------------------------------------------------------------------------
  // SAVE WORK (CREATE OR UPDATE WITH TRANSACTIONAL LOCK & AUTO-NUMBERING)
  // -------------------------------------------------------------------------

  async saveWork(input: {
    id?: string;
    expectedVersion?: number;
    autoGenerateNumber?: boolean;
    workNumberPrefix?: string;
    workNumber: string;
    workName: string;
    workCategoryId: string;
    workCategoryNameSnapshot: string;
    workflowId: string;
    workflowSnapshot: WorkItem['workflowSnapshot'];
    templateId?: string;
    clientId?: string;
    clientSnapshot: WorkItem['clientSnapshot'];
    description: string;
    externalRef?: string;
    tags?: string[];
    internalNotes?: string;
    additionalInfo?: string;
    specialInstructions?: string;
    initialObstacles?: string;
    financialInternalNote?: string;
    statusId: string;
    statusClassification: WorkStatusClassification;
    priority: WorkPriority;
    assigneeId?: string;
    receivedDate: string;
    startDate?: string;
    targetDate?: string;
    followUpDate?: string;
    estimatedServiceValue: number;
    agreedServiceValue: number | null;
    estimatedCostItems: WorkEstimatedCostItem[];
    progressMode: WorkProgressMode;
    manualProgress?: number;
    manualProgressNote?: string;
    folderStructure?: WorkVirtualFolder[];
    reminderConfig?: WorkReminderConfig;
    isDraft: boolean;
    initialChecklists?: Array<{
      groupId: string;
      groupName: string;
      title: string;
      description: string;
      isRequired: boolean;
      requiresVerification: boolean;
      dueDate?: string;
      assigneeId?: string;
      sortOrder: number;
    }>;
    stagedDocuments?: Array<{
      id: string;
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
    }>;
  }): Promise<WorkItem> {
    const { uid, actorName } = requireUid();
    const workId = input.id?.trim() || createId('wrk');
    const workName = input.workName.trim().slice(0, 200);
    if (!workName) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama pekerjaan wajib diisi.', {
        workName: 'Nama pekerjaan wajib diisi.',
      });
    }
    if (!input.clientSnapshot.name.trim() && !input.isDraft) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Nama klien wajib diisi sebelum menyimpan pekerjaan.', {
        clientName: 'Nama klien wajib diisi.',
      });
    }

    const receivedDate = isValidIsoDate(input.receivedDate) ? input.receivedDate : getJakartaTodayIso();
    const startDate = input.startDate && isValidIsoDate(input.startDate) ? input.startDate : '';
    const targetDate = input.targetDate && isValidIsoDate(input.targetDate) ? input.targetDate : '';
    const followUpDate = input.followUpDate && isValidIsoDate(input.followUpDate) ? input.followUpDate : '';

    const cleanEstItems = sanitizeEstimatedItems(input.estimatedCostItems);
    const estModalTotal = calculateEstimatedModalTotal(cleanEstItems);
    const estService = Math.max(0, Math.round(Number(input.estimatedServiceValue || 0)));
    const agreedService =
      input.agreedServiceValue !== null && input.agreedServiceValue !== undefined
        ? Math.max(0, Math.round(Number(input.agreedServiceValue)))
        : null;

    const path = `users/${uid}/works/${workId}`;
    const workRef = doc(db, 'users', uid, 'works', workId);
    const year = receivedDate.slice(0, 4);
    const counterRef = doc(db, 'users', uid, 'workCounters', `wrk_${year}`);

    try {
      let saved: WorkItem | null = null;

      await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(workRef);
        const isUpdate = existingSnap.exists();
        const existingData = isUpdate ? existingSnap.data() : null;

        if (
          isUpdate &&
          typeof input.expectedVersion === 'number' &&
          input.expectedVersion > 0 &&
          typeof existingData?.version === 'number' &&
          existingData.version !== input.expectedVersion
        ) {
          throw new StoreError(
            409,
            'VERSION_CONFLICT',
            'Data pekerjaan ini telah diubah di sesi lain. Muat ulang terlebih dahulu.',
          );
        }

        // Resolve final Work Number + uniqueness lock atomically
        let finalWorkNumber = input.workNumber.trim();
        let nextSeqToWrite: number | null = null;

        if (!isUpdate && (input.autoGenerateNumber || !finalWorkNumber)) {
          const counterSnap = await tx.get(counterRef);
          let candidateSeq =
            counterSnap.exists() && typeof counterSnap.data().seq === 'number'
              ? counterSnap.data().seq + 1
              : 1;
          // Ensure candidate number lock is free
          for (let attempt = 0; attempt < 15; attempt += 1) {
            const candidateNum = formatWorkNumber(input.workNumberPrefix || 'NTR/WRK', receivedDate, candidateSeq);
            const candidateKey = await sha256Hex(normalizeWorkNumber(candidateNum));
            const lockSnap = await tx.get(doc(db, 'users', uid, 'workNumberLocks', candidateKey));
            if (!lockSnap.exists()) {
              finalWorkNumber = candidateNum;
              nextSeqToWrite = candidateSeq;
              break;
            }
            candidateSeq += 1;
          }
          if (!finalWorkNumber) {
            finalWorkNumber = formatWorkNumber(input.workNumberPrefix || 'NTR/WRK', receivedDate, Date.now() % 10000);
          }
        }

        if (!finalWorkNumber) {
          throw new StoreError(400, 'VALIDATION_ERROR', 'Nomor pekerjaan wajib diisi.', {
            workNumber: 'Nomor pekerjaan wajib diisi.',
          });
        }

        const normalizedNum = normalizeWorkNumber(finalWorkNumber);
        const numberKey = await sha256Hex(normalizedNum);
        const newLockRef = doc(db, 'users', uid, 'workNumberLocks', numberKey);
        const oldKey = existingData ? String(existingData.workNumberKey ?? '') : '';

        if (!isUpdate || oldKey !== numberKey) {
          const newLockSnap = await tx.get(newLockRef);
          if (newLockSnap.exists() && newLockSnap.data().workId !== workId) {
            throw new StoreError(
              409,
              'DUPLICATE_WORK_NUMBER',
              `Nomor pekerjaan "${finalWorkNumber}" sudah digunakan dalam akun ini.`,
              { workNumber: `Nomor pekerjaan "${finalWorkNumber}" sudah terdaftar.` },
            );
          }
          if (oldKey && oldKey !== numberKey) {
            tx.delete(doc(db, 'users', uid, 'workNumberLocks', oldKey));
          }
          tx.set(newLockRef, {
            ownerId: uid,
            workId,
            workNumber: finalWorkNumber,
            normalizedWorkNumber: normalizedNum,
            createdAt: serverTimestamp(),
          });
        }

        if (nextSeqToWrite !== null) {
          tx.set(counterRef, {
            ownerId: uid,
            year,
            seq: nextSeqToWrite,
            updatedAt: serverTimestamp(),
          });
        }

        const nextVersion = isUpdate ? Number(existingData?.version || 1) + 1 : 1;
        const completedAtVal =
          input.statusClassification === 'COMPLETED'
            ? (existingData?.completedAt as string) || getJakartaTodayIso()
            : null;

        const folderStruct =
          input.folderStructure && input.folderStructure.length > 0
            ? input.folderStructure
            : DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f }));
        const remCfg = input.reminderConfig || { ...DEFAULT_REMINDER_CONFIG };

        const docPayload = {
          ownerId: uid,
          id: workId,
          workNumber: finalWorkNumber,
          normalizedWorkNumber: normalizedNum,
          workNumberKey: numberKey,
          workName,
          workCategoryId: String(input.workCategoryId || 'wcat_lainnya').slice(0, 128),
          workCategoryNameSnapshot: String(input.workCategoryNameSnapshot || 'Lainnya').slice(0, 120),
          workflowId: String(input.workflowId || 'wf_default').slice(0, 128),
          workflowSnapshot: {
            id: String(input.workflowSnapshot.id || 'wf_default'),
            name: String(input.workflowSnapshot.name || 'Workflow Standar'),
            statusIds: input.workflowSnapshot.statusIds.slice(0, 30),
          },
          templateId: String(input.templateId || '').slice(0, 128),
          clientId: String(input.clientId || '').slice(0, 128),
          clientSnapshot: {
            id: String(input.clientSnapshot.id || input.clientId || ''),
            clientType: (input.clientSnapshot.clientType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL') as WorkClientType,
            name: String(input.clientSnapshot.name || '').trim().slice(0, 200),
            contactPerson: String(input.clientSnapshot.contactPerson || '').trim().slice(0, 160),
            phone: String(input.clientSnapshot.phone || '').trim().slice(0, 60),
            email: String(input.clientSnapshot.email || '').trim().slice(0, 160),
            address: String(input.clientSnapshot.address || '').trim().slice(0, 500),
            notes: String(input.clientSnapshot.notes || '').trim().slice(0, 1000),
          },
          description: String(input.description || '').trim().slice(0, 3000),
          externalRef: String(input.externalRef || '').trim().slice(0, 120),
          tags: (input.tags || []).slice(0, 15).map((t) => t.trim().slice(0, 40)).filter(Boolean),
          internalNotes: String(input.internalNotes || '').trim().slice(0, 3000),
          additionalInfo: String(input.additionalInfo || '').trim().slice(0, 2000),
          specialInstructions: String(input.specialInstructions || '').trim().slice(0, 2000),
          initialObstacles: String(input.initialObstacles || '').trim().slice(0, 2000),
          financialInternalNote: String(input.financialInternalNote || '').trim().slice(0, 2000),
          statusId: String(input.statusId || 'st_new').slice(0, 128),
          statusClassification: input.statusClassification,
          priority: input.priority || 'NORMAL',
          assigneeId: String(input.assigneeId || '').slice(0, 128),
          receivedDate,
          startDate,
          targetDate,
          followUpDate,
          completedAt: completedAtVal,
          estimatedServiceValue: estService,
          agreedServiceValue: agreedService,
          estimatedCostAmount: estModalTotal,
          estimatedCostItems: cleanEstItems,
          progressMode: (input.progressMode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC') as WorkProgressMode,
          manualProgress: Math.max(0, Math.min(100, Math.round(Number(input.manualProgress || 0)))),
          manualProgressNote: String(input.manualProgressNote || '').trim().slice(0, 500),
          folderStructure: folderStruct,
          reminderConfig: remCfg,
          boardOrder: isUpdate && typeof existingData?.boardOrder === 'number' ? existingData.boardOrder : Date.now(),
          isDraft: Boolean(input.isDraft),
          isArchived: isUpdate ? Boolean(existingData?.isArchived) : false,
          archivedAt: isUpdate ? (existingData?.archivedAt ?? null) : null,
          version: nextVersion,
          createdAt: isUpdate ? existingData!.createdAt : serverTimestamp(),
          createdBy: isUpdate ? String(existingData!.createdBy || uid) : uid,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        };

        tx.set(workRef, docPayload);

        // Initial activity log (same transaction)
        const actId = createId('act');
        tx.set(doc(db, 'users', uid, 'works', workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId,
          eventType: isUpdate ? 'WORK_EDITED' : 'WORK_CREATED',
          actorUid: uid,
          actorName,
          previousValue: '',
          newValue: finalWorkNumber,
          referenceId: workId,
          description: isUpdate
            ? `Memperbarui informasi pekerjaan "${workName}"`
            : input.isDraft
              ? `Menyimpan draft pekerjaan "${workName}" (${finalWorkNumber})`
              : `Membuat pekerjaan baru "${workName}" (${finalWorkNumber})`,
          createdAt: serverTimestamp(),
        });

        // Initial checklists (when creating new work)
        if (!isUpdate && Array.isArray(input.initialChecklists) && input.initialChecklists.length > 0) {
          for (const item of input.initialChecklists.slice(0, 80)) {
            const chkId = createId('chk');
            tx.set(doc(db, 'users', uid, 'works', workId, 'checklists', chkId), {
              ownerId: uid,
              id: chkId,
              workId,
              groupId: item.groupId || 'grp_persyaratan',
              groupName: item.groupName || 'Pengumpulan Persyaratan',
              title: item.title.trim().slice(0, 200),
              description: (item.description || '').trim().slice(0, 1000),
              isRequired: Boolean(item.isRequired),
              requiresVerification: Boolean(item.requiresVerification),
              status: 'NOT_STARTED',
              assigneeId: String(item.assigneeId || input.assigneeId || '').slice(0, 128),
              dueDate: item.dueDate && isValidIsoDate(item.dueDate) ? item.dueDate : '',
              completedAt: null,
              documentRefs: [],
              notes: '',
              sortOrder: item.sortOrder,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        // Link pre-staged documents atomically on creation
        if (Array.isArray(input.stagedDocuments) && input.stagedDocuments.length > 0) {
          for (const sd of input.stagedDocuments) {
            tx.set(doc(db, 'users', uid, 'works', workId, 'documents', sd.id), {
              ownerId: uid,
              id: sd.id,
              workId,
              originalFileName: sd.originalFileName,
              displayName: sd.displayName,
              fileExtension: sd.fileExtension,
              mimeType: sd.mimeType,
              fileSize: sd.fileSize,
              categoryId: sd.categoryId,
              categoryNameSnapshot: sd.categoryNameSnapshot,
              folderId: sd.folderId,
              currentVersionId: sd.versionId,
              currentVersionNumber: 1,
              currentStoragePath: sd.storagePath,
              verificationStatus: 'UNVERIFIED',
              verificationNotes: '',
              verifiedAt: null,
              verifiedBy: null,
              linkedChecklistIds: [],
              uploadStatus: 'LINKED',
              notes: sd.notes || '',
              isArchived: false,
              uploadedBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(db, 'users', uid, 'works', workId, 'documents', sd.id, 'versions', sd.versionId), {
              ownerId: uid,
              id: sd.versionId,
              documentId: sd.id,
              versionNumber: 1,
              storagePath: sd.storagePath,
              fileSize: sd.fileSize,
              mimeType: sd.mimeType,
              sha256: sd.sha256,
              versionNotes: 'Unggahan awal saat pembuatan pekerjaan',
              uploadedBy: uid,
              uploadedAt: serverTimestamp(),
            });
            const docActId = createId('act');
            tx.set(doc(db, 'users', uid, 'works', workId, 'activities', docActId), {
              ownerId: uid,
              id: docActId,
              workId,
              eventType: 'DOCUMENT_UPLOADED',
              actorUid: uid,
              actorName,
              previousValue: '',
              newValue: sd.displayName,
              referenceId: sd.id,
              description: `Mengunggah dokumen "${sd.displayName}"`,
              createdAt: serverTimestamp(),
            });
          }
        }

        const nowIso = new Date().toISOString();
        saved = {
          ...docPayload,
          archivedAt: existingData?.archivedAt ? tsToIso(existingData.archivedAt) : null,
          createdAt: isUpdate ? tsToIso(existingData!.createdAt) : nowIso,
          updatedAt: nowIso,
        };
      });

      return saved!;
    } catch (err) {
      mapFailure(err, OperationType.WRITE, path);
    }
  },

  // -------------------------------------------------------------------------
  // WORK STATUS TRANSITION (TRANSACTION + COMPLETION / REOPEN LOGGING)
  // -------------------------------------------------------------------------

  async changeWorkStatus(input: {
    workId: string;
    newStatusId: string;
    newStatusName: string;
    newClassification: WorkStatusClassification;
    previousStatusName: string;
    note?: string;
    boardOrder?: number;
  }): Promise<WorkItem> {
    const { uid, actorName } = requireUid();
    const workRef = doc(db, 'users', uid, 'works', input.workId);
    const path = `users/${uid}/works/${input.workId}`;

    try {
      let updated: WorkItem | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(workRef);
        if (!snap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Pekerjaan tidak ditemukan.');
        }
        const ex = snap.data();
        const prevClass = (ex.statusClassification as WorkStatusClassification) || 'ACTIVE';
        const isReopening = prevClass === 'COMPLETED' && input.newClassification !== 'COMPLETED';
        const isCompleting = prevClass !== 'COMPLETED' && input.newClassification === 'COMPLETED';
        const nextCompletedAt =
          input.newClassification === 'COMPLETED'
            ? (typeof ex.completedAt === 'string' && ex.completedAt ? ex.completedAt : getJakartaTodayIso())
            : ex.completedAt || null;

        const nextVer = (typeof ex.version === 'number' ? ex.version : 1) + 1;

        tx.update(workRef, {
          statusId: input.newStatusId,
          statusClassification: input.newClassification,
          completedAt: isReopening ? null : nextCompletedAt,
          boardOrder: typeof input.boardOrder === 'number' ? input.boardOrder : ex.boardOrder || Date.now(),
          isDraft: false,
          version: nextVer,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });

        const actId = createId('act');
        const eventType: WorkActivityEventType = isCompleting
          ? 'WORK_COMPLETED'
          : isReopening
            ? 'WORK_REOPENED'
            : 'STATUS_CHANGED';

        const descBase = isCompleting
          ? `Menyelesaikan pekerjaan (${input.previousStatusName} -> ${input.newStatusName})`
          : isReopening
            ? `Membuka kembali pekerjaan dari status ${input.previousStatusName} ke ${input.newStatusName}`
            : `Mengubah status dari "${input.previousStatusName}" ke "${input.newStatusName}"`;

        const fullDesc = input.note?.trim()
          ? `${descBase}. Catatan: ${input.note.trim()}`
          : descBase;

        tx.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId: input.workId,
          eventType,
          actorUid: uid,
          actorName,
          previousValue: input.previousStatusName,
          newValue: input.newStatusName,
          referenceId: input.newStatusId,
          description: fullDesc.slice(0, 600),
          createdAt: serverTimestamp(),
        });

        updated = mapWorkItem(input.workId, {
          ...ex,
          statusId: input.newStatusId,
          statusClassification: input.newClassification,
          completedAt: isReopening ? null : nextCompletedAt,
          boardOrder: typeof input.boardOrder === 'number' ? input.boardOrder : ex.boardOrder,
          isDraft: false,
          version: nextVer,
          updatedAt: new Date().toISOString(),
          updatedBy: uid,
        });
      });
      return updated!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, path);
    }
  },

  async archiveOrRestoreWork(input: { workId: string; archive: boolean }): Promise<WorkItem> {
    const { uid, actorName } = requireUid();
    const workRef = doc(db, 'users', uid, 'works', input.workId);
    const path = `users/${uid}/works/${input.workId}`;

    try {
      let updated: WorkItem | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(workRef);
        if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Pekerjaan tidak ditemukan.');
        const ex = snap.data();

        if (
          input.archive &&
          ex.statusClassification !== 'COMPLETED' &&
          ex.statusClassification !== 'CANCELLED'
        ) {
          throw new StoreError(
            400,
            'ARCHIVE_REQUIRES_TERMINAL_STATUS',
            'Pekerjaan aktif harus berstatus Selesai atau Dibatalkan sebelum diarsipkan.',
          );
        }

        const nextVer = (typeof ex.version === 'number' ? ex.version : 1) + 1;
        tx.update(workRef, {
          isArchived: input.archive,
          archivedAt: input.archive ? serverTimestamp() : null,
          version: nextVer,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });

        const actId = createId('act');
        tx.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId: input.workId,
          eventType: input.archive ? 'WORK_ARCHIVED' : 'WORK_RESTORED',
          actorUid: uid,
          actorName,
          previousValue: input.archive ? 'Aktif' : 'Arsip',
          newValue: input.archive ? 'Arsip' : 'Dipulihkan',
          referenceId: input.workId,
          description: input.archive
            ? 'Mengarsipkan pekerjaan (data dokumen, keuangan & histori tetap terjaga)'
            : 'Memulihkan pekerjaan dari arsip ke daftar pekerjaan',
          createdAt: serverTimestamp(),
        });

        updated = mapWorkItem(input.workId, {
          ...ex,
          isArchived: input.archive,
          archivedAt: input.archive ? new Date().toISOString() : null,
          version: nextVer,
          updatedAt: new Date().toISOString(),
          updatedBy: uid,
        });
      });
      return updated!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, path);
    }
  },

  async updateWorkManualProgress(input: {
    workId: string;
    progressMode: WorkProgressMode;
    manualProgress: number;
    note?: string;
  }): Promise<WorkItem> {
    const { uid, actorName } = requireUid();
    const workRef = doc(db, 'users', uid, 'works', input.workId);
    const pct = Math.max(0, Math.min(100, Math.round(input.manualProgress)));

    try {
      let updated: WorkItem | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(workRef);
        if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Pekerjaan tidak ditemukan.');
        const ex = snap.data();
        const nextVer = (typeof ex.version === 'number' ? ex.version : 1) + 1;
        tx.update(workRef, {
          progressMode: input.progressMode,
          manualProgress: pct,
          manualProgressNote: (input.note || '').trim().slice(0, 500),
          version: nextVer,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
        const actId = createId('act');
        tx.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId: input.workId,
          eventType: 'WORK_EDITED',
          actorUid: uid,
          actorName,
          previousValue: `${ex.progressMode === 'MANUAL' ? `${ex.manualProgress}% (Manual)` : 'Otomatis'}`,
          newValue: `${input.progressMode === 'MANUAL' ? `${pct}% (Manual)` : 'Otomatis'}`,
          referenceId: input.workId,
          description:
            input.progressMode === 'MANUAL'
              ? `Mengatur progres manual menjadi ${pct}%${input.note ? ` (${input.note})` : ''}`
              : 'Mengembalikan perhitungan progres ke mode otomatis checklist',
          createdAt: serverTimestamp(),
        });
        updated = mapWorkItem(input.workId, {
          ...ex,
          progressMode: input.progressMode,
          manualProgress: pct,
          manualProgressNote: (input.note || '').trim().slice(0, 500),
          version: nextVer,
          updatedAt: new Date().toISOString(),
        });
      });
      return updated!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, `users/${uid}/works/${input.workId}`);
    }
  },

  async updateWorkFolders(workId: string, folders: WorkVirtualFolder[]): Promise<void> {
    const { uid } = requireUid();
    try {
      await setDoc(
        doc(db, 'users', uid, 'works', workId),
        {
          folderStructure: folders.map((f, idx) => ({
            id: f.id,
            name: f.name.trim().slice(0, 100) || `Folder ${idx + 1}`,
            sortOrder: idx + 1,
          })),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        },
        { merge: true },
      );
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, `users/${uid}/works/${workId}`);
    }
  },

  async updateWorkBudgetRevision(input: {
    workId: string;
    items: WorkEstimatedCostItem[];
    reason: string;
  }): Promise<{ estimatedCostAmount: number; items: WorkEstimatedCostItem[]; revision: WorkBudgetRevision }> {
    const { uid, actorName } = requireUid();
    const cleanItems = sanitizeEstimatedItems(input.items);
    const newTotal = calculateEstimatedModalTotal(cleanItems);
    const workRef = doc(db, 'users', uid, 'works', input.workId);
    const revId = createId('brev');
    const revRef = doc(db, 'users', uid, 'works', input.workId, 'budgets', revId);

    try {
      let result: { estimatedCostAmount: number; items: WorkEstimatedCostItem[]; revision: WorkBudgetRevision } | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(workRef);
        if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Pekerjaan tidak ditemukan.');
        const ex = snap.data();
        const prevTotal = typeof ex.estimatedCostAmount === 'number' ? ex.estimatedCostAmount : 0;
        const nextVer = (typeof ex.version === 'number' ? ex.version : 1) + 1;

        tx.update(workRef, {
          estimatedCostItems: cleanItems,
          estimatedCostAmount: newTotal,
          version: nextVer,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });

        tx.set(revRef, {
          ownerId: uid,
          id: revId,
          workId: input.workId,
          previousAmount: prevTotal,
          newAmount: newTotal,
          items: cleanItems,
          reason: (input.reason || 'Penyesuaian anggaran modal').trim().slice(0, 400),
          changedBy: actorName,
          changedAt: serverTimestamp(),
        });

        const actId = createId('act');
        tx.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId: input.workId,
          eventType: 'BUDGET_UPDATED',
          actorUid: uid,
          actorName,
          previousValue: String(prevTotal),
          newValue: String(newTotal),
          referenceId: revId,
          description: `Memperbarui estimasi anggaran modal (${prevTotal} -> ${newTotal}): ${input.reason || 'Revisi anggaran'}`,
          createdAt: serverTimestamp(),
        });

        result = {
          estimatedCostAmount: newTotal,
          items: cleanItems,
          revision: {
            id: revId,
            workId: input.workId,
            previousAmount: prevTotal,
            newAmount: newTotal,
            items: cleanItems,
            reason: (input.reason || 'Penyesuaian anggaran modal').trim().slice(0, 400),
            changedBy: actorName,
            changedAt: new Date().toISOString(),
          },
        };
      });
      return result!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, `users/${uid}/works/${input.workId}`);
    }
  },

  // -------------------------------------------------------------------------
  // CHECKLIST CRUD & REORDER
  // -------------------------------------------------------------------------

  async saveChecklistItem(input: {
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
    const { uid, actorName } = requireUid();
    const id = input.id?.trim() || createId('chk');
    const ref = doc(db, 'users', uid, 'works', input.workId, 'checklists', id);
    const title = input.title.trim().slice(0, 200);
    if (!title) {
      throw new StoreError(400, 'VALIDATION_ERROR', 'Judul item checklist wajib diisi.');
    }

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const ex = isUpdate ? snap.data() : null;
      const completedAt =
        input.status === 'COMPLETED'
          ? (typeof ex?.completedAt === 'string' && ex.completedAt ? ex.completedAt : getJakartaTodayIso())
          : null;

      const batch = writeBatch(db);
      const payload = {
        ownerId: uid,
        id,
        workId: input.workId,
        groupId: input.groupId || 'grp_persyaratan',
        groupName: input.groupName.trim().slice(0, 120) || 'Pengumpulan Persyaratan',
        title,
        description: (input.description || '').trim().slice(0, 1000),
        isRequired: Boolean(input.isRequired),
        requiresVerification: Boolean(input.requiresVerification),
        status: input.status,
        assigneeId: String(input.assigneeId || '').slice(0, 128),
        dueDate: input.dueDate && isValidIsoDate(input.dueDate) ? input.dueDate : '',
        completedAt,
        documentRefs: input.documentRefs ?? (Array.isArray(ex?.documentRefs) ? (ex!.documentRefs as string[]) : []),
        notes: (input.notes || '').trim().slice(0, 1000),
        sortOrder:
          typeof input.sortOrder === 'number'
            ? input.sortOrder
            : typeof ex?.sortOrder === 'number'
              ? ex.sortOrder
              : Date.now(),
        createdAt: isUpdate ? ex!.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(ref, payload);
      batch.update(doc(db, 'users', uid, 'works', input.workId), {
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      const wasCompleted = ex?.status === 'COMPLETED';
      if (!isUpdate || (!wasCompleted && input.status === 'COMPLETED')) {
        const actId = createId('act');
        batch.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId: input.workId,
          eventType: !isUpdate ? 'CHECKLIST_ADDED' : 'CHECKLIST_COMPLETED',
          actorUid: uid,
          actorName,
          previousValue: isUpdate ? String(ex?.status || '') : '',
          newValue: input.status,
          referenceId: id,
          description: !isUpdate
            ? `Menambahkan checklist "${title}"`
            : `Menyelesaikan checklist "${title}"`,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      return mapChecklist(id, input.workId, {
        ...payload,
        createdAt: isUpdate ? tsToIso(ex!.createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/works/${input.workId}/checklists/${id}`);
    }
  },

  async deleteChecklistItem(workId: string, checklistId: string): Promise<void> {
    const { uid } = requireUid();
    try {
      await deleteDoc(doc(db, 'users', uid, 'works', workId, 'checklists', checklistId));
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/works/${workId}/checklists/${checklistId}`);
    }
  },

  async reorderChecklists(workId: string, orderedItems: Array<{ id: string; groupId?: string; groupName?: string; sortOrder: number }>): Promise<void> {
    const { uid } = requireUid();
    try {
      const batch = writeBatch(db);
      for (const item of orderedItems) {
        const patch: Record<string, unknown> = {
          sortOrder: item.sortOrder,
          updatedAt: serverTimestamp(),
        };
        if (item.groupId) patch.groupId = item.groupId;
        if (item.groupName) patch.groupName = item.groupName;
        batch.update(doc(db, 'users', uid, 'works', workId, 'checklists', item.id), patch);
      }
      await batch.commit();
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/works/${workId}/checklists`);
    }
  },

  async applyChecklistTemplateItems(
    workId: string,
    templateItems: WorkTemplate['checklistItems'],
    defaultAssigneeId: string,
    receivedDate: string,
  ): Promise<WorkChecklistItem[]> {
    const { uid, actorName } = requireUid();
    try {
      const batch = writeBatch(db);
      const created: WorkChecklistItem[] = [];
      const nowIso = new Date().toISOString();

      for (const item of templateItems) {
        const chkId = createId('chk');
        const payload = {
          ownerId: uid,
          id: chkId,
          workId,
          groupId: item.groupId,
          groupName: item.groupName,
          title: item.title,
          description: item.description,
          isRequired: item.isRequired,
          requiresVerification: item.requiresVerification,
          status: 'NOT_STARTED' as ChecklistStatus,
          assigneeId: defaultAssigneeId,
          dueDate:
            typeof item.relativeDueDays === 'number' && isValidIsoDate(receivedDate)
              ? (() => {
                  const [y, m, d] = receivedDate.split('-').map(Number);
                  const dt = new Date(Date.UTC(y, m - 1, d + item.relativeDueDays));
                  return dt.toISOString().slice(0, 10);
                })()
              : '',
          completedAt: null,
          documentRefs: [],
          notes: '',
          sortOrder: item.sortOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'users', uid, 'works', workId, 'checklists', chkId), payload);
        created.push(mapChecklist(chkId, workId, { ...payload, createdAt: nowIso, updatedAt: nowIso }));
      }

      const actId = createId('act');
      batch.set(doc(db, 'users', uid, 'works', workId, 'activities', actId), {
        ownerId: uid,
        id: actId,
        workId,
        eventType: 'CHECKLIST_ADDED',
        actorUid: uid,
        actorName,
        previousValue: '',
        newValue: `${created.length} item`,
        referenceId: workId,
        description: `Menambahkan ${created.length} item checklist dari template`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      return created;
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/works/${workId}/checklists`);
    }
  },

  // -------------------------------------------------------------------------
  // WORK DOCUMENT METADATA, VERSIONS, VERIFICATION & CHECKLIST LINKING
  // -------------------------------------------------------------------------

  async saveUploadedWorkDocument(input: {
    workId: string;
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
    notes?: string;
    linkChecklistId?: string;
  }): Promise<WorkDocument> {
    const { uid, actorName } = requireUid();
    const docRef = doc(db, 'users', uid, 'works', input.workId, 'documents', input.documentId);
    const verRef = doc(
      db,
      'users',
      uid,
      'works',
      input.workId,
      'documents',
      input.documentId,
      'versions',
      input.versionId,
    );

    try {
      const batch = writeBatch(db);
      const linkedChecklistIds = input.linkChecklistId ? [input.linkChecklistId] : [];
      const payload = {
        ownerId: uid,
        id: input.documentId,
        workId: input.workId,
        originalFileName: sanitizeUploadFileName(input.originalFileName),
        displayName: (input.displayName || input.originalFileName).trim().slice(0, 200),
        fileExtension: input.fileExtension.toLowerCase().slice(0, 12),
        mimeType: input.mimeType.slice(0, 120),
        fileSize: Math.max(1, Math.round(input.fileSize)),
        categoryId: input.categoryId,
        categoryNameSnapshot: input.categoryNameSnapshot,
        folderId: input.folderId,
        currentVersionId: input.versionId,
        currentVersionNumber: 1,
        currentStoragePath: input.storagePath,
        verificationStatus: 'UNVERIFIED' as WorkVerificationStatus,
        verificationNotes: '',
        verifiedAt: null,
        verifiedBy: null,
        linkedChecklistIds,
        uploadStatus: 'LINKED' as WorkUploadStatus,
        notes: (input.notes || '').trim().slice(0, 1000),
        isArchived: false,
        uploadedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(docRef, payload);

      batch.set(verRef, {
        ownerId: uid,
        id: input.versionId,
        documentId: input.documentId,
        versionNumber: 1,
        storagePath: input.storagePath,
        fileSize: Math.max(1, Math.round(input.fileSize)),
        mimeType: input.mimeType.slice(0, 120),
        sha256: input.sha256,
        versionNotes: 'Versi awal (v1)',
        uploadedBy: uid,
        uploadedAt: serverTimestamp(),
      });

      if (input.linkChecklistId) {
        const chkRef = doc(db, 'users', uid, 'works', input.workId, 'checklists', input.linkChecklistId);
        const chkSnap = await getDoc(chkRef);
        if (chkSnap.exists()) {
          const existingRefs = Array.isArray(chkSnap.data().documentRefs)
            ? (chkSnap.data().documentRefs as string[])
            : [];
          if (!existingRefs.includes(input.documentId)) {
            batch.update(chkRef, {
              documentRefs: [...existingRefs, input.documentId],
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      batch.update(doc(db, 'users', uid, 'works', input.workId), {
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      const actId = createId('act');
      batch.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
        ownerId: uid,
        id: actId,
        workId: input.workId,
        eventType: 'DOCUMENT_UPLOADED',
        actorUid: uid,
        actorName,
        previousValue: '',
        newValue: payload.displayName,
        referenceId: input.documentId,
        description: `Mengunggah dokumen "${payload.displayName}" (${input.categoryNameSnapshot})`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      const nowIso = new Date().toISOString();
      return mapWorkDoc(input.documentId, input.workId, {
        ...payload,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/works/${input.workId}/documents/${input.documentId}`);
    }
  },

  async saveNewDocumentVersion(input: {
    workId: string;
    documentId: string;
    versionId: string;
    storagePath: string;
    fileSize: number;
    mimeType: string;
    sha256: string;
    versionNotes: string;
  }): Promise<WorkDocument> {
    const { uid, actorName } = requireUid();
    const docRef = doc(db, 'users', uid, 'works', input.workId, 'documents', input.documentId);
    const verRef = doc(
      db,
      'users',
      uid,
      'works',
      input.workId,
      'documents',
      input.documentId,
      'versions',
      input.versionId,
    );

    try {
      let updatedDoc: WorkDocument | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Metadata dokumen tidak ditemukan.');
        const ex = snap.data();
        const nextVerNum = (typeof ex.currentVersionNumber === 'number' ? ex.currentVersionNumber : 1) + 1;

        tx.update(docRef, {
          currentVersionId: input.versionId,
          currentVersionNumber: nextVerNum,
          currentStoragePath: input.storagePath,
          fileSize: Math.max(1, Math.round(input.fileSize)),
          mimeType: input.mimeType.slice(0, 120),
          verificationStatus: 'UNVERIFIED',
          updatedAt: serverTimestamp(),
        });

        tx.set(verRef, {
          ownerId: uid,
          id: input.versionId,
          documentId: input.documentId,
          versionNumber: nextVerNum,
          storagePath: input.storagePath,
          fileSize: Math.max(1, Math.round(input.fileSize)),
          mimeType: input.mimeType.slice(0, 120),
          sha256: input.sha256,
          versionNotes: (input.versionNotes || `Pembaruan versi v${nextVerNum}`).trim().slice(0, 500),
          uploadedBy: uid,
          uploadedAt: serverTimestamp(),
        });

        const actId = createId('act');
        tx.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId: input.workId,
          eventType: 'DOCUMENT_VERSION_UPDATED',
          actorUid: uid,
          actorName,
          previousValue: `v${nextVerNum - 1}`,
          newValue: `v${nextVerNum}`,
          referenceId: input.documentId,
          description: `Mengunggah versi baru v${nextVerNum} untuk "${String(ex.displayName || '')}"`,
          createdAt: serverTimestamp(),
        });

        updatedDoc = mapWorkDoc(input.documentId, input.workId, {
          ...ex,
          currentVersionId: input.versionId,
          currentVersionNumber: nextVerNum,
          currentStoragePath: input.storagePath,
          fileSize: Math.max(1, Math.round(input.fileSize)),
          mimeType: input.mimeType.slice(0, 120),
          verificationStatus: 'UNVERIFIED',
          updatedAt: new Date().toISOString(),
        });
      });
      return updatedDoc!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, `users/${uid}/works/${input.workId}/documents/${input.documentId}`);
    }
  },

  async updateWorkDocumentMetadata(input: {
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
    const { uid, actorName } = requireUid();
    const docRef = doc(db, 'users', uid, 'works', input.workId, 'documents', input.documentId);

    try {
      let result: WorkDocument | null = null;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        if (!snap.exists()) throw new StoreError(404, 'NOT_FOUND', 'Dokumen tidak ditemukan.');
        const ex = snap.data();

        const nextFields: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (input.patch.displayName !== undefined) {
          nextFields.displayName = input.patch.displayName.trim().slice(0, 200);
        }
        if (input.patch.categoryId !== undefined) nextFields.categoryId = input.patch.categoryId;
        if (input.patch.categoryNameSnapshot !== undefined) {
          nextFields.categoryNameSnapshot = input.patch.categoryNameSnapshot;
        }
        if (input.patch.folderId !== undefined) nextFields.folderId = input.patch.folderId;
        if (input.patch.notes !== undefined) nextFields.notes = input.patch.notes.trim().slice(0, 1000);
        if (input.patch.isArchived !== undefined) nextFields.isArchived = Boolean(input.patch.isArchived);
        if (input.patch.linkedChecklistIds !== undefined) {
          nextFields.linkedChecklistIds = input.patch.linkedChecklistIds.slice(0, 50);
        }
        if (input.patch.verificationStatus !== undefined) {
          nextFields.verificationStatus = input.patch.verificationStatus;
          nextFields.verificationNotes = (input.patch.verificationNotes ?? ex.verificationNotes ?? '')
            .toString()
            .trim()
            .slice(0, 1000);
          nextFields.verifiedAt = serverTimestamp();
          nextFields.verifiedBy = uid;

          const actId = createId('act');
          tx.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
            ownerId: uid,
            id: actId,
            workId: input.workId,
            eventType: 'DOCUMENT_VERIFIED',
            actorUid: uid,
            actorName,
            previousValue: String(ex.verificationStatus || 'UNVERIFIED'),
            newValue: input.patch.verificationStatus,
            referenceId: input.documentId,
            description: `Status verifikasi dokumen "${String(ex.displayName || '')}" -> ${input.patch.verificationStatus}`,
            createdAt: serverTimestamp(),
          });
        }

        tx.update(docRef, nextFields);
        result = mapWorkDoc(input.documentId, input.workId, {
          ...ex,
          ...nextFields,
          verifiedAt:
            input.patch.verificationStatus !== undefined
              ? new Date().toISOString()
              : ex.verifiedAt,
          updatedAt: new Date().toISOString(),
        });
      });
      return result!;
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, `users/${uid}/works/${input.workId}/documents/${input.documentId}`);
    }
  },

  async linkDocumentToChecklist(input: {
    workId: string;
    documentId: string;
    checklistId: string;
    link: boolean;
  }): Promise<void> {
    const { uid } = requireUid();
    const docRef = doc(db, 'users', uid, 'works', input.workId, 'documents', input.documentId);
    const chkRef = doc(db, 'users', uid, 'works', input.workId, 'checklists', input.checklistId);

    try {
      await runTransaction(db, async (tx) => {
        const [dSnap, cSnap] = await Promise.all([tx.get(docRef), tx.get(chkRef)]);
        if (!dSnap.exists() || !cSnap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Dokumen atau item checklist tidak ditemukan.');
        }
        const curLinkedChecklistIds = Array.isArray(dSnap.data().linkedChecklistIds)
          ? (dSnap.data().linkedChecklistIds as string[])
          : [];
        const curDocRefs = Array.isArray(cSnap.data().documentRefs)
          ? (cSnap.data().documentRefs as string[])
          : [];

        const nextLinkedChecklistIds = input.link
          ? Array.from(new Set([...curLinkedChecklistIds, input.checklistId]))
          : curLinkedChecklistIds.filter((id) => id !== input.checklistId);

        const nextDocRefs = input.link
          ? Array.from(new Set([...curDocRefs, input.documentId]))
          : curDocRefs.filter((id) => id !== input.documentId);

        tx.update(docRef, { linkedChecklistIds: nextLinkedChecklistIds, updatedAt: serverTimestamp() });
        tx.update(chkRef, { documentRefs: nextDocRefs, updatedAt: serverTimestamp() });
      });
    } catch (err) {
      mapFailure(err, OperationType.UPDATE, `users/${uid}/works/${input.workId}`);
    }
  },

  async deleteWorkDocumentPermanent(input: {
    workId: string;
    documentId: string;
  }): Promise<void> {
    const { uid } = requireUid();
    try {
      const vSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'works', input.workId, 'documents', input.documentId, 'versions'),
          where('ownerId', '==', uid),
        ),
      );
      const storagePaths = vSnap.docs
        .map((v) => String(v.data().storagePath || ''))
        .filter(Boolean);

      const batch = writeBatch(db);
      for (const vDoc of vSnap.docs) {
        batch.delete(vDoc.ref);
      }
      batch.delete(doc(db, 'users', uid, 'works', input.workId, 'documents', input.documentId));
      await batch.commit();

      for (const p of storagePaths) {
        await deleteWorkStorageObjectSafe(p);
      }
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/works/${input.workId}/documents/${input.documentId}`);
    }
  },

  // -------------------------------------------------------------------------
  // NOTES & BLOCKERS
  // -------------------------------------------------------------------------

  async saveWorkNote(input: {
    id?: string;
    workId: string;
    title: string;
    content: string;
    noteType: WorkNoteType;
    noteDate: string;
    isPinned: boolean;
    attachmentNames?: string[];
  }): Promise<WorkNote> {
    const { uid, actorName } = requireUid();
    const id = input.id?.trim() || createId('note');
    const ref = doc(db, 'users', uid, 'works', input.workId, 'notes', id);
    const title = input.title.trim().slice(0, 200);
    if (!title) throw new StoreError(400, 'VALIDATION_ERROR', 'Judul catatan wajib diisi.');

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        workId: input.workId,
        title,
        content: (input.content || '').trim().slice(0, 4000),
        noteType: input.noteType || 'GENERAL',
        noteDate: isValidIsoDate(input.noteDate) ? input.noteDate : getJakartaTodayIso(),
        isPinned: Boolean(input.isPinned),
        attachmentNames: (input.attachmentNames || []).slice(0, 20),
        isArchived: false,
        createdBy: isUpdate ? String(snap.data().createdBy || actorName) : actorName,
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(ref, payload);
      if (!isUpdate) {
        const actId = createId('act');
        batch.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId: input.workId,
          eventType: 'NOTE_ADDED',
          actorUid: uid,
          actorName,
          previousValue: '',
          newValue: title,
          referenceId: id,
          description: `Menambahkan catatan internal "${title}"`,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return mapNote(id, input.workId, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/works/${input.workId}/notes/${id}`);
    }
  },

  async deleteWorkNote(workId: string, noteId: string): Promise<void> {
    const { uid } = requireUid();
    try {
      await deleteDoc(doc(db, 'users', uid, 'works', workId, 'notes', noteId));
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/works/${workId}/notes/${noteId}`);
    }
  },

  async saveWorkBlocker(input: {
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
    const { uid, actorName } = requireUid();
    const id = input.id?.trim() || createId('blk');
    const ref = doc(db, 'users', uid, 'works', input.workId, 'blockers', id);
    const title = input.title.trim().slice(0, 200);
    if (!title) throw new StoreError(400, 'VALIDATION_ERROR', 'Judul kendala wajib diisi.');

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        workId: input.workId,
        title,
        description: (input.description || '').trim().slice(0, 2000),
        cause: (input.cause || 'Menunggu Pihak Eksternal / Klien').trim().slice(0, 200),
        occurredDate: isValidIsoDate(input.occurredDate) ? input.occurredDate : getJakartaTodayIso(),
        assigneeId: String(input.assigneeId || '').slice(0, 128),
        followUpPlan: (input.followUpPlan || '').trim().slice(0, 1000),
        targetResolutionDate:
          input.targetResolutionDate && isValidIsoDate(input.targetResolutionDate)
            ? input.targetResolutionDate
            : '',
        status: input.status || 'OPEN',
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(ref, payload);
      const actId = createId('act');
      batch.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
        ownerId: uid,
        id: actId,
        workId: input.workId,
        eventType: 'BLOCKER_UPDATED',
        actorUid: uid,
        actorName,
        previousValue: isUpdate ? String(snap.data().status || '') : '',
        newValue: payload.status,
        referenceId: id,
        description: `${isUpdate ? 'Memperbarui' : 'Mencatat'} kendala "${title}" (${payload.status})`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return mapBlocker(id, input.workId, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/works/${input.workId}/blockers/${id}`);
    }
  },

  async deleteWorkBlocker(workId: string, blockerId: string): Promise<void> {
    const { uid } = requireUid();
    try {
      await deleteDoc(doc(db, 'users', uid, 'works', workId, 'blockers', blockerId));
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/works/${workId}/blockers/${blockerId}`);
    }
  },

  // -------------------------------------------------------------------------
  // INVOICE LINKING & NON-DOUBLE-COUNTING WORK ACTUAL COSTS
  // -------------------------------------------------------------------------

  async linkInvoiceToWork(workId: string, invoiceId: string): Promise<WorkInvoiceLink> {
    const { uid, actorName } = requireUid();
    const invRef = doc(db, 'users', uid, 'documents', invoiceId);
    const lockRef = doc(db, 'users', uid, 'workInvoiceLocks', invoiceId);
    const linkRef = doc(db, 'users', uid, 'works', workId, 'invoiceLinks', invoiceId);

    try {
      let createdLink: WorkInvoiceLink | null = null;
      await runTransaction(db, async (tx) => {
        const [invSnap, lockSnap] = await Promise.all([tx.get(invRef), tx.get(lockRef)]);
        if (!invSnap.exists()) {
          throw new StoreError(404, 'NOT_FOUND', 'Dokumen tidak ditemukan.');
        }
        const invData = invSnap.data();
        if (lockSnap.exists()) {
          const lockWorkId = String(lockSnap.data().workId || '');
          if (lockWorkId && lockWorkId !== workId) {
            throw new StoreError(
              409,
              'INVOICE_ALREADY_LINKED',
              'Dokumen Invoice ini sudah terhubung dengan pekerjaan lain. Satu Invoice hanya boleh terhubung ke satu pekerjaan utama agar omzet dan biaya tidak terhitung ganda.',
            );
          }
        }

        tx.set(lockRef, {
          ownerId: uid,
          invoiceId,
          workId,
          lockedAt: serverTimestamp(),
        });

        tx.set(linkRef, {
          ownerId: uid,
          id: invoiceId,
          workId,
          invoiceId,
          linkedAt: serverTimestamp(),
          linkedBy: actorName,
          linkStatus: 'ACTIVE',
        });

        const actId = createId('act');
        tx.set(doc(db, 'users', uid, 'works', workId, 'activities', actId), {
          ownerId: uid,
          id: actId,
          workId,
          eventType: 'INVOICE_LINKED',
          actorUid: uid,
          actorName,
          previousValue: '',
          newValue: String(invData.letterNumber || invoiceId),
          referenceId: invoiceId,
          description: `Menghubungkan ${invData.type === 'KWITANSI' ? 'Kwitansi' : 'Invoice'} ${String(invData.letterNumber || '(Draft)')}`,
          createdAt: serverTimestamp(),
        });

        createdLink = {
          id: invoiceId,
          workId,
          invoiceId,
          linkedAt: new Date().toISOString(),
          linkedBy: actorName,
          linkStatus: 'ACTIVE',
        };
      });
      return createdLink!;
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/works/${workId}/invoiceLinks/${invoiceId}`);
    }
  },

  async unlinkInvoiceFromWork(workId: string, invoiceId: string): Promise<void> {
    const { uid } = requireUid();
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'users', uid, 'works', workId, 'invoiceLinks', invoiceId));
      batch.delete(doc(db, 'users', uid, 'workInvoiceLocks', invoiceId));
      await batch.commit();
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/works/${workId}/invoiceLinks/${invoiceId}`);
    }
  },

  async saveWorkActualCost(input: {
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
    const { uid, actorName } = requireUid();
    const id = input.id?.trim() || createId('wcost');
    const amount = Math.max(1, Math.round(Number(input.amount || 0)));
    const name = input.name.trim().slice(0, 180);
    if (!name) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama biaya wajib diisi.');

    const cleanAllocs = (input.allocations || []).filter((a) => a.invoiceId && a.amount > 0);
    const allocCheck = validateWorkCostAllocations(amount, cleanAllocs);
    if (!allocCheck.valid) {
      throw new StoreError(400, 'INVALID_ALLOCATION', allocCheck.error || 'Alokasi melebihi nilai biaya asal.');
    }

    const costStatus: WorkActualCostStatus =
      allocCheck.totalAllocated === 0
        ? 'TERCATAT'
        : allocCheck.totalAllocated < amount
          ? 'TERALOKASI_SEBAGIAN'
          : 'TERALOKASI_PENUH';

    const ref = doc(db, 'users', uid, 'workActualCosts', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        workId: input.workId,
        categoryId: input.categoryId,
        categoryName: input.categoryName.trim().slice(0, 100),
        name,
        amount,
        expenseDate: isValidIsoDate(input.expenseDate) ? input.expenseDate : getJakartaTodayIso(),
        paymentMethod: (input.paymentMethod || 'Transfer Bank').trim().slice(0, 80),
        note: (input.note || '').trim().slice(0, 1000),
        proofDocumentId: String(input.proofDocumentId || '').slice(0, 128),
        invoiceId: String(input.invoiceId || (cleanAllocs[0]?.invoiceId || '')).slice(0, 128),
        allocations: cleanAllocs,
        costStatus,
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(ref, payload);

      const actId = createId('act');
      batch.set(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
        ownerId: uid,
        id: actId,
        workId: input.workId,
        eventType: isUpdate ? 'MODAL_COST_UPDATED' : 'MODAL_COST_RECORDED',
        actorUid: uid,
        actorName,
        previousValue: isUpdate ? String(snap.data().amount || 0) : '',
        newValue: String(amount),
        referenceId: id,
        description: `${isUpdate ? 'Memperbarui' : 'Mencatat'} biaya modal "${name}" (${input.categoryName})`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      return mapActualCost(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workActualCosts/${id}`);
    }
  },

  async deleteWorkActualCost(workId: string, costId: string): Promise<void> {
    const { uid } = requireUid();
    try {
      await deleteDoc(doc(db, 'users', uid, 'workActualCosts', costId));
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/workActualCosts/${costId}`);
    }
  },

  // -------------------------------------------------------------------------
  // CONTACTS (CRM), ASSIGNEES (PIC), CATEGORIES, STATUSES, WORKFLOWS, TEMPLATES
  // -------------------------------------------------------------------------

  async saveWorkContact(input: {
    id?: string;
    clientType: WorkClientType;
    name: string;
    contactPerson: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
  }): Promise<WorkContact> {
    const { uid } = requireUid();
    const cleanName = input.name.trim().replace(/\s+/g, ' ').slice(0, 200);
    if (!cleanName) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama klien wajib diisi.');

    const norm = normalizeWhitespaceAndCase(cleanName);
    const id = input.id?.trim() || createId('wcli');
    const ref = doc(db, 'users', uid, 'workContacts', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        clientType: input.clientType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL',
        name: cleanName,
        normalizedName: norm,
        contactPerson: (input.contactPerson || '').trim().slice(0, 160),
        phone: (input.phone || '').trim().slice(0, 60),
        email: (input.email || '').trim().slice(0, 160),
        address: (input.address || '').trim().slice(0, 500),
        notes: (input.notes || '').trim().slice(0, 1000),
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapContact(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workContacts/${id}`);
    }
  },

  async saveWorkAssignee(input: {
    id?: string;
    name: string;
    roleTitle: string;
    contactInfo: string;
    isActive: boolean;
  }): Promise<WorkAssignee> {
    const { uid } = requireUid();
    const cleanName = input.name.trim().slice(0, 120);
    if (!cleanName) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama PIC wajib diisi.');
    const id = input.id?.trim() || createId('pic');
    const ref = doc(db, 'users', uid, 'workAssignees', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        name: cleanName,
        normalizedName: normalizeWhitespaceAndCase(cleanName),
        roleTitle: (input.roleTitle || '').trim().slice(0, 120),
        contactInfo: (input.contactInfo || '').trim().slice(0, 120),
        isActive: input.isActive !== false,
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapAssignee(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workAssignees/${id}`);
    }
  },

  async saveWorkCategory(input: {
    id?: string;
    groupName: WorkServiceGroup;
    name: string;
    workflowId: string;
    isActive: boolean;
    sortOrder?: number;
  }): Promise<WorkCategory> {
    const { uid } = requireUid();
    const cleanName = input.name.trim().slice(0, 120);
    if (!cleanName) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama jenis layanan wajib diisi.');
    const id = input.id?.trim() || createId('wcat');
    const ref = doc(db, 'users', uid, 'workCategories', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const ex = isUpdate ? snap.data() : null;
      const payload = {
        ownerId: uid,
        id,
        groupName: input.groupName || 'Lainnya',
        name: cleanName,
        normalizedName: normalizeWhitespaceAndCase(cleanName),
        workflowId: input.workflowId || 'wf_default',
        isDefault: isUpdate ? Boolean(ex?.isDefault) : false,
        isActive: input.isActive !== false,
        sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : Number(ex?.sortOrder ?? 99),
        createdAt: isUpdate ? ex!.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapCategory(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(ex!.createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workCategories/${id}`);
    }
  },

  async saveWorkStatus(input: {
    id?: string;
    name: string;
    classification: WorkStatusClassification;
    color: WorkStatusColor;
    sortOrder: number;
    isActive: boolean;
  }): Promise<WorkStatus> {
    const { uid } = requireUid();
    const cleanName = input.name.trim().slice(0, 100);
    if (!cleanName) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama status wajib diisi.');
    const id = input.id?.trim() || createId('st');
    const ref = doc(db, 'users', uid, 'workStatuses', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const ex = isUpdate ? snap.data() : null;
      const payload = {
        ownerId: uid,
        id,
        name: cleanName,
        normalizedName: normalizeWhitespaceAndCase(cleanName),
        classification: input.classification,
        color: input.color,
        sortOrder: Math.max(0, Math.round(input.sortOrder)),
        isDefault: isUpdate ? Boolean(ex?.isDefault) : false,
        isActive: input.isActive !== false,
        isInitialDefault: isUpdate ? Boolean(ex?.isInitialDefault) : false,
        isCompletedDefault: isUpdate ? Boolean(ex?.isCompletedDefault) : input.classification === 'COMPLETED',
        isCancelledDefault: isUpdate ? Boolean(ex?.isCancelledDefault) : input.classification === 'CANCELLED',
        createdAt: isUpdate ? ex!.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapStatus(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(ex!.createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workStatuses/${id}`);
    }
  },

  async saveWorkWorkflow(input: Omit<WorkWorkflow, 'createdAt' | 'updatedAt'>): Promise<WorkWorkflow> {
    const { uid } = requireUid();
    const id = input.id?.trim() || createId('wf');
    const ref = doc(db, 'users', uid, 'workWorkflows', id);
    const cleanName = input.name.trim().slice(0, 120);
    if (!cleanName) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama workflow wajib diisi.');

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        name: cleanName,
        description: (input.description || '').trim().slice(0, 300),
        statusIds: input.statusIds.slice(0, 30),
        initialStatusId: input.initialStatusId,
        completedStatusIds: input.completedStatusIds.slice(0, 10),
        cancelledStatusIds: input.cancelledStatusIds.slice(0, 10),
        categoryIds: input.categoryIds.slice(0, 50),
        isDefault: Boolean(input.isDefault),
        isActive: input.isActive !== false,
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapWorkflow(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workWorkflows/${id}`);
    }
  },

  async saveWorkDocumentCategory(input: {
    id?: string;
    name: string;
    defaultFolderId: string;
    isActive: boolean;
    sortOrder?: number;
  }): Promise<WorkDocumentCategory> {
    const { uid } = requireUid();
    const cleanName = input.name.trim().slice(0, 100);
    if (!cleanName) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama kategori dokumen wajib diisi.');
    const id = input.id?.trim() || createId('dcat');
    const ref = doc(db, 'users', uid, 'workDocumentCategories', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const ex = isUpdate ? snap.data() : null;
      const payload = {
        ownerId: uid,
        id,
        name: cleanName,
        normalizedName: normalizeWhitespaceAndCase(cleanName),
        defaultFolderId: input.defaultFolderId || 'fld_08_lainnya',
        isDefault: isUpdate ? Boolean(ex?.isDefault) : false,
        isActive: input.isActive !== false,
        sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : Number(ex?.sortOrder ?? 99),
        createdAt: isUpdate ? ex!.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapDocumentCategory(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(ex!.createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workDocumentCategories/${id}`);
    }
  },

  async saveWorkTemplate(
    input: Omit<WorkTemplate, 'createdAt' | 'updatedAt'>,
  ): Promise<WorkTemplate> {
    const { uid } = requireUid();
    const cleanName = input.name.trim().slice(0, 120);
    if (!cleanName) throw new StoreError(400, 'VALIDATION_ERROR', 'Nama template wajib diisi.');
    const id = input.id?.trim() || createId('wtpl');
    const ref = doc(db, 'users', uid, 'workTemplates', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        name: cleanName,
        workCategoryId: input.workCategoryId || 'wcat_lainnya',
        description: (input.description || '').trim().slice(0, 500),
        estimatedDurationDays: Math.max(1, Math.round(Number(input.estimatedDurationDays || 7))),
        estimatedServiceValue: Math.max(0, Math.round(Number(input.estimatedServiceValue || 0))),
        estimatedCostItems: sanitizeEstimatedItems(input.estimatedCostItems),
        defaultPriority: input.defaultPriority || 'NORMAL',
        workflowId: input.workflowId || 'wf_default',
        checklistItems: input.checklistItems.slice(0, 60),
        documentCategoryIds: input.documentCategoryIds.slice(0, 30),
        folderStructure:
          input.folderStructure.length > 0
            ? input.folderStructure
            : DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
        reminderConfig: input.reminderConfig || { ...DEFAULT_REMINDER_CONFIG },
        isDefault: isUpdate ? Boolean(snap.data().isDefault) : false,
        isActive: input.isActive !== false,
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapTemplate(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workTemplates/${id}`);
    }
  },

  async deleteWorkTemplate(templateId: string, usedInWorksCount: number): Promise<void> {
    const { uid } = requireUid();
    if (usedInWorksCount > 0) {
      throw new StoreError(
        400,
        'TEMPLATE_IN_USE',
        'Template ini sudah pernah digunakan oleh pekerjaan. Nonaktifkan template daripada menghapus permanen.',
      );
    }
    try {
      await deleteDoc(doc(db, 'users', uid, 'workTemplates', templateId));
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/workTemplates/${templateId}`);
    }
  },

  // -------------------------------------------------------------------------
  // CALENDAR EVENTS & REMINDERS
  // -------------------------------------------------------------------------

  async saveWorkCalendarEvent(input: {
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
    const { uid } = requireUid();
    const id = input.id?.trim() || createId('ev');
    const title = input.title.trim().slice(0, 200);
    if (!title) throw new StoreError(400, 'VALIDATION_ERROR', 'Judul agenda wajib diisi.');
    const ref = doc(db, 'users', uid, 'workCalendarEvents', id);

    try {
      const snap = await getDoc(ref);
      const isUpdate = snap.exists();
      const payload = {
        ownerId: uid,
        id,
        title,
        agendaType: input.agendaType || 'CUSTOM',
        workId: String(input.workId || '').slice(0, 128),
        eventDate: isValidIsoDate(input.eventDate) ? input.eventDate : getJakartaTodayIso(),
        startTime: (input.startTime || '09:00').slice(0, 10),
        endTime: (input.endTime || '').slice(0, 10),
        location: (input.location || '').trim().slice(0, 200),
        assigneeId: String(input.assigneeId || '').slice(0, 128),
        notes: (input.notes || '').trim().slice(0, 1000),
        status: input.status || 'TERJADWAL',
        createdAt: isUpdate ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return mapCalendarEvent(id, {
        ...payload,
        createdAt: isUpdate ? tsToIso(snap.data().createdAt) : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workCalendarEvents/${id}`);
    }
  },

  async deleteWorkCalendarEvent(eventId: string): Promise<void> {
    const { uid } = requireUid();
    try {
      await deleteDoc(doc(db, 'users', uid, 'workCalendarEvents', eventId));
    } catch (err) {
      mapFailure(err, OperationType.DELETE, `users/${uid}/workCalendarEvents/${eventId}`);
    }
  },

  async saveReminderStates(states: Array<{ id: string; isRead: boolean; snoozedUntil: string | null }>): Promise<void> {
    const { uid } = requireUid();
    try {
      const batch = writeBatch(db);
      for (const s of states.slice(0, 100)) {
        const safeId = s.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        batch.set(doc(db, 'users', uid, 'workReminders', safeId), {
          ownerId: uid,
          id: safeId,
          isRead: Boolean(s.isRead),
          snoozedUntil: s.snoozedUntil,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workReminders`);
    }
  },

  // -------------------------------------------------------------------------
  // SETTINGS & DASHBOARD PREFERENCES
  // -------------------------------------------------------------------------

  async saveWorkSettings(input: Omit<WorkSettings, 'updatedAt'>): Promise<WorkSettings> {
    const { uid } = requireUid();
    const safeMaxMb = Math.max(1, Math.min(10, Math.round(Number(input.maxUploadFileSizeMb || 10))));
    const allowedSet = new Set(ALLOWED_UPLOAD_EXTENSIONS.map((e) => e.toLowerCase()));
    const cleanExts = (input.allowedExtensions || [])
      .map((e) => e.toLowerCase())
      .filter((e) => allowedSet.has(e));

    const payload: Omit<WorkSettings, 'updatedAt'> = {
      workNumberPrefix: String(input.workNumberPrefix || 'NTR/WRK').trim().slice(0, 40) || 'NTR/WRK',
      autoNumberingEnabled: Boolean(input.autoNumberingEnabled),
      defaultView: input.defaultView || 'board',
      defaultPriority: input.defaultPriority || 'NORMAL',
      defaultWorkflowId: String(input.defaultWorkflowId || 'wf_default').slice(0, 128),
      defaultProgressMode: input.defaultProgressMode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC',
      deadlineWarningDays: Math.max(1, Math.min(30, Math.round(input.deadlineWarningDays || 3))),
      overBudgetWarningPercent: Math.max(10, Math.min(100, Math.round(input.overBudgetWarningPercent || 80))),
      staleWorkDaysThreshold: Math.max(1, Math.min(90, Math.round(input.staleWorkDaysThreshold || 7))),
      maxUploadFileSizeMb: safeMaxMb,
      allowedExtensions: cleanExts.length > 0 ? cleanExts : [...ALLOWED_UPLOAD_EXTENSIONS],
      requireVerificationBeforeComplete: Boolean(input.requireVerificationBeforeComplete),
      keepDocumentVersionsOnArchive: Boolean(input.keepDocumentVersionsOnArchive),
      retentionPolicyNote: String(input.retentionPolicyNote || '').trim().slice(0, 1000),
      defaultFolderStructure:
        Array.isArray(input.defaultFolderStructure) && input.defaultFolderStructure.length > 0
          ? input.defaultFolderStructure.slice(0, 30)
          : DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      defaultReminderConfig: input.defaultReminderConfig || { ...DEFAULT_REMINDER_CONFIG },
      enableInAppNotifications: Boolean(input.enableInAppNotifications),
      invoiceDueDaysAfterIssue: Math.max(1, Math.min(180, Math.round(input.invoiceDueDaysAfterIssue || 14))),
      showValueOnKanban: Boolean(input.showValueOnKanban),
      tablePreferences: input.tablePreferences,
    };

    try {
      await setDoc(doc(db, 'users', uid, 'workSettings', 'preferences'), {
        ownerId: uid,
        ...payload,
        updatedAt: serverTimestamp(),
      });
      return {
        ...payload,
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workSettings/preferences`);
    }
  },

  async saveWorkDashboardSettings(
    input: Omit<WorkDashboardSettings, 'updatedAt'>,
  ): Promise<WorkDashboardSettings> {
    const { uid } = requireUid();
    const cleanWidgets = input.widgets.slice(0, 30).map((w, idx) => ({
      id: w.id,
      kind: w.kind,
      title: w.title.slice(0, 120),
      visible: Boolean(w.visible),
      size: w.size,
      chartType: w.chartType,
      order: typeof w.order === 'number' ? w.order : idx + 1,
    }));

    try {
      await setDoc(doc(db, 'users', uid, 'workDashboardSettings', 'layout'), {
        ownerId: uid,
        activePreset: input.activePreset,
        visibleKpis: input.visibleKpis.slice(0, 30),
        widgets: cleanWidgets,
        defaultPeriod: input.defaultPeriod,
        defaultView: input.defaultView,
        updatedAt: serverTimestamp(),
      });
      return {
        ...input,
        widgets: cleanWidgets,
        updatedAt: new Date().toISOString(),
      };
    } catch (err) {
      mapFailure(err, OperationType.WRITE, `users/${uid}/workDashboardSettings/layout`);
    }
  },

  // -------------------------------------------------------------------------
  // EXPLICIT ACTIVITY LOGGER
  // -------------------------------------------------------------------------

  async appendWorkActivity(input: {
    workId: string;
    eventType: WorkActivityEventType;
    previousValue?: string;
    newValue?: string;
    referenceId?: string;
    description: string;
  }): Promise<WorkActivity> {
    const { uid, actorName } = requireUid();
    const actId = createId('act');
    try {
      await setDoc(doc(db, 'users', uid, 'works', input.workId, 'activities', actId), {
        ownerId: uid,
        id: actId,
        workId: input.workId,
        eventType: input.eventType,
        actorUid: uid,
        actorName,
        previousValue: (input.previousValue || '').slice(0, 300),
        newValue: (input.newValue || '').slice(0, 300),
        referenceId: (input.referenceId || '').slice(0, 128),
        description: input.description.slice(0, 600),
        createdAt: serverTimestamp(),
      });
      return {
        id: actId,
        workId: input.workId,
        eventType: input.eventType,
        actorUid: uid,
        actorName,
        previousValue: input.previousValue || '',
        newValue: input.newValue || '',
        referenceId: input.referenceId || '',
        description: input.description,
        createdAt: new Date().toISOString(),
      };
    } catch (err) {
      mapFailure(err, OperationType.CREATE, `users/${uid}/works/${input.workId}/activities/${actId}`);
    }
  },

  // Also ensure compatibility with DocumentSnapshot type if used externally
  _unusedTypeGuard(_s?: DocumentSnapshot<DocumentData>): void {
    void firestoreStore;
  },
};
