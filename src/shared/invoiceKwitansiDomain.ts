import {
  buildArchiveFilename,
  formatIndonesianShortDate,
  getCalendarMonthRange,
  getJakartaTodayIso,
  getMondayWeekRange,
  getTodayRange,
  isValidIsoDate,
  isValidYearMonth,
} from './domain';
import type {
  ArchiveTypeFilter,
  DocumentPayload,
  DocumentStatus,
  DocumentType,
  NotaryDocument,
  PaymentStatus,
} from './types';

export type InvoiceKwitansiTab = 'overview' | 'invoice' | 'kwitansi' | 'draft' | 'archive';

export interface InvoiceKwitansiPresetFilter {
  status?: 'ALL' | DocumentStatus;
  docType?: 'ALL' | DocumentType;
  nonce?: number;
}

export type InvoiceKwitansiSubRoute =
  | {
      mode: 'hub';
      tab: InvoiceKwitansiTab;
      presetFilter?: InvoiceKwitansiPresetFilter;
    }
  | {
      mode: 'new';
      docType: DocumentType;
    }
  | {
      mode: 'document';
      documentId: string;
      openMonthlySection?: boolean;
    };

export type ArchiveExtendedPeriodMode = 'monthly' | 'weekly' | 'custom';

export type DocumentPeriodFilter =
  | 'ALL'
  | 'TODAY'
  | 'THIS_WEEK'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_YEAR'
  | 'CUSTOM';

export type DocumentSortKey =
  | 'date_desc'
  | 'date_asc'
  | 'amount_desc'
  | 'amount_asc'
  | 'updated_desc';

export type MonthlyReportLinkFilter = 'ALL' | 'RECORDED' | 'UNRECORDED';

export interface OverviewDocumentCounts {
  jakartaToday: string;
  currentMonthKey: string;
  currentMonthRangeDisplay: string;
  monthlyFinalInvoices: number;
  monthlyFinalKwitansis: number;
  monthlyFinalTotal: number;
  activeDraftInvoices: number;
  activeDraftKwitansis: number;
  totalDrafts: number;
  allFinalInvoices: number;
  allFinalKwitansis: number;
}

export interface ArchiveFilterResult {
  valid: boolean;
  error: string | null;
  mode: ArchiveExtendedPeriodMode;
  startDate: string;
  endDateInclusive: string;
  rangeDisplay: string;
  documents: NotaryDocument[];
  invoiceCount: number;
  kwitansiCount: number;
  totalFiles: number;
  suggestedFilename: string;
}

const VALID_TABS: ReadonlySet<string> = new Set<InvoiceKwitansiTab>([
  'overview',
  'invoice',
  'kwitansi',
  'draft',
  'archive',
]);

export function normalizeInvoiceKwitansiTab(raw?: string | null): InvoiceKwitansiTab {
  if (!raw) return 'overview';
  const cleaned = raw.trim().toLowerCase();
  if (VALID_TABS.has(cleaned)) {
    return cleaned as InvoiceKwitansiTab;
  }
  return 'overview';
}

export function normalizeDocumentTypeParam(raw?: string | null): DocumentType {
  if (!raw) return 'INVOICE';
  return raw.trim().toUpperCase() === 'KWITANSI' ? 'KWITANSI' : 'INVOICE';
}

/**
 * Parses URL pathname + search into an Invoice & Kwitansi sub-route when applicable.
 * Returns null if the URL belongs to another module.
 */
export function parseInvoiceKwitansiLocation(
  pathname: string,
  search = '',
): { subRoute: InvoiceKwitansiSubRoute; redirectedFromLegacy?: boolean } | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);

  // Legacy /dashboard -> /invoice-kwitansi?tab=overview
  if (clean === '/dashboard') {
    return {
      subRoute: { mode: 'hub', tab: 'overview' },
      redirectedFromLegacy: true,
    };
  }

  // Legacy /editor -> open document editor (preserve optional ?type=kwitansi)
  if (clean === '/editor') {
    const docId = params.get('id')?.trim();
    if (docId) {
      return { subRoute: { mode: 'document', documentId: docId } };
    }
    return {
      subRoute: { mode: 'new', docType: normalizeDocumentTypeParam(params.get('type')) },
    };
  }

  // Primary hub & sub-routes
  if (clean === '/invoice-kwitansi') {
    const tab = normalizeInvoiceKwitansiTab(params.get('tab'));
    return { subRoute: { mode: 'hub', tab } };
  }

  if (clean === '/invoice-kwitansi/new') {
    const docType = normalizeDocumentTypeParam(params.get('type'));
    return { subRoute: { mode: 'new', docType } };
  }

  if (clean.startsWith('/invoice-kwitansi/')) {
    const rest = clean.slice('/invoice-kwitansi/'.length);
    const parts = rest.split('/').filter(Boolean);
    if (parts.length >= 1 && parts[0] !== 'new') {
      return {
        subRoute: {
          mode: 'document',
          documentId: decodeURIComponent(parts[0]),
          openMonthlySection: params.get('section') === 'monthly-report',
        },
      };
    }
  }

  // Legacy /documents/:id compatibility
  if (clean.startsWith('/documents/')) {
    const rest = clean.slice('/documents/'.length);
    const parts = rest.split('/').filter(Boolean);
    if (parts.length >= 1) {
      return {
        subRoute: {
          mode: 'document',
          documentId: decodeURIComponent(parts[0]),
          openMonthlySection: params.get('section') === 'monthly-report',
        },
      };
    }
  }

  return null;
}

export function invoiceKwitansiSubRouteToPath(subRoute: InvoiceKwitansiSubRoute): string {
  if (subRoute.mode === 'new') {
    const typeParam = subRoute.docType === 'KWITANSI' ? 'kwitansi' : 'invoice';
    return `/invoice-kwitansi/new?type=${typeParam}`;
  }
  if (subRoute.mode === 'document') {
    const base = `/invoice-kwitansi/${encodeURIComponent(subRoute.documentId)}`;
    return subRoute.openMonthlySection ? `${base}?section=monthly-report` : base;
  }
  return `/invoice-kwitansi?tab=${subRoute.tab}`;
}

/**
 * Computes the 4 compact KPI counts for the Ringkasan tab + current month archive count.
 * - Issued counts (`monthlyFinalInvoices`, `monthlyFinalKwitansis`): current calendar month (WIB), FINAL only.
 * - Draft counts (`activeDraftInvoices`, `activeDraftKwitansis`): all active DRAFT documents.
 * Does NOT alter or replace FINAL Invoice billing totals (today/week/month).
 */
export function computeOverviewDocumentCounts(
  documents: NotaryDocument[],
  jakartaToday: string = getJakartaTodayIso(),
): OverviewDocumentCounts {
  const currentMonthKey = jakartaToday.slice(0, 7);
  const monthRange = getCalendarMonthRange(currentMonthKey);

  let monthlyFinalInvoices = 0;
  let monthlyFinalKwitansis = 0;
  let activeDraftInvoices = 0;
  let activeDraftKwitansis = 0;
  let allFinalInvoices = 0;
  let allFinalKwitansis = 0;

  for (const doc of documents) {
    if (doc.status === 'DRAFT') {
      if (doc.type === 'INVOICE') activeDraftInvoices += 1;
      else if (doc.type === 'KWITANSI') activeDraftKwitansis += 1;
      continue;
    }
    if (doc.status === 'FINAL') {
      if (doc.type === 'INVOICE') allFinalInvoices += 1;
      else if (doc.type === 'KWITANSI') allFinalKwitansis += 1;

      const inCurrentMonth =
        doc.documentDate >= monthRange.startDate && doc.documentDate < monthRange.endDateExclusive;
      if (inCurrentMonth) {
        if (doc.type === 'INVOICE') monthlyFinalInvoices += 1;
        else if (doc.type === 'KWITANSI') monthlyFinalKwitansis += 1;
      }
    }
  }

  return {
    jakartaToday,
    currentMonthKey,
    currentMonthRangeDisplay: monthRange.rangeDisplay,
    monthlyFinalInvoices,
    monthlyFinalKwitansis,
    monthlyFinalTotal: monthlyFinalInvoices + monthlyFinalKwitansis,
    activeDraftInvoices,
    activeDraftKwitansis,
    totalDrafts: activeDraftInvoices + activeDraftKwitansis,
    allFinalInvoices,
    allFinalKwitansis,
  };
}

/**
 * Returns the most recent mixed Invoice & Kwitansi documents sorted by updatedAt descending.
 */
export function computeRecentDocuments(documents: NotaryDocument[], limit = 10): NotaryDocument[] {
  return [...documents]
    .sort((a, b) => {
      const upd = b.updatedAt.localeCompare(a.updatedAt);
      if (upd !== 0) return upd;
      return b.documentDate.localeCompare(a.documentDate);
    })
    .slice(0, Math.max(1, limit));
}

/**
 * Creates a clean Draft payload duplicated from an existing Invoice or Kwitansi.
 * Always clears `id`, `expectedVersion`, and `letterNumber` so it creates a brand-new Draft
 * without colliding with locked FINAL letter numbers.
 */
export function buildDuplicateDraftPayload(
  source: NotaryDocument,
  jakartaToday: string = getJakartaTodayIso(),
): DocumentPayload {
  return {
    type: source.type,
    letterNumber: '',
    clientName: source.clientName,
    recipientName: source.recipientName,
    city: source.city,
    documentDate: jakartaToday,
    items:
      source.items.length > 0
        ? source.items.map((item) => ({
            description: item.description,
            amount: item.amount,
          }))
        : [{ description: '', amount: 0 }],
    terbilang: source.terbilang,
    subject: source.subject,
    selectedBankIds: [...(source.selectedBankIds || [])],
    includeStamp: Boolean(source.includeStamp),
  };
}

function getLastMonthYearMonth(jakartaToday: string): string {
  const [yStr, mStr] = jakartaToday.slice(0, 7).split('-');
  let y = Number(yStr);
  let m = Number(mStr) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function resolveDocumentPeriodBounds(
  period: DocumentPeriodFilter,
  jakartaToday: string = getJakartaTodayIso(),
  customStart?: string,
  customEnd?: string,
): { startDate: string | null; endDateInclusive: string | null } {
  if (period === 'ALL') {
    return { startDate: null, endDateInclusive: null };
  }
  if (period === 'TODAY') {
    const r = getTodayRange(jakartaToday);
    return { startDate: r.startDate, endDateInclusive: r.endDateInclusive };
  }
  if (period === 'THIS_WEEK') {
    const r = getMondayWeekRange(jakartaToday);
    return { startDate: r.startDate, endDateInclusive: r.endDateInclusive };
  }
  if (period === 'THIS_MONTH') {
    const r = getCalendarMonthRange(jakartaToday.slice(0, 7));
    return { startDate: r.startDate, endDateInclusive: r.endDateInclusive };
  }
  if (period === 'LAST_MONTH') {
    const r = getCalendarMonthRange(getLastMonthYearMonth(jakartaToday));
    return { startDate: r.startDate, endDateInclusive: r.endDateInclusive };
  }
  if (period === 'THIS_YEAR') {
    const year = jakartaToday.slice(0, 4);
    return { startDate: `${year}-01-01`, endDateInclusive: `${year}-12-31` };
  }
  // CUSTOM
  const validStart = customStart && isValidIsoDate(customStart) ? customStart : null;
  const validEnd = customEnd && isValidIsoDate(customEnd) ? customEnd : null;
  return { startDate: validStart, endDateInclusive: validEnd };
}

export interface DocumentListFilterOptions {
  docType?: 'ALL' | DocumentType;
  status?: 'ALL' | DocumentStatus;
  search?: string;
  period?: DocumentPeriodFilter;
  customStart?: string;
  customEnd?: string;
  jakartaToday?: string;
  paymentStatusFilter?: 'ALL' | PaymentStatus;
  paymentStatusByInvoiceId?: Record<string, PaymentStatus>;
  monthlyReportFilter?: MonthlyReportLinkFilter;
  monthlyRecordedInvoiceIds?: ReadonlySet<string>;
  sortKey?: DocumentSortKey;
}

export function filterAndSortDocuments(
  documents: NotaryDocument[],
  options: DocumentListFilterOptions,
): NotaryDocument[] {
  const {
    docType = 'ALL',
    status = 'ALL',
    search = '',
    period = 'ALL',
    customStart,
    customEnd,
    jakartaToday = getJakartaTodayIso(),
    paymentStatusFilter = 'ALL',
    paymentStatusByInvoiceId,
    monthlyReportFilter = 'ALL',
    monthlyRecordedInvoiceIds,
    sortKey = 'date_desc',
  } = options;

  const { startDate, endDateInclusive } = resolveDocumentPeriodBounds(
    period,
    jakartaToday,
    customStart,
    customEnd,
  );
  const needle = search.trim().toLowerCase();

  let list = documents.filter((doc) => {
    if (docType !== 'ALL' && doc.type !== docType) return false;
    if (status !== 'ALL' && doc.status !== status) return false;

    if (startDate && doc.documentDate < startDate) return false;
    if (endDateInclusive && doc.documentDate > endDateInclusive) return false;

    if (needle) {
      const hay = [
        doc.letterNumber,
        doc.clientName,
        doc.recipientName,
        doc.subject,
        doc.city,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(needle)) return false;
    }

    if (paymentStatusFilter !== 'ALL' && paymentStatusByInvoiceId) {
      const ps = paymentStatusByInvoiceId[doc.id] ?? 'BELUM_DIBAYAR';
      if (doc.status !== 'FINAL' || ps !== paymentStatusFilter) return false;
    }

    if (monthlyReportFilter !== 'ALL' && monthlyRecordedInvoiceIds) {
      const recorded = monthlyRecordedInvoiceIds.has(doc.id);
      if (monthlyReportFilter === 'RECORDED' && !recorded) return false;
      if (monthlyReportFilter === 'UNRECORDED' && recorded) return false;
    }

    return true;
  });

  list = [...list].sort((a, b) => {
    if (sortKey === 'date_asc') {
      const d = a.documentDate.localeCompare(b.documentDate);
      return d !== 0 ? d : a.updatedAt.localeCompare(b.updatedAt);
    }
    if (sortKey === 'amount_desc') {
      const diff = b.totalAmount - a.totalAmount;
      return diff !== 0 ? diff : b.documentDate.localeCompare(a.documentDate);
    }
    if (sortKey === 'amount_asc') {
      const diff = a.totalAmount - b.totalAmount;
      return diff !== 0 ? diff : b.documentDate.localeCompare(a.documentDate);
    }
    if (sortKey === 'updated_desc') {
      const u = b.updatedAt.localeCompare(a.updatedAt);
      return u !== 0 ? u : b.documentDate.localeCompare(a.documentDate);
    }
    // date_desc (default)
    const d = b.documentDate.localeCompare(a.documentDate);
    return d !== 0 ? d : b.updatedAt.localeCompare(a.updatedAt);
  });

  return list;
}

export function buildExtendedArchiveFilename(params: {
  mode: ArchiveExtendedPeriodMode;
  periodValue: string;
  startDate: string;
  endDateInclusive: string;
  type: ArchiveTypeFilter;
  selectedSubset?: boolean;
}): string {
  const { mode, periodValue, startDate, endDateInclusive, type, selectedSubset = false } = params;
  const typeTag =
    type === 'INVOICE'
      ? 'Invoice'
      : type === 'KWITANSI'
        ? 'Kwitansi'
        : 'Invoice-Kwitansi';

  let base: string;
  if (mode === 'monthly' || mode === 'weekly') {
    base = buildArchiveFilename(mode, periodValue, startDate, endDateInclusive, type);
  } else {
    base = `Arsip_${typeTag}_${startDate}_sd_${endDateInclusive}.zip`;
  }

  if (!selectedSubset) return base;
  return base.replace(/\.zip$/i, '_Terpilih.zip');
}

/**
 * Filters FINAL Invoice & Kwitansi documents for the Arsip PDF tab.
 * Supports Monthly, Weekly (Monday-Sunday WIB), and Custom Date Range.
 */
export function filterArchiveFinalDocuments(params: {
  documents: NotaryDocument[];
  mode: ArchiveExtendedPeriodMode;
  monthValue: string;
  weekRefDate: string;
  customStart: string;
  customEnd: string;
  typeFilter: ArchiveTypeFilter;
  jakartaToday?: string;
}): ArchiveFilterResult {
  const {
    documents,
    mode,
    monthValue,
    weekRefDate,
    customStart,
    customEnd,
    typeFilter,
    jakartaToday = getJakartaTodayIso(),
  } = params;

  let startDate = '';
  let endDateInclusive = '';
  let rangeDisplay = '';
  let periodValue = '';

  if (mode === 'monthly') {
    periodValue = isValidYearMonth(monthValue) ? monthValue : jakartaToday.slice(0, 7);
    const range = getCalendarMonthRange(periodValue);
    startDate = range.startDate;
    endDateInclusive = range.endDateInclusive;
    rangeDisplay = range.rangeDisplay;
  } else if (mode === 'weekly') {
    periodValue = isValidIsoDate(weekRefDate) ? weekRefDate : jakartaToday;
    const range = getMondayWeekRange(periodValue);
    startDate = range.startDate;
    endDateInclusive = range.endDateInclusive;
    rangeDisplay = range.rangeDisplay;
  } else {
    if (!isValidIsoDate(customStart) || !isValidIsoDate(customEnd)) {
      return {
        valid: false,
        error: 'Pilih tanggal mulai dan tanggal akhir yang valid.',
        mode,
        startDate: customStart,
        endDateInclusive: customEnd,
        rangeDisplay: 'Rentang belum lengkap',
        documents: [],
        invoiceCount: 0,
        kwitansiCount: 0,
        totalFiles: 0,
        suggestedFilename: 'Arsip_Invoice-Kwitansi.zip',
      };
    }
    if (customStart > customEnd) {
      return {
        valid: false,
        error: 'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.',
        mode,
        startDate: customStart,
        endDateInclusive: customEnd,
        rangeDisplay: 'Rentang tidak valid',
        documents: [],
        invoiceCount: 0,
        kwitansiCount: 0,
        totalFiles: 0,
        suggestedFilename: 'Arsip_Invoice-Kwitansi.zip',
      };
    }
    startDate = customStart;
    endDateInclusive = customEnd;
    periodValue = `${customStart}_${customEnd}`;
    rangeDisplay = `${formatIndonesianShortDate(customStart)} – ${formatIndonesianShortDate(customEnd)}`;
  }

  const matching = documents
    .filter((doc) => {
      if (doc.status !== 'FINAL') return false;
      if (doc.type !== 'INVOICE' && doc.type !== 'KWITANSI') return false;
      if (doc.documentDate < startDate || doc.documentDate > endDateInclusive) return false;
      if (typeFilter !== 'ALL' && doc.type !== typeFilter) return false;
      return true;
    })
    .sort((a, b) => {
      const d = a.documentDate.localeCompare(b.documentDate);
      if (d !== 0) return d;
      return a.letterNumber.localeCompare(b.letterNumber, 'id-ID');
    });

  const invoiceCount = matching.filter((d) => d.type === 'INVOICE').length;
  const kwitansiCount = matching.filter((d) => d.type === 'KWITANSI').length;

  return {
    valid: true,
    error: null,
    mode,
    startDate,
    endDateInclusive,
    rangeDisplay,
    documents: matching,
    invoiceCount,
    kwitansiCount,
    totalFiles: matching.length,
    suggestedFilename: buildExtendedArchiveFilename({
      mode,
      periodValue,
      startDate,
      endDateInclusive,
      type: typeFilter,
      selectedSubset: false,
    }),
  };
}
