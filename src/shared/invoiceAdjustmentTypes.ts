export type InvoiceDiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export type InvoiceAdditionalChargeEffect = 'ADD' | 'SUBTRACT';

export type AdjustmentRowKind = 'DISCOUNT' | 'PPH21_GROSS_UP' | 'ADDITIONAL_CHARGES';

export type GrossUpTaxBaseMode = 'NET_PLUS_TAXABLE_CHARGES' | 'SUBTOTAL_PLUS_TAXABLE_CHARGES';

export interface Pph21GrossUpConfig {
  enabled: boolean;
  ratePercent: number; // default 2.5, strictly >= 0 and < 100
  includeAdditionalChargesByDefault: boolean;
  taxBaseMode: GrossUpTaxBaseMode;
  customLabel: string; // empty string uses default formatted label
  taxBase: number; // computed integer Rupiah >= 0
  amount: number; // computed integer Rupiah >= 0
}

export interface InvoiceDiscountConfig {
  enabled: boolean;
  type: InvoiceDiscountType;
  percentage: number; // 0..100
  fixedAmount: number; // integer Rupiah >= 0
  computedAmount: number; // computed integer Rupiah >= 0
  customLabel: string; // empty string uses default formatted label
}

export interface InvoiceAdditionalChargeItem {
  id: string;
  name: string;
  effect?: InvoiceAdditionalChargeEffect; // default 'ADD' (backward compatible)
  amount: number; // integer Rupiah >= 0
  includeInGrossUp: boolean;
  notes: string;
  sortOrder: number;
}

export interface InvoiceAdjustmentSummary {
  subtotal: number;
  discountAmount: number;
  netServiceAmount: number;
  additionalChargesTotal: number; // signed net total (ADD minus SUBTRACT)
  taxableAdditionalChargesTotal: number; // signed net total of items included in Gross Up
  nonTaxableAdditionalChargesTotal: number; // signed net total of items excluded from Gross Up
  grossUpTaxBase: number;
  grossUpAmount: number;
  grandTotal: number;
}

export interface InvoiceAdjustments {
  pph21GrossUp: Pph21GrossUpConfig;
  discount: InvoiceDiscountConfig;
  additionalCharges: InvoiceAdditionalChargeItem[];
  summary: InvoiceAdjustmentSummary;
}

export interface PdfAdjustmentDisplaySettings {
  showSubtotalOnPdf: boolean;
  showDiscountPercentOnPdf: boolean;
  showGrossUpPercentOnPdf: boolean;
  showMinusSignOnDiscount: boolean;
  hideZeroAdjustments: boolean;
  pph21Label: string; // default "PPh 21"
  discountLabel: string; // default "Diskon"
  subtotalLabel: string; // default "Subtotal"
  rowOrder: AdjustmentRowKind[]; // default ['DISCOUNT', 'PPH21_GROSS_UP', 'ADDITIONAL_CHARGES']
}

export interface InvoiceAdjustmentSettings {
  defaultPph21Enabled: boolean;
  defaultPph21RatePercent: number;
  defaultPph21IncludeAdditionalCharges: boolean;
  defaultDiscountEnabled: boolean;
  defaultDiscountType: InvoiceDiscountType;
  defaultDiscountPercentage: number;
  defaultDiscountFixedAmount: number;
  pdfDisplay: PdfAdjustmentDisplaySettings;
  updatedAt: string;
}

export interface InvoiceChargeTemplate {
  id: string;
  name: string;
  defaultEffect?: InvoiceAdditionalChargeEffect; // default 'ADD'
  defaultAmount: number;
  defaultIncludeInGrossUp: boolean;
  defaultNotes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PdfRenderedAdjustmentRow {
  kind: 'SUBTOTAL' | 'DISCOUNT' | 'PPH21_GROSS_UP' | 'ADDITIONAL_CHARGE';
  label: string;
  amountText: string;
  rawAmount: number;
  effect?: InvoiceAdditionalChargeEffect;
  isSubtotal?: boolean;
}
