import type {
  ArchivePeriodMode,
  ArchiveTypeFilter,
  DocumentLineItem,
  DocumentPayload,
  DocumentType,
} from './types';
import {
  calculateInvoiceAdjustments,
  validateInvoiceAdjustments,
} from './invoiceAdjustmentDomain';

export const JAKARTA_TIMEZONE = 'Asia/Jakarta';

const MONTHS_LONG_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const DAYS_LONG_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export interface DateRange {
  startDate: string; // inclusive YYYY-MM-DD
  endDateExclusive: string; // exclusive YYYY-MM-DD
  endDateInclusive: string; // inclusive YYYY-MM-DD
  rangeDisplay: string;
}

export function getJakartaTodayIso(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidYearMonth(value: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(value)) return false;
  const [, m] = value.split('-').map(Number);
  return m >= 1 && m <= 12;
}

function parseIsoToUtcDate(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDateToIso(dt: Date): string {
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateIso: string, deltaDays: number): string {
  const dt = parseIsoToUtcDate(dateIso);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcDateToIso(dt);
}

export function formatIndonesianLongDate(dateIso: string): string {
  if (!isValidIsoDate(dateIso)) return dateIso;
  const [y, m, d] = dateIso.split('-').map(Number);
  return `${d} ${MONTHS_LONG_ID[m - 1]} ${y}`;
}

export function formatIndonesianShortDate(dateIso: string): string {
  if (!isValidIsoDate(dateIso)) return dateIso;
  const [y, m, d] = dateIso.split('-').map(Number);
  return `${d} ${MONTHS_SHORT_ID[m - 1]} ${y}`;
}

export function formatIndonesianFullDayDate(dateIso: string): string {
  if (!isValidIsoDate(dateIso)) return dateIso;
  const dt = parseIsoToUtcDate(dateIso);
  const dayName = DAYS_LONG_ID[dt.getUTCDay()];
  return `${dayName}, ${formatIndonesianLongDate(dateIso)}`;
}

export function formatDateRangeDisplay(startIso: string, endInclusiveIso: string): string {
  if (!isValidIsoDate(startIso) || !isValidIsoDate(endInclusiveIso)) {
    return `${startIso} – ${endInclusiveIso}`;
  }
  if (startIso === endInclusiveIso) {
    return formatIndonesianShortDate(startIso);
  }
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endInclusiveIso.split('-').map(Number);
  if (sy === ey && sm === em) {
    return `${sd} – ${ed} ${MONTHS_SHORT_ID[sm - 1]} ${sy}`;
  }
  if (sy === ey) {
    return `${sd} ${MONTHS_SHORT_ID[sm - 1]} – ${ed} ${MONTHS_SHORT_ID[em - 1]} ${sy}`;
  }
  return `${sd} ${MONTHS_SHORT_ID[sm - 1]} ${sy} – ${ed} ${MONTHS_SHORT_ID[em - 1]} ${ey}`;
}

export function getTodayRange(jakartaTodayIso: string): DateRange {
  const endDateExclusive = addDaysIso(jakartaTodayIso, 1);
  return {
    startDate: jakartaTodayIso,
    endDateExclusive,
    endDateInclusive: jakartaTodayIso,
    rangeDisplay: formatIndonesianLongDate(jakartaTodayIso),
  };
}

/**
 * Computes Monday (inclusive) through Sunday (inclusive),
 * represented as [mondayIso, nextMondayIso).
 * Handles weeks crossing month and year boundaries cleanly.
 */
export function getMondayWeekRange(referenceDateIso: string): DateRange {
  const dt = parseIsoToUtcDate(referenceDateIso);
  const utcDay = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const startDate = addDaysIso(referenceDateIso, offsetToMonday);
  const endDateInclusive = addDaysIso(startDate, 6);
  const endDateExclusive = addDaysIso(startDate, 7);
  return {
    startDate,
    endDateExclusive,
    endDateInclusive,
    rangeDisplay: formatDateRangeDisplay(startDate, endDateInclusive),
  };
}

/**
 * Computes calendar month [YYYY-MM-01, nextMonth-01).
 */
export function getCalendarMonthRange(yearMonth: string): DateRange {
  const [y, m] = yearMonth.split('-').map(Number);
  const startDate = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  const nextYear = m === 12 ? y + 1 : y;
  const nextMonth = m === 12 ? 1 : m + 1;
  const endDateExclusive = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`;
  const endDateInclusive = addDaysIso(endDateExclusive, -1);
  return {
    startDate,
    endDateExclusive,
    endDateInclusive,
    rangeDisplay: formatDateRangeDisplay(startDate, endDateInclusive),
  };
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  const negative = safe < 0;
  const absStr = Math.abs(safe).toString();
  const formatted = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}Rp${formatted}`;
}

export function formatRupiahInputDigits(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? Math.trunc(amount) : 0;
  if (safe === 0) return '';
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseRupiahInteger(input: string | number): number | null {
  if (typeof input === 'number') {
    if (!Number.isSafeInteger(input) || input < 0) return null;
    return input;
  }
  const trimmed = input.trim();
  if (!trimmed) return 0;
  // Strip currency prefix "Rp" and surrounding spaces
  const withoutPrefix = trimmed.replace(/^rp\s*/i, '').trim();
  // Accept either plain digits ("2000000") or strict Indonesian thousand grouping ("2.000.000")
  if (!/^\d+$/.test(withoutPrefix) && !/^\d{1,3}(\.\d{3})+$/.test(withoutPrefix)) {
    return null;
  }
  const cleaned = withoutPrefix.replace(/\./g, '');
  const parsed = Number(cleaned);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

export function calculateItemsTotal(items: DocumentLineItem[]): number {
  let sum = 0;
  for (const item of items) {
    const val = Number.isSafeInteger(item.amount) && item.amount >= 0 ? item.amount : 0;
    sum += val;
  }
  return sum;
}

const TERBILANG_UNITS = [
  '',
  'Satu',
  'Dua',
  'Tiga',
  'Empat',
  'Lima',
  'Enam',
  'Tujuh',
  'Delapan',
  'Sembilan',
  'Sepuluh',
  'Sebelas',
] as const;

function convertIntegerToIndonesianWords(n: number): string {
  if (n <= 0) return '';
  if (n < 12) return TERBILANG_UNITS[n];
  if (n < 20) return `${convertIntegerToIndonesianWords(n - 10)} Belas`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const rem = n % 10;
    return rem > 0
      ? `${convertIntegerToIndonesianWords(tens)} Puluh ${convertIntegerToIndonesianWords(rem)}`
      : `${convertIntegerToIndonesianWords(tens)} Puluh`;
  }
  if (n < 200) {
    const rem = n - 100;
    return rem > 0 ? `Seratus ${convertIntegerToIndonesianWords(rem)}` : 'Seratus';
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    return rem > 0
      ? `${convertIntegerToIndonesianWords(hundreds)} Ratus ${convertIntegerToIndonesianWords(rem)}`
      : `${convertIntegerToIndonesianWords(hundreds)} Ratus`;
  }
  if (n < 2000) {
    const rem = n - 1000;
    return rem > 0 ? `Seribu ${convertIntegerToIndonesianWords(rem)}` : 'Seribu';
  }
  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000);
    const rem = n % 1000;
    return rem > 0
      ? `${convertIntegerToIndonesianWords(thousands)} Ribu ${convertIntegerToIndonesianWords(rem)}`
      : `${convertIntegerToIndonesianWords(thousands)} Ribu`;
  }
  if (n < 1_000_000_000) {
    const millions = Math.floor(n / 1_000_000);
    const rem = n % 1_000_000;
    return rem > 0
      ? `${convertIntegerToIndonesianWords(millions)} Juta ${convertIntegerToIndonesianWords(rem)}`
      : `${convertIntegerToIndonesianWords(millions)} Juta`;
  }
  if (n < 1_000_000_000_000) {
    const billions = Math.floor(n / 1_000_000_000);
    const rem = n % 1_000_000_000;
    return rem > 0
      ? `${convertIntegerToIndonesianWords(billions)} Miliar ${convertIntegerToIndonesianWords(rem)}`
      : `${convertIntegerToIndonesianWords(billions)} Miliar`;
  }
  const trillions = Math.floor(n / 1_000_000_000_000);
  const rem = n % 1_000_000_000_000;
  return rem > 0
    ? `${convertIntegerToIndonesianWords(trillions)} Triliun ${convertIntegerToIndonesianWords(rem)}`
    : `${convertIntegerToIndonesianWords(trillions)} Triliun`;
}

export function formatIndonesianTerbilang(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount <= 0) return '';
  const words = convertIntegerToIndonesianWords(amount).replace(/\s+/g, ' ').trim();
  return words ? `${words} Rupiah` : '';
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeWhitespaceAndCase(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeLetterNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function isValidUsername(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length >= 3 && trimmed.length <= 40 && /^[a-zA-Z0-9._-]+$/.test(trimmed);
}

export const SYNTHETIC_AUTH_EMAIL_DOMAIN = 'akun.invoicenotaris.id';

export function usernameToAuthEmail(username: string): string {
  return `${normalizeUsername(username)}@${SYNTHETIC_AUTH_EMAIL_DOMAIN}`;
}

export function extractUsernameFromEmail(email?: string | null): string {
  const clean = String(email || '').trim();
  if (!clean) return '';
  const suffix = `@${SYNTHETIC_AUTH_EMAIL_DOMAIN}`;
  if (clean.toLowerCase().endsWith(suffix)) {
    return clean.slice(0, clean.length - suffix.length);
  }
  return clean;
}

export function sanitizePdfFilename(type: DocumentType, letterNumber: string): string {
  const prefix = type === 'INVOICE' ? 'Invoice' : 'Kwitansi';
  const cleanedNumber = letterNumber
    .trim()
    .replace(/[/\\:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const safeCore = cleanedNumber || 'Dokumen';
  return `${prefix}_${safeCore}.pdf`;
}

export function resolveUniqueZipEntryName(
  folder: 'Invoice' | 'Kwitansi',
  baseFilename: string,
  usedPaths: Set<string>,
): string {
  const dotIdx = baseFilename.lastIndexOf('.');
  const stem = dotIdx > 0 ? baseFilename.slice(0, dotIdx) : baseFilename;
  const ext = dotIdx > 0 ? baseFilename.slice(dotIdx) : '.pdf';

  let candidate = `${folder}/${stem}${ext}`;
  let counter = 2;
  while (usedPaths.has(candidate.toLowerCase())) {
    candidate = `${folder}/${stem}_(${counter})${ext}`;
    counter += 1;
  }
  usedPaths.add(candidate.toLowerCase());
  return candidate;
}

export function buildArchiveFilename(
  mode: ArchivePeriodMode,
  periodValue: string,
  startDate: string,
  endDateInclusive: string,
  type: ArchiveTypeFilter,
): string {
  const typeTag =
    type === 'INVOICE'
      ? 'Invoice'
      : type === 'KWITANSI'
        ? 'Kwitansi'
        : 'Invoice-Kwitansi';
  if (mode === 'monthly') {
    return `Arsip_${typeTag}_${periodValue}.zip`;
  }
  return `Arsip_${typeTag}_${startDate}_sd_${endDateInclusive}.zip`;
}

export function getDocumentLabels(type: DocumentType): {
  title: string;
  clientLabel: string;
  recipientLabel: string;
} {
  if (type === 'KWITANSI') {
    return {
      title: 'KWITANSI',
      clientLabel: 'Telah Terima Dari',
      recipientLabel: 'Kepada',
    };
  }
  return {
    title: 'INVOICE',
    clientLabel: 'Ditagihkan Kepada',
    recipientLabel: 'Penerima Pembayaran',
  };
}

export function splitLetterheadSkLines(
  skText?: string | null,
  skNumber?: string | null,
): string[] {
  let line1 = (skText || '').trim();
  let line2 = (skNumber || '').trim();

  if (line1 && !line2) {
    const splitMatch = line1.match(/^(.+?)\s+((?:NOMOR|NO\.?)\s*[:.]?\s*.+)$/i);
    if (splitMatch) {
      line1 = splitMatch[1].trim();
      line2 = splitMatch[2].trim();
    }
  }

  return [line1, line2].filter(Boolean);
}

export function validateFinalDocumentPayload(
  payload: DocumentPayload,
  profileFullName: string,
  activeBankIds: Set<string>,
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!profileFullName.trim()) {
    errors.profile = 'Profil notaris (nama lengkap dengan gelar) wajib diisi di halaman Pengaturan sebelum finalisasi.';
  }
  if (!payload.letterNumber.trim()) {
    errors.letterNumber = 'Nomor surat wajib diisi.';
  } else if (payload.letterNumber.trim().length > 100) {
    errors.letterNumber = 'Nomor surat maksimal 100 karakter.';
  }
  if (!payload.clientName.trim()) {
    errors.clientName =
      payload.type === 'INVOICE'
        ? 'Nama klien (Ditagihkan Kepada) wajib diisi.'
        : 'Nama pihak (Telah Terima Dari) wajib diisi.';
  } else if (payload.clientName.trim().length > 200) {
    errors.clientName = 'Nama klien / pihak maksimal 200 karakter.';
  }
  if (!payload.recipientName.trim()) {
    errors.recipientName =
      payload.type === 'INVOICE'
        ? 'Penerima pembayaran wajib diisi.'
        : 'Nama penerima (Kepada) wajib diisi.';
  } else if (payload.recipientName.trim().length > 160) {
    errors.recipientName = 'Nama penerima maksimal 160 karakter.';
  }
  if (!payload.city.trim()) {
    errors.city = 'Kota penerbitan wajib diisi.';
  } else if (payload.city.trim().length > 80) {
    errors.city = 'Kota penerbitan maksimal 80 karakter.';
  }
  if (!isValidIsoDate(payload.documentDate)) {
    errors.documentDate = 'Tanggal dokumen tidak valid.';
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    errors.items = 'Minimal harus ada satu baris rincian biaya.';
  } else if (payload.items.length > 200) {
    errors.items = 'Maksimal 200 baris rincian biaya per dokumen.';
  } else {
    let hasInvalidItem = false;
    for (const item of payload.items) {
      if (!item.description.trim()) {
        hasInvalidItem = true;
        errors.items = 'Setiap baris rincian harus memiliki keterangan.';
        break;
      }
      if (item.description.trim().length > 1000) {
        hasInvalidItem = true;
        errors.items = 'Keterangan pada setiap baris rincian maksimal 1000 karakter.';
        break;
      }
      if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
        hasInvalidItem = true;
        errors.items = 'Setiap baris rincian harus memiliki nominal rupiah bulat lebih dari 0.';
        break;
      }
    }
    if (!hasInvalidItem && calculateItemsTotal(payload.items) <= 0) {
      errors.items = 'Total biaya harus lebih dari Rp0.';
    }
  }
  if (!payload.terbilang.trim()) {
    errors.terbilang = 'Terbilang wajib diisi.';
  } else if (payload.terbilang.trim().length > 500) {
    errors.terbilang = 'Teks terbilang maksimal 500 karakter.';
  }
  if (!payload.subject.trim()) {
    errors.subject = 'Perihal wajib diisi secara manual.';
  } else if (payload.subject.trim().length > 1000) {
    errors.subject = 'Perihal maksimal 1000 karakter.';
  }

  const validSelectedBanks = payload.selectedBankIds.filter((id) => activeBankIds.has(id));
  if (payload.type === 'INVOICE' && validSelectedBanks.length === 0) {
    errors.selectedBankIds = 'Invoice wajib memilih minimal satu rekening pembayaran aktif.';
  }

  if (payload.type === 'INVOICE' && payload.invoiceAdjustments) {
    const subtotal = calculateItemsTotal(payload.items || []);
    const adjErrors = validateInvoiceAdjustments(subtotal, payload.invoiceAdjustments);
    Object.assign(errors, adjErrors);
    const computed = calculateInvoiceAdjustments(subtotal, payload.invoiceAdjustments);
    if (computed.summary.grandTotal <= 0 && !errors.items && !errors.grandTotal) {
      errors.grandTotal = 'Total akhir tagihan Invoice harus lebih dari Rp0.';
    }
  }

  return errors;
}
