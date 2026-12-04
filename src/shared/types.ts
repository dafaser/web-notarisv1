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
