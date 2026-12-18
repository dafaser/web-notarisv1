import { calculateItemsTotal, formatRupiah } from './domain';
import type {
  AdjustmentRowKind,
  GrossUpTaxBaseMode,
  InvoiceAdditionalChargeEffect,
  InvoiceAdditionalChargeItem,
  InvoiceAdjustments,
  InvoiceAdjustmentSettings,
  InvoiceAdjustmentSummary,
  InvoiceDiscountConfig,
  InvoiceDiscountType,
  PdfAdjustmentDisplaySettings,
  PdfRenderedAdjustmentRow,
  Pph21GrossUpConfig,
} from './invoiceAdjustmentTypes';
import type { DocumentLineItem, NotaryDocument } from './types';

export const DEFAULT_PPH21_RATE_PERCENT = 2.5;
export const DISCOUNT_PERCENT_PRESETS = [5, 10, 15, 20, 25, 50] as const;
export const MAX_ADDITIONAL_CHARGES = 50;

export const DEFAULT_ADJUSTMENT_ROW_ORDER: AdjustmentRowKind[] = [
  'DISCOUNT',
  'PPH21_GROSS_UP',
  'ADDITIONAL_CHARGES',
];

export const DEFAULT_PDF_ADJUSTMENT_DISPLAY: PdfAdjustmentDisplaySettings = {
  showSubtotalOnPdf: false,
  showDiscountPercentOnPdf: true,
  showGrossUpPercentOnPdf: true,
  showMinusSignOnDiscount: false,
  hideZeroAdjustments: true,
  pph21Label: 'PPh 21',
  discountLabel: 'Diskon',
  subtotalLabel: 'Subtotal',
  rowOrder: [...DEFAULT_ADJUSTMENT_ROW_ORDER],
};

export const DEFAULT_INVOICE_ADJUSTMENT_SETTINGS: InvoiceAdjustmentSettings = {
  defaultPph21Enabled: false,
  defaultPph21RatePercent: DEFAULT_PPH21_RATE_PERCENT,
  defaultPph21IncludeAdditionalCharges: false,
  defaultDiscountEnabled: false,
  defaultDiscountType: 'PERCENTAGE',
  defaultDiscountPercentage: 0,
  defaultDiscountFixedAmount: 0,
  pdfDisplay: { ...DEFAULT_PDF_ADJUSTMENT_DISPLAY, rowOrder: [...DEFAULT_ADJUSTMENT_ROW_ORDER] },
  updatedAt: new Date(0).toISOString(),
};

/**
 * Normalizes decimal percentage input supporting Indonesian comma (",") and dot (".").
 */
export function parseDecimalPercentInput(raw: string | number): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return Math.round(raw * 10000) / 10000;
  }
  const trimmed = String(raw ?? '').trim().replace(/%/g, '').trim();
  if (!trimmed) return 0;
  // Accept digits with single comma or dot decimal separator
  if (!/^\d+([.,]\d{0,4})?$/.test(trimmed)) {
    return null;
  }
  const normalized = trimmed.replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 10000) / 10000;
}

/**
 * Formats a percentage value in Indonesian decimal format (e.g., 2.5 -> "2,5", 10 -> "10").
 */
export function formatIndonesianRate(value: number, maxFractionDigits = 2): string {
  if (!Number.isFinite(value)) return '0';
  const factor = Math.pow(10, maxFractionDigits);
  const rounded = Math.round(value * factor) / factor;
  const fixed = rounded.toFixed(maxFractionDigits).replace(/\.?0+$/, '');
  return fixed.replace('.', ',');
}

export function sanitizeRowOrder(raw?: unknown): AdjustmentRowKind[] {
  const valid: AdjustmentRowKind[] = ['DISCOUNT', 'PPH21_GROSS_UP', 'ADDITIONAL_CHARGES'];
  if (!Array.isArray(raw)) return [...DEFAULT_ADJUSTMENT_ROW_ORDER];
  const seen = new Set<AdjustmentRowKind>();
  const result: AdjustmentRowKind[] = [];
  for (const item of raw) {
    if (
      (item === 'DISCOUNT' || item === 'PPH21_GROSS_UP' || item === 'ADDITIONAL_CHARGES') &&
      !seen.has(item)
    ) {
      seen.add(item);
      result.push(item);
    }
  }
  for (const fallback of valid) {
    if (!seen.has(fallback)) result.push(fallback);
  }
  return result;
}

export function sanitizePdfAdjustmentDisplay(
  raw?: Partial<PdfAdjustmentDisplaySettings> | null,
): PdfAdjustmentDisplaySettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_PDF_ADJUSTMENT_DISPLAY,
      rowOrder: [...DEFAULT_ADJUSTMENT_ROW_ORDER],
    };
  }
  return {
    showSubtotalOnPdf: Boolean(raw.showSubtotalOnPdf),
    showDiscountPercentOnPdf:
      raw.showDiscountPercentOnPdf !== undefined ? Boolean(raw.showDiscountPercentOnPdf) : true,
    showGrossUpPercentOnPdf:
      raw.showGrossUpPercentOnPdf !== undefined ? Boolean(raw.showGrossUpPercentOnPdf) : true,
    showMinusSignOnDiscount: Boolean(raw.showMinusSignOnDiscount),
    hideZeroAdjustments:
      raw.hideZeroAdjustments !== undefined ? Boolean(raw.hideZeroAdjustments) : true,
    pph21Label: String(raw.pph21Label ?? 'PPh 21').trim().slice(0, 80) || 'PPh 21',
    discountLabel: String(raw.discountLabel ?? 'Diskon').trim().slice(0, 80) || 'Diskon',
    subtotalLabel: String(raw.subtotalLabel ?? 'Subtotal').trim().slice(0, 80) || 'Subtotal',
    rowOrder: sanitizeRowOrder(raw.rowOrder),
  };
}

export function createEmptyInvoiceAdjustments(
  settings?: InvoiceAdjustmentSettings | null,
): InvoiceAdjustments {
  const rate =
    settings && Number.isFinite(settings.defaultPph21RatePercent) && settings.defaultPph21RatePercent >= 0 && settings.defaultPph21RatePercent < 100
      ? settings.defaultPph21RatePercent
      : DEFAULT_PPH21_RATE_PERCENT;
  const discType: InvoiceDiscountType =
    settings?.defaultDiscountType === 'FIXED_AMOUNT' ? 'FIXED_AMOUNT' : 'PERCENTAGE';
  const discPct =
    settings && Number.isFinite(settings.defaultDiscountPercentage) && settings.defaultDiscountPercentage >= 0 && settings.defaultDiscountPercentage <= 100
      ? settings.defaultDiscountPercentage
      : 0;
  const discFixed =
    settings && Number.isFinite(settings.defaultDiscountFixedAmount) && settings.defaultDiscountFixedAmount >= 0
      ? Math.round(settings.defaultDiscountFixedAmount)
      : 0;

  return {
    pph21GrossUp: {
      enabled: Boolean(settings?.defaultPph21Enabled),
      ratePercent: rate,
      includeAdditionalChargesByDefault: Boolean(settings?.defaultPph21IncludeAdditionalCharges),
      taxBaseMode: 'NET_PLUS_TAXABLE_CHARGES',
      customLabel: '',
      taxBase: 0,
      amount: 0,
    },
    discount: {
      enabled: Boolean(settings?.defaultDiscountEnabled),
      type: discType,
      percentage: discPct,
      fixedAmount: discFixed,
      computedAmount: 0,
      customLabel: '',
    },
    additionalCharges: [],
    summary: {
      subtotal: 0,
      discountAmount: 0,
      netServiceAmount: 0,
      additionalChargesTotal: 0,
      taxableAdditionalChargesTotal: 0,
      nonTaxableAdditionalChargesTotal: 0,
      grossUpTaxBase: 0,
      grossUpAmount: 0,
      grandTotal: 0,
    },
  };
}

export function normalizeChargeEffect(raw?: unknown): InvoiceAdditionalChargeEffect {
  return raw === 'SUBTRACT' ? 'SUBTRACT' : 'ADD';
}

export function sanitizeAdditionalCharges(
  raw?: Partial<InvoiceAdditionalChargeItem>[] | null,
): InvoiceAdditionalChargeItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_ADDITIONAL_CHARGES).map((item, idx) => ({
    id:
      String(item?.id || `chg_${idx + 1}`)
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64) || `chg_${idx + 1}`,
    name: String(item?.name ?? '').slice(0, 160),
    effect: normalizeChargeEffect(item?.effect),
    amount:
      typeof item?.amount === 'number' && Number.isFinite(item.amount) && item.amount >= 0
        ? Math.round(item.amount)
        : 0,
    includeInGrossUp: Boolean(item?.includeInGrossUp),
    notes: String(item?.notes ?? '').slice(0, 300),
    sortOrder: typeof item?.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? Math.trunc(item.sortOrder) : idx,
  }));
}

/**
 * Normalizes any raw/legacy adjustment object and recalculates all derived fields
 * deterministically from the line items subtotal.
 */
export function calculateInvoiceAdjustments(
  subtotalInput: number,
  rawAdjustments?: Partial<InvoiceAdjustments> | null,
): InvoiceAdjustments {
  const subtotal =
    Number.isFinite(subtotalInput) && subtotalInput > 0 ? Math.round(subtotalInput) : 0;

  const base = createEmptyInvoiceAdjustments();
  const rawPph = rawAdjustments?.pph21GrossUp;
  const rawDisc = rawAdjustments?.discount;
  const charges = sanitizeAdditionalCharges(rawAdjustments?.additionalCharges);

  const discountEnabled = Boolean(rawDisc?.enabled);
  const discountType: InvoiceDiscountType =
    rawDisc?.type === 'FIXED_AMOUNT' ? 'FIXED_AMOUNT' : 'PERCENTAGE';
  const rawPercentage =
    typeof rawDisc?.percentage === 'number' && Number.isFinite(rawDisc.percentage)
      ? rawDisc.percentage
      : 0;
  const rawFixedAmount =
    typeof rawDisc?.fixedAmount === 'number' && Number.isFinite(rawDisc.fixedAmount)
      ? Math.round(rawDisc.fixedAmount)
      : 0;

  let discountAmount = 0;
  if (discountEnabled && subtotal > 0) {
    if (discountType === 'PERCENTAGE') {
      const clampedPct = Math.min(100, Math.max(0, rawPercentage));
      discountAmount = Math.round((subtotal * clampedPct) / 100);
    } else {
      discountAmount = Math.min(subtotal, Math.max(0, rawFixedAmount));
    }
  }
  discountAmount = Math.min(subtotal, Math.max(0, discountAmount));

  const netServiceAmount = Math.max(0, subtotal - discountAmount);

  let additionalChargesTotal = 0;
  let taxableAdditionalChargesTotal = 0;
  let nonTaxableAdditionalChargesTotal = 0;
  for (const charge of charges) {
    const amt = Math.max(0, Math.round(charge.amount));
    const signedAmt = normalizeChargeEffect(charge.effect) === 'SUBTRACT' ? -amt : amt;
    additionalChargesTotal += signedAmt;
    if (charge.includeInGrossUp) {
      taxableAdditionalChargesTotal += signedAmt;
    } else {
      nonTaxableAdditionalChargesTotal += signedAmt;
    }
  }

  const pphEnabled = Boolean(rawPph?.enabled);
  const rawRate =
    typeof rawPph?.ratePercent === 'number' && Number.isFinite(rawPph.ratePercent)
      ? rawPph.ratePercent
      : DEFAULT_PPH21_RATE_PERCENT;
  const taxBaseMode: GrossUpTaxBaseMode =
    rawPph?.taxBaseMode === 'SUBTOTAL_PLUS_TAXABLE_CHARGES'
      ? 'SUBTOTAL_PLUS_TAXABLE_CHARGES'
      : 'NET_PLUS_TAXABLE_CHARGES';

  const grossUpTaxBase = Math.max(
    0,
    (taxBaseMode === 'SUBTOTAL_PLUS_TAXABLE_CHARGES' ? subtotal : netServiceAmount) +
      taxableAdditionalChargesTotal,
  );

  let grossUpAmount = 0;
  if (pphEnabled && grossUpTaxBase > 0 && rawRate > 0 && rawRate < 100) {
    grossUpAmount = Math.round((grossUpTaxBase * rawRate) / (100 - rawRate));
  }

  const grandTotal = Math.max(0, netServiceAmount + additionalChargesTotal + grossUpAmount);

  const pph21GrossUp: Pph21GrossUpConfig = {
    enabled: pphEnabled,
    ratePercent: rawRate,
    includeAdditionalChargesByDefault: Boolean(rawPph?.includeAdditionalChargesByDefault),
    taxBaseMode,
    customLabel: String(rawPph?.customLabel ?? '').slice(0, 120),
    taxBase: pphEnabled ? grossUpTaxBase : 0,
    amount: grossUpAmount,
  };

  const discount: InvoiceDiscountConfig = {
    enabled: discountEnabled,
    type: discountType,
    percentage: rawPercentage,
    fixedAmount: rawFixedAmount,
    computedAmount: discountAmount,
    customLabel: String(rawDisc?.customLabel ?? '').slice(0, 120),
  };

  const summary: InvoiceAdjustmentSummary = {
    subtotal,
    discountAmount,
    netServiceAmount,
    additionalChargesTotal,
    taxableAdditionalChargesTotal,
    nonTaxableAdditionalChargesTotal,
    grossUpTaxBase: pphEnabled ? grossUpTaxBase : 0,
    grossUpAmount,
    grandTotal,
  };

  return {
    ...base,
    pph21GrossUp,
    discount,
    additionalCharges: charges,
    summary,
  };
}

export function calculateInvoiceFromItems(
  items: DocumentLineItem[],
  rawAdjustments?: Partial<InvoiceAdjustments> | null,
): InvoiceAdjustments {
  const subtotal = calculateItemsTotal(items);
  return calculateInvoiceAdjustments(subtotal, rawAdjustments);
}

/**
 * Checks whether an Invoice has any active adjustment component configured.
 */
export function hasActiveAdjustments(adjustments?: Partial<InvoiceAdjustments> | null): boolean {
  if (!adjustments) return false;
  if (adjustments.pph21GrossUp?.enabled) return true;
  if (adjustments.discount?.enabled) return true;
  if (Array.isArray(adjustments.additionalCharges) && adjustments.additionalCharges.length > 0) {
    return true;
  }
  return false;
}

/**
 * Checks whether an Invoice has any adjustment that actually affects totals or PDF rows.
 */
export function hasEffectiveAdjustments(adjustments?: InvoiceAdjustments | null): boolean {
  if (!adjustments) return false;
  return (
    adjustments.summary.discountAmount > 0 ||
    adjustments.summary.grossUpAmount > 0 ||
    adjustments.summary.additionalChargesTotal !== 0 ||
    adjustments.additionalCharges.some((c) => c.amount > 0)
  );
}

/**
 * Preserves equivalent discount value when user switches between Percentage and Fixed Amount.
 */
export function switchDiscountMethod(
  current: InvoiceDiscountConfig,
  nextType: InvoiceDiscountType,
  subtotal: number,
): InvoiceDiscountConfig {
  if (current.type === nextType) return current;
  const safeSubtotal = Math.max(0, Math.round(subtotal));

  if (nextType === 'FIXED_AMOUNT') {
    const computedRp =
      safeSubtotal > 0
        ? Math.min(safeSubtotal, Math.max(0, Math.round((safeSubtotal * current.percentage) / 100)))
        : current.fixedAmount;
    return {
      ...current,
      type: 'FIXED_AMOUNT',
      fixedAmount: computedRp,
      computedAmount: computedRp,
    };
  }

  // Switching FIXED_AMOUNT -> PERCENTAGE
  const computedPct =
    safeSubtotal > 0
      ? Math.min(100, Math.max(0, Math.round((current.fixedAmount / safeSubtotal) * 10000) / 100))
      : current.percentage;
  return {
    ...current,
    type: 'PERCENTAGE',
    percentage: computedPct,
    computedAmount:
      safeSubtotal > 0 ? Math.round((safeSubtotal * computedPct) / 100) : 0,
  };
}

/**
 * Computes equivalent helper text for Discount UI.
 * Returns null / "—" when subtotal is 0 for percentage-from-fixed.
 */
export function getDiscountEquivalentDisplay(
  discount: InvoiceDiscountConfig,
  subtotal: number,
): { equivalentText: string; effectivePercent: number | null; effectiveAmount: number } {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  if (discount.type === 'PERCENTAGE') {
    const amt =
      safeSubtotal > 0
        ? Math.min(safeSubtotal, Math.max(0, Math.round((safeSubtotal * discount.percentage) / 100)))
        : 0;
    return {
      equivalentText: `Potongan ${formatRupiah(amt)}`,
      effectivePercent: discount.percentage,
      effectiveAmount: amt,
    };
  }

  if (safeSubtotal <= 0) {
    return {
      equivalentText: 'Setara — dari subtotal',
      effectivePercent: null,
      effectiveAmount: Math.max(0, Math.round(discount.fixedAmount)),
    };
  }
  const pct = (discount.fixedAmount / safeSubtotal) * 100;
  return {
    equivalentText: `Setara ${formatIndonesianRate(pct, 2)}% dari subtotal`,
    effectivePercent: pct,
    effectiveAmount: Math.min(safeSubtotal, Math.max(0, Math.round(discount.fixedAmount))),
  };
}

/**
 * Builds the PDF label for PPh 21 Gross Up row.
 */
export function buildPph21PdfLabel(
  config: Pph21GrossUpConfig,
  display: PdfAdjustmentDisplaySettings,
): string {
  const custom = config.customLabel.trim();
  if (custom) return custom;
  const baseLabel = display.pph21Label.trim() || 'PPh 21';
  if (display.showGrossUpPercentOnPdf) {
    return `${baseLabel} (gross up ${formatIndonesianRate(config.ratePercent, 2)}%)`;
  }
  return `${baseLabel} (gross up)`;
}

/**
 * Builds the PDF label for Discount row.
 */
export function buildDiscountPdfLabel(
  config: InvoiceDiscountConfig,
  display: PdfAdjustmentDisplaySettings,
): string {
  const custom = config.customLabel.trim();
  if (custom) return custom;
  const baseLabel = display.discountLabel.trim() || 'Diskon';
  if (config.type === 'PERCENTAGE' && display.showDiscountPercentOnPdf && config.percentage > 0) {
    return `${baseLabel} (${formatIndonesianRate(config.percentage, 2)}%)`;
  }
  return `${baseLabel} :`;
}

/**
 * Generates the ordered list of merged adjustment rows to render in the Invoice PDF table
 * immediately BEFORE the Total row.
 */
export function buildPdfAdjustmentRows(
  adjustments: InvoiceAdjustments | null | undefined,
  rawDisplay?: Partial<PdfAdjustmentDisplaySettings> | null,
): PdfRenderedAdjustmentRow[] {
  if (!adjustments) return [];
  const display = sanitizePdfAdjustmentDisplay(rawDisplay);
  const rows: PdfRenderedAdjustmentRow[] = [];

  const activeBodyRows: PdfRenderedAdjustmentRow[] = [];

  for (const kind of display.rowOrder) {
    if (kind === 'DISCOUNT') {
      const amt = adjustments.summary.discountAmount;
      const shouldShow =
        adjustments.discount.enabled && (!display.hideZeroAdjustments || amt > 0);
      if (shouldShow) {
        const formatted = formatRupiah(amt);
        activeBodyRows.push({
          kind: 'DISCOUNT',
          label: buildDiscountPdfLabel(adjustments.discount, display),
          amountText: display.showMinusSignOnDiscount && amt > 0 ? `-${formatted}` : formatted,
          rawAmount: amt,
        });
      }
    } else if (kind === 'PPH21_GROSS_UP') {
      const amt = adjustments.summary.grossUpAmount;
      const shouldShow =
        adjustments.pph21GrossUp.enabled && (!display.hideZeroAdjustments || amt > 0);
      if (shouldShow) {
        activeBodyRows.push({
          kind: 'PPH21_GROSS_UP',
          label: buildPph21PdfLabel(adjustments.pph21GrossUp, display),
          amountText: formatRupiah(amt),
          rawAmount: amt,
        });
      }
    } else if (kind === 'ADDITIONAL_CHARGES') {
      const sortedCharges = [...adjustments.additionalCharges].sort(
        (a, b) => a.sortOrder - b.sortOrder,
      );
      for (const ch of sortedCharges) {
        const name = ch.name.trim();
        const amt = Math.max(0, Math.round(ch.amount));
        const effect = normalizeChargeEffect(ch.effect);
        const isSubtract = effect === 'SUBTRACT';
        const shouldShow = Boolean(name) && (!display.hideZeroAdjustments || amt > 0);
        if (shouldShow) {
          const formatted = formatRupiah(amt);
          activeBodyRows.push({
            kind: 'ADDITIONAL_CHARGE',
            label: name,
            amountText: isSubtract && amt > 0 ? `-${formatted}` : formatted,
            rawAmount: isSubtract ? -amt : amt,
            effect,
          });
        }
      }
    }
  }

  // Only show optional Subtotal row when there is at least one visible adjustment row
  if (display.showSubtotalOnPdf && activeBodyRows.length > 0) {
    rows.push({
      kind: 'SUBTOTAL',
      label: display.subtotalLabel || 'Subtotal',
      amountText: formatRupiah(adjustments.summary.subtotal),
      rawAmount: adjustments.summary.subtotal,
      isSubtotal: true,
    });
  }

  rows.push(...activeBodyRows);
  return rows;
}

/**
 * Validates Invoice Adjustments before Draft/Finalize submission.
 * Returns field-keyed error messages in Indonesian.
 */
export function validateInvoiceAdjustments(
  subtotal: number,
  rawAdjustments?: Partial<InvoiceAdjustments> | null,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!rawAdjustments) return errors;

  // 1. Validate PPh 21 Gross Up
  if (rawAdjustments.pph21GrossUp?.enabled) {
    const rate = rawAdjustments.pph21GrossUp.ratePercent;
    if (typeof rate !== 'number' || !Number.isFinite(rate)) {
      errors.pph21Rate = 'Tarif PPh 21 Gross Up harus berupa angka yang valid.';
    } else if (rate < 0) {
      errors.pph21Rate = 'Tarif PPh 21 Gross Up tidak boleh negatif.';
    } else if (rate >= 100) {
      errors.pph21Rate = 'Tarif PPh 21 Gross Up harus kurang dari 100%.';
    }
  }

  // 2. Validate Discount
  if (rawAdjustments.discount?.enabled) {
    const disc = rawAdjustments.discount;
    if (disc.type === 'PERCENTAGE') {
      if (typeof disc.percentage !== 'number' || !Number.isFinite(disc.percentage)) {
        errors.discountValue = 'Persentase diskon harus berupa angka yang valid.';
      } else if (disc.percentage < 0) {
        errors.discountValue = 'Persentase diskon tidak boleh negatif.';
      } else if (disc.percentage > 100) {
        errors.discountValue = 'Persentase diskon tidak boleh melebihi 100%.';
      }
    } else {
      if (typeof disc.fixedAmount !== 'number' || !Number.isSafeInteger(disc.fixedAmount)) {
        errors.discountValue = 'Nominal diskon harus berupa bilangan bulat Rupiah.';
      } else if (disc.fixedAmount < 0) {
        errors.discountValue = 'Nominal diskon tidak boleh negatif.';
      } else if (subtotal > 0 && disc.fixedAmount > subtotal) {
        errors.discountValue = `Nominal diskon (${formatRupiah(disc.fixedAmount)}) tidak boleh melebihi Subtotal (${formatRupiah(subtotal)}).`;
      }
    }
  }

  // 3. Validate Additional Charges
  if (Array.isArray(rawAdjustments.additionalCharges)) {
    if (rawAdjustments.additionalCharges.length > MAX_ADDITIONAL_CHARGES) {
      errors.additionalCharges = `Maksimal ${MAX_ADDITIONAL_CHARGES} baris biaya tambahan per Invoice.`;
    }
    for (let i = 0; i < rawAdjustments.additionalCharges.length; i += 1) {
      const ch = rawAdjustments.additionalCharges[i];
      if (!String(ch.name ?? '').trim()) {
        errors[`additionalCharge_${ch.id || i}`] = `Nama biaya tambahan #${i + 1} wajib diisi.`;
        if (!errors.additionalCharges) {
          errors.additionalCharges = 'Setiap baris biaya tambahan wajib memiliki nama biaya.';
        }
      }
      if (!Number.isSafeInteger(ch.amount) || ch.amount < 0) {
        errors[`additionalCharge_${ch.id || i}`] = `Nominal biaya tambahan #${i + 1} tidak boleh negatif.`;
        if (!errors.additionalCharges) {
          errors.additionalCharges = 'Nominal biaya tambahan harus berupa bilangan bulat Rupiah ≥ 0.';
        }
      }
    }
  }

  // 4. Validate resulting Grand Total (including un-clamped check for subtractive other charges)
  const computed = calculateInvoiceAdjustments(subtotal, rawAdjustments);
  const rawGrandTotal =
    computed.summary.netServiceAmount +
    computed.summary.additionalChargesTotal +
    computed.summary.grossUpAmount;
  if (rawGrandTotal < 0 || computed.summary.grandTotal < 0) {
    const msg =
      'Total pengurangan pada Biaya Lainnya melebihi nilai tagihan sehingga total akhir menjadi kurang dari Rp0.';
    errors.grandTotal = msg;
    if (!errors.additionalCharges) {
      errors.additionalCharges = msg;
    }
  }

  return errors;
}

/**
 * Backward-compatible accessor for any NotaryDocument (legacy or new).
 * Legacy documents without `invoiceAdjustments` seamlessly yield subtotal = totalAmount and 0 adjustments.
 */
export function getDocumentAdjustmentSummary(doc: Pick<NotaryDocument, 'type' | 'items' | 'totalAmount' | 'invoiceAdjustments'>): InvoiceAdjustmentSummary {
  if (doc.type === 'INVOICE' && doc.invoiceAdjustments?.summary) {
    const s = doc.invoiceAdjustments.summary;
    return {
      subtotal: Number.isFinite(s.subtotal) ? Math.round(s.subtotal) : doc.totalAmount,
      discountAmount: Number.isFinite(s.discountAmount) ? Math.round(s.discountAmount) : 0,
      netServiceAmount: Number.isFinite(s.netServiceAmount) ? Math.round(s.netServiceAmount) : doc.totalAmount,
      additionalChargesTotal: Number.isFinite(s.additionalChargesTotal) ? Math.round(s.additionalChargesTotal) : 0,
      taxableAdditionalChargesTotal: Number.isFinite(s.taxableAdditionalChargesTotal) ? Math.round(s.taxableAdditionalChargesTotal) : 0,
      nonTaxableAdditionalChargesTotal: Number.isFinite(s.nonTaxableAdditionalChargesTotal) ? Math.round(s.nonTaxableAdditionalChargesTotal) : 0,
      grossUpTaxBase: Number.isFinite(s.grossUpTaxBase) ? Math.round(s.grossUpTaxBase) : 0,
      grossUpAmount: Number.isFinite(s.grossUpAmount) ? Math.round(s.grossUpAmount) : 0,
      grandTotal: doc.totalAmount,
    };
  }
  const subtotal = calculateItemsTotal(doc.items || []);
  const grandTotal = Number.isFinite(doc.totalAmount) ? Math.round(doc.totalAmount) : subtotal;
  return {
    subtotal: subtotal || grandTotal,
    discountAmount: 0,
    netServiceAmount: subtotal || grandTotal,
    additionalChargesTotal: 0,
    taxableAdditionalChargesTotal: 0,
    nonTaxableAdditionalChargesTotal: 0,
    grossUpTaxBase: 0,
    grossUpAmount: 0,
    grandTotal,
  };
}
