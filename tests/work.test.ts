import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import {
  ALL_WORK_EXCEL_SHEETS,
  buildSingleWorkSummaryPdfBytes,
  buildWorkExcelReportBytes,
  buildWorkReportPdfBytes,
} from '../src/lib/workExport';
import { buildEnrichedFinalInvoices } from '../src/shared/financialDomain';
import type {
  InvoiceFinancial,
  InvoicePayment,
  NotaryDocument,
  NotaryProfile,
  WorkActualCost,
  WorkChecklistItem,
  WorkDocument,
  WorkInvoiceLink,
  WorkItem,
  WorkWorkflow,
} from '../src/shared/types';
import {
  buildDuplicatedWorkDraftPayload,
  calculateWorkFinancialSummary,
  calculateWorkProgress,
  classifyWorkDeadline,
  computeWorkDashboardAndAnalytics,
  createDefaultWorkSettings,
  DEFAULT_REMINDER_CONFIG,
  DEFAULT_VIRTUAL_FOLDERS,
  DEFAULT_WORK_STATUSES,
  enrichAllWorks,
  validateUploadFileBytes,
  validateWorkCostAllocations,
} from '../src/shared/workDomain';

function makeWork(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: overrides.id || 'wrk_1',
    workNumber: overrides.workNumber || 'NTR/WRK/XII/2026/001',
    normalizedWorkNumber: 'NTR/WRK/XII/2026/001',
    workNumberKey: 'NTR_WRK_XII_2026_001',
    workName: overrides.workName || 'Pendirian PT Nusantara Jaya',
    workCategoryId: overrides.workCategoryId || 'wcat_pt',
    workCategoryNameSnapshot: overrides.workCategoryNameSnapshot || 'Pendirian PT',
    workflowId: 'wf_default',
    workflowSnapshot: {
      id: 'wf_default',
      name: 'Workflow Standar Kantor Notaris',
      statusIds: ['st_new', 'st_docs', 'st_in_progress', 'st_done'],
    },
    templateId: '',
    clientId: 'cli_1',
    clientSnapshot: {
      id: 'cli_1',
      clientType: 'COMPANY',
      name: 'PT Nusantara Jaya',
      contactPerson: 'Budi Santoso',
      phone: '08123456789',
      email: 'budi@nusantara.co.id',
      address: 'Jakarta Selatan',
      notes: 'Catatan rahasia klien',
    },
    description: 'Pendirian PT lengkap hingga NIB',
    externalRef: '',
    tags: ['PT', 'OSS'],
    internalNotes: 'Catatan internal rahasia kantor',
    additionalInfo: '',
    specialInstructions: '',
    initialObstacles: '',
    financialInternalNote: '',
    statusId: overrides.statusId || 'st_in_progress',
    statusClassification: overrides.statusClassification || 'ACTIVE',
    priority: overrides.priority || 'NORMAL',
    assigneeId: overrides.assigneeId || 'pic_1',
    receivedDate: overrides.receivedDate || '2026-12-01',
    startDate: overrides.startDate || '2026-12-01',
    targetDate: overrides.targetDate !== undefined ? overrides.targetDate : '2026-12-15',
    followUpDate: '',
    completedAt: overrides.completedAt !== undefined ? overrides.completedAt : null,
    estimatedServiceValue: overrides.estimatedServiceValue ?? 6500000,
    agreedServiceValue: overrides.agreedServiceValue !== undefined ? overrides.agreedServiceValue : 7000000,
    estimatedCostAmount: overrides.estimatedCostAmount ?? 2000000,
    estimatedCostItems: overrides.estimatedCostItems || [
      { id: 'ec1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1500000, note: '' },
      { id: 'ec2', categoryId: 'cat_modal_operasional', categoryName: 'Operasional', amount: 500000, note: '' },
    ],
    progressMode: overrides.progressMode || 'AUTOMATIC',
    manualProgress: overrides.manualProgress ?? 0,
    manualProgressNote: '',
    folderStructure: DEFAULT_VIRTUAL_FOLDERS.map((f) => ({ ...f })),
    reminderConfig: { ...DEFAULT_REMINDER_CONFIG },
    boardOrder: 1,
    isDraft: overrides.isDraft ?? false,
    isArchived: overrides.isArchived ?? false,
    archivedAt: null,
    version: 1,
    createdAt: '2026-12-01T02:00:00.000Z',
    createdBy: 'uid_1',
    updatedAt: overrides.updatedAt || '2026-12-08T04:00:00.000Z',
    updatedBy: 'uid_1',
    ...overrides,
  };
}

function makeChecklist(overrides: Partial<WorkChecklistItem> = {}): WorkChecklistItem {
  return {
    id: overrides.id || 'chk_1',
    workId: overrides.workId || 'wrk_1',
    groupId: 'grp_persyaratan',
    groupName: 'Pengumpulan Persyaratan',
    title: overrides.title || 'KTP & NPWP Pendiri',
    description: '',
    isRequired: overrides.isRequired ?? true,
    requiresVerification: overrides.requiresVerification ?? false,
    status: overrides.status || 'NOT_STARTED',
    assigneeId: 'pic_1',
    dueDate: '',
    completedAt: null,
    documentRefs: [],
    notes: '',
    sortOrder: overrides.sortOrder ?? 1,
    createdAt: '2026-12-01T02:00:00.000Z',
    updatedAt: '2026-12-01T02:00:00.000Z',
  };
}

test('calculateWorkProgress excludes NOT_APPLICABLE, tracks required incomplete items, and clamps MANUAL mode 0-100', () => {
  const list: WorkChecklistItem[] = [
    makeChecklist({ id: '1', status: 'COMPLETED', isRequired: true }),
    makeChecklist({ id: '2', status: 'IN_PROGRESS', isRequired: true }),
    makeChecklist({ id: '3', status: 'NOT_APPLICABLE', isRequired: true }),
    makeChecklist({ id: '4', status: 'COMPLETED', isRequired: false }),
  ];

  const autoRes = calculateWorkProgress({ progressMode: 'AUTOMATIC', manualProgress: 0 }, list);
  assert.equal(autoRes.applicableCount, 3);
  assert.equal(autoRes.completedCount, 2);
  assert.equal(autoRes.percent, 67);
  assert.equal(autoRes.requiredIncompleteCount, 1);

  const manualHigh = calculateWorkProgress({ progressMode: 'MANUAL', manualProgress: 135 }, list);
  assert.equal(manualHigh.percent, 100);

  const manualNeg = calculateWorkProgress({ progressMode: 'MANUAL', manualProgress: -10 }, list);
  assert.equal(manualNeg.percent, 0);
});

test('classifyWorkDeadline accurately classifies all 7 Indonesian WIB deadline states', () => {
  const today = '2026-12-10';

  assert.equal(
    classifyWorkDeadline({ targetDate: '', completedAt: null, statusClassification: 'ACTIVE' }, today, 3).classification,
    'BELUM_ADA_DEADLINE',
  );
  assert.equal(
    classifyWorkDeadline({ targetDate: '2026-12-20', completedAt: null, statusClassification: 'ACTIVE' }, today, 3).classification,
    'AMAN',
  );
  assert.equal(
    classifyWorkDeadline({ targetDate: '2026-12-12', completedAt: null, statusClassification: 'ACTIVE' }, today, 3).classification,
    'MENDEKATI_DEADLINE',
  );
  assert.equal(
    classifyWorkDeadline({ targetDate: '2026-12-10', completedAt: null, statusClassification: 'ACTIVE' }, today, 3).classification,
    'JATUH_TEMPO_HARI_INI',
  );
  const overdue = classifyWorkDeadline({ targetDate: '2026-12-07', completedAt: null, statusClassification: 'ACTIVE' }, today, 3);
  assert.equal(overdue.classification, 'TERLAMBAT');
  assert.equal(overdue.daysToDeadline, -3);

  assert.equal(
    classifyWorkDeadline({ targetDate: '2026-12-15', completedAt: '2026-12-12', statusClassification: 'COMPLETED' }, today, 3).classification,
    'SELESAI_TEPAT_WAKTU',
  );
  assert.equal(
    classifyWorkDeadline({ targetDate: '2026-12-08', completedAt: '2026-12-10', statusClassification: 'COMPLETED' }, today, 3).classification,
    'SELESAI_TERLAMBAT',
  );
});

test('calculateWorkFinancialSummary and validateWorkCostAllocations strictly prevent double-counting and reject over-allocation', () => {
  const overAlloc = validateWorkCostAllocations(1000000, [
    { invoiceId: 'inv_1', amount: 600000 },
    { invoiceId: 'inv_2', amount: 500000 },
  ]);
  assert.equal(overAlloc.valid, false);

  const dupAlloc = validateWorkCostAllocations(1000000, [
    { invoiceId: 'inv_1', amount: 300000 },
    { invoiceId: 'inv_1', amount: 200000 },
  ]);
  assert.equal(dupAlloc.valid, false);

  const validAlloc = validateWorkCostAllocations(1000000, [
    { invoiceId: 'inv_1', amount: 400000 },
    { invoiceId: 'inv_2', amount: 300000 },
  ]);
  assert.equal(validAlloc.valid, true);
  assert.equal(validAlloc.totalAllocated, 700000);
  assert.equal(validAlloc.remainingUnallocated, 300000);

  // Documents: 1 FINAL invoice (7,000,000), 1 DRAFT invoice (5,000,000), 1 FINAL kwitansi (7,000,000)
  const docs: NotaryDocument[] = [
    {
      id: 'inv_final_1',
      accountId: 'uid_1',
      type: 'INVOICE',
      status: 'FINAL',
      version: 1,
      letterNumber: '01/INV/XII/2026',
      normalizedLetterNumber: '01/INV/XII/2026',
      clientName: 'PT Nusantara Jaya',
      recipientName: 'Notaris',
      city: 'Jakarta',
      documentDate: '2026-12-05',
      items: [{ description: 'Jasa Akta PT', amount: 7000000 }],
      totalAmount: 7000000,
      terbilang: 'Tujuh Juta Rupiah',
      subject: 'Pendirian PT',
      selectedBankIds: [],
      includeStamp: false,
      createdAt: '2026-12-05T00:00:00Z',
      updatedAt: '2026-12-05T00:00:00Z',
    },
    {
      id: 'inv_draft_1',
      accountId: 'uid_1',
      type: 'INVOICE',
      status: 'DRAFT',
      version: 1,
      letterNumber: '02/INV/XII/2026',
      normalizedLetterNumber: '02/INV/XII/2026',
      clientName: 'PT Nusantara Jaya',
      recipientName: 'Notaris',
      city: 'Jakarta',
      documentDate: '2026-12-06',
      items: [{ description: 'Tambahan', amount: 5000000 }],
      totalAmount: 5000000,
      terbilang: 'Lima Juta Rupiah',
      subject: 'Draft',
      selectedBankIds: [],
      includeStamp: false,
      createdAt: '2026-12-06T00:00:00Z',
      updatedAt: '2026-12-06T00:00:00Z',
    },
    {
      id: 'kwi_1',
      accountId: 'uid_1',
      type: 'KWITANSI',
      status: 'FINAL',
      version: 1,
      letterNumber: '01/KW/XII/2026',
      normalizedLetterNumber: '01/KW/XII/2026',
      clientName: 'PT Nusantara Jaya',
      recipientName: 'Notaris',
      city: 'Jakarta',
      documentDate: '2026-12-07',
      items: [{ description: 'Pelunasan PT', amount: 7000000 }],
      totalAmount: 7000000,
      terbilang: 'Tujuh Juta Rupiah',
      subject: 'Kwitansi',
      selectedBankIds: [],
      includeStamp: false,
      createdAt: '2026-12-07T00:00:00Z',
      updatedAt: '2026-12-07T00:00:00Z',
    },
  ];

  const invFinancials: InvoiceFinancial[] = [
    {
      invoiceId: 'inv_final_1',
      letterNumber: '01/INV/XII/2026',
      clientName: 'PT Nusantara Jaya',
      subject: 'Pendirian PT',
      documentDate: '2026-12-05',
      documentStatus: 'FINAL',
      revenueAmount: 7000000,
      costItems: [{ id: 'ci_1', categoryId: 'cat_modal_pnbp', categoryName: 'Voucher PNBP', amount: 1500000, note: '' }],
      totalCostAmount: 1500000,
      costStatus: 'LENGKAP',
      internalNote: '',
      version: 1,
      createdAt: '2026-12-05T00:00:00Z',
      updatedAt: '2026-12-05T00:00:00Z',
    },
  ];

  const payments: InvoicePayment[] = [
    {
      id: 'pay_1',
      invoiceId: 'inv_final_1',
      paymentDate: '2026-12-07',
      amount: 4000000,
      paymentMethod: 'Transfer Bank',
      bankAccountId: '',
      bankAccountLabel: '',
      referenceNumber: 'TRF-1',
      note: '',
      status: 'AKTIF',
      createdAt: '2026-12-07T00:00:00Z',
      updatedAt: '2026-12-07T00:00:00Z',
    },
  ];

  const enrichedInvoices = buildEnrichedFinalInvoices(docs, invFinancials, payments);
  const work = makeWork({ estimatedCostAmount: 2000000 });
  const links: WorkInvoiceLink[] = [
    { id: 'inv_final_1', workId: work.id, invoiceId: 'inv_final_1', linkedAt: '', linkedBy: 'uid_1', linkStatus: 'ACTIVE' },
    { id: 'inv_draft_1', workId: work.id, invoiceId: 'inv_draft_1', linkedAt: '', linkedBy: 'uid_1', linkStatus: 'ACTIVE' },
    { id: 'kwi_1', workId: work.id, invoiceId: 'kwi_1', linkedAt: '', linkedBy: 'uid_1', linkStatus: 'ACTIVE' },
  ];

  // WorkActualCost 1,000,000 with 700,000 allocated -> ONLY 300,000 unallocated counts on top of invoice modal (1,500,000)!
  const workActualCosts: WorkActualCost[] = [
    {
      id: 'wac_1',
      workId: work.id,
      categoryId: 'cat_modal_operasional',
      categoryName: 'Operasional',
      name: 'Kurir & Meterai',
      amount: 1000000,
      expenseDate: '2026-12-04',
      paymentMethod: 'Kas',
      note: '',
      proofDocumentId: '',
      invoiceId: 'inv_final_1',
      allocations: [{ invoiceId: 'inv_final_1', amount: 700000 }],
      costStatus: 'TERALOKASI_SEBAGIAN',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const summary = calculateWorkFinancialSummary({
    work,
    invoiceLinks: links,
    enrichedFinalInvoices: enrichedInvoices,
    allDocuments: docs,
    workActualCosts,
    overBudgetWarningPercent: 80,
  });

  // DRAFT & KWITANSI must NOT inflate totalInvoiceFinal
  assert.equal(summary.totalInvoiceFinal, 7000000);
  assert.equal(summary.totalInvoiceDraft, 5000000);
  assert.equal(summary.paymentsReceived, 4000000);
  assert.equal(summary.remainingReceivable, 3000000);
  // 1,500,000 (Invoice modal) + 300,000 (unallocated work cost) = 1,800,000
  assert.equal(summary.totalActualModalCost, 1800000);
  assert.equal(summary.invoiceBasedProfit, 5200000);
  // 1,800,000 / 2,000,000 = 90% (>=80% -> NEAR_LIMIT)
  assert.equal(summary.budgetStatus, 'NEAR_LIMIT');
});

test('computeWorkDashboardAndAnalytics separates receivedDate vs completedAt vs active and handles zero denominator safely', () => {
  const settings = createDefaultWorkSettings();
  const statuses = DEFAULT_WORK_STATUSES.map((s) => ({
    ...s,
    normalizedName: s.name.toUpperCase(),
    isDefault: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  }));

  const w1 = makeWork({
    id: 'w1',
    receivedDate: '2026-11-20',
    completedAt: '2026-12-05',
    targetDate: '2026-12-10',
    statusId: 'st_done',
    statusClassification: 'COMPLETED',
  });
  const w2 = makeWork({
    id: 'w2',
    receivedDate: '2026-12-02',
    completedAt: null,
    targetDate: '2026-12-04',
    statusId: 'st_in_progress',
    statusClassification: 'ACTIVE',
  });
  const wDraft = makeWork({
    id: 'w_draft',
    receivedDate: '2026-12-03',
    isDraft: true,
  });

  const enriched = enrichAllWorks({
    works: [w1, w2, wDraft],
    statuses,
    categories: [],
    assignees: [],
    checklistsByWorkId: {},
    documentsByWorkId: {},
    blockersByWorkId: {},
    invoiceLinks: [],
    workActualCosts: [],
    documents: [],
    invoiceFinancials: [],
    payments: [],
    settings,
    todayWibIso: '2026-12-10',
  });

  const computed = computeWorkDashboardAndAnalytics({
    enrichedWorks: enriched,
    filters: {
      periodPreset: 'CUSTOM',
      customStart: '2026-12-01',
      customEnd: '2026-12-31',
      categoryId: 'ALL',
      statusId: 'ALL',
      priority: 'ALL',
      assigneeId: 'ALL',
      clientSearch: '',
    },
    activitiesByWorkId: {},
    blockersByWorkId: {},
    todayWibIso: '2026-12-10',
  });

  // Draft excluded; only w2 received in Dec; w1 completed in Dec
  assert.equal(computed.kpis.total_works.value, 1);
  assert.equal(computed.kpis.completed_works.value, 1);
  assert.equal(computed.kpis.active_works.value, 1);
  assert.equal(computed.kpis.overdue_works.value, 1);
  assert.equal(computed.analytics.onTimeRatePercent, 100);
  assert.equal(computed.analytics.avgCompletionDays, 15);

  // Zero-denominator period test -> onTimeRatePercent must be null
  const emptyPeriod = computeWorkDashboardAndAnalytics({
    enrichedWorks: enriched,
    filters: {
      periodPreset: 'CUSTOM',
      customStart: '2025-01-01',
      customEnd: '2025-01-31',
      categoryId: 'ALL',
      statusId: 'ALL',
      priority: 'ALL',
      assigneeId: 'ALL',
      clientSearch: '',
    },
    activitiesByWorkId: {},
    blockersByWorkId: {},
    todayWibIso: '2026-12-10',
  });
  assert.equal(emptyPeriod.analytics.onTimeRatePercent, null);
});

test('buildDuplicatedWorkDraftPayload resets operational status/progress and excludes sensitive client notes', () => {
  const src = makeWork({
    statusId: 'st_done',
    statusClassification: 'COMPLETED',
    completedAt: '2026-12-05',
    manualProgress: 100,
  });
  const srcChecklists = [makeChecklist({ id: 'c1', status: 'COMPLETED' })];
  const wf: WorkWorkflow = {
    id: 'wf_default',
    name: 'Workflow Standar',
    description: '',
    statusIds: ['st_new', 'st_done'],
    initialStatusId: 'st_new',
    completedStatusIds: ['st_done'],
    cancelledStatusIds: ['st_cancelled'],
    categoryIds: [],
    isDefault: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  };

  const dup = buildDuplicatedWorkDraftPayload(
    src,
    srcChecklists,
    {
      newWorkName: 'Pendirian PT Baru 2027',
      copyService: true,
      copyDescription: true,
      copyWorkflow: true,
      copyChecklists: true,
      copyEstimatedCosts: true,
      copyServiceValue: true,
      copyFolderStructure: true,
      copyReminderConfig: true,
      copyClientBasicInfo: true,
      explicitDocumentIdsToLink: [],
    },
    wf,
    '2026-12-10',
  );

  assert.equal(dup.workName, 'Pendirian PT Baru 2027');
  assert.equal(dup.statusId, 'st_new');
  assert.equal(dup.statusClassification, 'NOT_STARTED');
  assert.equal(dup.receivedDate, '2026-12-10');
  assert.equal(dup.clientSnapshot.name, 'PT Nusantara Jaya');
  assert.equal(dup.clientSnapshot.notes, '');
  assert.equal(dup.checklists.length, 1);
});

test('validateUploadFileBytes blocks dangerous/spoofed files and accepts valid PDF & PNG magic headers', () => {
  const exeRes = validateUploadFileBytes(
    { name: 'virus.exe', type: 'application/x-msdownload', size: 1024 },
    new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
  );
  assert.equal(exeRes.ok, false);

  const spoofedPdf = validateUploadFileBytes(
    { name: 'palsu.pdf', type: 'application/pdf', size: 1024 },
    new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
  );
  assert.equal(spoofedPdf.ok, false);

  const oversizePdf = validateUploadFileBytes(
    { name: 'besar.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 },
    new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    10,
  );
  assert.equal(oversizePdf.ok, false);

  const validPdf = validateUploadFileBytes(
    { name: 'ktp_direktur.pdf', type: 'application/pdf', size: 2048 },
    new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]),
  );
  assert.equal(validPdf.ok, true);
  assert.equal(validPdf.detectedMime, 'application/pdf');
});

test('Work Excel (8-sheet XLSX) and PDF report builders produce valid binary outputs', async () => {
  const settings = createDefaultWorkSettings();
  const statuses = DEFAULT_WORK_STATUSES.map((s) => ({
    ...s,
    normalizedName: s.name.toUpperCase(),
    isDefault: true,
    isActive: true,
    createdAt: '',
    updatedAt: '',
  }));
  const work = makeWork();
  const enriched = enrichAllWorks({
    works: [work],
    statuses,
    categories: [],
    assignees: [],
    checklistsByWorkId: { [work.id]: [makeChecklist()] },
    documentsByWorkId: {},
    blockersByWorkId: {},
    invoiceLinks: [],
    workActualCosts: [],
    documents: [],
    invoiceFinancials: [],
    payments: [],
    settings,
    todayWibIso: '2026-12-10',
  });
  const computed = computeWorkDashboardAndAnalytics({
    enrichedWorks: enriched,
    filters: {
      periodPreset: 'ALL_TIME',
      customStart: '',
      customEnd: '',
      categoryId: 'ALL',
      statusId: 'ALL',
      priority: 'ALL',
      assigneeId: 'ALL',
      clientSearch: '',
    },
    activitiesByWorkId: {},
    blockersByWorkId: {},
    todayWibIso: '2026-12-10',
  });

  const profile: NotaryProfile = {
    fullName: 'Kantor Notaris Demo, S.H., M.Kn.',
    titleRegion: 'Kota Jakarta Selatan',
    skText: 'SK Menteri Hukum dan HAM RI',
    skNumber: 'AHU-001.AH.02.01',
    city: 'Jakarta',
  };

  const xlsxBytes = buildWorkExcelReportBytes({
    profile,
    computed,
    worksForReport: enriched,
    checklistsByWorkId: { [work.id]: [makeChecklist()] },
    documentsByWorkId: {},
    blockersByWorkId: {},
    activitiesByWorkId: {},
    workActualCosts: [],
    options: {
      selectedSheets: new Set(ALL_WORK_EXCEL_SHEETS.map((s) => s.key)),
      includeFinancial: true,
      includeClientContact: false,
    },
  });
  const unzipped = unzipSync(xlsxBytes);
  assert.ok('xl/workbook.xml' in unzipped);
  assert.ok('xl/worksheets/sheet8.xml' in unzipped);

  const reportPdf = await buildWorkReportPdfBytes({
    profile,
    computed,
    worksForReport: enriched,
    includeFinancial: true,
  });
  assert.equal(new TextDecoder().decode(reportPdf.slice(0, 5)), '%PDF-');

  const singlePdf = await buildSingleWorkSummaryPdfBytes({
    profile,
    enriched: enriched[0],
    checklists: [makeChecklist()],
    documents: [] as WorkDocument[],
    blockers: [],
    notes: [],
    toggles: {
      includeFinancial: true,
      includeCapitalCosts: true,
      includeInternalNotes: false,
    },
  });
  assert.equal(new TextDecoder().decode(singlePdf.slice(0, 5)), '%PDF-');
});
