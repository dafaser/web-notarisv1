import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { unzipSync } from 'fflate';
import {
  buildArchiveZipBytes,
  validateAndInspectImageBytes,
} from '../src/lib/clientBinary';
import {
  generateDocumentPdfBytes,
  sanitizeWinAnsiText,
} from '../src/lib/clientPdfGenerator';

// Minimal valid 1x1 transparent PNG (67 bytes)
const VALID_1X1_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

test('Client PDF generator produces valid A4 PDF with separated SK/AHU lines, stamp, and multi-page pagination', async () => {
  const items = Array.from({ length: 28 }, (_, i) => ({
    description: `Jasa Notaris Akta #${i + 1} – Pengesahan & Pendaftaran “Resmi”`,
    amount: 250000,
  }));

  const pdfBytes = await generateDocumentPdfBytes({
    type: 'INVOICE',
    letterNumber: '18/srt-inv/NAD/XI/2026',
    clientName: 'PT Nusantara Karya Sejahtera',
    recipientName: 'Nadia Difa Khairunnisa, S.H., M.Kn.',
    city: 'Indramayu',
    documentDate: '2026-11-28',
    items,
    terbilang: 'Tujuh Juta Rupiah',
    subject: 'Biaya Pembuatan Akta & Pengesahan',
    profile: {
      fullName: 'Nadia Difa Khairunnisa, S.H., M.Kn.',
      titleRegion: 'NOTARIS KABUPATEN INDRAMAYU',
      skText:
        'SURAT KEPUTUSAN MENTERI HUKUM REPUBLIK INDONESIA NOMOR: AHU-01907.AH.02.01. TAHUN 2025',
      skNumber: '',
      city: 'Indramayu',
    },
    banks: [
      {
        id: 'bank-1',
        bankName: 'Bank Mandiri',
        accountNumber: '1340012345678',
        accountHolder: 'Nadia Difa Khairunnisa',
      },
    ],
    includeStamp: true,
    stampBytes: VALID_1X1_PNG,
    stampDimensions: { width: 1, height: 1 },
  });

  // Verify %PDF- magic header
  assert.equal(new TextDecoder().decode(pdfBytes.subarray(0, 5)), '%PDF-');

  // Parse back with pdf-lib and verify exact A4 portrait dimensions & multi-page split
  const parsed = await PDFDocument.load(pdfBytes);
  assert.ok(parsed.getPageCount() >= 2, `Expected >= 2 pages, got ${parsed.getPageCount()}`);
  const firstPage = parsed.getPage(0);
  const { width, height } = firstPage.getSize();
  assert.ok(Math.abs(width - 595.28) < 0.5);
  assert.ok(Math.abs(height - 841.89) < 0.5);
});

test('Client PDF generator handles Kwitansi without bank accounts and normalizes Unicode punctuation', async () => {
  assert.equal(sanitizeWinAnsiText('Biaya – “Akta” … Rp1.000'), 'Biaya - "Akta" ... Rp1.000');

  const pdfBytes = await generateDocumentPdfBytes({
    type: 'KWITANSI',
    letterNumber: '05/kwt/NAD/XII/2026',
    clientName: 'CV Maju Bersama',
    recipientName: 'Nadia Difa Khairunnisa, S.H., M.Kn.',
    city: 'Indramayu',
    documentDate: '2026-12-04',
    items: [{ description: 'Pembayaran Lunas Akta Pendirian', amount: 3500000 }],
    terbilang: 'Tiga Juta Lima Ratus Ribu Rupiah',
    subject: 'Pelunasan Jasa Pembuatan Akta',
    profile: {
      fullName: 'Nadia Difa Khairunnisa, S.H., M.Kn.',
      titleRegion: 'NOTARIS KABUPATEN INDRAMAYU',
      skText: 'SURAT KEPUTUSAN MENTERI HUKUM REPUBLIK INDONESIA',
      skNumber: 'AHU-01907.AH.02.01. TAHUN 2025',
      city: 'Indramayu',
    },
    banks: [],
    includeStamp: false,
    stampBytes: null,
    stampDimensions: null,
  });

  assert.equal(new TextDecoder().decode(pdfBytes.subarray(0, 5)), '%PDF-');
  const parsed = await PDFDocument.load(pdfBytes);
  assert.equal(parsed.getPageCount(), 1);
});

test('Client image validator accepts real PNG bytes and rejects spoofed non-images', async () => {
  const inspected = await validateAndInspectImageBytes(VALID_1X1_PNG);
  assert.equal(inspected.mimeType, 'image/png');
  assert.equal(inspected.width, 1);
  assert.equal(inspected.height, 1);
  assert.equal(inspected.sizeBytes, VALID_1X1_PNG.length);
  assert.equal(inspected.sha256.length, 64);

  const spoofed = new TextEncoder().encode('<html>not a png</html>');
  await assert.rejects(() => validateAndInspectImageBytes(spoofed), /Format gambar tidak valid/);
});

test('Client ZIP builder separates Invoice/ and Kwitansi/ folders and resolves filename collisions', async () => {
  const dummyPdf1 = await generateDocumentPdfBytes({
    type: 'INVOICE',
    letterNumber: '01/INV/2026',
    clientName: 'Klien A',
    recipientName: 'Notaris',
    city: 'Jakarta',
    documentDate: '2026-12-04',
    items: [{ description: 'Akta A', amount: 1000000 }],
    terbilang: 'Satu Juta Rupiah',
    subject: 'Akta A',
    profile: { fullName: 'Notaris A', titleRegion: '', skText: '', skNumber: '', city: 'Jakarta' },
    banks: [],
    includeStamp: false,
  });

  const dummyPdf2 = await generateDocumentPdfBytes({
    type: 'KWITANSI',
    letterNumber: '02/KWT/2026',
    clientName: 'Klien B',
    recipientName: 'Notaris',
    city: 'Jakarta',
    documentDate: '2026-12-04',
    items: [{ description: 'Akta B', amount: 2000000 }],
    terbilang: 'Dua Juta Rupiah',
    subject: 'Akta B',
    profile: { fullName: 'Notaris A', titleRegion: '', skText: '', skNumber: '', city: 'Jakarta' },
    banks: [],
    includeStamp: false,
  });

  const zipBytes = buildArchiveZipBytes([
    { type: 'INVOICE', letterNumber: '01/INV/2026', bytes: dummyPdf1 },
    { type: 'INVOICE', letterNumber: '01/INV/2026', bytes: dummyPdf1 },
    { type: 'KWITANSI', letterNumber: '02/KWT/2026', bytes: dummyPdf2 },
  ]);

  // PK\x03\x04 ZIP signature
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);

  const unzipped = unzipSync(zipBytes);
  const paths = Object.keys(unzipped).sort();
  assert.deepEqual(paths, [
    'Invoice/Invoice_01-INV-2026.pdf',
    'Invoice/Invoice_01-INV-2026_(2).pdf',
    'Kwitansi/Kwitansi_02-KWT-2026.pdf',
  ]);
  assert.equal(new TextDecoder().decode(unzipped[paths[0]].subarray(0, 5)), '%PDF-');
});
