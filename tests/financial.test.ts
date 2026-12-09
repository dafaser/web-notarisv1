import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import {
  ALL_REPORT_SECTIONS,
  buildFinancialCsvBytes,
  buildMultiSheetXlsxBytes,
  buildReportSheets,
  generateInternalFinancialReportPdfBytes,
  type ReportSectionKey,
} from '../src/lib/financialExport';
import {
  buildEnrichedFinalInvoices,
  buildFinancialTrendSeries,
  calculateCostItemsTotal,
  calculateFinancialDashboardSummary,
  calculateInvoiceProfitMetrics,
  computePaymentStatus,
  getFinancialPeriodRange,
  getPreviousFinancialRange,
} from '../src/shared/financialDomain';
import type {
  GeneralExpense,
  InvoiceFinancial,
  InvoicePayment,
  NotaryDocument,
  NotaryProfile,
} from '../src/shared/types';

function makeDoc(overrides: Partial<NotaryDocument>): NotaryDocument {
  return {
    id: overrides.id || 'doc_1',
    accountId: 'uid_1',
    type: overrides.type || 'INVOICE',
    status: overrides.status || 'FINAL',
    version: 1,
    letterNumber: overrides.letterNumber || '01/INV/XI/2026',
    normalizedLetterNumber: (overrides.letterNumber || '01/INV/XI/2026').toUpperCase(),
    clientName: overrides.clientName || 'PT Maju Bersama',
    recipientName: 'Notaris Contoh, S.H., M.Kn.',
    city: 'Jakarta',
    documentDate: overrides.documentDate || '2026-11-15',
    items: [{ description: 'Jasa Akta', amount: overrides.totalAmount ?? 10000000 }],
    totalAmount: overrides.totalAmount ?? 10000000,
    terbilang: 'Sepuluh Juta Rupiah',
    subject: overrides.subject || 'Pendirian PT',
    selectedBankIds: ['b1'],
    includeStamp: true,
    createdAt: '2026-11-15T03:00:00.000Z',
    updatedAt: '2026-11-15T03:00:00.000Z',
    ...overrides,
  };
}

test('All 10 WIB period presets and previous-period comparators compute accurate [start, end) ranges', () => {
  const ref = '2026-11-18'; // Wednesday

  const today = getFinancialPeriodRange('TODAY', { jakartaTodayIso: ref });
  assert.equal(today.startDate, '2026-11-18');
  assert.equal(today.endDateInclusive, '2026-11-18');
  assert.equal(today.endDateExclusive, '2026-11-19');
  assert.equal(getPreviousFinancialRange(today)?.startDate, '2026-11-17');

  const thisWeek = getFinancialPeriodRange('THIS_WEEK', { jakartaTodayIso: ref });
  assert.equal(thisWeek.startDate, '2026-11-16');
  assert.equal(thisWeek.endDateInclusive, '2026-11-22');
  assert.equal(getPreviousFinancialRange(thisWeek)?.startDate, '2026-11-09');

  const thisMonth = getFinancialPeriodRange('THIS_MONTH', { jakartaTodayIso: ref });
  assert.equal(thisMonth.startDate, '2026-11-01');
  assert.equal(thisMonth.endDateInclusive, '2026-11-30');
  assert.equal(getPreviousFinancialRange(thisMonth)?.startDate, '2026-10-01');

  const lastMonth = getFinancialPeriodRange('LAST_MONTH', { jakartaTodayIso: ref });
  assert.equal(lastMonth.startDate, '2026-10-01');
  assert.equal(lastMonth.endDateInclusive, '2026-10-31');
  assert.equal(getPreviousFinancialRange(lastMonth)?.startDate, '2026-09-01');

  const last3 = getFinancialPeriodRange('LAST_3_MONTHS', { jakartaTodayIso: ref });
  assert.equal(last3.startDate, '2026-09-01');
  assert.equal(last3.endDateInclusive, '2026-11-30');
  assert.equal(getPreviousFinancialRange(last3)?.startDate, '2026-06-01');
  assert.equal(getPreviousFinancialRange(last3)?.endDateInclusive, '2026-08-31');

  const last6 = getFinancialPeriodRange('LAST_6_MONTHS', { jakartaTodayIso: ref });
  assert.equal(last6.startDate, '2026-06-01');
  assert.equal(last6.endDateInclusive, '2026-11-30');
  assert.equal(getPreviousFinancialRange(last6)?.startDate, '2025-12-01');

  const thisYear = getFinancialPeriodRange('THIS_YEAR', { jakartaTodayIso: ref });
  assert.equal(thisYear.startDate, '2026-01-01');
  assert.equal(thisYear.endDateInclusive, '2026-12-31');
  assert.equal(getPreviousFinancialRange(thisYear)?.startDate, '2025-01-01');

  const lastYear = getFinancialPeriodRange('LAST_YEAR', { jakartaTodayIso: ref });
  assert.equal(lastYear.startDate, '2025-01-01');
  assert.equal(lastYear.endDateInclusive, '2025-12-31');
  assert.equal(getPreviousFinancialRange(lastYear)?.startDate, '2024-01-01');

  const allTime = getFinancialPeriodRange('ALL_TIME', { jakartaTodayIso: ref });
  assert.equal(allTime.startDate, null);
  assert.equal(allTime.endDateExclusive, null);
  assert.equal(getPreviousFinancialRange(allTime), null);

  // Swapped custom dates normalize cleanly and compare equal preceding day span
  const custom = getFinancialPeriodRange('CUSTOM', {
    jakartaTodayIso: ref,
    customStart: '2026-11-10',
    customEnd: '2026-11-05',
  });
  assert.equal(custom.startDate, '2026-11-05');
  assert.equal(custom.endDateInclusive, '2026-11-10');
  const prevCustom = getPreviousFinancialRange(custom);
  assert.equal(prevCustom?.startDate, '2026-10-30');
  assert.equal(prevCustom?.endDateInclusive, '2026-11-04');
});

test('Invoice profit, loss, zero-revenue margin ("—"), and non-negative cost math match specification', () => {
  // Simulation from specification: 10,000,000 invoice with 2,500,000 modal cost => 7,500,000 (75%)
  const modalTotal = calculateCostItemsTotal([
    { id: '1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1000000, note: '' },
    { id: '2', categoryId: 'cat_modal_tbnri', categoryName: 'Voucher TBNRI', amount: 500000, note: '' },
    { id: '3', categoryId: 'cat_modal_npwp', categoryName: 'NPWP', amount: 250000, note: '' },
    { id: '4', categoryId: 'cat_modal_nib', categoryName: 'NIB', amount: 250000, note: '' },
    { id: '5', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 500000, note: '' },
    // Negative invalid value must be ignored as 0
    { id: '6', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: -500, note: '' },
  ]);
  assert.equal(modalTotal, 2500000);

  const profit = calculateInvoiceProfitMetrics(10000000, modalTotal);
  assert.equal(profit.profit, 7500000);
  assert.equal(profit.marginPercent, 75);
  assert.equal(profit.marginFormatted, '75%');
  assert.equal(profit.isLoss, false);

  // Loss invoice (modal > revenue)
  const loss = calculateInvoiceProfitMetrics(1000000, 1500000);
  assert.equal(loss.profit, -500000);
  assert.equal(loss.marginPercent, -50);
  assert.equal(loss.isLoss, true);

  // Zero revenue invoice must show "—" and null marginPercent
  const zeroRev = calculateInvoiceProfitMetrics(0, 200000);
  assert.equal(zeroRev.profit, -200000);
  assert.equal(zeroRev.marginPercent, null);
  assert.equal(zeroRev.marginFormatted, '—');
});

test('Dashboard summary excludes DRAFT and KWITANSI, synthesizes legacy FINAL invoices, and avoids double-counting', () => {
  const docs: NotaryDocument[] = [
    // Current month FINAL invoice with costs
    makeDoc({
      id: 'inv_1',
      type: 'INVOICE',
      status: 'FINAL',
      letterNumber: '01/INV/XI/2026',
      documentDate: '2026-11-10',
      totalAmount: 10000000,
    }),
    // Current month legacy FINAL invoice (no invoiceFinancials record)
    makeDoc({
      id: 'inv_legacy',
      type: 'INVOICE',
      status: 'FINAL',
      letterNumber: '02/INV/XI/2026',
      documentDate: '2026-11-14',
      totalAmount: 5000000,
    }),
    // Previous month FINAL invoice for period-over-period comparison
    makeDoc({
      id: 'inv_prev',
      type: 'INVOICE',
      status: 'FINAL',
      letterNumber: '09/INV/X/2026',
      documentDate: '2026-10-12',
      totalAmount: 8000000,
    }),
    // DRAFT invoice MUST NOT be counted
    makeDoc({
      id: 'inv_draft',
      type: 'INVOICE',
      status: 'DRAFT',
      letterNumber: 'DRAFT/XI/2026',
      documentDate: '2026-11-15',
      totalAmount: 99000000,
    }),
    // FINAL kwitansi MUST NOT be counted in revenue
    makeDoc({
      id: 'kwt_1',
      type: 'KWITANSI',
      status: 'FINAL',
      letterNumber: '01/KWT/XI/2026',
      documentDate: '2026-11-15',
      totalAmount: 10000000,
    }),
  ];

  const invoiceFinancials: InvoiceFinancial[] = [
    {
      invoiceId: 'inv_1',
      letterNumber: '01/INV/XI/2026',
      clientName: 'PT Maju Bersama',
      subject: 'Pendirian PT',
      documentDate: '2026-11-10',
      documentStatus: 'FINAL',
      revenueAmount: 10000000,
      costItems: [
        { id: 'c1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1500000, note: '' },
        { id: 'c2', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 1000000, note: '' },
      ],
      totalCostAmount: 2500000,
      costStatus: 'LENGKAP',
      internalNote: '',
      version: 1,
      createdAt: '2026-11-10T03:00:00.000Z',
      updatedAt: '2026-11-10T03:00:00.000Z',
    },
    {
      invoiceId: 'inv_prev',
      letterNumber: '09/INV/X/2026',
      clientName: 'CV Lama',
      subject: 'Perubahan CV',
      documentDate: '2026-10-12',
      documentStatus: 'FINAL',
      revenueAmount: 8000000,
      costItems: [
        { id: 'cp', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 2000000, note: '' },
      ],
      totalCostAmount: 2000000,
      costStatus: 'LENGKAP',
      internalNote: '',
      version: 1,
      createdAt: '2026-10-12T03:00:00.000Z',
      updatedAt: '2026-10-12T03:00:00.000Z',
    },
  ];

  const generalExpenses: GeneralExpense[] = [
    {
      id: 'exp_1',
      expenseDate: '2026-11-05',
      categoryId: 'cat_umum_sewa',
      categoryName: 'Sewa Kantor',
      name: 'Sewa Kantor Nov',
      amount: 3000000,
      paymentMethod: 'Transfer Bank',
      note: '',
      status: 'AKTIF',
      version: 1,
      createdAt: '2026-11-05T03:00:00.000Z',
      updatedAt: '2026-11-05T03:00:00.000Z',
    },
    {
      id: 'exp_cancelled',
      expenseDate: '2026-11-06',
      categoryId: 'cat_umum_atk',
      categoryName: 'Alat Tulis Kantor',
      name: 'Batal Beli Printer',
      amount: 4500000,
      paymentMethod: 'Tunai',
      note: '',
      status: 'DIBATALKAN',
      version: 2,
      createdAt: '2026-11-06T03:00:00.000Z',
      updatedAt: '2026-11-06T03:00:00.000Z',
    },
  ];

  const payments: InvoicePayment[] = [
    {
      id: 'pay_1',
      invoiceId: 'inv_1',
      paymentDate: '2026-11-11',
      amount: 4000000,
      paymentMethod: 'Transfer Bank',
      bankAccountId: 'b1',
      bankAccountLabel: 'BCA',
      referenceNumber: 'TRX-1',
      note: 'DP',
      status: 'AKTIF',
      createdAt: '2026-11-11T03:00:00.000Z',
      updatedAt: '2026-11-11T03:00:00.000Z',
    },
    {
      id: 'pay_2',
      invoiceId: 'inv_1',
      paymentDate: '2026-11-12',
      amount: 6000000,
      paymentMethod: 'Transfer Bank',
      bankAccountId: 'b1',
      bankAccountLabel: 'BCA',
      referenceNumber: 'TRX-2',
      note: 'Pelunasan',
      status: 'AKTIF',
      createdAt: '2026-11-12T03:00:00.000Z',
      updatedAt: '2026-11-12T03:00:00.000Z',
    },
    {
      id: 'pay_cancelled',
      invoiceId: 'inv_legacy',
      paymentDate: '2026-11-14',
      amount: 5000000,
      paymentMethod: 'Tunai',
      bankAccountId: '',
      bankAccountLabel: '',
      referenceNumber: '',
      note: 'Salah input',
      status: 'DIBATALKAN',
      createdAt: '2026-11-14T03:00:00.000Z',
      updatedAt: '2026-11-14T03:00:00.000Z',
    },
  ];

  // Verify legacy synthesis + payments
  const enriched = buildEnrichedFinalInvoices(docs, invoiceFinancials, payments);
  assert.equal(enriched.length, 3); // inv_1, inv_legacy, inv_prev
  const legacyItem = enriched.find((i) => i.document.id === 'inv_legacy')!;
  assert.equal(legacyItem.financial.costStatus, 'BELUM_DICATAT');
  assert.equal(legacyItem.financial.isLegacyMissing, true);
  assert.equal(legacyItem.isEstimatedProfit, true);
  assert.equal(legacyItem.paidAmount, 0);
  assert.equal(legacyItem.paymentStatus, 'BELUM_DIBAYAR');

  const inv1Item = enriched.find((i) => i.document.id === 'inv_1')!;
  assert.equal(inv1Item.paidAmount, 10000000);
  assert.equal(inv1Item.remainingReceivable, 0);
  assert.equal(inv1Item.paymentStatus, 'LUNAS');

  const range = getFinancialPeriodRange('THIS_MONTH', { jakartaTodayIso: '2026-11-18' });
  const summary = calculateFinancialDashboardSummary(
    { documents: docs, invoiceFinancials, generalExpenses, payments },
    range,
  );

  assert.equal(summary.finalInvoiceCount, 2);
  assert.equal(summary.totalRevenue, 15000000); // 10M + 5M (no draft, no kwitansi, payments don't inflate revenue)
  assert.equal(summary.totalModalCost, 2500000);
  assert.equal(summary.totalGeneralExpense, 3000000); // cancelled expense ignored
  assert.equal(summary.totalAllExpenses, 5500000); // no double counting
  assert.equal(summary.grossProfit, 12500000); // 15M - 2.5M
  assert.equal(summary.netProfit, 9500000); // 15M - 2.5M - 3M
  assert.equal(summary.incompleteCostInvoiceCount, 1);
  assert.equal(summary.totalPaidReceived, 10000000);
  assert.equal(summary.totalReceivables, 5000000);
  assert.equal(summary.unpaidInvoiceCount, 1);

  // Period-over-period KPI check (15M vs 8M = +87.5%)
  assert.equal(summary.kpis.total_omzet.previousValue, 8000000);
  assert.equal(summary.kpis.total_omzet.deltaDirection, 'up');
  assert.equal(summary.kpis.total_omzet.deltaPercent, 87.5);

  // Check trend series across daily and monthly
  const daily = buildFinancialTrendSeries(summary.periodInvoices, summary.periodExpenses, 'daily', range);
  assert.equal(daily.length, 30); // Nov has 30 days
  const monthly = buildFinancialTrendSeries(summary.periodInvoices, summary.periodExpenses, 'monthly', range);
  assert.equal(monthly.length, 1);
  assert.equal(monthly[0].netProfit, 9500000);
});

test('Payment status covers BELUM_DIBAYAR, DIBAYAR_SEBAGIAN, LUNAS, and LEBIH_BAYAR', () => {
  assert.deepEqual(computePaymentStatus(5000000, 0), {
    status: 'BELUM_DIBAYAR',
    remainingReceivable: 5000000,
  });
  assert.deepEqual(computePaymentStatus(5000000, 2000000), {
    status: 'DIBAYAR_SEBAGIAN',
    remainingReceivable: 3000000,
  });
  assert.deepEqual(computePaymentStatus(5000000, 5000000), {
    status: 'LUNAS',
    remainingReceivable: 0,
  });
  assert.deepEqual(computePaymentStatus(5000000, 5500000), {
    status: 'LEBIH_BAYAR',
    remainingReceivable: 0,
  });
});

test('Client-side XLSX, CSV, and confidential internal PDF exporters produce valid multi-section files', async () => {
  const docs = [
    makeDoc({
      id: 'inv_exp_1',
      letterNumber: '18/INV/XI/2026',
      clientName: 'PT Nusantara Sejahtera',
      documentDate: '2026-11-12',
      totalAmount: 10000000,
    }),
  ];
  const fins: InvoiceFinancial[] = [
    {
      invoiceId: 'inv_exp_1',
      letterNumber: '18/INV/XI/2026',
      clientName: 'PT Nusantara Sejahtera',
      subject: 'Pendirian PT',
      documentDate: '2026-11-12',
      documentStatus: 'FINAL',
      revenueAmount: 10000000,
      costItems: [
        { id: 'm1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1000000, note: 'SK AHU' },
      ],
      totalCostAmount: 1000000,
      costStatus: 'LENGKAP',
      internalNote: '',
      version: 1,
      createdAt: '2026-11-12T03:00:00.000Z',
      updatedAt: '2026-11-12T03:00:00.000Z',
    },
  ];
  const exps: GeneralExpense[] = [
    {
      id: 'g1',
      expenseDate: '2026-11-13',
      categoryId: 'cat_umum_internet',
      categoryName: 'Internet',
      name: 'Fiber Kantor',
      amount: 450000,
      paymentMethod: 'Transfer Bank',
      note: '',
      status: 'AKTIF',
      version: 1,
      createdAt: '2026-11-13T03:00:00.000Z',
      updatedAt: '2026-11-13T03:00:00.000Z',
    },
  ];

  const range = getFinancialPeriodRange('THIS_MONTH', { jakartaTodayIso: '2026-11-18' });
  const summary = calculateFinancialDashboardSummary(
    { documents: docs, invoiceFinancials: fins, generalExpenses: exps, payments: [] },
    range,
  );
  const sections = new Set<ReportSectionKey>(ALL_REPORT_SECTIONS.map((s) => s.key));

  // 1. XLSX check (unzip & inspect sheets)
  const sheets = buildReportSheets(summary, sections, 'Notaris Contoh, S.H., M.Kn.');
  assert.equal(sheets.length, 8);
  const xlsxBytes = buildMultiSheetXlsxBytes(sheets);
  const unzipped = unzipSync(xlsxBytes);
  assert.ok(unzipped['[Content_Types].xml']);
  assert.ok(unzipped['xl/workbook.xml']);
  assert.ok(unzipped['xl/worksheets/sheet1.xml']);
  assert.ok(unzipped['xl/worksheets/sheet8.xml']);
  const workbookXml = new TextDecoder().decode(unzipped['xl/workbook.xml']);
  assert.match(workbookXml, /Ringkasan Keuangan/);
  assert.match(workbookXml, /Daftar Invoice/);

  // 2. CSV check (UTF-8 BOM + headers)
  const csvBytes = buildFinancialCsvBytes(summary, sections, 'Notaris Contoh, S.H., M.Kn.');
  assert.equal(csvBytes[0], 0xef);
  assert.equal(csvBytes[1], 0xbb);
  assert.equal(csvBytes[2], 0xbf);
  const csvText = new TextDecoder().decode(csvBytes);
  assert.match(csvText, /LAPORAN KEUANGAN INTERNAL - RAHASIA/);
  assert.match(csvText, /18\/INV\/XI\/2026/);

  // 3. Confidential PDF check
  const profile: NotaryProfile = {
    fullName: 'Dr. Ratna Wulandari, S.H., M.Kn.',
    titleRegion: 'Notaris Kota Administrasi Jakarta Selatan',
    skText: 'SK Menteri Hukum dan HAM RI',
    skNumber: 'No. AHU-00412.AH.02.01-Tahun 2024',
    city: 'Jakarta',
  };
  const pdfBytes = await generateInternalFinancialReportPdfBytes(summary, sections, profile);
  assert.ok(pdfBytes.length > 1000);
  const pdfSig = String.fromCharCode(...pdfBytes.slice(0, 5));
  assert.equal(pdfSig, '%PDF-');
});
