import { zipSync } from 'fflate';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatIndonesianLongDate, formatIndonesianShortDate, formatRupiah, splitLetterheadSkLines } from '../shared/domain';
import {
  COST_STATUS_LABELS,
  formatIndonesianPercent,
  PAYMENT_STATUS_LABELS,
} from '../shared/financialDomain';
import type { FinancialDashboardSummary, NotaryProfile } from '../shared/types';

export type ReportSectionKey =
  | 'summary'
  | 'invoices'
  | 'modal_items'
  | 'general_expenses'
  | 'category_recap'
  | 'invoice_profits'
  | 'payments'
  | 'profit_margin';

export const ALL_REPORT_SECTIONS: Array<{ key: ReportSectionKey; label: string }> = [
  { key: 'summary', label: 'Ringkasan Keuangan' },
  { key: 'invoices', label: 'Daftar Invoice' },
  { key: 'modal_items', label: 'Rincian Biaya Modal' },
  { key: 'general_expenses', label: 'Pengeluaran Umum' },
  { key: 'category_recap', label: 'Rekapitulasi per Kategori' },
  { key: 'invoice_profits', label: 'Keuntungan per Invoice' },
  { key: 'payments', label: 'Status Pembayaran & Piutang' },
  { key: 'profit_margin', label: 'Profit Margin' },
];

type SheetCell = string | number;

interface SheetDefinition {
  name: string;
  rows: SheetCell[][];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function columnLetters(colIndex: number): string {
  let n = colIndex + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function sanitizeSheetName(raw: string): string {
  return raw.replace(/[:\\/?*\[\]]+/g, ' ').trim().slice(0, 31) || 'Sheet';
}

function buildWorksheetXml(rows: SheetCell[][]): string {
  const rowXml = rows
    .map((row, rIdx) => {
      const cellsXml = row
        .map((cell, cIdx) => {
          const ref = `${columnLetters(cIdx)}${rIdx + 1}`;
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"><v>${cell}</v></c>`;
          }
          const strVal = String(cell ?? '');
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(strVal)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetData>${rowXml}</sheetData></worksheet>`;
}

/**
 * Generates a valid multi-sheet OOXML (.xlsx) workbook using fflate (100% browser & Node compatible).
 */
export function buildMultiSheetXlsxBytes(sheets: SheetDefinition[]): Uint8Array {
  const safeSheets = (sheets.length > 0 ? sheets : [{ name: 'Ringkasan', rows: [['Tidak ada data']] }]).map(
    (s, idx) => ({
      name: sanitizeSheetName(s.name || `Sheet ${idx + 1}`),
      rows: s.rows,
    }),
  );

  const enc = new TextEncoder();
  const files: Record<string, Uint8Array> = {};

  const contentTypeOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('');

  files['[Content_Types].xml'] = enc.encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.workbook+xml"/>` +
      `${contentTypeOverrides}</Types>`,
  );

  files['_rels/.rels'] = enc.encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
  );

  const sheetTags = safeSheets
    .map(
      (s, i) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join('');

  files['xl/workbook.xml'] = enc.encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
      `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>${sheetTags}</sheets></workbook>`,
  );

  const wbRels = safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join('');

  files['xl/_rels/workbook.xml.rels'] = enc.encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels}</Relationships>`,
  );

  safeSheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = enc.encode(buildWorksheetXml(s.rows));
  });

  return zipSync(files, { level: 6 });
}

export function buildReportSheets(
  summary: FinancialDashboardSummary,
  selectedSections: Set<ReportSectionKey>,
  notaryName: string,
): SheetDefinition[] {
  const sheets: SheetDefinition[] = [];

  if (selectedSections.has('summary')) {
    sheets.push({
      name: 'Ringkasan Keuangan',
      rows: [
        ['LAPORAN KEUANGAN INTERNAL - RAHASIA'],
        ['Kantor Notaris', notaryName || 'Kantor Notaris'],
        ['Periode Laporan', summary.rangeLabel],
        [],
        ['Indikator Keuangan', 'Nilai'],
        ['Total Omzet (Invoice Final)', summary.totalRevenue],
        ['Total Biaya Modal', summary.totalModalCost],
        ['Total Pengeluaran Operasional', summary.totalGeneralExpense],
        ['Total Pengeluaran (Modal + Operasional)', summary.totalAllExpenses],
        ['Keuntungan Kotor (Omzet - Modal)', summary.grossProfit],
        ['Keuntungan Bersih (Berdasarkan Biaya Tercatat)', summary.netProfit],
        [
          'Profit Margin (%)',
          summary.profitMarginPercent === null
            ? '—'
            : Number(summary.profitMarginPercent.toFixed(2)),
        ],
        ['Total Invoice Terbit', summary.finalInvoiceCount],
        ['Rata-rata Nilai Invoice', summary.averageInvoiceValue],
        ['Rata-rata Keuntungan Invoice', summary.averageInvoiceProfit],
        ['Total Pembayaran Diterima', summary.totalPaidReceived],
        ['Total Piutang', summary.totalReceivables],
        ['Invoice Belum Lunas', summary.unpaidInvoiceCount],
      ],
    });
  }

  if (selectedSections.has('invoices')) {
    sheets.push({
      name: 'Daftar Invoice',
      rows: [
        [
          'Tanggal Invoice',
          'Nomor Invoice',
          'Nama Klien',
          'Perihal',
          'Total Tagihan',
          'Total Biaya Modal',
          'Keuntungan Invoice',
          'Profit Margin (%)',
          'Status Modal',
          'Status Pembayaran',
        ],
        ...summary.periodInvoices.map((inv) => [
          inv.document.documentDate,
          inv.document.letterNumber,
          inv.document.clientName,
          inv.document.subject,
          inv.document.totalAmount,
          inv.financial.totalCostAmount,
          inv.profit,
          inv.marginPercent === null ? '—' : Number(inv.marginPercent.toFixed(2)),
          COST_STATUS_LABELS[inv.financial.costStatus],
          PAYMENT_STATUS_LABELS[inv.paymentStatus],
        ]),
      ],
    });
  }

  if (selectedSections.has('modal_items')) {
    const rows: SheetCell[][] = [
      ['Tanggal Invoice', 'Nomor Invoice', 'Nama Klien', 'Kategori Biaya', 'Nominal (Rp)', 'Keterangan'],
    ];
    for (const inv of summary.periodInvoices) {
      for (const item of inv.financial.costItems) {
        rows.push([
          inv.document.documentDate,
          inv.document.letterNumber,
          inv.document.clientName,
          item.categoryName,
          item.amount,
          item.note || '',
        ]);
      }
    }
    sheets.push({ name: 'Rincian Biaya Modal', rows });
  }

  if (selectedSections.has('general_expenses')) {
    sheets.push({
      name: 'Pengeluaran Umum',
      rows: [
        ['Tanggal', 'Kategori', 'Nama Pengeluaran', 'Nominal (Rp)', 'Metode Pembayaran', 'Catatan', 'Status'],
        ...summary.periodExpenses.map((e) => [
          e.expenseDate,
          e.categoryName,
          e.name,
          e.amount,
          e.paymentMethod,
          e.note || '',
          e.status,
        ]),
      ],
    });
  }

  if (selectedSections.has('category_recap')) {
    sheets.push({
      name: 'Rekap Kategori',
      rows: [
        ['Kategori Pengeluaran', 'Jenis', 'Total Nominal (Rp)', 'Persentase (%)'],
        ...summary.combinedExpenseBreakdown.map((c) => [
          c.categoryName,
          c.scope === 'MODAL' ? 'Biaya Modal' : c.scope === 'UMUM' ? 'Operasional' : 'Modal & Operasional',
          c.amount,
          Number(c.percentage.toFixed(2)),
        ]),
      ],
    });
  }

  if (selectedSections.has('invoice_profits')) {
    sheets.push({
      name: 'Keuntungan Invoice',
      rows: [
        ['Nomor Invoice', 'Klien', 'Omzet', 'Biaya Modal', 'Keuntungan', 'Label Estimasi', 'Rugi?'],
        ...summary.periodInvoices.map((inv) => [
          inv.document.letterNumber,
          inv.document.clientName,
          inv.document.totalAmount,
          inv.financial.totalCostAmount,
          inv.profit,
          inv.isEstimatedProfit ? 'Estimasi' : 'Lengkap',
          inv.isLoss ? 'Ya' : 'Tidak',
        ]),
      ],
    });
  }

  if (selectedSections.has('payments')) {
    sheets.push({
      name: 'Pembayaran & Piutang',
      rows: [
        ['Nomor Invoice', 'Klien', 'Total Tagihan', 'Dibayar', 'Sisa Piutang', 'Status Pembayaran'],
        ...summary.periodInvoices.map((inv) => [
          inv.document.letterNumber,
          inv.document.clientName,
          inv.document.totalAmount,
          inv.paidAmount,
          inv.remainingReceivable,
          PAYMENT_STATUS_LABELS[inv.paymentStatus],
        ]),
      ],
    });
  }

  if (selectedSections.has('profit_margin')) {
    sheets.push({
      name: 'Profit Margin',
      rows: [
        ['Nomor Invoice', 'Klien', 'Omzet', 'Keuntungan', 'Profit Margin (%)'],
        ...summary.periodInvoices.map((inv) => [
          inv.document.letterNumber,
          inv.document.clientName,
          inv.document.totalAmount,
          inv.profit,
          inv.marginPercent === null ? '—' : Number(inv.marginPercent.toFixed(2)),
        ]),
      ],
    });
  }

  return sheets;
}

export function buildFinancialCsvBytes(
  summary: FinancialDashboardSummary,
  selectedSections: Set<ReportSectionKey>,
  notaryName: string,
): Uint8Array {
  const sheets = buildReportSheets(summary, selectedSections, notaryName);
  const lines: string[] = [];

  const escapeCsv = (val: SheetCell): string => {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  sheets.forEach((sheet, idx) => {
    if (idx > 0) lines.push('');
    lines.push(escapeCsv(`=== ${sheet.name.toUpperCase()} ===`));
    for (const row of sheet.rows) {
      lines.push(row.map(escapeCsv).join(','));
    }
  });

  // UTF-8 BOM for clean Excel opening in Indonesian locale
  return new TextEncoder().encode(`\uFEFF${lines.join('\r\n')}`);
}

function safeWinAnsi(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '-')
    .trim();
}

export async function generateInternalFinancialReportPdfBytes(
  summary: FinancialDashboardSummary,
  selectedSections: Set<ReportSectionKey>,
  profile: NotaryProfile,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 46;
  const contentWidth = pageWidth - marginX * 2;
  const ink = rgb(0.09, 0.16, 0.23);
  const muted = rgb(0.35, 0.42, 0.48);
  const teal = rgb(0.07, 0.41, 0.37);
  const red = rgb(0.6, 0.11, 0.11);

  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 48;

  // Notary Letterhead Header
  const headerName = safeWinAnsi((profile.fullName || 'KANTOR NOTARIS & PPAT').toUpperCase());
  const headerWidth = bold.widthOfTextAtSize(headerName, 13);
  page.drawText(headerName, {
    x: Math.max(marginX, (pageWidth - headerWidth) / 2),
    y,
    size: 13,
    font: bold,
    color: ink,
  });
  y -= 16;

  if (profile.titleRegion.trim()) {
    const t = safeWinAnsi(profile.titleRegion);
    const w = regular.widthOfTextAtSize(t, 9.5);
    page.drawText(t, { x: Math.max(marginX, (pageWidth - w) / 2), y, size: 9.5, font: regular, color: muted });
    y -= 13;
  }
  for (const skLine of splitLetterheadSkLines(profile.skText, profile.skNumber)) {
    const t = safeWinAnsi(skLine);
    const w = regular.widthOfTextAtSize(t, 8.5);
    page.drawText(t, { x: Math.max(marginX, (pageWidth - w) / 2), y, size: 8.5, font: regular, color: muted });
    y -= 12;
  }

  y -= 4;
  page.drawLine({
    start: { x: marginX, y },
    end: { x: pageWidth - marginX, y },
    thickness: 1.4,
    color: ink,
  });
  y -= 22;

  const reportTitle = 'Laporan Keuangan Internal - Rahasia';
  const rtW = bold.widthOfTextAtSize(reportTitle, 13.5);
  page.drawText(reportTitle, {
    x: (pageWidth - rtW) / 2,
    y,
    size: 13.5,
    font: bold,
    color: red,
  });
  y -= 16;

  const subtitle = safeWinAnsi(
    `Periode: ${summary.rangeLabel}  |  Dicetak: ${formatIndonesianLongDate(new Date().toISOString().slice(0, 10))}`,
  );
  const subW = regular.widthOfTextAtSize(subtitle, 9);
  page.drawText(subtitle, {
    x: (pageWidth - subW) / 2,
    y,
    size: 9,
    font: regular,
    color: muted,
  });
  y -= 22;

  const ensureSpace = (needed: number) => {
    if (y - needed < 52) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - 48;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(34);
    page.drawText(safeWinAnsi(title), { x: marginX, y, size: 11, font: bold, color: teal });
    y -= 6;
    page.drawLine({
      start: { x: marginX, y },
      end: { x: pageWidth - marginX, y },
      thickness: 0.7,
      color: rgb(0.82, 0.86, 0.9),
    });
    y -= 14;
  };

  const drawKeyValueRow = (label: string, val: string, isBold = false) => {
    ensureSpace(16);
    const f = isBold ? bold : regular;
    page.drawText(safeWinAnsi(label), { x: marginX, y, size: 9.5, font: f, color: ink });
    const cleanV = safeWinAnsi(val);
    const vW = f.widthOfTextAtSize(cleanV, 9.5);
    page.drawText(cleanV, { x: pageWidth - marginX - vW, y, size: 9.5, font: f, color: ink });
    y -= 15;
  };

  if (selectedSections.has('summary') || selectedSections.has('profit_margin')) {
    drawSectionHeading('Ringkasan Keuangan Periode');
    drawKeyValueRow('Total Omzet (Invoice Final)', formatRupiah(summary.totalRevenue), true);
    drawKeyValueRow('Total Biaya Modal', formatRupiah(summary.totalModalCost));
    drawKeyValueRow('Total Pengeluaran Operasional', formatRupiah(summary.totalGeneralExpense));
    drawKeyValueRow('Total Pengeluaran (Modal + Operasional)', formatRupiah(summary.totalAllExpenses));
    drawKeyValueRow('Keuntungan Kotor', formatRupiah(summary.grossProfit));
    drawKeyValueRow('Keuntungan Bersih (Berdasarkan Biaya Tercatat)', formatRupiah(summary.netProfit), true);
    drawKeyValueRow(
      'Profit Margin',
      summary.profitMarginPercent === null
        ? '-'
        : `${formatIndonesianPercent(summary.profitMarginPercent)}%`,
    );
    drawKeyValueRow('Jumlah Invoice Final Terbit', `${summary.finalInvoiceCount} dokumen`);
    drawKeyValueRow('Rata-rata Nilai Invoice', formatRupiah(summary.averageInvoiceValue));
    drawKeyValueRow('Rata-rata Keuntungan Invoice', formatRupiah(summary.averageInvoiceProfit));
    y -= 8;
  }

  if (selectedSections.has('payments')) {
    drawSectionHeading('Ringkasan Pembayaran & Piutang');
    drawKeyValueRow('Total Pembayaran Diterima', formatRupiah(summary.totalPaidReceived), true);
    drawKeyValueRow('Total Piutang Tersisa', formatRupiah(summary.totalReceivables));
    drawKeyValueRow('Jumlah Invoice Belum Lunas', `${summary.unpaidInvoiceCount} invoice`);
    y -= 8;
  }

  if (selectedSections.has('category_recap') && summary.combinedExpenseBreakdown.length > 0) {
    drawSectionHeading('Rekapitulasi Pengeluaran per Kategori');
    for (const cat of summary.combinedExpenseBreakdown) {
      drawKeyValueRow(
        `${cat.categoryName} (${cat.scope})`,
        `${formatRupiah(cat.amount)} (${formatIndonesianPercent(cat.percentage)}%)`,
      );
    }
    y -= 8;
  }

  if (
    (selectedSections.has('invoices') || selectedSections.has('invoice_profits')) &&
    summary.periodInvoices.length > 0
  ) {
    drawSectionHeading('Rincian Keuangan Invoice Final');
    for (const inv of summary.periodInvoices) {
      ensureSpace(32);
      const headerLine = `${inv.document.letterNumber} - ${inv.document.clientName} (${formatIndonesianShortDate(inv.document.documentDate)})`;
      page.drawText(safeWinAnsi(headerLine).slice(0, 88), {
        x: marginX,
        y,
        size: 9,
        font: bold,
        color: ink,
      });
      y -= 12;
      const metricLine = `Omzet: ${formatRupiah(inv.document.totalAmount)} | Modal: ${formatRupiah(inv.financial.totalCostAmount)} | Laba: ${formatRupiah(inv.profit)} | Dibayar: ${formatRupiah(inv.paidAmount)}`;
      page.drawText(safeWinAnsi(metricLine), {
        x: marginX + 8,
        y,
        size: 8.5,
        font: regular,
        color: muted,
      });
      y -= 14;
    }
    y -= 6;
  }

  if (selectedSections.has('general_expenses') && summary.periodExpenses.length > 0) {
    drawSectionHeading('Daftar Pengeluaran Umum Operasional');
    for (const exp of summary.periodExpenses) {
      ensureSpace(16);
      const label = `${formatIndonesianShortDate(exp.expenseDate)} | ${exp.categoryName} - ${exp.name}`;
      drawKeyValueRow(label.slice(0, 62), formatRupiah(exp.amount));
    }
  }

  // Footer confidential watermark on every page
  const pages = pdf.getPages();
  pages.forEach((p, idx) => {
    const foot = `DOKUMEN INTERNAL KANTOR NOTARIS - RAHASIA   |   Halaman ${idx + 1} dari ${pages.length}`;
    p.drawText(foot, {
      x: marginX,
      y: 26,
      size: 8,
      font: regular,
      color: muted,
    });
  });

  // Ensure contentWidth referenced cleanly
  void contentWidth;

  return pdf.save();
}
