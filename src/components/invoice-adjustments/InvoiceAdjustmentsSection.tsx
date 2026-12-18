import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Percent,
  Plus,
  Receipt,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { formatRupiah, formatRupiahInputDigits, parseRupiahInteger } from '../../shared/domain';
import {
  DISCOUNT_PERCENT_PRESETS,
  formatIndonesianRate,
  getDiscountEquivalentDisplay,
  hasActiveAdjustments,
  MAX_ADDITIONAL_CHARGES,
  normalizeChargeEffect,
  parseDecimalPercentInput,
  switchDiscountMethod,
} from '../../shared/invoiceAdjustmentDomain';
import type {
  GrossUpTaxBaseMode,
  InvoiceAdditionalChargeEffect,
  InvoiceAdditionalChargeItem,
  InvoiceAdjustments,
  InvoiceChargeTemplate,
  InvoiceDiscountType,
} from '../../shared/types';

interface InvoiceAdjustmentsSectionProps {
  subtotal: number;
  adjustments: InvoiceAdjustments;
  chargeTemplates: InvoiceChargeTemplate[];
  chargeNameHistory?: string[];
  fieldErrors?: Record<string, string>;
  onChange: (next: InvoiceAdjustments) => void;
  defaultOpen?: boolean;
}

function createLocalChargeId(): string {
  return `chg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function InvoiceAdjustmentsSection({
  subtotal,
  adjustments,
  chargeTemplates,
  chargeNameHistory = [],
  fieldErrors = {},
  onChange,
  defaultOpen = false,
}: InvoiceAdjustmentsSectionProps) {
  const anyActive = hasActiveAdjustments(adjustments);
  const [isOpen, setIsOpen] = useState(defaultOpen || anyActive);
  const [pphAdvancedOpen, setPphAdvancedOpen] = useState(false);

  // Raw text inputs for decimal-friendly Indonesian comma/dot entry
  const [pphRateText, setPphRateText] = useState(
    formatIndonesianRate(adjustments.pph21GrossUp.ratePercent, 4),
  );
  const [discountPctText, setDiscountPctText] = useState(
    adjustments.discount.percentage > 0
      ? formatIndonesianRate(adjustments.discount.percentage, 4)
      : '',
  );

  const datalistId = useId();

  // Keep raw text synchronized when loaded from Draft/Final or external reset
  useEffect(() => {
    const parsedCurrent = parseDecimalPercentInput(pphRateText);
    if (parsedCurrent !== adjustments.pph21GrossUp.ratePercent) {
      setPphRateText(formatIndonesianRate(adjustments.pph21GrossUp.ratePercent, 4));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adjustments.pph21GrossUp.ratePercent]);

  useEffect(() => {
    const parsedCurrent = parseDecimalPercentInput(discountPctText);
    if (parsedCurrent !== adjustments.discount.percentage) {
      setDiscountPctText(
        adjustments.discount.percentage > 0
          ? formatIndonesianRate(adjustments.discount.percentage, 4)
          : '',
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adjustments.discount.percentage]);

  useEffect(() => {
    if (anyActive && !isOpen) {
      setIsOpen(true);
    }
    // Only auto-open when transitioning to active from loaded doc
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyActive]);

  const activeTemplates = useMemo(
    () => chargeTemplates.filter((t) => t.isActive),
    [chargeTemplates],
  );

  const autocompleteNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const tpl of activeTemplates) {
      const k = tpl.name.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(tpl.name.trim());
      }
    }
    for (const h of chargeNameHistory) {
      const k = h.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(h.trim());
      }
    }
    return list;
  }, [activeTemplates, chargeNameHistory]);

  const activeSummaryLine = useMemo(() => {
    const parts: string[] = [];
    if (adjustments.pph21GrossUp.enabled) {
      parts.push(
        `PPh 21 ${formatIndonesianRate(adjustments.pph21GrossUp.ratePercent, 2)}% (+${formatRupiah(adjustments.summary.grossUpAmount)})`,
      );
    }
    if (adjustments.discount.enabled) {
      const discLabel =
        adjustments.discount.type === 'PERCENTAGE'
          ? `Diskon ${formatIndonesianRate(adjustments.discount.percentage, 2)}%`
          : 'Diskon Nominal';
      parts.push(`${discLabel} (−${formatRupiah(adjustments.summary.discountAmount)})`);
    }
    if (adjustments.additionalCharges.length > 0) {
      const net = adjustments.summary.additionalChargesTotal;
      const formattedNet =
        net < 0 ? `−${formatRupiah(Math.abs(net))}` : `+${formatRupiah(net)}`;
      parts.push(
        `${adjustments.additionalCharges.length} Biaya Lainnya (${formattedNet})`,
      );
    }
    return parts.length > 0 ? parts.join(' · ') : 'Opsional · Tidak ada penyesuaian aktif';
  }, [adjustments]);

  const discountEquivalent = useMemo(
    () => getDiscountEquivalentDisplay(adjustments.discount, subtotal),
    [adjustments.discount, subtotal],
  );

  // Handlers: PPh 21 Gross Up
  const togglePph21 = (enabled: boolean) => {
    onChange({
      ...adjustments,
      pph21GrossUp: {
        ...adjustments.pph21GrossUp,
        enabled,
      },
    });
  };

  const handlePphRateChange = (raw: string) => {
    setPphRateText(raw);
    const parsed = parseDecimalPercentInput(raw);
    if (parsed !== null) {
      onChange({
        ...adjustments,
        pph21GrossUp: {
          ...adjustments.pph21GrossUp,
          ratePercent: parsed,
        },
      });
    }
  };

  const handlePphTaxBaseModeChange = (mode: GrossUpTaxBaseMode) => {
    onChange({
      ...adjustments,
      pph21GrossUp: {
        ...adjustments.pph21GrossUp,
        taxBaseMode: mode,
      },
    });
  };

  const handlePphCustomLabelChange = (customLabel: string) => {
    onChange({
      ...adjustments,
      pph21GrossUp: {
        ...adjustments.pph21GrossUp,
        customLabel: customLabel.slice(0, 120),
      },
    });
  };

  // Handlers: Discount
  const toggleDiscount = (enabled: boolean) => {
    onChange({
      ...adjustments,
      discount: {
        ...adjustments.discount,
        enabled,
      },
    });
  };

  const handleSwitchDiscountType = (nextType: InvoiceDiscountType) => {
    const converted = switchDiscountMethod(adjustments.discount, nextType, subtotal);
    setDiscountPctText(
      converted.percentage > 0 ? formatIndonesianRate(converted.percentage, 4) : '',
    );
    onChange({
      ...adjustments,
      discount: converted,
    });
  };

  const handleDiscountPercentInput = (raw: string) => {
    setDiscountPctText(raw);
    const parsed = parseDecimalPercentInput(raw);
    if (parsed !== null) {
      onChange({
        ...adjustments,
        discount: {
          ...adjustments.discount,
          type: 'PERCENTAGE',
          percentage: parsed,
        },
      });
    }
  };

  const handleDiscountPreset = (preset: number) => {
    setDiscountPctText(String(preset));
    onChange({
      ...adjustments,
      discount: {
        ...adjustments.discount,
        enabled: true,
        type: 'PERCENTAGE',
        percentage: preset,
      },
    });
  };

  const handleDiscountFixedInput = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '');
    const parsed = parseRupiahInteger(digitsOnly);
    if (parsed === null) return;
    onChange({
      ...adjustments,
      discount: {
        ...adjustments.discount,
        type: 'FIXED_AMOUNT',
        fixedAmount: parsed,
      },
    });
  };

  const handleDiscountCustomLabel = (customLabel: string) => {
    onChange({
      ...adjustments,
      discount: {
        ...adjustments.discount,
        customLabel: customLabel.slice(0, 120),
      },
    });
  };

  // Handlers: Additional Charges (Menambah / Mengurangi Tagihan)
  const handleAddCharge = (
    template?: InvoiceChargeTemplate,
    initialEffect: InvoiceAdditionalChargeEffect = 'ADD',
  ) => {
    if (adjustments.additionalCharges.length >= MAX_ADDITIONAL_CHARGES) return;
    const nextItem: InvoiceAdditionalChargeItem = {
      id: createLocalChargeId(),
      name: template ? template.name : '',
      effect: template ? normalizeChargeEffect(template.defaultEffect) : initialEffect,
      amount: template ? template.defaultAmount : 0,
      includeInGrossUp: template
        ? template.defaultIncludeInGrossUp
        : initialEffect === 'ADD'
          ? adjustments.pph21GrossUp.includeAdditionalChargesByDefault
          : false,
      notes: template ? template.defaultNotes : '',
      sortOrder: adjustments.additionalCharges.length,
    };
    onChange({
      ...adjustments,
      additionalCharges: [...adjustments.additionalCharges, nextItem],
    });
  };

  const handleUpdateCharge = (
    id: string,
    patch: Partial<InvoiceAdditionalChargeItem>,
  ) => {
    onChange({
      ...adjustments,
      additionalCharges: adjustments.additionalCharges.map((ch) =>
        ch.id === id ? { ...ch, ...patch } : ch,
      ),
    });
  };

  const handleRemoveCharge = (id: string) => {
    onChange({
      ...adjustments,
      additionalCharges: adjustments.additionalCharges
        .filter((ch) => ch.id !== id)
        .map((ch, idx) => ({ ...ch, sortOrder: idx })),
    });
  };

  const handleMoveCharge = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= adjustments.additionalCharges.length) return;
    const next = [...adjustments.additionalCharges];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange({
      ...adjustments,
      additionalCharges: next.map((ch, idx) => ({ ...ch, sortOrder: idx })),
    });
  };

  const pphRateError =
    fieldErrors.pph21Rate ||
    (adjustments.pph21GrossUp.enabled &&
    (adjustments.pph21GrossUp.ratePercent < 0 || adjustments.pph21GrossUp.ratePercent >= 100)
      ? 'Tarif PPh 21 harus berada di antara 0% dan kurang dari 100%.'
      : null);

  const discountValueError =
    fieldErrors.discountValue ||
    (adjustments.discount.enabled &&
    adjustments.discount.type === 'PERCENTAGE' &&
    (adjustments.discount.percentage < 0 || adjustments.discount.percentage > 100)
      ? 'Persentase diskon harus berada di antara 0% dan 100%.'
      : adjustments.discount.enabled &&
          adjustments.discount.type === 'FIXED_AMOUNT' &&
          subtotal > 0 &&
          adjustments.discount.fixedAmount > subtotal
        ? `Nominal diskon tidak boleh melebihi Subtotal (${formatRupiah(subtotal)}).`
        : null);

  return (
    <section
      aria-label="Penyesuaian Tagihan"
      className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden"
    >
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--color-background)]/60 transition-colors min-h-[48px]"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-soft)] text-[var(--color-primary-text)] flex items-center justify-center shrink-0 mt-0.5">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                Penyesuaian Tagihan
              </h2>
              {anyActive && (
                <span className="text-[11px] font-semibold text-[var(--color-primary-text)]">
                  · Aktif
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--color-text-muted)] truncate mt-0.5">
              {isOpen
                ? 'Tambahkan PPh 21, diskon, atau biaya lainnya (penambah/pengurang) untuk menyesuaikan total tagihan Invoice.'
                : activeSummaryLine}
            </p>
          </div>
        </div>
        <span className="text-[var(--color-text-muted)] shrink-0">
          {isOpen ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {isOpen && (
        <div className="border-t border-[var(--color-divider)] p-4 space-y-4">
          {/* ==============================================================
              1. PPh 21 (Gross Up)
             ============================================================== */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/55 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Percent
                  className="w-4 h-4 text-[var(--color-primary-text)] shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                    PPh 21 (Gross Up)
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Rumus Gross Up: Dasar × Tarif ÷ (100 − Tarif)
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 shrink-0 min-h-[44px]">
                <input
                  type="checkbox"
                  checked={adjustments.pph21GrossUp.enabled}
                  onChange={(e) => togglePph21(e.target.checked)}
                  className="w-4 h-4 rounded border-[var(--color-border)] accent-[var(--color-primary)]"
                />
                <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                  Aktif
                </span>
              </label>
            </div>

            {adjustments.pph21GrossUp.enabled && (
              <div className="space-y-3 pt-2 border-t border-[var(--color-divider)]">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                  <div className="sm:col-span-5 space-y-1">
                    <label
                      htmlFor="adj-pph21-rate"
                      className="block text-xs font-medium text-[var(--color-text-secondary)]"
                    >
                      Tarif PPh 21 (%)
                    </label>
                    <div className="relative">
                      <input
                        id="adj-pph21-rate"
                        type="text"
                        inputMode="decimal"
                        value={pphRateText}
                        onChange={(e) => handlePphRateChange(e.target.value)}
                        placeholder="2,5"
                        className={`w-full rounded-lg border bg-[var(--color-input)] text-[var(--color-text-primary)] pl-3 pr-8 py-2 text-sm text-right tabular-nums min-h-[40px] ${
                          pphRateError
                            ? 'border-[var(--color-danger)]'
                            : 'border-[var(--color-border)]'
                        }`}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[var(--color-text-muted)]"
                      >
                        %
                      </span>
                    </div>
                    {pphRateError && (
                      <p className="text-xs text-[var(--color-danger)] flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{pphRateError}</span>
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-7 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--color-text-muted)]">Dasar Pengenaan</span>
                      <span className="font-medium text-[var(--color-text-primary)] tabular-nums">
                        {formatRupiah(adjustments.summary.grossUpTaxBase)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--color-text-muted)]">Nilai PPh 21 Gross Up</span>
                      <span className="font-semibold text-[var(--color-primary-text)] tabular-nums">
                        +{formatRupiah(adjustments.summary.grossUpAmount)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Collapsible Advanced PPh Options */}
                <div>
                  <button
                    type="button"
                    onClick={() => setPphAdvancedOpen((v) => !v)}
                    className="text-xs font-medium text-[var(--color-primary-text)] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{pphAdvancedOpen ? 'Sembunyikan opsi lanjutan' : 'Opsi lanjutan PPh 21'}</span>
                    {pphAdvancedOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>

                  {pphAdvancedOpen && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-[var(--color-divider)]">
                      <div className="space-y-1">
                        <label
                          htmlFor="adj-pph21-label"
                          className="block text-xs font-medium text-[var(--color-text-secondary)]"
                        >
                          Label Kustom di PDF (Opsional)
                        </label>
                        <input
                          id="adj-pph21-label"
                          type="text"
                          value={adjustments.pph21GrossUp.customLabel}
                          onChange={(e) => handlePphCustomLabelChange(e.target.value)}
                          placeholder={`PPh 21 (gross up ${formatIndonesianRate(adjustments.pph21GrossUp.ratePercent, 2)}%)`}
                          className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-xs min-h-[38px]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="adj-pph21-taxbase"
                          className="block text-xs font-medium text-[var(--color-text-secondary)]"
                        >
                          Basis Perhitungan Gross Up
                        </label>
                        <select
                          id="adj-pph21-taxbase"
                          value={adjustments.pph21GrossUp.taxBaseMode}
                          onChange={(e) =>
                            handlePphTaxBaseModeChange(e.target.value as GrossUpTaxBaseMode)
                          }
                          className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-2.5 py-2 text-xs min-h-[38px]"
                        >
                          <option value="NET_PLUS_TAXABLE_CHARGES">
                            Subtotal − Diskon + Biaya Tambahan Kena Pajak (Default)
                          </option>
                          <option value="SUBTOTAL_PLUS_TAXABLE_CHARGES">
                            Subtotal Sebelum Diskon + Biaya Tambahan Kena Pajak
                          </option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ==============================================================
              2. DISKON (PERSENTASE ATAU NOMINAL RUPIAH)
             ============================================================== */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/55 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Tag
                  className="w-4 h-4 text-[var(--color-primary-text)] shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">Diskon</p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Potongan berdasarkan persentase atau nominal Rupiah
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 shrink-0 min-h-[44px]">
                <input
                  type="checkbox"
                  checked={adjustments.discount.enabled}
                  onChange={(e) => toggleDiscount(e.target.checked)}
                  className="w-4 h-4 rounded border-[var(--color-border)] accent-[var(--color-primary)]"
                />
                <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                  Aktif
                </span>
              </label>
            </div>

            {adjustments.discount.enabled && (
              <div className="space-y-3 pt-2 border-t border-[var(--color-divider)]">
                {/* Method Switcher */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]">
                  {(
                    [
                      { id: 'PERCENTAGE' as const, label: 'Persentase (%)' },
                      { id: 'FIXED_AMOUNT' as const, label: 'Nominal (Rp)' },
                    ] as const
                  ).map((opt) => {
                    const active = adjustments.discount.type === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSwitchDiscountType(opt.id)}
                        aria-pressed={active}
                        className={`py-2 px-3 rounded-md text-xs font-medium transition-colors min-h-[38px] ${
                          active
                            ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                            : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-background)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {adjustments.discount.type === 'PERCENTAGE' ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {DISCOUNT_PERCENT_PRESETS.map((preset) => {
                        const isSelected = adjustments.discount.percentage === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleDiscountPreset(preset)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors min-h-[34px] tabular-nums ${
                              isSelected
                                ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary-text)]'
                                : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-background)]'
                            }`}
                          >
                            {preset}%
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                      <div className="sm:col-span-5 space-y-1">
                        <label
                          htmlFor="adj-discount-pct"
                          className="block text-xs font-medium text-[var(--color-text-secondary)]"
                        >
                          Persentase Diskon (%)
                        </label>
                        <div className="relative">
                          <input
                            id="adj-discount-pct"
                            type="text"
                            inputMode="decimal"
                            value={discountPctText}
                            onChange={(e) => handleDiscountPercentInput(e.target.value)}
                            placeholder="0"
                            className={`w-full rounded-lg border bg-[var(--color-input)] text-[var(--color-text-primary)] pl-3 pr-8 py-2 text-sm text-right tabular-nums min-h-[40px] ${
                              discountValueError
                                ? 'border-[var(--color-danger)]'
                                : 'border-[var(--color-border)]'
                            }`}
                          />
                          <span
                            aria-hidden="true"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[var(--color-text-muted)]"
                          >
                            %
                          </span>
                        </div>
                      </div>
                      <div className="sm:col-span-7 space-y-1">
                        <label
                          htmlFor="adj-discount-label"
                          className="block text-xs font-medium text-[var(--color-text-secondary)]"
                        >
                          Label Kustom di PDF (Opsional)
                        </label>
                        <input
                          id="adj-discount-label"
                          type="text"
                          value={adjustments.discount.customLabel}
                          onChange={(e) => handleDiscountCustomLabel(e.target.value)}
                          placeholder="Contoh: Diskon Klien Korporasi"
                          className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-xs min-h-[40px]"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                    <div className="sm:col-span-6 space-y-1">
                      <label
                        htmlFor="adj-discount-fixed"
                        className="block text-xs font-medium text-[var(--color-text-secondary)]"
                      >
                        Nominal Diskon (Rp)
                      </label>
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-muted)]"
                        >
                          Rp
                        </span>
                        <input
                          id="adj-discount-fixed"
                          type="text"
                          inputMode="numeric"
                          value={formatRupiahInputDigits(adjustments.discount.fixedAmount)}
                          onChange={(e) => handleDiscountFixedInput(e.target.value)}
                          placeholder="0"
                          className={`w-full rounded-lg border bg-[var(--color-input)] text-[var(--color-text-primary)] pl-9 pr-3 py-2 text-sm text-right tabular-nums min-h-[40px] ${
                            discountValueError
                              ? 'border-[var(--color-danger)]'
                              : 'border-[var(--color-border)]'
                          }`}
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-6 space-y-1">
                      <label
                        htmlFor="adj-discount-label-fixed"
                        className="block text-xs font-medium text-[var(--color-text-secondary)]"
                      >
                        Label Kustom di PDF (Opsional)
                      </label>
                      <input
                        id="adj-discount-label-fixed"
                        type="text"
                        value={adjustments.discount.customLabel}
                        onChange={(e) => handleDiscountCustomLabel(e.target.value)}
                        placeholder="Contoh: Potongan Harga Khusus"
                        className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-xs min-h-[40px]"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
                  <span className="tabular-nums">{discountEquivalent.equivalentText}</span>
                  <span className="font-semibold text-[var(--color-text-primary)] tabular-nums">
                    Potongan: −{formatRupiah(adjustments.summary.discountAmount)}
                  </span>
                </div>

                {discountValueError && (
                  <p className="text-xs text-[var(--color-danger)] flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{discountValueError}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ==============================================================
              3. BIAYA TAMBAHAN / LAINNYA (MENAMBAH ATAU MENGURANGI TAGIHAN)
             ============================================================== */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/55 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <Receipt
                  className="w-4 h-4 text-[var(--color-primary-text)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                    Biaya Tambahan / Lainnya
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Dapat menambah atau mengurangi tagihan klien dan dicetak di PDF (terpisah dari Diskon &amp; Biaya Modal Internal).
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={adjustments.additionalCharges.length >= MAX_ADDITIONAL_CHARGES}
                onClick={() => handleAddCharge()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--color-primary-soft)] text-[var(--color-primary-text)] hover:opacity-90 transition-opacity disabled:opacity-45 shrink-0 min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Biaya Lainnya</span>
              </button>
            </div>

            {activeTemplates.length > 0 && (
              <div className="flex items-center gap-2">
                <Sparkles
                  className="w-3.5 h-3.5 text-[var(--color-primary-text)] shrink-0"
                  aria-hidden="true"
                />
                <select
                  aria-label="Tambah biaya lainnya dari template"
                  defaultValue=""
                  onChange={(e) => {
                    const tpl = activeTemplates.find((t) => t.id === e.target.value);
                    if (tpl) handleAddCharge(tpl);
                    e.target.value = '';
                  }}
                  className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-2.5 py-1.5 text-xs min-h-[36px]"
                >
                  <option value="">Terapkan dari Template Biaya Lainnya...</option>
                  {activeTemplates.map((tpl) => {
                    const isSub = normalizeChargeEffect(tpl.defaultEffect) === 'SUBTRACT';
                    return (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({isSub ? '−' : '+'}
                        {formatRupiah(tpl.defaultAmount)}
                        {isSub ? ' · Pengurang' : ''}
                        {tpl.defaultIncludeInGrossUp ? ' · Masuk Gross Up' : ''})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {fieldErrors.additionalCharges && (
              <p className="text-xs text-[var(--color-danger)] flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.additionalCharges}</span>
              </p>
            )}

            <datalist id={datalistId}>
              {autocompleteNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>

            {adjustments.additionalCharges.length > 0 && (
              <div className="space-y-2.5">
                {adjustments.additionalCharges.map((charge, idx) => {
                  const rowError = fieldErrors[`additionalCharge_${charge.id}`];
                  const effect = normalizeChargeEffect(charge.effect);
                  const isSubtract = effect === 'SUBTRACT';
                  return (
                    <div
                      key={charge.id}
                      className={`rounded-lg border bg-[var(--color-surface)] p-3 space-y-2.5 ${
                        isSubtract
                          ? 'border-[var(--color-danger)]/40'
                          : 'border-[var(--color-border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            isSubtract
                              ? 'text-[var(--color-danger)]'
                              : 'text-[var(--color-text-muted)]'
                          }`}
                        >
                          {isSubtract
                            ? `Pengurang Tagihan #${idx + 1}`
                            : `Biaya Tambahan #${idx + 1}`}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveCharge(idx, -1)}
                            aria-label={`Pindahkan biaya lainnya #${idx + 1} ke atas`}
                            className="p-1.5 rounded-md text-[var(--color-text-muted)] hover:bg-[var(--color-background)] disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === adjustments.additionalCharges.length - 1}
                            onClick={() => handleMoveCharge(idx, 1)}
                            aria-label={`Pindahkan biaya lainnya #${idx + 1} ke bawah`}
                            className="p-1.5 rounded-md text-[var(--color-text-muted)] hover:bg-[var(--color-background)] disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCharge(charge.id)}
                            aria-label={`Hapus biaya lainnya #${idx + 1}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-[var(--color-danger)] hover:bg-[var(--color-danger-background)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </div>

                      {/* Effect Switcher: Menambah vs Mengurangi Tagihan */}
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[var(--color-background)]/70 border border-[var(--color-border)]">
                        <button
                          type="button"
                          onClick={() => handleUpdateCharge(charge.id, { effect: 'ADD' })}
                          aria-pressed={!isSubtract}
                          className={`py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors min-h-[34px] ${
                            !isSubtract
                              ? 'bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                              : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface)]'
                          }`}
                        >
                          + Menambah Tagihan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateCharge(charge.id, { effect: 'SUBTRACT' })}
                          aria-pressed={isSubtract}
                          className={`py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors min-h-[34px] ${
                            isSubtract
                              ? 'bg-[var(--color-danger)] text-white'
                              : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface)]'
                          }`}
                        >
                          − Mengurangi Tagihan
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-7 space-y-1">
                          <label
                            htmlFor={`chg-name-${charge.id}`}
                            className="block text-xs font-medium text-[var(--color-text-secondary)]"
                          >
                            {isSubtract ? 'Nama Pengurang Tagihan' : 'Nama Biaya'}{' '}
                            <span className="text-[var(--color-danger)]">*</span>
                          </label>
                          <input
                            id={`chg-name-${charge.id}`}
                            type="text"
                            list={datalistId}
                            value={charge.name}
                            onChange={(e) =>
                              handleUpdateCharge(charge.id, {
                                name: e.target.value.slice(0, 160),
                              })
                            }
                            placeholder={
                              isSubtract
                                ? 'Contoh: Uang Muka (DP), Potongan PPh 23, Kompensasi...'
                                : 'Contoh: Biaya Administrasi, Materai & Kurir...'
                            }
                            className={`w-full rounded-lg border bg-[var(--color-input)] text-[var(--color-text-primary)] px-3 py-2 text-sm min-h-[40px] ${
                              rowError
                                ? 'border-[var(--color-danger)]'
                                : 'border-[var(--color-border)]'
                            }`}
                          />
                        </div>
                        <div className="sm:col-span-5 space-y-1">
                          <label
                            htmlFor={`chg-amount-${charge.id}`}
                            className="block text-xs font-medium text-[var(--color-text-secondary)]"
                          >
                            Nominal (Rp)
                          </label>
                          <div className="relative">
                            <span
                              aria-hidden="true"
                              className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs ${
                                isSubtract
                                  ? 'font-semibold text-[var(--color-danger)]'
                                  : 'text-[var(--color-text-muted)]'
                              }`}
                            >
                              {isSubtract ? '− Rp' : 'Rp'}
                            </span>
                            <input
                              id={`chg-amount-${charge.id}`}
                              type="text"
                              inputMode="numeric"
                              value={formatRupiahInputDigits(charge.amount)}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/[^\d]/g, '');
                                const parsed = parseRupiahInteger(digits);
                                if (parsed !== null) {
                                  handleUpdateCharge(charge.id, { amount: parsed });
                                }
                              }}
                              placeholder="0"
                              className={`w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] pr-3 py-2 text-sm text-right tabular-nums min-h-[40px] ${
                                isSubtract ? 'pl-12' : 'pl-9'
                              }`}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                        <label className="sm:col-span-7 inline-flex items-center gap-2 text-xs text-[var(--color-text-secondary)] min-h-[36px]">
                          <input
                            type="checkbox"
                            checked={charge.includeInGrossUp}
                            onChange={(e) =>
                              handleUpdateCharge(charge.id, {
                                includeInGrossUp: e.target.checked,
                              })
                            }
                            className="w-4 h-4 rounded border-[var(--color-border)] accent-[var(--color-primary)] shrink-0"
                          />
                          <span>
                            {isSubtract
                              ? 'Kurangi Dasar Perhitungan Gross Up'
                              : 'Sertakan dalam Dasar Perhitungan Gross Up'}
                          </span>
                        </label>
                        <div className="sm:col-span-5">
                          <input
                            type="text"
                            aria-label={`Catatan internal biaya lainnya #${idx + 1}`}
                            value={charge.notes}
                            onChange={(e) =>
                              handleUpdateCharge(charge.id, {
                                notes: e.target.value.slice(0, 300),
                              })
                            }
                            placeholder="Catatan internal (opsional)..."
                            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-input)] text-[var(--color-text-primary)] px-2.5 py-1.5 text-xs min-h-[36px]"
                          />
                        </div>
                      </div>

                      {rowError && (
                        <p className="text-xs text-[var(--color-danger)]">{rowError}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Integrated Total Biaya / Ringkasan Tagihan box.
 * Falls back cleanly to single-line "Total Biaya" when no adjustments are active,
 * preventing any duplicate Total card in the form.
 */
interface InvoiceBillingSummaryBoxProps {
  isInvoice: boolean;
  itemsSubtotal: number;
  adjustments: InvoiceAdjustments | null;
}

export function InvoiceBillingSummaryBox({
  isInvoice,
  itemsSubtotal,
  adjustments,
}: InvoiceBillingSummaryBoxProps) {
  const showBreakdown = isInvoice && adjustments && hasActiveAdjustments(adjustments);
  const grandTotal = showBreakdown ? adjustments.summary.grandTotal : itemsSubtotal;

  if (!showBreakdown) {
    return (
      <div className="flex items-center justify-between rounded-xl bg-[var(--color-background)] border border-[var(--color-border)] px-4 py-3">
        <span className="text-sm font-medium text-[var(--color-text-primary)]">Total Biaya</span>
        <span className="text-lg font-semibold text-[var(--color-text-primary)] tabular-nums">
          {formatRupiah(grandTotal)}
        </span>
      </div>
    );
  }

  const { summary, discount, pph21GrossUp, additionalCharges } = adjustments;

  return (
    <div className="rounded-xl bg-[var(--color-background)] border border-[var(--color-border)] p-4 space-y-2">
      <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
        <span>Subtotal Rincian Biaya</span>
        <span className="font-medium tabular-nums">{formatRupiah(summary.subtotal)}</span>
      </div>

      {discount.enabled && (
        <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
          <span>
            Diskon
            {discount.type === 'PERCENTAGE' && discount.percentage > 0
              ? ` (${formatIndonesianRate(discount.percentage, 2)}%)`
              : ''}
          </span>
          <span className="font-medium text-[var(--color-danger)] tabular-nums">
            −{formatRupiah(summary.discountAmount)}
          </span>
        </div>
      )}

      {summary.discountAmount > 0 && (
        <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
          <span>Nilai Jasa Setelah Diskon</span>
          <span className="tabular-nums">{formatRupiah(summary.netServiceAmount)}</span>
        </div>
      )}

      {(() => {
        if (additionalCharges.length === 0) return null;
        const addItems = additionalCharges.filter(
          (c) => normalizeChargeEffect(c.effect) === 'ADD',
        );
        const subItems = additionalCharges.filter(
          (c) => normalizeChargeEffect(c.effect) === 'SUBTRACT',
        );
        const addTotal = addItems.reduce((acc, c) => acc + Math.max(0, Math.round(c.amount)), 0);
        const subTotal = subItems.reduce((acc, c) => acc + Math.max(0, Math.round(c.amount)), 0);
        return (
          <>
            {addItems.length > 0 && (
              <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
                <span>Biaya Tambahan ({addItems.length} item)</span>
                <span className="font-medium tabular-nums">+{formatRupiah(addTotal)}</span>
              </div>
            )}
            {subItems.length > 0 && (
              <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
                <span>Pengurang Lainnya ({subItems.length} item)</span>
                <span className="font-medium text-[var(--color-danger)] tabular-nums">
                  −{formatRupiah(subTotal)}
                </span>
              </div>
            )}
          </>
        );
      })()}

      {pph21GrossUp.enabled && (
        <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
          <span>
            PPh 21 (Gross Up {formatIndonesianRate(pph21GrossUp.ratePercent, 2)}%)
          </span>
          <span className="font-medium tabular-nums">
            +{formatRupiah(summary.grossUpAmount)}
          </span>
        </div>
      )}

      <div className="pt-2.5 mt-1 border-t border-[var(--color-divider)] flex items-center justify-between gap-3">
        <div>
          <span className="text-sm font-semibold text-[var(--color-text-primary)]">
            Total Biaya (Tagihan Akhir)
          </span>
        </div>
        <span className="text-lg font-semibold text-[var(--color-text-primary)] tabular-nums">
          {formatRupiah(grandTotal)}
        </span>
      </div>
    </div>
  );
}
