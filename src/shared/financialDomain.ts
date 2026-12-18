import {
  addDaysIso,
  formatDateRangeDisplay,
  formatIndonesianShortDate,
  formatRupiah,
  getCalendarMonthRange,
  getJakartaTodayIso,
  getMondayWeekRange,
  getTodayRange,
  isValidIsoDate,
  normalizeWhitespaceAndCase,
} from './domain';
import { getDocumentAdjustmentSummary } from './invoiceAdjustmentDomain';
import type {
  CapitalCostItem,
  CategoryBreakdownItem,
  ChartGranularity,
  CostStatus,
  CostTemplate,
  DashboardPreset,
  DashboardSettings,
  DashboardWidgetConfig,
  EnrichedInvoiceFinancial,
  ExpenseCategory,
  ExpenseScope,
  FinancialDashboardSummary,
  FinancialDataBundle,
  FinancialKpiId,
  FinancialKpiValue,
  FinancialPeriodPreset,
  FinancialSettings,
  FinancialTrendPoint,
  GeneralExpense,
  InvoiceFinancial,
  InvoicePayment,
  NotaryDocument,
  PaymentStatus,
} from './types';

export interface FinancialDateRange {
  preset: FinancialPeriodPreset;
  label: string;
  startDate: string | null; // inclusive YYYY-MM-DD (null for ALL_TIME)
  endDateExclusive: string | null; // exclusive YYYY-MM-DD (null for ALL_TIME)
  endDateInclusive: string | null;
  rangeDisplay: string;
}

export const PERIOD_PRESET_LABELS: Record<FinancialPeriodPreset, string> = {
  TODAY: 'Hari Ini',
  THIS_WEEK: 'Minggu Ini',
  THIS_MONTH: 'Bulan Ini',
  LAST_MONTH: 'Bulan Lalu',
  LAST_3_MONTHS: '3 Bulan Terakhir',
  LAST_6_MONTHS: '6 Bulan Terakhir',
  THIS_YEAR: 'Tahun Ini',
  LAST_YEAR: 'Tahun Lalu',
  ALL_TIME: 'Semua Periode',
  CUSTOM: 'Rentang Tanggal Kustom',
};

export const COST_STATUS_LABELS: Record<CostStatus, string> = {
  BELUM_DICATAT: 'Belum Dicatat',
  SEBAGIAN_DICATAT: 'Sebagian Dicatat',
  LENGKAP: 'Lengkap',
  TANPA_BIAYA_MODAL: 'Tanpa Biaya Modal',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  BELUM_DIBAYAR: 'Belum Dibayar',
  DIBAYAR_SEBAGIAN: 'Dibayar Sebagian',
  LUNAS: 'Lunas',
  LEBIH_BAYAR: 'Lebih Bayar',
};

export const DEFAULT_MODAL_CATEGORIES: Array<{ id: string; name: string; sortOrder: number }> = [
  { id: 'cat_modal_pnbp', name: 'Voucher PNBP', sortOrder: 1 },
  { id: 'cat_modal_tbnri', name: 'Voucher TBNRI', sortOrder: 2 },
  { id: 'cat_modal_npwp', name: 'NPWP', sortOrder: 3 },
  { id: 'cat_modal_nib', name: 'NIB', sortOrder: 4 },
  { id: 'cat_modal_operasional', name: 'Operasional', sortOrder: 5 },
];

export const DEFAULT_UMUM_CATEGORIES: Array<{ id: string; name: string; sortOrder: number }> = [
  { id: 'cat_umum_gaji', name: 'Gaji Karyawan', sortOrder: 1 },
  { id: 'cat_umum_sewa', name: 'Sewa Kantor', sortOrder: 2 },
  { id: 'cat_umum_listrik_air', name: 'Listrik dan Air', sortOrder: 3 },
  { id: 'cat_umum_internet', name: 'Internet', sortOrder: 4 },
  { id: 'cat_umum_atk', name: 'Alat Tulis Kantor', sortOrder: 5 },
  { id: 'cat_umum_transport', name: 'Transportasi', sortOrder: 6 },
  { id: 'cat_umum_konsumsi', name: 'Konsumsi', sortOrder: 7 },
  { id: 'cat_umum_pemeliharaan', name: 'Pemeliharaan Peralatan', sortOrder: 8 },
  { id: 'cat_umum_operasional', name: 'Operasional', sortOrder: 9 },
  { id: 'cat_umum_pajak_adm', name: 'Pajak dan Administrasi', sortOrder: 10 },
  { id: 'cat_umum_lainnya', name: 'Lainnya', sortOrder: 11 },
];

export const DEFAULT_COST_TEMPLATES: Array<{
  id: string;
  name: string;
  description: string;
  items: Array<{ categoryId: string; categoryName: string; defaultAmount: number; note: string }>;
}> = [
  {
    id: 'tpl_pendirian_pt',
    name: 'Pendirian PT',
    description: 'Paket modal standar akta pendirian Perseroan Terbatas, SK, BNRI, NPWP, dan NIB.',
    items: [
      { categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', defaultAmount: 1000000, note: 'Pesan nama & SK AHU PT' },
      { categoryId: 'cat_modal_tbnri', categoryName: 'Voucher TBNRI', defaultAmount: 580000, note: 'Tambahan Berita Negara RI' },
      { categoryId: 'cat_modal_npwp', categoryName: 'NPWP', defaultAmount: 250000, note: 'Pengurusan NPWP Badan' },
      { categoryId: 'cat_modal_nib', categoryName: 'NIB', defaultAmount: 250000, note: 'Pendaftaran OSS RBA' },
      { categoryId: 'cat_modal_operasional', categoryName: 'Operasional', defaultAmount: 300000, note: 'Kurir, materai & pemberkasan' },
    ],
  },
  {
    id: 'tpl_pendirian_cv',
    name: 'Pendirian CV',
    description: 'Paket modal akta pendirian CV, SK SABU, NPWP, dan NIB.',
    items: [
      { categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', defaultAmount: 350000, note: 'Pendaftaran CV AHU' },
      { categoryId: 'cat_modal_npwp', categoryName: 'NPWP', defaultAmount: 200000, note: 'Pengurusan NPWP CV' },
      { categoryId: 'cat_modal_nib', categoryName: 'NIB', defaultAmount: 200000, note: 'Pendaftaran OSS' },
      { categoryId: 'cat_modal_operasional', categoryName: 'Operasional', defaultAmount: 200000, note: 'Administrasi & materai' },
    ],
  },
  {
    id: 'tpl_perubahan_akta',
    name: 'Perubahan Akta',
    description: 'Biaya modal PNBP perubahan anggaran dasar / direksi dan operasional.',
    items: [
      { categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', defaultAmount: 1000000, note: 'PNBP Perubahan AHU' },
      { categoryId: 'cat_modal_tbnri', categoryName: 'Voucher TBNRI', defaultAmount: 500000, note: 'Pengumuman TBNRI' },
      { categoryId: 'cat_modal_operasional', categoryName: 'Operasional', defaultAmount: 250000, note: 'Pemberkasan & kirim dokumen' },
    ],
  },
  {
    id: 'tpl_pengurusan_nib',
    name: 'Pengurusan NIB',
    description: 'Pengurusan NIB OSS RBA dan administrasi pendukung.',
    items: [
      { categoryId: 'cat_modal_nib', categoryName: 'NIB', defaultAmount: 250000, note: 'Penerbitan NIB & KBLI' },
      { categoryId: 'cat_modal_operasional', categoryName: 'Operasional', defaultAmount: 150000, note: 'Operasional pengurusan' },
    ],
  },
  {
    id: 'tpl_pengurusan_npwp',
    name: 'Pengurusan NPWP',
    description: 'Pendaftaran atau pembaruan NPWP badan / perorangan.',
    items: [
      { categoryId: 'cat_modal_npwp', categoryName: 'NPWP', defaultAmount: 250000, note: 'Registrasi Coretax / KPP' },
      { categoryId: 'cat_modal_operasional', categoryName: 'Operasional', defaultAmount: 100000, note: 'Administrasi' },
    ],
  },
  {
    id: 'tpl_legalitas_perusahaan',
    name: 'Legalitas Perusahaan',
    description: 'Paket modal gabungan perizinan dan legalitas usaha lengkap.',
    items: [
      { categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', defaultAmount: 750000, note: 'PNBP AHU' },
      { categoryId: 'cat_modal_npwp', categoryName: 'NPWP', defaultAmount: 250000, note: 'NPWP Perusahaan' },
      { categoryId: 'cat_modal_nib', categoryName: 'NIB', defaultAmount: 300000, note: 'NIB & Izin Dasar' },
      { categoryId: 'cat_modal_operasional', categoryName: 'Operasional', defaultAmount: 350000, note: 'Operasional lapangan' },
    ],
  },
];

export const ALL_KPI_DEFINITIONS: Array<{
  id: FinancialKpiId;
  label: string;
  description: string;
}> = [
  { id: 'total_omzet', label: 'Total Omzet', description: 'Total tagihan Invoice berstatus Final' },
  { id: 'total_modal', label: 'Total Biaya Modal', description: 'Biaya modal terkait Invoice Final' },
  { id: 'total_operasional', label: 'Total Pengeluaran Operasional', description: 'Pengeluaran umum kantor aktif' },
  { id: 'total_pengeluaran', label: 'Total Pengeluaran', description: 'Biaya Modal + Pengeluaran Operasional' },
  { id: 'keuntungan_kotor', label: 'Keuntungan Kotor', description: 'Total Omzet − Total Biaya Modal' },
  { id: 'keuntungan_bersih', label: 'Keuntungan Bersih', description: 'Laba berdasarkan biaya tercatat (sebelum pajak)' },
  { id: 'profit_margin', label: 'Profit Margin', description: '(Keuntungan Bersih ÷ Total Omzet) × 100%' },
  { id: 'total_invoice_terbit', label: 'Total Invoice Terbit', description: 'Jumlah Invoice berstatus Final' },
  { id: 'rata_nilai_invoice', label: 'Rata-rata Nilai Invoice', description: 'Total Omzet ÷ Jumlah Invoice Final' },
  { id: 'rata_keuntungan_invoice', label: 'Rata-rata Keuntungan Invoice', description: 'Keuntungan Kotor ÷ Jumlah Invoice Final' },
  { id: 'total_dibayar', label: 'Total Pembayaran Diterima', description: 'Pembayaran tercatat atas Invoice Final' },
  { id: 'total_piutang', label: 'Total Piutang', description: 'Sisa tagihan Invoice yang belum lunas' },
  { id: 'invoice_belum_lunas', label: 'Jumlah Invoice Belum Lunas', description: 'Invoice Final berstatus Belum/Sebagian Dibayar' },
];

export const DEFAULT_FINANCIAL_SETTINGS: FinancialSettings = {
  targetsEnabled: false,
  monthlyRevenueTarget: 50000000,
  monthlyProfitTarget: 35000000,
  profitMarginTargetPercent: 70,
  updatedAt: new Date(0).toISOString(),
};

export function createDefaultWidgets(): DashboardWidgetConfig[] {
  return [
    {
      id: 'w_trend_financial',
      kind: 'trend_financial',
      title: 'Grafik Tren Keuangan',
      visible: true,
      size: 'large',
      chartType: 'bar',
      order: 1,
    },
    {
      id: 'w_modal_composition',
      kind: 'modal_composition',
      title: 'Komposisi Biaya Modal',
      visible: true,
      size: 'small',
      chartType: 'donut',
      order: 2,
    },
    {
      id: 'w_profit_trend',
      kind: 'profit_trend',
      title: 'Tren Keuntungan Bersih',
      visible: true,
      size: 'medium',
      chartType: 'line',
      order: 3,
    },
    {
      id: 'w_margin_trend',
      kind: 'margin_trend',
      title: 'Tren Profit Margin',
      visible: true,
      size: 'medium',
      chartType: 'line',
      order: 4,
    },
    {
      id: 'w_top_expense_categories',
      kind: 'top_expense_categories',
      title: 'Kategori Pengeluaran Terbesar',
      visible: true,
      size: 'medium',
      chartType: 'horizontal_bar',
      order: 5,
    },
    {
      id: 'w_top_profitable_invoices',
      kind: 'top_profitable_invoices',
      title: 'Invoice Paling Menguntungkan',
      visible: true,
      size: 'medium',
      chartType: 'list',
      order: 6,
    },
    {
      id: 'w_loss_invoices',
      kind: 'loss_invoices',
      title: 'Invoice Merugi',
      visible: true,
      size: 'medium',
      chartType: 'list',
      order: 7,
    },
    {
      id: 'w_payment_summary',
      kind: 'payment_summary',
      title: 'Ringkasan Pembayaran & Piutang',
      visible: true,
      size: 'medium',
      chartType: 'card',
      order: 8,
    },
    {
      id: 'w_target_progress',
      kind: 'target_progress',
      title: 'Progres Target Bulanan',
      visible: false,
      size: 'full',
      chartType: 'card',
      order: 9,
    },
  ];
}

export function buildPresetDashboardSettings(
  preset: DashboardPreset,
  existing?: DashboardSettings | null,
): DashboardSettings {
  const baseWidgets = createDefaultWidgets();
  const baseKpis: FinancialKpiId[] = [
    'total_omzet',
    'total_modal',
    'total_operasional',
    'total_pengeluaran',
    'keuntungan_kotor',
    'keuntungan_bersih',
    'profit_margin',
    'total_invoice_terbit',
    'rata_nilai_invoice',
    'rata_keuntungan_invoice',
    'total_dibayar',
    'total_piutang',
    'invoice_belum_lunas',
  ];

  if (preset === 'PENGELUARAN') {
    const visibleKinds = new Set([
      'modal_composition',
      'top_expense_categories',
      'trend_financial',
      'loss_invoices',
      'payment_summary',
    ]);
    return {
      preset: 'PENGELUARAN',
      defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
      visibleKpis: [
        'total_modal',
        'total_operasional',
        'total_pengeluaran',
        'total_omzet',
        'keuntungan_bersih',
        'profit_margin',
        'total_piutang',
      ],
      widgets: baseWidgets.map((w, idx) => ({
        ...w,
        visible: visibleKinds.has(w.kind),
        order:
          w.kind === 'modal_composition'
            ? 1
            : w.kind === 'top_expense_categories'
              ? 2
              : idx + 3,
      })),
      updatedAt: new Date().toISOString(),
    };
  }

  if (preset === 'PROFITABILITAS') {
    const visibleKinds = new Set([
      'profit_trend',
      'margin_trend',
      'top_profitable_invoices',
      'loss_invoices',
      'trend_financial',
      'target_progress',
    ]);
    return {
      preset: 'PROFITABILITAS',
      defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
      visibleKpis: [
        'total_omzet',
        'keuntungan_kotor',
        'keuntungan_bersih',
        'profit_margin',
        'rata_nilai_invoice',
        'rata_keuntungan_invoice',
        'total_invoice_terbit',
      ],
      widgets: baseWidgets.map((w) => ({
        ...w,
        visible: visibleKinds.has(w.kind),
      })),
      updatedAt: new Date().toISOString(),
    };
  }

  if (preset === 'CUSTOM' && existing) {
    return {
      ...existing,
      preset: 'CUSTOM',
      updatedAt: new Date().toISOString(),
    };
  }

  // RINGKASAN default
  return {
    preset: 'RINGKASAN',
    defaultPeriod: existing?.defaultPeriod || 'THIS_MONTH',
    visibleKpis: baseKpis,
    widgets: baseWidgets,
    updatedAt: new Date().toISOString(),
  };
}

export function getDefaultDashboardSettings(): DashboardSettings {
  return buildPresetDashboardSettings('RINGKASAN');
}

// ============================================================================
// DATE & WIB PERIOD RANGE CALCULATIONS
// ============================================================================

function shiftYearMonth(year: number, month: number, deltaMonths: number): { year: number; month: number } {
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

function toYearMonthStr(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function getFinancialPeriodRange(
  preset: FinancialPeriodPreset,
  options?: {
    jakartaTodayIso?: string;
    customStart?: string;
    customEnd?: string;
  },
): FinancialDateRange {
  const todayIso = options?.jakartaTodayIso || getJakartaTodayIso();
  const [ty, tm] = todayIso.split('-').map(Number);

  switch (preset) {
    case 'TODAY': {
      const r = getTodayRange(todayIso);
      return { preset, label: PERIOD_PRESET_LABELS.TODAY, ...r };
    }
    case 'THIS_WEEK': {
      const r = getMondayWeekRange(todayIso);
      return { preset, label: PERIOD_PRESET_LABELS.THIS_WEEK, ...r };
    }
    case 'THIS_MONTH': {
      const ym = toYearMonthStr(ty, tm);
      const r = getCalendarMonthRange(ym);
      return { preset, label: PERIOD_PRESET_LABELS.THIS_MONTH, ...r };
    }
    case 'LAST_MONTH': {
      const prev = shiftYearMonth(ty, tm, -1);
      const r = getCalendarMonthRange(toYearMonthStr(prev.year, prev.month));
      return { preset, label: PERIOD_PRESET_LABELS.LAST_MONTH, ...r };
    }
    case 'LAST_3_MONTHS': {
      const startYm = shiftYearMonth(ty, tm, -2);
      const startRange = getCalendarMonthRange(toYearMonthStr(startYm.year, startYm.month));
      const endRange = getCalendarMonthRange(toYearMonthStr(ty, tm));
      return {
        preset,
        label: PERIOD_PRESET_LABELS.LAST_3_MONTHS,
        startDate: startRange.startDate,
        endDateExclusive: endRange.endDateExclusive,
        endDateInclusive: endRange.endDateInclusive,
        rangeDisplay: formatDateRangeDisplay(startRange.startDate, endRange.endDateInclusive),
      };
    }
    case 'LAST_6_MONTHS': {
      const startYm = shiftYearMonth(ty, tm, -5);
      const startRange = getCalendarMonthRange(toYearMonthStr(startYm.year, startYm.month));
      const endRange = getCalendarMonthRange(toYearMonthStr(ty, tm));
      return {
        preset,
        label: PERIOD_PRESET_LABELS.LAST_6_MONTHS,
        startDate: startRange.startDate,
        endDateExclusive: endRange.endDateExclusive,
        endDateInclusive: endRange.endDateInclusive,
        rangeDisplay: formatDateRangeDisplay(startRange.startDate, endRange.endDateInclusive),
      };
    }
    case 'THIS_YEAR': {
      const startDate = `${String(ty).padStart(4, '0')}-01-01`;
      const endDateExclusive = `${String(ty + 1).padStart(4, '0')}-01-01`;
      const endDateInclusive = `${String(ty).padStart(4, '0')}-12-31`;
      return {
        preset,
        label: PERIOD_PRESET_LABELS.THIS_YEAR,
        startDate,
        endDateExclusive,
        endDateInclusive,
        rangeDisplay: formatDateRangeDisplay(startDate, endDateInclusive),
      };
    }
    case 'LAST_YEAR': {
      const ly = ty - 1;
      const startDate = `${String(ly).padStart(4, '0')}-01-01`;
      const endDateExclusive = `${String(ty).padStart(4, '0')}-01-01`;
      const endDateInclusive = `${String(ly).padStart(4, '0')}-12-31`;
      return {
        preset,
        label: PERIOD_PRESET_LABELS.LAST_YEAR,
        startDate,
        endDateExclusive,
        endDateInclusive,
        rangeDisplay: formatDateRangeDisplay(startDate, endDateInclusive),
      };
    }
    case 'ALL_TIME': {
      return {
        preset,
        label: PERIOD_PRESET_LABELS.ALL_TIME,
        startDate: null,
        endDateExclusive: null,
        endDateInclusive: null,
        rangeDisplay: 'Semua Periode',
      };
    }
    case 'CUSTOM': {
      const s = isValidIsoDate(options?.customStart || '') ? options!.customStart! : todayIso;
      const eRaw = isValidIsoDate(options?.customEnd || '') ? options!.customEnd! : s;
      const startDate = s <= eRaw ? s : eRaw;
      const endDateInclusive = s <= eRaw ? eRaw : s;
      const endDateExclusive = addDaysIso(endDateInclusive, 1);
      return {
        preset,
        label: PERIOD_PRESET_LABELS.CUSTOM,
        startDate,
        endDateExclusive,
        endDateInclusive,
        rangeDisplay: formatDateRangeDisplay(startDate, endDateInclusive),
      };
    }
  }
}

export function getPreviousFinancialRange(
  current: FinancialDateRange,
): FinancialDateRange | null {
  if (!current.startDate || !current.endDateExclusive || !current.endDateInclusive) {
    return null;
  }

  const [sy, sm] = current.startDate.split('-').map(Number);

  if (current.preset === 'TODAY') {
    const prevIso = addDaysIso(current.startDate, -1);
    const r = getTodayRange(prevIso);
    return { preset: 'CUSTOM', label: 'Kemarin', ...r };
  }
  if (current.preset === 'THIS_WEEK') {
    const prevMonday = addDaysIso(current.startDate, -7);
    const r = getMondayWeekRange(prevMonday);
    return { preset: 'CUSTOM', label: 'Minggu Sebelumnya', ...r };
  }
  if (current.preset === 'THIS_MONTH' || current.preset === 'LAST_MONTH') {
    const prevYm = shiftYearMonth(sy, sm, -1);
    const r = getCalendarMonthRange(toYearMonthStr(prevYm.year, prevYm.month));
    return { preset: 'CUSTOM', label: 'Bulan Sebelumnya', ...r };
  }
  if (current.preset === 'LAST_3_MONTHS') {
    const prevStart = shiftYearMonth(sy, sm, -3);
    const prevEnd = shiftYearMonth(sy, sm, -1);
    const sr = getCalendarMonthRange(toYearMonthStr(prevStart.year, prevStart.month));
    const er = getCalendarMonthRange(toYearMonthStr(prevEnd.year, prevEnd.month));
    return {
      preset: 'CUSTOM',
      label: '3 Bulan Sebelumnya',
      startDate: sr.startDate,
      endDateExclusive: er.endDateExclusive,
      endDateInclusive: er.endDateInclusive,
      rangeDisplay: formatDateRangeDisplay(sr.startDate, er.endDateInclusive),
    };
  }
  if (current.preset === 'LAST_6_MONTHS') {
    const prevStart = shiftYearMonth(sy, sm, -6);
    const prevEnd = shiftYearMonth(sy, sm, -1);
    const sr = getCalendarMonthRange(toYearMonthStr(prevStart.year, prevStart.month));
    const er = getCalendarMonthRange(toYearMonthStr(prevEnd.year, prevEnd.month));
    return {
      preset: 'CUSTOM',
      label: '6 Bulan Sebelumnya',
      startDate: sr.startDate,
      endDateExclusive: er.endDateExclusive,
      endDateInclusive: er.endDateInclusive,
      rangeDisplay: formatDateRangeDisplay(sr.startDate, er.endDateInclusive),
    };
  }
  if (current.preset === 'THIS_YEAR' || current.preset === 'LAST_YEAR') {
    const py = sy - 1;
    const startDate = `${String(py).padStart(4, '0')}-01-01`;
    const endDateExclusive = `${String(sy).padStart(4, '0')}-01-01`;
    const endDateInclusive = `${String(py).padStart(4, '0')}-12-31`;
    return {
      preset: 'CUSTOM',
      label: `Tahun ${py}`,
      startDate,
      endDateExclusive,
      endDateInclusive,
      rangeDisplay: formatDateRangeDisplay(startDate, endDateInclusive),
    };
  }

  // CUSTOM: compare same day count immediately preceding
  const [ey, em, ed] = current.endDateExclusive.split('-').map(Number);
  const [by, bm, bd] = current.startDate.split('-').map(Number);
  const spanDays = Math.max(
    1,
    Math.round(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(by, bm - 1, bd)) / (24 * 60 * 60 * 1000),
    ),
  );
  const prevStart = addDaysIso(current.startDate, -spanDays);
  const prevEndExcl = current.startDate;
  const prevEndIncl = addDaysIso(prevEndExcl, -1);
  return {
    preset: 'CUSTOM',
    label: 'Periode Sebelumnya',
    startDate: prevStart,
    endDateExclusive: prevEndExcl,
    endDateInclusive: prevEndIncl,
    rangeDisplay: formatDateRangeDisplay(prevStart, prevEndIncl),
  };
}

export function isDateInRange(dateIso: string, range: FinancialDateRange): boolean {
  if (!range.startDate || !range.endDateExclusive) return true;
  return dateIso >= range.startDate && dateIso < range.endDateExclusive;
}

// ============================================================================
// CORE CALCULATIONS: PROFIT, MARGIN, PAYMENTS, LEGACY SYNTHESIS
// ============================================================================

export function calculateCostItemsTotal(items: CapitalCostItem[]): number {
  let total = 0;
  for (const item of items) {
    const amt = Number.isSafeInteger(item.amount) && item.amount >= 0 ? item.amount : 0;
    total += amt;
  }
  return total;
}

export function calculateInvoiceProfitMetrics(revenue: number, modalCost: number): {
  profit: number;
  marginPercent: number | null;
  marginFormatted: string;
  isLoss: boolean;
} {
  const safeRev = Number.isFinite(revenue) ? Math.trunc(revenue) : 0;
  const safeCost = Number.isFinite(modalCost) ? Math.trunc(modalCost) : 0;
  const profit = safeRev - safeCost;
  const marginPercent = safeRev > 0 ? (profit / safeRev) * 100 : null;
  const marginFormatted =
    marginPercent === null ? '—' : `${formatIndonesianPercent(marginPercent)}%`;
  return {
    profit,
    marginPercent,
    marginFormatted,
    isLoss: profit < 0,
  };
}

export function formatIndonesianPercent(value: number, fractionDigits = 1): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Number(value.toFixed(fractionDigits));
  return rounded.toString().replace('.', ',');
}

export function computePaymentStatus(
  revenueAmount: number,
  paidAmount: number,
): { status: PaymentStatus; remainingReceivable: number } {
  const rev = Math.max(0, Math.trunc(revenueAmount));
  const paid = Math.max(0, Math.trunc(paidAmount));
  if (paid === 0) {
    return { status: 'BELUM_DIBAYAR', remainingReceivable: rev };
  }
  if (paid < rev) {
    return { status: 'DIBAYAR_SEBAGIAN', remainingReceivable: rev - paid };
  }
  if (paid === rev) {
    return { status: 'LUNAS', remainingReceivable: 0 };
  }
  return { status: 'LEBIH_BAYAR', remainingReceivable: 0 };
}

export function synthesizeFinancialForDocument(
  doc: NotaryDocument,
  existing?: InvoiceFinancial | null,
): InvoiceFinancial {
  if (existing) {
    return {
      ...existing,
      letterNumber: doc.letterNumber || existing.letterNumber,
      clientName: doc.clientName || existing.clientName,
      subject: doc.subject || existing.subject,
      documentDate: doc.documentDate || existing.documentDate,
      documentStatus: doc.status,
      revenueAmount: doc.totalAmount,
      isLegacyMissing: false,
    };
  }
  return {
    invoiceId: doc.id,
    letterNumber: doc.letterNumber,
    clientName: doc.clientName,
    subject: doc.subject,
    documentDate: doc.documentDate,
    documentStatus: doc.status,
    revenueAmount: doc.totalAmount,
    costItems: [],
    totalCostAmount: 0,
    costStatus: 'BELUM_DICATAT',
    internalNote: '',
    version: 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    isLegacyMissing: true,
  };
}

export function buildEnrichedFinalInvoices(
  documents: NotaryDocument[],
  invoiceFinancials: InvoiceFinancial[],
  payments: InvoicePayment[],
): EnrichedInvoiceFinancial[] {
  const finById = new Map(invoiceFinancials.map((f) => [f.invoiceId, f]));
  const paymentsByInvoiceId = new Map<string, InvoicePayment[]>();

  for (const p of payments) {
    if (p.status !== 'AKTIF') continue;
    const list = paymentsByInvoiceId.get(p.invoiceId) || [];
    list.push(p);
    paymentsByInvoiceId.set(p.invoiceId, list);
  }

  return documents
    .filter((d) => d.type === 'INVOICE' && d.status === 'FINAL')
    .map((doc) => {
      const financial = synthesizeFinancialForDocument(doc, finById.get(doc.id));
      const { profit, marginPercent, isLoss } = calculateInvoiceProfitMetrics(
        doc.totalAmount,
        financial.totalCostAmount,
      );
      const isEstimatedProfit =
        financial.costStatus === 'BELUM_DICATAT' || financial.costStatus === 'SEBAGIAN_DICATAT';
      const invPayments = (paymentsByInvoiceId.get(doc.id) || []).sort((a, b) =>
        b.paymentDate.localeCompare(a.paymentDate),
      );
      const paidAmount = invPayments.reduce((sum, p) => sum + p.amount, 0);
      const adjustmentSummary = getDocumentAdjustmentSummary(doc);
      const { status: paymentStatus, remainingReceivable } = computePaymentStatus(
        doc.totalAmount,
        paidAmount,
      );

      return {
        document: doc,
        financial,
        adjustmentSummary,
        profit,
        marginPercent,
        isEstimatedProfit,
        isLoss,
        paidAmount,
        remainingReceivable,
        paymentStatus,
        payments: invPayments,
      };
    })
    .sort((a, b) => {
      const d = b.document.documentDate.localeCompare(a.document.documentDate);
      if (d !== 0) return d;
      return b.document.updatedAt.localeCompare(a.document.updatedAt);
    });
}

// ============================================================================
// AGGREGATIONS, KPI DELTAS, CHARTS & BREAKDOWNS
// ============================================================================

function computeNumericDelta(
  current: number | null,
  previous: number | null,
): {
  deltaPercent: number | null;
  deltaDirection: 'up' | 'down' | 'flat';
} {
  if (current === null || previous === null) {
    return { deltaPercent: null, deltaDirection: 'flat' };
  }
  if (previous === 0) {
    if (current === 0) return { deltaPercent: 0, deltaDirection: 'flat' };
    return { deltaPercent: null, deltaDirection: current > 0 ? 'up' : 'down' };
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.abs(pct) < 0.05) {
    return { deltaPercent: 0, deltaDirection: 'flat' };
  }
  return {
    deltaPercent: pct,
    deltaDirection: pct > 0 ? 'up' : 'down',
  };
}

function aggregateMetricsForSlice(
  invoices: EnrichedInvoiceFinancial[],
  expenses: GeneralExpense[],
) {
  let totalRevenue = 0;
  let totalServiceSubtotal = 0;
  let totalDiscountAmount = 0;
  let totalNetServiceAmount = 0;
  let totalGrossUpAmount = 0;
  let totalAdditionalChargesBilled = 0;
  let adjustedInvoiceCount = 0;
  let totalModalCost = 0;
  let totalPaidReceived = 0;
  let totalReceivables = 0;
  let unpaidInvoiceCount = 0;
  let incompleteCostInvoiceCount = 0;

  for (const inv of invoices) {
    totalRevenue += inv.document.totalAmount;
    const adj = inv.adjustmentSummary;
    totalServiceSubtotal += adj.subtotal;
    totalDiscountAmount += adj.discountAmount;
    totalNetServiceAmount += adj.netServiceAmount;
    totalGrossUpAmount += adj.grossUpAmount;
    totalAdditionalChargesBilled += adj.additionalChargesTotal;
    if (adj.discountAmount > 0 || adj.grossUpAmount > 0 || adj.additionalChargesTotal !== 0) {
      adjustedInvoiceCount += 1;
    }
    totalModalCost += inv.financial.totalCostAmount;
    totalPaidReceived += inv.paidAmount;
    totalReceivables += inv.remainingReceivable;
    if (inv.paymentStatus === 'BELUM_DIBAYAR' || inv.paymentStatus === 'DIBAYAR_SEBAGIAN') {
      unpaidInvoiceCount += 1;
    }
    if (inv.isEstimatedProfit) {
      incompleteCostInvoiceCount += 1;
    }
  }

  let totalGeneralExpense = 0;
  for (const exp of expenses) {
    if (exp.status === 'AKTIF') {
      totalGeneralExpense += exp.amount;
    }
  }

  const finalInvoiceCount = invoices.length;
  const totalAllExpenses = totalModalCost + totalGeneralExpense;
  const grossProfit = totalRevenue - totalModalCost;
  const netProfit = totalRevenue - totalModalCost - totalGeneralExpense;
  const profitMarginPercent = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : null;
  const averageInvoiceValue =
    finalInvoiceCount > 0 ? Math.round(totalRevenue / finalInvoiceCount) : 0;
  const averageInvoiceProfit =
    finalInvoiceCount > 0 ? Math.round(grossProfit / finalInvoiceCount) : 0;

  return {
    finalInvoiceCount,
    totalRevenue,
    totalServiceSubtotal,
    totalDiscountAmount,
    totalNetServiceAmount,
    totalGrossUpAmount,
    totalAdditionalChargesBilled,
    adjustedInvoiceCount,
    totalModalCost,
    totalGeneralExpense,
    totalAllExpenses,
    grossProfit,
    netProfit,
    profitMarginPercent,
    averageInvoiceValue,
    averageInvoiceProfit,
    totalPaidReceived,
    totalReceivables,
    unpaidInvoiceCount,
    incompleteCostInvoiceCount,
  };
}

export function buildCategoryBreakdowns(
  invoices: EnrichedInvoiceFinancial[],
  expenses: GeneralExpense[],
): {
  modalBreakdown: CategoryBreakdownItem[];
  combinedExpenseBreakdown: CategoryBreakdownItem[];
} {
  const modalMap = new Map<string, { categoryId: string; categoryName: string; amount: number }>();
  const combinedMap = new Map<string, { categoryId: string; categoryName: string; amount: number; scope: 'MODAL' | 'UMUM' | 'GABUNGAN' }>();

  let modalGrand = 0;
  let combinedGrand = 0;

  for (const inv of invoices) {
    for (const item of inv.financial.costItems) {
      if (item.amount <= 0) continue;
      modalGrand += item.amount;
      combinedGrand += item.amount;

      const modalKey = normalizeWhitespaceAndCase(item.categoryName);
      const curM = modalMap.get(modalKey);
      if (curM) {
        curM.amount += item.amount;
      } else {
        modalMap.set(modalKey, {
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          amount: item.amount,
        });
      }

      const curC = combinedMap.get(modalKey);
      if (curC) {
        curC.amount += item.amount;
        if (curC.scope === 'UMUM') curC.scope = 'GABUNGAN';
      } else {
        combinedMap.set(modalKey, {
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          amount: item.amount,
          scope: 'MODAL',
        });
      }
    }
  }

  for (const exp of expenses) {
    if (exp.status !== 'AKTIF' || exp.amount <= 0) continue;
    combinedGrand += exp.amount;
    const key = normalizeWhitespaceAndCase(exp.categoryName);
    const curC = combinedMap.get(key);
    if (curC) {
      curC.amount += exp.amount;
      if (curC.scope === 'MODAL') curC.scope = 'GABUNGAN';
    } else {
      combinedMap.set(key, {
        categoryId: exp.categoryId,
        categoryName: exp.categoryName,
        amount: exp.amount,
        scope: 'UMUM',
      });
    }
  }

  const modalBreakdown: CategoryBreakdownItem[] = Array.from(modalMap.values())
    .sort((a, b) => b.amount - a.amount)
    .map((m) => ({
      categoryId: m.categoryId,
      categoryName: m.categoryName,
      amount: m.amount,
      percentage: modalGrand > 0 ? (m.amount / modalGrand) * 100 : 0,
      scope: 'MODAL',
    }));

  const combinedExpenseBreakdown: CategoryBreakdownItem[] = Array.from(combinedMap.values())
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({
      categoryId: c.categoryId,
      categoryName: c.categoryName,
      amount: c.amount,
      percentage: combinedGrand > 0 ? (c.amount / combinedGrand) * 100 : 0,
      scope: c.scope,
    }));

  return { modalBreakdown, combinedExpenseBreakdown };
}

export function calculateFinancialDashboardSummary(
  bundle: Pick<FinancialDataBundle, 'documents' | 'invoiceFinancials' | 'generalExpenses' | 'payments'>,
  range: FinancialDateRange,
): FinancialDashboardSummary {
  const allFinalInvoices = buildEnrichedFinalInvoices(
    bundle.documents,
    bundle.invoiceFinancials,
    bundle.payments,
  );
  const activeExpenses = bundle.generalExpenses.filter((e) => e.status === 'AKTIF');

  const periodInvoices = allFinalInvoices.filter((inv) =>
    isDateInRange(inv.document.documentDate, range),
  );
  const periodExpenses = activeExpenses.filter((exp) =>
    isDateInRange(exp.expenseDate, range),
  );

  const cur = aggregateMetricsForSlice(periodInvoices, periodExpenses);

  const prevRange = getPreviousFinancialRange(range);
  const prev = prevRange
    ? aggregateMetricsForSlice(
        allFinalInvoices.filter((inv) => isDateInRange(inv.document.documentDate, prevRange)),
        activeExpenses.filter((exp) => isDateInRange(exp.expenseDate, prevRange)),
      )
    : null;

  const makeKpi = (
    id: FinancialKpiId,
    label: string,
    value: number | null,
    formattedValue: string,
    previousValue: number | null,
    favorableDirection: 'up' | 'down' | 'neutral',
    subtitle?: string,
  ): FinancialKpiValue => {
    const delta = computeNumericDelta(value, previousValue);
    return {
      id,
      label,
      value,
      formattedValue,
      subtitle,
      previousValue,
      deltaPercent: delta.deltaPercent,
      deltaDirection: delta.deltaDirection,
      favorableDirection,
    };
  };

  const kpis: Record<FinancialKpiId, FinancialKpiValue> = {
    total_omzet: makeKpi(
      'total_omzet',
      'Total Omzet',
      cur.totalRevenue,
      formatRupiah(cur.totalRevenue),
      prev ? prev.totalRevenue : null,
      'up',
      `${cur.finalInvoiceCount} Invoice Final`,
    ),
    total_modal: makeKpi(
      'total_modal',
      'Total Biaya Modal',
      cur.totalModalCost,
      formatRupiah(cur.totalModalCost),
      prev ? prev.totalModalCost : null,
      'down',
      'Terkait Invoice Final',
    ),
    total_operasional: makeKpi(
      'total_operasional',
      'Total Pengeluaran Operasional',
      cur.totalGeneralExpense,
      formatRupiah(cur.totalGeneralExpense),
      prev ? prev.totalGeneralExpense : null,
      'down',
      `${periodExpenses.length} transaksi aktif`,
    ),
    total_pengeluaran: makeKpi(
      'total_pengeluaran',
      'Total Pengeluaran',
      cur.totalAllExpenses,
      formatRupiah(cur.totalAllExpenses),
      prev ? prev.totalAllExpenses : null,
      'down',
      'Modal + Operasional',
    ),
    keuntungan_kotor: makeKpi(
      'keuntungan_kotor',
      'Keuntungan Kotor',
      cur.grossProfit,
      formatRupiah(cur.grossProfit),
      prev ? prev.grossProfit : null,
      'up',
      'Omzet − Biaya Modal',
    ),
    keuntungan_bersih: makeKpi(
      'keuntungan_bersih',
      'Keuntungan Bersih',
      cur.netProfit,
      formatRupiah(cur.netProfit),
      prev ? prev.netProfit : null,
      'up',
      'Berdasarkan biaya tercatat (sebelum pajak)',
    ),
    profit_margin: makeKpi(
      'profit_margin',
      'Profit Margin',
      cur.profitMarginPercent,
      cur.profitMarginPercent === null
        ? '—'
        : `${formatIndonesianPercent(cur.profitMarginPercent)}%`,
      prev ? prev.profitMarginPercent : null,
      'up',
      'Rasio keuntungan bersih terhadap omzet',
    ),
    total_invoice_terbit: makeKpi(
      'total_invoice_terbit',
      'Total Invoice Terbit',
      cur.finalInvoiceCount,
      `${cur.finalInvoiceCount}`,
      prev ? prev.finalInvoiceCount : null,
      'up',
      'Hanya Invoice Final',
    ),
    rata_nilai_invoice: makeKpi(
      'rata_nilai_invoice',
      'Rata-rata Nilai Invoice',
      cur.averageInvoiceValue,
      formatRupiah(cur.averageInvoiceValue),
      prev ? prev.averageInvoiceValue : null,
      'up',
      'Omzet ÷ Invoice Final',
    ),
    rata_keuntungan_invoice: makeKpi(
      'rata_keuntungan_invoice',
      'Rata-rata Keuntungan Invoice',
      cur.averageInvoiceProfit,
      formatRupiah(cur.averageInvoiceProfit),
      prev ? prev.averageInvoiceProfit : null,
      'up',
      'Keuntungan kotor per Invoice',
    ),
    total_dibayar: makeKpi(
      'total_dibayar',
      'Total Pembayaran Diterima',
      cur.totalPaidReceived,
      formatRupiah(cur.totalPaidReceived),
      prev ? prev.totalPaidReceived : null,
      'up',
      'Akumulasi pembayaran tercatat',
    ),
    total_piutang: makeKpi(
      'total_piutang',
      'Total Piutang',
      cur.totalReceivables,
      formatRupiah(cur.totalReceivables),
      prev ? prev.totalReceivables : null,
      'down',
      'Sisa tagihan Invoice belum lunas',
    ),
    invoice_belum_lunas: makeKpi(
      'invoice_belum_lunas',
      'Invoice Belum Lunas',
      cur.unpaidInvoiceCount,
      `${cur.unpaidInvoiceCount}`,
      prev ? prev.unpaidInvoiceCount : null,
      'down',
      'Status Belum / Sebagian Dibayar',
    ),
  };

  const { modalBreakdown, combinedExpenseBreakdown } = buildCategoryBreakdowns(
    periodInvoices,
    periodExpenses,
  );

  const topProfitableInvoices = [...periodInvoices]
    .filter((inv) => inv.profit > 0)
    .sort((a, b) => b.profit - a.profit)
    .slice(0, 6);

  const lossInvoices = [...periodInvoices]
    .filter((inv) => inv.isLoss)
    .sort((a, b) => a.profit - b.profit);

  return {
    rangeLabel: range.rangeDisplay,
    startDate: range.startDate,
    endDateInclusive: range.endDateInclusive,
    previousRangeLabel: prevRange ? prevRange.rangeDisplay : null,
    ...cur,
    kpis,
    modalBreakdown,
    combinedExpenseBreakdown,
    topProfitableInvoices,
    lossInvoices,
    periodInvoices,
    periodExpenses,
  };
}

// ============================================================================
// TIME-SERIES BUCKETING (Harian, Mingguan, Bulanan, Tahunan)
// ============================================================================

const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function getBucketKeyAndLabel(dateIso: string, granularity: ChartGranularity): { key: string; label: string } {
  if (granularity === 'daily') {
    return {
      key: dateIso,
      label: formatIndonesianShortDate(dateIso),
    };
  }
  if (granularity === 'weekly') {
    const wk = getMondayWeekRange(dateIso);
    return {
      key: wk.startDate,
      label: `Mgg ${formatIndonesianShortDate(wk.startDate).replace(/ \d{4}$/, '')}`,
    };
  }
  if (granularity === 'yearly') {
    const yr = dateIso.slice(0, 4);
    return { key: yr, label: yr };
  }
  // monthly
  const ym = dateIso.slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  return {
    key: ym,
    label: `${MONTHS_SHORT_ID[(m || 1) - 1]} ${String(y).slice(-2)}`,
  };
}

export function buildFinancialTrendSeries(
  periodInvoices: EnrichedInvoiceFinancial[],
  periodExpenses: GeneralExpense[],
  granularity: ChartGranularity,
  range?: FinancialDateRange,
): FinancialTrendPoint[] {
  const map = new Map<
    string,
    { key: string; label: string; revenue: number; modalCost: number; generalExpense: number; invoiceCount: number }
  >();

  // Pre-seed buckets cleanly for short ranges so charts are smooth
  if (range?.startDate && range.endDateInclusive) {
    if (granularity === 'daily') {
      const [sy, sm, sd] = range.startDate.split('-').map(Number);
      const [ey, em, ed] = range.endDateInclusive.split('-').map(Number);
      const span = Math.round(
        (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (24 * 60 * 60 * 1000),
      );
      if (span <= 31) {
        for (let i = 0; i <= span; i++) {
          const d = addDaysIso(range.startDate, i);
          const b = getBucketKeyAndLabel(d, 'daily');
          if (!map.has(b.key)) {
            map.set(b.key, {
              key: b.key,
              label: b.label,
              revenue: 0,
              modalCost: 0,
              generalExpense: 0,
              invoiceCount: 0,
            });
          }
        }
      }
    } else if (granularity === 'monthly') {
      let curYm = range.startDate.slice(0, 7);
      const endYm = range.endDateInclusive.slice(0, 7);
      let guard = 0;
      while (curYm <= endYm && guard < 24) {
        const b = getBucketKeyAndLabel(`${curYm}-01`, 'monthly');
        if (!map.has(b.key)) {
          map.set(b.key, {
            key: b.key,
            label: b.label,
            revenue: 0,
            modalCost: 0,
            generalExpense: 0,
            invoiceCount: 0,
          });
        }
        const [y, m] = curYm.split('-').map(Number);
        const nxt = shiftYearMonth(y, m, 1);
        curYm = toYearMonthStr(nxt.year, nxt.month);
        guard += 1;
      }
    }
  }

  for (const inv of periodInvoices) {
    const b = getBucketKeyAndLabel(inv.document.documentDate, granularity);
    const existing = map.get(b.key) || {
      key: b.key,
      label: b.label,
      revenue: 0,
      modalCost: 0,
      generalExpense: 0,
      invoiceCount: 0,
    };
    existing.revenue += inv.document.totalAmount;
    existing.modalCost += inv.financial.totalCostAmount;
    existing.invoiceCount += 1;
    map.set(b.key, existing);
  }

  for (const exp of periodExpenses) {
    if (exp.status !== 'AKTIF') continue;
    const b = getBucketKeyAndLabel(exp.expenseDate, granularity);
    const existing = map.get(b.key) || {
      key: b.key,
      label: b.label,
      revenue: 0,
      modalCost: 0,
      generalExpense: 0,
      invoiceCount: 0,
    };
    existing.generalExpense += exp.amount;
    map.set(b.key, existing);
  }

  return Array.from(map.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((pt) => {
      const netProfit = pt.revenue - pt.modalCost - pt.generalExpense;
      const marginPercent = pt.revenue > 0 ? (netProfit / pt.revenue) * 100 : null;
      return {
        ...pt,
        netProfit,
        marginPercent,
      };
    });
}

export function buildCategoryLookupMap(categories: ExpenseCategory[], scope?: ExpenseScope): ExpenseCategory[] {
  return categories
    .filter((c) => (!scope || c.scope === scope))
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return a.name.localeCompare(b.name, 'id-ID');
    });
}
