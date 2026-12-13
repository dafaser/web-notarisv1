import type {
  InvoiceAdjustments,
  InvoiceAdjustmentSummary,
  PdfAdjustmentDisplaySettings,
} from './invoiceAdjustmentTypes';

export type DocumentType = 'INVOICE' | 'KWITANSI';
export type DocumentStatus = 'DRAFT' | 'FINAL';
export type ArchivePeriodMode = 'monthly' | 'weekly';
export type ArchiveTypeFilter = 'ALL' | 'INVOICE' | 'KWITANSI';

export interface StorageHealthStatus {
  ready: boolean;
  mode: 'emulator' | 'service_account' | 'adc' | 'unconfigured';
  projectId: string | null;
  databaseId: string;
  emulatorHost: string | null;
  errorCode?: string;
  message: string;
  instructions: string[];
}

export interface AuthAccount {
  id: string;
  username: string;
  email?: string;
  displayName?: string;
  createdAt: string;
}

export interface NotaryProfile {
  fullName: string;
  titleRegion: string;
  skText: string;
  skNumber: string;
  city: string;
  updatedAt?: string;
}

export interface Recipient {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StampMetadata {
  mimeType: 'image/png' | 'image/jpeg';
  sizeBytes: number;
  chunkCount: number;
  width: number;
  height: number;
  sha256: string;
  updatedAt: string;
}

export interface DocumentLineItem {
  description: string;
  amount: number;
}

export interface FrozenBankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface FrozenDocumentSnapshot {
  profile: NotaryProfile;
  banks: FrozenBankAccount[];
  hasStamp: boolean;
  stampSha256?: string | null;
  invoiceAdjustments?: InvoiceAdjustments | null;
  pdfAdjustmentDisplay?: PdfAdjustmentDisplaySettings | null;
}

export interface NotaryDocument {
  id: string;
  accountId: string;
  type: DocumentType;
  status: DocumentStatus;
  version: number;
  letterNumber: string;
  normalizedLetterNumber: string;
  clientName: string;
  recipientName: string;
  city: string;
  documentDate: string; // YYYY-MM-DD
  items: DocumentLineItem[];
  totalAmount: number;
  terbilang: string;
  subject: string;
  selectedBankIds: string[];
  includeStamp: boolean;
  invoiceAdjustments?: InvoiceAdjustments | null;
  frozenSnapshot?: FrozenDocumentSnapshot | null;
  pdfSizeBytes?: number | null;
  pdfChunkCount?: number | null;
  pdfSha256?: string | null;
  finalizedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentPayload {
  id?: string;
  expectedVersion?: number;
  type: DocumentType;
  letterNumber: string;
  clientName: string;
  recipientName: string;
  city: string;
  documentDate: string;
  items: DocumentLineItem[];
  terbilang: string;
  subject: string;
  selectedBankIds: string[];
  includeStamp: boolean;
  invoiceAdjustments?: InvoiceAdjustments | null;
  pdfAdjustmentDisplay?: PdfAdjustmentDisplaySettings | null;
  internalCostItems?: CapitalCostItem[];
  internalCostStatus?: CostStatus;
  internalNote?: string;
}

export interface SummaryPeriodMetric {
  label: string;
  startDate: string; // inclusive YYYY-MM-DD
  endDateExclusive: string; // exclusive YYYY-MM-DD
  endDateInclusive: string; // inclusive YYYY-MM-DD for display
  rangeDisplay: string;
  totalAmount: number;
  invoiceCount: number;
}

export interface DashboardSummary {
  jakartaToday: string; // YYYY-MM-DD
  jakartaDateFormatted: string;
  today: SummaryPeriodMetric;
  week: SummaryPeriodMetric;
  month: SummaryPeriodMetric;
}

export interface ArchiveSummaryResponse {
  mode: ArchivePeriodMode;
  periodValue: string;
  type: ArchiveTypeFilter;
  startDate: string;
  endDateExclusive: string;
  endDateInclusive: string;
  rangeDisplay: string;
  totalFiles: number;
  invoiceCount: number;
  kwitansiCount: number;
  suggestedFilename: string;
  emptyReason: string | null;
}

export interface SettingsBundle {
  profile: NotaryProfile;
  recipients: Recipient[];
  bankAccounts: BankAccount[];
  stamp: StampMetadata | null;
}

export interface ApiErrorResponse {
  error: string;
  code?: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
  storage?: StorageHealthStatus;
}

// ============================================================================
// FINANCIAL TRACKER & DASBOR KEUANGAN TYPES
// ============================================================================

export type CostStatus =
  | 'BELUM_DICATAT'
  | 'SEBAGIAN_DICATAT'
  | 'LENGKAP'
  | 'TANPA_BIAYA_MODAL';

export type PaymentStatus =
  | 'BELUM_DIBAYAR'
  | 'DIBAYAR_SEBAGIAN'
  | 'LUNAS'
  | 'LEBIH_BAYAR';

export type ExpenseScope = 'MODAL' | 'UMUM';
export type RecordActiveStatus = 'AKTIF' | 'DIBATALKAN';

export type FinancialPeriodPreset =
  | 'TODAY'
  | 'THIS_WEEK'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'LAST_3_MONTHS'
  | 'LAST_6_MONTHS'
  | 'THIS_YEAR'
  | 'LAST_YEAR'
  | 'ALL_TIME'
  | 'CUSTOM';

export type ChartGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface CapitalCostItem {
  id: string;
  categoryId: string;
  categoryName: string;
  amount: number; // integer Rupiah >= 0
  note: string;
}

export interface InvoiceFinancial {
  invoiceId: string;
  letterNumber: string;
  clientName: string;
  subject: string;
  documentDate: string;
  documentStatus: DocumentStatus;
  revenueAmount: number;
  costItems: CapitalCostItem[];
  totalCostAmount: number;
  costStatus: CostStatus;
  internalNote: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  isLegacyMissing?: boolean;
}

export interface ExpenseCategory {
  id: string;
  scope: ExpenseScope;
  name: string;
  normalizedName: string;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeneralExpense {
  id: string;
  expenseDate: string; // YYYY-MM-DD
  categoryId: string;
  categoryName: string;
  name: string;
  amount: number; // integer Rupiah > 0
  paymentMethod: string;
  note: string;
  status: RecordActiveStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CostTemplateItem {
  categoryId: string;
  categoryName: string;
  defaultAmount: number;
  note: string;
}

export interface CostTemplate {
  id: string;
  name: string;
  description: string;
  items: CostTemplateItem[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialSettings {
  targetsEnabled: boolean;
  monthlyRevenueTarget: number;
  monthlyProfitTarget: number;
  profitMarginTargetPercent: number;
  updatedAt: string;
}

export type DashboardPreset = 'RINGKASAN' | 'PENGELUARAN' | 'PROFITABILITAS' | 'CUSTOM';
export type DashboardWidgetSize = 'small' | 'medium' | 'large' | 'full';
export type DashboardWidgetChartType = 'bar' | 'line' | 'donut' | 'horizontal_bar' | 'list' | 'card';

export type DashboardWidgetKind =
  | 'trend_financial'
  | 'modal_composition'
  | 'profit_trend'
  | 'margin_trend'
  | 'top_profitable_invoices'
  | 'loss_invoices'
  | 'top_expense_categories'
  | 'payment_summary'
  | 'target_progress';

export type FinancialKpiId =
  | 'total_omzet'
  | 'total_modal'
  | 'total_operasional'
  | 'total_pengeluaran'
  | 'keuntungan_kotor'
  | 'keuntungan_bersih'
  | 'profit_margin'
  | 'total_invoice_terbit'
  | 'rata_nilai_invoice'
  | 'rata_keuntungan_invoice'
  | 'total_dibayar'
  | 'total_piutang'
  | 'invoice_belum_lunas';

export interface DashboardWidgetConfig {
  id: string;
  kind: DashboardWidgetKind;
  title: string;
  visible: boolean;
  size: DashboardWidgetSize;
  chartType: DashboardWidgetChartType;
  order: number;
}

export interface DashboardSettings {
  preset: DashboardPreset;
  defaultPeriod: FinancialPeriodPreset;
  visibleKpis: FinancialKpiId[];
  widgets: DashboardWidgetConfig[];
  updatedAt: string;
}

export interface InvoicePayment {
  id: string;
  invoiceId: string;
  paymentDate: string; // YYYY-MM-DD
  amount: number; // integer Rupiah > 0
  paymentMethod: string;
  bankAccountId: string;
  bankAccountLabel: string;
  referenceNumber: string;
  note: string;
  status: RecordActiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialAuditLog {
  id: string;
  entityType: 'INVOICE_COST' | 'GENERAL_EXPENSE' | 'PAYMENT';
  entityId: string;
  invoiceId: string;
  letterNumber: string;
  previousAmount: number;
  newAmount: number;
  previousItemsCount: number;
  newItemsCount: number;
  summary: string;
  actorUid: string;
  actorName: string;
  changedAt: string;
}

export interface FinancialDataBundle {
  documents: NotaryDocument[];
  invoiceFinancials: InvoiceFinancial[];
  categories: ExpenseCategory[];
  generalExpenses: GeneralExpense[];
  costTemplates: CostTemplate[];
  financialSettings: FinancialSettings;
  dashboardSettings: DashboardSettings;
  payments: InvoicePayment[];
  auditLogs: FinancialAuditLog[];
  bankAccounts: BankAccount[];
  profile: NotaryProfile;
}

export interface EnrichedInvoiceFinancial {
  document: NotaryDocument;
  financial: InvoiceFinancial;
  adjustmentSummary: InvoiceAdjustmentSummary;
  profit: number;
  marginPercent: number | null;
  isEstimatedProfit: boolean;
  isLoss: boolean;
  paidAmount: number;
  remainingReceivable: number;
  paymentStatus: PaymentStatus;
  payments: InvoicePayment[];
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  amount: number;
  percentage: number;
  scope: 'MODAL' | 'UMUM' | 'GABUNGAN';
}

export interface FinancialTrendPoint {
  key: string;
  label: string;
  revenue: number;
  modalCost: number;
  generalExpense: number;
  netProfit: number;
  marginPercent: number | null;
  invoiceCount: number;
}

export interface FinancialKpiValue {
  id: FinancialKpiId;
  label: string;
  value: number | null;
  formattedValue: string;
  subtitle?: string;
  previousValue?: number | null;
  deltaPercent?: number | null;
  deltaDirection?: 'up' | 'down' | 'flat';
  favorableDirection?: 'up' | 'down' | 'neutral';
}

export interface FinancialDashboardSummary {
  rangeLabel: string;
  startDate: string | null;
  endDateInclusive: string | null;
  previousRangeLabel: string | null;
  finalInvoiceCount: number;
  totalRevenue: number;
  totalServiceSubtotal: number;
  totalDiscountAmount: number;
  totalNetServiceAmount: number;
  totalGrossUpAmount: number;
  totalAdditionalChargesBilled: number;
  adjustedInvoiceCount: number;
  totalModalCost: number;
  totalGeneralExpense: number;
  totalAllExpenses: number;
  grossProfit: number;
  netProfit: number;
  profitMarginPercent: number | null;
  averageInvoiceValue: number;
  averageInvoiceProfit: number;
  totalPaidReceived: number;
  totalReceivables: number;
  unpaidInvoiceCount: number;
  incompleteCostInvoiceCount: number;
  kpis: Record<FinancialKpiId, FinancialKpiValue>;
  modalBreakdown: CategoryBreakdownItem[];
  combinedExpenseBreakdown: CategoryBreakdownItem[];
  topProfitableInvoices: EnrichedInvoiceFinancial[];
  lossInvoices: EnrichedInvoiceFinancial[];
  periodInvoices: EnrichedInvoiceFinancial[];
  periodExpenses: GeneralExpense[];
}

export * from './invoiceAdjustmentTypes';
export * from './workTypes';
export * from './appearanceTypes';
export * from './monthlyReportTypes';
