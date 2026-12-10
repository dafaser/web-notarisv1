import {
  formatIndonesianLongDate,
  getJakartaTodayIso,
  isValidIsoDate,
} from './domain';
import type { NotaryDocument, NotaryProfile } from './types';
import type {
  MonthlyActivityAdjustmentReasons,
  MonthlyActivityAdjustments,
  MonthlyActivityCategoryId,
  MonthlyActivityCounts,
  MonthlyReportCalculationSnapshot,
  MonthlyReportLetterheadConfig,
  MonthlyReportNumberingConfig,
  MonthlyReportRecord,
  MonthlyReportReminderAlert,
  MonthlyReportSettings,
  MonthlyReportSourceMode,
  MonthlyReportTemplate,
  NotaryActivityInvoiceLink,
  NotaryActivityRecord,
  InvoiceReportMeta,
  ZeroValueFormatPreset,
} from './monthlyReportTypes';

export const MAX_ACTIVITY_QUANTITY = 10_000;

export const MONTHS_ID = [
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
] as const;

export const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;

export interface MonthlyCategoryDefinition {
  id: MonthlyActivityCategoryId;
  countKey: keyof MonthlyActivityCounts;
  shortName: string;
  formalLetterLabel: string;
  defaultUnit: string;
  registerPrefix: string;
  description: string;
}

export const MONTHLY_ACTIVITY_CATEGORIES: readonly MonthlyCategoryDefinition[] = [
  {
    id: 'NOTARIAL_DEED',
    countKey: 'notarialDeed',
    shortName: 'Akta Notaril',
    formalLetterLabel: 'Daftar Akta Notaril',
    defaultUnit: 'Akta',
    registerPrefix: 'AKTA',
    description: 'Akta autentik yang dibuat di hadapan Notaris (Repertorium).',
  },
  {
    id: 'LEGALIZATION',
    countKey: 'legalization',
    shortName: 'Legalisasi',
    formalLetterLabel: 'Daftar Surat Dibawah Tangan Yang Disahkan (Legalisasi)',
    defaultUnit: 'Akta',
    registerPrefix: 'LEG',
    description: 'Surat di bawah tangan yang disahkan tanda tangannya oleh Notaris.',
  },
  {
    id: 'WAARMERKING',
    countKey: 'waarmerking',
    shortName: 'Waarmerking',
    formalLetterLabel: 'Daftar Surat Dibawah Tangan Yang Dibukukan (Waarmerking)',
    defaultUnit: 'Akta',
    registerPrefix: 'WAARM',
    description: 'Surat di bawah tangan yang dibukukan dalam daftar khusus Notaris.',
  },
  {
    id: 'PROTEST',
    countKey: 'protest',
    shortName: 'Daftar Protes',
    formalLetterLabel: 'Daftar Protes',
    defaultUnit: 'Akta',
    registerPrefix: 'PROTES',
    description: 'Daftar protes terhadap tidak dibayarnya atau tidak diterimanya surat berharga.',
  },
] as const;

export const CATEGORY_BY_ID: Record<MonthlyActivityCategoryId, MonthlyCategoryDefinition> = {
  NOTARIAL_DEED: MONTHLY_ACTIVITY_CATEGORIES[0],
  LEGALIZATION: MONTHLY_ACTIVITY_CATEGORIES[1],
  WAARMERKING: MONTHLY_ACTIVITY_CATEGORIES[2],
  PROTEST: MONTHLY_ACTIVITY_CATEGORIES[3],
};

export const ZERO_VALUE_FORMAT_OPTIONS: Array<{
  id: ZeroValueFormatPreset;
  label: string;
  example: string;
}> = [
  { id: 'DASH_NIHIL_AKTA', label: '-(Nihil) Akta (Bawaan)', example: '-(Nihil) Akta' },
  { id: 'DASH_SPACE_NIHIL_AKTA', label: '- (Nihil) Akta', example: '- (Nihil) Akta' },
  { id: 'ZERO_NIHIL_AKTA', label: '0 (Nihil) Akta', example: '0 (Nihil) Akta' },
  { id: 'NIHIL_ONLY', label: 'Nihil', example: 'Nihil' },
  { id: 'ZERO_NOL_AKTA', label: '0 (nol) Akta', example: '0 (nol) Akta' },
  { id: 'ZERO_AKTA', label: '0 Akta', example: '0 Akta' },
  { id: 'CUSTOM', label: 'Format Kustom', example: 'Sesuai teks kustom' },
];

export const TEMPLATE_VARIABLE_DEFINITIONS: Array<{
  key: string;
  token: string;
  description: string;
  example: string;
}> = [
  { key: 'notaryName', token: '{notaryName}', description: 'Nama lengkap notaris dengan gelar', example: 'Dr. Ratna Wulandari, S.H., M.Kn.' },
  { key: 'notaryTitle', token: '{notaryTitle}', description: 'Jabatan notaris pada kop surat', example: 'NOTARIS' },
  { key: 'decreeText', token: '{decreeText}', description: 'Narasi Surat Keputusan Menteri', example: 'SK Menteri Hukum dan HAM RI' },
  { key: 'decreeNumber', token: '{decreeNumber}', description: 'Nomor Surat Keputusan', example: 'AHU-00412.AH.02.01' },
  { key: 'decreeYear', token: '{decreeYear}', description: 'Tahun Surat Keputusan', example: '2024' },
  { key: 'officeAddress', token: '{officeAddress}', description: 'Alamat kantor notaris', example: 'Jl. Merdeka No. 12, Jakarta' },
  { key: 'officeEmail', token: '{officeEmail}', description: 'Email kantor notaris', example: 'kantor@notaris.id' },
  { key: 'officePhone', token: '{officePhone}', description: 'Nomor telepon kantor', example: '(021) 555-0123' },
  { key: 'recipientName', token: '{recipientName}', description: 'Nama / Jabatan penerima laporan', example: 'KETUA MAJELIS PENGAWAS DAERAH NOTARIS' },
  { key: 'recipientPosition', token: '{recipientPosition}', description: 'Jabatan penerima', example: 'Ketua' },
  { key: 'recipientInstitution', token: '{recipientInstitution}', description: 'Instansi penerima', example: 'Majelis Pengawas Daerah Notaris' },
  { key: 'recipientAddress', token: '{recipientAddress}', description: 'Alamat lengkap tujuan surat', example: 'Jl. Sudirman No. 10, Jakarta Selatan' },
  { key: 'mpdRegion', token: '{mpdRegion}', description: 'Wilayah kerja MPD', example: 'Jakarta Selatan' },
  { key: 'reportNumber', token: '{reportNumber}', description: 'Nomor surat laporan bulanan', example: '04/Notaris/2026' },
  { key: 'reportDate', token: '{reportDate}', description: 'Tanggal surat laporan format Indonesia', example: '5 November 2026' },
  { key: 'monthName', token: '{monthName}', description: 'Nama bulan periode laporan', example: 'Oktober' },
  { key: 'monthNumber', token: '{monthNumber}', description: 'Nomor bulan 2 digit (01-12)', example: '10' },
  { key: 'year', token: '{year}', description: 'Tahun periode laporan', example: '2026' },
  { key: 'periodLabel', token: '{periodLabel}', description: 'Label periode (Bulan Tahun)', example: 'Oktober 2026' },
  { key: 'attachmentCount', token: '{attachmentCount}', description: 'Jumlah berkas lampiran (angka)', example: '1' },
  { key: 'attachmentCountWords', token: '{attachmentCountWords}', description: 'Terbilang jumlah berkas lampiran', example: 'satu' },
  { key: 'aktaCount', token: '{aktaCount}', description: 'Jumlah Akta Notaril', example: '52' },
  { key: 'aktaCountWords', token: '{aktaCountWords}', description: 'Terbilang jumlah Akta Notaril', example: 'lima puluh dua' },
  { key: 'legalisasiCount', token: '{legalisasiCount}', description: 'Jumlah Legalisasi', example: '0' },
  { key: 'legalisasiCountWords', token: '{legalisasiCountWords}', description: 'Terbilang jumlah Legalisasi', example: 'nol' },
  { key: 'waarmerkingCount', token: '{waarmerkingCount}', description: 'Jumlah Waarmerking', example: '0' },
  { key: 'waarmerkingCountWords', token: '{waarmerkingCountWords}', description: 'Terbilang jumlah Waarmerking', example: 'nol' },
  { key: 'protesCount', token: '{protesCount}', description: 'Jumlah Daftar Protes', example: '0' },
  { key: 'protesCountWords', token: '{protesCountWords}', description: 'Terbilang jumlah Daftar Protes', example: 'nol' },
  { key: 'totalCount', token: '{totalCount}', description: 'Total seluruh kegiatan', example: '52' },
  { key: 'city', token: '{city}', description: 'Kota penerbitan surat', example: 'Jakarta' },
];

export const TEMPLATE_SAMPLE_PREVIEW_COUNTS: MonthlyActivityCounts = {
  notarialDeed: 52,
  legalization: 0,
  waarmerking: 0,
  protest: 0,
};

export function createZeroCounts(): MonthlyActivityCounts {
  return { notarialDeed: 0, legalization: 0, waarmerking: 0, protest: 0 };
}

export function createZeroAdjustments(): MonthlyActivityAdjustments {
  return { notarialDeed: 0, legalization: 0, waarmerking: 0, protest: 0 };
}

export function createEmptyAdjustmentReasons(): MonthlyActivityAdjustmentReasons {
  return { notarialDeed: '', legalization: '', waarmerking: '', protest: '' };
}

export function isValidCategoryId(value: string): value is MonthlyActivityCategoryId {
  return (
    value === 'NOTARIAL_DEED' ||
    value === 'LEGALIZATION' ||
    value === 'WAARMERKING' ||
    value === 'PROTEST'
  );
}

export function getIndonesianMonthName(month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'Januari';
  return MONTHS_ID[month - 1];
}

export function getMonthRoman(month: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'I';
  return ROMAN_MONTHS[month - 1];
}

export function getMonthlyPeriodBounds(year: number, month: number): {
  periodStart: string;
  periodEndExclusive: string;
  periodLabel: string;
} {
  const safeYear = Math.max(2000, Math.min(2100, Math.trunc(year)));
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(month)));
  const periodStart = `${String(safeYear).padStart(4, '0')}-${String(safeMonth).padStart(2, '0')}-01`;
  const nextYear = safeMonth === 12 ? safeYear + 1 : safeYear;
  const nextMonth = safeMonth === 12 ? 1 : safeMonth + 1;
  const periodEndExclusive = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`;
  return {
    periodStart,
    periodEndExclusive,
    periodLabel: `${getIndonesianMonthName(safeMonth)} ${safeYear}`,
  };
}

export function extractYearMonthFromIso(dateIso: string): { year: number; month: number } {
  if (!isValidIsoDate(dateIso)) {
    const today = getJakartaTodayIso();
    const [y, m] = today.split('-').map(Number);
    return { year: y, month: m };
  }
  const [y, m] = dateIso.split('-').map(Number);
  return { year: y, month: m };
}

export function validateActivityQuantity(raw: unknown): {
  valid: boolean;
  value: number;
  error?: string;
} {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { valid: true, value: 0 };
    if (!/^\d+$/.test(trimmed)) {
      return { valid: false, value: 0, error: 'Jumlah harus berupa bilangan bulat non-negatif.' };
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      return { valid: false, value: 0, error: 'Jumlah tidak boleh negatif.' };
    }
    if (parsed > MAX_ACTIVITY_QUANTITY) {
      return {
        valid: false,
        value: MAX_ACTIVITY_QUANTITY,
        error: `Jumlah maksimum adalah ${MAX_ACTIVITY_QUANTITY.toLocaleString('id-ID')}.`,
      };
    }
    return { valid: true, value: parsed };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || !Number.isInteger(raw)) {
      return { valid: false, value: 0, error: 'Jumlah harus berupa bilangan bulat valid.' };
    }
    if (raw < 0) {
      return { valid: false, value: 0, error: 'Jumlah tidak boleh negatif.' };
    }
    if (raw > MAX_ACTIVITY_QUANTITY) {
      return {
        valid: false,
        value: MAX_ACTIVITY_QUANTITY,
        error: `Jumlah maksimum adalah ${MAX_ACTIVITY_QUANTITY.toLocaleString('id-ID')}.`,
      };
    }
    return { valid: true, value: raw };
  }
  return { valid: false, value: 0, error: 'Nilai jumlah tidak valid.' };
}

export function sumMonthlyCounts(counts: MonthlyActivityCounts): number {
  return (
    Math.max(0, Math.trunc(counts.notarialDeed || 0)) +
    Math.max(0, Math.trunc(counts.legalization || 0)) +
    Math.max(0, Math.trunc(counts.waarmerking || 0)) +
    Math.max(0, Math.trunc(counts.protest || 0))
  );
}

export function computeHybridFinalCounts(
  automatic: MonthlyActivityCounts,
  adjustments: MonthlyActivityAdjustments,
): { finalCounts: MonthlyActivityCounts; negativeCategories: MonthlyActivityCategoryId[] } {
  const negativeCategories: MonthlyActivityCategoryId[] = [];
  const calc = (autoVal: number, adjVal: number, catId: MonthlyActivityCategoryId): number => {
    const raw = Math.trunc(autoVal || 0) + Math.trunc(adjVal || 0);
    if (raw < 0) {
      negativeCategories.push(catId);
      return 0;
    }
    return raw;
  };

  const finalCounts: MonthlyActivityCounts = {
    notarialDeed: calc(automatic.notarialDeed, adjustments.notarialDeed, 'NOTARIAL_DEED'),
    legalization: calc(automatic.legalization, adjustments.legalization, 'LEGALIZATION'),
    waarmerking: calc(automatic.waarmerking, adjustments.waarmerking, 'WAARMERKING'),
    protest: calc(automatic.protest, adjustments.protest, 'PROTEST'),
  };

  return { finalCounts, negativeCategories };
}

const COUNT_WORDS = [
  'nol',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
  'sepuluh',
  'sebelas',
] as const;

function intToIndonesianCountWords(n: number): string {
  if (n < 12) return COUNT_WORDS[n];
  if (n < 20) return `${intToIndonesianCountWords(n - 10)} belas`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const rem = n % 10;
    return rem > 0
      ? `${intToIndonesianCountWords(tens)} puluh ${intToIndonesianCountWords(rem)}`
      : `${intToIndonesianCountWords(tens)} puluh`;
  }
  if (n < 200) {
    const rem = n - 100;
    return rem > 0 ? `seratus ${intToIndonesianCountWords(rem)}` : 'seratus';
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    return rem > 0
      ? `${intToIndonesianCountWords(hundreds)} ratus ${intToIndonesianCountWords(rem)}`
      : `${intToIndonesianCountWords(hundreds)} ratus`;
  }
  if (n < 2000) {
    const rem = n - 1000;
    return rem > 0 ? `seribu ${intToIndonesianCountWords(rem)}` : 'seribu';
  }
  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000);
    const rem = n % 1000;
    return rem > 0
      ? `${intToIndonesianCountWords(thousands)} ribu ${intToIndonesianCountWords(rem)}`
      : `${intToIndonesianCountWords(thousands)} ribu`;
  }
  const millions = Math.floor(n / 1_000_000);
  const rem = n % 1_000_000;
  return rem > 0
    ? `${intToIndonesianCountWords(millions)} juta ${intToIndonesianCountWords(rem)}`
    : `${intToIndonesianCountWords(millions)} juta`;
}

/**
 * Converts a non-negative integer count to Indonesian words WITHOUT "Rupiah".
 * Examples: 0 -> "nol", 1 -> "satu", 52 -> "lima puluh dua", 1000 -> "seribu".
 */
export function formatActivityCountTerbilang(count: number): string {
  if (!Number.isFinite(count) || !Number.isInteger(count) || count < 0) return 'nol';
  return intToIndonesianCountWords(count).replace(/\s+/g, ' ').trim();
}

export function formatZeroCategoryDisplay(
  preset: ZeroValueFormatPreset,
  unit: string = 'Akta',
  customText: string = '',
): string {
  const safeUnit = unit.trim() || 'Akta';
  switch (preset) {
    case 'DASH_NIHIL_AKTA':
      return `-(Nihil) ${safeUnit}`;
    case 'DASH_SPACE_NIHIL_AKTA':
      return `- (Nihil) ${safeUnit}`;
    case 'ZERO_NIHIL_AKTA':
      return `0 (Nihil) ${safeUnit}`;
    case 'NIHIL_ONLY':
      return 'Nihil';
    case 'ZERO_NOL_AKTA':
      return `0 (nol) ${safeUnit}`;
    case 'ZERO_AKTA':
      return `0 ${safeUnit}`;
    case 'CUSTOM':
      return customText.trim() || `-(Nihil) ${safeUnit}`;
  }
}

export function formatCategoryCountForLetter(opts: {
  count: number;
  unit?: string;
  zeroValueFormat: ZeroValueFormatPreset;
  customZeroValueText?: string;
  useAutoTerbilang?: boolean;
  manualTerbilangOverride?: string;
}): string {
  const safeCount = Math.max(0, Math.trunc(opts.count || 0));
  const safeUnit = (opts.unit || 'Akta').trim() || 'Akta';

  if (safeCount === 0) {
    return formatZeroCategoryDisplay(
      opts.zeroValueFormat,
      safeUnit,
      opts.customZeroValueText || '',
    );
  }

  const formattedNum = safeCount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const words =
    opts.useAutoTerbilang === false && opts.manualTerbilangOverride?.trim()
      ? opts.manualTerbilangOverride.trim()
      : formatActivityCountTerbilang(safeCount);
  return `${formattedNum} (${words}) ${safeUnit}`;
}

export function formatAttachmentLabelFromCount(count: number): string {
  const safe = Math.max(0, Math.trunc(count || 0));
  if (safe === 0) return '-';
  return `${safe} (${formatActivityCountTerbilang(safe)}) berkas`;
}

export function formatReportNumberPattern(opts: {
  pattern: string;
  sequence: number;
  month: number;
  year: number;
  officeCode?: string;
  padding?: number;
}): string {
  const pad = Math.max(1, Math.min(6, Math.trunc(opts.padding ?? 2)));
  const seqStr = String(Math.max(1, Math.trunc(opts.sequence || 1))).padStart(pad, '0');
  const seq3 = String(Math.max(1, Math.trunc(opts.sequence || 1))).padStart(3, '0');
  const monthStr = String(Math.max(1, Math.min(12, opts.month))).padStart(2, '0');
  const monthRoman = getMonthRoman(opts.month);
  const yearStr = String(opts.year);
  const code = (opts.officeCode || 'Notaris').trim() || 'Notaris';

  return (opts.pattern || '{sequence}/Notaris/{year}')
    .replace(/\{sequence3\}/g, seq3)
    .replace(/\{sequence\}/g, seqStr)
    .replace(/\{monthRoman\}/g, monthRoman)
    .replace(/\{month\}/g, monthStr)
    .replace(/\{year\}/g, yearStr)
    .replace(/\{officeCode\}/g, code);
}

export function normalizeReportNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

export function sanitizeMonthlyReportFilename(
  month: number,
  year: number,
  revisionNumber: number = 0,
): string {
  const monthName = getIndonesianMonthName(month).replace(/[^a-zA-Z0-9]/g, '_');
  const revSuffix = revisionNumber > 0 ? `_Revisi_${revisionNumber}` : '';
  return `Laporan_Bulanan_Notaris_${monthName}_${year}${revSuffix}.pdf`;
}

export function buildZipEntryForMonthlyReport(
  month: number,
  year: number,
  revisionNumber: number = 0,
): string {
  const mm = String(Math.max(1, Math.min(12, month))).padStart(2, '0');
  const monthName = getIndonesianMonthName(month).replace(/[^a-zA-Z0-9]/g, '_');
  const revSuffix = revisionNumber > 0 ? `_Revisi_${revisionNumber}` : '';
  return `Laporan_Bulanan_${year}/${mm}_${monthName}_${year}${revSuffix}.pdf`;
}

export interface TemplateVariableContext {
  notaryName: string;
  notaryTitle: string;
  decreeText: string;
  decreeNumber: string;
  decreeYear: string;
  officeAddress: string;
  officeEmail: string;
  officePhone: string;
  recipientName: string;
  recipientPosition: string;
  recipientInstitution: string;
  recipientAddress: string;
  mpdRegion: string;
  reportNumber: string;
  reportDate: string; // ISO or formatted
  month: number;
  year: number;
  attachmentCount: number;
  counts: MonthlyActivityCounts;
  city: string;
}

export function buildTemplateVariableMap(ctx: TemplateVariableContext): Record<string, string> {
  const monthName = getIndonesianMonthName(ctx.month);
  const monthNumber = String(ctx.month).padStart(2, '0');
  const formattedDate = isValidIsoDate(ctx.reportDate)
    ? formatIndonesianLongDate(ctx.reportDate)
    : ctx.reportDate;
  const totalCount = sumMonthlyCounts(ctx.counts);

  return {
    notaryName: ctx.notaryName || '',
    notaryTitle: ctx.notaryTitle || 'NOTARIS',
    decreeText: ctx.decreeText || '',
    decreeNumber: ctx.decreeNumber || '',
    decreeYear: ctx.decreeYear || '',
    officeAddress: ctx.officeAddress || '',
    officeEmail: ctx.officeEmail || '',
    officePhone: ctx.officePhone || '',
    recipientName: ctx.recipientName || '',
    recipientPosition: ctx.recipientPosition || '',
    recipientInstitution: ctx.recipientInstitution || '',
    recipientAddress: ctx.recipientAddress || '',
    mpdRegion: ctx.mpdRegion || '',
    reportNumber: ctx.reportNumber || '',
    reportDate: formattedDate || '',
    monthName,
    monthNumber,
    year: String(ctx.year),
    periodLabel: `${monthName} ${ctx.year}`,
    attachmentCount: String(Math.max(0, Math.trunc(ctx.attachmentCount || 0))),
    attachmentCountWords: formatActivityCountTerbilang(Math.max(0, Math.trunc(ctx.attachmentCount || 0))),
    aktaCount: String(ctx.counts.notarialDeed),
    aktaCountWords: formatActivityCountTerbilang(ctx.counts.notarialDeed),
    legalisasiCount: String(ctx.counts.legalization),
    legalisasiCountWords: formatActivityCountTerbilang(ctx.counts.legalization),
    waarmerkingCount: String(ctx.counts.waarmerking),
    waarmerkingCountWords: formatActivityCountTerbilang(ctx.counts.waarmerking),
    protesCount: String(ctx.counts.protest),
    protesCountWords: formatActivityCountTerbilang(ctx.counts.protest),
    totalCount: String(totalCount),
    city: ctx.city || '',
  };
}

const KNOWN_VARIABLE_KEYS = new Set(TEMPLATE_VARIABLE_DEFINITIONS.map((v) => v.key));

export function interpolateMonthlyReportText(
  templateText: string,
  variables: Record<string, string>,
): string {
  return String(templateText ?? '').replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(variables, key)) {
      return variables[key] ?? '';
    }
    return match;
  });
}

export function findUnresolvedTemplateVariables(
  texts: string[],
  variables: Record<string, string>,
): { unknownTokens: string[]; emptyTokens: string[] } {
  const unknownSet = new Set<string>();
  const emptySet = new Set<string>();

  for (const text of texts) {
    const matches = String(text ?? '').matchAll(/\{([a-zA-Z0-9_]+)\}/g);
    for (const m of matches) {
      const key = m[1];
      if (!KNOWN_VARIABLE_KEYS.has(key)) {
        unknownSet.add(`{${key}}`);
      } else if (!String(variables[key] ?? '').trim()) {
        emptySet.add(`{${key}}`);
      }
    }
  }

  return {
    unknownTokens: Array.from(unknownSet),
    emptyTokens: Array.from(emptySet),
  };
}

export function parseRegisterNumbersList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export function buildRegisterScope(categoryId: MonthlyActivityCategoryId, year: number): string {
  const def = CATEGORY_BY_ID[categoryId];
  return `${def.registerPrefix}_${year}`;
}

export function findPotentialDuplicateRegisterActivities(opts: {
  activities: NotaryActivityRecord[];
  categoryId: MonthlyActivityCategoryId;
  registerScope: string;
  registerNumbers: string[];
  excludeActivityId?: string;
}): NotaryActivityRecord[] {
  const normalizedTarget = new Set(
    opts.registerNumbers.map((n) => n.trim().toUpperCase()).filter(Boolean),
  );
  if (normalizedTarget.size === 0) return [];

  return opts.activities.filter((act) => {
    if (act.status !== 'ACTIVE') return false;
    if (opts.excludeActivityId && act.id === opts.excludeActivityId) return false;
    if (act.categoryId !== opts.categoryId) return false;
    if (act.registerScope !== opts.registerScope) return false;

    const existingNums = [
      act.registerNumber,
      ...(Array.isArray(act.registerNumbers) ? act.registerNumbers : []),
    ]
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    return existingNums.some((n) => normalizedTarget.has(n));
  });
}

export interface MonthlyCalculationResult {
  counts: MonthlyActivityCounts;
  totalCount: number;
  snapshot: MonthlyReportCalculationSnapshot;
  includedActivities: NotaryActivityRecord[];
  excludedActivities: Array<{ activity: NotaryActivityRecord; reason: string }>;
  activitiesByCategory: Record<MonthlyActivityCategoryId, NotaryActivityRecord[]>;
  pendingActivities: NotaryActivityRecord[];
  reconciliationActivities: NotaryActivityRecord[];
  unclassifiedFinalInvoices: NotaryDocument[];
  linkedInvoiceIdsByActivityId: Record<string, string[]>;
}

/**
 * Pure, deduplicated monthly activity calculation engine.
 * - Groups strictly by `activityYear` and `activityMonth` derived from `activityDate` (Asia/Jakarta).
 * - Counts each unique `NotaryActivityRecord.id` AT MOST ONCE regardless of how many invoices link to it.
 * - Excludes CANCELLED, DRAFT/UNCONFIRMED, and invalid quantities.
 */
export function calculateMonthlyActivitySummary(opts: {
  year: number;
  month: number;
  sourceMode: MonthlyReportSourceMode;
  activities: NotaryActivityRecord[];
  invoiceLinks: NotaryActivityInvoiceLink[];
  documents: NotaryDocument[];
  invoiceReportMetas: InvoiceReportMeta[];
  requireConfirmation?: boolean;
}): MonthlyCalculationResult {
  const docById = new Map<string, NotaryDocument>();
  for (const d of opts.documents) {
    docById.set(d.id, d);
  }

  const metaByInvoiceId = new Map<string, InvoiceReportMeta>();
  for (const m of opts.invoiceReportMetas) {
    metaByInvoiceId.set(m.invoiceId, m);
  }

  // Active links grouped by activityId and invoiceId
  const activeLinksByActivityId = new Map<string, Set<string>>();
  const activeLinksByInvoiceId = new Map<string, Set<string>>();

  for (const link of opts.invoiceLinks) {
    if (link.status !== 'ACTIVE') continue;
    if (!activeLinksByActivityId.has(link.activityId)) {
      activeLinksByActivityId.set(link.activityId, new Set());
    }
    activeLinksByActivityId.get(link.activityId)!.add(link.invoiceId);

    if (!activeLinksByInvoiceId.has(link.invoiceId)) {
      activeLinksByInvoiceId.set(link.invoiceId, new Set());
    }
    activeLinksByInvoiceId.get(link.invoiceId)!.add(link.activityId);
  }

  const counts = createZeroCounts();
  const includedActivities: NotaryActivityRecord[] = [];
  const excludedActivities: Array<{ activity: NotaryActivityRecord; reason: string }> = [];
  const pendingActivities: NotaryActivityRecord[] = [];
  const reconciliationActivities: NotaryActivityRecord[] = [];
  const activitiesByCategory: Record<MonthlyActivityCategoryId, NotaryActivityRecord[]> = {
    NOTARIAL_DEED: [],
    LEGALIZATION: [],
    WAARMERKING: [],
    PROTEST: [],
  };

  const seenActivityIds = new Set<string>();
  const linkedInvoiceIdsSet = new Set<string>();
  let manualActivityCount = 0;

  const { periodStart, periodEndExclusive } = getMonthlyPeriodBounds(opts.year, opts.month);

  for (const act of opts.activities) {
    // Prevent double counting if duplicate objects appear in array
    if (seenActivityIds.has(act.id)) {
      excludedActivities.push({ activity: act, reason: 'Duplikat ID kegiatan diabaikan.' });
      continue;
    }
    seenActivityIds.add(act.id);

    // Period filter by activityDate in [periodStart, periodEndExclusive)
    if (act.activityDate < periodStart || act.activityDate >= periodEndExclusive) {
      continue;
    }

    if (act.status !== 'ACTIVE') {
      excludedActivities.push({ activity: act, reason: 'Kegiatan dibatalkan.' });
      continue;
    }

    if (!Number.isInteger(act.quantity) || act.quantity <= 0) {
      excludedActivities.push({ activity: act, reason: 'Jumlah kegiatan bernilai 0.' });
      continue;
    }

    const linkedInvIds = Array.from(activeLinksByActivityId.get(act.id) || []);
    const linkedDocs = linkedInvIds
      .map((id) => docById.get(id))
      .filter((d): d is NotaryDocument => Boolean(d));
    const finalInvoices = linkedDocs.filter((d) => d.type === 'INVOICE' && d.status === 'FINAL');
    const hasOnlyDraftInvoices =
      act.sourceType === 'INVOICE' && linkedDocs.length > 0 && finalInvoices.length === 0;

    if (hasOnlyDraftInvoices) {
      excludedActivities.push({
        activity: act,
        reason: 'Hanya terhubung ke Invoice DRAFT (belum FINAL).',
      });
      continue;
    }

    // Check if ALL linked invoices explicitly excluded reporting
    if (linkedInvIds.length > 0 && act.sourceType === 'INVOICE') {
      const allExcluded = linkedInvIds.every((invId) => {
        const meta = metaByInvoiceId.get(invId);
        return meta && (!meta.included || meta.classificationStatus === 'NOT_INCLUDED');
      });
      if (allExcluded) {
        excludedActivities.push({
          activity: act,
          reason: 'Invoice ditandai tidak termasuk dalam laporan bulanan.',
        });
        continue;
      }
    }

    // Verification status checks
    if (act.verificationStatus === 'PENDING_CONFIRMATION') {
      pendingActivities.push(act);
      if (opts.requireConfirmation !== false) {
        excludedActivities.push({
          activity: act,
          reason: 'Menunggu konfirmasi pengguna sebelum masuk laporan.',
        });
        continue;
      }
    }

    if (act.verificationStatus === 'NEEDS_RECONCILIATION') {
      reconciliationActivities.push(act);
      // Needs reconciliation is flagged, not silently counted as confirmed unless confirmed
      if (opts.requireConfirmation !== false) {
        excludedActivities.push({
          activity: act,
          reason: 'Memerlukan rekonsiliasi dengan register kantor terlebih dahulu.',
        });
        continue;
      }
    }

    // Source mode filter
    if (opts.sourceMode === 'INVOICE_ONLY') {
      if (finalInvoices.length === 0) {
        excludedActivities.push({
          activity: act,
          reason: 'Sumber diatur "Dari Invoice" dan kegiatan tidak terhubung ke Invoice FINAL.',
        });
        continue;
      }
    } else if (opts.sourceMode === 'MANUAL_ONLY') {
      if (act.sourceType !== 'MANUAL') {
        excludedActivities.push({
          activity: act,
          reason: 'Sumber diatur "Pencatatan Manual".',
        });
        continue;
      }
    }

    // Passed all filters -> include exactly once!
    includedActivities.push(act);
    activitiesByCategory[act.categoryId].push(act);
    const catKey = CATEGORY_BY_ID[act.categoryId].countKey;
    counts[catKey] += act.quantity;

    if (act.sourceType === 'MANUAL') {
      manualActivityCount += 1;
    }
    for (const inv of finalInvoices) {
      linkedInvoiceIdsSet.add(inv.id);
    }
  }

  // Unclassified FINAL invoices in the selected period
  const unclassifiedFinalInvoices = opts.documents.filter((doc) => {
    if (doc.type !== 'INVOICE' || doc.status !== 'FINAL') return false;
    if (doc.documentDate < periodStart || doc.documentDate >= periodEndExclusive) return false;
    const meta = metaByInvoiceId.get(doc.id);
    if (meta && (!meta.included || meta.classificationStatus === 'NOT_INCLUDED')) {
      return false;
    }
    const linkedActs = activeLinksByInvoiceId.get(doc.id);
    return !linkedActs || linkedActs.size === 0;
  });

  const linkedInvoiceIdsByActivityId: Record<string, string[]> = {};
  for (const [actId, invSet] of activeLinksByActivityId.entries()) {
    linkedInvoiceIdsByActivityId[actId] = Array.from(invSet);
  }

  const totalCount = sumMonthlyCounts(counts);

  const snapshot: MonthlyReportCalculationSnapshot = {
    calculatedAt: new Date().toISOString(),
    sourceMode: opts.sourceMode,
    confirmedActivityCount: includedActivities.length,
    pendingActivityCount: pendingActivities.length,
    reconciliationActivityCount: reconciliationActivities.length,
    linkedInvoiceCount: linkedInvoiceIdsSet.size,
    manualActivityCount,
    unclassifiedFinalInvoiceCount: unclassifiedFinalInvoices.length,
    sourceActivityIds: includedActivities.map((a) => a.id),
  };

  return {
    counts,
    totalCount,
    snapshot,
    includedActivities,
    excludedActivities,
    activitiesByCategory,
    pendingActivities,
    reconciliationActivities,
    unclassifiedFinalInvoices,
    linkedInvoiceIdsByActivityId,
  };
}

export function selectActiveReportForPeriod(
  reports: MonthlyReportRecord[],
  year: number,
  month: number,
): MonthlyReportRecord | null {
  const periodReports = reports.filter(
    (r) => r.reportYear === year && r.reportMonth === month,
  );
  if (periodReports.length === 0) return null;

  const activeFinal = periodReports
    .filter((r) => r.status === 'FINAL' && r.isActiveVersion)
    .sort((a, b) => b.revisionNumber - a.revisionNumber)[0];
  if (activeFinal) return activeFinal;

  const latestFinal = periodReports
    .filter((r) => r.status === 'FINAL')
    .sort((a, b) => b.revisionNumber - a.revisionNumber)[0];
  if (latestFinal) return latestFinal;

  return periodReports.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
}

export function hasSourceActivitiesDriftedSinceFinal(
  finalReport: MonthlyReportRecord,
  currentCalc: MonthlyCalculationResult,
): boolean {
  if (finalReport.status !== 'FINAL') return false;
  if (finalReport.entryMode === 'MANUAL') return false;
  const prevAuto = finalReport.automaticCounts;
  const nextAuto = currentCalc.counts;
  return (
    prevAuto.notarialDeed !== nextAuto.notarialDeed ||
    prevAuto.legalization !== nextAuto.legalization ||
    prevAuto.waarmerking !== nextAuto.waarmerking ||
    prevAuto.protest !== nextAuto.protest
  );
}

export function createDefaultLetterheadFromProfile(
  profile?: Partial<NotaryProfile> | null,
): MonthlyReportLetterheadConfig {
  return {
    source: 'EXISTING_PROFILE',
    notaryName: profile?.fullName?.trim() || '',
    notaryTitle: 'NOTARIS',
    decreeText: profile?.skText?.trim() || '',
    decreeNumber: profile?.skNumber?.trim() || '',
    decreeYear: '',
    officeAddress: '',
    officeEmail: '',
    officePhone: '',
    city: profile?.city?.trim() || 'Jakarta',
    fontFamily: 'TimesRoman',
    nameFontSize: 16,
    titleFontSize: 14,
    decreeFontSize: 9.5,
    alignment: 'center',
    lineHeight: 1.25,
    showDivider: true,
    dividerStyle: 'double',
    dividerThickness: 1.5,
    bottomSpacing: 16,
  };
}

export function createDefaultNumberingConfig(): MonthlyReportNumberingConfig {
  return {
    mode: 'AUTO',
    pattern: '{sequence}/Notaris/{year}',
    officeCode: 'Notaris',
    resetCycle: 'YEARLY',
    sequencePadding: 2,
  };
}

export function createDefaultMonthlyReportTemplate(
  profile?: Partial<NotaryProfile> | null,
): MonthlyReportTemplate {
  const nowIso = new Date().toISOString();
  return {
    id: 'tpl_monthly_standard',
    name: 'Template Laporan Bulanan Standar',
    description: 'Template formal laporan bulanan Notaris kepada Majelis Pengawas Daerah (MPD).',
    version: 1,
    isDefault: true,
    isActive: true,
    letterheadConfig: createDefaultLetterheadFromProfile(profile),
    defaultRecipientId: null,
    numberingConfig: createDefaultNumberingConfig(),
    defaultAttachmentLabel: '1 (satu) berkas',
    subjectLine1: 'Laporan Bulanan Notaris',
    subjectLine2: '(Bulan {monthName} {year})',
    openingSalutation: 'Dengan hormat,',
    openingParagraph:
      'Bahwa sesuai dengan ketentuan Pasal 61 Undang-Undang Jabatan Notaris, maka dengan ini saya sampaikan laporan bulanan Notaris bulan {monthName} {year}, atas akta-akta dan surat-surat yang dibuat di hadapan saya, Notaris, terdiri dari:',
    categoryLabels: {
      NOTARIAL_DEED: 'Daftar Akta Notaril',
      LEGALIZATION: 'Daftar Surat Dibawah Tangan Yang Disahkan (Legalisasi)',
      WAARMERKING: 'Daftar Surat Dibawah Tangan Yang Dibukukan (Waarmerking)',
      PROTEST: 'Daftar Protes',
    },
    categoryUnits: {
      NOTARIAL_DEED: 'Akta',
      LEGALIZATION: 'Akta',
      WAARMERKING: 'Akta',
      PROTEST: 'Akta',
    },
    categoryOrder: ['NOTARIAL_DEED', 'LEGALIZATION', 'WAARMERKING', 'PROTEST'],
    showTotalRow: false,
    totalRowLabel: 'Total Seluruh Kegiatan',
    useAutoTerbilang: true,
    zeroValueFormat: 'DASH_NIHIL_AKTA',
    customZeroValueText: '-(Nihil) Akta',
    closingParagraph:
      'Demikian laporan bulanan Notaris ini saya sampaikan untuk dapat diketahui dan diterima dengan baik. Atas perhatiannya saya ucapkan terimakasih.',
    signatureConfig: {
      showCityDate: true,
      city: profile?.city?.trim() || 'Jakarta',
      closingSalutation: 'Hormat saya,',
      notaryName: profile?.fullName?.trim() || '',
      notaryPosition: 'Notaris',
      notaryDegree: '',
      alignment: 'right',
      signatureSpaceHeight: 74,
      underlineName: true,
    },
    stampConfig: {
      mode: 'NONE',
      widthPt: 120,
      offsetX: 0,
      offsetY: 0,
      opacity: 0.9,
    },
    footerConfig: {
      enabled: true,
      textLine1: '',
      textLine2: '',
      alignment: 'center',
      fontSize: 9,
      colorHex: '#374151',
      underline: false,
      showDivider: true,
      bottomOffsetPt: 34,
    },
    pageLayout: {
      fontFamily: 'TimesRoman',
      bodyFontSize: 11,
      listFontSize: 11,
      lineHeight: 1.35,
      paragraphSpacing: 12,
      sectionSpacing: 14,
      listItemSpacing: 7,
      marginTop: 48,
      marginBottom: 56,
      marginLeft: 58,
      marginRight: 58,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function createDefaultMonthlyReportSettings(): MonthlyReportSettings {
  return {
    defaultTemplateId: 'tpl_monthly_standard',
    defaultRecipientId: null,
    defaultEntryMode: 'HYBRID',
    defaultSourceMode: 'ALL_CONFIRMED',
    defaultActivityDateMode: 'INVOICE_DATE',
    defaultReportPeriod: 'CURRENT_MONTH',
    enableInvoiceActivityByDefault: false,
    requireActivityConfirmation: true,
    defaultZeroValueFormat: 'DASH_NIHIL_AKTA',
    numberingPreferences: createDefaultNumberingConfig(),
    reminderPreferences: {
      enabled: true,
      targetDraftDay: 5,
      targetSubmissionDay: 15,
      remindH7: true,
      remindH3: true,
      remindH1: true,
      remindOnTargetDay: true,
    },
    timezone: 'Asia/Jakarta',
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
  };
}

export function generateMonthlyReportReminders(opts: {
  reports: MonthlyReportRecord[];
  settings: MonthlyReportSettings;
  jakartaTodayIso?: string;
}): MonthlyReportReminderAlert[] {
  if (!opts.settings.reminderPreferences.enabled) return [];

  const todayIso = opts.jakartaTodayIso || getJakartaTodayIso();
  const [curYear, curMonth, curDay] = todayIso.split('-').map(Number);

  // Previous month is the most common pending reporting period
  const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
  const prevYear = curMonth === 1 ? curYear - 1 : curYear;
  const prevLabel = `${getIndonesianMonthName(prevMonth)} ${prevYear}`;

  const alerts: MonthlyReportReminderAlert[] = [];
  const prevReport = selectActiveReportForPeriod(opts.reports, prevYear, prevMonth);

  const prefs = opts.settings.reminderPreferences;
  const shouldRemindForDay = (targetDay: number): boolean => {
    const diff = targetDay - curDay;
    if (diff < 0) return true; // already past target day
    if (diff === 0 && prefs.remindOnTargetDay) return true;
    if (diff <= 1 && prefs.remindH1) return true;
    if (diff <= 3 && prefs.remindH3) return true;
    if (diff <= 7 && prefs.remindH7) return true;
    return false;
  };

  if (!prevReport && shouldRemindForDay(prefs.targetDraftDay)) {
    alerts.push({
      id: `rem_missing_${prevYear}_${prevMonth}`,
      severity: curDay > prefs.targetDraftDay ? 'urgent' : 'warning',
      title: `Laporan Bulanan ${prevLabel} belum dibuat`,
      description: `Target penyusunan Anda tanggal ${prefs.targetDraftDay} setiap bulan. Segera susun dan periksa kesesuaian dengan register kantor.`,
      month: prevMonth,
      year: prevYear,
      actionType: 'CREATE_REPORT',
    });
  } else if (prevReport && prevReport.status === 'DRAFT') {
    alerts.push({
      id: `rem_draft_${prevReport.id}`,
      severity: 'warning',
      title: `Laporan Bulanan ${prevLabel} masih berstatus Draft`,
      description: `Draft nomor ${prevReport.reportNumber || '(belum bernomor)'} belum difinalisasi.`,
      month: prevMonth,
      year: prevYear,
      actionType: 'CONTINUE_DRAFT',
      reportId: prevReport.id,
    });
  } else if (
    prevReport &&
    prevReport.status === 'FINAL' &&
    prevReport.submissionStatus === 'BELUM_DIKIRIM' &&
    shouldRemindForDay(prefs.targetSubmissionDay)
  ) {
    alerts.push({
      id: `rem_submit_${prevReport.id}`,
      severity: curDay > prefs.targetSubmissionDay ? 'urgent' : 'info',
      title: `Laporan Bulanan ${prevLabel} belum ditandai dikirim`,
      description: `Target pengiriman Anda tanggal ${prefs.targetSubmissionDay}. Perbarui status pengiriman di Arsip Laporan setelah berkas dikirim ke MPD.`,
      month: prevMonth,
      year: prevYear,
      actionType: 'MARK_SUBMITTED',
      reportId: prevReport.id,
    });
  }

  return alerts;
}
