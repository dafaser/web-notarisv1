import { zipSync, type Zippable } from 'fflate';
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import { formatIndonesianLongDate, splitLetterheadSkLines } from '../shared/domain';
import {
  buildTemplateVariableMap,
  buildZipEntryForMonthlyReport,
  CATEGORY_BY_ID,
  formatCategoryCountForLetter,
  getIndonesianMonthName,
  interpolateMonthlyReportText,
  sumMonthlyCounts,
} from '../shared/monthlyReportDomain';
import type {
  MonthlyActivityCategoryId,
  MonthlyActivityCounts,
  MonthlyReportFooterConfig,
  MonthlyReportLetterheadConfig,
  MonthlyReportPageLayoutConfig,
  MonthlyReportSignatureConfig,
  MonthlyReportStampConfig,
  NotaryActivityRecord,
  ZeroValueFormatPreset,
} from '../shared/monthlyReportTypes';
import type { NotaryProfile } from '../shared/types';
import { CLIENT_MAX_PDF_BYTES } from './clientBinary';
import { sanitizeWinAnsiText } from './clientPdfGenerator';
import { prepareCleanStampForPdf } from './stampImageCleaner';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;

const COLOR_BLACK = rgb(0.07, 0.09, 0.13); // #111827 formal ink
const COLOR_MUTED = rgb(0.22, 0.25, 0.32); // #374151
const COLOR_LINE = rgb(0.12, 0.16, 0.22);

function hexToPdfRgb(hex: string) {
  const clean = (hex || '#374151').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return COLOR_MUTED;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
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

function measureWrapped(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  lineHeightMultiplier: number,
): { lines: string[]; height: number; lineStep: number } {
  const lines = wrapTextLines(text, font, fontSize, maxWidth);
  const baseLineHeight = font.heightAtSize(fontSize, { descender: true });
  const lineStep = Math.max(baseLineHeight, fontSize * lineHeightMultiplier);
  const height = lines.length === 1 ? baseLineHeight : baseLineHeight + (lines.length - 1) * lineStep;
  return { lines, height, lineStep };
}

export interface MonthlyReportPdfRenderInput {
  profile: NotaryProfile;
  letterhead: MonthlyReportLetterheadConfig;
  reportNumber: string;
  reportMonth: number;
  reportYear: number;
  reportDate: string; // YYYY-MM-DD
  city: string;
  attachmentCount: number;
  attachmentLabel: string;
  subjectLine1: string;
  subjectLine2: string;
  recipient: {
    recipientName: string;
    position: string;
    institution: string;
    region: string;
    address: string;
    city: string;
    province: string;
    postalCode: string;
  };
  openingSalutation: string;
  openingParagraph: string;
  counts: MonthlyActivityCounts;
  categoryLabels: Record<MonthlyActivityCategoryId, string>;
  categoryUnits: Record<MonthlyActivityCategoryId, string>;
  categoryOrder: MonthlyActivityCategoryId[];
  showTotalRow: boolean;
  totalRowLabel: string;
  useAutoTerbilang: boolean;
  manualTerbilangOverrides?: Partial<Record<MonthlyActivityCategoryId, string>>;
  zeroValueFormat: ZeroValueFormatPreset;
  customZeroValueText: string;
  closingParagraph: string;
  signatureConfig: MonthlyReportSignatureConfig;
  stampConfig: MonthlyReportStampConfig;
  footerConfig: MonthlyReportFooterConfig;
  pageLayout: MonthlyReportPageLayoutConfig;
  stampBytes?: Uint8Array | null;
  stampDimensions?: { width: number; height: number } | null;
  recapActivities?: NotaryActivityRecord[];
  includeActivityRecapPage?: boolean;
}

export async function generateMonthlyReportPdfBytes(
  input: MonthlyReportPdfRenderInput,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const monthName = getIndonesianMonthName(input.reportMonth);
  const resolvedNotaryName =
    input.letterhead.source === 'CUSTOM' && input.letterhead.notaryName.trim()
      ? input.letterhead.notaryName.trim()
      : input.profile.fullName.trim() || 'Nama Notaris Belum Diatur';

  pdfDoc.setTitle(sanitizeWinAnsiText(`Laporan Bulanan Notaris - ${monthName} ${input.reportYear}`));
  pdfDoc.setAuthor(sanitizeWinAnsiText(resolvedNotaryName));
  pdfDoc.setSubject(sanitizeWinAnsiText(`Laporan Bulanan Notaris Bulan ${monthName} ${input.reportYear}`));
  pdfDoc.setCreator('Notara');

  const isSansBody = input.pageLayout.fontFamily === 'Helvetica';
  const fontRoman = await pdfDoc.embedFont(
    isSansBody ? StandardFonts.Helvetica : StandardFonts.TimesRoman,
  );
  const fontBold = await pdfDoc.embedFont(
    isSansBody ? StandardFonts.HelveticaBold : StandardFonts.TimesRomanBold,
  );
  const fontItalic = await pdfDoc.embedFont(
    isSansBody ? StandardFonts.HelveticaOblique : StandardFonts.TimesRomanItalic,
  );

  const isSansHead = input.letterhead.fontFamily === 'Helvetica';
  const headRoman =
    isSansHead === isSansBody
      ? fontRoman
      : await pdfDoc.embedFont(isSansHead ? StandardFonts.Helvetica : StandardFonts.TimesRoman);
  const headBold =
    isSansHead === isSansBody
      ? fontBold
      : await pdfDoc.embedFont(
          isSansHead ? StandardFonts.HelveticaBold : StandardFonts.TimesRomanBold,
        );

  const marginLeft = Math.max(36, Math.min(90, input.pageLayout.marginLeft || 58));
  const marginRight = Math.max(36, Math.min(90, input.pageLayout.marginRight || 58));
  const marginTop = Math.max(32, Math.min(90, input.pageLayout.marginTop || 48));
  const marginBottom = Math.max(40, Math.min(96, input.pageLayout.marginBottom || 56));
  const contentWidth = A4_WIDTH - marginLeft - marginRight;
  const footerReserve = input.footerConfig.enabled
    ? Math.max(52, input.footerConfig.bottomOffsetPt + 40)
    : 16;
  const bottomLimit = A4_HEIGHT - Math.max(marginBottom, footerReserve);

  const lineHeightMul = Math.max(1.15, Math.min(1.75, input.pageLayout.lineHeight || 1.35));
  const bodySize = Math.max(9.5, Math.min(13.5, input.pageLayout.bodyFontSize || 11));
  const listSize = Math.max(9.5, Math.min(13.5, input.pageLayout.listFontSize || 11));
  const paraGap = Math.max(6, Math.min(24, input.pageLayout.paragraphSpacing || 12));
  const secGap = Math.max(8, Math.min(28, input.pageLayout.sectionSpacing || 14));
  const listGap = Math.max(3, Math.min(16, input.pageLayout.listItemSpacing || 7));

  const resolvedCity =
    input.city.trim() ||
    input.signatureConfig.city.trim() ||
    input.letterhead.city.trim() ||
    input.profile.city.trim() ||
    'Jakarta';

  const resolvedDecreeText =
    input.letterhead.source === 'CUSTOM'
      ? input.letterhead.decreeText.trim()
      : input.profile.skText.trim();
  const resolvedDecreeNumber =
    input.letterhead.source === 'CUSTOM'
      ? input.letterhead.decreeNumber.trim()
      : input.profile.skNumber.trim();
  const resolvedDecreeYear =
    input.letterhead.source === 'CUSTOM' ? input.letterhead.decreeYear.trim() : '';

  const recipientFullAddress = [
    input.recipient.address.trim(),
    [input.recipient.city.trim(), input.recipient.province.trim(), input.recipient.postalCode.trim()]
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join(', ');

  const variableMap = buildTemplateVariableMap({
    notaryName: resolvedNotaryName,
    notaryTitle: input.letterhead.notaryTitle.trim() || 'NOTARIS',
    decreeText: resolvedDecreeText,
    decreeNumber: resolvedDecreeNumber,
    decreeYear: resolvedDecreeYear,
    officeAddress: input.letterhead.officeAddress.trim(),
    officeEmail: input.letterhead.officeEmail.trim(),
    officePhone: input.letterhead.officePhone.trim(),
    recipientName: input.recipient.recipientName.trim(),
    recipientPosition: input.recipient.position.trim(),
    recipientInstitution: input.recipient.institution.trim(),
    recipientAddress: recipientFullAddress,
    mpdRegion: input.recipient.region.trim(),
    reportNumber: input.reportNumber.trim(),
    reportDate: input.reportDate,
    month: input.reportMonth,
    year: input.reportYear,
    attachmentCount: input.attachmentCount,
    counts: input.counts,
    city: resolvedCity,
  });

  const pages: PDFPage[] = [];
  let page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  pages.push(page);
  let y = marginTop;

  const addNewPage = () => {
    page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
    pages.push(page);
    y = marginTop;
  };

  const drawLineTop = (
    targetPage: PDFPage,
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    color: ReturnType<typeof rgb>,
    thickness: number,
  ) => {
    targetPage.drawLine({
      start: { x: x1, y: A4_HEIGHT - topY1 },
      end: { x: x2, y: A4_HEIGHT - topY2 },
      color,
      thickness,
    });
  };

  const drawWrappedTextTop = (opts: {
    targetPage?: PDFPage;
    text: string;
    x: number;
    topY: number;
    width: number;
    font: PDFFont;
    size: number;
    color?: ReturnType<typeof rgb>;
    align?: 'left' | 'center' | 'right';
    lineHeight?: number;
    underline?: boolean;
  }): number => {
    const p = opts.targetPage || page;
    const color = opts.color ?? COLOR_BLACK;
    const align = opts.align ?? 'left';
    const lh = opts.lineHeight ?? lineHeightMul;
    const { lines, lineStep } = measureWrapped(opts.text, opts.font, opts.size, opts.width, lh);
    const ascent = opts.font.heightAtSize(opts.size, { descender: false });

    let cursorY = opts.topY;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line) {
        const lineW = opts.font.widthOfTextAtSize(line, opts.size);
        let drawX = opts.x;
        if (align === 'center') {
          drawX = opts.x + (opts.width - lineW) / 2;
        } else if (align === 'right') {
          drawX = opts.x + opts.width - lineW;
        }
        const baselineY = A4_HEIGHT - cursorY - ascent;
        p.drawText(line, {
          x: drawX,
          y: baselineY,
          font: opts.font,
          size: opts.size,
          color,
        });
        if (opts.underline) {
          p.drawLine({
            start: { x: drawX, y: baselineY - 1.5 },
            end: { x: drawX + lineW, y: baselineY - 1.5 },
            color,
            thickness: 0.75,
          });
        }
      }
      cursorY += lineStep;
    }
    return cursorY;
  };

  // ---------------------------------------------------------------------------
  // 1. KOP SURAT FORMAL
  // ---------------------------------------------------------------------------
  const headAlign = input.letterhead.alignment || 'center';
  const headLH = Math.max(1.1, Math.min(1.6, input.letterhead.lineHeight || 1.25));

  y =
    drawWrappedTextTop({
      text: resolvedNotaryName.toUpperCase(),
      x: marginLeft,
      topY: y,
      width: contentWidth,
      font: headBold,
      size: Math.max(13, Math.min(22, input.letterhead.nameFontSize || 16)),
      color: COLOR_BLACK,
      align: headAlign,
      lineHeight: headLH,
    }) + 2;

  const titleLine =
    input.letterhead.source === 'CUSTOM'
      ? input.letterhead.notaryTitle.trim()
      : input.profile.titleRegion.trim() || input.letterhead.notaryTitle.trim() || 'NOTARIS';

  if (titleLine) {
    y =
      drawWrappedTextTop({
        text: titleLine.toUpperCase(),
        x: marginLeft,
        topY: y,
        width: contentWidth,
        font: headBold,
        size: Math.max(10.5, Math.min(18, input.letterhead.titleFontSize || 14)),
        color: COLOR_BLACK,
        align: headAlign,
        lineHeight: headLH,
      }) + 2;
  }

  const skLines = splitLetterheadSkLines(
    resolvedDecreeText,
    resolvedDecreeYear && resolvedDecreeNumber && !resolvedDecreeNumber.includes(resolvedDecreeYear)
      ? `${resolvedDecreeNumber} Tahun ${resolvedDecreeYear}`
      : resolvedDecreeNumber,
  );
  for (const skLine of skLines) {
    y =
      drawWrappedTextTop({
        text: skLine,
        x: marginLeft,
        topY: y,
        width: contentWidth,
        font: headRoman,
        size: Math.max(8, Math.min(12, input.letterhead.decreeFontSize || 9.5)),
        color: COLOR_MUTED,
        align: headAlign,
        lineHeight: headLH,
      }) + 1;
  }

  y += 6;
  if (input.letterhead.showDivider) {
    const thick = Math.max(0.5, Math.min(3, input.letterhead.dividerThickness || 1.5));
    drawLineTop(page, marginLeft, y, marginLeft + contentWidth, y, COLOR_LINE, thick);
    if (input.letterhead.dividerStyle === 'double') {
      drawLineTop(page, marginLeft, y + 3, marginLeft + contentWidth, y + 3, COLOR_LINE, 0.55);
      y += 4;
    }
  }
  y += Math.max(8, Math.min(32, input.letterhead.bottomSpacing || 16));

  // ---------------------------------------------------------------------------
  // 2. INFORMASI SURAT (Nomor / Lampiran / Perihal — aligned colons, no borders)
  // ---------------------------------------------------------------------------
  const metaLabelW = 74;
  const metaColonW = 12;
  const metaValW = contentWidth - metaLabelW - metaColonW;

  const drawMetaRow = (label: string, lines: string[], boldVal = false) => {
    const f = boldVal ? fontBold : fontRoman;
    const textJoined = lines.filter(Boolean).join('\n') || '-';
    const { height } = measureWrapped(textJoined, f, bodySize, metaValW, lineHeightMul);
    if (y + height > bottomLimit) addNewPage();

    drawWrappedTextTop({
      text: label,
      x: marginLeft,
      topY: y,
      width: metaLabelW,
      font: fontRoman,
      size: bodySize,
    });
    drawWrappedTextTop({
      text: ':',
      x: marginLeft + metaLabelW,
      topY: y,
      width: metaColonW,
      font: fontRoman,
      size: bodySize,
    });
    const endY = drawWrappedTextTop({
      text: textJoined,
      x: marginLeft + metaLabelW + metaColonW,
      topY: y,
      width: metaValW,
      font: f,
      size: bodySize,
    });
    y = Math.max(y + bodySize * lineHeightMul, endY) + 3;
  };

  const resolvedSubject1 = interpolateMonthlyReportText(input.subjectLine1 || 'Laporan Bulanan Notaris', variableMap);
  const resolvedSubject2 = interpolateMonthlyReportText(input.subjectLine2 || '(Bulan {monthName} {year})', variableMap);

  drawMetaRow('Nomor', [input.reportNumber.trim() || '-']);
  drawMetaRow('Lampiran', [
    interpolateMonthlyReportText(input.attachmentLabel.trim() || '-', variableMap),
  ]);
  drawMetaRow('Perihal', [resolvedSubject1, resolvedSubject2], true);

  y += secGap;

  // ---------------------------------------------------------------------------
  // 3. TUJUAN SURAT (Penerima Laporan MPD)
  // ---------------------------------------------------------------------------
  const recipientHeadline = [
    input.recipient.recipientName.trim() ||
      [input.recipient.position.trim(), input.recipient.institution.trim()].filter(Boolean).join(' '),
    input.recipient.region.trim() &&
    !(input.recipient.recipientName || '').toLowerCase().includes(input.recipient.region.trim().toLowerCase())
      ? input.recipient.region.trim()
      : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const kepadaLine = recipientHeadline
    ? `Kepada Yth, ${recipientHeadline.toUpperCase()}`
    : 'Kepada Yth, KETUA MAJELIS PENGAWAS DAERAH NOTARIS';

  const { height: kepadaH } = measureWrapped(kepadaLine, fontBold, bodySize, contentWidth * 0.85, lineHeightMul);
  if (y + kepadaH + 28 > bottomLimit) addNewPage();

  y =
    drawWrappedTextTop({
      text: kepadaLine,
      x: marginLeft,
      topY: y,
      width: contentWidth * 0.88,
      font: fontBold,
      size: bodySize,
    }) + 2;

  if (recipientFullAddress) {
    y =
      drawWrappedTextTop({
        text: recipientFullAddress,
        x: marginLeft,
        topY: y,
        width: contentWidth * 0.85,
        font: fontRoman,
        size: bodySize,
      }) + 2;
  }

  y += secGap;

  // ---------------------------------------------------------------------------
  // 4. SALAM PEMBUKA & PARAGRAF PEMBUKA
  // ---------------------------------------------------------------------------
  const salutation = interpolateMonthlyReportText(
    input.openingSalutation || 'Dengan hormat,',
    variableMap,
  );
  if (salutation.trim()) {
    y =
      drawWrappedTextTop({
        text: salutation,
        x: marginLeft,
        topY: y,
        width: contentWidth,
        font: fontRoman,
        size: bodySize,
      }) + paraGap * 0.7;
  }

  const openingPara = interpolateMonthlyReportText(input.openingParagraph, variableMap);
  if (openingPara.trim()) {
    const { height: openH } = measureWrapped(openingPara, fontRoman, bodySize, contentWidth, lineHeightMul);
    if (y + openH > bottomLimit) addNewPage();
    y =
      drawWrappedTextTop({
        text: openingPara,
        x: marginLeft,
        topY: y,
        width: contentWidth,
        font: fontRoman,
        size: bodySize,
      }) + paraGap;
  }

  // ---------------------------------------------------------------------------
  // 5. RINCIAN EMPAT KATEGORI (Invisible Aligned Table — No Grid Lines)
  // ---------------------------------------------------------------------------
  const order: MonthlyActivityCategoryId[] =
    input.categoryOrder && input.categoryOrder.length === 4
      ? input.categoryOrder
      : ['NOTARIAL_DEED', 'LEGALIZATION', 'WAARMERKING', 'PROTEST'];

  const numColW = 20;
  const colonColW = 12;
  const labelColW = Math.round(contentWidth * 0.56);
  const valColW = contentWidth - numColW - labelColW - colonColW - 10;
  const listIndentX = marginLeft + 10;

  for (let idx = 0; idx < order.length; idx += 1) {
    const catId = order[idx];
    const catDef = CATEGORY_BY_ID[catId];
    const label = (input.categoryLabels?.[catId] || catDef.formalLetterLabel).trim();
    const unit = (input.categoryUnits?.[catId] || catDef.defaultUnit).trim() || 'Akta';
    const rawCount = input.counts[catDef.countKey] ?? 0;

    const formattedValue = formatCategoryCountForLetter({
      count: rawCount,
      unit,
      zeroValueFormat: input.zeroValueFormat,
      customZeroValueText: input.customZeroValueText,
      useAutoTerbilang: input.useAutoTerbilang,
      manualTerbilangOverride: input.manualTerbilangOverrides?.[catId],
    });

    const { height: labelH } = measureWrapped(label, fontRoman, listSize, labelColW - 4, lineHeightMul);
    const { height: valH } = measureWrapped(formattedValue, fontBold, listSize, valColW, lineHeightMul);
    const rowH = Math.max(labelH, valH);

    if (y + rowH > bottomLimit) addNewPage();

    drawWrappedTextTop({
      text: `${idx + 1}.`,
      x: listIndentX,
      topY: y,
      width: numColW,
      font: fontRoman,
      size: listSize,
    });
    drawWrappedTextTop({
      text: label,
      x: listIndentX + numColW,
      topY: y,
      width: labelColW - 4,
      font: fontRoman,
      size: listSize,
    });
    drawWrappedTextTop({
      text: ':',
      x: listIndentX + numColW + labelColW,
      topY: y,
      width: colonColW,
      font: fontRoman,
      size: listSize,
    });
    drawWrappedTextTop({
      text: formattedValue,
      x: listIndentX + numColW + labelColW + colonColW,
      topY: y,
      width: valColW,
      font: fontBold,
      size: listSize,
    });

    y += rowH + listGap;
  }

  if (input.showTotalRow) {
    const totalCount = sumMonthlyCounts(input.counts);
    const totalValue = formatCategoryCountForLetter({
      count: totalCount,
      unit: 'Kegiatan',
      zeroValueFormat: input.zeroValueFormat,
      customZeroValueText: input.customZeroValueText,
      useAutoTerbilang: true,
    });
    const totalLabel = (input.totalRowLabel || 'Total Seluruh Kegiatan').trim();
    const { height: rowH } = measureWrapped(totalValue, fontBold, listSize, valColW, lineHeightMul);
    if (y + rowH + 8 > bottomLimit) addNewPage();
    y += 3;
    drawLineTop(page, listIndentX, y, marginLeft + contentWidth, y, COLOR_MUTED, 0.5);
    y += 5;
    drawWrappedTextTop({
      text: totalLabel,
      x: listIndentX + numColW,
      topY: y,
      width: labelColW - 4,
      font: fontBold,
      size: listSize,
    });
    drawWrappedTextTop({
      text: ':',
      x: listIndentX + numColW + labelColW,
      topY: y,
      width: colonColW,
      font: fontBold,
      size: listSize,
    });
    drawWrappedTextTop({
      text: totalValue,
      x: listIndentX + numColW + labelColW + colonColW,
      topY: y,
      width: valColW,
      font: fontBold,
      size: listSize,
    });
    y += rowH + listGap;
  }

  y += paraGap;

  // ---------------------------------------------------------------------------
  // 6. PARAGRAF PENUTUP
  // ---------------------------------------------------------------------------
  const closingPara = interpolateMonthlyReportText(input.closingParagraph, variableMap);
  if (closingPara.trim()) {
    const { height: closeH } = measureWrapped(closingPara, fontRoman, bodySize, contentWidth, lineHeightMul);
    if (y + closeH > bottomLimit) addNewPage();
    y =
      drawWrappedTextTop({
        text: closingPara,
        x: marginLeft,
        topY: y,
        width: contentWidth,
        font: fontRoman,
        size: bodySize,
      }) + secGap;
  }

  // ---------------------------------------------------------------------------
  // 7. BLOK TANDA TANGAN & STEMPEL (Safe Zone — Never Splits or Collides)
  // ---------------------------------------------------------------------------
  const hasStamp =
    input.stampConfig.mode !== 'NONE' &&
    Boolean(input.stampBytes && input.stampBytes.length > 0);

  let embeddedStamp: PDFImage | null = null;
  let stampDrawW = 0;
  let stampDrawH = 0;

  if (hasStamp && input.stampBytes) {
    try {
      const cleaned = await prepareCleanStampForPdf(input.stampBytes);
      const bytesToEmbed = cleaned ? cleaned.bytes : input.stampBytes;

      const isPng =
        bytesToEmbed.length >= 8 &&
        bytesToEmbed[0] === 0x89 &&
        bytesToEmbed[1] === 0x50 &&
        bytesToEmbed[2] === 0x4e &&
        bytesToEmbed[3] === 0x47;
      const isJpeg =
        bytesToEmbed.length >= 2 &&
        bytesToEmbed[0] === 0xff &&
        bytesToEmbed[1] === 0xd8;
      if (isPng) embeddedStamp = await pdfDoc.embedPng(bytesToEmbed);
      else if (isJpeg) embeddedStamp = await pdfDoc.embedJpg(bytesToEmbed);

      if (embeddedStamp) {
        const requestedW = Math.max(60, Math.min(280, input.stampConfig.widthPt || 195));
        const maxH = Math.max(120, Math.min(200, Math.round(requestedW * 0.85)));
        // Always use cleaned trimmed dimensions when sanitizer ran so aspect ratio stays exact
        const natW = cleaned
          ? cleaned.width
          : input.stampDimensions?.width && input.stampDimensions.width > 0
            ? input.stampDimensions.width
            : embeddedStamp.width;
        const natH = cleaned
          ? cleaned.height
          : input.stampDimensions?.height && input.stampDimensions.height > 0
            ? input.stampDimensions.height
            : embeddedStamp.height;
        const ratio = Math.min(requestedW / natW, maxH / natH);
        stampDrawW = Math.round(natW * ratio * 100) / 100;
        stampDrawH = Math.round(natH * ratio * 100) / 100;
      }
    } catch {
      embeddedStamp = null;
    }
  }

  const sigW = Math.max(225, Math.min(contentWidth, Math.ceil(stampDrawW) + 16));
  const sigAlign = input.signatureConfig.alignment || 'right';
  const sigX =
    sigAlign === 'left'
      ? marginLeft
      : sigAlign === 'center'
        ? marginLeft + (contentWidth - sigW) / 2
        : marginLeft + contentWidth - sigW;

  const dateLine = input.signatureConfig.showCityDate
    ? `${resolvedCity}, ${formatIndonesianLongDate(input.reportDate)}`
    : '';
  const closingSal = (input.signatureConfig.closingSalutation || '').trim();
  const signerName =
    input.signatureConfig.notaryName.trim() || resolvedNotaryName;
  const signerTitle = [
    input.signatureConfig.notaryPosition.trim(),
    input.signatureConfig.notaryDegree.trim(),
  ]
    .filter(Boolean)
    .join(', ');

  const baseSpaceH = Math.max(
    46,
    Math.min(180, input.signatureConfig.signatureSpaceHeight || 96),
  );
  // Symmetric visual gap (6 pt above and 6 pt below the trimmed stamp) so the spacing
  // between "Hormat saya," -> stamp matches stamp -> signer name below.
  const stampVisualGap = 6;
  const spaceH = embeddedStamp
    ? Math.max(48, Math.ceil(stampDrawH) + stampVisualGap * 2)
    : baseSpaceH;

  const estSigH =
    (dateLine ? bodySize * 1.4 + 4 : 0) +
    (closingSal ? bodySize * 1.4 + 2 : 0) +
    spaceH +
    bodySize * 1.5 +
    (signerTitle ? bodySize * 1.3 : 0) +
    12;

  if (y + estSigH > bottomLimit) {
    addNewPage();
    y += 10;
  } else {
    y += 8;
  }

  if (dateLine) {
    y =
      drawWrappedTextTop({
        text: dateLine,
        x: sigX,
        topY: y,
        width: sigW,
        font: fontRoman,
        size: bodySize,
        align: 'center',
      }) + 1.5;
  }

  if (closingSal) {
    const closingTopY = y;
    const closingNextY = drawWrappedTextTop({
      text: closingSal,
      x: sigX,
      topY: closingTopY,
      width: sigW,
      font: fontRoman,
      size: bodySize,
      align: 'center',
    });
    if (embeddedStamp) {
      // Measure actual glyph visual bottom (removing extra trailing line-height leading)
      // so the top gap above the stamp equals the bottom gap above the signer's name.
      const { height: closingVisualH } = measureWrapped(
        closingSal,
        fontRoman,
        bodySize,
        sigW,
        lineHeightMul,
      );
      y = closingTopY + closingVisualH;
    } else {
      y = closingNextY + 4;
    }
  }

  const stampAreaTop = y;

  if (embeddedStamp && stampDrawW > 0 && stampDrawH > 0) {
    const offsetX = Math.max(-80, Math.min(80, input.stampConfig.offsetX || 0));
    const offsetY = Math.max(-40, Math.min(40, input.stampConfig.offsetY || 0));

    const imgX =
      Math.round(
        Math.max(
          marginLeft,
          Math.min(A4_WIDTH - marginRight - stampDrawW, sigX + (sigW - stampDrawW) / 2 + offsetX),
        ) * 100,
      ) / 100;
    const imgTopY =
      Math.round((stampAreaTop + (spaceH - stampDrawH) / 2 + offsetY) * 100) / 100;
    const imgBottomY = Math.round((A4_HEIGHT - imgTopY - stampDrawH) * 100) / 100;

    const resolvedOpacity = Math.max(0.4, Math.min(1, input.stampConfig.opacity ?? 1));
    const drawOptions: {
      x: number;
      y: number;
      width: number;
      height: number;
      opacity?: number;
    } = {
      x: imgX,
      y: imgBottomY,
      width: stampDrawW,
      height: stampDrawH,
    };
    if (resolvedOpacity < 0.995) {
      drawOptions.opacity = resolvedOpacity;
    }

    page.drawImage(embeddedStamp, drawOptions);
  }

  y = stampAreaTop + spaceH + (embeddedStamp ? 0 : 4);
  y =
    drawWrappedTextTop({
      text: signerName,
      x: sigX,
      topY: y,
      width: sigW,
      font: fontBold,
      size: bodySize,
      align: 'center',
      underline: input.signatureConfig.underlineName,
    }) + 2;

  if (signerTitle) {
    drawWrappedTextTop({
      text: signerTitle,
      x: sigX,
      topY: y,
      width: sigW,
      font: fontRoman,
      size: Math.max(9.5, bodySize - 0.5),
      color: COLOR_MUTED,
      align: 'center',
    });
  }

  // ---------------------------------------------------------------------------
  // 8. OPTIONAL LAMPIRAN REKAP KEGIATAN PAGE (only if explicitly selected)
  // ---------------------------------------------------------------------------
  if (input.includeActivityRecapPage && input.recapActivities && input.recapActivities.length > 0) {
    addNewPage();
    y =
      drawWrappedTextTop({
        text: `LAMPIRAN REKAPITULASI KEGIATAN - ${monthName.toUpperCase()} ${input.reportYear}`,
        x: marginLeft,
        topY: y,
        width: contentWidth,
        font: fontBold,
        size: 11.5,
        align: 'center',
      }) + 4;
    y =
      drawWrappedTextTop({
        text: 'Catatan internal ringkasan kegiatan terkonfirmasi pada Notara (bukan pengganti buku register resmi).',
        x: marginLeft,
        topY: y,
        width: contentWidth,
        font: fontItalic,
        size: 8.5,
        color: COLOR_MUTED,
        align: 'center',
      }) + 12;

    const cols = { date: 76, cat: 120, ref: 100, client: contentWidth - 76 - 120 - 100 - 44, qty: 44 };
    const drawRecapHeader = () => {
      drawLineTop(page, marginLeft, y, marginLeft + contentWidth, y, COLOR_LINE, 1);
      y += 5;
      drawWrappedTextTop({ text: 'Tanggal', x: marginLeft, topY: y, width: cols.date, font: fontBold, size: 9 });
      drawWrappedTextTop({ text: 'Kategori', x: marginLeft + cols.date, topY: y, width: cols.cat, font: fontBold, size: 9 });
      drawWrappedTextTop({ text: 'No. Register', x: marginLeft + cols.date + cols.cat, topY: y, width: cols.ref, font: fontBold, size: 9 });
      drawWrappedTextTop({ text: 'Klien / Keterangan', x: marginLeft + cols.date + cols.cat + cols.ref, topY: y, width: cols.client, font: fontBold, size: 9 });
      drawWrappedTextTop({ text: 'Jml', x: marginLeft + cols.date + cols.cat + cols.ref + cols.client, topY: y, width: cols.qty, font: fontBold, size: 9, align: 'right' });
      y += 14;
      drawLineTop(page, marginLeft, y, marginLeft + contentWidth, y, COLOR_LINE, 0.7);
      y += 6;
    };

    drawRecapHeader();
    for (const act of input.recapActivities) {
      const catLabel = CATEGORY_BY_ID[act.categoryId].shortName;
      const refText = act.registerNumber || (act.registerNumbers.length > 0 ? act.registerNumbers.join(', ') : '-');
      const descText = [act.clientReference, act.description].filter(Boolean).join(' - ') || '-';
      const { height: dH } = measureWrapped(descText, fontRoman, 8.5, cols.client - 4, 1.25);
      const rH = Math.max(13, dH);

      if (y + rH > bottomLimit) {
        addNewPage();
        drawRecapHeader();
      }
      drawWrappedTextTop({ text: act.activityDate, x: marginLeft, topY: y, width: cols.date, font: fontRoman, size: 8.5 });
      drawWrappedTextTop({ text: catLabel, x: marginLeft + cols.date, topY: y, width: cols.cat - 4, font: fontRoman, size: 8.5 });
      drawWrappedTextTop({ text: refText, x: marginLeft + cols.date + cols.cat, topY: y, width: cols.ref - 4, font: fontRoman, size: 8.5 });
      drawWrappedTextTop({ text: descText, x: marginLeft + cols.date + cols.cat + cols.ref, topY: y, width: cols.client - 4, font: fontRoman, size: 8.5 });
      drawWrappedTextTop({ text: String(act.quantity), x: marginLeft + cols.date + cols.cat + cols.ref + cols.client, topY: y, width: cols.qty, font: fontBold, size: 8.5, align: 'right' });
      y += rH + 4;
    }
  }

  // ---------------------------------------------------------------------------
  // 9. FOOTER SURAT FORMAL (Rendered cleanly at bottom of main letter page(s))
  // ---------------------------------------------------------------------------
  if (input.footerConfig.enabled) {
    const fLine1 = interpolateMonthlyReportText(
      input.footerConfig.textLine1.trim() || input.letterhead.officeAddress.trim(),
      variableMap,
    );
    const defaultLine2 = [
      input.letterhead.officeEmail.trim() ? `Email: ${input.letterhead.officeEmail.trim()}` : '',
      input.letterhead.officePhone.trim() ? `Telp: ${input.letterhead.officePhone.trim()}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    const fLine2 = interpolateMonthlyReportText(
      input.footerConfig.textLine2.trim() || defaultLine2,
      variableMap,
    );

    const footerLines = [fLine1, fLine2].filter(Boolean);
    if (footerLines.length > 0) {
      const fSize = Math.max(7.5, Math.min(11, input.footerConfig.fontSize || 9));
      const fColor = hexToPdfRgb(input.footerConfig.colorHex);
      const fBottomOffset = Math.max(20, Math.min(68, input.footerConfig.bottomOffsetPt || 34));
      const totalFooterH = footerLines.length * (fSize * 1.35) + 6;
      const footerTopY = A4_HEIGHT - fBottomOffset - totalFooterH;

      for (const p of pages) {
        if (input.footerConfig.showDivider) {
          drawLineTop(p, marginLeft, footerTopY - 4, marginLeft + contentWidth, footerTopY - 4, COLOR_MUTED, 0.5);
        }
        let fy = footerTopY;
        for (const fl of footerLines) {
          fy =
            drawWrappedTextTop({
              targetPage: p,
              text: fl,
              x: marginLeft,
              topY: fy,
              width: contentWidth,
              font: fontRoman,
              size: fSize,
              color: fColor,
              align: input.footerConfig.alignment || 'center',
              underline: input.footerConfig.underline,
              lineHeight: 1.25,
            }) + 1;
        }
      }
    }
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  if (pdfBytes.length > CLIENT_MAX_PDF_BYTES) {
    throw new Error(
      `Ukuran PDF Laporan (${Math.ceil(pdfBytes.length / 1024)} KiB) melebihi batas maksimum penyimpanan (${Math.floor(CLIENT_MAX_PDF_BYTES / 1024)} KiB).`,
    );
  }
  return pdfBytes;
}

/**
 * Merges the main Monthly Report PDF with any PDF attachments (non-PDF attachments are skipped cleanly).
 */
export async function mergeMonthlyReportWithPdfAttachments(
  mainPdfBytes: Uint8Array,
  pdfAttachments: Array<{ fileName: string; bytes: Uint8Array }>,
): Promise<Uint8Array> {
  const merged = await PDFDocument.load(mainPdfBytes);
  for (const att of pdfAttachments) {
    try {
      const attDoc = await PDFDocument.load(att.bytes);
      const copied = await merged.copyPages(attDoc, attDoc.getPageIndices());
      for (const p of copied) {
        merged.addPage(p);
      }
    } catch {
      // Skip non-PDF or unreadable attachment cleanly
    }
  }
  return merged.save({ useObjectStreams: true });
}

export interface MonthlyReportZipItem {
  month: number;
  year: number;
  revisionNumber: number;
  pdfBytes: Uint8Array;
  attachments?: Array<{ fileName: string; bytes: Uint8Array }>;
}

/**
 * Builds a clean ZIP archive strictly for Monthly Reports (never includes any annual summary PDF).
 */
export function buildMonthlyReportsZipBytes(items: MonthlyReportZipItem[]): Uint8Array {
  const zipFiles: Zippable = {};
  const used = new Set<string>();

  const uniquePath = (candidate: string): string => {
    let out = candidate;
    let idx = 2;
    while (used.has(out.toLowerCase())) {
      const dot = candidate.lastIndexOf('.');
      out = dot > 0 ? `${candidate.slice(0, dot)}_(${idx})${candidate.slice(dot)}` : `${candidate}_(${idx})`;
      idx += 1;
    }
    used.add(out.toLowerCase());
    return out;
  };

  for (const item of items) {
    const mainPath = uniquePath(
      buildZipEntryForMonthlyReport(item.month, item.year, item.revisionNumber),
    );
    zipFiles[mainPath] = [item.pdfBytes, { level: 6 }];

    if (item.attachments && item.attachments.length > 0) {
      const mm = String(item.month).padStart(2, '0');
      for (const att of item.attachments) {
        const safeName = att.fileName.replace(/[/\\:*?"<>|]+/g, '-').trim() || 'lampiran.pdf';
        const attPath = uniquePath(
          `Laporan_Bulanan_${item.year}/Lampiran/${mm}_${safeName}`,
        );
        zipFiles[attPath] = [att.bytes, { level: 6 }];
      }
    }
  }

  if (Object.keys(zipFiles).length === 0) {
    throw new Error('Tidak ada berkas laporan bulanan untuk dikemas ke dalam arsip ZIP.');
  }

  return zipSync(zipFiles, { level: 6 });
}
