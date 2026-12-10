import {
  addDaysIso,
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
  isValidIsoDate,
  normalizeWhitespaceAndCase,
} from './domain';
import {
  buildEnrichedFinalInvoices,
  formatIndonesianPercent,
  getFinancialPeriodRange,
  isDateInRange,
} from './financialDomain';
import type { EnrichedInvoiceFinancial, InvoiceFinancial, InvoicePayment, NotaryDocument } from './types';
import type {
  ChecklistStatus,
  DeadlineClassification,
  DerivedCalendarAgendaItem,
  EnrichedWorkItem,
  WorkActivity,
  WorkActivityEventType,
  WorkActualCost,
  WorkAgendaType,
  WorkAssignee,
  WorkBlocker,
  WorkCategory,
  WorkChecklistItem,
  WorkContact,
  WorkDashboardFilterState,
  WorkDashboardPreset,
  WorkDashboardSettings,
  WorkDashboardWidgetConfig,
  WorkDocument,
  WorkDocumentCategory,
  WorkEstimatedCostItem,
  WorkFinancialSummary,
  WorkInvoiceLink,
  WorkItem,
  WorkKpiId,
  WorkNoteType,
  WorkPerformanceAnalytics,
  WorkPriority,
  WorkReminderConfig,
  WorkReminderNotification,
  WorkReminderState,
  WorkServiceGroup,
  WorkSettings,
  WorkStatus,
  WorkStatusClassification,
  WorkStatusColor,
  WorkTableColumnKey,
  WorkTemplate,
  WorkVerificationStatus,
  WorkVirtualFolder,
  WorkWorkflow,
} from './workTypes';

// ============================================================================
// CONSTANTS & LABELS
// ============================================================================

export const WORK_SERVICE_GROUPS: WorkServiceGroup[] = [
  'Pendirian Badan Usaha',
  'Perubahan Badan Usaha',
  'Perizinan',
  'Perpajakan',
  'Pertanahan dan PPAT',
  'Perjanjian',
  'Administrasi Dokumen',
  'Lainnya',
];

export const WORK_PRIORITY_LABELS: Record<WorkPriority, string> = {
  LOW: 'Rendah',
  NORMAL: 'Normal',
  HIGH: 'Tinggi',
  URGENT: 'Urgent',
};

export const WORK_STATUS_CLASSIFICATION_LABELS: Record<WorkStatusClassification, string> = {
  NOT_STARTED: 'Belum Dimulai',
  ACTIVE: 'Dalam Proses',
  WAITING: 'Menunggu Pihak Eksternal',
  ON_HOLD: 'Ditunda',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};

export const CHECKLIST_STATUS_LABELS: Record<ChecklistStatus, string> = {
  NOT_STARTED: 'Belum Dimulai',
  IN_PROGRESS: 'Dalam Proses',
  WAITING_REVIEW: 'Menunggu Review',
  COMPLETED: 'Selesai',
  NEEDS_REVISION: 'Perlu Revisi',
  NOT_APPLICABLE: 'Tidak Berlaku (N/A)',
};

export const VERIFICATION_STATUS_LABELS: Record<WorkVerificationStatus, string> = {
  UNVERIFIED: 'Belum Diverifikasi',
  WAITING_REVIEW: 'Menunggu Review',
  VERIFIED_INTERNAL: 'Terekam & Terverifikasi Internal',
  NEEDS_REVISION: 'Perlu Revisi',
  REJECTED: 'Ditolak',
};

export const DEADLINE_STATUS_LABELS: Record<DeadlineClassification, string> = {
  BELUM_ADA_DEADLINE: 'Belum Ada Deadline',
  AMAN: 'Masih Aman',
  MENDEKATI_DEADLINE: 'Mendekati Deadline',
  JATUH_TEMPO_HARI_INI: 'Jatuh Tempo Hari Ini',
  TERLAMBAT: 'Terlambat',
  SELESAI_TEPAT_WAKTU: 'Selesai Tepat Waktu',
  SELESAI_TERLAMBAT: 'Selesai Terlambat',
};

export const WORK_NOTE_TYPE_LABELS: Record<WorkNoteType, string> = {
  GENERAL: 'Catatan Umum',
  CLIENT_COMM: 'Komunikasi Klien',
  OBSTACLE: 'Kendala Pekerjaan',
  FOLLOW_UP: 'Follow-up',
  REVISION: 'Revisi',
  INTERNAL_DECISION: 'Keputusan Internal',
  ADDITIONAL_INFO: 'Informasi Tambahan',
};

export const WORK_AGENDA_TYPE_LABELS: Record<WorkAgendaType, string> = {
  WORK_RECEIVED: 'Pekerjaan Masuk',
  WORK_DEADLINE: 'Deadline Pekerjaan',
  CHECKLIST_DEADLINE: 'Deadline Checklist',
  FOLLOW_UP: 'Follow-up Klien',
  SIGNING: 'Penandatanganan',
  CLIENT_MEETING: 'Pertemuan Klien',
  DOCUMENT_HANDOVER: 'Penyerahan Dokumen',
  PAYMENT_DUE: 'Jatuh Tempo Invoice',
  CUSTOM: 'Agenda Custom',
};

export const WORK_ACTIVITY_LABELS: Record<WorkActivityEventType, string> = {
  WORK_CREATED: 'Pekerjaan Dibuat',
  WORK_EDITED: 'Pekerjaan Diedit',
  STATUS_CHANGED: 'Status Berubah',
  PRIORITY_CHANGED: 'Prioritas Berubah',
  PIC_CHANGED: 'PIC Berubah',
  DEADLINE_CHANGED: 'Deadline Berubah',
  CHECKLIST_ADDED: 'Checklist Ditambahkan',
  CHECKLIST_COMPLETED: 'Checklist Diselesaikan',
  DOCUMENT_UPLOADED: 'Dokumen Diunggah',
  DOCUMENT_VERIFIED: 'Dokumen Diverifikasi',
  DOCUMENT_VERSION_UPDATED: 'Versi Dokumen Diperbarui',
  INVOICE_CREATED: 'Invoice Dibuat',
  INVOICE_LINKED: 'Invoice Dihubungkan',
  MODAL_COST_RECORDED: 'Biaya Modal Dicatat',
  MODAL_COST_UPDATED: 'Biaya Modal Diperbarui',
  PAYMENT_RECORDED: 'Pembayaran Dicatat',
  NOTE_ADDED: 'Catatan Ditambahkan',
  BLOCKER_UPDATED: 'Kendala Diperbarui',
  BUDGET_UPDATED: 'Anggaran Diperbarui',
  WORK_COMPLETED: 'Pekerjaan Diselesaikan',
  WORK_REOPENED: 'Pekerjaan Dibuka Kembali',
  WORK_ARCHIVED: 'Pekerjaan Diarsipkan',
  WORK_RESTORED: 'Pekerjaan Dipulihkan',
  WORK_DUPLICATED: 'Pekerjaan Diduplikasi',
};

export const WORK_STATUS_BADGE_CLASSES: Record<
  WorkStatusColor,
  { bg: string; text: string; dot: string; border: string }
> = {
  slate: { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-500', border: 'border-slate-200' },
  amber: { bg: 'bg-amber-50', text: 'text-amber-800', dot: 'bg-amber-500', border: 'border-amber-200' },
  blue: { bg: 'bg-blue-50', text: 'text-blue-800', dot: 'bg-blue-500', border: 'border-blue-200' },
  purple: { bg: 'bg-purple-50', text: 'text-purple-800', dot: 'bg-purple-500', border: 'border-purple-200' },
  cyan: { bg: 'bg-cyan-50', text: 'text-cyan-800', dot: 'bg-cyan-500', border: 'border-cyan-200' },
  teal: { bg: 'bg-[#12695E]/10', text: 'text-[#12695E]', dot: 'bg-[#12695E]', border: 'border-[#12695E]/25' },
  green: { bg: 'bg-emerald-50', text: 'text-[#0E6245]', dot: 'bg-[#0E6245]', border: 'border-emerald-200' },
  gray: { bg: 'bg-gray-100', text: 'text-gray-700', dot: 'bg-gray-500', border: 'border-gray-200' },
  red: { bg: 'bg-red-50', text: 'text-[#991B1B]', dot: 'bg-[#991B1B]', border: 'border-red-200' },
};

export const ALLOWED_UPLOAD_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'jpg',
  'jpeg',
  'png',
  'webp',
] as const;

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const FORBIDDEN_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'ps1', 'vbs', 'js', 'mjs', 'cjs', 'ts', 'jar', 'msi', 'dll', 'com', 'scr', 'php', 'py', 'rb', 'html', 'htm', 'svg',
]);

export const DEFAULT_VIRTUAL_FOLDERS: WorkVirtualFolder[] = [
  { id: 'fld_01_identitas', name: '01. Identitas Klien', sortOrder: 1 },
  { id: 'fld_02_persyaratan', name: '02. Dokumen Persyaratan', sortOrder: 2 },
  { id: 'fld_03_legalitas', name: '03. Legalitas Perusahaan', sortOrder: 3 },
  { id: 'fld_04_draft', name: '04. Draft Dokumen', sortOrder: 4 },
  { id: 'fld_05_pembayaran', name: '05. Bukti Pembayaran', sortOrder: 5 },
  { id: 'fld_06_invoice', name: '06. Invoice dan Kwitansi', sortOrder: 6 },
  { id: 'fld_07_final', name: '07. Dokumen Final', sortOrder: 7 },
  { id: 'fld_08_lainnya', name: '08. Dokumen Lainnya', sortOrder: 8 },
];

export const DEFAULT_DOCUMENT_CATEGORIES: Array<{
  id: string;
  name: string;
  defaultFolderId: string;
  sortOrder: number;
}> = [
  { id: 'dcat_identitas', name: 'Identitas Klien', defaultFolderId: 'fld_01_identitas', sortOrder: 1 },
  { id: 'dcat_perpajakan', name: 'Dokumen Perpajakan', defaultFolderId: 'fld_02_persyaratan', sortOrder: 2 },
  { id: 'dcat_legalitas', name: 'Legalitas Perusahaan', defaultFolderId: 'fld_03_legalitas', sortOrder: 3 },
  { id: 'dcat_persyaratan', name: 'Dokumen Persyaratan', defaultFolderId: 'fld_02_persyaratan', sortOrder: 4 },
  { id: 'dcat_draft', name: 'Draft Dokumen', defaultFolderId: 'fld_04_draft', sortOrder: 5 },
  { id: 'dcat_pembayaran', name: 'Bukti Pembayaran', defaultFolderId: 'fld_05_pembayaran', sortOrder: 6 },
  { id: 'dcat_invoice', name: 'Invoice dan Kwitansi', defaultFolderId: 'fld_06_invoice', sortOrder: 7 },
  { id: 'dcat_final', name: 'Dokumen Final', defaultFolderId: 'fld_07_final', sortOrder: 8 },
  { id: 'dcat_surat', name: 'Surat Pendukung', defaultFolderId: 'fld_02_persyaratan', sortOrder: 9 },
  { id: 'dcat_lainnya', name: 'Lainnya', defaultFolderId: 'fld_08_lainnya', sortOrder: 10 },
];

export const DEFAULT_WORK_STATUSES: Array<{
  id: string;
  name: string;
  classification: WorkStatusClassification;
  color: WorkStatusColor;
  sortOrder: number;
  isInitialDefault?: boolean;
  isCompletedDefault?: boolean;
  isCancelledDefault?: boolean;
}> = [
  { id: 'st_new', name: 'Pekerjaan Baru', classification: 'NOT_STARTED', color: 'slate', sortOrder: 1, isInitialDefault: true },
  { id: 'st_docs', name: 'Pengumpulan Berkas', classification: 'ACTIVE', color: 'amber', sortOrder: 2 },
  { id: 'st_in_progress', name: 'Dalam Proses', classification: 'ACTIVE', color: 'blue', sortOrder: 3 },
  { id: 'st_waiting_ext', name: 'Menunggu Pihak Eksternal', classification: 'WAITING', color: 'purple', sortOrder: 4 },
  { id: 'st_review', name: 'Review & Finalisasi', classification: 'ACTIVE', color: 'cyan', sortOrder: 5 },
  { id: 'st_ready', name: 'Siap Diserahkan', classification: 'ACTIVE', color: 'teal', sortOrder: 6 },
  { id: 'st_done', name: 'Selesai', classification: 'COMPLETED', color: 'green', sortOrder: 7, isCompletedDefault: true },
  { id: 'st_on_hold', name: 'Ditunda', classification: 'ON_HOLD', color: 'gray', sortOrder: 8 },
  { id: 'st_cancelled', name: 'Dibatalkan', classification: 'CANCELLED', color: 'red', sortOrder: 9, isCancelledDefault: true },
];

export const DEFAULT_WORK_WORKFLOWS: Array<{
  id: string;
  name: string;
  description: string;
  statusIds: string[];
  initialStatusId: string;
  completedStatusIds: string[];
  cancelledStatusIds: string[];
  categoryIds: string[];
  isDefault: boolean;
}> = [
  {
    id: 'wf_default',
    name: 'Workflow Standar Kantor Notaris',
    description: 'Alur lengkap penerimaan berkas, pengerjaan, instansi eksternal, finalisasi, hingga penyerahan.',
    statusIds: ['st_new', 'st_docs', 'st_in_progress', 'st_waiting_ext', 'st_review', 'st_ready', 'st_done', 'st_on_hold', 'st_cancelled'],
    initialStatusId: 'st_new',
    completedStatusIds: ['st_done'],
    cancelledStatusIds: ['st_cancelled'],
    categoryIds: [],
    isDefault: true,
  },
  {
    id: 'wf_ppat',
    name: 'Workflow Pertanahan & PPAT',
    description: 'Alur pengurusan akta PPAT, pengecekan sertifikat, validasi pajak/BPHTB, dan balik nama BPN.',
    statusIds: ['st_new', 'st_docs', 'st_in_progress', 'st_waiting_ext', 'st_review', 'st_ready', 'st_done', 'st_on_hold', 'st_cancelled'],
    initialStatusId: 'st_new',
    completedStatusIds: ['st_done'],
    cancelledStatusIds: ['st_cancelled'],
    categoryIds: ['wcat_ppat_ajb', 'wcat_ppat_hibah', 'wcat_ppat_apht', 'wcat_ppat_skmht', 'wcat_ppat_adm'],
    isDefault: false,
  },
];

export const DEFAULT_SERVICE_CATEGORIES: Array<{
  id: string;
  groupName: WorkServiceGroup;
  name: string;
  workflowId: string;
  sortOrder: number;
}> = [
  { id: 'wcat_pt', groupName: 'Pendirian Badan Usaha', name: 'Pendirian PT', workflowId: 'wf_default', sortOrder: 1 },
  { id: 'wcat_cv', groupName: 'Pendirian Badan Usaha', name: 'Pendirian CV', workflowId: 'wf_default', sortOrder: 2 },
  { id: 'wcat_yayasan', groupName: 'Pendirian Badan Usaha', name: 'Pendirian Yayasan', workflowId: 'wf_default', sortOrder: 3 },
  { id: 'wcat_perkumpulan', groupName: 'Pendirian Badan Usaha', name: 'Pendirian Perkumpulan', workflowId: 'wf_default', sortOrder: 4 },
  { id: 'wcat_firma', groupName: 'Pendirian Badan Usaha', name: 'Pendirian Firma', workflowId: 'wf_default', sortOrder: 5 },

  { id: 'wcat_ubah_akta', groupName: 'Perubahan Badan Usaha', name: 'Perubahan Akta', workflowId: 'wf_default', sortOrder: 6 },
  { id: 'wcat_ubah_direksi', groupName: 'Perubahan Badan Usaha', name: 'Perubahan Direksi dan Komisaris', workflowId: 'wf_default', sortOrder: 7 },
  { id: 'wcat_ubah_saham', groupName: 'Perubahan Badan Usaha', name: 'Perubahan Pemegang Saham', workflowId: 'wf_default', sortOrder: 8 },
  { id: 'wcat_ubah_modal', groupName: 'Perubahan Badan Usaha', name: 'Perubahan Modal', workflowId: 'wf_default', sortOrder: 9 },
  { id: 'wcat_ubah_alamat', groupName: 'Perubahan Badan Usaha', name: 'Perubahan Alamat', workflowId: 'wf_default', sortOrder: 10 },
  { id: 'wcat_ubah_ad', groupName: 'Perubahan Badan Usaha', name: 'Perubahan Anggaran Dasar', workflowId: 'wf_default', sortOrder: 11 },

  { id: 'wcat_nib', groupName: 'Perizinan', name: 'Pengurusan NIB', workflowId: 'wf_default', sortOrder: 12 },
  { id: 'wcat_oss', groupName: 'Perizinan', name: 'Pengurusan OSS', workflowId: 'wf_default', sortOrder: 13 },
  { id: 'wcat_izin_usaha', groupName: 'Perizinan', name: 'Pengurusan Perizinan Berusaha', workflowId: 'wf_default', sortOrder: 14 },

  { id: 'wcat_npwp', groupName: 'Perpajakan', name: 'Pengurusan NPWP', workflowId: 'wf_default', sortOrder: 15 },
  { id: 'wcat_pajak_adm', groupName: 'Perpajakan', name: 'Administrasi Perpajakan', workflowId: 'wf_default', sortOrder: 16 },

  { id: 'wcat_ppat_ajb', groupName: 'Pertanahan dan PPAT', name: 'Akta Jual Beli', workflowId: 'wf_ppat', sortOrder: 17 },
  { id: 'wcat_ppat_hibah', groupName: 'Pertanahan dan PPAT', name: 'Akta Hibah', workflowId: 'wf_ppat', sortOrder: 18 },
  { id: 'wcat_ppat_apht', groupName: 'Pertanahan dan PPAT', name: 'APHT', workflowId: 'wf_ppat', sortOrder: 19 },
  { id: 'wcat_ppat_skmht', groupName: 'Pertanahan dan PPAT', name: 'SKMHT', workflowId: 'wf_ppat', sortOrder: 20 },
  { id: 'wcat_ppat_adm', groupName: 'Pertanahan dan PPAT', name: 'Pengurusan Administrasi Pertanahan', workflowId: 'wf_ppat', sortOrder: 21 },

  { id: 'wcat_pks', groupName: 'Perjanjian', name: 'Perjanjian Kerja Sama', workflowId: 'wf_default', sortOrder: 22 },
  { id: 'wcat_sewa', groupName: 'Perjanjian', name: 'Perjanjian Sewa Menyewa', workflowId: 'wf_default', sortOrder: 23 },
  { id: 'wcat_utang', groupName: 'Perjanjian', name: 'Perjanjian Utang Piutang', workflowId: 'wf_default', sortOrder: 24 },
  { id: 'wcat_perjanjian_lain', groupName: 'Perjanjian', name: 'Perjanjian Lainnya', workflowId: 'wf_default', sortOrder: 25 },

  { id: 'wcat_legalisasi', groupName: 'Administrasi Dokumen', name: 'Legalisasi', workflowId: 'wf_default', sortOrder: 26 },
  { id: 'wcat_waarmerking', groupName: 'Administrasi Dokumen', name: 'Waarmerking', workflowId: 'wf_default', sortOrder: 27 },
  { id: 'wcat_salinan', groupName: 'Administrasi Dokumen', name: 'Salinan Akta', workflowId: 'wf_default', sortOrder: 28 },
  { id: 'wcat_surat_kuasa', groupName: 'Administrasi Dokumen', name: 'Surat Kuasa', workflowId: 'wf_default', sortOrder: 29 },
  { id: 'wcat_surat_pernyataan', groupName: 'Administrasi Dokumen', name: 'Surat Pernyataan', workflowId: 'wf_default', sortOrder: 30 },

  { id: 'wcat_lainnya', groupName: 'Lainnya', name: 'Layanan Lainnya', workflowId: 'wf_default', sortOrder: 31 },
];

export const DEFAULT_REMINDER_CONFIG: WorkReminderConfig = {
  enabled: true,
  h7: true,
  h3: true,
  h1: true,
  onDeadline: true,
  overdue: true,
};

export const ALL_WORK_TABLE_COLUMNS: Array<{ key: WorkTableColumnKey; label: string }> = [
  { key: 'workNumber', label: 'Nomor Pekerjaan' },
  { key: 'workName', label: 'Nama Pekerjaan' },
  { key: 'clientName', label: 'Nama Klien' },
  { key: 'service', label: 'Jenis Layanan' },
  { key: 'receivedDate', label: 'Tanggal Masuk' },
  { key: 'targetDate', label: 'Target Penyelesaian' },
  { key: 'status', label: 'Status' },
  { key: 'priority', label: 'Prioritas' },
  { key: 'assignee', label: 'PIC' },
  { key: 'progress', label: 'Progress' },
  { key: 'docCompleteness', label: 'Kelengkapan Dokumen' },
  { key: 'serviceValue', label: 'Nilai Pekerjaan' },
  { key: 'totalInvoice', label: 'Total Invoice' },
  { key: 'paymentStatus', label: 'Status Pembayaran' },
  { key: 'updatedAt', label: 'Terakhir Diperbarui' },
];

export function createDefaultWorkSettings(): WorkSettings {
  return {
    workNumberPrefix: 'NTR/WRK',
    autoNumberingEnabled: true,
    defaultView: 'board',
    defaultPriority: 'NORMAL',
    defaultWorkflowId: 'wf_default',
    defaultProgressMode: 'AUTOMATIC',
    deadlineWarningDays: 3,
    overBudgetWarningPercent: 80,
    staleWorkDaysThreshold: 7,
    maxUploadFileSizeMb: 10,
    allowedExtensions: [...ALLOWED_UPLOAD_EXTENSIONS],
    requireVerificationBeforeComplete: true,
    keepDocumentVersionsOnArchive: true,
    retentionPolicyNote: 'Dokumen pendukung disimpan terstruktur sesuai kebijakan arsip kantor dan peraturan jabatan notaris.',
    defaultFolderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
    defaultReminderConfig: { ...DEFAULT_REMINDER_CONFIG },
    enableInAppNotifications: true,
    invoiceDueDaysAfterIssue: 14,
    showValueOnKanban: true,
    tablePreferences: {
      visibleColumns: [
        'workNumber',
        'workName',
        'clientName',
        'service',
        'targetDate',
        'status',
        'priority',
        'assignee',
        'progress',
        'docCompleteness',
        'totalInvoice',
        'paymentStatus',
      ],
      columnOrder: ALL_WORK_TABLE_COLUMNS.map((c) => c.key),
      pageSize: 15,
    },
    updatedAt: new Date(0).toISOString(),
  };
}

export const ALL_WORK_KPI_DEFINITIONS: Array<{
  id: WorkKpiId;
  label: string;
  description: string;
}> = [
  { id: 'total_works', label: 'Total Pekerjaan', description: 'Pekerjaan diterima dalam periode terpilih' },
  { id: 'active_works', label: 'Pekerjaan Aktif', description: 'Belum selesai, dibatalkan, atau diarsipkan' },
  { id: 'new_works', label: 'Pekerjaan Baru', description: 'Status klasifikasi Belum Dimulai' },
  { id: 'in_progress_works', label: 'Dalam Proses', description: 'Sedang aktif dikerjakan tim' },
  { id: 'waiting_docs_works', label: 'Menunggu Berkas', description: 'Tahap pengumpulan persyaratan' },
  { id: 'waiting_external_works', label: 'Menunggu Pihak Eksternal', description: 'Menunggu instansi atau pihak eksternal' },
  { id: 'ready_handover_works', label: 'Siap Diserahkan', description: 'Selesai operasional, menunggu penyerahan' },
  { id: 'completed_works', label: 'Pekerjaan Selesai', description: 'Diselesaikan pada periode terpilih' },
  { id: 'overdue_works', label: 'Melewati Deadline', description: 'Pekerjaan aktif melampaui target selesai' },
  { id: 'on_hold_works', label: 'Pekerjaan Ditunda', description: 'Status klasifikasi Ditunda' },
  { id: 'total_service_value', label: 'Total Nilai Pekerjaan', description: 'Nilai jasa disepakati/estimasi (bukan omzet)' },
  { id: 'avg_completion_days', label: 'Rata-rata Durasi Penyelesaian', description: 'Selisih rata-rata tanggal masuk ke selesai' },
  { id: 'on_time_rate', label: 'On-Time Completion Rate', description: 'Pekerjaan ber-deadline selesai tepat waktu' },
];

export function createDefaultWorkWidgets(): WorkDashboardWidgetConfig[] {
  return [
    { id: 'ww_trend', kind: 'trend_received_completed', title: 'Tren Pekerjaan Masuk & Selesai', visible: true, size: 'large', chartType: 'line', order: 1 },
    { id: 'ww_status', kind: 'distribution_status', title: 'Distribusi Pekerjaan per Status', visible: true, size: 'small', chartType: 'donut', order: 2 },
    { id: 'ww_nearest_deadline', kind: 'nearest_deadlines', title: 'Deadline Terdekat', visible: true, size: 'medium', chartType: 'table', order: 3 },
    { id: 'ww_overdue', kind: 'overdue_list', title: 'Daftar Pekerjaan Terlambat', visible: true, size: 'medium', chartType: 'table', order: 4 },
    { id: 'ww_service', kind: 'distribution_service', title: 'Distribusi Jenis Layanan', visible: true, size: 'medium', chartType: 'bar', order: 5 },
    { id: 'ww_priority', kind: 'works_by_priority', title: 'Pekerjaan Berdasarkan Prioritas', visible: true, size: 'small', chartType: 'donut', order: 6 },
    { id: 'ww_pic', kind: 'works_by_pic', title: 'Distribusi Pekerjaan per PIC', visible: true, size: 'medium', chartType: 'bar', order: 7 },
    { id: 'ww_highest_progress', kind: 'highest_progress', title: 'Pekerjaan Progres Tertinggi', visible: true, size: 'medium', chartType: 'progress', order: 8 },
    { id: 'ww_incomplete_docs', kind: 'incomplete_documents', title: 'Dokumen Belum Lengkap / Verifikasi', visible: true, size: 'medium', chartType: 'table', order: 9 },
    { id: 'ww_stale', kind: 'stale_works', title: 'Pekerjaan Belum Diperbarui', visible: true, size: 'medium', chartType: 'table', order: 10 },
    { id: 'ww_avg_duration', kind: 'avg_completion_duration', title: 'Rata-rata Durasi & Tahapan Status', visible: false, size: 'medium', chartType: 'bar', order: 11 },
    { id: 'ww_on_time', kind: 'on_time_completion_rate', title: 'Tingkat Penyelesaian Tepat Waktu', visible: false, size: 'small', chartType: 'progress', order: 12 },
    { id: 'ww_value_service', kind: 'value_by_service', title: 'Nilai Pekerjaan per Jenis Layanan', visible: false, size: 'medium', chartType: 'bar', order: 13 },
    { id: 'ww_budget_actual', kind: 'budget_vs_actual', title: 'Estimasi vs Realisasi Biaya Modal', visible: true, size: 'large', chartType: 'table', order: 14 },
  ];
}

export function buildPresetWorkDashboardSettings(
  preset: WorkDashboardPreset,
  existing?: WorkDashboardSettings | null,
): WorkDashboardSettings {
  const baseWidgets = createDefaultWorkWidgets();
  const allKpis = ALL_WORK_KPI_DEFINITIONS.map((k) => k.id);

  if (preset === 'DEADLINE_MONITORING') {
    const showKinds = new Set([
      'nearest_deadlines',
      'overdue_list',
      'stale_works',
      'distribution_status',
      'works_by_priority',
      'works_by_pic',
    ]);
    return {
      activePreset: 'DEADLINE_MONITORING',
      visibleKpis: [
        'active_works',
        'overdue_works',
        'waiting_docs_works',
        'waiting_external_works',
        'ready_handover_works',
        'on_hold_works',
        'on_time_rate',
      ],
      widgets: baseWidgets.map((w) => ({ ...w, visible: showKinds.has(w.kind) })),
      defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
      defaultView: existing?.defaultView || 'board',
      updatedAt: new Date().toISOString(),
    };
  }

  if (preset === 'DOCUMENT_COMPLETION') {
    const showKinds = new Set([
      'incomplete_documents',
      'highest_progress',
      'distribution_status',
      'nearest_deadlines',
      'stale_works',
    ]);
    return {
      activePreset: 'DOCUMENT_COMPLETION',
      visibleKpis: [
        'active_works',
        'waiting_docs_works',
        'in_progress_works',
        'ready_handover_works',
        'overdue_works',
      ],
      widgets: baseWidgets.map((w) => ({ ...w, visible: showKinds.has(w.kind) })),
      defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
      defaultView: existing?.defaultView || 'board',
      updatedAt: new Date().toISOString(),
    };
  }

  if (preset === 'WORK_PERFORMANCE') {
    const showKinds = new Set([
      'trend_received_completed',
      'avg_completion_duration',
      'on_time_completion_rate',
      'works_by_pic',
      'distribution_service',
      'overdue_list',
    ]);
    return {
      activePreset: 'WORK_PERFORMANCE',
      visibleKpis: [
        'total_works',
        'completed_works',
        'active_works',
        'avg_completion_days',
        'on_time_rate',
        'overdue_works',
      ],
      widgets: baseWidgets.map((w) => ({ ...w, visible: showKinds.has(w.kind) })),
      defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
      defaultView: existing?.defaultView || 'table',
      updatedAt: new Date().toISOString(),
    };
  }

  if (preset === 'FINANCIAL_OVERVIEW') {
    const showKinds = new Set([
      'budget_vs_actual',
      'value_by_service',
      'distribution_service',
      'trend_received_completed',
      'highest_progress',
    ]);
    return {
      activePreset: 'FINANCIAL_OVERVIEW',
      visibleKpis: [
        'total_works',
        'active_works',
        'completed_works',
        'total_service_value',
        'on_time_rate',
      ],
      widgets: baseWidgets.map((w) => ({ ...w, visible: showKinds.has(w.kind) })),
      defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
      defaultView: existing?.defaultView || 'table',
      updatedAt: new Date().toISOString(),
    };
  }

  if (preset === 'CUSTOM' && existing) {
    return {
      ...existing,
      activePreset: 'CUSTOM',
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    activePreset: 'OPERATIONAL_OVERVIEW',
    visibleKpis: allKpis,
    widgets: baseWidgets,
    defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
    defaultView: existing?.defaultView || 'board',
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultWorkTemplates(): Array<Omit<WorkTemplate, 'createdAt' | 'updatedAt'>> {
  return [
    {
      id: 'wtpl_pendirian_pt',
      name: 'Pendirian PT',
      workCategoryId: 'wcat_pt',
      description: 'Template alur kerja contoh untuk pendirian Perseroan Terbatas (PT), kelengkapan dokumen pendiri, SK AHU, BNRI, NPWP, dan NIB.',
      estimatedDurationDays: 14,
      estimatedServiceValue: 6500000,
      estimatedCostItems: [
        { id: 'est_pt_1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1000000, note: 'Pesan nama & SK AHU PT' },
        { id: 'est_pt_2', categoryId: 'cat_modal_tbnri', categoryName: 'Voucher TBNRI', amount: 580000, note: 'Tambahan Berita Negara RI' },
        { id: 'est_pt_3', categoryId: 'cat_modal_npwp', categoryName: 'NPWP', amount: 250000, note: 'NPWP Badan' },
        { id: 'est_pt_4', categoryId: 'cat_modal_nib', categoryName: 'NIB', amount: 250000, note: 'Pendaftaran OSS RBA' },
        { id: 'est_pt_5', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 300000, note: 'Pemberkasan, materai & kurir' },
      ],
      defaultPriority: 'NORMAL',
      workflowId: 'wf_default',
      checklistItems: [
        { id: 'c_pt_1', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'KTP & NPWP Para Pendiri / Pemegang Saham', description: 'Contoh berkas identitas pendiri, direksi, dan komisaris.', isRequired: true, requiresVerification: true, relativeDueDays: 2, sortOrder: 1 },
        { id: 'c_pt_2', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'Form Isian Nama PT, Maksud Tujuan & Komposisi Saham', description: 'Konfirmasi 3 opsi nama PT dan struktur permodalan.', isRequired: true, requiresVerification: true, relativeDueDays: 3, sortOrder: 2 },
        { id: 'c_pt_3', groupId: 'grp_penyusunan', groupName: 'Penyusunan Dokumen', title: 'Pesan Nama PT & Penyusunan Minuta/Draft Akta', description: 'Persetujuan nama AHU dan penyusunan draft akta pendirian.', isRequired: true, requiresVerification: false, relativeDueDays: 6, sortOrder: 3 },
        { id: 'c_pt_4', groupId: 'grp_admin', groupName: 'Proses Administrasi', title: 'Penandatanganan Akta & Pengesahan SK Kemenkumham', description: 'Minuta ditandatangani para penghadap & input SABH.', isRequired: true, requiresVerification: false, relativeDueDays: 9, sortOrder: 4 },
        { id: 'c_pt_5', groupId: 'grp_admin', groupName: 'Proses Administrasi', title: 'Penerbitan NPWP Badan & NIB OSS', description: 'Registrasi perpajakan dan perizinan berusaha dasar.', isRequired: false, requiresVerification: true, relativeDueDays: 12, sortOrder: 5 },
        { id: 'c_pt_6', groupId: 'grp_serah', groupName: 'Penyerahan Dokumen', title: 'Review Salinan Akta & Penyerahan ke Klien', description: 'Cek kelengkapan salinan akta, SK, NPWP, NIB.', isRequired: true, requiresVerification: false, relativeDueDays: 14, sortOrder: 6 },
      ],
      documentCategoryIds: ['dcat_identitas', 'dcat_persyaratan', 'dcat_draft', 'dcat_legalitas', 'dcat_final'],
      folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
      isDefault: true,
      isActive: true,
    },
    {
      id: 'wtpl_pendirian_cv',
      name: 'Pendirian CV',
      workCategoryId: 'wcat_cv',
      description: 'Template alur kerja contoh pendirian Persekutuan Komanditer (CV) hingga SK SABU, NPWP, dan NIB.',
      estimatedDurationDays: 10,
      estimatedServiceValue: 3500000,
      estimatedCostItems: [
        { id: 'est_cv_1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 350000, note: 'Pendaftaran CV SABU AHU' },
        { id: 'est_cv_2', categoryId: 'cat_modal_npwp', categoryName: 'NPWP', amount: 200000, note: 'NPWP CV' },
        { id: 'est_cv_3', categoryId: 'cat_modal_nib', categoryName: 'NIB', amount: 200000, note: 'OSS RBA' },
        { id: 'est_cv_4', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 200000, note: 'Administrasi & materai' },
      ],
      defaultPriority: 'NORMAL',
      workflowId: 'wf_default',
      checklistItems: [
        { id: 'c_cv_1', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'KTP & NPWP Sekutu Aktif & Pasif', description: 'Contoh dokumen identitas para sekutu.', isRequired: true, requiresVerification: true, relativeDueDays: 2, sortOrder: 1 },
        { id: 'c_cv_2', groupId: 'grp_penyusunan', groupName: 'Penyusunan Dokumen', title: 'Pengajuan Nama CV & Draft Akta', description: 'Pengecekan nama SABU dan draft akta.', isRequired: true, requiresVerification: false, relativeDueDays: 5, sortOrder: 2 },
        { id: 'c_cv_3', groupId: 'grp_admin', groupName: 'Proses Administrasi', title: 'Tanda Tangan Akta & SKT SABU', description: 'Pelaksanaan tanda tangan dan pencatatan SABU.', isRequired: true, requiresVerification: false, relativeDueDays: 7, sortOrder: 3 },
        { id: 'c_cv_4', groupId: 'grp_serah', groupName: 'Penyerahan Dokumen', title: 'Penyerahan Salinan Akta & Dokumen CV', description: 'Penyerahan berkas final kepada klien.', isRequired: true, requiresVerification: false, relativeDueDays: 10, sortOrder: 4 },
      ],
      documentCategoryIds: ['dcat_identitas', 'dcat_persyaratan', 'dcat_draft', 'dcat_final'],
      folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
      isDefault: true,
      isActive: true,
    },
    {
      id: 'wtpl_perubahan_akta',
      name: 'Perubahan Akta',
      workCategoryId: 'wcat_ubah_akta',
      description: 'Template alur kerja contoh perubahan anggaran dasar atau data perseroan berdasarkan RUPS/Keputusan Sirkuler.',
      estimatedDurationDays: 10,
      estimatedServiceValue: 5000000,
      estimatedCostItems: [
        { id: 'est_pa_1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1000000, note: 'PNBP Perubahan AHU' },
        { id: 'est_pa_2', categoryId: 'cat_modal_tbnri', categoryName: 'Voucher TBNRI', amount: 500000, note: 'Pengumuman TBNRI' },
        { id: 'est_pa_3', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 250000, note: 'Pemberkasan' },
      ],
      defaultPriority: 'NORMAL',
      workflowId: 'wf_default',
      checklistItems: [
        { id: 'c_pa_1', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'Akta Pendirian & Perubahan Terakhir + SK AHU', description: 'Contoh dokumen legalitas perusahaan sebelum perubahan.', isRequired: true, requiresVerification: true, relativeDueDays: 2, sortOrder: 1 },
        { id: 'c_pa_2', groupId: 'grp_verifikasi', groupName: 'Verifikasi Data', title: 'Notulen RUPS / Pernyataan Keputusan Pemegang Saham', description: 'Persetujuan para pemegang saham atas agenda perubahan.', isRequired: true, requiresVerification: true, relativeDueDays: 4, sortOrder: 2 },
        { id: 'c_pa_3', groupId: 'grp_penyusunan', groupName: 'Penyusunan Dokumen', title: 'Penyusunan Draft Akta Pernyataan Keputusan', description: 'Review redaksi draft akta bersama klien.', isRequired: true, requiresVerification: false, relativeDueDays: 6, sortOrder: 3 },
        { id: 'c_pa_4', groupId: 'grp_admin', groupName: 'Proses Administrasi', title: 'Pelaporan AHU & Penerbitan SP/SK Perubahan', description: 'Input pelaporan perubahan ke sistem AHU.', isRequired: true, requiresVerification: false, relativeDueDays: 8, sortOrder: 4 },
        { id: 'c_pa_5', groupId: 'grp_serah', groupName: 'Penyerahan Dokumen', title: 'Penyerahan Salinan Akta Perubahan', description: 'Arsip salinan & penyerahan ke klien.', isRequired: true, requiresVerification: false, relativeDueDays: 10, sortOrder: 5 },
      ],
      documentCategoryIds: ['dcat_legalitas', 'dcat_persyaratan', 'dcat_draft', 'dcat_final'],
      folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
      isDefault: true,
      isActive: true,
    },
    {
      id: 'wtpl_pengurusan_nib',
      name: 'Pengurusan NIB',
      workCategoryId: 'wcat_nib',
      description: 'Template alur kerja contoh pendaftaran atau pembaruan Nomor Induk Berusaha (NIB) melalui OSS RBA.',
      estimatedDurationDays: 4,
      estimatedServiceValue: 1500000,
      estimatedCostItems: [
        { id: 'est_nib_1', categoryId: 'cat_modal_nib', categoryName: 'NIB', amount: 250000, note: 'Penerbitan NIB & KBLI' },
        { id: 'est_nib_2', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 150000, note: 'Koordinasi pengurusan' },
      ],
      defaultPriority: 'NORMAL',
      workflowId: 'wf_default',
      checklistItems: [
        { id: 'c_nib_1', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'SK AHU, NPWP Badan & Daftar KBLI', description: 'Contoh data awal pengisian akun OSS.', isRequired: true, requiresVerification: true, relativeDueDays: 1, sortOrder: 1 },
        { id: 'c_nib_2', groupId: 'grp_admin', groupName: 'Proses Administrasi', title: 'Input Lokasi Usaha, Skala Risiko & Terbit NIB', description: 'Verifikasi PKKPR dasar / pernyataan mandiri.', isRequired: true, requiresVerification: false, relativeDueDays: 3, sortOrder: 2 },
        { id: 'c_nib_3', groupId: 'grp_serah', groupName: 'Penyerahan Dokumen', title: 'Kirim PDF NIB & Lampiran OSS ke Klien', description: 'Serahkan NIB dan akses akun.', isRequired: true, requiresVerification: false, relativeDueDays: 4, sortOrder: 3 },
      ],
      documentCategoryIds: ['dcat_legalitas', 'dcat_final'],
      folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
      isDefault: true,
      isActive: true,
    },
    {
      id: 'wtpl_pengurusan_npwp',
      name: 'Pengurusan NPWP',
      workCategoryId: 'wcat_npwp',
      description: 'Template alur kerja contoh pendaftaran atau pemadanan NPWP badan maupun perorangan.',
      estimatedDurationDays: 4,
      estimatedServiceValue: 1200000,
      estimatedCostItems: [
        { id: 'est_npwp_1', categoryId: 'cat_modal_npwp', categoryName: 'NPWP', amount: 250000, note: 'Administrasi pendaftaran pajak' },
        { id: 'est_npwp_2', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 100000, note: 'Kurir & pemberkasan' },
      ],
      defaultPriority: 'NORMAL',
      workflowId: 'wf_default',
      checklistItems: [
        { id: 'c_npwp_1', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'KTP/NPWP Pengurus & Salinan Akta/SK', description: 'Contoh berkas registrasi pajak.', isRequired: true, requiresVerification: true, relativeDueDays: 1, sortOrder: 1 },
        { id: 'c_npwp_2', groupId: 'grp_admin', groupName: 'Proses Administrasi', title: 'Aktivasi / Penerbitan Kartu & SKT NPWP', description: 'Pengecekan status wajib pajak aktif.', isRequired: true, requiresVerification: false, relativeDueDays: 3, sortOrder: 2 },
        { id: 'c_npwp_3', groupId: 'grp_serah', groupName: 'Penyerahan Dokumen', title: 'Penyerahan Bukti NPWP ke Klien', description: 'Serahkan dokumen pajak resmi.', isRequired: true, requiresVerification: false, relativeDueDays: 4, sortOrder: 3 },
      ],
      documentCategoryIds: ['dcat_perpajakan', 'dcat_final'],
      folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
      isDefault: true,
      isActive: true,
    },
    {
      id: 'wtpl_legalisasi',
      name: 'Legalisasi Dokumen',
      workCategoryId: 'wcat_legalisasi',
      description: 'Template contoh layanan legalisasi tanda tangan atau waarmerking surat di hadapan notaris.',
      estimatedDurationDays: 2,
      estimatedServiceValue: 750000,
      estimatedCostItems: [
        { id: 'est_leg_1', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 100000, note: 'Penjilidan & administrasi buku register' },
      ],
      defaultPriority: 'NORMAL',
      workflowId: 'wf_default',
      checklistItems: [
        { id: 'c_leg_1', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'Identitas Penandatangan & Dokumen Asli', description: 'Contoh pemeriksaan identitas dan naskah surat.', isRequired: true, requiresVerification: true, relativeDueDays: 1, sortOrder: 1 },
        { id: 'c_leg_2', groupId: 'grp_final', groupName: 'Review dan Finalisasi', title: 'Penandatanganan di Hadapan Notaris & Pencatatan Register', description: 'Catat nomor buku legalisasi dan cap resmi.', isRequired: true, requiresVerification: false, relativeDueDays: 2, sortOrder: 2 },
      ],
      documentCategoryIds: ['dcat_identitas', 'dcat_surat', 'dcat_final'],
      folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
      isDefault: true,
      isActive: true,
    },
    {
      id: 'wtpl_custom',
      name: 'Pekerjaan Custom',
      workCategoryId: 'wcat_lainnya',
      description: 'Kerangka kerja fleksibel untuk pekerjaan khusus kantor notaris/PPAT.',
      estimatedDurationDays: 7,
      estimatedServiceValue: 0,
      estimatedCostItems: [],
      defaultPriority: 'NORMAL',
      workflowId: 'wf_default',
      checklistItems: [
        { id: 'c_cust_1', groupId: 'grp_persyaratan', groupName: 'Pengumpulan Persyaratan', title: 'Identifikasi Kebutuhan & Berkas Awal Klien', description: 'Catat kebutuhan dan dokumen utama klien.', isRequired: true, requiresVerification: false, relativeDueDays: 2, sortOrder: 1 },
        { id: 'c_cust_2', groupId: 'grp_final', groupName: 'Review dan Finalisasi', title: 'Finalisasi & Serah Terima Dokumen', description: 'Pastikan hasil akhir diserahkan dan terdokumentasi.', isRequired: true, requiresVerification: false, relativeDueDays: 7, sortOrder: 2 },
      ],
      documentCategoryIds: ['dcat_persyaratan', 'dcat_draft', 'dcat_final'],
      folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
      reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
      isDefault: true,
      isActive: true,
    },
  ];
}

// ============================================================================
// NUMBERING, SANITIZATION & SECURITY HELPERS
// ============================================================================

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'] as const;

export function formatWorkNumber(prefix: string, dateIso: string, sequence: number): string {
  const cleanPrefix = (prefix || 'NTR/WRK').trim().replace(/\/+$/, '');
  const safeIso = isValidIsoDate(dateIso) ? dateIso : getJakartaTodayIso();
  const [yStr, mStr] = safeIso.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const romanMonth = ROMAN_MONTHS[monthIdx] || 'I';
  const seqPadded = String(Math.max(1, Math.trunc(sequence))).padStart(3, '0');
  return `${cleanPrefix}/${romanMonth}/${yStr}/${seqPadded}`;
}

export function normalizeWorkNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function sanitizeZipSegment(raw: string): string {
  return raw
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\.\.+/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96) || 'item';
}

export function sanitizeUploadFileName(raw: string): string {
  const trimmed = raw.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed;
  const rawExt = dotIdx > 0 ? trimmed.slice(dotIdx).toLowerCase() : '';
  const safeStem = rawStem
    .replace(/[/\\:*?"<>|]+/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/[^a-zA-Z0-9._\-\s]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80) || 'dokumen';
  const safeExt = rawExt.replace(/[^a-z0-9.]/g, '').slice(0, 10);
  return `${safeStem}${safeExt}`;
}

export function extractFileExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === filename.length - 1) return '';
  return filename.slice(dotIdx + 1).toLowerCase();
}

export interface FileValidationResult {
  ok: boolean;
  error?: string;
  extension: string;
  detectedMime: string;
}

/**
 * Validates file extension, size limit, MIME type, AND magic-byte signatures
 * to prevent spoofed scripts/executables renamed as PDF/images/Office docs.
 */
export function validateUploadFileBytes(
  file: { name: string; type: string; size: number },
  headerBytes: Uint8Array,
  maxSizeMb: number = 10,
  allowedExtensions: readonly string[] = ALLOWED_UPLOAD_EXTENSIONS,
): FileValidationResult {
  const extension = extractFileExtension(file.name);
  if (!extension) {
    return { ok: false, error: `File "${file.name}" tidak memiliki ekstensi yang valid.`, extension: '', detectedMime: '' };
  }
  if (FORBIDDEN_EXTENSIONS.has(extension)) {
    return {
      ok: false,
      error: `Format file ".${extension}" ditolak demi keamanan (file executable/script tidak diizinkan).`,
      extension,
      detectedMime: file.type,
    };
  }
  const normalizedAllowed = new Set(allowedExtensions.map((e) => e.toLowerCase()));
  if (!normalizedAllowed.has(extension)) {
    return {
      ok: false,
      error: `Format ".${extension}" tidak didukung. Format yang diizinkan: ${Array.from(normalizedAllowed).map((e) => e.toUpperCase()).join(', ')}.`,
      extension,
      detectedMime: file.type,
    };
  }

  const maxBytes = Math.max(1, Math.min(25, maxSizeMb)) * 1024 * 1024;
  if (file.size <= 0) {
    return { ok: false, error: `File "${file.name}" kosong (0 byte).`, extension, detectedMime: file.type };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `Ukuran file "${file.name}" (${formatFileSize(file.size)}) melebihi batas maksimal ${maxSizeMb} MB.`,
      extension,
      detectedMime: file.type,
    };
  }

  // Magic-byte signature checks
  const b = headerBytes;
  const startsWith = (sig: number[]) =>
    b.length >= sig.length && sig.every((val, idx) => b[idx] === val);

  // Reject Windows PE executable (MZ) or ELF binary or shebang script regardless of extension
  if (startsWith([0x4d, 0x5a]) || startsWith([0x7f, 0x45, 0x4c, 0x46]) || startsWith([0x23, 0x21])) {
    return {
      ok: false,
      error: `Isi file "${file.name}" terdeteksi sebagai executable/script dan ditolak.`,
      extension,
      detectedMime: file.type,
    };
  }

  if (extension === 'pdf') {
    if (!startsWith([0x25, 0x50, 0x44, 0x46])) {
      return { ok: false, error: `File "${file.name}" bukan berkas PDF yang valid (header %PDF tidak ditemukan).`, extension, detectedMime: file.type };
    }
    return { ok: true, extension, detectedMime: 'application/pdf' };
  }

  if (extension === 'png') {
    if (!startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { ok: false, error: `File "${file.name}" bukan gambar PNG yang valid.`, extension, detectedMime: file.type };
    }
    return { ok: true, extension, detectedMime: 'image/png' };
  }

  if (extension === 'jpg' || extension === 'jpeg') {
    if (!startsWith([0xff, 0xd8, 0xff])) {
      return { ok: false, error: `File "${file.name}" bukan gambar JPEG yang valid.`, extension, detectedMime: file.type };
    }
    return { ok: true, extension, detectedMime: 'image/jpeg' };
  }

  if (extension === 'webp') {
    // RIFF....WEBP
    if (
      b.length < 12 ||
      !startsWith([0x52, 0x49, 0x46, 0x46]) ||
      b[8] !== 0x57 || b[9] !== 0x45 || b[10] !== 0x42 || b[11] !== 0x50
    ) {
      return { ok: false, error: `File "${file.name}" bukan gambar WEBP yang valid.`, extension, detectedMime: file.type };
    }
    return { ok: true, extension, detectedMime: 'image/webp' };
  }

  if (extension === 'docx' || extension === 'xlsx') {
    // OOXML uses PK zip container
    if (!startsWith([0x50, 0x4b, 0x03, 0x04]) && !startsWith([0x50, 0x4b, 0x05, 0x06])) {
      return { ok: false, error: `File "${file.name}" bukan dokumen ${extension.toUpperCase()} yang valid.`, extension, detectedMime: file.type };
    }
    return {
      ok: true,
      extension,
      detectedMime:
        extension === 'docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  if (extension === 'doc' || extension === 'xls') {
    // Legacy OLE2 compound binary (D0 CF 11 E0 A1 B1 1A E1) or XML-based doc
    const isOle2 = startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    if (!isOle2) {
      return { ok: false, error: `File "${file.name}" bukan dokumen ${extension.toUpperCase()} yang valid.`, extension, detectedMime: file.type };
    }
    return {
      ok: true,
      extension,
      detectedMime: extension === 'doc' ? 'application/msword' : 'application/vnd.ms-excel',
    };
  }

  return { ok: true, extension, detectedMime: file.type || 'application/octet-stream' };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

// ============================================================================
// CORE CALCULATIONS: PROGRESS, DEADLINES, FINANCIALS, & BUDGET MONITORING
// ============================================================================

export function calculateDateDiffDays(startIso: string, endIso: string): number | null {
  if (!isValidIsoDate(startIso) || !isValidIsoDate(endIso)) return null;
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (24 * 60 * 60 * 1000));
}

export function calculateWorkProgress(
  work: Pick<WorkItem, 'progressMode' | 'manualProgress'>,
  checklists: WorkChecklistItem[],
): {
  percent: number;
  applicableCount: number;
  completedCount: number;
  requiredIncompleteCount: number;
  hasApplicableChecklist: boolean;
} {
  const applicable = checklists.filter((c) => c.status !== 'NOT_APPLICABLE');
  const completedCount = applicable.filter((c) => c.status === 'COMPLETED').length;
  const requiredIncompleteCount = applicable.filter(
    (c) => c.isRequired && c.status !== 'COMPLETED',
  ).length;

  if (work.progressMode === 'MANUAL') {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(work.manualProgress || 0))));
    return {
      percent: clamped,
      applicableCount: applicable.length,
      completedCount,
      requiredIncompleteCount,
      hasApplicableChecklist: applicable.length > 0,
    };
  }

  const percent =
    applicable.length > 0 ? Math.round((completedCount / applicable.length) * 100) : 0;

  return {
    percent,
    applicableCount: applicable.length,
    completedCount,
    requiredIncompleteCount,
    hasApplicableChecklist: applicable.length > 0,
  };
}

export function classifyWorkDeadline(
  work: Pick<WorkItem, 'targetDate' | 'completedAt' | 'statusClassification'>,
  todayWibIso: string = getJakartaTodayIso(),
  warningDaysThreshold: number = 3,
): { classification: DeadlineClassification; daysToDeadline: number | null } {
  if (!work.targetDate || !isValidIsoDate(work.targetDate)) {
    return { classification: 'BELUM_ADA_DEADLINE', daysToDeadline: null };
  }

  if (work.statusClassification === 'COMPLETED') {
    const doneDate = work.completedAt && isValidIsoDate(work.completedAt) ? work.completedAt : todayWibIso;
    const diff = calculateDateDiffDays(work.targetDate, doneDate);
    if (diff !== null && diff > 0) {
      return { classification: 'SELESAI_TERLAMBAT', daysToDeadline: -diff };
    }
    return { classification: 'SELESAI_TEPAT_WAKTU', daysToDeadline: diff !== null ? -diff : 0 };
  }

  if (work.statusClassification === 'CANCELLED') {
    return {
      classification: 'AMAN',
      daysToDeadline: calculateDateDiffDays(todayWibIso, work.targetDate),
    };
  }

  const daysLeft = calculateDateDiffDays(todayWibIso, work.targetDate) ?? 0;
  if (daysLeft < 0) {
    return { classification: 'TERLAMBAT', daysToDeadline: daysLeft };
  }
  if (daysLeft === 0) {
    return { classification: 'JATUH_TEMPO_HARI_INI', daysToDeadline: 0 };
  }
  if (daysLeft <= Math.max(1, warningDaysThreshold)) {
    return { classification: 'MENDEKATI_DEADLINE', daysToDeadline: daysLeft };
  }
  return { classification: 'AMAN', daysToDeadline: daysLeft };
}

export function calculateEstimatedModalTotal(items: WorkEstimatedCostItem[]): number {
  let sum = 0;
  for (const item of items) {
    if (Number.isFinite(item.amount) && item.amount >= 0) {
      sum += Math.round(item.amount);
    }
  }
  return sum;
}

/**
 * Validates allocation totals so multi-invoice allocation never exceeds source cost amount.
 */
export function validateWorkCostAllocations(
  sourceAmount: number,
  allocations: Array<{ invoiceId: string; amount: number }>,
): { valid: boolean; totalAllocated: number; remainingUnallocated: number; error?: string } {
  let sum = 0;
  const seenInvoices = new Set<string>();
  for (const alloc of allocations) {
    if (!alloc.invoiceId) continue;
    if (seenInvoices.has(alloc.invoiceId)) {
      return {
        valid: false,
        totalAllocated: sum,
        remainingUnallocated: Math.max(0, sourceAmount - sum),
        error: 'Invoice tidak boleh dipilih lebih dari satu kali dalam alokasi biaya yang sama.',
      };
    }
    seenInvoices.add(alloc.invoiceId);
    if (!Number.isSafeInteger(alloc.amount) || alloc.amount < 0) {
      return {
        valid: false,
        totalAllocated: sum,
        remainingUnallocated: Math.max(0, sourceAmount - sum),
        error: 'Nominal alokasi harus bilangan bulat non-negatif.',
      };
    }
    sum += alloc.amount;
  }

  if (sum > sourceAmount) {
    return {
      valid: false,
      totalAllocated: sum,
      remainingUnallocated: 0,
      error: `Total alokasi (${formatRupiah(sum)}) melebihi nilai transaksi biaya asal (${formatRupiah(sourceAmount)}).`,
    };
  }

  return {
    valid: true,
    totalAllocated: sum,
    remainingUnallocated: sourceAmount - sum,
  };
}

/**
 * Computes comprehensive non-double-counted financial summary and Budget Monitoring
 * for a single Work item from its linked Invoice FINALs, Invoice Financial modal costs,
 * Payments, and pre-billing / unallocated WorkActualCosts.
 */
export function calculateWorkFinancialSummary(params: {
  work: WorkItem;
  invoiceLinks: WorkInvoiceLink[];
  enrichedFinalInvoices: EnrichedInvoiceFinancial[];
  allDocuments: NotaryDocument[];
  workActualCosts: WorkActualCost[];
  overBudgetWarningPercent?: number;
}): WorkFinancialSummary {
  const {
    work,
    invoiceLinks,
    enrichedFinalInvoices,
    allDocuments,
    workActualCosts,
    overBudgetWarningPercent = 80,
  } = params;

  const activeLinkedInvoiceIds = new Set(
    invoiceLinks
      .filter((l) => l.workId === work.id && l.linkStatus === 'ACTIVE')
      .map((l) => l.invoiceId),
  );

  const linkedFinalInvoices = enrichedFinalInvoices.filter((inv) =>
    activeLinkedInvoiceIds.has(inv.document.id),
  );

  const linkedDraftDocuments = allDocuments.filter(
    (d) =>
      activeLinkedInvoiceIds.has(d.id) &&
      d.type === 'INVOICE' &&
      d.status === 'DRAFT',
  );

  const linkedKwitansiDocuments = allDocuments.filter(
    (d) => activeLinkedInvoiceIds.has(d.id) && d.type === 'KWITANSI',
  );

  const totalInvoiceFinal = linkedFinalInvoices.reduce(
    (sum, inv) => sum + inv.document.totalAmount,
    0,
  );
  const totalInvoiceDraft = linkedDraftDocuments.reduce(
    (sum, doc) => sum + doc.totalAmount,
    0,
  );

  const agreedServiceValue = work.agreedServiceValue;
  const estimatedServiceValue = Math.max(0, Math.round(work.estimatedServiceValue || 0));
  const effectiveServiceValue =
    agreedServiceValue !== null && agreedServiceValue > 0
      ? agreedServiceValue
      : estimatedServiceValue;

  const unbilledValue = Math.max(0, effectiveServiceValue - totalInvoiceFinal);
  const overbilledValue = Math.max(0, totalInvoiceFinal - effectiveServiceValue);

  const paymentsReceived = linkedFinalInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0);
  const remainingReceivable = linkedFinalInvoices.reduce(
    (sum, inv) => sum + inv.remainingReceivable,
    0,
  );

  // Modal costs from linked Invoices (single source of truth on invoiceFinancials)
  const actualInvoiceModalCost = linkedFinalInvoices.reduce(
    (sum, inv) => sum + inv.financial.totalCostAmount,
    0,
  );

  // Additional work-level actual capital costs (only unallocated portion counted here to NEVER double-count with invoiceFinancials!)
  const activeWorkCosts = workActualCosts.filter(
    (c) => c.workId === work.id && c.costStatus !== 'DIBATALKAN',
  );
  let actualUnlinkedWorkCost = 0;
  for (const c of activeWorkCosts) {
    const allocatedSum = c.allocations.reduce((s, a) => s + a.amount, 0);
    const unallocated = Math.max(0, c.amount - allocatedSum);
    // Only add if it has not been allocated to an Invoice already accounted for above
    actualUnlinkedWorkCost += unallocated;
  }

  const totalActualModalCost = actualInvoiceModalCost + actualUnlinkedWorkCost;
  const estimatedModalCost = Math.max(
    0,
    work.estimatedCostItems.length > 0
      ? calculateEstimatedModalTotal(work.estimatedCostItems)
      : Math.round(work.estimatedCostAmount || 0),
  );

  const budgetRemaining = estimatedModalCost - totalActualModalCost;
  const budgetOverrun = Math.max(0, totalActualModalCost - estimatedModalCost);
  const budgetUtilizationPercent =
    estimatedModalCost > 0 ? (totalActualModalCost / estimatedModalCost) * 100 : null;

  let budgetStatus: WorkFinancialSummary['budgetStatus'] = 'NO_BUDGET';
  if (budgetUtilizationPercent !== null) {
    if (budgetUtilizationPercent > 100) budgetStatus = 'OVER_BUDGET';
    else if (budgetUtilizationPercent >= overBudgetWarningPercent) budgetStatus = 'NEAR_LIMIT';
    else budgetStatus = 'NORMAL';
  }

  const estimatedProfit = effectiveServiceValue - estimatedModalCost;
  const invoiceBasedProfit = totalInvoiceFinal - totalActualModalCost;
  const profitMarginPercent =
    totalInvoiceFinal > 0 ? (invoiceBasedProfit / totalInvoiceFinal) * 100 : null;

  const hasIncompleteInvoiceCost = linkedFinalInvoices.some(
    (inv) =>
      inv.financial.costStatus === 'BELUM_DICATAT' ||
      inv.financial.costStatus === 'SEBAGIAN_DICATAT',
  );
  const isProvisionalProfit =
    totalInvoiceFinal === 0 || unbilledValue > 0 || hasIncompleteInvoiceCost;

  // Per-category budget comparison
  const categoryMap = new Map<
    string,
    { categoryId: string; categoryName: string; estimatedAmount: number; actualAmount: number }
  >();

  const upsertCat = (categoryId: string, categoryName: string, estAdd: number, actAdd: number) => {
    const key = normalizeWhitespaceAndCase(categoryName || categoryId || 'Lainnya');
    const existing = categoryMap.get(key);
    if (existing) {
      existing.estimatedAmount += estAdd;
      existing.actualAmount += actAdd;
    } else {
      categoryMap.set(key, {
        categoryId,
        categoryName: categoryName || 'Lainnya',
        estimatedAmount: estAdd,
        actualAmount: actAdd,
      });
    }
  };

  for (const est of work.estimatedCostItems) {
    upsertCat(est.categoryId, est.categoryName, Math.round(est.amount || 0), 0);
  }
  for (const inv of linkedFinalInvoices) {
    for (const cost of inv.financial.costItems) {
      upsertCat(cost.categoryId, cost.categoryName, 0, Math.round(cost.amount || 0));
    }
  }
  for (const c of activeWorkCosts) {
    const allocatedSum = c.allocations.reduce((s, a) => s + a.amount, 0);
    const unallocated = Math.max(0, c.amount - allocatedSum);
    if (unallocated > 0) {
      upsertCat(c.categoryId, c.categoryName, 0, unallocated);
    }
  }

  const categoryBudgetComparisons = Array.from(categoryMap.values()).map((row) => ({
    ...row,
    difference: row.estimatedAmount - row.actualAmount,
  }));

  return {
    estimatedServiceValue,
    agreedServiceValue,
    effectiveServiceValue,
    totalInvoiceFinal,
    totalInvoiceDraft,
    unbilledValue,
    overbilledValue,
    estimatedModalCost,
    actualInvoiceModalCost,
    actualUnlinkedWorkCost,
    totalActualModalCost,
    budgetRemaining,
    budgetOverrun,
    budgetUtilizationPercent,
    budgetStatus,
    paymentsReceived,
    remainingReceivable,
    estimatedProfit,
    invoiceBasedProfit,
    profitMarginPercent,
    isProvisionalProfit,
    categoryBudgetComparisons,
    linkedInvoices: linkedFinalInvoices,
    linkedDraftDocuments,
    linkedKwitansiDocuments,
  };
}

// ============================================================================
// WORK ENRICHMENT & LIST FILTERING
// ============================================================================

export function enrichAllWorks(params: {
  works: WorkItem[];
  statuses: WorkStatus[];
  categories: WorkCategory[];
  assignees: WorkAssignee[];
  checklistsByWorkId: Record<string, WorkChecklistItem[]>;
  documentsByWorkId: Record<string, WorkDocument[]>;
  blockersByWorkId: Record<string, WorkBlocker[]>;
  invoiceLinks: WorkInvoiceLink[];
  workActualCosts: WorkActualCost[];
  documents: NotaryDocument[];
  invoiceFinancials: InvoiceFinancial[];
  payments: InvoicePayment[];
  settings: WorkSettings;
  todayWibIso?: string;
}): EnrichedWorkItem[] {
  const todayIso = params.todayWibIso || getJakartaTodayIso();
  const statusMap = new Map(params.statuses.map((s) => [s.id, s]));
  const catMap = new Map(params.categories.map((c) => [c.id, c]));
  const assigneeMap = new Map(params.assignees.map((a) => [a.id, a]));
  const enrichedInvoices = buildEnrichedFinalInvoices(
    params.documents,
    params.invoiceFinancials,
    params.payments,
  );

  return params.works.map((work) => {
    const status = statusMap.get(work.statusId) || {
      id: work.statusId,
      name: work.statusClassification,
      normalizedName: work.statusClassification.toLowerCase(),
      classification: work.statusClassification,
      color: 'slate' as WorkStatusColor,
      sortOrder: 99,
      isDefault: false,
      isActive: true,
      createdAt: work.createdAt,
      updatedAt: work.updatedAt,
    };
    const checklists = params.checklistsByWorkId[work.id] || [];
    const docs = (params.documentsByWorkId[work.id] || []).filter((d) => !d.isArchived);
    const blockers = params.blockersByWorkId[work.id] || [];

    const progress = calculateWorkProgress(work, checklists);
    const { classification: deadlineStatus, daysToDeadline } = classifyWorkDeadline(
      work,
      todayIso,
      params.settings.deadlineWarningDays,
    );

    const endRef =
      work.statusClassification === 'COMPLETED' && work.completedAt
        ? work.completedAt
        : todayIso;
    const durationDays = Math.max(0, calculateDateDiffDays(work.receivedDate, endRef) ?? 0);

    const financialSummary = calculateWorkFinancialSummary({
      work,
      invoiceLinks: params.invoiceLinks,
      enrichedFinalInvoices: enrichedInvoices,
      allDocuments: params.documents,
      workActualCosts: params.workActualCosts,
      overBudgetWarningPercent: params.settings.overBudgetWarningPercent,
    });

    return {
      work,
      status,
      category: catMap.get(work.workCategoryId) || null,
      assignee: assigneeMap.get(work.assigneeId) || null,
      progressPercent: progress.percent,
      progressApplicableCount: progress.applicableCount,
      progressCompletedCount: progress.completedCount,
      requiredIncompleteCount: progress.requiredIncompleteCount,
      deadlineStatus,
      daysToDeadline,
      durationDays,
      docTotalCount: docs.length,
      docVerifiedCount: docs.filter((d) => d.verificationStatus === 'VERIFIED_INTERNAL').length,
      docPendingCount: docs.filter(
        (d) => d.verificationStatus === 'UNVERIFIED' || d.verificationStatus === 'WAITING_REVIEW',
      ).length,
      docRevisionCount: docs.filter(
        (d) => d.verificationStatus === 'NEEDS_REVISION' || d.verificationStatus === 'REJECTED',
      ).length,
      openBlockerCount: blockers.filter((b) => b.status !== 'RESOLVED').length,
      financialSummary,
    };
  });
}

// ============================================================================
// DASHBOARD KPIs & 14 WIDGETS + PERFORMANCE ANALYTICS
// ============================================================================

export interface WorkDashboardComputed {
  rangeLabel: string;
  kpis: Record<WorkKpiId, { id: WorkKpiId; label: string; value: number | null; formatted: string; subtitle: string }>;
  receivedInPeriod: EnrichedWorkItem[];
  completedInPeriod: EnrichedWorkItem[];
  activeMatchesFilter: EnrichedWorkItem[];
  analytics: WorkPerformanceAnalytics;
  nearestDeadlines: EnrichedWorkItem[];
  overdueWorks: EnrichedWorkItem[];
  staleWorks: EnrichedWorkItem[];
  incompleteDocWorks: EnrichedWorkItem[];
  highestProgressWorks: EnrichedWorkItem[];
  statusDistribution: Array<{ statusId: string; statusName: string; color: WorkStatusColor; count: number }>;
  priorityDistribution: Array<{ priority: WorkPriority; label: string; count: number }>;
  valueByService: Array<{ categoryId: string; categoryName: string; count: number; totalValue: number; totalInvoiced: number }>;
  budgetSummaryRows: Array<{
    workId: string;
    workNumber: string;
    workName: string;
    estimatedCost: number;
    actualCost: number;
    difference: number;
    utilizationPercent: number | null;
    budgetStatus: WorkFinancialSummary['budgetStatus'];
  }>;
}

export function computeWorkDashboardAndAnalytics(params: {
  enrichedWorks: EnrichedWorkItem[];
  filters: WorkDashboardFilterState;
  activitiesByWorkId: Record<string, WorkActivity[]>;
  blockersByWorkId: Record<string, WorkBlocker[]>;
  staleThresholdDays?: number;
  todayWibIso?: string;
}): WorkDashboardComputed {
  const { enrichedWorks, filters, activitiesByWorkId, blockersByWorkId } = params;
  const todayIso = params.todayWibIso || getJakartaTodayIso();
  const staleDays = Math.max(1, params.staleThresholdDays ?? 7);

  const range = getFinancialPeriodRange(filters.periodPreset, {
    jakartaTodayIso: todayIso,
    customStart: filters.customStart,
    customEnd: filters.customEnd,
  });

  // Never count drafts as operational works
  const nonDraftWorks = enrichedWorks.filter((e) => !e.work.isDraft);

  const matchesNonDateFilters = (e: EnrichedWorkItem): boolean => {
    if (filters.categoryId !== 'ALL' && e.work.workCategoryId !== filters.categoryId) return false;
    if (filters.statusId !== 'ALL' && e.work.statusId !== filters.statusId) return false;
    if (filters.priority !== 'ALL' && e.work.priority !== filters.priority) return false;
    if (filters.assigneeId !== 'ALL' && e.work.assigneeId !== filters.assigneeId) return false;
    if (filters.clientSearch.trim()) {
      const q = normalizeWhitespaceAndCase(filters.clientSearch);
      const clientMatch = normalizeWhitespaceAndCase(e.work.clientSnapshot.name).includes(q);
      const workMatch = normalizeWhitespaceAndCase(e.work.workName).includes(q);
      const numMatch = normalizeWhitespaceAndCase(e.work.workNumber).includes(q);
      if (!clientMatch && !workMatch && !numMatch) return false;
    }
    return true;
  };

  const filteredPool = nonDraftWorks.filter(matchesNonDateFilters);

  // Metric separation (Section 4.3):
  // - Incoming works based on receivedDate in range
  // - Completed works based on completedAt in range
  // - Active works based on current operational status (not COMPLETED, CANCELLED, or archived)
  const receivedInPeriod = filteredPool.filter((e) => isDateInRange(e.work.receivedDate, range));
  const completedInPeriod = filteredPool.filter(
    (e) =>
      e.work.statusClassification === 'COMPLETED' &&
      Boolean(e.work.completedAt) &&
      isDateInRange(e.work.completedAt!, range),
  );
  const activeMatchesFilter = filteredPool.filter(
    (e) =>
      !e.work.isArchived &&
      e.work.statusClassification !== 'COMPLETED' &&
      e.work.statusClassification !== 'CANCELLED',
  );

  const newWorksCount = activeMatchesFilter.filter(
    (e) => e.work.statusClassification === 'NOT_STARTED',
  ).length;
  const waitingDocsCount = activeMatchesFilter.filter(
    (e) => e.work.statusId === 'st_docs',
  ).length;
  const waitingExternalCount = activeMatchesFilter.filter(
    (e) => e.work.statusClassification === 'WAITING',
  ).length;
  const readyHandoverCount = activeMatchesFilter.filter(
    (e) => e.work.statusId === 'st_ready',
  ).length;
  const onHoldCount = activeMatchesFilter.filter(
    (e) => e.work.statusClassification === 'ON_HOLD',
  ).length;
  const inProgressCount = activeMatchesFilter.filter(
    (e) =>
      e.work.statusClassification === 'ACTIVE' &&
      e.work.statusId !== 'st_docs' &&
      e.work.statusId !== 'st_ready',
  ).length;
  const overdueWorks = activeMatchesFilter
    .filter((e) => e.deadlineStatus === 'TERLAMBAT')
    .sort((a, b) => (a.daysToDeadline ?? 0) - (b.daysToDeadline ?? 0));

  const totalServiceValue = receivedInPeriod.reduce(
    (sum, e) => sum + e.financialSummary.effectiveServiceValue,
    0,
  );

  // Completion durations and On-Time Completion Rate
  const completionDurations: number[] = [];
  let completedWithDeadlineCount = 0;
  let onTimeCompletedCount = 0;
  for (const e of completedInPeriod) {
    if (e.work.completedAt) {
      const diff = calculateDateDiffDays(e.work.receivedDate, e.work.completedAt);
      if (diff !== null && diff >= 0) completionDurations.push(diff);
    }
    if (e.work.targetDate && isValidIsoDate(e.work.targetDate)) {
      completedWithDeadlineCount += 1;
      if (e.deadlineStatus === 'SELESAI_TEPAT_WAKTU') {
        onTimeCompletedCount += 1;
      }
    }
  }

  const avgCompletionDays =
    completionDurations.length > 0
      ? Number((completionDurations.reduce((a, b) => a + b, 0) / completionDurations.length).toFixed(1))
      : null;

  const sortedDurations = [...completionDurations].sort((a, b) => a - b);
  const medianCompletionDays =
    sortedDurations.length === 0
      ? null
      : sortedDurations.length % 2 === 1
        ? sortedDurations[(sortedDurations.length - 1) / 2]
        : Number(
            (
              (sortedDurations[sortedDurations.length / 2 - 1] +
                sortedDurations[sortedDurations.length / 2]) /
              2
            ).toFixed(1),
          );

  const onTimeRatePercent =
    completedWithDeadlineCount > 0
      ? (onTimeCompletedCount / completedWithDeadlineCount) * 100
      : null;

  const kpis: WorkDashboardComputed['kpis'] = {
    total_works: {
      id: 'total_works',
      label: 'Total Pekerjaan',
      value: receivedInPeriod.length,
      formatted: String(receivedInPeriod.length),
      subtitle: 'Masuk pada periode terpilih',
    },
    active_works: {
      id: 'active_works',
      label: 'Pekerjaan Aktif',
      value: activeMatchesFilter.length,
      formatted: String(activeMatchesFilter.length),
      subtitle: 'Belum selesai / dibatalkan / arsip',
    },
    new_works: {
      id: 'new_works',
      label: 'Pekerjaan Baru',
      value: newWorksCount,
      formatted: String(newWorksCount),
      subtitle: 'Status belum dimulai',
    },
    in_progress_works: {
      id: 'in_progress_works',
      label: 'Dalam Proses',
      value: inProgressCount,
      formatted: String(inProgressCount),
      subtitle: 'Sedang dikerjakan / review',
    },
    waiting_docs_works: {
      id: 'waiting_docs_works',
      label: 'Menunggu Berkas',
      value: waitingDocsCount,
      formatted: String(waitingDocsCount),
      subtitle: 'Tahap pengumpulan persyaratan',
    },
    waiting_external_works: {
      id: 'waiting_external_works',
      label: 'Menunggu Pihak Eksternal',
      value: waitingExternalCount,
      formatted: String(waitingExternalCount),
      subtitle: 'Menunggu instansi / pihak lain',
    },
    ready_handover_works: {
      id: 'ready_handover_works',
      label: 'Siap Diserahkan',
      value: readyHandoverCount,
      formatted: String(readyHandoverCount),
      subtitle: 'Selesai operasional, siap serah',
    },
    completed_works: {
      id: 'completed_works',
      label: 'Pekerjaan Selesai',
      value: completedInPeriod.length,
      formatted: String(completedInPeriod.length),
      subtitle: 'Berdasarkan tanggal selesai periode',
    },
    overdue_works: {
      id: 'overdue_works',
      label: 'Melewati Deadline',
      value: overdueWorks.length,
      formatted: String(overdueWorks.length),
      subtitle: 'Pekerjaan aktif terlambat',
    },
    on_hold_works: {
      id: 'on_hold_works',
      label: 'Pekerjaan Ditunda',
      value: onHoldCount,
      formatted: String(onHoldCount),
      subtitle: 'Sedang ditangguhkan sementara',
    },
    total_service_value: {
      id: 'total_service_value',
      label: 'Total Nilai Pekerjaan',
      value: totalServiceValue,
      formatted: formatRupiah(totalServiceValue),
      subtitle: 'Nilai rencana/disepakati (bukan omzet)',
    },
    avg_completion_days: {
      id: 'avg_completion_days',
      label: 'Rata-rata Durasi Selesai',
      value: avgCompletionDays,
      formatted: avgCompletionDays === null ? '—' : `${String(avgCompletionDays).replace('.', ',')} hari`,
      subtitle: `${completionDurations.length} pekerjaan selesai`,
    },
    on_time_rate: {
      id: 'on_time_rate',
      label: 'On-Time Completion Rate',
      value: onTimeRatePercent,
      formatted: onTimeRatePercent === null ? '—' : `${formatIndonesianPercent(onTimeRatePercent)}%`,
      subtitle:
        completedWithDeadlineCount === 0
          ? 'Belum ada pekerjaan selesai ber-deadline'
          : `${onTimeCompletedCount} dari ${completedWithDeadlineCount} tepat waktu`,
    },
  };

  // Monthly trends (last 6 months or range buckets)
  const monthBuckets = new Map<string, { monthKey: string; label: string; incomingCount: number; completedCount: number }>();
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const addMonthBucket = (ym: string) => {
    if (!monthBuckets.has(ym)) {
      const [y, m] = ym.split('-').map(Number);
      monthBuckets.set(ym, {
        monthKey: ym,
        label: `${MONTHS_SHORT[(m || 1) - 1]} ${String(y).slice(-2)}`,
        incomingCount: 0,
        completedCount: 0,
      });
    }
    return monthBuckets.get(ym)!;
  };

  for (const e of receivedInPeriod) {
    addMonthBucket(e.work.receivedDate.slice(0, 7)).incomingCount += 1;
  }
  for (const e of completedInPeriod) {
    if (e.work.completedAt) {
      addMonthBucket(e.work.completedAt.slice(0, 7)).completedCount += 1;
    }
  }
  const monthlyIncomingAndCompleted = Array.from(monthBuckets.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey),
  );

  // Distributions
  const statusDistMap = new Map<string, { statusId: string; statusName: string; color: WorkStatusColor; count: number; sortOrder: number }>();
  for (const e of activeMatchesFilter) {
    const existing = statusDistMap.get(e.status.id);
    if (existing) existing.count += 1;
    else {
      statusDistMap.set(e.status.id, {
        statusId: e.status.id,
        statusName: e.status.name,
        color: e.status.color,
        count: 1,
        sortOrder: e.status.sortOrder,
      });
    }
  }
  const statusDistribution = Array.from(statusDistMap.values())
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ statusId, statusName, color, count }) => ({ statusId, statusName, color, count }));

  const priorityOrder: WorkPriority[] = ['URGENT', 'HIGH', 'NORMAL', 'LOW'];
  const priorityDistribution = priorityOrder.map((p) => ({
    priority: p,
    label: WORK_PRIORITY_LABELS[p],
    count: activeMatchesFilter.filter((e) => e.work.priority === p).length,
  }));

  const serviceMap = new Map<
    string,
    {
      categoryId: string;
      categoryName: string;
      count: number;
      totalValue: number;
      totalInvoiced: number;
      actualModalCost: number;
      actualProfit: number;
      durationSum: number;
      durationCount: number;
    }
  >();
  for (const e of receivedInPeriod) {
    const catId = e.work.workCategoryId;
    const catName = e.category?.name || e.work.workCategoryNameSnapshot || 'Lainnya';
    const cur = serviceMap.get(catId) || {
      categoryId: catId,
      categoryName: catName,
      count: 0,
      totalValue: 0,
      totalInvoiced: 0,
      actualModalCost: 0,
      actualProfit: 0,
      durationSum: 0,
      durationCount: 0,
    };
    cur.count += 1;
    cur.totalValue += e.financialSummary.effectiveServiceValue;
    cur.totalInvoiced += e.financialSummary.totalInvoiceFinal;
    cur.actualModalCost += e.financialSummary.totalActualModalCost;
    cur.actualProfit += e.financialSummary.invoiceBasedProfit;
    if (e.work.statusClassification === 'COMPLETED' && e.work.completedAt) {
      const diff = calculateDateDiffDays(e.work.receivedDate, e.work.completedAt);
      if (diff !== null && diff >= 0) {
        cur.durationSum += diff;
        cur.durationCount += 1;
      }
    }
    serviceMap.set(catId, cur);
  }
  const topServicesByCount = Array.from(serviceMap.values())
    .sort((a, b) => b.count - a.count)
    .map((s) => ({
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      count: s.count,
      totalValue: s.totalValue,
      actualProfit: s.actualProfit,
      avgDurationDays: s.durationCount > 0 ? Number((s.durationSum / s.durationCount).toFixed(1)) : null,
    }));

  const valueByService = Array.from(serviceMap.values())
    .sort((a, b) => b.totalValue - a.totalValue)
    .map((s) => ({
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      count: s.count,
      totalValue: s.totalValue,
      totalInvoiced: s.totalInvoiced,
    }));

  const topServicesByProfit = Array.from(serviceMap.values())
    .sort((a, b) => b.actualProfit - a.actualProfit)
    .map((s) => ({
      categoryId: s.categoryId,
      categoryName: s.categoryName,
      count: s.count,
      totalRevenue: s.totalInvoiced,
      actualModalCost: s.actualModalCost,
      actualProfit: s.actualProfit,
    }));

  // PIC distribution across active + completed in period
  const picMap = new Map<
    string,
    {
      assigneeId: string;
      assigneeName: string;
      activeCount: number;
      completedCount: number;
      overdueCount: number;
      durationSum: number;
      durationCount: number;
      totalValue: number;
    }
  >();
  for (const e of [...activeMatchesFilter, ...completedInPeriod]) {
    const pid = e.work.assigneeId || '__UNASSIGNED__';
    const pname = e.assignee?.name || 'Belum Ditugaskan';
    const cur = picMap.get(pid) || {
      assigneeId: pid,
      assigneeName: pname,
      activeCount: 0,
      completedCount: 0,
      overdueCount: 0,
      durationSum: 0,
      durationCount: 0,
      totalValue: 0,
    };
    if (e.work.statusClassification === 'COMPLETED') {
      cur.completedCount += 1;
      if (e.work.completedAt) {
        const diff = calculateDateDiffDays(e.work.receivedDate, e.work.completedAt);
        if (diff !== null && diff >= 0) {
          cur.durationSum += diff;
          cur.durationCount += 1;
        }
      }
    } else if (e.work.statusClassification !== 'CANCELLED' && !e.work.isArchived) {
      cur.activeCount += 1;
      if (e.deadlineStatus === 'TERLAMBAT') cur.overdueCount += 1;
      cur.totalValue += e.financialSummary.effectiveServiceValue;
    }
    picMap.set(pid, cur);
  }
  const picDistribution = Array.from(picMap.values())
    .map((p) => ({
      assigneeId: p.assigneeId,
      assigneeName: p.assigneeName,
      activeCount: p.activeCount,
      completedCount: p.completedCount,
      overdueCount: p.overdueCount,
      avgCompletionDays: p.durationCount > 0 ? Number((p.durationSum / p.durationCount).toFixed(1)) : null,
      totalValue: p.totalValue,
    }))
    .sort((a, b) => b.activeCount + b.completedCount - (a.activeCount + a.completedCount));

  const nearestDeadlines = activeMatchesFilter
    .filter(
      (e) =>
        e.work.targetDate &&
        isValidIsoDate(e.work.targetDate) &&
        (e.deadlineStatus === 'JATUH_TEMPO_HARI_INI' ||
          e.deadlineStatus === 'MENDEKATI_DEADLINE' ||
          e.deadlineStatus === 'AMAN'),
    )
    .sort((a, b) => a.work.targetDate.localeCompare(b.work.targetDate))
    .slice(0, 8);

  const staleWorks = activeMatchesFilter
    .filter((e) => {
      const updatedIso = e.work.updatedAt.slice(0, 10);
      const daysIdle = calculateDateDiffDays(updatedIso, todayIso);
      return daysIdle !== null && daysIdle >= staleDays;
    })
    .sort((a, b) => a.work.updatedAt.localeCompare(b.work.updatedAt))
    .slice(0, 8);

  const incompleteDocWorks = activeMatchesFilter
    .filter(
      (e) =>
        e.docTotalCount === 0 ||
        e.docPendingCount > 0 ||
        e.docRevisionCount > 0 ||
        e.requiredIncompleteCount > 0,
    )
    .sort((a, b) => b.requiredIncompleteCount - a.requiredIncompleteCount)
    .slice(0, 8);

  const highestProgressWorks = [...activeMatchesFilter]
    .sort((a, b) => b.progressPercent - a.progressPercent)
    .slice(0, 8);

  const budgetSummaryRows = receivedInPeriod
    .filter((e) => e.financialSummary.estimatedModalCost > 0 || e.financialSummary.totalActualModalCost > 0)
    .map((e) => ({
      workId: e.work.id,
      workNumber: e.work.workNumber,
      workName: e.work.workName,
      estimatedCost: e.financialSummary.estimatedModalCost,
      actualCost: e.financialSummary.totalActualModalCost,
      difference: e.financialSummary.budgetRemaining,
      utilizationPercent: e.financialSummary.budgetUtilizationPercent,
      budgetStatus: e.financialSummary.budgetStatus,
    }))
    .slice(0, 10);

  // Average duration per status derived from status-change activities
  const statusDurMap = new Map<string, { sumDays: number; count: number }>();
  for (const e of filteredPool) {
    const acts = (activitiesByWorkId[e.work.id] || [])
      .filter((a) => a.eventType === 'WORK_CREATED' || a.eventType === 'STATUS_CHANGED' || a.eventType === 'WORK_COMPLETED')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    for (let i = 0; i < acts.length; i += 1) {
      const act = acts[i];
      if (act.eventType === 'STATUS_CHANGED' && act.previousValue) {
        const prevTime = i > 0 ? acts[i - 1].createdAt.slice(0, 10) : e.work.receivedDate;
        const curTime = act.createdAt.slice(0, 10);
        const days = calculateDateDiffDays(prevTime, curTime);
        if (days !== null && days >= 0) {
          const cur = statusDurMap.get(act.previousValue) || { sumDays: 0, count: 0 };
          cur.sumDays += Math.max(0.5, days);
          cur.count += 1;
          statusDurMap.set(act.previousValue, cur);
        }
      }
    }
  }
  const avgDurationPerStatus = Array.from(statusDurMap.entries()).map(([statusName, d]) => ({
    statusName,
    avgDays: Number((d.sumDays / d.count).toFixed(1)),
    sampleCount: d.count,
  }));

  // Blocker causes aggregation
  const causeMap = new Map<string, { cause: string; count: number; openCount: number }>();
  for (const e of filteredPool) {
    for (const blk of blockersByWorkId[e.work.id] || []) {
      const rawCause = blk.cause.trim() || 'Lainnya';
      const key = normalizeWhitespaceAndCase(rawCause);
      const cur = causeMap.get(key) || { cause: rawCause, count: 0, openCount: 0 };
      cur.count += 1;
      if (blk.status !== 'RESOLVED') cur.openCount += 1;
      causeMap.set(key, cur);
    }
  }
  const blockerCauses = Array.from(causeMap.values()).sort((a, b) => b.count - a.count);

  const overdueDaysVals = overdueWorks
    .map((e) => Math.abs(e.daysToDeadline ?? 0))
    .filter((d) => d > 0);
  const avgOverdueDays =
    overdueDaysVals.length > 0
      ? Number((overdueDaysVals.reduce((a, b) => a + b, 0) / overdueDaysVals.length).toFixed(1))
      : null;

  const docPercentages = activeMatchesFilter
    .filter((e) => e.docTotalCount > 0)
    .map((e) => (e.docVerifiedCount / e.docTotalCount) * 100);
  const docCompletenessAveragePercent =
    docPercentages.length > 0
      ? Number((docPercentages.reduce((a, b) => a + b, 0) / docPercentages.length).toFixed(1))
      : null;

  const totalEstimatedCost = receivedInPeriod.reduce(
    (s, e) => s + e.financialSummary.estimatedModalCost,
    0,
  );
  const totalActualCost = receivedInPeriod.reduce(
    (s, e) => s + e.financialSummary.totalActualModalCost,
    0,
  );

  return {
    rangeLabel: range.rangeDisplay,
    kpis,
    receivedInPeriod,
    completedInPeriod,
    activeMatchesFilter,
    analytics: {
      monthlyIncomingAndCompleted,
      activeCount: activeMatchesFilter.length,
      backlogCount: activeMatchesFilter.filter(
        (e) => e.work.statusClassification === 'NOT_STARTED' || e.work.statusClassification === 'WAITING' || e.work.statusClassification === 'ON_HOLD',
      ).length,
      avgCompletionDays,
      medianCompletionDays,
      onTimeRatePercent,
      onTimeCompletedCount,
      completedWithDeadlineCount,
      overdueCount: overdueWorks.length,
      avgOverdueDays,
      topServicesByCount,
      topServicesByProfit,
      picDistribution,
      docCompletenessAveragePercent,
      avgDurationPerStatus,
      blockerCauses,
      totalEstimatedCost,
      totalActualCost,
    },
    nearestDeadlines,
    overdueWorks,
    staleWorks,
    incompleteDocWorks,
    highestProgressWorks,
    statusDistribution,
    priorityDistribution,
    valueByService,
    budgetSummaryRows,
  };
}

// ============================================================================
// CALENDAR DERIVATION & REMINDER ENGINE (ASIA/JAKARTA)
// ============================================================================

export function buildDerivedCalendarAgenda(params: {
  enrichedWorks: EnrichedWorkItem[];
  checklistsByWorkId: Record<string, WorkChecklistItem[]>;
  customEvents: WorkItem extends never ? never : import('./workTypes').WorkCalendarEvent[];
  assignees: WorkAssignee[];
  invoiceDueDaysAfterIssue?: number;
}): DerivedCalendarAgendaItem[] {
  const assigneeMap = new Map(params.assignees.map((a) => [a.id, a.name]));
  const items: DerivedCalendarAgendaItem[] = [];

  for (const e of params.enrichedWorks) {
    if (e.work.isDraft || e.work.isArchived) continue;
    const w = e.work;
    const picName = assigneeMap.get(w.assigneeId) || 'Belum ditugaskan';
    const isCompleted = w.statusClassification === 'COMPLETED';
    const isCancelled = w.statusClassification === 'CANCELLED';

    if (w.receivedDate && isValidIsoDate(w.receivedDate)) {
      items.push({
        id: `work_recv_${w.id}`,
        source: 'WORK',
        title: `Pekerjaan Masuk: ${w.workName}`,
        agendaType: 'WORK_RECEIVED',
        workId: w.id,
        workNumber: w.workNumber,
        workName: w.workName,
        clientName: w.clientSnapshot.name,
        eventDate: w.receivedDate,
        startTime: '09:00',
        endTime: '',
        location: '',
        assigneeName: picName,
        notes: w.workCategoryNameSnapshot,
        status: 'SELESAI',
      });
    }

    if (w.targetDate && isValidIsoDate(w.targetDate)) {
      items.push({
        id: `work_due_${w.id}`,
        source: 'WORK',
        title: `Deadline: ${w.workName}`,
        agendaType: 'WORK_DEADLINE',
        workId: w.id,
        workNumber: w.workNumber,
        workName: w.workName,
        clientName: w.clientSnapshot.name,
        eventDate: w.targetDate,
        startTime: '17:00',
        endTime: '',
        location: '',
        assigneeName: picName,
        notes: `Status: ${e.status.name}`,
        status: isCompleted ? 'SELESAI' : isCancelled ? 'DIBATALKAN' : 'TERJADWAL',
      });
    }

    if (w.followUpDate && isValidIsoDate(w.followUpDate) && !isCompleted && !isCancelled) {
      items.push({
        id: `work_fu_${w.id}`,
        source: 'WORK',
        title: `Follow-up Klien: ${w.clientSnapshot.name}`,
        agendaType: 'FOLLOW_UP',
        workId: w.id,
        workNumber: w.workNumber,
        workName: w.workName,
        clientName: w.clientSnapshot.name,
        eventDate: w.followUpDate,
        startTime: '10:00',
        endTime: '',
        location: '',
        assigneeName: picName,
        notes: w.workName,
        status: 'TERJADWAL',
      });
    }

    // Checklist deadlines
    for (const chk of params.checklistsByWorkId[w.id] || []) {
      if (
        chk.dueDate &&
        isValidIsoDate(chk.dueDate) &&
        chk.status !== 'NOT_APPLICABLE'
      ) {
        items.push({
          id: `chk_due_${chk.id}`,
          source: 'CHECKLIST',
          title: `Checklist: ${chk.title}`,
          agendaType: 'CHECKLIST_DEADLINE',
          workId: w.id,
          workNumber: w.workNumber,
          workName: w.workName,
          clientName: w.clientSnapshot.name,
          eventDate: chk.dueDate,
          startTime: '16:00',
          endTime: '',
          location: '',
          assigneeName: assigneeMap.get(chk.assigneeId) || picName,
          notes: `${chk.groupName} (${CHECKLIST_STATUS_LABELS[chk.status]})`,
          status: chk.status === 'COMPLETED' ? 'SELESAI' : 'TERJADWAL',
        });
      }
    }

    // Linked Invoice payment due estimates (if unpaid)
    const dueDays = Math.max(1, params.invoiceDueDaysAfterIssue ?? 14);
    for (const inv of e.financialSummary.linkedInvoices) {
      if (inv.remainingReceivable > 0 && isValidIsoDate(inv.document.documentDate)) {
        const dueIso = addDaysIso(inv.document.documentDate, dueDays);
        items.push({
          id: `inv_due_${inv.document.id}`,
          source: 'PAYMENT',
          title: `Jatuh Tempo Invoice ${inv.document.letterNumber}`,
          agendaType: 'PAYMENT_DUE',
          workId: w.id,
          workNumber: w.workNumber,
          workName: w.workName,
          clientName: w.clientSnapshot.name,
          eventDate: dueIso,
          startTime: '15:00',
          endTime: '',
          location: '',
          assigneeName: picName,
          notes: `Sisa tagihan ${formatRupiah(inv.remainingReceivable)}`,
          status: 'TERJADWAL',
        });
      }
    }
  }

  const workById = new Map(params.enrichedWorks.map((e) => [e.work.id, e]));
  for (const ev of params.customEvents) {
    if (!isValidIsoDate(ev.eventDate)) continue;
    const ew = workById.get(ev.workId);
    items.push({
      id: ev.id,
      source: 'CUSTOM',
      title: ev.title,
      agendaType: ev.agendaType,
      workId: ev.workId,
      workNumber: ew?.work.workNumber || '—',
      workName: ew?.work.workName || 'Agenda Umum Kantor',
      clientName: ew?.work.clientSnapshot.name || '',
      eventDate: ev.eventDate,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '',
      location: ev.location || '',
      assigneeName: assigneeMap.get(ev.assigneeId) || 'Tim Kantor',
      notes: ev.notes || '',
      status: ev.status,
      customEvent: ev,
    });
  }

  return items.sort((a, b) => {
    const d = a.eventDate.localeCompare(b.eventDate);
    if (d !== 0) return d;
    return a.startTime.localeCompare(b.startTime);
  });
}

export function generateWorkReminders(params: {
  enrichedWorks: EnrichedWorkItem[];
  checklistsByWorkId: Record<string, WorkChecklistItem[]>;
  customEvents: import('./workTypes').WorkCalendarEvent[];
  reminderStates: WorkReminderState[];
  settings: WorkSettings;
  todayWibIso?: string;
}): WorkReminderNotification[] {
  if (!params.settings.enableInAppNotifications) return [];

  const todayIso = params.todayWibIso || getJakartaTodayIso();
  const stateMap = new Map(params.reminderStates.map((r) => [r.id, r]));
  const notifications: WorkReminderNotification[] = [];

  const pushIfActive = (item: Omit<WorkReminderNotification, 'isRead' | 'snoozedUntil'>) => {
    const st = stateMap.get(item.id);
    if (st?.snoozedUntil && st.snoozedUntil > todayIso) return;
    notifications.push({
      ...item,
      isRead: Boolean(st?.isRead),
      snoozedUntil: st?.snoozedUntil || null,
    });
  };

  for (const e of params.enrichedWorks) {
    const w = e.work;
    if (w.isDraft || w.isArchived) continue;
    if (w.statusClassification === 'COMPLETED' || w.statusClassification === 'CANCELLED') continue;

    if (w.reminderConfig.enabled && w.targetDate && isValidIsoDate(w.targetDate)) {
      const days = calculateDateDiffDays(todayIso, w.targetDate) ?? 0;
      if (days < 0 && w.reminderConfig.overdue) {
        pushIfActive({
          id: `rem_over_${w.id}_${w.targetDate}`,
          kind: 'WORK_OVERDUE',
          title: `Melewati Deadline (${Math.abs(days)} hari)`,
          workId: w.id,
          workNumber: w.workNumber,
          workName: w.workName,
          dueDate: w.targetDate,
          urgency: 'CRITICAL',
          description: `Target penyelesaian ${formatIndonesianShortDate(w.targetDate)} telah terlewat.`,
        });
      } else if (days === 0 && w.reminderConfig.onDeadline) {
        pushIfActive({
          id: `rem_h0_${w.id}_${w.targetDate}`,
          kind: 'WORK_DEADLINE_TODAY',
          title: 'Jatuh Tempo Hari Ini',
          workId: w.id,
          workNumber: w.workNumber,
          workName: w.workName,
          dueDate: w.targetDate,
          urgency: 'CRITICAL',
          description: `Target penyelesaian berakhir hari ini (${formatIndonesianShortDate(w.targetDate)}).`,
        });
      } else if (days === 1 && w.reminderConfig.h1) {
        pushIfActive({
          id: `rem_h1_${w.id}_${w.targetDate}`,
          kind: 'WORK_DEADLINE_H1',
          title: 'Deadline Besok (H-1)',
          workId: w.id,
          workNumber: w.workNumber,
          workName: w.workName,
          dueDate: w.targetDate,
          urgency: 'WARNING',
          description: `Deadline pekerjaan pada ${formatIndonesianShortDate(w.targetDate)}.`,
        });
      } else if (days > 1 && days <= 3 && w.reminderConfig.h3) {
        pushIfActive({
          id: `rem_h3_${w.id}_${w.targetDate}`,
          kind: 'WORK_DEADLINE_H3',
          title: `Mendekati Deadline (H-${days})`,
          workId: w.id,
          workNumber: w.workNumber,
          workName: w.workName,
          dueDate: w.targetDate,
          urgency: 'WARNING',
          description: `Tersisa ${days} hari menuju target penyelesaian.`,
        });
      } else if (days > 3 && days <= 7 && w.reminderConfig.h7) {
        pushIfActive({
          id: `rem_h7_${w.id}_${w.targetDate}`,
          kind: 'WORK_DEADLINE_H7',
          title: `Pengingat H-${days} Deadline`,
          workId: w.id,
          workNumber: w.workNumber,
          workName: w.workName,
          dueDate: w.targetDate,
          urgency: 'INFO',
          description: `Target penyelesaian pada ${formatIndonesianShortDate(w.targetDate)}.`,
        });
      }
    }

    // Follow-up reminder
    if (w.followUpDate && isValidIsoDate(w.followUpDate) && w.followUpDate <= addDaysIso(todayIso, 1)) {
      pushIfActive({
        id: `rem_fu_${w.id}_${w.followUpDate}`,
        kind: 'FOLLOW_UP',
        title: w.followUpDate < todayIso ? 'Follow-up Klien Terlewat' : 'Jadwal Follow-up Klien',
        workId: w.id,
        workNumber: w.workNumber,
        workName: w.workName,
        dueDate: w.followUpDate,
        urgency: w.followUpDate < todayIso ? 'WARNING' : 'INFO',
        description: `Jadwal follow-up klien ${w.clientSnapshot.name}.`,
      });
    }

    // Stale work reminder
    const daysIdle = calculateDateDiffDays(w.updatedAt.slice(0, 10), todayIso);
    if (daysIdle !== null && daysIdle >= params.settings.staleWorkDaysThreshold) {
      pushIfActive({
        id: `rem_stale_${w.id}_${todayIso.slice(0, 7)}`,
        kind: 'STALE_WORK',
        title: `Belum Diperbarui (${daysIdle} hari)`,
        workId: w.id,
        workNumber: w.workNumber,
        workName: w.workName,
        dueDate: w.updatedAt.slice(0, 10),
        urgency: 'INFO',
        description: `Pekerjaan aktif tidak memiliki pembaruan selama ${daysIdle} hari.`,
      });
    }

    // Incomplete required checklist or pending doc revision
    if (e.docRevisionCount > 0 || (e.requiredIncompleteCount > 0 && e.daysToDeadline !== null && e.daysToDeadline <= 2)) {
      pushIfActive({
        id: `rem_doc_${w.id}_${e.docRevisionCount}_${e.requiredIncompleteCount}`,
        kind: e.docRevisionCount > 0 ? 'DOCUMENT_INCOMPLETE' : 'CHECKLIST_PENDING',
        title:
          e.docRevisionCount > 0
            ? `${e.docRevisionCount} Dokumen Perlu Revisi`
            : `${e.requiredIncompleteCount} Checklist Wajib Belum Selesai`,
        workId: w.id,
        workNumber: w.workNumber,
        workName: w.workName,
        dueDate: w.targetDate || todayIso,
        urgency: 'WARNING',
        description: `Periksa kelengkapan berkas dan checklist pada ${w.workName}.`,
      });
    }

    // Unpaid invoice due
    const dueDays = Math.max(1, params.settings.invoiceDueDaysAfterIssue || 14);
    for (const inv of e.financialSummary.linkedInvoices) {
      if (inv.remainingReceivable > 0 && isValidIsoDate(inv.document.documentDate)) {
        const invDue = addDaysIso(inv.document.documentDate, dueDays);
        if (invDue <= addDaysIso(todayIso, 3)) {
          pushIfActive({
            id: `rem_inv_${inv.document.id}_${invDue}`,
            kind: 'INVOICE_DUE',
            title: invDue < todayIso ? `Invoice ${inv.document.letterNumber} Lewat Jatuh Tempo` : `Invoice ${inv.document.letterNumber} Mendekati Jatuh Tempo`,
            workId: w.id,
            workNumber: w.workNumber,
            workName: w.workName,
            dueDate: invDue,
            urgency: invDue < todayIso ? 'CRITICAL' : 'WARNING',
            description: `Sisa piutang ${formatRupiah(inv.remainingReceivable)}.`,
          });
        }
      }
    }
  }

  // Upcoming signing / meetings
  const workMap = new Map(params.enrichedWorks.map((e) => [e.work.id, e.work]));
  for (const ev of params.customEvents) {
    if (ev.status !== 'TERJADWAL') continue;
    if (ev.agendaType === 'SIGNING' || ev.agendaType === 'CLIENT_MEETING' || ev.agendaType === 'DOCUMENT_HANDOVER') {
      const diff = calculateDateDiffDays(todayIso, ev.eventDate);
      if (diff !== null && diff >= 0 && diff <= 2) {
        const w = workMap.get(ev.workId);
        pushIfActive({
          id: `rem_ev_${ev.id}_${ev.eventDate}`,
          kind:
            ev.agendaType === 'SIGNING'
              ? 'SIGNING_SCHEDULE'
              : ev.agendaType === 'CLIENT_MEETING'
                ? 'CLIENT_MEETING'
                : 'DOCUMENT_HANDOVER',
          title: `${WORK_AGENDA_TYPE_LABELS[ev.agendaType]}: ${ev.title}`,
          workId: ev.workId,
          workNumber: w?.workNumber || '—',
          workName: w?.workName || ev.title,
          dueDate: ev.eventDate,
          urgency: diff === 0 ? 'CRITICAL' : 'WARNING',
          description: `${formatIndonesianShortDate(ev.eventDate)} pukul ${ev.startTime || '09:00'} WIB`,
        });
      }
    }
  }

  const urgencyRank = { CRITICAL: 0, WARNING: 1, INFO: 2 };
  return notifications.sort((a, b) => {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    if (urgencyRank[a.urgency] !== urgencyRank[b.urgency]) {
      return urgencyRank[a.urgency] - urgencyRank[b.urgency];
    }
    return a.dueDate.localeCompare(b.dueDate);
  });
}

// ============================================================================
// SELECTIVE WORK DUPLICATION SNAPSHOT BUILDER (SECTION 26)
// ============================================================================

export interface WorkDuplicateSelectionOptions {
  newWorkName: string;
  copyService: boolean;
  copyDescription: boolean;
  copyWorkflow: boolean;
  copyChecklists: boolean;
  copyEstimatedCosts: boolean;
  copyServiceValue: boolean;
  copyFolderStructure: boolean;
  copyReminderConfig: boolean;
  copyClientBasicInfo: boolean;
  explicitDocumentIdsToLink: string[];
}

export function buildDuplicatedWorkDraftPayload(
  source: WorkItem,
  sourceChecklists: WorkChecklistItem[],
  options: WorkDuplicateSelectionOptions,
  defaultWorkflow: WorkWorkflow,
  todayWibIso: string = getJakartaTodayIso(),
): {
  workName: string;
  workCategoryId: string;
  workCategoryNameSnapshot: string;
  description: string;
  workflowId: string;
  workflowSnapshot: WorkItem['workflowSnapshot'];
  statusId: string;
  statusClassification: WorkStatusClassification;
  priority: WorkPriority;
  assigneeId: string;
  receivedDate: string;
  startDate: string;
  targetDate: string;
  estimatedServiceValue: number;
  agreedServiceValue: number | null;
  estimatedCostAmount: number;
  estimatedCostItems: WorkEstimatedCostItem[];
  folderStructure: WorkVirtualFolder[];
  reminderConfig: WorkReminderConfig;
  clientId: string;
  clientSnapshot: WorkItem['clientSnapshot'];
  checklists: Array<{
    groupId: string;
    groupName: string;
    title: string;
    description: string;
    isRequired: boolean;
    requiresVerification: boolean;
    sortOrder: number;
  }>;
  explicitDocumentIdsToLink: string[];
} {
  const wfId = options.copyWorkflow ? source.workflowId : defaultWorkflow.id;
  const wfSnapshot = options.copyWorkflow
    ? { ...source.workflowSnapshot, statusIds: [...source.workflowSnapshot.statusIds] }
    : { id: defaultWorkflow.id, name: defaultWorkflow.name, statusIds: [...defaultWorkflow.statusIds] };

  const estItems = options.copyEstimatedCosts
    ? source.estimatedCostItems.map((it) => ({ ...it }))
    : [];

  return {
    workName: options.newWorkName.trim() || `${source.workName} (Salinan)`,
    workCategoryId: options.copyService ? source.workCategoryId : 'wcat_lainnya',
    workCategoryNameSnapshot: options.copyService ? source.workCategoryNameSnapshot : 'Layanan Lainnya',
    description: options.copyDescription ? source.description : '',
    workflowId: wfId,
    workflowSnapshot: wfSnapshot,
    // Always reset status & progress to fresh initial state (Section 26)
    statusId: defaultWorkflow.initialStatusId || 'st_new',
    statusClassification: 'NOT_STARTED',
    priority: source.priority,
    assigneeId: source.assigneeId,
    receivedDate: todayWibIso,
    startDate: todayWibIso,
    targetDate: '',
    estimatedServiceValue: options.copyServiceValue ? source.estimatedServiceValue : 0,
    agreedServiceValue: options.copyServiceValue ? source.agreedServiceValue : null,
    estimatedCostAmount: options.copyEstimatedCosts ? calculateEstimatedModalTotal(estItems) : 0,
    estimatedCostItems: estItems,
    folderStructure: options.copyFolderStructure
      ? source.folderStructure.map((f) => ({ ...f }))
      : DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
    reminderConfig: options.copyReminderConfig
      ? { ...source.reminderConfig }
      : { ...DEFAULT_REMINDER_CONFIG },
    clientId: options.copyClientBasicInfo ? source.clientId : '',
    // Never copy sensitive client internal notes automatically (Section 26)
    clientSnapshot: options.copyClientBasicInfo
      ? { ...source.clientSnapshot, notes: '' }
      : {
          id: '',
          clientType: 'INDIVIDUAL',
          name: '',
          contactPerson: '',
          phone: '',
          email: '',
          address: '',
          notes: '',
        },
    checklists: options.copyChecklists
      ? [...sourceChecklists]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((c, idx) => ({
            groupId: c.groupId,
            groupName: c.groupName,
            title: c.title,
            description: c.description,
            isRequired: c.isRequired,
            requiresVerification: c.requiresVerification,
            sortOrder: idx + 1,
          }))
      : [],
    explicitDocumentIdsToLink: options.explicitDocumentIdsToLink,
  };
}
