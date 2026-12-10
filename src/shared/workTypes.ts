import type {
  CapitalCostItem,
  EnrichedInvoiceFinancial,
  ExpenseCategory,
  FinancialPeriodPreset,
  NotaryDocument,
  NotaryProfile,
} from './types';

// ============================================================================
// STATUS, WORKFLOW & SERVICE CATEGORIES
// ============================================================================

export type WorkStatusClassification =
  | 'NOT_STARTED'
  | 'ACTIVE'
  | 'WAITING'
  | 'ON_HOLD'
  | 'COMPLETED'
  | 'CANCELLED';

export type WorkStatusColor =
  | 'slate'
  | 'amber'
  | 'blue'
  | 'purple'
  | 'cyan'
  | 'teal'
  | 'green'
  | 'gray'
  | 'red';

export type WorkPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type WorkServiceGroup =
  | 'Pendirian Badan Usaha'
  | 'Perubahan Badan Usaha'
  | 'Perizinan'
  | 'Perpajakan'
  | 'Pertanahan dan PPAT'
  | 'Perjanjian'
  | 'Administrasi Dokumen'
  | 'Lainnya';

export interface WorkCategory {
  id: string;
  groupName: WorkServiceGroup;
  name: string;
  normalizedName: string;
  workflowId: string;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkStatus {
  id: string;
  name: string;
  normalizedName: string;
  classification: WorkStatusClassification;
  color: WorkStatusColor;
  sortOrder: number;
  isDefault: boolean;
  isActive: boolean;
  isInitialDefault?: boolean;
  isCompletedDefault?: boolean;
  isCancelledDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkWorkflow {
  id: string;
  name: string;
  description: string;
  statusIds: string[];
  initialStatusId: string;
  completedStatusIds: string[];
  cancelledStatusIds: string[];
  categoryIds: string[];
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkStatusSnapshot {
  id: string;
  name: string;
  classification: WorkStatusClassification;
  color: WorkStatusColor;
}

export interface WorkWorkflowSnapshot {
  id: string;
  name: string;
  statusIds: string[];
}

// ============================================================================
// CLIENT CRM & PIC (ISOLATED FROM PAYMENT RECIPIENTS & AUTH)
// ============================================================================

export type WorkClientType = 'INDIVIDUAL' | 'COMPANY';

export interface WorkContact {
  id: string;
  clientType: WorkClientType;
  name: string;
  normalizedName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkClientSnapshot {
  id: string;
  clientType: WorkClientType;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

export interface WorkAssignee {
  id: string;
  name: string;
  normalizedName: string;
  roleTitle: string;
  contactInfo: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// VIRTUAL FOLDERS, DOCUMENT CATEGORIES, CHECKLISTS & FILE METADATA
// ============================================================================

export interface WorkVirtualFolder {
  id: string;
  name: string;
  sortOrder: number;
}

export interface WorkDocumentCategory {
  id: string;
  name: string;
  normalizedName: string;
  defaultFolderId: string;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type ChecklistStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'WAITING_REVIEW'
  | 'COMPLETED'
  | 'NEEDS_REVISION'
  | 'NOT_APPLICABLE';

export interface WorkChecklistItem {
  id: string;
  workId: string;
  groupId: string;
  groupName: string;
  title: string;
  description: string;
  isRequired: boolean;
  requiresVerification: boolean;
  status: ChecklistStatus;
  assigneeId: string;
  dueDate: string; // '' or YYYY-MM-DD
  completedAt: string | null;
  documentRefs: string[];
  notes: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type WorkVerificationStatus =
  | 'UNVERIFIED'
  | 'WAITING_REVIEW'
  | 'VERIFIED_INTERNAL'
  | 'NEEDS_REVISION'
  | 'REJECTED';

export type WorkUploadStatus =
  | 'PENDING'
  | 'UPLOADING'
  | 'UPLOADED'
  | 'FAILED'
  | 'LINKED'
  | 'PENDING_DELETE';

export interface WorkDocumentVersion {
  id: string;
  documentId: string;
  versionNumber: number;
  storagePath: string;
  fileSize: number;
  mimeType: string;
  sha256: string;
  versionNotes: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface WorkDocument {
  id: string;
  workId: string;
  originalFileName: string;
  displayName: string;
  fileExtension: string;
  mimeType: string;
  fileSize: number;
  categoryId: string;
  categoryNameSnapshot: string;
  folderId: string;
  currentVersionId: string;
  currentVersionNumber: number;
  currentStoragePath: string;
  verificationStatus: WorkVerificationStatus;
  verificationNotes: string;
  verifiedAt: string | null;
  verifiedBy: string | null;
  linkedChecklistIds: string[];
  uploadStatus: WorkUploadStatus;
  notes: string;
  isArchived: boolean;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// CORE WORK ENTITY
// ============================================================================

export type WorkProgressMode = 'AUTOMATIC' | 'MANUAL';

export interface WorkEstimatedCostItem {
  id: string;
  categoryId: string; // modal category ID or '__OTHER__'
  categoryName: string;
  amount: number;
  note: string;
}

export interface WorkReminderConfig {
  enabled: boolean;
  h7: boolean;
  h3: boolean;
  h1: boolean;
  onDeadline: boolean;
  overdue: boolean;
}

export interface WorkItem {
  id: string;
  workNumber: string;
  normalizedWorkNumber: string;
  workNumberKey: string;
  workName: string;
  workCategoryId: string;
  workCategoryNameSnapshot: string;
  workflowId: string;
  workflowSnapshot: WorkWorkflowSnapshot;
  templateId: string;
  clientId: string;
  clientSnapshot: WorkClientSnapshot;
  description: string;
  externalRef: string;
  tags: string[];
  internalNotes: string;
  additionalInfo: string;
  specialInstructions: string;
  initialObstacles: string;
  financialInternalNote: string;
  statusId: string;
  statusClassification: WorkStatusClassification;
  priority: WorkPriority;
  assigneeId: string;
  receivedDate: string; // YYYY-MM-DD (WIB)
  startDate: string; // '' or YYYY-MM-DD
  targetDate: string; // '' or YYYY-MM-DD
  followUpDate: string; // '' or YYYY-MM-DD
  completedAt: string | null; // YYYY-MM-DD
  estimatedServiceValue: number;
  agreedServiceValue: number | null;
  estimatedCostAmount: number;
  estimatedCostItems: WorkEstimatedCostItem[];
  progressMode: WorkProgressMode;
  manualProgress: number;
  manualProgressNote: string;
  folderStructure: WorkVirtualFolder[];
  reminderConfig: WorkReminderConfig;
  boardOrder: number;
  isDraft: boolean;
  isArchived: boolean;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

// ============================================================================
// NOTES, BLOCKERS, ACTIVITIES, INVOICE LINKS & ACTUAL WORK COSTS
// ============================================================================

export type WorkNoteType =
  | 'GENERAL'
  | 'CLIENT_COMM'
  | 'OBSTACLE'
  | 'FOLLOW_UP'
  | 'REVISION'
  | 'INTERNAL_DECISION'
  | 'ADDITIONAL_INFO';

export interface WorkNote {
  id: string;
  workId: string;
  title: string;
  content: string;
  noteType: WorkNoteType;
  noteDate: string;
  isPinned: boolean;
  attachmentNames: string[];
  isArchived: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkBlockerStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export interface WorkBlocker {
  id: string;
  workId: string;
  title: string;
  description: string;
  cause: string;
  occurredDate: string;
  assigneeId: string;
  followUpPlan: string;
  targetResolutionDate: string;
  status: WorkBlockerStatus;
  createdAt: string;
  updatedAt: string;
}

export type WorkActivityEventType =
  | 'WORK_CREATED'
  | 'WORK_EDITED'
  | 'STATUS_CHANGED'
  | 'PRIORITY_CHANGED'
  | 'PIC_CHANGED'
  | 'DEADLINE_CHANGED'
  | 'CHECKLIST_ADDED'
  | 'CHECKLIST_COMPLETED'
  | 'DOCUMENT_UPLOADED'
  | 'DOCUMENT_VERIFIED'
  | 'DOCUMENT_VERSION_UPDATED'
  | 'INVOICE_CREATED'
  | 'INVOICE_LINKED'
  | 'MODAL_COST_RECORDED'
  | 'MODAL_COST_UPDATED'
  | 'PAYMENT_RECORDED'
  | 'NOTE_ADDED'
  | 'BLOCKER_UPDATED'
  | 'BUDGET_UPDATED'
  | 'WORK_COMPLETED'
  | 'WORK_REOPENED'
  | 'WORK_ARCHIVED'
  | 'WORK_RESTORED'
  | 'WORK_DUPLICATED';

export interface WorkActivity {
  id: string;
  workId: string;
  eventType: WorkActivityEventType;
  actorUid: string;
  actorName: string;
  previousValue: string;
  newValue: string;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface WorkInvoiceLink {
  id: string; // deterministic: invoiceId
  workId: string;
  invoiceId: string;
  linkedAt: string;
  linkedBy: string;
  linkStatus: 'ACTIVE' | 'UNLINKED';
}

export interface WorkCostAllocation {
  invoiceId: string;
  amount: number;
}

export type WorkActualCostStatus = 'TERCATAT' | 'TERALOKASI_SEBAGIAN' | 'TERALOKASI_PENUH' | 'DIBATALKAN';

/**
 * Single source of truth for non-double-counted capital costs entered on a Work Item
 * before an Invoice exists (or distributed cleanly across multiple Invoices of the same Work).
 */
export interface WorkActualCost {
  id: string;
  workId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  paymentMethod: string;
  note: string;
  proofDocumentId: string;
  invoiceId: string; // '' when unbilled/unallocated directly, or primary allocated invoice
  allocations: WorkCostAllocation[]; // total sum <= amount
  costStatus: WorkActualCostStatus;
  createdAt: string;
  updatedAt: string;
}

export interface WorkBudgetRevision {
  id: string;
  workId: string;
  previousAmount: number;
  newAmount: number;
  items: WorkEstimatedCostItem[];
  reason: string;
  changedBy: string;
  changedAt: string;
}

// ============================================================================
// TEMPLATES, CALENDAR, REMINDERS & CUSTOMIZABLE SETTINGS
// ============================================================================

export interface WorkTemplateChecklistItemDef {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  description: string;
  isRequired: boolean;
  requiresVerification: boolean;
  relativeDueDays: number | null;
  sortOrder: number;
}

export interface WorkTemplate {
  id: string;
  name: string;
  workCategoryId: string;
  description: string;
  estimatedDurationDays: number;
  estimatedServiceValue: number;
  estimatedCostItems: WorkEstimatedCostItem[];
  defaultPriority: WorkPriority;
  workflowId: string;
  checklistItems: WorkTemplateChecklistItemDef[];
  documentCategoryIds: string[];
  folderStructure: WorkVirtualFolder[];
  reminderConfig: WorkReminderConfig;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type WorkAgendaType =
  | 'WORK_RECEIVED'
  | 'WORK_DEADLINE'
  | 'CHECKLIST_DEADLINE'
  | 'FOLLOW_UP'
  | 'SIGNING'
  | 'CLIENT_MEETING'
  | 'DOCUMENT_HANDOVER'
  | 'PAYMENT_DUE'
  | 'CUSTOM';

export type WorkAgendaStatus = 'TERJADWAL' | 'SELESAI' | 'DIBATALKAN';

export interface WorkCalendarEvent {
  id: string;
  title: string;
  agendaType: WorkAgendaType;
  workId: string;
  eventDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // '' or HH:mm
  location: string;
  assigneeId: string;
  notes: string;
  status: WorkAgendaStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DerivedCalendarAgendaItem {
  id: string;
  source: 'CUSTOM' | 'WORK' | 'CHECKLIST' | 'PAYMENT';
  title: string;
  agendaType: WorkAgendaType;
  workId: string;
  workNumber: string;
  workName: string;
  clientName: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  location: string;
  assigneeName: string;
  notes: string;
  status: WorkAgendaStatus;
  customEvent?: WorkCalendarEvent;
}

export type WorkReminderUrgency = 'INFO' | 'WARNING' | 'CRITICAL';

export type WorkReminderKind =
  | 'WORK_DEADLINE_H7'
  | 'WORK_DEADLINE_H3'
  | 'WORK_DEADLINE_H1'
  | 'WORK_DEADLINE_TODAY'
  | 'WORK_OVERDUE'
  | 'CHECKLIST_PENDING'
  | 'DOCUMENT_INCOMPLETE'
  | 'SIGNING_SCHEDULE'
  | 'CLIENT_MEETING'
  | 'FOLLOW_UP'
  | 'DOCUMENT_HANDOVER'
  | 'INVOICE_DUE'
  | 'STALE_WORK';

export interface WorkReminderState {
  id: string; // deterministic key
  isRead: boolean;
  snoozedUntil: string | null; // ISO YYYY-MM-DD
  updatedAt: string;
}

export interface WorkReminderNotification {
  id: string;
  kind: WorkReminderKind;
  title: string;
  workId: string;
  workNumber: string;
  workName: string;
  dueDate: string;
  urgency: WorkReminderUrgency;
  description: string;
  isRead: boolean;
  snoozedUntil: string | null;
}

export type WorkListDisplayMode = 'board' | 'table' | 'card' | 'timeline';

export type WorkTableColumnKey =
  | 'workNumber'
  | 'workName'
  | 'clientName'
  | 'service'
  | 'receivedDate'
  | 'targetDate'
  | 'status'
  | 'priority'
  | 'assignee'
  | 'progress'
  | 'docCompleteness'
  | 'serviceValue'
  | 'totalInvoice'
  | 'paymentStatus'
  | 'updatedAt';

export interface WorkTablePreferences {
  visibleColumns: WorkTableColumnKey[];
  columnOrder: WorkTableColumnKey[];
  pageSize: number;
}

export interface WorkSettings {
  workNumberPrefix: string; // e.g. NTR/WRK
  autoNumberingEnabled: boolean;
  defaultView: WorkListDisplayMode;
  defaultPriority: WorkPriority;
  defaultWorkflowId: string;
  defaultProgressMode: WorkProgressMode;
  deadlineWarningDays: number; // default 3 or 7
  overBudgetWarningPercent: number; // default 80
  staleWorkDaysThreshold: number; // default 7
  maxUploadFileSizeMb: number; // default 10 (max enforced by rule 10)
  allowedExtensions: string[];
  requireVerificationBeforeComplete: boolean;
  keepDocumentVersionsOnArchive: boolean;
  retentionPolicyNote: string;
  defaultFolderStructure: WorkVirtualFolder[];
  defaultReminderConfig: WorkReminderConfig;
  enableInAppNotifications: boolean;
  invoiceDueDaysAfterIssue: number; // e.g. 14
  showValueOnKanban: boolean;
  tablePreferences: WorkTablePreferences;
  updatedAt: string;
}

export type WorkDashboardPreset =
  | 'OPERATIONAL_OVERVIEW'
  | 'DEADLINE_MONITORING'
  | 'DOCUMENT_COMPLETION'
  | 'WORK_PERFORMANCE'
  | 'FINANCIAL_OVERVIEW'
  | 'CUSTOM';

export type WorkKpiId =
  | 'total_works'
  | 'active_works'
  | 'new_works'
  | 'in_progress_works'
  | 'waiting_docs_works'
  | 'waiting_external_works'
  | 'ready_handover_works'
  | 'completed_works'
  | 'overdue_works'
  | 'on_hold_works'
  | 'total_service_value'
  | 'avg_completion_days'
  | 'on_time_rate';

export type WorkWidgetKind =
  | 'trend_received_completed'
  | 'distribution_status'
  | 'distribution_service'
  | 'works_by_priority'
  | 'nearest_deadlines'
  | 'overdue_list'
  | 'avg_completion_duration'
  | 'on_time_completion_rate'
  | 'works_by_pic'
  | 'highest_progress'
  | 'stale_works'
  | 'incomplete_documents'
  | 'value_by_service'
  | 'budget_vs_actual';

export type WorkWidgetSize = 'small' | 'medium' | 'large' | 'full';
export type WorkWidgetChartType = 'bar' | 'line' | 'donut' | 'progress' | 'table';

export interface WorkDashboardWidgetConfig {
  id: string;
  kind: WorkWidgetKind;
  title: string;
  visible: boolean;
  size: WorkWidgetSize;
  chartType: WorkWidgetChartType;
  order: number;
}

export interface WorkDashboardSettings {
  activePreset: WorkDashboardPreset;
  visibleKpis: WorkKpiId[];
  widgets: WorkDashboardWidgetConfig[];
  defaultPeriod: FinancialPeriodPreset;
  defaultView: WorkListDisplayMode;
  updatedAt: string;
}

// ============================================================================
// DERIVED ANALYTICS & BUNDLE TYPES
// ============================================================================

export type DeadlineClassification =
  | 'BELUM_ADA_DEADLINE'
  | 'AMAN'
  | 'MENDEKATI_DEADLINE'
  | 'JATUH_TEMPO_HARI_INI'
  | 'TERLAMBAT'
  | 'SELESAI_TEPAT_WAKTU'
  | 'SELESAI_TERLAMBAT';

export interface WorkFinancialSummary {
  estimatedServiceValue: number;
  agreedServiceValue: number | null;
  effectiveServiceValue: number;
  totalInvoiceFinal: number;
  totalInvoiceDraft: number;
  unbilledValue: number;
  overbilledValue: number;
  estimatedModalCost: number;
  actualInvoiceModalCost: number;
  actualUnlinkedWorkCost: number;
  totalActualModalCost: number;
  budgetRemaining: number;
  budgetOverrun: number;
  budgetUtilizationPercent: number | null;
  budgetStatus: 'NORMAL' | 'NEAR_LIMIT' | 'OVER_BUDGET' | 'NO_BUDGET';
  paymentsReceived: number;
  remainingReceivable: number;
  estimatedProfit: number;
  invoiceBasedProfit: number;
  profitMarginPercent: number | null;
  isProvisionalProfit: boolean;
  categoryBudgetComparisons: Array<{
    categoryId: string;
    categoryName: string;
    estimatedAmount: number;
    actualAmount: number;
    difference: number;
  }>;
  linkedInvoices: EnrichedInvoiceFinancial[];
  linkedDraftDocuments: NotaryDocument[];
  linkedKwitansiDocuments: NotaryDocument[];
}

export interface EnrichedWorkItem {
  work: WorkItem;
  status: WorkStatus;
  category: WorkCategory | null;
  assignee: WorkAssignee | null;
  progressPercent: number;
  progressApplicableCount: number;
  progressCompletedCount: number;
  requiredIncompleteCount: number;
  deadlineStatus: DeadlineClassification;
  daysToDeadline: number | null;
  durationDays: number;
  docTotalCount: number;
  docVerifiedCount: number;
  docPendingCount: number;
  docRevisionCount: number;
  openBlockerCount: number;
  financialSummary: WorkFinancialSummary;
}

export interface WorkDashboardFilterState {
  periodPreset: FinancialPeriodPreset;
  customStart: string;
  customEnd: string;
  categoryId: string; // 'ALL' or category ID
  statusId: string; // 'ALL' or status ID
  priority: 'ALL' | WorkPriority;
  assigneeId: string; // 'ALL' or assignee ID
  clientSearch: string;
}

export interface WorkInvoicePrefillPayload {
  workId: string;
  workNumber: string;
  workName: string;
  type: 'INVOICE' | 'KWITANSI';
  clientName: string;
  subject: string;
  lineItems: Array<{ description: string; amount: number }>;
  estimatedCostItems: CapitalCostItem[];
}

export interface WorkDataBundle {
  works: WorkItem[];
  categories: WorkCategory[];
  statuses: WorkStatus[];
  workflows: WorkWorkflow[];
  documentCategories: WorkDocumentCategory[];
  templates: WorkTemplate[];
  contacts: WorkContact[];
  assignees: WorkAssignee[];
  calendarEvents: WorkCalendarEvent[];
  reminderStates: WorkReminderState[];
  invoiceLinks: WorkInvoiceLink[];
  workActualCosts: WorkActualCost[];
  checklistsByWorkId: Record<string, WorkChecklistItem[]>;
  documentsByWorkId: Record<string, WorkDocument[]>;
  blockersByWorkId: Record<string, WorkBlocker[]>;
  notesByWorkId: Record<string, WorkNote[]>;
  activitiesByWorkId: Record<string, WorkActivity[]>;
  budgetRevisionsByWorkId: Record<string, WorkBudgetRevision[]>;
  settings: WorkSettings;
  dashboardSettings: WorkDashboardSettings;
  documents: NotaryDocument[];
  invoiceFinancials: import('./types').InvoiceFinancial[];
  payments: import('./types').InvoicePayment[];
  expenseCategories: ExpenseCategory[];
  profile: NotaryProfile;
}

export interface WorkPerformanceAnalytics {
  monthlyIncomingAndCompleted: Array<{
    monthKey: string;
    label: string;
    incomingCount: number;
    completedCount: number;
  }>;
  activeCount: number;
  backlogCount: number;
  avgCompletionDays: number | null;
  medianCompletionDays: number | null;
  onTimeRatePercent: number | null;
  onTimeCompletedCount: number;
  completedWithDeadlineCount: number;
  overdueCount: number;
  avgOverdueDays: number | null;
  topServicesByCount: Array<{
    categoryId: string;
    categoryName: string;
    count: number;
    totalValue: number;
    actualProfit: number;
    avgDurationDays: number | null;
  }>;
  topServicesByProfit: Array<{
    categoryId: string;
    categoryName: string;
    count: number;
    totalRevenue: number;
    actualModalCost: number;
    actualProfit: number;
  }>;
  picDistribution: Array<{
    assigneeId: string;
    assigneeName: string;
    activeCount: number;
    completedCount: number;
    overdueCount: number;
    avgCompletionDays: number | null;
    totalValue: number;
  }>;
  docCompletenessAveragePercent: number | null;
  avgDurationPerStatus: Array<{
    statusName: string;
    avgDays: number;
    sampleCount: number;
  }>;
  blockerCauses: Array<{
    cause: string;
    count: number;
    openCount: number;
  }>;
  totalEstimatedCost: number;
  totalActualCost: number;
}

export type WorkDetailTabId =
  | 'ringkasan'
  | 'checklist'
  | 'dokumen'
  | 'keuangan'
  | 'aktivitas'
  | 'catatan';

export type WorkSubRoute =
  | { mode: 'home' }
  | { mode: 'new'; templateId?: string }
  | { mode: 'templates' }
  | { mode: 'detail'; workId: string; initialTab?: WorkDetailTabId }
  | { mode: 'edit'; workId: string };

