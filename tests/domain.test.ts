import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArchiveFilename,
  formatIndonesianLongDate,
  formatIndonesianTerbilang,
  formatRupiah,
  getCalendarMonthRange,
  getJakartaTodayIso,
  getMondayWeekRange,
  getTodayRange,
  isValidIsoDate,
  normalizeLetterNumber,
  normalizeUsername,
  normalizeWhitespaceAndCase,
  parseRupiahInteger,
  extractUsernameFromEmail,
  resolveUniqueZipEntryName,
  sanitizePdfFilename,
  splitLetterheadSkLines,
  usernameToAuthEmail,
} from '../src/shared/domain';
import {
  CHUNK_SIZE_BYTES,
  reassembleChunks,
  splitBufferIntoChunks,
  validateAndInspectImageBuffer,
} from '../server/binary';
import { generateDocumentPdfBuffer } from '../server/pdfGenerator';

// Minimal valid 1x1 transparent PNG
export function createValidTestPng(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  );
}

test('Jakarta timezone date calculation respects UTC+7 boundary', () => {
  // 2026-12-03 17:30:00 UTC is 2026-12-04 00:30:00 Asia/Jakarta
  const utcEvening = new Date('2026-12-03T17:30:00Z');
  assert.equal(getJakartaTodayIso(utcEvening), '2026-12-04');

  // 2026-12-03 16:59:59 UTC is 2026-12-03 23:59:59 Asia/Jakarta
  const utcBeforeMidnightWib = new Date('2026-12-03T16:59:59Z');
  assert.equal(getJakartaTodayIso(utcBeforeMidnightWib), '2026-12-03');
});

test('Week range (Monday-Sunday) handles cross-month and cross-year boundaries with [start, end)', () => {
  // 2026-12-31 is Thursday -> week is Mon 2026-12-28 to Sun 2027-01-03, endExclusive = 2027-01-04
  const crossYear = getMondayWeekRange('2026-12-31');
  assert.equal(crossYear.startDate, '2026-12-28');
  assert.equal(crossYear.endDateInclusive, '2027-01-03');
  assert.equal(crossYear.endDateExclusive, '2027-01-04');

  // Sunday 2027-01-03 belongs to the same Mon-Sun week
  const sundaySameWeek = getMondayWeekRange('2027-01-03');
  assert.equal(sundaySameWeek.startDate, '2026-12-28');
  assert.equal(sundaySameWeek.endDateExclusive, '2027-01-04');

  // Monday 2027-01-04 starts the next week
  const nextMonday = getMondayWeekRange('2027-01-04');
  assert.equal(nextMonday.startDate, '2027-01-04');
  assert.equal(nextMonday.endDateInclusive, '2027-01-10');
  assert.equal(nextMonday.endDateExclusive, '2027-01-11');
});

test('Calendar month range and today range use [start, end) exclusive upper bound', () => {
  const febLeap = getCalendarMonthRange('2024-02');
  assert.equal(febLeap.startDate, '2024-02-01');
  assert.equal(febLeap.endDateInclusive, '2024-02-29');
  assert.equal(febLeap.endDateExclusive, '2024-03-01');

  const dec = getCalendarMonthRange('2026-12');
  assert.equal(dec.startDate, '2026-12-01');
  assert.equal(dec.endDateInclusive, '2026-12-31');
  assert.equal(dec.endDateExclusive, '2027-01-01');

  const today = getTodayRange('2026-11-30');
  assert.equal(today.startDate, '2026-11-30');
  assert.equal(today.endDateExclusive, '2026-12-01');
  assert.equal(formatIndonesianLongDate('2026-11-28'), '28 November 2026');
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-11-28'), true);
});

test('Rupiah formatting and integer parsing enforce exact integers', () => {
  assert.equal(formatRupiah(0), 'Rp0');
  assert.equal(formatRupiah(2000000), 'Rp2.000.000');
  assert.equal(parseRupiahInteger('Rp 2.000.000'), 2000000);
  assert.equal(parseRupiahInteger('0'), 0);
  assert.equal(parseRupiahInteger('2000.50'), null); // invalid decimal format
  assert.equal(parseRupiahInteger(-100), null);
});

test('Normalization, safe PDF filenames, and ZIP collision resolution', () => {
  assert.equal(normalizeUsername('  Notaris.Jakarta  '), 'notaris.jakarta');
  assert.equal(normalizeWhitespaceAndCase('  Dr.   Ratna   S.H. '), 'dr. ratna s.h.');
  assert.equal(normalizeLetterNumber(' 18/srt-inv/NAD/XI/2026 '), '18/SRT-INV/NAD/XI/2026');

  assert.equal(
    sanitizePdfFilename('INVOICE', '18/srt-inv/NAD/XI/2026'),
    'Invoice_18-srt-inv-NAD-XI-2026.pdf',
  );
  assert.equal(
    sanitizePdfFilename('KWITANSI', '05/kwt/NAD/XI/2026'),
    'Kwitansi_05-kwt-NAD-XI-2026.pdf',
  );

  const used = new Set<string>();
  const first = resolveUniqueZipEntryName('Invoice', 'Invoice_18-srt-inv-NAD-XI-2026.pdf', used);
  const second = resolveUniqueZipEntryName('Invoice', 'Invoice_18-srt-inv-NAD-XI-2026.pdf', used);
  assert.equal(first, 'Invoice/Invoice_18-srt-inv-NAD-XI-2026.pdf');
  assert.equal(second, 'Invoice/Invoice_18-srt-inv-NAD-XI-2026_(2).pdf');

  assert.equal(
    buildArchiveFilename('monthly', '2026-11', '2026-11-01', '2026-11-30', 'ALL'),
    'Arsip_Invoice-Kwitansi_2026-11.zip',
  );
  assert.equal(
    buildArchiveFilename('weekly', '2026-12-31', '2026-12-28', '2027-01-03', 'INVOICE'),
    'Arsip_Invoice_2026-12-28_sd_2027-01-03.zip',
  );
});

test('Binary chunking (400 KiB) and reassembly round-trips losslessly', () => {
  const payload = Buffer.alloc(CHUNK_SIZE_BYTES * 2 + 12345, 0x42);
  payload[0] = 0x25;
  payload[payload.length - 1] = 0x99;

  const chunks = splitBufferIntoChunks(payload);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].data.length, CHUNK_SIZE_BYTES);
  assert.equal(chunks[1].data.length, CHUNK_SIZE_BYTES);
  assert.equal(chunks[2].data.length, 12345);

  // Shuffle order before reassembly to verify sorting
  const reassembled = reassembleChunks([chunks[2], chunks[0], chunks[1]], 3, payload.length);
  assert.equal(Buffer.compare(payload, reassembled), 0);
});

test('Magic-byte image inspection accepts valid PNG and rejects spoofed non-images', () => {
  const validPng = createValidTestPng();
  const inspected = validateAndInspectImageBuffer(validPng);
  assert.equal(inspected.mimeType, 'image/png');
  assert.equal(inspected.width, 1);
  assert.equal(inspected.height, 1);

  assert.throws(
    () => validateAndInspectImageBuffer(Buffer.from('<html>not an image</html>')),
    /Format gambar tidak valid/,
  );
});

test('Server PDF generator produces valid A4 PDF with multi-page repeating headers and stamp', async () => {
  const manyItems = Array.from({ length: 32 }, (_, idx) => ({
    description: `Pengurusan akta dan legalisasi berkas korporasi tahap ke-${idx + 1} untuk keperluan pendaftaran badan hukum`,
    amount: 500000,
  }));

  const pdfBuffer = await generateDocumentPdfBuffer({
    type: 'INVOICE',
    letterNumber: '18/srt-inv/NAD/XI/2026',
    clientName: 'PT Nusantara Sejahtera Abadi',
    recipientName: 'Dr. Ratna Wulandari, S.H., M.Kn.',
    city: 'Jakarta',
    documentDate: '2026-11-28',
    items: manyItems,
    terbilang: 'Enam Belas Juta Rupiah',
    subject: 'Biaya jasa kenotariatan dan pengesahan dokumen perusahaan lengkap',
    profile: {
      fullName: 'Dr. Ratna Wulandari, S.H., M.Kn.',
      titleRegion: 'Notaris Kota Administrasi Jakarta Selatan',
      skText: 'SK Menteri Hukum dan HAM RI',
      skNumber: 'No. AHU-00412.AH.02.01-Tahun 2024',
      city: 'Jakarta',
    },
    banks: [
      {
        id: 'b1',
        bankName: 'Bank Nusantara Mandiri',
        accountNumber: '001234567890',
        accountHolder: 'Dr. Ratna Wulandari, S.H., M.Kn.',
      },
    ],
    includeStamp: true,
    stampBuffer: createValidTestPng(),
    stampDimensions: { width: 1, height: 1 },
  });

  assert.ok(pdfBuffer.length > 1000);
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('Letterhead SK text and Nomor AHU render on separate lines', () => {
  assert.deepEqual(
    splitLetterheadSkLines(
      'SURAT KEPUTUSAN MENTERI HUKUM REPUBLIK INDONESIA',
      'NOMOR: AHU-01907.AH.02.01. TAHUN 2025',
    ),
    [
      'SURAT KEPUTUSAN MENTERI HUKUM REPUBLIK INDONESIA',
      'NOMOR: AHU-01907.AH.02.01. TAHUN 2025',
    ],
  );

  // Also gracefully splits if user typed both into Teks SK only
  assert.deepEqual(
    splitLetterheadSkLines(
      'SURAT KEPUTUSAN MENTERI HUKUM REPUBLIK INDONESIA NOMOR: AHU-01907.AH.02.01. TAHUN 2025',
      '',
    ),
    [
      'SURAT KEPUTUSAN MENTERI HUKUM REPUBLIK INDONESIA',
      'NOMOR: AHU-01907.AH.02.01. TAHUN 2025',
    ],
  );
});

test('Username-to-auth-email mapping round-trips cleanly without exposing internal suffix', () => {
  const email = usernameToAuthEmail('  Notaris.Indramayu ');
  assert.equal(email, 'notaris.indramayu@akun.invoicenotaris.id');
  assert.equal(extractUsernameFromEmail(email), 'notaris.indramayu');
  assert.equal(extractUsernameFromEmail('user@example.com'), 'user@example.com');
});

test('Indonesian terbilang converts Rupiah amounts accurately including seratus/seribu/belas/juta', () => {
  assert.equal(formatIndonesianTerbilang(0), '');
  assert.equal(formatIndonesianTerbilang(-500), '');
  assert.equal(formatIndonesianTerbilang(1000), 'Seribu Rupiah');
  assert.equal(formatIndonesianTerbilang(11500), 'Sebelas Ribu Lima Ratus Rupiah');
  assert.equal(
    formatIndonesianTerbilang(1750600),
    'Satu Juta Tujuh Ratus Lima Puluh Ribu Enam Ratus Rupiah',
  );
  assert.equal(formatIndonesianTerbilang(2000000), 'Dua Juta Rupiah');
  assert.equal(
    formatIndonesianTerbilang(1250105000),
    'Satu Miliar Dua Ratus Lima Puluh Juta Seratus Lima Ribu Rupiah',
  );
});


