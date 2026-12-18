import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Columns3,
  Download,
  Eye,
  FileSpreadsheet,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAppearance } from '../contexts/AppearanceContext';
import { api } from '../lib/api';
import { NotaraMascot } from './appearance/NotaraMascot';
import {
  formatIndonesianFullDayDate,
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
  sanitizePdfFilename,
} from '../shared/domain';
import {
  buildFinancialTrendSeries,
  calculateFinancialDashboardSummary,
  COST_STATUS_LABELS,
  formatIndonesianPercent,
  getDefaultDashboardSettings,
  getFinancialPeriodRange,
  PAYMENT_STATUS_LABELS,
  PERIOD_PRESET_LABELS,
} from '../shared/financialDomain';
import type {
  ChartGranularity,
  DashboardSettings,
  DashboardWidgetConfig,
  EnrichedInvoiceFinancial,
  ExpenseCategory,
  FinancialDataBundle,
  FinancialPeriodPreset,
} from '../shared/types';
import { CustomizeDashboardModal } from './CustomizeDashboardModal';
import { ExportReportModal } from './ExportReportModal';
import {
  DonutCategoryChart,
  FinancialTrendChart,
  InvoiceHighlightList,
  PaymentSummaryWidget,
  SingleMetricLineChart,
  TargetProgressWidget,
} from './FinancialCharts';
import { GeneralExpensesTab } from './GeneralExpensesTab';
import {
  InvoiceFinancialDetailModal,
  type InvoiceModalTab,
} from './InvoiceFinancialDetailModal';

type FinancialPageTab = 'overview' | 'invoices' | 'expenses';
type SortKey = 'date_desc' | 'date_asc' | 'revenue_desc' | 'profit_desc' | 'profit_asc' | 'modal_desc';

type InvoiceTableColumn =
  | 'date'
  | 'number'
  | 'client'
  | 'subject'
  | 'revenue'
  | 'modal'
  | 'profit'
  | 'margin'
  | 'costStatus'
  | 'paymentStatus';

const COLUMN_LABELS: Array<{ key: InvoiceTableColumn; label: string }> = [
  { key: 'date', label: 'Tanggal Invoice' },
  { key: 'number', label: 'Nomor Invoice' },
  { key: 'client', label: 'Nama Klien' },
  { key: 'subject', label: 'Perihal' },
  { key: 'revenue', label: 'Total Tagihan' },
  { key: 'modal', label: 'Biaya Modal' },
  { key: 'profit', label: 'Keuntungan' },
  { key: 'margin', label: 'Profit Margin' },
  { key: 'costStatus', label: 'Status Modal' },
  { key: 'paymentStatus', label: 'Status Pembayaran' },
];

export function FinancialDashboardPage() {
  const { activeConfig, tokens } = useAppearance();
  const jakartaToday = getJakartaTodayIso();
  const [bundle, setBundle] = useState<FinancialDataBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<FinancialPageTab>('overview');
  const [periodPreset, setPeriodPreset] = useState<FinancialPeriodPreset>('THIS_MONTH');
  const [customStart, setCustomStart] = useState(jakartaToday.slice(0, 8) + '01');
  const [customEnd, setCustomEnd] = useState(jakartaToday);
  const [granularity, setGranularity] = useState<ChartGranularity>('daily');
  const [periodInitialized, setPeriodInitialized] = useState(false);

  // Modals
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [quickExpenseModalOpen, setQuickExpenseModalOpen] = useState(false);
  const [selectedInvoiceState, setSelectedInvoiceState] = useState<{
    invoiceId: string;
    tab: InvoiceModalTab;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Invoice Financials Table filters & pagination
  const [invSearch, setInvSearch] = useState('');
  const [invCategoryFilter, setInvCategoryFilter] = useState('ALL');
  const [invProfitFilter, setInvProfitFilter] = useState<'ALL' | 'POSITIVE' | 'LOSS'>('ALL');
  const [invPaymentFilter, setInvPaymentFilter] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [invSort, setInvSort] = useState<SortKey>('date_desc');
  const [invPage, setInvPage] = useState(1);
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<Set<InvoiceTableColumn>>(
    () =>
      new Set([
        'date',
        'number',
        'client',
        'subject',
        'revenue',
        'modal',
        'profit',
        'margin',
        'costStatus',
        'paymentStatus',
      ]),
  );
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const data = await api.getFinancialDataBundle();
      setBundle(data);
      if (!periodInitialized && data.dashboardSettings?.defaultPeriod) {
        const defP = data.dashboardSettings.defaultPeriod;
        setPeriodPreset(defP);
        if (defP === 'THIS_YEAR' || defP === 'LAST_YEAR' || defP === 'LAST_6_MONTHS') {
          setGranularity('monthly');
        }
        setPeriodInitialized(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data keuangan.');
    } finally {
      setLoading(false);
    }
  }, [periodInitialized]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const dateRange = useMemo(
    () =>
      getFinancialPeriodRange(periodPreset, {
        jakartaTodayIso: jakartaToday,
        customStart,
        customEnd,
      }),
    [periodPreset, jakartaToday, customStart, customEnd],
  );

  const dashboardSettings: DashboardSettings = useMemo(
    () => bundle?.dashboardSettings || getDefaultDashboardSettings(),
    [bundle],
  );

  const summary = useMemo(() => {
    if (!bundle) return null;
    return calculateFinancialDashboardSummary(bundle, dateRange);
  }, [bundle, dateRange]);

  const trendSeries = useMemo(() => {
    if (!summary) return [];
    return buildFinancialTrendSeries(
      summary.periodInvoices,
      summary.periodExpenses,
      granularity,
      dateRange,
    );
  }, [summary, granularity, dateRange]);

  // Adjust default granularity nicely when switching periods
  const handleSelectPeriodPreset = (next: FinancialPeriodPreset) => {
    setPeriodPreset(next);
    setInvPage(1);
    if (next === 'TODAY' || next === 'THIS_WEEK' || next === 'THIS_MONTH' || next === 'LAST_MONTH') {
      setGranularity('daily');
    } else if (next === 'LAST_3_MONTHS') {
      setGranularity('weekly');
    } else {
      setGranularity('monthly');
    }
  };

  // Filtered & sorted Invoice Financial table
  const filteredInvoices = useMemo(() => {
    if (!summary) return [];
    let list = [...summary.periodInvoices];

    if (invSearch.trim()) {
      const needle = invSearch.trim().toLowerCase();
      list = list.filter(
        (i) =>
          i.document.letterNumber.toLowerCase().includes(needle) ||
          i.document.clientName.toLowerCase().includes(needle) ||
          i.document.subject.toLowerCase().includes(needle),
      );
    }

    if (invCategoryFilter !== 'ALL') {
      list = list.filter((i) =>
        i.financial.costItems.some(
          (c) => c.categoryId === invCategoryFilter || c.categoryName === invCategoryFilter,
        ),
      );
    }

    if (invProfitFilter === 'POSITIVE') {
      list = list.filter((i) => i.profit >= 0);
    } else if (invProfitFilter === 'LOSS') {
      list = list.filter((i) => i.isLoss);
    }

    if (invPaymentFilter === 'UNPAID') {
      list = list.filter(
        (i) => i.paymentStatus === 'BELUM_DIBAYAR' || i.paymentStatus === 'DIBAYAR_SEBAGIAN',
      );
    } else if (invPaymentFilter === 'PAID') {
      list = list.filter(
        (i) => i.paymentStatus === 'LUNAS' || i.paymentStatus === 'LEBIH_BAYAR',
      );
    }

    list.sort((a, b) => {
      switch (invSort) {
        case 'date_asc':
          return a.document.documentDate.localeCompare(b.document.documentDate);
        case 'revenue_desc':
          return b.document.totalAmount - a.document.totalAmount;
        case 'profit_desc':
          return b.profit - a.profit;
        case 'profit_asc':
          return a.profit - b.profit;
        case 'modal_desc':
          return b.financial.totalCostAmount - a.financial.totalCostAmount;
        default:
          return b.document.documentDate.localeCompare(a.document.documentDate);
      }
    });

    return list;
  }, [summary, invSearch, invCategoryFilter, invProfitFilter, invPaymentFilter, invSort]);

  const PAGE_SIZE = 10;
  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / PAGE_SIZE));
  const paginatedInvoices = useMemo(
    () => filteredInvoices.slice((invPage - 1) * PAGE_SIZE, invPage * PAGE_SIZE),
    [filteredInvoices, invPage],
  );

  const activeModalInvoice = useMemo(() => {
    if (!selectedInvoiceState || !summary) return null;
    // Search across all final invoices in bundle in case user refreshes
    return (
      summary.periodInvoices.find((i) => i.document.id === selectedInvoiceState.invoiceId) || null
    );
  }, [selectedInvoiceState, summary]);

  const handleSaveDashboardSettings = async (next: Omit<DashboardSettings, 'updatedAt'>) => {
    const saved = await api.saveDashboardSettings(next);
    setBundle((prev) => (prev ? { ...prev, dashboardSettings: saved } : prev));
  };

  const handleDownloadInvoicePdf = async (inv: EnrichedInvoiceFinancial) => {
    if (downloadingPdfId) return;
    setDownloadingPdfId(inv.document.id);
    try {
      const filename = sanitizePdfFilename(inv.document.type, inv.document.letterNumber);
      await api.downloadFinalPdf(inv.document.id, filename);
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const handleCategoryCreated = (cat: ExpenseCategory) => {
    setBundle((prev) =>
      prev
        ? {
            ...prev,
            categories: prev.categories.some((c) => c.id === cat.id)
              ? prev.categories
              : [...prev.categories, cat],
          }
        : prev,
    );
  };

  const toggleColumn = (col: InvoiceTableColumn) => {
    setVisibleColumns((prev) => {
      const next = new Set(prev);
      if (next.has(col) && next.size > 2) next.delete(col);
      else next.add(col);
      return next;
    });
  };

  const visibleWidgets = useMemo(
    () =>
      [...dashboardSettings.widgets]
        .filter((w) => w.visible)
        .sort((a, b) => a.order - b.order),
    [dashboardSettings.widgets],
  );

  const getWidgetSpanClass = (size: DashboardWidgetConfig['size']) => {
    switch (size) {
      case 'small':
        return 'lg:col-span-4';
      case 'medium':
        return 'lg:col-span-6';
      case 'large':
        return 'lg:col-span-8';
      case 'full':
        return 'lg:col-span-12';
    }
  };

  const openQuickExpense = () => {
    setActiveTab('expenses');
    setQuickExpenseModalOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-36 rounded-[18px] bg-slate-200" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-[18px] bg-white border border-slate-200" />
          ))}
        </div>
        <div className="h-72 rounded-[18px] bg-white border border-slate-200" />
      </div>
    );
  }

  if (error || !bundle || !summary) {
    return (
      <div className="bg-white rounded-[18px] border border-red-200 p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#991B1B] text-sm">
          <AlertCircle className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
          <span>{error || 'Data keuangan tidak dapat dimuat.'}</span>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="px-4 py-2 rounded-xl bg-[#172A3A] text-white text-xs font-medium"
        >
          Muat Ulang Data Keuangan
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="notary-banner-bg rounded-[18px] text-white p-6 sm:p-7 relative overflow-hidden shadow-xs">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 w-[340px] h-[340px] opacity-[0.14]"
          viewBox="0 0 320 320"
          fill="none"
        >
          <circle cx="160" cy="160" r="55" stroke="white" strokeWidth="1" />
          <circle cx="160" cy="160" r="92" stroke="white" strokeWidth="1" />
          <circle cx="160" cy="160" r="128" stroke="white" strokeWidth="1" />
          <circle cx="160" cy="160" r="156" stroke="white" strokeWidth="1" />
        </svg>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-medium text-white/75">
              {formatIndonesianFullDayDate(jakartaToday)} (WIB)
            </p>
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-white">
              Dasbor Keuangan
            </h1>
            <p className="text-sm text-white/85 leading-relaxed">
              Pantau omzet Invoice Final, biaya modal akta, pengeluaran operasional, profit margin, dan status pembayaran klien.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeConfig.mascot.enabled &&
              activeConfig.mascot.mascotId !== 'none' &&
              activeConfig.mascot.placements.financialDashboard && (
                <div className="hidden sm:flex items-center justify-center rounded-2xl bg-white/15 backdrop-blur-xs p-1.5 border border-white/20">
                  <NotaraMascot
                    mascotId={activeConfig.mascot.mascotId}
                    expression="holding-money"
                    size={activeConfig.mascot.size === 'large' ? 66 : activeConfig.mascot.size === 'small' ? 44 : 54}
                    accentColor={activeConfig.mascot.accentColor || tokens.primaryHex}
                    mascotName={activeConfig.mascot.mascotName}
                    animated={
                      activeConfig.mascot.animationEnabled &&
                      activeConfig.animation.mascotAnimation &&
                      activeConfig.animation.mode !== 'off' &&
                      activeConfig.animation.mode !== 'reduced'
                    }
                  />
                </div>
              )}
            <button
              type="button"
              onClick={openQuickExpense}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#172A3A] hover:bg-slate-100 text-xs sm:text-sm font-semibold shadow-xs transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
              <span>Catat Pengeluaran</span>
            </button>

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              <span>Unduh Laporan</span>
            </button>

            <button
              type="button"
              onClick={() => setCustomizeOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Atur Dashboard</span>
            </button>
          </div>
        </div>
      </section>

      {/* Period Filter & Sub-Tabs Bar */}
      <section className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Sub-Tabs */}
          <div
            role="tablist"
            aria-label="Bagian Dasbor Keuangan"
            className="inline-flex flex-wrap p-1 rounded-xl bg-[#F3F6F9] self-start"
          >
            {(
              [
                { id: 'overview', label: 'Ringkasan & Grafik' },
                { id: 'invoices', label: `Keuangan Invoice (${summary.periodInvoices.length})` },
                { id: 'expenses', label: `Pengeluaran Umum (${summary.periodExpenses.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === t.id
                    ? 'bg-white text-[#12695E] shadow-xs'
                    : 'text-[#172A3A]/70 hover:text-[#172A3A]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* WIB Period Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter periode keuangan WIB"
              value={periodPreset}
              onChange={(e) => handleSelectPeriodPreset(e.target.value as FinancialPeriodPreset)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-[#172A3A]"
            >
              {(Object.keys(PERIOD_PRESET_LABELS) as FinancialPeriodPreset[]).map((key) => (
                <option key={key} value={key}>
                  {PERIOD_PRESET_LABELS[key]}
                </option>
              ))}
            </select>

            {periodPreset === 'CUSTOM' && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  type="date"
                  aria-label="Tanggal mulai kustom"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
                <span className="text-[#172A3A]/60">s/d</span>
                <input
                  type="date"
                  aria-label="Tanggal akhir kustom"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                />
              </div>
            )}

            <span className="text-xs text-[#172A3A]/65 tabular-nums px-2">
              {summary.rangeLabel}
            </span>

            <button
              type="button"
              onClick={loadData}
              aria-label="Segarkan data keuangan"
              className="p-2 rounded-xl border border-slate-200 text-[#172A3A]/75 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* TAB 1: OVERVIEW (KPI CARDS + CUSTOMIZABLE WIDGET GRID) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Incomplete Modal Notice */}
          {summary.incompleteCostInvoiceCount > 0 && (
            <div className="rounded-2xl bg-[#FEF5E7] border border-amber-200 px-4 py-3 text-xs text-[#9A5B06] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                Terdapat <strong>{summary.incompleteCostInvoiceCount} Invoice Final</strong> pada periode ini yang biaya modalnya masih berstatus Belum / Sebagian Dicatat (ditampilkan sebagai Estimasi Keuntungan).
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('invoices')}
                className="font-semibold underline whitespace-nowrap self-start sm:self-auto"
              >
                Lengkapi Biaya Modal →
              </button>
            </div>
          )}

          {/* KPI Grid */}
          <section aria-label="Indikator kinerja keuangan">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {dashboardSettings.visibleKpis.map((kpiId) => {
                const kpi = summary.kpis[kpiId];
                if (!kpi) return null;

                const isNegativeNet =
                  (kpiId === 'keuntungan_bersih' || kpiId === 'keuntungan_kotor' || kpiId === 'profit_margin') &&
                  (kpi.value ?? 0) < 0;

                const deltaColor =
                  kpi.deltaDirection === 'flat' || kpi.deltaPercent === null
                    ? 'bg-slate-100 text-[#172A3A]/70'
                    : kpi.deltaDirection === kpi.favorableDirection
                      ? 'bg-[#E6F6F0] text-[#0E6245]'
                      : 'bg-[#FEF2F2] text-[#991B1B]';

                return (
                  <article
                    key={kpi.id}
                    className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-xs font-medium text-[#172A3A]/75">{kpi.label}</h2>
                      {kpi.deltaDirection && summary.previousRangeLabel && (
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums shrink-0 ${deltaColor}`}
                          title={`Dibandingkan periode sebelumnya (${summary.previousRangeLabel})`}
                        >
                          {kpi.deltaDirection === 'up' ? (
                            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                          ) : kpi.deltaDirection === 'down' ? (
                            <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Minus className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>
                            {kpi.deltaPercent == null
                              ? kpi.deltaDirection === 'flat'
                                ? '0%'
                                : 'Baru'
                              : `${formatIndonesianPercent(Math.abs(kpi.deltaPercent))}%`}
                          </span>
                        </span>
                      )}
                    </div>

                    <div>
                      <p
                        className={`text-xl sm:text-2xl font-bold tracking-tight tabular-nums break-words ${
                          isNegativeNet ? 'text-[#991B1B]' : 'text-[#172A3A]'
                        }`}
                      >
                        {kpi.formattedValue}
                      </p>
                      {kpi.subtitle && (
                        <p className="text-[11px] text-[#172A3A]/60 mt-1">{kpi.subtitle}</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Transparent Invoice Adjustments Breakdown (shown when any Invoice has Discount / PPh 21 Gross Up / Additional Charges) */}
          {summary.adjustedInvoiceCount > 0 && (
            <section
              aria-label="Rincian penyesuaian tagihan invoice"
              className="rounded-[18px] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-xs p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
                    Komponen Penyesuaian Tagihan Invoice
                  </h2>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Rincian terpisah dari {summary.adjustedInvoiceCount} dari {summary.finalInvoiceCount} Invoice Final pada periode ini tanpa penghitungan ganda terhadap biaya modal internal.
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[var(--color-text-secondary)] bg-[var(--color-background)] border border-[var(--color-border)] px-2.5 py-1 rounded-lg self-start sm:self-auto">
                  Omzet = Grand Total Tagihan
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/60 p-3 space-y-1">
                  <p className="text-[11px] text-[var(--color-text-muted)]">Subtotal Nilai Jasa</p>
                  <p className="text-sm font-bold text-[var(--color-text-primary)] tabular-nums">
                    {formatRupiah(summary.totalServiceSubtotal)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/60 p-3 space-y-1">
                  <p className="text-[11px] text-[var(--color-text-muted)]">Total Diskon</p>
                  <p className="text-sm font-bold text-[var(--color-danger)] tabular-nums">
                    {summary.totalDiscountAmount > 0
                      ? `-${formatRupiah(summary.totalDiscountAmount)}`
                      : formatRupiah(0)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/60 p-3 space-y-1">
                  <p className="text-[11px] text-[var(--color-text-muted)]">Jasa Setelah Diskon</p>
                  <p className="text-sm font-bold text-[var(--color-text-primary)] tabular-nums">
                    {formatRupiah(summary.totalNetServiceAmount)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/60 p-3 space-y-1">
                  <p className="text-[11px] text-[var(--color-text-muted)]">PPh 21 Gross Up</p>
                  <p className="text-sm font-bold text-[var(--color-primary-text)] tabular-nums">
                    {summary.totalGrossUpAmount > 0
                      ? `+${formatRupiah(summary.totalGrossUpAmount)}`
                      : formatRupiah(0)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)]/60 p-3 space-y-1">
                  <p className="text-[11px] text-[var(--color-text-muted)]">Biaya / Penyesuaian Lainnya</p>
                  <p
                    className={`text-sm font-bold tabular-nums ${
                      summary.totalAdditionalChargesBilled < 0
                        ? 'text-[var(--color-danger)]'
                        : 'text-[var(--color-text-primary)]'
                    }`}
                  >
                    {summary.totalAdditionalChargesBilled > 0
                      ? `+${formatRupiah(summary.totalAdditionalChargesBilled)}`
                      : summary.totalAdditionalChargesBilled < 0
                        ? `−${formatRupiah(Math.abs(summary.totalAdditionalChargesBilled))}`
                        : formatRupiah(0)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-primary)]/30 bg-[var(--color-primary-soft)]/50 p-3 space-y-1">
                  <p className="text-[11px] font-medium text-[var(--color-primary-text)]">Grand Total Invoice</p>
                  <p className="text-sm font-bold text-[var(--color-text-primary)] tabular-nums">
                    {formatRupiah(summary.totalRevenue)}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Customizable Widget Grid */}
          <section aria-label="Grafik dan analisis keuangan" className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
            {visibleWidgets.map((widget) => {
              const hasFinancialTransactions =
                summary.periodInvoices.length > 0 || summary.periodExpenses.length > 0;
              const hasInvoiceTransactions = summary.periodInvoices.length > 0;

              return (
                <article
                  key={widget.id}
                  className={`bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3 sm:space-y-4 min-w-0 ${getWidgetSpanClass(
                    widget.size,
                  )}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#172A3A]">{widget.title}</h2>
                  </div>

                  {widget.kind === 'trend_financial' && (
                    <FinancialTrendChart
                      series={trendSeries}
                      granularity={granularity}
                      onChangeGranularity={setGranularity}
                      chartType={widget.chartType}
                      dateRange={dateRange}
                      hasData={hasFinancialTransactions}
                    />
                  )}

                  {widget.kind === 'modal_composition' && (
                    <DonutCategoryChart
                      items={summary.modalBreakdown}
                      chartType={widget.chartType}
                      emptyText="Belum ada data pada periode ini."
                    />
                  )}

                  {widget.kind === 'profit_trend' && (
                    <SingleMetricLineChart
                      series={trendSeries}
                      mode="profit"
                      granularity={granularity}
                      dateRange={dateRange}
                      hasData={hasFinancialTransactions}
                      chartType={widget.chartType}
                    />
                  )}

                  {widget.kind === 'margin_trend' && (
                    <SingleMetricLineChart
                      series={trendSeries}
                      mode="margin"
                      granularity={granularity}
                      dateRange={dateRange}
                      hasData={hasInvoiceTransactions}
                      chartType={widget.chartType}
                    />
                  )}

                  {widget.kind === 'top_expense_categories' && (
                    <DonutCategoryChart
                      items={summary.combinedExpenseBreakdown}
                      chartType={widget.chartType}
                      emptyText="Belum ada data pada periode ini."
                    />
                  )}

                {widget.kind === 'top_profitable_invoices' && (
                  <InvoiceHighlightList
                    invoices={summary.topProfitableInvoices}
                    variant="top_profit"
                    onSelectInvoice={(inv) =>
                      setSelectedInvoiceState({ invoiceId: inv.document.id, tab: 'summary' })
                    }
                  />
                )}

                {widget.kind === 'loss_invoices' && (
                  <InvoiceHighlightList
                    invoices={summary.lossInvoices}
                    variant="loss"
                    onSelectInvoice={(inv) =>
                      setSelectedInvoiceState({ invoiceId: inv.document.id, tab: 'costs' })
                    }
                  />
                )}

                {widget.kind === 'payment_summary' && (
                  <PaymentSummaryWidget
                    summary={summary}
                    onSelectInvoice={(inv) =>
                      setSelectedInvoiceState({ invoiceId: inv.document.id, tab: 'payments' })
                    }
                  />
                )}

                  {widget.kind === 'target_progress' && (
                    <TargetProgressWidget summary={summary} settings={bundle.financialSettings} />
                  )}
                </article>
              );
            })}
          </section>
        </div>
      )}

      {/* TAB 2: KEUANGAN INVOICE */}
      {activeTab === 'invoices' && (
        <section className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-200/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#172A3A]">
                  Keuangan per Invoice (Final)
                </h2>
                <p className="text-xs text-[#172A3A]/65">
                  Kelola rincian biaya modal dan catat pembayaran per Invoice kapan saja tanpa mengubah PDF resmi.
                </p>
              </div>

              <div className="relative self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setColumnMenuOpen((o) => !o)}
                  aria-expanded={columnMenuOpen}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-[#172A3A] hover:bg-slate-50"
                >
                  <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Kolom Tabel</span>
                </button>
                {columnMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      aria-hidden="true"
                      onClick={() => setColumnMenuOpen(false)}
                    />
                    <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-60 max-w-[calc(100vw-3rem)] max-h-[60vh] overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-lg p-2.5 z-20 space-y-1">
                      {COLUMN_LABELS.map((col) => (
                        <label
                          key={col.key}
                          className="flex items-center gap-2.5 text-xs px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={visibleColumns.has(col.key)}
                            onChange={() => toggleColumn(col.key)}
                            className="w-4 h-4 shrink-0 accent-[#12695E]"
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-4 relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={invSearch}
                  onChange={(e) => {
                    setInvSearch(e.target.value);
                    setInvPage(1);
                  }}
                  placeholder="Cari nomor invoice, klien, perihal..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-[#172A3A]"
                />
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Filter kategori modal"
                  value={invCategoryFilter}
                  onChange={(e) => {
                    setInvCategoryFilter(e.target.value);
                    setInvPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="ALL">Semua Kategori Modal</option>
                  {bundle.categories
                    .filter((c) => c.scope === 'MODAL')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Filter keuntungan"
                  value={invProfitFilter}
                  onChange={(e) => {
                    setInvProfitFilter(e.target.value as 'ALL' | 'POSITIVE' | 'LOSS');
                    setInvPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="ALL">Semua Laba/Rugi</option>
                  <option value="POSITIVE">Keuntungan Positif</option>
                  <option value="LOSS">Invoice Merugi</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Filter status pembayaran"
                  value={invPaymentFilter}
                  onChange={(e) => {
                    setInvPaymentFilter(e.target.value as 'ALL' | 'UNPAID' | 'PAID');
                    setInvPage(1);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="ALL">Semua Pembayaran</option>
                  <option value="UNPAID">Belum / Sebagian Lunas</option>
                  <option value="PAID">Lunas / Lebih Bayar</option>
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Urutkan tabel"
                  value={invSort}
                  onChange={(e) => setInvSort(e.target.value as SortKey)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="date_desc">Tanggal Terbaru</option>
                  <option value="date_asc">Tanggal Terlama</option>
                  <option value="revenue_desc">Omzet Tertinggi</option>
                  <option value="profit_desc">Laba Tertinggi</option>
                  <option value="profit_asc">Laba Terendah</option>
                  <option value="modal_desc">Modal Tertinggi</option>
                </select>
              </div>
            </div>
          </div>

          {paginatedInvoices.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#172A3A]/65">
              Tidak ada Invoice Final yang cocok dengan filter pada periode {summary.rangeLabel}.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F8FAFC] font-semibold text-[#172A3A]/70">
                      {visibleColumns.has('date') && <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>}
                      {visibleColumns.has('number') && <th className="py-3 px-4 whitespace-nowrap">Nomor Invoice</th>}
                      {visibleColumns.has('client') && <th className="py-3 px-4">Klien</th>}
                      {visibleColumns.has('subject') && <th className="py-3 px-4">Perihal</th>}
                      {visibleColumns.has('revenue') && <th className="py-3 px-4 text-right whitespace-nowrap">Tagihan</th>}
                      {visibleColumns.has('modal') && <th className="py-3 px-4 text-right whitespace-nowrap">Modal</th>}
                      {visibleColumns.has('profit') && <th className="py-3 px-4 text-right whitespace-nowrap">Keuntungan</th>}
                      {visibleColumns.has('margin') && <th className="py-3 px-4 text-right whitespace-nowrap">Margin</th>}
                      {visibleColumns.has('costStatus') && <th className="py-3 px-4 whitespace-nowrap">Status Modal</th>}
                      {visibleColumns.has('paymentStatus') && <th className="py-3 px-4 whitespace-nowrap">Pembayaran</th>}
                      <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedInvoices.map((inv) => {
                      const costBadge =
                        inv.financial.costStatus === 'LENGKAP' ||
                        inv.financial.costStatus === 'TANPA_BIAYA_MODAL'
                          ? 'bg-[#E6F6F0] text-[#0E6245]'
                          : inv.financial.costStatus === 'SEBAGIAN_DICATAT'
                            ? 'bg-[#FEF5E7] text-[#9A5B06]'
                            : 'bg-slate-100 text-[#172A3A]/75';

                      const payBadge =
                        inv.paymentStatus === 'LUNAS' || inv.paymentStatus === 'LEBIH_BAYAR'
                          ? 'bg-[#E6F6F0] text-[#0E6245]'
                          : inv.paymentStatus === 'DIBAYAR_SEBAGIAN'
                            ? 'bg-[#FEF5E7] text-[#9A5B06]'
                            : 'bg-slate-100 text-[#172A3A]/75';

                      return (
                        <tr key={inv.document.id} className="hover:bg-[#F8FAFC]">
                          {visibleColumns.has('date') && (
                            <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                              {formatIndonesianShortDate(inv.document.documentDate)}
                            </td>
                          )}
                          {visibleColumns.has('number') && (
                            <td className="py-3 px-4 font-semibold text-[#172A3A] whitespace-nowrap">
                              {inv.document.letterNumber}
                            </td>
                          )}
                          {visibleColumns.has('client') && (
                            <td className="py-3 px-4 max-w-[160px] truncate">{inv.document.clientName}</td>
                          )}
                          {visibleColumns.has('subject') && (
                            <td className="py-3 px-4 max-w-[200px] truncate text-[#172A3A]/75">
                              {inv.document.subject}
                            </td>
                          )}
                          {visibleColumns.has('revenue') && (
                            <td className="py-3 px-4 text-right font-medium tabular-nums whitespace-nowrap">
                              <div>{formatRupiah(inv.document.totalAmount)}</div>
                              {(inv.adjustmentSummary.discountAmount > 0 ||
                                inv.adjustmentSummary.grossUpAmount > 0 ||
                                inv.adjustmentSummary.additionalChargesTotal !== 0) && (
                                <div className="text-[10px] font-normal text-[var(--color-text-muted)] mt-0.5 space-x-1.5">
                                  {inv.adjustmentSummary.discountAmount > 0 && (
                                    <span className="text-[var(--color-danger)]">
                                      Diskon -{formatRupiah(inv.adjustmentSummary.discountAmount)}
                                    </span>
                                  )}
                                  {inv.adjustmentSummary.grossUpAmount > 0 && (
                                    <span className="text-[var(--color-primary-text)]">
                                      PPh 21 +{formatRupiah(inv.adjustmentSummary.grossUpAmount)}
                                    </span>
                                  )}
                                  {inv.adjustmentSummary.additionalChargesTotal !== 0 && (
                                    <span
                                      className={
                                        inv.adjustmentSummary.additionalChargesTotal < 0
                                          ? 'text-[var(--color-danger)]'
                                          : ''
                                      }
                                    >
                                      {inv.adjustmentSummary.additionalChargesTotal < 0
                                        ? `Pengurang -${formatRupiah(Math.abs(inv.adjustmentSummary.additionalChargesTotal))}`
                                        : `Tambahan +${formatRupiah(inv.adjustmentSummary.additionalChargesTotal)}`}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                          )}
                          {visibleColumns.has('modal') && (
                            <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                              {formatRupiah(inv.financial.totalCostAmount)}
                            </td>
                          )}
                          {visibleColumns.has('profit') && (
                            <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                              <span
                                className={`font-bold inline-flex items-center gap-1 ${
                                  inv.isLoss ? 'text-[#991B1B]' : 'text-[#0E6245]'
                                }`}
                              >
                                {inv.isLoss ? (
                                  <TrendingDown className="w-3 h-3" aria-hidden="true" />
                                ) : (
                                  <TrendingUp className="w-3 h-3" aria-hidden="true" />
                                )}
                                {formatRupiah(inv.profit)}
                              </span>
                              {inv.isEstimatedProfit && (
                                <span className="block text-[10px] text-[#9A5B06]">Estimasi</span>
                              )}
                            </td>
                          )}
                          {visibleColumns.has('margin') && (
                            <td className="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap">
                              {inv.marginPercent === null
                                ? '—'
                                : `${formatIndonesianPercent(inv.marginPercent)}%`}
                            </td>
                          )}
                          {visibleColumns.has('costStatus') && (
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${costBadge}`}>
                                {COST_STATUS_LABELS[inv.financial.costStatus]}
                              </span>
                            </td>
                          )}
                          {visibleColumns.has('paymentStatus') && (
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${payBadge}`}>
                                {PAYMENT_STATUS_LABELS[inv.paymentStatus]}
                              </span>
                            </td>
                          )}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Lihat Detail Keuangan"
                                onClick={() =>
                                  setSelectedInvoiceState({ invoiceId: inv.document.id, tab: 'summary' })
                                }
                                className="p-1.5 rounded-lg text-[#172A3A] hover:bg-slate-100"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title="Edit Biaya Modal"
                                aria-label="Edit Biaya Modal"
                                onClick={() =>
                                  setSelectedInvoiceState({ invoiceId: inv.document.id, tab: 'costs' })
                                }
                                className="p-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] hover:bg-[#12695E]/15"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title="Catat / Lihat Pembayaran"
                                onClick={() =>
                                  setSelectedInvoiceState({ invoiceId: inv.document.id, tab: 'payments' })
                                }
                                className="p-1.5 rounded-lg text-[#172A3A] hover:bg-slate-100"
                              >
                                <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title="Lihat / Unduh PDF Invoice"
                                disabled={downloadingPdfId === inv.document.id}
                                onClick={() => handleDownloadInvoicePdf(inv)}
                                className="p-1.5 rounded-lg text-[#172A3A] hover:bg-slate-100 disabled:opacity-45"
                              >
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-[#172A3A]/75">
                  <span>
                    Halaman {invPage} dari {totalPages} ({filteredInvoices.length} Invoice)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={invPage <= 1}
                      onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40"
                    >
                      Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={invPage >= totalPages}
                      onClick={() => setInvPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 disabled:opacity-40"
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 3: PENGELUARAN UMUM */}
      {activeTab === 'expenses' && (
        <GeneralExpensesTab
          expenses={summary.periodExpenses}
          allExpensesInAccount={bundle.generalExpenses}
          categories={bundle.categories}
          onRefresh={loadData}
          externalModalOpen={quickExpenseModalOpen}
          onCloseExternalModal={() => setQuickExpenseModalOpen(false)}
        />
      )}

      {/* Modals */}
      {customizeOpen && (
        <CustomizeDashboardModal
          initialSettings={dashboardSettings}
          onSave={handleSaveDashboardSettings}
          onClose={() => setCustomizeOpen(false)}
        />
      )}

      {exportOpen && (
        <ExportReportModal
          summary={summary}
          profile={bundle.profile}
          onClose={() => setExportOpen(false)}
        />
      )}

      {activeModalInvoice && selectedInvoiceState && (
        <InvoiceFinancialDetailModal
          invoice={activeModalInvoice}
          initialTab={selectedInvoiceState.tab}
          categories={bundle.categories}
          templates={bundle.costTemplates}
          bankAccounts={bundle.bankAccounts}
          auditLogs={bundle.auditLogs}
          onRefresh={loadData}
          onCategoryCreated={handleCategoryCreated}
          onSaved={(msg) => setToastMessage(msg)}
          onClose={() => setSelectedInvoiceState(null)}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-md rounded-xl border border-emerald-200 bg-[#E6F6F0] text-[#0E6245] shadow-lg px-4 py-3 flex items-start gap-2.5 text-xs font-medium"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="flex-1 leading-relaxed">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Tutup notifikasi"
            className="p-0.5 rounded-md hover:bg-emerald-900/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
