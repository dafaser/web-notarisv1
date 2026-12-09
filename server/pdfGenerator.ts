import PDFDocument from 'pdfkit';
import {
  calculateItemsTotal,
  formatIndonesianLongDate,
  formatRupiah,
  getDocumentLabels,
  splitLetterheadSkLines,
} from '../src/shared/domain';
import type {
  DocumentLineItem,
  DocumentType,
  FrozenBankAccount,
  NotaryProfile,
} from '../src/shared/types';
import { MAX_PDF_BYTES } from './binary';

export interface PdfRenderInput {
  type: DocumentType;
  letterNumber: string;
  clientName: string;
  recipientName: string;
  city: string;
  documentDate: string;
  items: DocumentLineItem[];
  terbilang: string;
  subject: string;
  profile: NotaryProfile;
  banks: FrozenBankAccount[];
  includeStamp: boolean;
  stampBuffer?: Buffer | null;
  stampDimensions?: { width: number; height: number } | null;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 56;
const MARGIN_TOP = 48;
const MARGIN_BOTTOM = 50;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

const COL_NO_W = 36;
const COL_AMOUNT_W = 128;
const COL_DESC_W = CONTENT_WIDTH - COL_NO_W - COL_AMOUNT_W;

const COLOR_TEXT = '#111827';
const COLOR_MUTED = '#374151';
const COLOR_BORDER = '#1F2937';
const COLOR_TABLE_HEADER_BG = '#D6E7FA';
const COLOR_TABLE_HEADER_TEXT = '#0F172A';
const COLOR_TABLE_BODY_BG = '#FFFFFF';
const COLOR_TABLE_TOTAL_BG = '#E3EDF9';
const COLOR_TABLE_TOTAL_TEXT = '#0F172A';
const COLOR_TABLE_BORDER = '#334E68';

export async function generateDocumentPdfBuffer(input: PdfRenderInput): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margins: {
          top: MARGIN_TOP,
          bottom: MARGIN_BOTTOM,
          left: MARGIN_X,
          right: MARGIN_X,
        },
        autoFirstPage: true,
        compress: true,
        info: {
          Title: `${input.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'} ${input.letterNumber || ''}`.trim(),
          Author: input.profile.fullName || 'Kantor Notaris',
          Subject: input.subject || '',
          Creator: 'Invoice Notaris',
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('error', (err: Error) => reject(err));
      doc.on('end', () => {
        const result = Buffer.concat(chunks);
        if (result.length > MAX_PDF_BYTES) {
          reject(
            new Error(
              `Ukuran PDF (${Math.ceil(result.length / 1024)} KiB) melebihi batas maksimum penyimpanan (${Math.floor(MAX_PDF_BYTES / 1024)} KiB). Perkecil ukuran stempel atau ringkas rincian.`,
            ),
          );
          return;
        }
        resolve(result);
      });

      renderDocumentContent(doc, input);
      doc.end();
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Gagal menghasilkan PDF dokumen.'));
    }
  });
}

function renderDocumentContent(doc: PDFKit.PDFDocument, input: PdfRenderInput): void {
  const labels = getDocumentLabels(input.type);
  const bottomLimit = A4_HEIGHT - MARGIN_BOTTOM;
  let y = MARGIN_TOP;

  // 1. KOP NOTARIS (Header)
  const notaryName = (input.profile.fullName || 'Nama Notaris Belum Diatur').trim();
  const titleRegion = (input.profile.titleRegion || '').trim();
  const skLines = splitLetterheadSkLines(input.profile.skText, input.profile.skNumber);

  doc.fillColor(COLOR_TEXT).font('Times-Bold').fontSize(14);
  doc.text(notaryName.toUpperCase(), MARGIN_X, y, {
    width: CONTENT_WIDTH,
    align: 'center',
    lineGap: 2,
  });
  y = doc.y + 2;

  if (titleRegion) {
    doc.fillColor(COLOR_TEXT).font('Times-Roman').fontSize(10.5);
    doc.text(titleRegion, MARGIN_X, y, {
      width: CONTENT_WIDTH,
      align: 'center',
      lineGap: 1.5,
    });
    y = doc.y + 1;
  }

  if (skLines.length > 0) {
    doc.fillColor(COLOR_MUTED).font('Times-Roman').fontSize(9.5);
    for (const skLine of skLines) {
      doc.text(skLine, MARGIN_X, y, {
        width: CONTENT_WIDTH,
        align: 'center',
        lineGap: 1.5,
      });
      y = doc.y + 1;
    }
    y += 1;
  }

  y += 6;

  // 2. GARIS PEMISAH, JUDUL INVOICE / KWITANSI, & NOMOR SURAT
  doc
    .save()
    .lineWidth(1.6)
    .strokeColor(COLOR_BORDER)
    .moveTo(MARGIN_X, y)
    .lineTo(MARGIN_X + CONTENT_WIDTH, y)
    .stroke();
  doc
    .lineWidth(0.5)
    .moveTo(MARGIN_X, y + 3)
    .lineTo(MARGIN_X + CONTENT_WIDTH, y + 3)
    .stroke()
    .restore();

  y += 16;

  doc.fillColor(COLOR_TEXT).font('Times-Bold').fontSize(14);
  doc.text(labels.title, MARGIN_X, y, {
    width: CONTENT_WIDTH,
    align: 'center',
  });
  y = doc.y + 3;

  doc.fillColor(COLOR_TEXT).font('Times-Roman').fontSize(10.5);
  const displayLetterNo = input.letterNumber.trim() || '-';
  doc.text(`Nomor : ${displayLetterNo}`, MARGIN_X, y, {
    width: CONTENT_WIDTH,
    align: 'center',
  });
  y = doc.y + 18;

  // 3. IDENTITAS KLIEN & PENERIMA PEMBAYARAN
  const metaLabelWidth = 128;
  const metaColonWidth = 12;
  const metaValueWidth = CONTENT_WIDTH - metaLabelWidth - metaColonWidth;

  const drawMetaRow = (label: string, value: string, boldValue: boolean = false) => {
    doc.font('Times-Roman').fontSize(10.5).fillColor(COLOR_TEXT);
    const valueFont = boldValue ? 'Times-Bold' : 'Times-Roman';
    const textVal = value.trim() || '-';

    doc.font(valueFont).fontSize(10.5);
    const valHeight = doc.heightOfString(textVal, { width: metaValueWidth, lineGap: 2 });
    const rowH = Math.max(16, valHeight);

    if (y + rowH > bottomLimit) {
      doc.addPage();
      y = MARGIN_TOP;
    }

    doc.font('Times-Roman').fontSize(10.5).text(label, MARGIN_X, y, {
      width: metaLabelWidth,
    });
    doc.text(':', MARGIN_X + metaLabelWidth, y, {
      width: metaColonWidth,
    });
    doc.font(valueFont).fontSize(10.5).text(textVal, MARGIN_X + metaLabelWidth + metaColonWidth, y, {
      width: metaValueWidth,
      lineGap: 2,
    });

    y += rowH + 5;
  };

  drawMetaRow(labels.clientLabel, input.clientName, true);
  drawMetaRow(labels.recipientLabel, input.recipientName, false);
  y += 10;

  // 4. TABEL RINCIAN: No. | Keterangan | Biaya (dengan header berulang di halaman baru)
  doc.font('Times-Bold').fontSize(10.5);
  const headerTextHeight = doc.currentLineHeight(false);
  doc.font('Times-Roman').fontSize(10.5);
  const bodySingleLineHeight = doc.currentLineHeight(false);
  const bodyTrailingLineGap = doc.currentLineHeight(true) - bodySingleLineHeight;

  const cellPadX = 12;
  const headerPadY = 10;
  const bodyPadY = 12;
  const totalPadY = 10;
  const descLineGap = 2.25; // ~1.33 line-height in PDFKit on 10.5pt Times Roman
  const tableHeaderHeight = Math.round(headerTextHeight + headerPadY * 2);

  const drawTableHeader = () => {
    doc
      .save()
      .fillColor(COLOR_TABLE_HEADER_BG)
      .rect(MARGIN_X, y, CONTENT_WIDTH, tableHeaderHeight)
      .fill()
      .restore();

    doc
      .save()
      .lineWidth(1)
      .strokeColor(COLOR_TABLE_BORDER)
      .rect(MARGIN_X, y, CONTENT_WIDTH, tableHeaderHeight)
      .stroke();

    // Vertical column separators
    doc
      .moveTo(MARGIN_X + COL_NO_W, y)
      .lineTo(MARGIN_X + COL_NO_W, y + tableHeaderHeight)
      .stroke();
    doc
      .moveTo(MARGIN_X + COL_NO_W + COL_DESC_W, y)
      .lineTo(MARGIN_X + COL_NO_W + COL_DESC_W, y + tableHeaderHeight)
      .stroke()
      .restore();

    doc.fillColor(COLOR_TABLE_HEADER_TEXT).font('Times-Bold').fontSize(10.5);
    const headerTextY = y + (tableHeaderHeight - headerTextHeight) / 2;
    doc.text('No.', MARGIN_X + 4, headerTextY, {
      width: COL_NO_W - 8,
      align: 'center',
    });
    doc.text('Keterangan', MARGIN_X + COL_NO_W + cellPadX, headerTextY, {
      width: COL_DESC_W - cellPadX * 2,
      align: 'center',
    });
    doc.text('Biaya', MARGIN_X + COL_NO_W + COL_DESC_W + cellPadX, headerTextY, {
      width: COL_AMOUNT_W - cellPadX * 2,
      align: 'center',
    });

    y += tableHeaderHeight;
  };

  if (y + tableHeaderHeight + 34 > bottomLimit) {
    doc.addPage();
    y = MARGIN_TOP;
  }

  drawTableHeader();

  const itemsToRender: DocumentLineItem[] =
    input.items.length > 0 ? input.items : [{ description: '-', amount: 0 }];

  for (let idx = 0; idx < itemsToRender.length; idx += 1) {
    const item = itemsToRender[idx];
    const descText = (item.description || '-').trim();
    const amountText = formatRupiah(item.amount || 0);

    doc.font('Times-Roman').fontSize(10.5);
    const rawDescHeight = doc.heightOfString(descText, {
      width: COL_DESC_W - cellPadX * 2,
      lineGap: descLineGap,
    });
    const descHeight = Math.max(bodySingleLineHeight, rawDescHeight - bodyTrailingLineGap);
    const amountWidthNeeded = doc.widthOfString(amountText);
    const amountBoxWidth = Math.min(
      COL_AMOUNT_W - 8,
      Math.max(COL_AMOUNT_W - cellPadX * 2, amountWidthNeeded + 2),
    );
    const amountBoxX = MARGIN_X + COL_NO_W + COL_DESC_W + (COL_AMOUNT_W - amountBoxWidth) / 2;
    const rowHeight = Math.max(34, descHeight + bodyPadY * 2);

    // Repeat table header if row doesn't fit on current page
    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      y = MARGIN_TOP;
      drawTableHeader();
    }

    doc
      .save()
      .fillColor(COLOR_TABLE_BODY_BG)
      .rect(MARGIN_X, y, CONTENT_WIDTH, rowHeight)
      .fill()
      .restore();

    doc
      .save()
      .lineWidth(1)
      .strokeColor(COLOR_TABLE_BORDER)
      .rect(MARGIN_X, y, CONTENT_WIDTH, rowHeight)
      .stroke();
    doc
      .moveTo(MARGIN_X + COL_NO_W, y)
      .lineTo(MARGIN_X + COL_NO_W, y + rowHeight)
      .stroke();
    doc
      .moveTo(MARGIN_X + COL_NO_W + COL_DESC_W, y)
      .lineTo(MARGIN_X + COL_NO_W + COL_DESC_W, y + rowHeight)
      .stroke()
      .restore();

    doc.fillColor(COLOR_TEXT).font('Times-Roman').fontSize(10.5);
    doc.text(`${idx + 1}.`, MARGIN_X + 4, y + (rowHeight - bodySingleLineHeight) / 2, {
      width: COL_NO_W - 8,
      align: 'center',
    });
    doc.text(descText, MARGIN_X + COL_NO_W + cellPadX, y + (rowHeight - descHeight) / 2, {
      width: COL_DESC_W - cellPadX * 2,
      align: 'left',
      lineGap: descLineGap,
    });
    doc.text(amountText, amountBoxX, y + (rowHeight - bodySingleLineHeight) / 2, {
      width: amountBoxWidth,
      align: 'center',
      lineBreak: false,
    });

    y += rowHeight;
  }

  // 5. TOTAL & TERBILANG
  const totalAmount = calculateItemsTotal(itemsToRender);
  const totalAmountText = formatRupiah(totalAmount);
  doc.font('Times-Bold').fontSize(10.5);
  const totalAmountWidthNeeded = doc.widthOfString(totalAmountText);
  const totalAmountBoxWidth = Math.min(
    COL_AMOUNT_W - 8,
    Math.max(COL_AMOUNT_W - cellPadX * 2, totalAmountWidthNeeded + 2),
  );
  const totalAmountBoxX =
    MARGIN_X + COL_NO_W + COL_DESC_W + (COL_AMOUNT_W - totalAmountBoxWidth) / 2;
  const totalRowHeight = Math.round(headerTextHeight + totalPadY * 2);
  if (y + totalRowHeight > bottomLimit) {
    doc.addPage();
    y = MARGIN_TOP;
  }

  doc
    .save()
    .fillColor(COLOR_TABLE_TOTAL_BG)
    .rect(MARGIN_X, y, CONTENT_WIDTH, totalRowHeight)
    .fill()
    .restore();

  doc
    .save()
    .lineWidth(1)
    .strokeColor(COLOR_TABLE_BORDER)
    .rect(MARGIN_X, y, CONTENT_WIDTH, totalRowHeight)
    .stroke();
  doc
    .moveTo(MARGIN_X + COL_NO_W + COL_DESC_W, y)
    .lineTo(MARGIN_X + COL_NO_W + COL_DESC_W, y + totalRowHeight)
    .stroke();
  doc
    .lineWidth(1.5)
    .moveTo(MARGIN_X - 0.5, y)
    .lineTo(MARGIN_X + CONTENT_WIDTH + 0.5, y)
    .stroke()
    .restore();

  const totalTextY = y + (totalRowHeight - headerTextHeight) / 2;
  doc.fillColor(COLOR_TABLE_TOTAL_TEXT).font('Times-Bold').fontSize(10.5);
  doc.text('Total', MARGIN_X + cellPadX, totalTextY, {
    width: COL_NO_W + COL_DESC_W - cellPadX * 2,
    align: 'center',
  });
  doc.text(totalAmountText, totalAmountBoxX, totalTextY, {
    width: totalAmountBoxWidth,
    align: 'center',
    lineBreak: false,
  });

  y += totalRowHeight + 12;

  // Terbilang block
  const terbilangValue = input.terbilang.trim() || '-';
  doc.font('Times-Italic').fontSize(10.5);
  const terbilangTextHeight = doc.heightOfString(terbilangValue, {
    width: CONTENT_WIDTH - 76,
    lineGap: 2,
  });
  const terbilangBlockH = Math.max(22, terbilangTextHeight + 10);

  if (y + terbilangBlockH > bottomLimit) {
    doc.addPage();
    y = MARGIN_TOP;
  }

  doc.fillColor(COLOR_TEXT).font('Times-Bold').fontSize(10.5);
  doc.text('Terbilang :', MARGIN_X, y, { width: 70 });
  doc.font('Times-Italic').fontSize(10.5);
  doc.text(terbilangValue, MARGIN_X + 70, y, {
    width: CONTENT_WIDTH - 70,
    lineGap: 2,
  });
  y = Math.max(y + 18, doc.y + 12);

  // 6. PERIHAL
  const subjectValue = input.subject.trim() || '-';
  doc.font('Times-Roman').fontSize(10.5);
  const subjectTextHeight = doc.heightOfString(subjectValue, {
    width: CONTENT_WIDTH - 70,
    lineGap: 2,
  });

  if (y + subjectTextHeight + 12 > bottomLimit) {
    doc.addPage();
    y = MARGIN_TOP;
  }

  doc.fillColor(COLOR_TEXT).font('Times-Bold').fontSize(10.5);
  doc.text('Perihal :', MARGIN_X, y, { width: 70 });
  doc.font('Times-Roman').fontSize(10.5);
  doc.text(subjectValue, MARGIN_X + 70, y, {
    width: CONTENT_WIDTH - 70,
    lineGap: 2,
  });
  y = Math.max(y + 18, doc.y + 16);

  // 7. REKENING PEMBAYARAN (hanya bila ada rekening terpilih)
  if (input.banks.length > 0) {
    const headingHeight = 20;
    if (y + headingHeight + 34 > bottomLimit) {
      doc.addPage();
      y = MARGIN_TOP;
    }

    doc.fillColor(COLOR_TEXT).font('Times-Bold').fontSize(10.5);
    doc.text('Pembayaran melalui transfer ke', MARGIN_X, y, {
      width: CONTENT_WIDTH,
    });
    y = doc.y + 6;

    for (let i = 0; i < input.banks.length; i += 1) {
      const bank = input.banks[i];
      const prefix = input.banks.length > 1 ? `${i + 1}. ` : '';
      const line1 = `${prefix}${bank.bankName.trim()}  ${bank.accountNumber.trim()}`;
      const line2 = `atas nama ${bank.accountHolder.trim()}`;

      doc.font('Times-Bold').fontSize(10.5);
      const line1H = doc.heightOfString(line1, { width: CONTENT_WIDTH - 12, lineGap: 1.5 });
      doc.font('Times-Roman').fontSize(10);
      const line2H = doc.heightOfString(line2, { width: CONTENT_WIDTH - 12, lineGap: 1.5 });
      const bankBlockH = line1H + line2H + 8;

      if (y + bankBlockH > bottomLimit) {
        doc.addPage();
        y = MARGIN_TOP;
      }

      doc.fillColor(COLOR_TEXT).font('Times-Bold').fontSize(10.5);
      doc.text(line1, MARGIN_X + 6, y, {
        width: CONTENT_WIDTH - 12,
        lineGap: 1.5,
      });
      y = doc.y + 1;

      doc.fillColor(COLOR_MUTED).font('Times-Roman').fontSize(10);
      doc.text(line2, MARGIN_X + (input.banks.length > 1 ? 18 : 6), y, {
        width: CONTENT_WIDTH - 24,
        lineGap: 1.5,
      });
      y = doc.y + 8;
    }

    y += 10;
  }

  // 8. BLOK TANDA TANGAN & STEMPEL DI SISI KANAN BAWAH (Jaga dalam satu blok utuh)
  const sigBlockWidth = 230;
  const sigX = MARGIN_X + CONTENT_WIDTH - sigBlockWidth;
  const cityText = input.city.trim() || input.profile.city.trim() || 'Jakarta';
  const dateLine = `${cityText}, ${formatIndonesianLongDate(input.documentDate)}`;
  const signerName = (input.profile.fullName || 'Notaris').trim();

  doc.font('Times-Roman').fontSize(10.5);
  const dateLineH = doc.heightOfString(dateLine, { width: sigBlockWidth, align: 'center' });
  doc.font('Times-Bold').fontSize(10.5);
  const signerNameH = doc.heightOfString(signerName, { width: sigBlockWidth, align: 'center' });

  const hasDigitalStamp = Boolean(input.includeStamp && input.stampBuffer && input.stampBuffer.length > 0);
  const stampAreaHeight = hasDigitalStamp ? 112 : 76;
  const stampGapTop = 6;
  const stampGapBottom = 6;
  const totalSigHeight = dateLineH + stampGapTop + stampAreaHeight + stampGapBottom + signerNameH + 6;

  if (y + totalSigHeight > bottomLimit) {
    doc.addPage();
    y = MARGIN_TOP + 12;
  } else {
    y += 12;
  }

  // City and Date
  doc.fillColor(COLOR_TEXT).font('Times-Roman').fontSize(10.5);
  doc.text(dateLine, sigX, y, {
    width: sigBlockWidth,
    align: 'center',
  });
  const stampBoxTop = doc.y + stampGapTop;

  // Proportional stamp rendering (generous scale with guaranteed clearance so it never overlaps text)
  if (hasDigitalStamp && input.stampBuffer) {
    const maxStampW = 198;
    const maxStampH = stampAreaHeight - 8;
    let drawW = maxStampW;
    let drawH = maxStampH;

    if (
      input.stampDimensions &&
      input.stampDimensions.width > 0 &&
      input.stampDimensions.height > 0
    ) {
      const ratio = Math.min(
        maxStampW / input.stampDimensions.width,
        maxStampH / input.stampDimensions.height,
      );
      drawW = input.stampDimensions.width * ratio;
      drawH = input.stampDimensions.height * ratio;
    }

    const imgX = sigX + (sigBlockWidth - drawW) / 2;
    const imgY = stampBoxTop + (stampAreaHeight - drawH) / 2;

    doc.image(input.stampBuffer, imgX, imgY, {
      fit: [drawW, drawH],
      align: 'center',
      valign: 'center',
    });
  }

  // Signer printed name ("nama terang")
  const nameY = stampBoxTop + stampAreaHeight + stampGapBottom;
  doc.fillColor(COLOR_TEXT).font('Times-Bold').fontSize(10.5);
  doc.text(signerName, sigX, nameY, {
    width: sigBlockWidth,
    align: 'center',
    underline: true,
  });
}
