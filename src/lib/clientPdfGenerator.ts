import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  calculateItemsTotal,
  formatIndonesianLongDate,
  formatRupiah,
  getDocumentLabels,
  splitLetterheadSkLines,
} from '../shared/domain';
import {
  buildPdfAdjustmentRows,
  calculateInvoiceFromItems,
} from '../shared/invoiceAdjustmentDomain';
import type {
  DocumentLineItem,
  DocumentType,
  FrozenBankAccount,
  InvoiceAdjustments,
  NotaryProfile,
  PdfAdjustmentDisplaySettings,
} from '../shared/types';
import { CLIENT_MAX_PDF_BYTES } from './clientBinary';

export interface ClientPdfRenderInput {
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
  stampBytes?: Uint8Array | null;
  stampDimensions?: { width: number; height: number } | null;
  invoiceAdjustments?: InvoiceAdjustments | null;
  pdfAdjustmentDisplay?: PdfAdjustmentDisplaySettings | null;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 56;
const MARGIN_TOP = 48;
const MARGIN_BOTTOM = 50;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;
const BOTTOM_LIMIT = A4_HEIGHT - MARGIN_BOTTOM;

const COL_NO_W = 36;
const COL_AMOUNT_W = 128;
const COL_DESC_W = CONTENT_WIDTH - COL_NO_W - COL_AMOUNT_W;

const COLOR_TEXT = rgb(0x11 / 255, 0x18 / 255, 0x27 / 255); // #111827
const COLOR_MUTED = rgb(0x37 / 255, 0x41 / 255, 0x51 / 255); // #374151
const COLOR_BORDER = rgb(0x1f / 255, 0x29 / 255, 0x37 / 255); // #1F2937
const COLOR_TABLE_HEADER_BG = rgb(0xd6 / 255, 0xe7 / 255, 0xfa / 255); // #D6E7FA
const COLOR_TABLE_HEADER_TEXT = rgb(0x0f / 255, 0x17 / 255, 0x2a / 255); // #0F172A
const COLOR_TABLE_BODY_BG = rgb(1, 1, 1); // #FFFFFF
const COLOR_TABLE_TOTAL_BG = rgb(0xe3 / 255, 0xed / 255, 0xf9 / 255); // #E3EDF9
const COLOR_TABLE_TOTAL_TEXT = rgb(0x0f / 255, 0x17 / 255, 0x2a / 255); // #0F172A
const COLOR_TABLE_BORDER = rgb(0x33 / 255, 0x4e / 255, 0x68 / 255); // #334E68

/**
 * Normalizes common Unicode punctuation (e.g. from Word/WhatsApp paste) into
 * WinAnsi-safe equivalents so StandardFonts TimesRoman never throws on encoding.
 */
export function sanitizeWinAnsiText(raw: string): string {
  const replaced = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\t/g, '  ');

  let out = '';
  for (let i = 0; i < replaced.length; i += 1) {
    const code = replaced.charCodeAt(i);
    if (
      code === 0x0a ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff)
    ) {
      out += replaced[i];
    } else {
      out += ' ';
    }
  }
  return out;
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const clean = sanitizeWinAnsiText(text);
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmedParagraph = paragraph.trimEnd();
    if (!trimmedParagraph) {
      lines.push('');
      continue;
    }

    const words = trimmedParagraph.split(/\s+/);
    let current = '';

    for (const word of words) {
      if (!word) continue;

      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        // Hard-wrap an extraordinarily long single token (e.g. long URL or code)
        let chunk = '';
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (chunk && font.widthOfTextAtSize(nextChunk, fontSize) > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        current = chunk;
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function measureWrappedHeight(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  lineGap: number = 0,
): { lines: string[]; height: number; lineHeight: number } {
  const lines = wrapTextLines(text, font, fontSize, maxWidth);
  const baseLineHeight = font.heightAtSize(fontSize, { descender: true });
  const lineStep = baseLineHeight + lineGap;
  const height =
    lines.length === 1 ? baseLineHeight : baseLineHeight + (lines.length - 1) * lineStep;
  return { lines, height, lineHeight: lineStep };
}

export async function generateDocumentPdfBytes(
  input: ClientPdfRenderInput,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  const titlePrefix = input.type === 'INVOICE' ? 'Invoice' : 'Kwitansi';
  pdfDoc.setTitle(sanitizeWinAnsiText(`${titlePrefix} ${input.letterNumber || ''}`.trim()));
  pdfDoc.setAuthor(sanitizeWinAnsiText(input.profile.fullName || 'Kantor Notaris'));
  pdfDoc.setSubject(sanitizeWinAnsiText(input.subject || ''));
  pdfDoc.setCreator('Notara');

  const fontRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const fontBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  let page: PDFPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = MARGIN_TOP;

  const addNewPage = () => {
    page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    y = MARGIN_TOP;
  };

  const drawFilledRectTop = (
    x: number,
    topY: number,
    width: number,
    height: number,
    color: ReturnType<typeof rgb>,
  ) => {
    page.drawRectangle({
      x,
      y: A4_HEIGHT - topY - height,
      width,
      height,
      color,
    });
  };

  const drawStrokedRectTop = (
    x: number,
    topY: number,
    width: number,
    height: number,
    borderColor: ReturnType<typeof rgb>,
    borderWidth: number,
  ) => {
    page.drawRectangle({
      x,
      y: A4_HEIGHT - topY - height,
      width,
      height,
      borderColor,
      borderWidth,
    });
  };

  const drawLineTop = (
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    color: ReturnType<typeof rgb>,
    thickness: number,
  ) => {
    page.drawLine({
      start: { x: x1, y: A4_HEIGHT - topY1 },
      end: { x: x2, y: A4_HEIGHT - topY2 },
      color,
      thickness,
    });
  };

  const drawWrappedTextTop = (opts: {
    text: string;
    x: number;
    topY: number;
    width: number;
    font: PDFFont;
    size: number;
    color?: ReturnType<typeof rgb>;
    align?: 'left' | 'center' | 'right';
    lineGap?: number;
    underline?: boolean;
  }): number => {
    const color = opts.color ?? COLOR_TEXT;
    const align = opts.align ?? 'left';
    const lineGap = opts.lineGap ?? 0;
    const { lines, lineHeight } = measureWrappedHeight(
      opts.text,
      opts.font,
      opts.size,
      opts.width,
      lineGap,
    );
    const ascent = opts.font.heightAtSize(opts.size, { descender: false });

    let cursorY = opts.topY;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line) {
        const lineWidth = opts.font.widthOfTextAtSize(line, opts.size);
        let drawX = opts.x;
        if (align === 'center') {
          drawX = opts.x + (opts.width - lineWidth) / 2;
        } else if (align === 'right') {
          drawX = opts.x + opts.width - lineWidth;
        }

        const baselineY = A4_HEIGHT - cursorY - ascent;
        page.drawText(line, {
          x: drawX,
          y: baselineY,
          font: opts.font,
          size: opts.size,
          color,
        });

        if (opts.underline) {
          page.drawLine({
            start: { x: drawX, y: baselineY - 1.5 },
            end: { x: drawX + lineWidth, y: baselineY - 1.5 },
            color,
            thickness: 0.7,
          });
        }
      }
      cursorY += lineHeight;
    }

    return cursorY;
  };

  const labels = getDocumentLabels(input.type);

  // 1. KOP NOTARIS (Header)
  const notaryName = (input.profile.fullName || 'Nama Notaris Belum Diatur').trim();
  const titleRegion = (input.profile.titleRegion || '').trim();
  const skLines = splitLetterheadSkLines(input.profile.skText, input.profile.skNumber);

  y =
    drawWrappedTextTop({
      text: notaryName.toUpperCase(),
      x: MARGIN_X,
      topY: y,
      width: CONTENT_WIDTH,
      font: fontBold,
      size: 14,
      color: COLOR_TEXT,
      align: 'center',
      lineGap: 2,
    }) + 2;

  if (titleRegion) {
    y =
      drawWrappedTextTop({
        text: titleRegion,
        x: MARGIN_X,
        topY: y,
        width: CONTENT_WIDTH,
        font: fontRoman,
        size: 10.5,
        color: COLOR_TEXT,
        align: 'center',
        lineGap: 1.5,
      }) + 1;
  }

  if (skLines.length > 0) {
    for (const skLine of skLines) {
      y =
        drawWrappedTextTop({
          text: skLine,
          x: MARGIN_X,
          topY: y,
          width: CONTENT_WIDTH,
          font: fontRoman,
          size: 9.5,
          color: COLOR_MUTED,
          align: 'center',
          lineGap: 1.5,
        }) + 1;
    }
    y += 1;
  }

  y += 6;

  // 2. GARIS PEMISAH GANDA, JUDUL INVOICE / KWITANSI, & NOMOR SURAT
  drawLineTop(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y, COLOR_BORDER, 1.6);
  drawLineTop(MARGIN_X, y + 3, MARGIN_X + CONTENT_WIDTH, y + 3, COLOR_BORDER, 0.5);
  y += 16;

  y =
    drawWrappedTextTop({
      text: labels.title,
      x: MARGIN_X,
      topY: y,
      width: CONTENT_WIDTH,
      font: fontBold,
      size: 14,
      color: COLOR_TEXT,
      align: 'center',
    }) + 3;

  const displayLetterNo = input.letterNumber.trim() || '-';
  y =
    drawWrappedTextTop({
      text: `Nomor : ${displayLetterNo}`,
      x: MARGIN_X,
      topY: y,
      width: CONTENT_WIDTH,
      font: fontRoman,
      size: 10.5,
      color: COLOR_TEXT,
      align: 'center',
    }) + 18;

  // 3. IDENTITAS KLIEN & PENERIMA PEMBAYARAN
  const metaLabelWidth = 128;
  const metaColonWidth = 12;
  const metaValueWidth = CONTENT_WIDTH - metaLabelWidth - metaColonWidth;

  const drawMetaRow = (label: string, value: string, boldValue: boolean = false) => {
    const valueFont = boldValue ? fontBold : fontRoman;
    const textVal = value.trim() || '-';
    const { height: valHeight } = measureWrappedHeight(textVal, valueFont, 10.5, metaValueWidth, 2);
    const rowH = Math.max(16, valHeight);

    if (y + rowH > BOTTOM_LIMIT) {
      addNewPage();
    }

    drawWrappedTextTop({
      text: label,
      x: MARGIN_X,
      topY: y,
      width: metaLabelWidth,
      font: fontRoman,
      size: 10.5,
      color: COLOR_TEXT,
    });
    drawWrappedTextTop({
      text: ':',
      x: MARGIN_X + metaLabelWidth,
      topY: y,
      width: metaColonWidth,
      font: fontRoman,
      size: 10.5,
      color: COLOR_TEXT,
    });
    drawWrappedTextTop({
      text: textVal,
      x: MARGIN_X + metaLabelWidth + metaColonWidth,
      topY: y,
      width: metaValueWidth,
      font: valueFont,
      size: 10.5,
      color: COLOR_TEXT,
      lineGap: 2,
    });

    y += rowH + 5;
  };

  drawMetaRow(labels.clientLabel, input.clientName, true);
  drawMetaRow(labels.recipientLabel, input.recipientName, false);
  y += 10;

  // 4. TABEL RINCIAN: No. | Keterangan | Biaya (dengan header berulang di halaman baru)
  const headerTextHeight = fontBold.heightAtSize(10.5, { descender: true });
  const bodySingleLineHeight = fontRoman.heightAtSize(10.5, { descender: true });
  const cellPadX = 12;
  const headerPadY = 10;
  const bodyPadY = 12;
  const totalPadY = 10;
  const descLineGap = 4.5; // ~1.33 line-height on 10.5pt Times Roman
  const tableHeaderHeight = Math.round(headerTextHeight + headerPadY * 2);

  const drawTableHeader = () => {
    drawFilledRectTop(MARGIN_X, y, CONTENT_WIDTH, tableHeaderHeight, COLOR_TABLE_HEADER_BG);
    drawStrokedRectTop(MARGIN_X, y, CONTENT_WIDTH, tableHeaderHeight, COLOR_TABLE_BORDER, 1);
    drawLineTop(
      MARGIN_X + COL_NO_W,
      y,
      MARGIN_X + COL_NO_W,
      y + tableHeaderHeight,
      COLOR_TABLE_BORDER,
      1,
    );
    drawLineTop(
      MARGIN_X + COL_NO_W + COL_DESC_W,
      y,
      MARGIN_X + COL_NO_W + COL_DESC_W,
      y + tableHeaderHeight,
      COLOR_TABLE_BORDER,
      1,
    );

    const headerTextY = y + (tableHeaderHeight - headerTextHeight) / 2;
    drawWrappedTextTop({
      text: 'No.',
      x: MARGIN_X + 4,
      topY: headerTextY,
      width: COL_NO_W - 8,
      font: fontBold,
      size: 10.5,
      color: COLOR_TABLE_HEADER_TEXT,
      align: 'center',
    });
    drawWrappedTextTop({
      text: 'Keterangan',
      x: MARGIN_X + COL_NO_W + cellPadX,
      topY: headerTextY,
      width: COL_DESC_W - cellPadX * 2,
      font: fontBold,
      size: 10.5,
      color: COLOR_TABLE_HEADER_TEXT,
      align: 'center',
    });
    drawWrappedTextTop({
      text: 'Biaya',
      x: MARGIN_X + COL_NO_W + COL_DESC_W + cellPadX,
      topY: headerTextY,
      width: COL_AMOUNT_W - cellPadX * 2,
      font: fontBold,
      size: 10.5,
      color: COLOR_TABLE_HEADER_TEXT,
      align: 'center',
    });

    y += tableHeaderHeight;
  };

  if (y + tableHeaderHeight + 34 > BOTTOM_LIMIT) {
    addNewPage();
  }
  drawTableHeader();

  const itemsToRender: DocumentLineItem[] =
    input.items.length > 0 ? input.items : [{ description: '-', amount: 0 }];

  for (let idx = 0; idx < itemsToRender.length; idx += 1) {
    const item = itemsToRender[idx];
    const descText = (item.description || '-').trim();
    const amountText = formatRupiah(item.amount || 0);

    const { height: descHeight } = measureWrappedHeight(
      descText,
      fontRoman,
      10.5,
      COL_DESC_W - cellPadX * 2,
      descLineGap,
    );
    const amountWidthNeeded = fontRoman.widthOfTextAtSize(amountText, 10.5);
    const amountBoxWidth = Math.min(
      COL_AMOUNT_W - 8,
      Math.max(COL_AMOUNT_W - cellPadX * 2, amountWidthNeeded + 2),
    );
    const amountBoxX = MARGIN_X + COL_NO_W + COL_DESC_W + (COL_AMOUNT_W - amountBoxWidth) / 2;
    const rowHeight = Math.max(34, descHeight + bodyPadY * 2);

    if (y + rowHeight > BOTTOM_LIMIT) {
      addNewPage();
      drawTableHeader();
    }

    drawFilledRectTop(MARGIN_X, y, CONTENT_WIDTH, rowHeight, COLOR_TABLE_BODY_BG);
    drawStrokedRectTop(MARGIN_X, y, CONTENT_WIDTH, rowHeight, COLOR_TABLE_BORDER, 1);
    drawLineTop(MARGIN_X + COL_NO_W, y, MARGIN_X + COL_NO_W, y + rowHeight, COLOR_TABLE_BORDER, 1);
    drawLineTop(
      MARGIN_X + COL_NO_W + COL_DESC_W,
      y,
      MARGIN_X + COL_NO_W + COL_DESC_W,
      y + rowHeight,
      COLOR_TABLE_BORDER,
      1,
    );

    drawWrappedTextTop({
      text: `${idx + 1}.`,
      x: MARGIN_X + 4,
      topY: y + (rowHeight - bodySingleLineHeight) / 2,
      width: COL_NO_W - 8,
      font: fontRoman,
      size: 10.5,
      color: COLOR_TEXT,
      align: 'center',
    });
    drawWrappedTextTop({
      text: descText,
      x: MARGIN_X + COL_NO_W + cellPadX,
      topY: y + (rowHeight - descHeight) / 2,
      width: COL_DESC_W - cellPadX * 2,
      font: fontRoman,
      size: 10.5,
      color: COLOR_TEXT,
      align: 'left',
      lineGap: descLineGap,
    });
    drawWrappedTextTop({
      text: amountText,
      x: amountBoxX,
      topY: y + (rowHeight - bodySingleLineHeight) / 2,
      width: amountBoxWidth,
      font: fontRoman,
      size: 10.5,
      color: COLOR_TEXT,
      align: 'center',
    });

    y += rowHeight;
  }

  // 4B. BARIS PENYESUAIAN TAGIHAN (KHUSUS INVOICE, MERGED NO. + KETERANGAN)
  const computedAdjustments =
    input.type === 'INVOICE' && input.invoiceAdjustments
      ? calculateInvoiceFromItems(itemsToRender, input.invoiceAdjustments)
      : null;

  const adjustmentRows =
    computedAdjustments
      ? buildPdfAdjustmentRows(computedAdjustments, input.pdfAdjustmentDisplay)
      : [];

  for (const adjRow of adjustmentRows) {
    const labelFont = adjRow.isSubtotal ? fontBold : fontRoman;
    const amountFont = adjRow.isSubtotal ? fontBold : fontRoman;
    const mergedLabelWidth = COL_NO_W + COL_DESC_W - cellPadX * 2;
    const { height: labelHeight } = measureWrappedHeight(
      adjRow.label,
      labelFont,
      10.5,
      mergedLabelWidth,
      descLineGap,
    );
    const adjAmountWidthNeeded = amountFont.widthOfTextAtSize(adjRow.amountText, 10.5);
    const adjAmountBoxWidth = Math.min(
      COL_AMOUNT_W - 8,
      Math.max(COL_AMOUNT_W - cellPadX * 2, adjAmountWidthNeeded + 2),
    );
    const adjAmountBoxX =
      MARGIN_X + COL_NO_W + COL_DESC_W + (COL_AMOUNT_W - adjAmountBoxWidth) / 2;
    const adjRowHeight = Math.max(32, Math.round(labelHeight + 20));

    if (y + adjRowHeight > BOTTOM_LIMIT) {
      addNewPage();
      drawTableHeader();
    }

    drawFilledRectTop(MARGIN_X, y, CONTENT_WIDTH, adjRowHeight, COLOR_TABLE_BODY_BG);
    drawStrokedRectTop(MARGIN_X, y, CONTENT_WIDTH, adjRowHeight, COLOR_TABLE_BORDER, 1);
    // Intentionally omit vertical divider at MARGIN_X + COL_NO_W to merge No. + Keterangan
    drawLineTop(
      MARGIN_X + COL_NO_W + COL_DESC_W,
      y,
      MARGIN_X + COL_NO_W + COL_DESC_W,
      y + adjRowHeight,
      COLOR_TABLE_BORDER,
      1,
    );

    drawWrappedTextTop({
      text: adjRow.label,
      x: MARGIN_X + cellPadX,
      topY: y + (adjRowHeight - labelHeight) / 2,
      width: mergedLabelWidth,
      font: labelFont,
      size: 10.5,
      color: COLOR_TEXT,
      align: 'left',
      lineGap: descLineGap,
    });
    drawWrappedTextTop({
      text: adjRow.amountText,
      x: adjAmountBoxX,
      topY: y + (adjRowHeight - bodySingleLineHeight) / 2,
      width: adjAmountBoxWidth,
      font: amountFont,
      size: 10.5,
      color: COLOR_TEXT,
      align: 'center',
    });

    y += adjRowHeight;
  }

  // 5. TOTAL & TERBILANG
  const totalAmount = computedAdjustments
    ? computedAdjustments.summary.grandTotal
    : calculateItemsTotal(itemsToRender);
  const totalAmountText = formatRupiah(totalAmount);
  const totalAmountWidthNeeded = fontBold.widthOfTextAtSize(totalAmountText, 10.5);
  const totalAmountBoxWidth = Math.min(
    COL_AMOUNT_W - 8,
    Math.max(COL_AMOUNT_W - cellPadX * 2, totalAmountWidthNeeded + 2),
  );
  const totalAmountBoxX =
    MARGIN_X + COL_NO_W + COL_DESC_W + (COL_AMOUNT_W - totalAmountBoxWidth) / 2;
  const totalRowHeight = Math.round(headerTextHeight + totalPadY * 2);
  if (y + totalRowHeight > BOTTOM_LIMIT) {
    addNewPage();
  }

  drawFilledRectTop(MARGIN_X, y, CONTENT_WIDTH, totalRowHeight, COLOR_TABLE_TOTAL_BG);
  drawStrokedRectTop(MARGIN_X, y, CONTENT_WIDTH, totalRowHeight, COLOR_TABLE_BORDER, 1);
  drawLineTop(
    MARGIN_X + COL_NO_W + COL_DESC_W,
    y,
    MARGIN_X + COL_NO_W + COL_DESC_W,
    y + totalRowHeight,
    COLOR_TABLE_BORDER,
    1,
  );
  drawLineTop(
    MARGIN_X - 0.5,
    y,
    MARGIN_X + CONTENT_WIDTH + 0.5,
    y,
    COLOR_TABLE_BORDER,
    1.5,
  );

  const totalTextY = y + (totalRowHeight - headerTextHeight) / 2;
  drawWrappedTextTop({
    text: 'Total',
    x: MARGIN_X + cellPadX,
    topY: totalTextY,
    width: COL_NO_W + COL_DESC_W - cellPadX * 2,
    font: fontBold,
    size: 10.5,
    color: COLOR_TABLE_TOTAL_TEXT,
    align: 'center',
  });
  drawWrappedTextTop({
    text: totalAmountText,
    x: totalAmountBoxX,
    topY: totalTextY,
    width: totalAmountBoxWidth,
    font: fontBold,
    size: 10.5,
    color: COLOR_TABLE_TOTAL_TEXT,
    align: 'center',
  });

  y += totalRowHeight + 12;

  // Terbilang block
  const terbilangValue = input.terbilang.trim() || '-';
  const { height: terbilangTextHeight } = measureWrappedHeight(
    terbilangValue,
    fontItalic,
    10.5,
    CONTENT_WIDTH - 76,
    2,
  );
  const terbilangBlockH = Math.max(22, terbilangTextHeight + 10);

  if (y + terbilangBlockH > BOTTOM_LIMIT) {
    addNewPage();
  }

  drawWrappedTextTop({
    text: 'Terbilang :',
    x: MARGIN_X,
    topY: y,
    width: 70,
    font: fontBold,
    size: 10.5,
  });
  const terbilangEndY = drawWrappedTextTop({
    text: terbilangValue,
    x: MARGIN_X + 70,
    topY: y,
    width: CONTENT_WIDTH - 70,
    font: fontItalic,
    size: 10.5,
    lineGap: 2,
  });
  y = Math.max(y + 18, terbilangEndY + 12);

  // 6. PERIHAL
  const subjectValue = input.subject.trim() || '-';
  const { height: subjectTextHeight } = measureWrappedHeight(
    subjectValue,
    fontRoman,
    10.5,
    CONTENT_WIDTH - 70,
    2,
  );

  if (y + subjectTextHeight + 12 > BOTTOM_LIMIT) {
    addNewPage();
  }

  drawWrappedTextTop({
    text: 'Perihal :',
    x: MARGIN_X,
    topY: y,
    width: 70,
    font: fontBold,
    size: 10.5,
  });
  const subjectEndY = drawWrappedTextTop({
    text: subjectValue,
    x: MARGIN_X + 70,
    topY: y,
    width: CONTENT_WIDTH - 70,
    font: fontRoman,
    size: 10.5,
    lineGap: 2,
  });
  y = Math.max(y + 18, subjectEndY + 16);

  // 7. REKENING PEMBAYARAN (hanya bila ada rekening terpilih)
  if (input.banks.length > 0) {
    const headingHeight = 20;
    if (y + headingHeight + 34 > BOTTOM_LIMIT) {
      addNewPage();
    }

    y =
      drawWrappedTextTop({
        text: 'Pembayaran melalui transfer ke',
        x: MARGIN_X,
        topY: y,
        width: CONTENT_WIDTH,
        font: fontBold,
        size: 10.5,
      }) + 6;

    for (let i = 0; i < input.banks.length; i += 1) {
      const bank = input.banks[i];
      const prefix = input.banks.length > 1 ? `${i + 1}. ` : '';
      const line1 = `${prefix}${bank.bankName.trim()}  ${bank.accountNumber.trim()}`;
      const line2 = `atas nama ${bank.accountHolder.trim()}`;

      const { height: line1H } = measureWrappedHeight(line1, fontBold, 10.5, CONTENT_WIDTH - 12, 1.5);
      const { height: line2H } = measureWrappedHeight(line2, fontRoman, 10, CONTENT_WIDTH - 12, 1.5);
      const bankBlockH = line1H + line2H + 8;

      if (y + bankBlockH > BOTTOM_LIMIT) {
        addNewPage();
      }

      y =
        drawWrappedTextTop({
          text: line1,
          x: MARGIN_X + 6,
          topY: y,
          width: CONTENT_WIDTH - 12,
          font: fontBold,
          size: 10.5,
          color: COLOR_TEXT,
          lineGap: 1.5,
        }) + 1;

      y =
        drawWrappedTextTop({
          text: line2,
          x: MARGIN_X + (input.banks.length > 1 ? 18 : 6),
          topY: y,
          width: CONTENT_WIDTH - 24,
          font: fontRoman,
          size: 10,
          color: COLOR_MUTED,
          lineGap: 1.5,
        }) + 8;
    }

    y += 10;
  }

  // 8. BLOK TANDA TANGAN & STEMPEL DI SISI KANAN BAWAH (Jaga dalam satu blok utuh)
  const sigBlockWidth = 230;
  const sigX = MARGIN_X + CONTENT_WIDTH - sigBlockWidth;
  const cityText = input.city.trim() || input.profile.city.trim() || 'Jakarta';
  const dateLine = `${cityText}, ${formatIndonesianLongDate(input.documentDate)}`;
  const signerName = (input.profile.fullName || 'Notaris').trim();

  const { height: dateLineH } = measureWrappedHeight(dateLine, fontRoman, 10.5, sigBlockWidth, 0);
  const { height: signerNameH } = measureWrappedHeight(signerName, fontBold, 10.5, sigBlockWidth, 0);

  const hasDigitalStamp = Boolean(input.includeStamp && input.stampBytes && input.stampBytes.length > 0);
  const stampAreaHeight = hasDigitalStamp ? 112 : 76;
  const stampGapTop = 6;
  const stampGapBottom = 6;
  const totalSigHeight = dateLineH + stampGapTop + stampAreaHeight + stampGapBottom + signerNameH + 6;

  if (y + totalSigHeight > BOTTOM_LIMIT) {
    addNewPage();
    y = MARGIN_TOP + 12;
  } else {
    y += 12;
  }

  // City and Date
  const dateEndY = drawWrappedTextTop({
    text: dateLine,
    x: sigX,
    topY: y,
    width: sigBlockWidth,
    font: fontRoman,
    size: 10.5,
    align: 'center',
  });
  const stampBoxTop = dateEndY + stampGapTop;

  // Proportional PNG/JPG stamp rendering (generous scale with guaranteed clearance so it never overlaps text)
  if (hasDigitalStamp && input.stampBytes) {
    let embeddedImage = null;
    try {
      const isPng =
        input.stampBytes.length >= 8 &&
        input.stampBytes[0] === 0x89 &&
        input.stampBytes[1] === 0x50 &&
        input.stampBytes[2] === 0x4e &&
        input.stampBytes[3] === 0x47;
      const isJpeg =
        input.stampBytes.length >= 2 &&
        input.stampBytes[0] === 0xff &&
        input.stampBytes[1] === 0xd8;

      if (isPng) {
        embeddedImage = await pdfDoc.embedPng(input.stampBytes);
      } else if (isJpeg) {
        embeddedImage = await pdfDoc.embedJpg(input.stampBytes);
      }
    } catch {
      embeddedImage = null;
    }

    if (embeddedImage) {
      const maxStampW = 198;
      const maxStampH = stampAreaHeight - 8;
      const naturalW =
        input.stampDimensions?.width && input.stampDimensions.width > 0
          ? input.stampDimensions.width
          : embeddedImage.width;
      const naturalH =
        input.stampDimensions?.height && input.stampDimensions.height > 0
          ? input.stampDimensions.height
          : embeddedImage.height;

      const ratio = Math.min(maxStampW / naturalW, maxStampH / naturalH);
      const drawW = naturalW * ratio;
      const drawH = naturalH * ratio;

      const imgX = sigX + (sigBlockWidth - drawW) / 2;
      const imgTopY = stampBoxTop + (stampAreaHeight - drawH) / 2;

      page.drawImage(embeddedImage, {
        x: imgX,
        y: A4_HEIGHT - imgTopY - drawH,
        width: drawW,
        height: drawH,
      });
    }
  }

  // Signer printed name ("nama terang")
  const nameY = stampBoxTop + stampAreaHeight + stampGapBottom;
  drawWrappedTextTop({
    text: signerName,
    x: sigX,
    topY: nameY,
    width: sigBlockWidth,
    font: fontBold,
    size: 10.5,
    align: 'center',
    underline: true,
  });

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  if (pdfBytes.length > CLIENT_MAX_PDF_BYTES) {
    throw new Error(
      `Ukuran PDF (${Math.ceil(pdfBytes.length / 1024)} KiB) melebihi batas maksimum penyimpanan (${Math.floor(CLIENT_MAX_PDF_BYTES / 1024)} KiB). Perkecil ukuran stempel atau ringkas rincian.`,
    );
  }
  return pdfBytes;
}
