export type MonthlyActivityCategoryId =
  | 'NOTARIAL_DEED'
  | 'LEGALIZATION'
  | 'WAARMERKING'
  | 'PROTEST';

export interface MonthlyActivityCounts {
  notarialDeed: number;
  legalization: number;
  waarmerking: number;
  protest: number;
}

export interface MonthlyActivityAdjustments {
  notarialDeed: number;
  legalization: number;
  waarmerking: number;
  protest: number;
}

export interface MonthlyActivityAdjustmentReasons {
  notarialDeed: string;
  legalization: string;
  waarmerking: string;
  protest: string;
}

export type ActivityEntryType = 'INDIVIDUAL' | 'AGGREGATE';
export type ActivitySourceType = 'INVOICE' | 'MANUAL' | 'WORK_MANAGEMENT';
export type ActivityVerificationStatus =
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'NEEDS_RECONCILIATION';
export type ActivityRecordStatus = 'ACTIVE' | 'CANCELLED';

export type InvoiceReportClassificationStatus =
  | 'UNCLASSIFIED'
  | 'NOT_INCLUDED'
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'NEEDS_RECONCILIATION';

export type MonthlyReportEntryMode = 'MANUAL' | 'AUTOMATIC' | 'HYBRID';
export type MonthlyReportSourceMode = 'INVOICE_ONLY' | 'MANUAL_ONLY' | 'ALL_CONFIRMED';
export type MonthlyReportDocumentStatus = 'DRAFT' | 'FINAL';
export type MonthlyReportSubmissionStatus = 'BELUM_DIKIRIM' | 'SUDAH_DIKIRIM' | 'DITERIMA';
export type ActivityDateDefaultMode = 'INVOICE_DATE' | 'TODAY' | 'MANUAL';
export type ReportPeriodDefaultMode = 'CURRENT_MONTH' | 'PREVIOUS_MONTH';

export type ZeroValueFormatPreset =
  | 'DASH_NIHIL_AKTA' // -(Nihil) Akta
  | 'DASH_SPACE_NIHIL_AKTA' // - (Nihil) Akta
  | 'ZERO_NIHIL_AKTA' // 0 (Nihil) Akta
  | 'NIHIL_ONLY' // Nihil
  | 'ZERO_NOL_AKTA' // 0 (nol) Akta
  | 'ZERO_AKTA' // 0 Akta
  | 'CUSTOM';

export type MonthlyReportAttachmentMode = 'NONE' | 'MANUAL' | 'ACTIVITY_RECAP';
export type MonthlyReportStampMode = 'NONE' | 'EXISTING_OFFICE_STAMP' | 'CUSTOM_REPORT_STAMP';

export interface NotaryActivityRecord {
  id: string;
  categoryId: MonthlyActivityCategoryId;
  quantity: number;
  activityDate: string; // YYYY-MM-DD
  activityYear: number;
  activityMonth: number; // 1..12
  registerNumber: string;
  registerNumbers: string[];
  registerScope: string; // e.g. 'AKTA_2026', 'LEG_2026', etc.
  entryType: ActivityEntryType;
  sourceType: ActivitySourceType;
  clientReference: string;
  description: string;
  verificationStatus: ActivityVerificationStatus;
  verifiedAt: string | null;
  verifiedBy: string | null;
  status: ActivityRecordStatus;
  version: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface NotaryActivityInvoiceLink {
  id: string; // deterministic: `${activityId}__${invoiceId}`
  invoiceId: string;
  activityId: string;
  linkedAt: string;
  linkedBy: string;
  status: ActivityRecordStatus;
}

export interface NotaryActivityWorkLink {
  id: string; // deterministic: `${activityId}__${workId}`
  workId: string;
  activityId: string;
  linkedAt: string;
  linkedBy: string;
  status: ActivityRecordStatus;
}

export interface InvoiceReportMeta {
  invoiceId: string;
  included: boolean;
  classificationStatus: InvoiceReportClassificationStatus;
  activityDateMode: ActivityDateDefaultMode;
  defaultActivityDate: string;
  separatePerCategory: boolean;
  note: string;
  updatedAt: string;
}

export interface MonthlyReportRecipient {
  id: string;
  recipientName: string; // e.g. "KETUA MAJELIS PENGAWAS DAERAH NOTARIS"
  position: string; // e.g. "Ketua"
  institution: string; // e.g. "Majelis Pengawas Daerah Notaris"
  region: string; // e.g. "Kota Bandung"
  address: string;
  city: string;
  province: string;
  postalCode: string;
  notes: string;
  isActive: boolean;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyReportLetterheadConfig {
  source: 'EXISTING_PROFILE' | 'CUSTOM';
  notaryName: string;
  notaryTitle: string; // e.g. "NOTARIS"
  decreeText: string; // e.g. "SK. Menteri Hukum dan Hak Asasi Manusia Republik Indonesia"
  decreeNumber: string;
  decreeYear: string;
  officeAddress: string;
  officeEmail: string;
  officePhone: string;
  city: string;
  fontFamily: 'TimesRoman' | 'Helvetica';
  nameFontSize: number; // 14..22
  titleFontSize: number; // 11..18
  decreeFontSize: number; // 8..12
  alignment: 'center' | 'left';
  lineHeight: number; // 1.1..1.6
  showDivider: boolean;
  dividerStyle: 'double' | 'single';
  dividerThickness: number; // 0.5..3
  bottomSpacing: number; // 8..32
}

export interface MonthlyReportNumberingConfig {
  mode: 'AUTO' | 'MANUAL';
  pattern: string; // e.g. "{sequence}/Notaris/{year}"
  officeCode: string;
  resetCycle: 'YEARLY' | 'MONTHLY';
  sequencePadding: number; // 2..4
}

export interface MonthlyReportSignatureConfig {
  showCityDate: boolean;
  city: string;
  closingSalutation: string; // e.g. "Hormat saya,"
  notaryName: string;
  notaryPosition: string; // e.g. "Notaris"
  notaryDegree: string;
  alignment: 'right' | 'center' | 'left';
  signatureSpaceHeight: number; // 48..120
  underlineName: boolean;
}

export interface MonthlyReportStampConfig {
  mode: MonthlyReportStampMode;
  widthPt: number; // 70..200
  offsetX: number; // -80..80
  offsetY: number; // -40..40
  opacity: number; // 0.5..1
}

export interface MonthlyReportFooterConfig {
  enabled: boolean;
  textLine1: string; // defaults to officeAddress
  textLine2: string; // defaults to email & phone
  alignment: 'center' | 'left' | 'right';
  fontSize: number; // 8..11
  colorHex: string; // e.g. "#374151"
  underline: boolean;
  showDivider: boolean;
  bottomOffsetPt: number; // 24..64
}

export interface MonthlyReportPageLayoutConfig {
  fontFamily: 'TimesRoman' | 'Helvetica';
  bodyFontSize: number; // 10..13
  listFontSize: number; // 10..13
  lineHeight: number; // 1.15..1.7
  paragraphSpacing: number; // 6..20
  sectionSpacing: number; // 8..24
  listItemSpacing: number; // 3..14
  marginTop: number; // 36..80
  marginBottom: number; // 40..84
  marginLeft: number; // 44..84
  marginRight: number; // 44..84
}

export interface MonthlyReportTemplate {
  id: string;
  name: string;
  description: string;
  version: number;
  isDefault: boolean;
  isActive: boolean;
  letterheadConfig: MonthlyReportLetterheadConfig;
  defaultRecipientId: string | null;
  numberingConfig: MonthlyReportNumberingConfig;
  defaultAttachmentLabel: string; // e.g. "1 (satu) berkas"
  subjectLine1: string; // e.g. "Laporan Bulanan Notaris"
  subjectLine2: string; // e.g. "(Bulan {monthName} {year})"
  openingSalutation: string; // e.g. "Dengan hormat,"
  openingParagraph: string;
  categoryLabels: Record<MonthlyActivityCategoryId, string>;
  categoryUnits: Record<MonthlyActivityCategoryId, string>;
  categoryOrder: MonthlyActivityCategoryId[];
  showTotalRow: boolean;
  totalRowLabel: string;
  useAutoTerbilang: boolean;
  zeroValueFormat: ZeroValueFormatPreset;
  customZeroValueText: string;
  closingParagraph: string;
  signatureConfig: MonthlyReportSignatureConfig;
  stampConfig: MonthlyReportStampConfig;
  footerConfig: MonthlyReportFooterConfig;
  pageLayout: MonthlyReportPageLayoutConfig;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyReportReminderPreferences {
  enabled: boolean;
  targetDraftDay: number; // 1..28 of following month
  targetSubmissionDay: number; // 1..28 of following month
  remindH7: boolean;
  remindH3: boolean;
  remindH1: boolean;
  remindOnTargetDay: boolean;
}

export interface MonthlyReportSettings {
  defaultTemplateId: string | null;
  defaultRecipientId: string | null;
  defaultEntryMode: MonthlyReportEntryMode;
  defaultSourceMode: MonthlyReportSourceMode;
  defaultActivityDateMode: ActivityDateDefaultMode;
  defaultReportPeriod: ReportPeriodDefaultMode;
  enableInvoiceActivityByDefault: boolean;
  requireActivityConfirmation: boolean;
  defaultZeroValueFormat: ZeroValueFormatPreset;
  numberingPreferences: MonthlyReportNumberingConfig;
  reminderPreferences: MonthlyReportReminderPreferences;
  timezone: string; // 'Asia/Jakarta'
  schemaVersion: number;
  updatedAt: string;
}

export interface MonthlyReportAttachment {
  id: string;
  reportId: string;
  fileName: string;
  displayName: string;
  mimeType: string;
  fileSize: number;
  storageMode: 'cloud_storage' | 'firestore_chunk';
  storagePath: string;
  chunkCount: number;
  sha256: string;
  sortOrder: number;
  sourceWorkId?: string | null;
  sourceWorkFileId?: string | null;
  createdAt: string;
}

export interface MonthlyReportCalculationSnapshot {
  calculatedAt: string;
  sourceMode: MonthlyReportSourceMode;
  confirmedActivityCount: number;
  pendingActivityCount: number;
  reconciliationActivityCount: number;
  linkedInvoiceCount: number;
  manualActivityCount: number;
  unclassifiedFinalInvoiceCount: number;
  sourceActivityIds: string[];
}

export interface MonthlyReportFrozenSnapshot {
  reportNumber: string;
  reportMonth: number;
  reportYear: number;
  reportDate: string;
  city: string;
  attachmentCount: number;
  attachmentLabel: string;
  subjectLine1: string;
  subjectLine2: string;
  openingSalutation: string;
  openingParagraph: string;
  closingParagraph: string;
  entryMode: MonthlyReportEntryMode;
  sourceMode: MonthlyReportSourceMode;
  automaticCounts: MonthlyActivityCounts;
  manualCounts: MonthlyActivityCounts;
  adjustments: MonthlyActivityAdjustments;
  adjustmentReasons: MonthlyActivityAdjustmentReasons;
  finalCounts: MonthlyActivityCounts;
  manualTerbilangOverrides: Partial<Record<MonthlyActivityCategoryId, string>>;
  totalCount: number;
  nilConfirmedCategories: MonthlyActivityCategoryId[];
  letterhead: MonthlyReportLetterheadConfig;
  recipient: {
    id: string | null;
    recipientName: string;
    position: string;
    institution: string;
    region: string;
    address: string;
    city: string;
    province: string;
    postalCode: string;
  };
  categoryLabels: Record<MonthlyActivityCategoryId, string>;
  categoryUnits: Record<MonthlyActivityCategoryId, string>;
  categoryOrder: MonthlyActivityCategoryId[];
  showTotalRow: boolean;
  totalRowLabel: string;
  useAutoTerbilang: boolean;
  zeroValueFormat: ZeroValueFormatPreset;
  customZeroValueText: string;
  signatureConfig: MonthlyReportSignatureConfig;
  stampConfig: MonthlyReportStampConfig;
  footerConfig: MonthlyReportFooterConfig;
  pageLayout: MonthlyReportPageLayoutConfig;
  templateId: string | null;
  templateName: string;
  templateVersion: number;
  hasStamp: boolean;
  stampSha256: string | null;
  attachmentMode: MonthlyReportAttachmentMode;
  attachmentMeta: Array<{ id: string; displayName: string; fileName: string; fileSize: number }>;
  calculationSnapshot: MonthlyReportCalculationSnapshot | null;
}

export interface MonthlyReportRecord {
  id: string;
  reportNumber: string;
  normalizedReportNumber: string;
  reportNumberKey: string;
  reportMonth: number; // 1..12
  reportYear: number;
  reportDate: string; // YYYY-MM-DD
  city: string;
  periodStart: string; // YYYY-MM-01
  periodEndExclusive: string; // YYYY-MM-01 next month
  entryMode: MonthlyReportEntryMode;
  sourceMode: MonthlyReportSourceMode;
  templateId: string | null;
  templateName: string;
  templateVersion: number;
  recipientId: string | null;
  recipientSummary: string;
  recipientSnapshot: MonthlyReportFrozenSnapshot['recipient'];
  letterheadOverride: MonthlyReportLetterheadConfig | null;
  subjectLine1: string;
  subjectLine2: string;
  openingSalutation: string;
  openingParagraph: string;
  closingParagraph: string;
  categoryLabels: Record<MonthlyActivityCategoryId, string>;
  categoryUnits: Record<MonthlyActivityCategoryId, string>;
  categoryOrder: MonthlyActivityCategoryId[];
  showTotalRow: boolean;
  totalRowLabel: string;
  useAutoTerbilang: boolean;
  manualTerbilangOverrides: Partial<Record<MonthlyActivityCategoryId, string>>;
  zeroValueFormat: ZeroValueFormatPreset;
  customZeroValueText: string;
  signatureConfig: MonthlyReportSignatureConfig;
  stampConfig: MonthlyReportStampConfig;
  footerConfig: MonthlyReportFooterConfig;
  pageLayout: MonthlyReportPageLayoutConfig;
  automaticCounts: MonthlyActivityCounts;
  manualCounts: MonthlyActivityCounts;
  adjustments: MonthlyActivityAdjustments;
  adjustmentReasons: MonthlyActivityAdjustmentReasons;
  finalCounts: MonthlyActivityCounts;
  totalCount: number;
  nilConfirmedCategories: MonthlyActivityCategoryId[];
  registerChecked: boolean;
  calculationSnapshot: MonthlyReportCalculationSnapshot | null;
  attachmentMode: MonthlyReportAttachmentMode;
  attachmentCount: number;
  attachmentLabel: string;
  frozenSnapshot: MonthlyReportFrozenSnapshot | null;
  pdfHash: string | null;
  pdfSize: number | null;
  pdfChunkCount: number | null;
  status: MonthlyReportDocumentStatus;
  submissionStatus: MonthlyReportSubmissionStatus;
  revisionNumber: number;
  previousReportId: string | null;
  revisionReason: string;
  isActiveVersion: boolean;
  supersededByReportId: string | null;
  version: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  finalizedAt: string | null;
  submittedAt: string | null;
  receivedAt: string | null;
}

export type MonthlyReportAuditEventType =
  | 'ACTIVITY_CREATED'
  | 'ACTIVITY_UPDATED'
  | 'ACTIVITY_CONFIRMED'
  | 'ACTIVITY_CANCELLED'
  | 'INVOICE_LINKED'
  | 'INVOICE_UNLINKED'
  | 'WORK_LINKED'
  | 'REPORT_CREATED'
  | 'REPORT_UPDATED'
  | 'REPORT_MODE_CHANGED'
  | 'REPORT_RECALCULATED'
  | 'REPORT_ADJUSTED'
  | 'REPORT_FINALIZED'
  | 'REPORT_REVISED'
  | 'REPORT_SUBMISSION_UPDATED'
  | 'TEMPLATE_UPDATED';

export interface MonthlyReportAuditLog {
  id: string;
  referenceId: string;
  eventType: MonthlyReportAuditEventType;
  actorUid: string;
  actorName: string;
  previousValue: string;
  newValue: string;
  reason: string;
  createdAt: string;
}

export type MonthlyReportSubRoute =
  | { mode: 'home'; tab?: 'summary' | 'activities' | 'archive' }
  | { mode: 'new'; month?: number; year?: number; entryMode?: MonthlyReportEntryMode }
  | { mode: 'detail'; reportId: string }
  | { mode: 'edit'; reportId: string }
  | { mode: 'activities' };

export interface MonthlyReportReminderAlert {
  id: string;
  severity: 'info' | 'warning' | 'urgent';
  title: string;
  description: string;
  month: number;
  year: number;
  actionType: 'CREATE_REPORT' | 'CONTINUE_DRAFT' | 'MARK_SUBMITTED';
  reportId?: string;
}
