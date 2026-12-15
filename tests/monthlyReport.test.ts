import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRegisterScope,
  calculateMonthlyActivitySummary,
  computeHybridFinalCounts,
  createDefaultMonthlyReportTemplate,
  findPotentialDuplicateRegisterActivities,
  findUnresolvedTemplateVariables,
  formatActivityCountTerbilang,
  formatCategoryCountForLetter,
  formatReportNumberPattern,
  formatZeroCategoryDisplay,
  getMonthlyPeriodBounds,
  hasSourceActivitiesDriftedSinceFinal,
  interpolateMonthlyReportText,
  selectActiveReportForPeriod,
  validateActivityQuantity,
} from '../src/shared/monthlyReportDomain';
import { generateMonthlyReportPdfBytes } from '../src/lib/monthlyReportPdfGenerator';
import { cleanStampRgbaPixels } from '../src/lib/stampImageCleaner';
import type {
  MonthlyReportRecord,
  NotaryActivityInvoiceLink,
  NotaryActivityRecord,
} from '../src/shared/monthlyReportTypes';
import type { NotaryDocument } from '../src/shared/types';

function makeActivity(overrides: Partial<NotaryActivityRecord>): NotaryActivityRecord {
  return {
    id: 'act_1',
    categoryId: 'NOTARIAL_DEED',
    quantity: 1,
    activityDate: '2026-10-15',
    activityYear: 2026,
    activityMonth: 10,
    registerNumber: '',
    registerNumbers: [],
    registerScope: 'AKTA_2026',
    entryType: 'AGGREGATE',
    sourceType: 'INVOICE',
    clientReference: 'PT Nusantara',
    description: 'Akta Pendirian',
    verificationStatus: 'CONFIRMED',
    verifiedAt: '2026-10-15T08:00:00.000Z',
    verifiedBy: 'uid_1',
    status: 'ACTIVE',
    version: 1,
    createdAt: '2026-10-15T08:00:00.000Z',
    createdBy: 'uid_1',
    updatedAt: '2026-10-15T08:00:00.000Z',
    updatedBy: 'uid_1',
    ...overrides,
  };
}

function makeInvoiceDoc(overrides: Partial<NotaryDocument>): NotaryDocument {
  return {
    id: 'inv_1',
    accountId: 'uid_1',
    type: 'INVOICE',
    status: 'FINAL',
    letterNumber: 'INV/001/X/2026',
    normalizedLetterNumber: 'INV/001/X/2026',
    clientName: 'PT Nusantara',
    recipientName: 'Notaris',
    city: 'Jakarta',
    documentDate: '2026-10-15',
    items: [{ description: 'Jasa Akta', amount: 5000000 }],
    totalAmount: 5000000,
    terbilang: 'Lima Juta Rupiah',
    subject: 'Akta Pendirian',
    selectedBankIds: [],
    includeStamp: false,
    version: 1,
    createdAt: '2026-10-15T08:00:00.000Z',
    updatedAt: '2026-10-15T08:00:00.000Z',
    finalizedAt: '2026-10-15T08:00:00.000Z',
    ...overrides,
  };
}

test('validateActivityQuantity rejects negative, float, NaN, and oversized values', () => {
  assert.equal(validateActivityQuantity(0).valid, true);
  assert.equal(validateActivityQuantity(52).valid, true);
  assert.equal(validateActivityQuantity(-1).valid, false);
  assert.equal(validateActivityQuantity(1.5).valid, false);
  assert.equal(validateActivityQuantity(Number.NaN).valid, false);
  assert.equal(validateActivityQuantity(100000).valid, false);
});

test('formatActivityCountTerbilang formats pure count without Rupiah', () => {
  assert.equal(formatActivityCountTerbilang(0), 'nol');
  assert.equal(formatActivityCountTerbilang(1), 'satu');
  assert.equal(formatActivityCountTerbilang(11), 'sebelas');
  assert.equal(formatActivityCountTerbilang(52), 'lima puluh dua');
  assert.equal(formatActivityCountTerbilang(125), 'seratus dua puluh lima');
  assert.equal(formatActivityCountTerbilang(52).toLowerCase().includes('rupiah'), false);
});

test('formatZeroCategoryDisplay supports all 7 Nihil presets', () => {
  assert.equal(formatZeroCategoryDisplay('DASH_NIHIL_AKTA', 'Akta'), '-(Nihil) Akta');
  assert.equal(formatZeroCategoryDisplay('DASH_SPACE_NIHIL_AKTA', 'Akta'), '- (Nihil) Akta');
  assert.equal(formatZeroCategoryDisplay('ZERO_NIHIL_AKTA', 'Akta'), '0 (Nihil) Akta');
  assert.equal(formatZeroCategoryDisplay('NIHIL_ONLY', 'Akta'), 'Nihil');
  assert.equal(formatZeroCategoryDisplay('ZERO_NOL_AKTA', 'Akta'), '0 (nol) Akta');
  assert.equal(formatZeroCategoryDisplay('ZERO_AKTA', 'Akta'), '0 Akta');
  assert.equal(formatZeroCategoryDisplay('CUSTOM', 'Akta', 'Kosong (0)'), 'Kosong (0)');

  assert.equal(
    formatCategoryCountForLetter({
      count: 52,
      unit: 'Akta',
      useAutoTerbilang: true,
      zeroValueFormat: 'DASH_NIHIL_AKTA',
    }),
    '52 (lima puluh dua) Akta',
  );
});

test('getMonthlyPeriodBounds calculates exact WIB monthly interval', () => {
  assert.deepEqual(getMonthlyPeriodBounds(2026, 10), {
    periodStart: '2026-10-01',
    periodEndExclusive: '2026-11-01',
    periodLabel: 'Oktober 2026',
  });
  assert.deepEqual(getMonthlyPeriodBounds(2026, 12), {
    periodStart: '2026-12-01',
    periodEndExclusive: '2027-01-01',
    periodLabel: 'Desember 2026',
  });
});

test('calculateMonthlyActivitySummary deduplicates DP/Termin/Pelunasan invoices linked to 1 activity', () => {
  const actShared = makeActivity({ id: 'act_shared', categoryId: 'NOTARIAL_DEED', quantity: 2 });
  const actManual = makeActivity({
    id: 'act_manual',
    categoryId: 'LEGALIZATION',
    quantity: 3,
    sourceType: 'MANUAL',
  });
  const actCancelled = makeActivity({
    id: 'act_cancel',
    categoryId: 'NOTARIAL_DEED',
    quantity: 5,
    status: 'CANCELLED',
  });
  const actPending = makeActivity({
    id: 'act_pending',
    categoryId: 'WAARMERKING',
    quantity: 4,
    verificationStatus: 'PENDING_CONFIRMATION',
  });
  const actDraftOnly = makeActivity({
    id: 'act_draft',
    categoryId: 'PROTEST',
    quantity: 2,
    sourceType: 'INVOICE',
  });

  const docs: NotaryDocument[] = [
    makeInvoiceDoc({ id: 'inv_dp', status: 'FINAL' }),
    makeInvoiceDoc({ id: 'inv_termin', status: 'FINAL' }),
    makeInvoiceDoc({ id: 'inv_pelunasan', status: 'FINAL' }),
    makeInvoiceDoc({ id: 'inv_draft', status: 'DRAFT' }),
  ];

  // 3 invoices (DP + Termin + Pelunasan) linked to the exact same activity -> MUST be counted ONCE (qty 2, NOT 6!)
  const links: NotaryActivityInvoiceLink[] = [
    { id: 'l1', invoiceId: 'inv_dp', activityId: 'act_shared', linkedAt: '', linkedBy: 'u', status: 'ACTIVE' },
    { id: 'l2', invoiceId: 'inv_termin', activityId: 'act_shared', linkedAt: '', linkedBy: 'u', status: 'ACTIVE' },
    { id: 'l3', invoiceId: 'inv_pelunasan', activityId: 'act_shared', linkedAt: '', linkedBy: 'u', status: 'ACTIVE' },
    { id: 'l4', invoiceId: 'inv_draft', activityId: 'act_draft', linkedAt: '', linkedBy: 'u', status: 'ACTIVE' },
  ];

  const allRes = calculateMonthlyActivitySummary({
    year: 2026,
    month: 10,
    sourceMode: 'ALL_CONFIRMED',
    activities: [actShared, actManual, actCancelled, actPending, actDraftOnly],
    invoiceLinks: links,
    documents: docs,
    invoiceReportMetas: [],
  });

  assert.equal(allRes.counts.notarialDeed, 2);
  assert.equal(allRes.counts.legalization, 3);
  assert.equal(allRes.counts.waarmerking, 0); // excluded: pending confirmation
  assert.equal(allRes.counts.protest, 0); // excluded: linked only to DRAFT invoice
  assert.equal(allRes.snapshot.linkedInvoiceCount, 3);

  const invOnlyRes = calculateMonthlyActivitySummary({
    year: 2026,
    month: 10,
    sourceMode: 'INVOICE_ONLY',
    activities: [actShared, actManual],
    invoiceLinks: links,
    documents: docs,
    invoiceReportMetas: [],
  });
  assert.equal(invOnlyRes.counts.notarialDeed, 2);
  assert.equal(invOnlyRes.counts.legalization, 0);

  const manualOnlyRes = calculateMonthlyActivitySummary({
    year: 2026,
    month: 10,
    sourceMode: 'MANUAL_ONLY',
    activities: [actShared, actManual],
    invoiceLinks: links,
    documents: docs,
    invoiceReportMetas: [],
  });
  assert.equal(manualOnlyRes.counts.notarialDeed, 0);
  assert.equal(manualOnlyRes.counts.legalization, 3);
});

test('computeHybridFinalCounts enforces final >= 0 guard', () => {
  const auto = { notarialDeed: 10, legalization: 2, waarmerking: 0, protest: 0 };
  const ok = computeHybridFinalCounts(auto, {
    notarialDeed: 5,
    legalization: -2,
    waarmerking: 1,
    protest: 0,
  });
  assert.deepEqual(ok.negativeCategories, []);
  assert.deepEqual(ok.finalCounts, {
    notarialDeed: 15,
    legalization: 0,
    waarmerking: 1,
    protest: 0,
  });

  const neg = computeHybridFinalCounts(auto, {
    notarialDeed: -12,
    legalization: 0,
    waarmerking: 0,
    protest: 0,
  });
  assert.deepEqual(neg.negativeCategories, ['NOTARIAL_DEED']);
  assert.equal(neg.finalCounts.notarialDeed, 0);
});

test('formatReportNumberPattern & variable interpolation work accurately', () => {
  const num = formatReportNumberPattern({
    pattern: '{sequence}/{officeCode}/{monthRoman}/{year}',
    sequence: 10,
    month: 10,
    year: 2026,
    officeCode: 'NOT',
    padding: 3,
  });
  assert.equal(num, '010/NOT/X/2026');

  const rendered = interpolateMonthlyReportText(
    'Laporan Bulan {monthName} {year} dengan nomor {reportNumber}.',
    { monthName: 'Oktober', year: '2026', reportNumber: num },
  );
  assert.equal(rendered, 'Laporan Bulan Oktober 2026 dengan nomor 010/NOT/X/2026.');

  const unresolved = findUnresolvedTemplateVariables(
    ['Halo {monthName} dan {unknownToken}'],
    { monthName: 'Oktober' },
  );
  assert.deepEqual(unresolved.unknownTokens, ['{unknownToken}']);
  assert.deepEqual(unresolved.emptyTokens, []);
});

test('findPotentialDuplicateRegisterActivities catches same-category same-year register duplicates', () => {
  const existing = [
    makeActivity({
      id: 'act_existing',
      categoryId: 'NOTARIAL_DEED',
      activityYear: 2026,
      registerScope: buildRegisterScope('NOTARIAL_DEED', 2026),
      registerNumber: '12',
      registerNumbers: ['12', '13'],
    }),
  ];

  const dup = findPotentialDuplicateRegisterActivities({
    activities: existing,
    categoryId: 'NOTARIAL_DEED',
    registerScope: buildRegisterScope('NOTARIAL_DEED', 2026),
    registerNumbers: ['13'],
  });
  assert.equal(dup.length, 1);

  const differentCat = findPotentialDuplicateRegisterActivities({
    activities: existing,
    categoryId: 'LEGALIZATION',
    registerScope: buildRegisterScope('LEGALIZATION', 2026),
    registerNumbers: ['13'],
  });
  assert.equal(differentCat.length, 0);
});

test('selectActiveReportForPeriod and drift detection behave deterministically', () => {
  const base = {
    reportYear: 2026,
    reportMonth: 10,
    entryMode: 'AUTOMATIC' as const,
    automaticCounts: { notarialDeed: 1, legalization: 0, waarmerking: 0, protest: 0 },
    finalizedAt: '2026-11-02T10:00:00.000Z',
    isActiveVersion: true,
    revisionNumber: 0,
    status: 'FINAL' as const,
  } as MonthlyReportRecord;

  const rev1 = {
    ...base,
    id: 'rep_v1',
    isActiveVersion: false,
    revisionNumber: 0,
  } as MonthlyReportRecord;

  const rev2 = {
    ...base,
    id: 'rep_v2',
    isActiveVersion: true,
    revisionNumber: 1,
  } as MonthlyReportRecord;

  const active = selectActiveReportForPeriod([rev1, rev2], 2026, 10);
  assert.equal(active?.id, 'rep_v2');

  const driftedAct = makeActivity({
    activityYear: 2026,
    activityMonth: 10,
    quantity: 3,
    sourceType: 'MANUAL',
  });
  const currentCalc = calculateMonthlyActivitySummary({
    year: 2026,
    month: 10,
    sourceMode: 'ALL_CONFIRMED',
    activities: [driftedAct],
    invoiceLinks: [],
    documents: [],
    invoiceReportMetas: [],
  });
  assert.equal(hasSourceActivitiesDriftedSinceFinal(rev2, currentCalc), true);
});

test('generateMonthlyReportPdfBytes produces valid A4 PDF bytes', async () => {
  const profile = {
    fullName: 'Dr. Contoh Notaris, S.H., M.Kn.',
    titleRegion: 'Notaris Kota Bandung',
    skText: 'SK Menteri Hukum dan HAM RI',
    skNumber: 'AHU-001.AH.02.01-2020',
    city: 'Bandung',
  };
  const tpl = createDefaultMonthlyReportTemplate(profile);

  const pdfBytes = await generateMonthlyReportPdfBytes({
    profile,
    letterhead: tpl.letterheadConfig,
    reportNumber: '010/NOT/X/2026',
    reportMonth: 10,
    reportYear: 2026,
    reportDate: '2026-11-02',
    city: 'Bandung',
    attachmentCount: 1,
    attachmentLabel: '1 (satu) berkas',
    subjectLine1: tpl.subjectLine1,
    subjectLine2: tpl.subjectLine2,
    recipient: {
      recipientName: 'Ketua Majelis Pengawas Daerah Notaris',
      position: 'Ketua',
      institution: 'Majelis Pengawas Daerah Notaris',
      region: 'Kota Bandung',
      address: 'Jl. Merdeka No. 1',
      city: 'Bandung',
      province: 'Jawa Barat',
      postalCode: '40111',
    },
    openingSalutation: tpl.openingSalutation,
    openingParagraph: tpl.openingParagraph,
    counts: { notarialDeed: 52, legalization: 0, waarmerking: 0, protest: 0 },
    categoryLabels: tpl.categoryLabels,
    categoryUnits: tpl.categoryUnits,
    categoryOrder: tpl.categoryOrder,
    showTotalRow: false,
    totalRowLabel: tpl.totalRowLabel,
    useAutoTerbilang: true,
    manualTerbilangOverrides: {},
    zeroValueFormat: 'DASH_NIHIL_AKTA',
    customZeroValueText: '-(Nihil) Akta',
    closingParagraph: tpl.closingParagraph,
    signatureConfig: tpl.signatureConfig,
    stampConfig: tpl.stampConfig,
    footerConfig: tpl.footerConfig,
    pageLayout: tpl.pageLayout,
    includeActivityRecapPage: true,
    recapActivities: [makeActivity({ quantity: 52 })],
  });

  assert.ok(pdfBytes instanceof Uint8Array);
  assert.ok(pdfBytes.length > 1000);
  const header = new TextDecoder().decode(pdfBytes.subarray(0, 5));
  assert.equal(header, '%PDF-');
});

test('generateMonthlyReportPdfBytes renders enlarged clipped PNG stamp cleanly without errors', async () => {
  const profile = {
    fullName: 'Dr. Contoh Notaris, S.H., M.Kn.',
    titleRegion: 'Notaris Kota Bandung',
    skText: 'SK Menteri Hukum dan HAM RI',
    skNumber: 'AHU-001.AH.02.01-2020',
    city: 'Bandung',
  };
  const tpl = createDefaultMonthlyReportTemplate(profile);
  assert.equal(tpl.stampConfig.widthPt, 195);
  assert.equal(tpl.stampConfig.opacity, 1);
  assert.equal(tpl.signatureConfig.signatureSpaceHeight, 96);

  // Minimal valid 1x1 white PNG
  const png1x1 = Uint8Array.from(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
      'base64',
    ),
  );

  const pdfBytes = await generateMonthlyReportPdfBytes({
    profile,
    letterhead: tpl.letterheadConfig,
    reportNumber: '011/NOT/X/2026',
    reportMonth: 10,
    reportYear: 2026,
    reportDate: '2026-11-02',
    city: 'Bandung',
    attachmentCount: 1,
    attachmentLabel: '1 (satu) berkas',
    subjectLine1: tpl.subjectLine1,
    subjectLine2: tpl.subjectLine2,
    recipient: {
      recipientName: 'Ketua Majelis Pengawas Daerah Notaris',
      position: 'Ketua',
      institution: 'Majelis Pengawas Daerah Notaris',
      region: 'Kota Bandung',
      address: 'Jl. Merdeka No. 1',
      city: 'Bandung',
      province: 'Jawa Barat',
      postalCode: '40111',
    },
    openingSalutation: tpl.openingSalutation,
    openingParagraph: tpl.openingParagraph,
    counts: { notarialDeed: 12, legalization: 2, waarmerking: 0, protest: 0 },
    categoryLabels: tpl.categoryLabels,
    categoryUnits: tpl.categoryUnits,
    categoryOrder: tpl.categoryOrder,
    showTotalRow: false,
    totalRowLabel: tpl.totalRowLabel,
    useAutoTerbilang: true,
    manualTerbilangOverrides: {},
    zeroValueFormat: 'DASH_NIHIL_AKTA',
    customZeroValueText: '-(Nihil) Akta',
    closingParagraph: tpl.closingParagraph,
    signatureConfig: tpl.signatureConfig,
    stampConfig: {
      ...tpl.stampConfig,
      mode: 'EXISTING_OFFICE_STAMP',
      widthPt: 250,
      opacity: 1,
    },
    stampBytes: png1x1,
    stampDimensions: { width: 600, height: 280 },
    footerConfig: tpl.footerConfig,
    pageLayout: tpl.pageLayout,
  });

  assert.ok(pdfBytes instanceof Uint8Array);
  assert.ok(pdfBytes.length > 1000);
  const header = new TextDecoder().decode(pdfBytes.subarray(0, 5));
  assert.equal(header, '%PDF-');
});

test('cleanStampRgbaPixels removes horizontal gray artifact lines and trims excess top whitespace while preserving stamp ink', () => {
  const width = 200;
  const height = 140;
  const rgba = new Uint8ClampedArray(width * height * 4);
  // Fill with pure white paper
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 255;
    rgba[i + 1] = 255;
    rgba[i + 2] = 255;
    rgba[i + 3] = 255;
  }

  // Isolated 4x4 (16px) high-DPI red dust speck in blank top area (y=10..13)
  for (let y = 10; y <= 13; y += 1) {
    for (let x = 50; x <= 53; x += 1) {
      const idx = (y * width + x) * 4;
      rgba[idx] = 220;
      rgba[idx + 1] = 40;
      rgba[idx + 2] = 40;
      rgba[idx + 3] = 255;
    }
  }

  // Full-width horizontal gray artifact line at y=28 (20% from top)
  for (let x = 0; x < width; x += 1) {
    const idx = (28 * width + x) * 4;
    rgba[idx] = 200;
    rgba[idx + 1] = 200;
    rgba[idx + 2] = 200;
    rgba[idx + 3] = 255;
  }

  // Real red seal + black signature block occupying y=45..125, x=30..170
  let expectedRed = 0;
  for (let y = 45; y <= 125; y += 1) {
    for (let x = 60; x <= 140; x += 1) {
      const dx = x - 100;
      const dy = y - 85;
      const dist = Math.hypot(dx, dy);
      if (dist >= 34 && dist <= 38) {
        const idx = (y * width + x) * 4;
        rgba[idx] = 215;
        rgba[idx + 1] = 20;
        rgba[idx + 2] = 20;
        rgba[idx + 3] = 255;
        expectedRed += 1;
      }
    }
  }

  const cleaned = cleanStampRgbaPixels(rgba, width, height);
  assert.equal(cleaned.modified, true);
  // Excess top whitespace + gray line + isolated dust speck should all be trimmed away
  assert.ok(cleaned.height < 95, `Expected trimmed height < 95, got ${cleaned.height}`);

  // Verify zero horizontal gray lines remain and 100% of red seal pixels are preserved
  let remainingRed = 0;
  let remainingGrayLineRows = 0;
  for (let y = 0; y < cleaned.height; y += 1) {
    let grayRow = 0;
    for (let x = 0; x < cleaned.width; x += 1) {
      const i = (y * cleaned.width + x) * 4;
      const r = cleaned.data[i];
      const g = cleaned.data[i + 1];
      const b = cleaned.data[i + 2];
      const a = cleaned.data[i + 3];
      if (a > 24 && r - g > 80 && r - b > 80) remainingRed += 1;
      if (a > 24 && Math.abs(r - g) < 15 && Math.abs(g - b) < 15 && r < 235 && r > 90) {
        grayRow += 1;
      }
    }
    if (grayRow > cleaned.width * 0.45) remainingGrayLineRows += 1;
  }

  assert.equal(remainingGrayLineRows, 0);
  assert.equal(remainingRed, expectedRed);
});


