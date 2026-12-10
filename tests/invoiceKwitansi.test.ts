import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDuplicateDraftPayload,
  buildExtendedArchiveFilename,
  computeOverviewDocumentCounts,
  computeRecentDocuments,
  filterAndSortDocuments,
  filterArchiveFinalDocuments,
  invoiceKwitansiSubRouteToPath,
  parseInvoiceKwitansiLocation,
} from '../src/shared/invoiceKwitansiDomain';
import type { NotaryDocument } from '../src/shared/types';

function makeDoc(overrides: Partial<NotaryDocument> = {}): NotaryDocument {
  return {
    id: overrides.id ?? 'doc_1',
    accountId: 'user_1',
    type: overrides.type ?? 'INVOICE',
    status: overrides.status ?? 'FINAL',
    version: overrides.version ?? 1,
    letterNumber: overrides.letterNumber ?? '001/INV/XII/2026',
    normalizedLetterNumber: (overrides.letterNumber ?? '001/INV/XII/2026').toUpperCase(),
    clientName: overrides.clientName ?? 'PT Maju Bersama',
    recipientName: overrides.recipientName ?? 'Notaris Contoh, S.H., M.Kn.',
    city: overrides.city ?? 'Jakarta',
    documentDate: overrides.documentDate ?? '2026-12-10',
    items: overrides.items ?? [{ description: 'Akta Pendirian PT', amount: 5_000_000 }],
    totalAmount: overrides.totalAmount ?? 5_000_000,
    terbilang: overrides.terbilang ?? 'Lima Juta Rupiah',
    subject: overrides.subject ?? 'Jasa Pembuatan Akta Pendirian PT',
    selectedBankIds: overrides.selectedBankIds ?? ['bank_1'],
    includeStamp: overrides.includeStamp ?? true,
    createdAt: overrides.createdAt ?? '2026-12-10T02:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-10T03:00:00.000Z',
  };
}

test('Routing: /dashboard redirects cleanly to /invoice-kwitansi?tab=overview', () => {
  const parsed = parseInvoiceKwitansiLocation('/dashboard', '');
  assert.ok(parsed);
  assert.equal(parsed.redirectedFromLegacy, true);
  assert.deepEqual(parsed.subRoute, { mode: 'hub', tab: 'overview' });
  assert.equal(invoiceKwitansiSubRouteToPath(parsed.subRoute), '/invoice-kwitansi?tab=overview');
});

test('Routing: /invoice-kwitansi query tabs, new editor, and detail paths parse accurately', () => {
  const tabs = ['overview', 'invoice', 'kwitansi', 'draft', 'archive'] as const;
  for (const tab of tabs) {
    const res = parseInvoiceKwitansiLocation('/invoice-kwitansi', `?tab=${tab}`);
    assert.ok(res);
    assert.deepEqual(res.subRoute, { mode: 'hub', tab });
    assert.equal(invoiceKwitansiSubRouteToPath(res.subRoute), `/invoice-kwitansi?tab=${tab}`);
  }

  const fallback = parseInvoiceKwitansiLocation('/invoice-kwitansi', '?tab=unknown');
  assert.deepEqual(fallback?.subRoute, { mode: 'hub', tab: 'overview' });

  const newKwit = parseInvoiceKwitansiLocation('/invoice-kwitansi/new', '?type=kwitansi');
  assert.deepEqual(newKwit?.subRoute, { mode: 'new', docType: 'KWITANSI' });
  assert.equal(
    invoiceKwitansiSubRouteToPath(newKwit!.subRoute),
    '/invoice-kwitansi/new?type=kwitansi',
  );

  const detail = parseInvoiceKwitansiLocation('/invoice-kwitansi/doc_abc', '');
  assert.deepEqual(detail?.subRoute, {
    mode: 'document',
    documentId: 'doc_abc',
    openMonthlySection: false,
  });

  const legacyDoc = parseInvoiceKwitansiLocation('/documents/doc_xyz', '');
  assert.deepEqual(legacyDoc?.subRoute, {
    mode: 'document',
    documentId: 'doc_xyz',
    openMonthlySection: false,
  });

  const legacyEditor = parseInvoiceKwitansiLocation('/editor', '');
  assert.deepEqual(legacyEditor?.subRoute, { mode: 'new', docType: 'INVOICE' });

  assert.equal(parseInvoiceKwitansiLocation('/financial', ''), null);
});

test('Overview KPI counts separate monthly FINAL documents and all active Drafts', () => {
  const docs: NotaryDocument[] = [
    makeDoc({ id: 'inv_cur_1', type: 'INVOICE', status: 'FINAL', documentDate: '2026-12-05' }),
    makeDoc({ id: 'inv_cur_2', type: 'INVOICE', status: 'FINAL', documentDate: '2026-12-10' }),
    makeDoc({ id: 'inv_prev', type: 'INVOICE', status: 'FINAL', documentDate: '2026-11-28' }),
    makeDoc({ id: 'kwi_cur', type: 'KWITANSI', status: 'FINAL', documentDate: '2026-12-09' }),
    makeDoc({ id: 'inv_draft_cur', type: 'INVOICE', status: 'DRAFT', documentDate: '2026-12-10' }),
    makeDoc({ id: 'inv_draft_old', type: 'INVOICE', status: 'DRAFT', documentDate: '2026-10-01' }),
    makeDoc({ id: 'kwi_draft', type: 'KWITANSI', status: 'DRAFT', documentDate: '2026-12-02' }),
  ];

  const counts = computeOverviewDocumentCounts(docs, '2026-12-10');
  assert.equal(counts.monthlyFinalInvoices, 2);
  assert.equal(counts.monthlyFinalKwitansis, 1);
  assert.equal(counts.monthlyFinalTotal, 3);
  assert.equal(counts.activeDraftInvoices, 2);
  assert.equal(counts.activeDraftKwitansis, 1);
  assert.equal(counts.totalDrafts, 3);
  assert.equal(counts.allFinalInvoices, 3);
  assert.equal(counts.allFinalKwitansis, 1);
});

test('Recent documents return newest updatedAt first up to limit', () => {
  const docs = [
    makeDoc({ id: 'old', updatedAt: '2026-12-01T01:00:00.000Z' }),
    makeDoc({ id: 'newest', updatedAt: '2026-12-10T09:00:00.000Z' }),
    makeDoc({ id: 'mid', updatedAt: '2026-12-05T05:00:00.000Z' }),
  ];
  const recent = computeRecentDocuments(docs, 2);
  assert.deepEqual(
    recent.map((d) => d.id),
    ['newest', 'mid'],
  );
});

test('Duplicating a FINAL document creates a clean Draft payload without id or letterNumber', () => {
  const source = makeDoc({
    id: 'final_1',
    status: 'FINAL',
    type: 'INVOICE',
    letterNumber: '009/INV/XII/2026',
    clientName: 'CV Nusantara',
    documentDate: '2026-11-15',
  });
  const payload = buildDuplicateDraftPayload(source, '2026-12-10');
  assert.equal(payload.id, undefined);
  assert.equal(payload.expectedVersion, undefined);
  assert.equal(payload.letterNumber, '');
  assert.equal(payload.clientName, 'CV Nusantara');
  assert.equal(payload.documentDate, '2026-12-10');
  assert.equal(payload.type, 'INVOICE');
});

test('Filtering & sorting work cleanly for Invoice, Kwitansi, payment status, and monthly report', () => {
  const docs = [
    makeDoc({
      id: 'inv_a',
      type: 'INVOICE',
      status: 'FINAL',
      clientName: 'Alpha Corp',
      totalAmount: 3_000_000,
      documentDate: '2026-12-08',
    }),
    makeDoc({
      id: 'inv_b',
      type: 'INVOICE',
      status: 'FINAL',
      clientName: 'Beta Corp',
      totalAmount: 8_000_000,
      documentDate: '2026-12-10',
    }),
    makeDoc({
      id: 'kwi_a',
      type: 'KWITANSI',
      status: 'FINAL',
      clientName: 'Alpha Corp',
      totalAmount: 3_000_000,
      documentDate: '2026-12-09',
    }),
  ];

  const onlyPaidInvoices = filterAndSortDocuments(docs, {
    docType: 'INVOICE',
    status: 'FINAL',
    paymentStatusFilter: 'LUNAS',
    paymentStatusByInvoiceId: { inv_a: 'LUNAS', inv_b: 'BELUM_DIBAYAR' },
  });
  assert.deepEqual(
    onlyPaidInvoices.map((d) => d.id),
    ['inv_a'],
  );

  const recordedInvoices = filterAndSortDocuments(docs, {
    docType: 'INVOICE',
    monthlyReportFilter: 'RECORDED',
    monthlyRecordedInvoiceIds: new Set(['inv_b']),
  });
  assert.deepEqual(
    recordedInvoices.map((d) => d.id),
    ['inv_b'],
  );

  const sortedByAmountDesc = filterAndSortDocuments(docs, {
    docType: 'INVOICE',
    sortKey: 'amount_desc',
  });
  assert.deepEqual(
    sortedByAmountDesc.map((d) => d.id),
    ['inv_b', 'inv_a'],
  );
});

test('Archive PDF filter supports monthly, weekly, custom range, excludes Drafts, and validates range', () => {
  const docs = [
    makeDoc({ id: 'inv_1', type: 'INVOICE', status: 'FINAL', documentDate: '2026-12-08' }),
    makeDoc({ id: 'kwi_1', type: 'KWITANSI', status: 'FINAL', documentDate: '2026-12-10' }),
    makeDoc({ id: 'draft_1', type: 'INVOICE', status: 'DRAFT', documentDate: '2026-12-10' }),
    makeDoc({ id: 'old_1', type: 'INVOICE', status: 'FINAL', documentDate: '2026-11-20' }),
  ];

  const monthly = filterArchiveFinalDocuments({
    documents: docs,
    mode: 'monthly',
    monthValue: '2026-12',
    weekRefDate: '2026-12-10',
    customStart: '2026-12-01',
    customEnd: '2026-12-10',
    typeFilter: 'ALL',
    jakartaToday: '2026-12-10',
  });
  assert.equal(monthly.valid, true);
  assert.equal(monthly.totalFiles, 2);
  assert.equal(monthly.invoiceCount, 1);
  assert.equal(monthly.kwitansiCount, 1);
  assert.equal(monthly.suggestedFilename, 'Arsip_Invoice-Kwitansi_2026-12.zip');

  const invalidCustom = filterArchiveFinalDocuments({
    documents: docs,
    mode: 'custom',
    monthValue: '2026-12',
    weekRefDate: '2026-12-10',
    customStart: '2026-12-15',
    customEnd: '2026-12-05',
    typeFilter: 'ALL',
    jakartaToday: '2026-12-10',
  });
  assert.equal(invalidCustom.valid, false);
  assert.ok(invalidCustom.error);

  const selectedFilename = buildExtendedArchiveFilename({
    mode: 'custom',
    periodValue: '2026-12-01_2026-12-10',
    startDate: '2026-12-01',
    endDateInclusive: '2026-12-10',
    type: 'INVOICE',
    selectedSubset: true,
  });
  assert.equal(selectedFilename, 'Arsip_Invoice_2026-12-01_sd_2026-12-10_Terpilih.zip');
});
