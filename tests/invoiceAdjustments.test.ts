import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiscountPdfLabel,
  buildPdfAdjustmentRows,
  buildPph21PdfLabel,
  calculateInvoiceAdjustments,
  createEmptyInvoiceAdjustments,
  DEFAULT_PDF_ADJUSTMENT_DISPLAY,
  formatIndonesianRate,
  getDiscountEquivalentDisplay,
  getDocumentAdjustmentSummary,
  parseDecimalPercentInput,
  switchDiscountMethod,
  validateInvoiceAdjustments,
} from '../src/shared/invoiceAdjustmentDomain';
import { formatIndonesianTerbilang, validateFinalDocumentPayload } from '../src/shared/domain';
import {
  calculateFinancialDashboardSummary,
  getFinancialPeriodRange,
} from '../src/shared/financialDomain';
import { generateDocumentPdfBytes } from '../src/lib/clientPdfGenerator';
import type { NotaryDocument } from '../src/shared/types';

test('Scenario 1: PPh 21 Gross Up 2.5% only on Subtotal Rp10.000.000', () => {
  const base = createEmptyInvoiceAdjustments();
  base.pph21GrossUp.enabled = true;
  base.pph21GrossUp.ratePercent = 2.5;

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.subtotal, 10_000_000);
  assert.equal(result.summary.discountAmount, 0);
  assert.equal(result.summary.grossUpTaxBase, 10_000_000);
  assert.equal(result.summary.grossUpAmount, 256_410);
  assert.equal(result.summary.grandTotal, 10_256_410);
  assert.equal(result.pph21GrossUp.amount, 256_410);
  assert.equal(
    formatIndonesianTerbilang(result.summary.grandTotal),
    'Sepuluh Juta Dua Ratus Lima Puluh Enam Ribu Empat Ratus Sepuluh Rupiah',
  );
});

test('Scenario 2: Percentage Discount 10% only on Subtotal Rp10.000.000', () => {
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'PERCENTAGE';
  base.discount.percentage = 10;

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.discountAmount, 1_000_000);
  assert.equal(result.summary.netServiceAmount, 9_000_000);
  assert.equal(result.summary.grossUpAmount, 0);
  assert.equal(result.summary.grandTotal, 9_000_000);
});

test('Scenario 3: Fixed Discount Rp500.000 only on Subtotal Rp10.000.000', () => {
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'FIXED_AMOUNT';
  base.discount.fixedAmount = 500_000;

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.discountAmount, 500_000);
  assert.equal(result.summary.netServiceAmount, 9_500_000);
  assert.equal(result.summary.grandTotal, 9_500_000);
});

test('Scenario 4: Additional Charges Rp400.000 only on Subtotal Rp10.000.000', () => {
  const base = createEmptyInvoiceAdjustments();
  base.additionalCharges = [
    {
      id: 'chg_1',
      name: 'Biaya Kurir & Materai',
      amount: 400_000,
      includeInGrossUp: false,
      notes: '',
      sortOrder: 0,
    },
  ];

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.additionalChargesTotal, 400_000);
  assert.equal(result.summary.nonTaxableAdditionalChargesTotal, 400_000);
  assert.equal(result.summary.grandTotal, 10_400_000);
});

test('Scenario 5: Discount 10% + PPh 21 Gross Up 2.5% on Subtotal Rp10.000.000', () => {
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'PERCENTAGE';
  base.discount.percentage = 10;
  base.pph21GrossUp.enabled = true;
  base.pph21GrossUp.ratePercent = 2.5;

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.discountAmount, 1_000_000);
  assert.equal(result.summary.netServiceAmount, 9_000_000);
  assert.equal(result.summary.grossUpTaxBase, 9_000_000);
  assert.equal(result.summary.grossUpAmount, 230_769);
  assert.equal(result.summary.grandTotal, 9_230_769);
});

test('Scenario 6: Taxable Additional Charges Rp1.000.000 + Non-Taxable Rp500.000 + PPh 21 Gross Up 2.5%', () => {
  const base = createEmptyInvoiceAdjustments();
  base.pph21GrossUp.enabled = true;
  base.pph21GrossUp.ratePercent = 2.5;
  base.additionalCharges = [
    {
      id: 'chg_taxable',
      name: 'Biaya Pengurusan Tambahan',
      amount: 1_000_000,
      includeInGrossUp: true,
      notes: '',
      sortOrder: 0,
    },
    {
      id: 'chg_nontax',
      name: 'Reimbursement Materai & PNBP',
      amount: 500_000,
      includeInGrossUp: false,
      notes: '',
      sortOrder: 1,
    },
  ];

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.taxableAdditionalChargesTotal, 1_000_000);
  assert.equal(result.summary.nonTaxableAdditionalChargesTotal, 500_000);
  assert.equal(result.summary.grossUpTaxBase, 11_000_000);
  assert.equal(result.summary.grossUpAmount, 282_051);
  assert.equal(result.summary.grandTotal, 11_782_051);
});

test('Scenario 7: Combined Discount 10% + Taxable Rp500.000 + Non-Taxable Rp200.000 + PPh 21 Gross Up 2.5%', () => {
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'PERCENTAGE';
  base.discount.percentage = 10;
  base.pph21GrossUp.enabled = true;
  base.pph21GrossUp.ratePercent = 2.5;
  base.additionalCharges = [
    {
      id: 'chg_1',
      name: 'Biaya Jasa Tambahan',
      amount: 500_000,
      includeInGrossUp: true,
      notes: '',
      sortOrder: 0,
    },
    {
      id: 'chg_2',
      name: 'Kurir Dokumen',
      amount: 200_000,
      includeInGrossUp: false,
      notes: '',
      sortOrder: 1,
    },
  ];

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.netServiceAmount, 9_000_000);
  assert.equal(result.summary.grossUpTaxBase, 9_500_000);
  assert.equal(result.summary.grossUpAmount, 243_590);
  assert.equal(result.summary.grandTotal, 9_943_590);
});

test('Decimal comma/dot parser, rate formatting, and discount method switching preserve values safely', () => {
  assert.equal(parseDecimalPercentInput('2,5'), 2.5);
  assert.equal(parseDecimalPercentInput('2.5'), 2.5);
  assert.equal(parseDecimalPercentInput('0'), 0);
  assert.equal(parseDecimalPercentInput('12,75'), 12.75);
  assert.equal(parseDecimalPercentInput('abc'), null);
  assert.equal(formatIndonesianRate(2.5), '2,5');
  assert.equal(formatIndonesianRate(10), '10');

  // Switch PERCENTAGE -> FIXED_AMOUNT preserves computed value
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'PERCENTAGE';
  base.discount.percentage = 15;
  const switchedToFixed = switchDiscountMethod(base.discount, 'FIXED_AMOUNT', 10_000_000);
  assert.equal(switchedToFixed.type, 'FIXED_AMOUNT');
  assert.equal(switchedToFixed.fixedAmount, 1_500_000);

  // Switch FIXED_AMOUNT -> PERCENTAGE preserves equivalent percent
  const switchedBack = switchDiscountMethod(switchedToFixed, 'PERCENTAGE', 10_000_000);
  assert.equal(switchedBack.type, 'PERCENTAGE');
  assert.equal(switchedBack.percentage, 15);

  // Zero subtotal displays safe em-dash equivalent
  const zeroEq = getDiscountEquivalentDisplay(switchedToFixed, 0);
  assert.equal(zeroEq.effectivePercent, null);
  assert.ok(zeroEq.equivalentText.includes('—'));
  const nonZeroEq = getDiscountEquivalentDisplay(switchedToFixed, 10_000_000);
  assert.equal(nonZeroEq.effectivePercent, 15);
  assert.ok(nonZeroEq.equivalentText.includes('15%'));
});

test('Validation blocks invalid rates, excessive discounts, and malformed additional charges', () => {
  const invalidRate = createEmptyInvoiceAdjustments();
  invalidRate.pph21GrossUp.enabled = true;
  invalidRate.pph21GrossUp.ratePercent = 100;
  const rateErrors = validateInvoiceAdjustments(10_000_000, invalidRate);
  assert.ok(rateErrors.pph21Rate?.includes('100%'));

  const invalidPct = createEmptyInvoiceAdjustments();
  invalidPct.discount.enabled = true;
  invalidPct.discount.type = 'PERCENTAGE';
  invalidPct.discount.percentage = 105;
  const pctErrors = validateInvoiceAdjustments(10_000_000, invalidPct);
  assert.ok(Boolean(pctErrors.discountValue));

  const excessFixed = createEmptyInvoiceAdjustments();
  excessFixed.discount.enabled = true;
  excessFixed.discount.type = 'FIXED_AMOUNT';
  excessFixed.discount.fixedAmount = 12_000_000;
  const fixedErrors = validateInvoiceAdjustments(10_000_000, excessFixed);
  assert.ok(fixedErrors.discountValue?.includes('melebihi Subtotal'));

  const missingChargeName = createEmptyInvoiceAdjustments();
  missingChargeName.additionalCharges = [
    { id: 'c1', name: '   ', amount: 250_000, includeInGrossUp: false, notes: '', sortOrder: 0 },
  ];
  const chargeErrors = validateInvoiceAdjustments(10_000_000, missingChargeName);
  assert.ok(Boolean(chargeErrors.additionalCharges));

  // Final document validation fails if 100% discount brings grandTotal to 0
  const zeroGrand = createEmptyInvoiceAdjustments();
  zeroGrand.discount.enabled = true;
  zeroGrand.discount.type = 'PERCENTAGE';
  zeroGrand.discount.percentage = 100;
  const finalErrors = validateFinalDocumentPayload(
    {
      type: 'INVOICE',
      letterNumber: '001/INV/2026',
      clientName: 'PT Contoh',
      recipientName: 'Budi',
      city: 'Jakarta',
      documentDate: '2026-12-12',
      items: [{ description: 'Akta Pendirian PT', amount: 5_000_000 }],
      terbilang: 'Nol Rupiah',
      subject: 'Pendirian PT',
      selectedBankIds: ['bank_1'],
      includeStamp: false,
      invoiceAdjustments: zeroGrand,
    },
    'Notaris Ratna, S.H., M.Kn.',
    new Set(['bank_1']),
  );
  assert.ok(finalErrors.grandTotal?.includes('lebih dari Rp0'));
});

test('PDF adjustment rows respect customization toggles, custom labels, and row order', () => {
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'PERCENTAGE';
  base.discount.percentage = 10;
  base.pph21GrossUp.enabled = true;
  base.pph21GrossUp.ratePercent = 2.5;
  base.additionalCharges = [
    { id: 'c1', name: 'Biaya Kurir', amount: 150_000, includeInGrossUp: false, notes: '', sortOrder: 0 },
  ];
  const calc = calculateInvoiceAdjustments(10_000_000, base);

  assert.equal(
    buildPph21PdfLabel(calc.pph21GrossUp, DEFAULT_PDF_ADJUSTMENT_DISPLAY),
    'PPh 21 (gross up 2,5%)',
  );
  assert.equal(buildDiscountPdfLabel(calc.discount, DEFAULT_PDF_ADJUSTMENT_DISPLAY), 'Diskon (10%)');

  const rows = buildPdfAdjustmentRows(calc, {
    ...DEFAULT_PDF_ADJUSTMENT_DISPLAY,
    showSubtotalOnPdf: true,
    showMinusSignOnDiscount: true,
    rowOrder: ['PPH21_GROSS_UP', 'DISCOUNT', 'ADDITIONAL_CHARGES'],
  });
  assert.equal(rows.length, 4);
  assert.equal(rows[0].kind, 'SUBTOTAL');
  assert.equal(rows[1].kind, 'PPH21_GROSS_UP');
  assert.equal(rows[2].kind, 'DISCOUNT');
  assert.equal(rows[2].amountText, '-Rp1.000.000');
  assert.equal(rows[3].kind, 'ADDITIONAL_CHARGE');
  assert.equal(rows[3].label, 'Biaya Kurir');

  // Toggle minus sign off
  const rowsNoMinus = buildPdfAdjustmentRows(calc, {
    ...DEFAULT_PDF_ADJUSTMENT_DISPLAY,
    showMinusSignOnDiscount: false,
  });
  const discRow = rowsNoMinus.find((r) => r.kind === 'DISCOUNT');
  assert.equal(discRow?.amountText, 'Rp1.000.000');
});

test('Real client PDF generation succeeds for Invoice with merged adjustment rows and leaves Kwitansi unaffected', async () => {
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'PERCENTAGE';
  base.discount.percentage = 10;
  base.pph21GrossUp.enabled = true;
  base.pph21GrossUp.ratePercent = 2.5;
  base.additionalCharges = [
    { id: 'c1', name: 'Biaya Materai & Kurir', amount: 200_000, includeInGrossUp: false, notes: '', sortOrder: 0 },
  ];
  const calc = calculateInvoiceAdjustments(10_000_000, base);

  const invoicePdf = await generateDocumentPdfBytes({
    type: 'INVOICE',
    letterNumber: '045/INV/NAD/XII/2026',
    clientName: 'PT Nusantara Sejahtera',
    recipientName: 'Notaris Ratna S.H., M.Kn.',
    city: 'Jakarta Selatan',
    documentDate: '2026-12-12',
    items: [{ description: 'Jasa Pembuatan Akta Pendirian PT', amount: 10_000_000 }],
    terbilang: formatIndonesianTerbilang(calc.summary.grandTotal),
    subject: 'Biaya Jasa Pembuatan Akta Pendirian PT',
    profile: {
      fullName: 'Ratna Dewi, S.H., M.Kn.',
      titleRegion: 'Notaris & PPAT Kota Administrasi Jakarta Selatan',
      skText: 'SK Menteri Hukum dan HAM RI',
      skNumber: 'AHU-00123.AH.02.01',
      city: 'Jakarta Selatan',
      updatedAt: '2026-12-12T00:00:00.000Z',
    },
    banks: [
      {
        id: 'b1',
        bankName: 'Bank BCA',
        accountNumber: '0123456789',
        accountHolder: 'Ratna Dewi',
      },
    ],
    includeStamp: false,
    invoiceAdjustments: calc,
    pdfAdjustmentDisplay: { ...DEFAULT_PDF_ADJUSTMENT_DISPLAY, showSubtotalOnPdf: true },
  });
  assert.ok(invoicePdf.length > 500);
  assert.equal(Buffer.from(invoicePdf.slice(0, 5)).toString('ascii'), '%PDF-');

  // Kwitansi stays completely unaffected
  const kwitansiPdf = await generateDocumentPdfBytes({
    type: 'KWITANSI',
    letterNumber: '046/KWT/NAD/XII/2026',
    clientName: 'PT Nusantara Sejahtera',
    recipientName: 'Notaris Ratna S.H., M.Kn.',
    city: 'Jakarta Selatan',
    documentDate: '2026-12-12',
    items: [{ description: 'Pelunasan Jasa Akta', amount: 5_000_000 }],
    terbilang: formatIndonesianTerbilang(5_000_000),
    subject: 'Pelunasan Jasa Akta',
    profile: {
      fullName: 'Ratna Dewi, S.H., M.Kn.',
      titleRegion: 'Notaris & PPAT',
      skText: '',
      skNumber: '',
      city: 'Jakarta Selatan',
      updatedAt: '2026-12-12T00:00:00.000Z',
    },
    banks: [],
    includeStamp: false,
  });
  assert.ok(kwitansiPdf.length > 500);
  assert.equal(Buffer.from(kwitansiPdf.slice(0, 5)).toString('ascii'), '%PDF-');
});

test('Backward compatibility & Financial Dashboard aggregation avoid double-counting', () => {
  const legacyDoc: NotaryDocument = {
    id: 'doc_legacy',
    accountId: 'uid_1',
    type: 'INVOICE',
    status: 'FINAL',
    version: 1,
    letterNumber: '001/INV/2026',
    normalizedLetterNumber: '001/INV/2026',
    clientName: 'Klien Lama',
    recipientName: 'Notaris',
    city: 'Jakarta',
    documentDate: '2026-12-10',
    items: [{ description: 'Akta Lama', amount: 5_000_000 }],
    totalAmount: 5_000_000,
    terbilang: 'Lima Juta Rupiah',
    subject: 'Akta Lama',
    selectedBankIds: ['b1'],
    includeStamp: false,
    frozenSnapshot: null,
    pdfSizeBytes: 1000,
    pdfChunkCount: 1,
    pdfSha256: 'a'.repeat(64),
    finalizedAt: '2026-12-10T00:00:00.000Z',
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
  };

  const legacySummary = getDocumentAdjustmentSummary(legacyDoc);
  assert.equal(legacySummary.subtotal, 5_000_000);
  assert.equal(legacySummary.discountAmount, 0);
  assert.equal(legacySummary.grossUpAmount, 0);
  assert.equal(legacySummary.additionalChargesTotal, 0);
  assert.equal(legacySummary.grandTotal, 5_000_000);

  const adjInput = createEmptyInvoiceAdjustments();
  adjInput.discount.enabled = true;
  adjInput.discount.type = 'PERCENTAGE';
  adjInput.discount.percentage = 10;
  adjInput.pph21GrossUp.enabled = true;
  adjInput.pph21GrossUp.ratePercent = 2.5;
  adjInput.additionalCharges = [
    { id: 'c1', name: 'Kurir', amount: 200_000, includeInGrossUp: false, notes: '', sortOrder: 0 },
  ];
  const calc = calculateInvoiceAdjustments(10_000_000, adjInput);

  const adjustedDoc: NotaryDocument = {
    ...legacyDoc,
    id: 'doc_adjusted',
    letterNumber: '002/INV/2026',
    normalizedLetterNumber: '002/INV/2026',
    items: [{ description: 'Akta PT', amount: 10_000_000 }],
    totalAmount: calc.summary.grandTotal, // 9,430,769
    invoiceAdjustments: calc,
  };

  const range = getFinancialPeriodRange('THIS_MONTH', { jakartaTodayIso: '2026-12-12' });
  const dash = calculateFinancialDashboardSummary(
    {
      documents: [legacyDoc, adjustedDoc],
      invoiceFinancials: [
        {
          invoiceId: 'doc_adjusted',
          letterNumber: '002/INV/2026',
          clientName: 'Klien Lama',
          subject: 'Akta Lama',
          documentDate: '2026-12-10',
          documentStatus: 'FINAL',
          revenueAmount: calc.summary.grandTotal,
          costItems: [
            { id: 'm1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1_000_000, note: '' },
          ],
          totalCostAmount: 1_000_000,
          costStatus: 'LENGKAP',
          internalNote: '',
          version: 1,
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        },
      ],
      generalExpenses: [],
      payments: [],
    },
    range,
  );

  assert.equal(dash.finalInvoiceCount, 2);
  assert.equal(dash.adjustedInvoiceCount, 1);
  assert.equal(dash.totalServiceSubtotal, 15_000_000);
  assert.equal(dash.totalDiscountAmount, 1_000_000);
  assert.equal(dash.totalNetServiceAmount, 14_000_000);
  assert.equal(dash.totalGrossUpAmount, 230_769);
  assert.equal(dash.totalAdditionalChargesBilled, 200_000);
  // Omzet = Grand Total (5,000,000 + 9,430,769 = 14,430,769), Modal = 1,000,000 (no double counting of client charges!)
  assert.equal(dash.totalRevenue, 14_430_769);
  assert.equal(dash.totalModalCost, 1_000_000);
  assert.equal(dash.grossProfit, 13_430_769);
  assert.equal(dash.netProfit, 13_430_769);
});

test('Scenario 8: Subtractive other charge alone (e.g. Uang Muka / DP) reduces Grand Total & renders plain Rp without minus on PDF', () => {
  const base = createEmptyInvoiceAdjustments();
  base.additionalCharges = [
    {
      id: 'chg_dp',
      name: 'Uang Muka (DP) Sudah Diterima',
      amount: 2_000_000,
      effect: 'SUBTRACT',
      includeInGrossUp: false,
      notes: 'Transfer tahap 1',
      sortOrder: 0,
    },
  ];

  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.subtotal, 10_000_000);
  assert.equal(result.summary.additionalChargesTotal, -2_000_000);
  assert.equal(result.summary.nonTaxableAdditionalChargesTotal, -2_000_000);
  assert.equal(result.summary.taxableAdditionalChargesTotal, 0);
  assert.equal(result.summary.grandTotal, 8_000_000);
  assert.equal(result.additionalCharges[0].effect, 'SUBTRACT');
  assert.equal(formatIndonesianTerbilang(result.summary.grandTotal), 'Delapan Juta Rupiah');

  const rows = buildPdfAdjustmentRows(result, {
    ...DEFAULT_PDF_ADJUSTMENT_DISPLAY,
    showSubtotalOnPdf: true,
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].kind, 'SUBTOTAL');
  assert.equal(rows[1].kind, 'ADDITIONAL_CHARGE');
  assert.equal(rows[1].label, 'Uang Muka (DP) Sudah Diterima');
  assert.equal(rows[1].amountText, 'Rp2.000.000');
  assert.equal(rows[1].rawAmount, -2_000_000);
  assert.equal(rows[1].effect, 'SUBTRACT');
});

test('Scenario 9: Mixed ADD + SUBTRACT other charges with Discount and PPh 21 Gross Up', () => {
  const base = createEmptyInvoiceAdjustments();
  base.discount.enabled = true;
  base.discount.type = 'FIXED_AMOUNT';
  base.discount.fixedAmount = 1_000_000;
  base.pph21GrossUp.enabled = true;
  base.pph21GrossUp.ratePercent = 2.5;
  base.additionalCharges = [
    {
      id: 'chg_add',
      name: 'Biaya Pengurusan Tambahan',
      amount: 500_000,
      effect: 'ADD',
      includeInGrossUp: true,
      notes: '',
      sortOrder: 0,
    },
    {
      id: 'chg_sub_taxable',
      name: 'Koreksi Honor Akta',
      amount: 1_500_000,
      effect: 'SUBTRACT',
      includeInGrossUp: true,
      notes: '',
      sortOrder: 1,
    },
    {
      id: 'chg_sub_nontax',
      name: 'Pemotongan DP',
      amount: 1_000_000,
      effect: 'SUBTRACT',
      includeInGrossUp: false,
      notes: '',
      sortOrder: 2,
    },
  ];

  // Subtotal 10,000,000 - Discount 1,000,000 = Net Service 9,000,000
  // Taxable charges: +500,000 - 1,500,000 = -1,000,000 -> GrossUpTaxBase = 8,000,000
  // GrossUp 2.5%: round(8,000,000 * 2.5 / 97.5) = 205,128
  // Non-taxable charges: -1,000,000 -> additionalChargesTotal = -2,000,000
  // GrandTotal = 9,000,000 + (-2,000,000) + 205,128 = 7,205,128
  const result = calculateInvoiceAdjustments(10_000_000, base);
  assert.equal(result.summary.netServiceAmount, 9_000_000);
  assert.equal(result.summary.taxableAdditionalChargesTotal, -1_000_000);
  assert.equal(result.summary.nonTaxableAdditionalChargesTotal, -1_000_000);
  assert.equal(result.summary.additionalChargesTotal, -2_000_000);
  assert.equal(result.summary.grossUpTaxBase, 8_000_000);
  assert.equal(result.summary.grossUpAmount, 205_128);
  assert.equal(result.summary.grandTotal, 7_205_128);
  assert.equal(
    result.summary.additionalChargesTotal,
    result.summary.taxableAdditionalChargesTotal + result.summary.nonTaxableAdditionalChargesTotal,
  );
  assert.equal(
    result.summary.grandTotal,
    result.summary.netServiceAmount +
      result.summary.additionalChargesTotal +
      result.summary.grossUpAmount,
  );

  // Validation passes cleanly
  const errors = validateInvoiceAdjustments(10_000_000, result);
  assert.deepEqual(errors, {});
});

test('Scenario 10: Validation rejects subtractive other charges pushing Grand Total below Rp0 and generates PDF safely for valid deductions', async () => {
  const excessiveSub = createEmptyInvoiceAdjustments();
  excessiveSub.additionalCharges = [
    {
      id: 'chg_excess',
      name: 'Potongan DP Berlebih',
      amount: 12_000_000,
      effect: 'SUBTRACT',
      includeInGrossUp: false,
      notes: '',
      sortOrder: 0,
    },
  ];
  const errors = validateInvoiceAdjustments(10_000_000, excessiveSub);
  assert.ok(errors.grandTotal?.includes('kurang dari Rp0'));
  assert.ok(errors.additionalCharges?.includes('kurang dari Rp0'));

  const validSub = createEmptyInvoiceAdjustments();
  validSub.additionalCharges = [
    {
      id: 'chg_dp',
      name: 'Uang Muka (DP)',
      amount: 2_500_000,
      effect: 'SUBTRACT',
      includeInGrossUp: false,
      notes: '',
      sortOrder: 0,
    },
    {
      id: 'chg_kurir',
      name: 'Biaya Kurir',
      amount: 150_000,
      effect: 'ADD',
      includeInGrossUp: false,
      notes: '',
      sortOrder: 1,
    },
  ];
  const calc = calculateInvoiceAdjustments(10_000_000, validSub);
  assert.equal(calc.summary.grandTotal, 7_650_000);

  const pdfBytes = await generateDocumentPdfBytes({
    type: 'INVOICE',
    letterNumber: '099/INV/NAD/XII/2026',
    clientName: 'PT Sejahtera',
    recipientName: 'Notaris Ratna, S.H., M.Kn.',
    city: 'Jakarta',
    documentDate: '2026-12-18',
    items: [{ description: 'Jasa Akta PT', amount: 10_000_000 }],
    terbilang: formatIndonesianTerbilang(calc.summary.grandTotal),
    subject: 'Jasa Akta PT',
    profile: {
      fullName: 'Ratna Dewi, S.H., M.Kn.',
      titleRegion: 'Notaris & PPAT',
      skText: '',
      skNumber: '',
      city: 'Jakarta',
      updatedAt: '2026-12-18T00:00:00.000Z',
    },
    banks: [{ id: 'b1', bankName: 'BCA', accountNumber: '123', accountHolder: 'Ratna' }],
    includeStamp: false,
    invoiceAdjustments: calc,
    pdfAdjustmentDisplay: { ...DEFAULT_PDF_ADJUSTMENT_DISPLAY, showSubtotalOnPdf: true },
  });
  assert.ok(pdfBytes.length > 500);
  assert.equal(Buffer.from(pdfBytes.slice(0, 5)).toString('ascii'), '%PDF-');
});

