import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileArchive,
  FileCheck2,
  FileText,
  Hash,
  History,
  Info,
  Layers,
  Lock,
  Minus,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, triggerBrowserDownload } from '../../lib/api';
import {
  buildMonthlyReportsZipBytes,
  generateMonthlyReportPdfBytes,
  mergeMonthlyReportWithPdfAttachments,
} from '../../lib/monthlyReportPdfGenerator';
import type { MonthlyReportBundle } from '../../lib/monthlyReportStore';
import { formatIndonesianLongDate, formatIndonesianShortDate, getJakartaTodayIso } from '../../shared/domain';
import {
  calculateMonthlyActivitySummary,
  CATEGORY_BY_ID,
  computeHybridFinalCounts,
  createDefaultMonthlyReportTemplate,
  createEmptyAdjustmentReasons,
  createZeroAdjustments,
  createZeroCounts,
  findUnresolvedTemplateVariables,
  formatActivityCountTerbilang,
  formatCategoryCountForLetter,
  getIndonesianMonthName,
  getMonthlyPeriodBounds,
  MONTHLY_ACTIVITY_CATEGORIES,
  MONTHS_ID,
  sanitizeMonthlyReportFilename,
  sumMonthlyCounts,
  TEMPLATE_VARIABLE_DEFINITIONS,
  ZERO_VALUE_FORMAT_OPTIONS,
} from '../../shared/monthlyReportDomain';
import type {
  MonthlyActivityCategoryId,
  MonthlyReportAttachment,
  MonthlyReportAttachmentMode,
  MonthlyReportEntryMode,
  MonthlyReportRecipient,
  MonthlyReportRecord,
  MonthlyReportSourceMode,
  MonthlyReportSubmissionStatus,
  MonthlyReportTemplate,
  ZeroValueFormatPreset,
} from '../../shared/monthlyReportTypes';

const CATEGORY_IDS: MonthlyActivityCategoryId[] = MONTHLY_ACTIVITY_CATEGORIES.map((c) => c.id);
import { PdfCanvasPreview } from '../PdfCanvasPreview';

interface MonthlyReportEditorPageProps {
  bundle: MonthlyReportBundle;
  reportId: string | null;
  initialMonth?: number;
  initialYear?: number;
  onBack: () => void;
  onRefreshBundle: () => Promise<MonthlyReportBundle>;
  onOpenReport: (reportId: string, editMode?: boolean) => void;
}

const SUBMISSION_STATUS_OPTIONS: Array<{ value: MonthlyReportSubmissionStatus; label: string }> = [
  { value: 'BELUM_DIKIRIM', label: 'Belum Dikirim' },
  { value: 'SUDAH_DIKIRIM', label: 'Sudah Dikirim' },
  { value: 'DITERIMA', label: 'Diterima MPD' },
];

function buildInitialDraft(
  bundle: MonthlyReportBundle,
  existing: MonthlyReportRecord | null,
  initialMonth?: number,
  initialYear?: number,
): MonthlyReportRecord {
  if (existing) return existing;

  const today = getJakartaTodayIso();
  const [curYear, curMonth] = today.split('-').map(Number);
  let targetMonth = initialMonth || curMonth;
  let targetYear = initialYear || curYear;

  if (!initialMonth && !initialYear && bundle.settings.defaultReportPeriod === 'PREVIOUS_MONTH') {
    targetMonth = curMonth === 1 ? 12 : curMonth - 1;
    targetYear = curMonth === 1 ? curYear - 1 : curYear;
  }

  const defTemplate =
    bundle.templates.find((t) => t.id === bundle.settings.defaultTemplateId && t.isActive) ||
    bundle.templates.find((t) => t.isDefault && t.isActive) ||
    bundle.templates[0] ||
    createDefaultMonthlyReportTemplate(bundle.profile);

  const defRecipient =
    bundle.recipients.find((r) => r.id === defTemplate.defaultRecipientId && r.isActive) ||
    bundle.recipients.find((r) => r.id === bundle.settings.defaultRecipientId && r.isActive) ||
    bundle.recipients.find((r) => r.isDefault && r.isActive) ||
    bundle.recipients.find((r) => r.isActive) ||
    null;

  const { periodStart, periodEndExclusive } = getMonthlyPeriodBounds(targetYear, targetMonth);
  const calc = calculateMonthlyActivitySummary({
    year: targetYear,
    month: targetMonth,
    sourceMode: bundle.settings.defaultSourceMode,
    activities: bundle.activities,
    invoiceLinks: bundle.invoiceLinks,
    documents: bundle.documents,
    invoiceReportMetas: bundle.invoiceReportMetas,
  });

  const entryMode = bundle.settings.defaultEntryMode;
  const autoCounts = calc.counts;
  const manCounts = createZeroCounts();
  const adjCounts = createZeroAdjustments();
  const finalCounts =
    entryMode === 'MANUAL'
      ? manCounts
      : entryMode === 'AUTOMATIC'
        ? autoCounts
        : computeHybridFinalCounts(autoCounts, adjCounts).finalCounts;

  return {
    id: '',
    reportNumber: '',
    normalizedReportNumber: '',
    reportNumberKey: '',
    reportMonth: targetMonth,
    reportYear: targetYear,
    reportDate: today,
    city: bundle.profile.city || 'Jakarta',
    periodStart,
    periodEndExclusive,
    entryMode,
    sourceMode: bundle.settings.defaultSourceMode,
    templateId: defTemplate.id,
    templateName: defTemplate.name,
    templateVersion: defTemplate.version,
    recipientId: defRecipient?.id ?? null,
    recipientSummary: defRecipient
      ? `${defRecipient.recipientName}${defRecipient.institution ? ` - ${defRecipient.institution}` : ''}`
      : '',
    recipientSnapshot: defRecipient
      ? {
          id: defRecipient.id,
          recipientName: defRecipient.recipientName,
          position: defRecipient.position,
          institution: defRecipient.institution,
          region: defRecipient.region,
          address: defRecipient.address,
          city: defRecipient.city,
          province: defRecipient.province,
          postalCode: defRecipient.postalCode,
        }
      : {
          id: null,
          recipientName: '',
          position: '',
          institution: '',
          region: '',
          address: '',
          city: '',
          province: '',
          postalCode: '',
        },
    letterheadOverride: defTemplate.letterheadConfig,
    subjectLine1: defTemplate.subjectLine1,
    subjectLine2: defTemplate.subjectLine2,
    openingSalutation: defTemplate.openingSalutation,
    openingParagraph: defTemplate.openingParagraph,
    closingParagraph: defTemplate.closingParagraph,
    categoryLabels: { ...defTemplate.categoryLabels },
    categoryUnits: { ...defTemplate.categoryUnits },
    categoryOrder: [...defTemplate.categoryOrder],
    showTotalRow: defTemplate.showTotalRow,
    totalRowLabel: defTemplate.totalRowLabel,
    useAutoTerbilang: defTemplate.useAutoTerbilang,
    manualTerbilangOverrides: {},
    zeroValueFormat: defTemplate.zeroValueFormat || bundle.settings.defaultZeroValueFormat,
    customZeroValueText: defTemplate.customZeroValueText,
    signatureConfig: { ...defTemplate.signatureConfig },
    stampConfig: { ...defTemplate.stampConfig },
    footerConfig: { ...defTemplate.footerConfig },
    pageLayout: { ...defTemplate.pageLayout },
    automaticCounts: autoCounts,
    manualCounts: manCounts,
    adjustments: adjCounts,
    adjustmentReasons: createEmptyAdjustmentReasons(),
    finalCounts,
    totalCount: sumMonthlyCounts(finalCounts),
    nilConfirmedCategories: [],
    registerChecked: false,
    calculationSnapshot: calc.snapshot,
    attachmentMode: 'NONE',
    attachmentCount: 0,
    attachmentLabel: defTemplate.defaultAttachmentLabel || '1 (satu) berkas',
    frozenSnapshot: null,
    pdfHash: null,
    pdfSize: null,
    pdfChunkCount: null,
    status: 'DRAFT',
    submissionStatus: 'BELUM_DIKIRIM',
    revisionNumber: 0,
    previousReportId: null,
    revisionReason: '',
    isActiveVersion: true,
    supersededByReportId: null,
    version: 1,
    createdAt: new Date().toISOString(),
    createdBy: '',
    updatedAt: new Date().toISOString(),
    finalizedAt: null,
    submittedAt: null,
    receivedAt: null,
  };
}

export function MonthlyReportEditorPage({
  bundle,
  reportId,
  initialMonth,
  initialYear,
  onBack,
  onRefreshBundle,
  onOpenReport,
}: MonthlyReportEditorPageProps) {
  const existingReport = useMemo(
    () => (reportId ? bundle.reports.find((r) => r.id === reportId) || null : null),
    [bundle.reports, reportId],
  );

  const [draft, setDraft] = useState<MonthlyReportRecord>(() =>
    buildInitialDraft(bundle, existingReport, initialMonth, initialYear),
  );

  // Sync if reportId changes
  useEffect(() => {
    const found = reportId ? bundle.reports.find((r) => r.id === reportId) || null : null;
    setDraft(buildInitialDraft(bundle, found, initialMonth, initialYear));
  }, [reportId, existingReport?.id, existingReport?.status]);

  const isFinal = draft.status === 'FINAL';

  const [mobilePanel, setMobilePanel] = useState<'form' | 'preview'>('form');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    period: true,
    template: false,
    letterInfo: true,
    recipient: true,
    method: true,
    counts: true,
    body: false,
    attachments: false,
    signature: false,
    validation: true,
  });

  // Preview PDF bytes
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);

  // Stamp binaries cache
  const [officeStampBin, setOfficeStampBin] = useState<{
    bytes: Uint8Array;
    dimensions: { width: number; height: number };
  } | null>(null);
  const [customStampBin, setCustomStampBin] = useState<{
    bytes: Uint8Array;
    dimensions: { width: number; height: number };
  } | null>(null);

  // Attachments
  const [attachments, setAttachments] = useState<MonthlyReportAttachment[]>([]);
  const [uploadingAtt, setUploadingAtt] = useState(false);

  // Actions & Modals
  const [savingDraft, setSavingDraft] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [generatingNumber, setGeneratingNumber] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [saveTemplateModal, setSaveTemplateModal] = useState<'NEW' | 'UPDATE' | null>(null);
  const [tplNameInput, setTplNameInput] = useState('');
  const [tplDescInput, setTplDescInput] = useState('');
  const [newRecipientModal, setNewRecipientModal] = useState(false);
  const [newRecForm, setNewRecForm] = useState({
    recipientName: '',
    position: 'Ketua',
    institution: 'Majelis Pengawas Daerah Notaris',
    region: '',
    address: '',
    city: '',
    province: '',
    postalCode: '',
    notes: '',
  });
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const [revisionReasonInput, setRevisionReasonInput] = useState('');
  const [creatingRevision, setCreatingRevision] = useState(false);
  const [varPickerTarget, setVarPickerTarget] = useState<'opening' | 'closing' | null>(null);
  const [periodConfirm, setPeriodConfirm] = useState<{ month: number; year: number } | null>(null);
  const [modeConfirm, setModeConfirm] = useState<MonthlyReportEntryMode | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadingMerged, setDownloadingMerged] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load stamp binaries once
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [office, custom] = await Promise.all([
          api.fetchOfficeStampBinary().catch(() => null),
          api.fetchCustomMonthlyReportStampBytes().catch(() => null),
        ]);
        if (!active) return;
        if (office) setOfficeStampBin({ bytes: office.bytes, dimensions: office.dimensions });
        if (custom) setCustomStampBin({ bytes: custom.bytes, dimensions: custom.dimensions });
      } catch {
        // Optional stamp binary
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load attachments for existing report
  useEffect(() => {
    if (!draft.id) {
      setAttachments([]);
      return;
    }
    let active = true;
    api
      .listMonthlyReportAttachments(draft.id)
      .then((list) => {
        if (active) setAttachments(list);
      })
      .catch(() => {
        if (active) setAttachments([]);
      });
    return () => {
      active = false;
    };
  }, [draft.id]);

  // Recalculate summary from current bundle for selected period & sourceMode
  const liveCalc = useMemo(
    () =>
      calculateMonthlyActivitySummary({
        year: draft.reportYear,
        month: draft.reportMonth,
        sourceMode: draft.sourceMode,
        activities: bundle.activities,
        invoiceLinks: bundle.invoiceLinks,
        documents: bundle.documents,
        invoiceReportMetas: bundle.invoiceReportMetas,
      }),
    [
      draft.reportYear,
      draft.reportMonth,
      draft.sourceMode,
      bundle.activities,
      bundle.invoiceLinks,
      bundle.documents,
      bundle.invoiceReportMetas,
    ],
  );

  // Derived final counts & hybrid errors
  const hybridCheck = useMemo(
    () => computeHybridFinalCounts(draft.automaticCounts, draft.adjustments),
    [draft.automaticCounts, draft.adjustments],
  );

  const computedFinalCounts = useMemo(() => {
    if (draft.entryMode === 'MANUAL') return draft.manualCounts;
    if (draft.entryMode === 'AUTOMATIC') return draft.automaticCounts;
    return hybridCheck.finalCounts;
  }, [draft.entryMode, draft.manualCounts, draft.automaticCounts, hybridCheck.finalCounts]);

  const computedTotal = useMemo(() => sumMonthlyCounts(computedFinalCounts), [computedFinalCounts]);

  // Live PDF preview generation (stored chunks when FINAL, live pdf-lib when DRAFT)
  useEffect(() => {
    let active = true;

    if (isFinal && draft.id) {
      setPreviewLoading(true);
      setPreviewError(null);
      api
        .fetchMonthlyReportFinalPdfBytes(draft.id)
        .then((bytes) => {
          if (active) setPreviewBytes(bytes);
        })
        .catch((err) => {
          if (active) {
            setPreviewError(err instanceof Error ? err.message : 'Gagal memuat PDF final.');
          }
        })
        .finally(() => {
          if (active) setPreviewLoading(false);
        });
      return () => {
        active = false;
      };
    }

    const timer = window.setTimeout(async () => {
      if (!active) return;
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const activeStamp =
          draft.stampConfig.mode === 'EXISTING_OFFICE_STAMP'
            ? officeStampBin
            : draft.stampConfig.mode === 'CUSTOM_REPORT_STAMP'
              ? customStampBin
              : null;

        const letterhead =
          draft.letterheadOverride ||
          createDefaultMonthlyReportTemplate(bundle.profile).letterheadConfig;

        const bytes = await generateMonthlyReportPdfBytes({
          profile: bundle.profile,
          letterhead,
          reportNumber: draft.reportNumber,
          reportMonth: draft.reportMonth,
          reportYear: draft.reportYear,
          reportDate: draft.reportDate,
          city: draft.city,
          attachmentCount: draft.attachmentCount,
          attachmentLabel: draft.attachmentLabel,
          subjectLine1: draft.subjectLine1,
          subjectLine2: draft.subjectLine2,
          recipient: draft.recipientSnapshot,
          openingSalutation: draft.openingSalutation,
          openingParagraph: draft.openingParagraph,
          counts: computedFinalCounts,
          categoryLabels: draft.categoryLabels,
          categoryUnits: draft.categoryUnits,
          categoryOrder: draft.categoryOrder,
          showTotalRow: draft.showTotalRow,
          totalRowLabel: draft.totalRowLabel,
          useAutoTerbilang: draft.useAutoTerbilang,
          manualTerbilangOverrides: draft.manualTerbilangOverrides,
          zeroValueFormat: draft.zeroValueFormat,
          customZeroValueText: draft.customZeroValueText,
          closingParagraph: draft.closingParagraph,
          signatureConfig: draft.signatureConfig,
          stampConfig: draft.stampConfig,
          footerConfig: draft.footerConfig,
          pageLayout: draft.pageLayout,
          stampBytes: activeStamp?.bytes || null,
          stampDimensions: activeStamp?.dimensions || null,
          recapActivities: liveCalc.includedActivities,
          includeActivityRecapPage: draft.attachmentMode === 'ACTIVITY_RECAP',
        });

        if (active) setPreviewBytes(bytes);
      } catch (err) {
        if (active) {
          setPreviewError(err instanceof Error ? err.message : 'Gagal merender pratinjau PDF.');
        }
      } finally {
        if (active) setPreviewLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    isFinal,
    draft,
    computedFinalCounts,
    bundle.profile,
    officeStampBin,
    customStampBin,
    liveCalc.includedActivities,
    previewNonce,
  ]);

  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const applyPeriodChange = (newMonth: number, newYear: number, resetManual: boolean) => {
    const { periodStart, periodEndExclusive } = getMonthlyPeriodBounds(newYear, newMonth);
    const nextCalc = calculateMonthlyActivitySummary({
      year: newYear,
      month: newMonth,
      sourceMode: draft.sourceMode,
      activities: bundle.activities,
      invoiceLinks: bundle.invoiceLinks,
      documents: bundle.documents,
      invoiceReportMetas: bundle.invoiceReportMetas,
    });
    setDraft((prev) => {
      const nextManual = resetManual ? createZeroCounts() : prev.manualCounts;
      const nextAdj = resetManual ? createZeroAdjustments() : prev.adjustments;
      const nextReasons = resetManual ? createEmptyAdjustmentReasons() : prev.adjustmentReasons;
      const nextFinal =
        prev.entryMode === 'MANUAL'
          ? nextManual
          : prev.entryMode === 'AUTOMATIC'
            ? nextCalc.counts
            : computeHybridFinalCounts(nextCalc.counts, nextAdj).finalCounts;
      return {
        ...prev,
        reportMonth: newMonth,
        reportYear: newYear,
        periodStart,
        periodEndExclusive,
        automaticCounts: nextCalc.counts,
        manualCounts: nextManual,
        adjustments: nextAdj,
        adjustmentReasons: nextReasons,
        finalCounts: nextFinal,
        totalCount: sumMonthlyCounts(nextFinal),
        calculationSnapshot: nextCalc.snapshot,
      };
    });
    setPeriodConfirm(null);
  };

  const handlePeriodSelect = (newMonth: number, newYear: number) => {
    if (newMonth === draft.reportMonth && newYear === draft.reportYear) return;
    const hasManualEdits =
      CATEGORY_IDS.some((c) => draft.manualCounts[CATEGORY_BY_ID[c].countKey] > 0) ||
      CATEGORY_IDS.some((c) => draft.adjustments[CATEGORY_BY_ID[c].countKey] !== 0);
    if (hasManualEdits) {
      setPeriodConfirm({ month: newMonth, year: newYear });
    } else {
      applyPeriodChange(newMonth, newYear, false);
    }
  };

  const handleRecalculateAuto = () => {
    const nextCalc = calculateMonthlyActivitySummary({
      year: draft.reportYear,
      month: draft.reportMonth,
      sourceMode: draft.sourceMode,
      activities: bundle.activities,
      invoiceLinks: bundle.invoiceLinks,
      documents: bundle.documents,
      invoiceReportMetas: bundle.invoiceReportMetas,
    });
    setDraft((prev) => {
      const nextFinal =
        prev.entryMode === 'MANUAL'
          ? prev.manualCounts
          : prev.entryMode === 'AUTOMATIC'
            ? nextCalc.counts
            : computeHybridFinalCounts(nextCalc.counts, prev.adjustments).finalCounts;
      return {
        ...prev,
        automaticCounts: nextCalc.counts,
        finalCounts: nextFinal,
        totalCount: sumMonthlyCounts(nextFinal),
        calculationSnapshot: nextCalc.snapshot,
      };
    });
    setNotice({
      type: 'ok',
      text: `Data otomatis dihitung ulang dari ${nextCalc.includedActivities.length} kegiatan terkonfirmasi (${nextCalc.snapshot.linkedInvoiceCount} invoice unik).`,
    });
  };

  const applyEntryModeChange = (nextMode: MonthlyReportEntryMode) => {
    setDraft((prev) => {
      const nextFinal =
        nextMode === 'MANUAL'
          ? prev.manualCounts
          : nextMode === 'AUTOMATIC'
            ? prev.automaticCounts
            : computeHybridFinalCounts(prev.automaticCounts, prev.adjustments).finalCounts;
      return {
        ...prev,
        entryMode: nextMode,
        finalCounts: nextFinal,
        totalCount: sumMonthlyCounts(nextFinal),
      };
    });
    setModeConfirm(null);
  };

  const handleSelectEntryMode = (nextMode: MonthlyReportEntryMode) => {
    if (nextMode === draft.entryMode) return;
    if (
      nextMode === 'AUTOMATIC' &&
      (CATEGORY_IDS.some((c) => draft.manualCounts[CATEGORY_BY_ID[c].countKey] > 0) ||
        CATEGORY_IDS.some((c) => draft.adjustments[CATEGORY_BY_ID[c].countKey] !== 0))
    ) {
      setModeConfirm(nextMode);
    } else {
      applyEntryModeChange(nextMode);
    }
  };

  const handleApplyTemplate = (tpl: MonthlyReportTemplate) => {
    setDraft((prev) => ({
      ...prev,
      templateId: tpl.id,
      templateName: tpl.name,
      templateVersion: tpl.version,
      letterheadOverride: tpl.letterheadConfig,
      subjectLine1: tpl.subjectLine1,
      subjectLine2: tpl.subjectLine2,
      openingSalutation: tpl.openingSalutation,
      openingParagraph: tpl.openingParagraph,
      closingParagraph: tpl.closingParagraph,
      categoryLabels: { ...tpl.categoryLabels },
      categoryUnits: { ...tpl.categoryUnits },
      categoryOrder: [...tpl.categoryOrder],
      showTotalRow: tpl.showTotalRow,
      totalRowLabel: tpl.totalRowLabel,
      useAutoTerbilang: tpl.useAutoTerbilang,
      zeroValueFormat: tpl.zeroValueFormat,
      customZeroValueText: tpl.customZeroValueText,
      signatureConfig: { ...tpl.signatureConfig },
      stampConfig: { ...tpl.stampConfig },
      footerConfig: { ...tpl.footerConfig },
      pageLayout: { ...tpl.pageLayout },
      attachmentLabel: prev.attachmentCount > 0 ? prev.attachmentLabel : tpl.defaultAttachmentLabel,
    }));
    setNotice({
      type: 'ok',
      text: `Template "${tpl.name}" diterapkan. Nomor surat dan jumlah kegiatan bulan ini tidak diubah.`,
    });
  };

  const handleSelectRecipient = (rec: MonthlyReportRecipient | null) => {
    if (!rec) {
      setDraft((prev) => ({ ...prev, recipientId: null, recipientSummary: '' }));
      return;
    }
    setDraft((prev) => ({
      ...prev,
      recipientId: rec.id,
      recipientSummary: `${rec.recipientName}${rec.institution ? ` - ${rec.institution}` : ''}`,
      recipientSnapshot: {
        id: rec.id,
        recipientName: rec.recipientName,
        position: rec.position,
        institution: rec.institution,
        region: rec.region,
        address: rec.address,
        city: rec.city,
        province: rec.province,
        postalCode: rec.postalCode,
      },
    }));
  };

  const handleGenerateNumber = async () => {
    if (generatingNumber || isFinal) return;
    setGeneratingNumber(true);
    try {
      const nextNum = await api.generateNextMonthlyReportNumber(
        draft.reportMonth,
        draft.reportYear,
        bundle.settings.numberingPreferences,
      );
      setDraft((prev) => ({ ...prev, reportNumber: nextNum }));
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat nomor surat otomatis.',
      });
    } finally {
      setGeneratingNumber(false);
    }
  };

  const handleSaveTemplateModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveTemplateModal) return;
    const isNew = saveTemplateModal === 'NEW';
    const currentTpl = bundle.templates.find((t) => t.id === draft.templateId);
    const letterhead =
      draft.letterheadOverride ||
      createDefaultMonthlyReportTemplate(bundle.profile).letterheadConfig;

    try {
      const saved = await api.saveMonthlyReportTemplate({
        isNew,
        id: isNew ? '' : currentTpl?.id || '',
        name: tplNameInput.trim() || draft.templateName || 'Template Laporan Bulanan',
        description: tplDescInput.trim(),
        version: isNew ? 1 : currentTpl?.version || 1,
        isDefault: isNew ? false : Boolean(currentTpl?.isDefault),
        isActive: true,
        letterheadConfig: letterhead,
        defaultRecipientId: draft.recipientId,
        numberingConfig: bundle.settings.numberingPreferences,
        defaultAttachmentLabel: draft.attachmentLabel,
        subjectLine1: draft.subjectLine1,
        subjectLine2: draft.subjectLine2,
        openingSalutation: draft.openingSalutation,
        openingParagraph: draft.openingParagraph,
        categoryLabels: draft.categoryLabels,
        categoryUnits: draft.categoryUnits,
        categoryOrder: draft.categoryOrder,
        showTotalRow: draft.showTotalRow,
        totalRowLabel: draft.totalRowLabel,
        useAutoTerbilang: draft.useAutoTerbilang,
        zeroValueFormat: draft.zeroValueFormat,
        customZeroValueText: draft.customZeroValueText,
        closingParagraph: draft.closingParagraph,
        signatureConfig: draft.signatureConfig,
        stampConfig: draft.stampConfig,
        footerConfig: draft.footerConfig,
        pageLayout: draft.pageLayout,
      });
      await onRefreshBundle();
      setDraft((prev) => ({
        ...prev,
        templateId: saved.id,
        templateName: saved.name,
        templateVersion: saved.version,
      }));
      setSaveTemplateModal(null);
      setNotice({
        type: 'ok',
        text: `Template "${saved.name}" berhasil disimpan (hanya struktur & teks, tanpa data angka bulanan).`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan template.',
      });
    }
  };

  const handleSaveNewRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecForm.recipientName.trim()) return;
    try {
      const saved = await api.saveMonthlyReportRecipient({
        ...newRecForm,
        isActive: true,
        isDefault: bundle.recipients.length === 0,
      });
      await onRefreshBundle();
      handleSelectRecipient(saved);
      setNewRecipientModal(false);
      setNewRecForm({
        recipientName: '',
        position: 'Ketua',
        institution: 'Majelis Pengawas Daerah Notaris',
        region: '',
        address: '',
        city: '',
        province: '',
        postalCode: '',
        notes: '',
      });
      setNotice({ type: 'ok', text: `Penerima "${saved.recipientName}" ditambahkan.` });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan penerima.',
      });
    }
  };

  // Validation before Finalize
  const unresolvedVars = useMemo(() => {
    const res = findUnresolvedTemplateVariables(
      [
        draft.subjectLine1,
        draft.subjectLine2,
        draft.openingParagraph,
        draft.closingParagraph,
      ],
      {},
    );
    return res.unknownTokens;
  }, [draft.subjectLine1, draft.subjectLine2, draft.openingParagraph, draft.closingParagraph]);

  const validationErrors = useMemo(() => {
    const errs: string[] = [];
    if (!draft.reportNumber.trim()) errs.push('Nomor Surat wajib diisi sebelum finalisasi.');
    if (!draft.recipientSnapshot.recipientName.trim() && !draft.recipientSnapshot.institution.trim()) {
      errs.push('Tujuan Penerima Laporan (MPD) wajib diisi.');
    }
    if (draft.entryMode === 'HYBRID') {
      for (const catId of CATEGORY_IDS) {
        const key = CATEGORY_BY_ID[catId].countKey;
        if (hybridCheck.negativeCategories.includes(catId)) {
          errs.push(
            `${CATEGORY_BY_ID[catId].shortName}: Hasil akhir Hybrid tidak boleh bernilai negatif.`,
          );
        }
        const adj = draft.adjustments[key] ?? 0;
        if (adj !== 0 && !draft.adjustmentReasons[key].trim()) {
          errs.push(
            `${CATEGORY_BY_ID[catId].shortName}: Alasan Penyesuaian wajib diisi karena ada penyesuaian Hybrid (${adj > 0 ? '+' : ''}${adj}).`,
          );
        }
      }
    }
    if (!draft.registerChecked) {
      errs.push('Centang konfirmasi pemeriksaan kesesuaian dengan buku register / repertorium kantor.');
    }
    return errs;
  }, [draft, hybridCheck.negativeCategories]);

  const handleSaveDraft = async (): Promise<MonthlyReportRecord | null> => {
    if (savingDraft || isFinal) return null;
    setSavingDraft(true);
    setNotice(null);
    try {
      const saved = await api.saveMonthlyReportDraft({
        ...draft,
        finalCounts: computedFinalCounts,
        totalCount: computedTotal,
      });
      setDraft(saved);
      await onRefreshBundle();
      setNotice({
        type: 'ok',
        text: `Draft Laporan Bulanan ${getIndonesianMonthName(saved.reportMonth)} ${saved.reportYear} tersimpan (v${saved.version}).`,
      });
      return saved;
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan draft laporan.',
      });
      return null;
    } finally {
      setSavingDraft(false);
    }
  };

  const handleUploadAttachment = async (file: File) => {
    if (uploadingAtt || isFinal) return;
    setUploadingAtt(true);
    setNotice(null);
    try {
      let targetReportId = draft.id;
      if (!targetReportId) {
        const saved = await api.saveMonthlyReportDraft({
          ...draft,
          attachmentMode: 'MANUAL',
          finalCounts: computedFinalCounts,
          totalCount: computedTotal,
        });
        setDraft(saved);
        targetReportId = saved.id;
      }
      const uploaded = await api.uploadMonthlyReportAttachment(
        targetReportId,
        file,
        file.name,
        attachments.length,
      );
      const nextList = [...attachments, uploaded];
      setAttachments(nextList);
      setDraft((prev) => ({
        ...prev,
        attachmentMode: 'MANUAL',
        attachmentCount: nextList.length,
        attachmentLabel: `${nextList.length} (${formatActivityCountTerbilang(nextList.length)}) berkas`,
      }));
      setNotice({ type: 'ok', text: `Lampiran "${uploaded.displayName}" berhasil diunggah.` });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah lampiran.',
      });
    } finally {
      setUploadingAtt(false);
    }
  };

  const handleMoveAttachment = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= attachments.length || !draft.id) return;
    const reordered = [...attachments];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setAttachments(reordered);
    try {
      await api.reorderMonthlyReportAttachments(
        draft.id,
        reordered.map((a) => a.id),
      );
    } catch {
      // Keep UI order; will sync on next load
    }
  };

  const handleDeleteAttachment = async (att: MonthlyReportAttachment) => {
    if (isFinal) return;
    try {
      await api.deleteMonthlyReportAttachment(att);
      const nextList = attachments.filter((a) => a.id !== att.id);
      setAttachments(nextList);
      setDraft((prev) => ({
        ...prev,
        attachmentCount: nextList.length,
        attachmentLabel:
          nextList.length > 0
            ? `${nextList.length} (${formatActivityCountTerbilang(nextList.length)}) berkas`
            : '-',
      }));
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus lampiran.',
      });
    }
  };

  const handleConfirmFinalize = async () => {
    if (finalizing || isFinal) return;
    setFinalizing(true);
    setNotice(null);
    try {
      const finalized = await api.finalizeMonthlyReport({
        draft: {
          ...draft,
          finalCounts: computedFinalCounts,
          totalCount: computedTotal,
        },
        profile: bundle.profile,
        recapActivities: liveCalc.includedActivities,
        attachmentsMeta: attachments.map((a) => ({
          id: a.id,
          displayName: a.displayName,
          fileName: a.fileName,
          fileSize: a.fileSize,
        })),
      });
      setDraft(finalized);
      setConfirmFinalizeOpen(false);
      await onRefreshBundle();
      onOpenReport(finalized.id, false);
      setNotice({
        type: 'ok',
        text: `Laporan Bulanan ${getIndonesianMonthName(finalized.reportMonth)} ${finalized.reportYear} berhasil difinalisasi dan PDF resmi terkunci permanen.`,
      });
    } catch (err) {
      setConfirmFinalizeOpen(false);
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memfinalisasi laporan bulanan.',
      });
    } finally {
      setFinalizing(false);
    }
  };

  const handleDownloadFinalPdf = async () => {
    if (!previewBytes) return;
    const filename = sanitizeMonthlyReportFilename(
      draft.reportMonth,
      draft.reportYear,
      draft.revisionNumber,
    );
    triggerBrowserDownload(new Blob([previewBytes as BlobPart], { type: 'application/pdf' }), filename);
  };

  const handleDownloadMergedPdf = async () => {
    if (!previewBytes || downloadingMerged) return;
    setDownloadingMerged(true);
    try {
      const pdfAtts: Array<{ fileName: string; bytes: Uint8Array }> = [];
      for (const att of attachments) {
        if (att.mimeType === 'application/pdf') {
          const b = await api.downloadMonthlyReportAttachmentBytes(att);
          pdfAtts.push({ fileName: att.fileName, bytes: b });
        }
      }
      const merged = await mergeMonthlyReportWithPdfAttachments(previewBytes, pdfAtts);
      const baseName = sanitizeMonthlyReportFilename(
        draft.reportMonth,
        draft.reportYear,
        draft.revisionNumber,
      ).replace(/\.pdf$/i, '_Gabungan.pdf');
      triggerBrowserDownload(new Blob([merged as BlobPart], { type: 'application/pdf' }), baseName);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menggabungkan PDF lampiran.',
      });
    } finally {
      setDownloadingMerged(false);
    }
  };

  const handleDownloadSingleZip = async () => {
    if (!previewBytes || downloadingZip) return;
    setDownloadingZip(true);
    try {
      const attPayload: Array<{ fileName: string; bytes: Uint8Array }> = [];
      for (const att of attachments) {
        const bytes = await api.downloadMonthlyReportAttachmentBytes(att);
        attPayload.push({ fileName: att.fileName, bytes });
      }
      const zipBytes = buildMonthlyReportsZipBytes([
        {
          month: draft.reportMonth,
          year: draft.reportYear,
          revisionNumber: draft.revisionNumber,
          pdfBytes: previewBytes,
          attachments: attPayload,
        },
      ]);
      const zipName = `Laporan_Bulanan_${draft.reportYear}_${String(draft.reportMonth).padStart(2, '0')}.zip`;
      triggerBrowserDownload(new Blob([zipBytes as BlobPart], { type: 'application/zip' }), zipName);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat paket ZIP laporan.',
      });
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleSubmissionChange = async (nextStatus: MonthlyReportSubmissionStatus) => {
    if (!draft.id) return;
    try {
      await api.updateMonthlyReportSubmissionStatus(draft.id, nextStatus);
      setDraft((prev) => ({ ...prev, submissionStatus: nextStatus }));
      await onRefreshBundle();
      setNotice({ type: 'ok', text: 'Status pengiriman ke MPD diperbarui.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status pengiriman.',
      });
    }
  };

  const handleCreateRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionReasonInput.trim() || creatingRevision) return;
    setCreatingRevision(true);
    try {
      const revDraft = await api.createMonthlyReportRevision(draft, revisionReasonInput.trim());
      await onRefreshBundle();
      setRevisionModalOpen(false);
      setRevisionReasonInput('');
      onOpenReport(revDraft.id, true);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat revisi laporan.',
      });
    } finally {
      setCreatingRevision(false);
    }
  };

  const insertVariable = (varKey: string) => {
    if (varPickerTarget === 'opening') {
      setDraft((prev) => ({
        ...prev,
        openingParagraph: `${prev.openingParagraph}${prev.openingParagraph.endsWith(' ') ? '' : ' '}${varKey}`,
      }));
    } else if (varPickerTarget === 'closing') {
      setDraft((prev) => ({
        ...prev,
        closingParagraph: `${prev.closingParagraph}${prev.closingParagraph.endsWith(' ') ? '' : ' '}${varKey}`,
      }));
    }
    setVarPickerTarget(null);
  };

  const SectionHeader = ({
    id,
    step,
    title,
    subtitle,
  }: {
    id: string;
    step: string;
    title: string;
    subtitle?: string;
  }) => (
    <button
      type="button"
      onClick={() => toggleSection(id)}
      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-6 h-6 rounded-lg bg-[#E9F5F3] text-[#12695E] text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
          {step}
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[#172A3A] truncate">{title}</div>
          {subtitle && <div className="text-[11px] text-slate-500 truncate">{subtitle}</div>}
        </div>
      </div>
      {openSections[id] ? (
        <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
      ) : (
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      )}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali</span>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[#172A3A] truncate">
                Laporan Bulanan {getIndonesianMonthName(draft.reportMonth)} {draft.reportYear}
              </h1>
              {isFinal ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E6F6F0] text-[#0E6245] text-[11px] font-semibold">
                  <Lock className="w-3 h-3" />
                  FINAL
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[11px] font-semibold">
                  DRAFT
                </span>
              )}
              {draft.revisionNumber > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                  Revisi #{draft.revisionNumber}
                </span>
              )}
              {isFinal && !draft.isActiveVersion && (
                <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                  Digantikan Revisi Baru
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate">
              {draft.reportNumber || 'Nomor surat belum diisi'} · Total {computedTotal} kegiatan
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isFinal ? (
            <>
              <select
                value={draft.submissionStatus}
                onChange={(e) =>
                  handleSubmissionChange(e.target.value as MonthlyReportSubmissionStatus)
                }
                aria-label="Status Pengiriman MPD"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#172A3A]"
              >
                {SUBMISSION_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleDownloadFinalPdf}
                disabled={!previewBytes}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh PDF</span>
              </button>

              {attachments.some((a) => a.mimeType === 'application/pdf') && (
                <button
                  type="button"
                  onClick={handleDownloadMergedPdf}
                  disabled={downloadingMerged || !previewBytes}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{downloadingMerged ? 'Menggabungkan...' : 'PDF Gabungan'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadSingleZip}
                disabled={downloadingZip || !previewBytes}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>{downloadingZip ? 'Menyiapkan ZIP...' : 'Unduh ZIP'}</span>
              </button>

              <button
                type="button"
                onClick={() => setRevisionModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-medium text-amber-900"
              >
                <History className="w-3.5 h-3.5" />
                <span>Buat Revisi</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSaveDraft()}
                disabled={savingDraft || finalizing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingDraft ? 'Menyimpan...' : 'Simpan Draft'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validationErrors.length > 0) {
                    setOpenSections((prev) => ({ ...prev, validation: true }));
                    setNotice({ type: 'err', text: validationErrors[0] });
                    return;
                  }
                  setConfirmFinalizeOpen(true);
                }}
                disabled={savingDraft || finalizing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-semibold disabled:opacity-50"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Simpan & Finalisasi</span>
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-[#E6F6F0] text-[#0E6245]'
              : 'bg-[#FEF2F2] border border-red-200 text-[#991B1B]'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <div className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70">
        <button
          type="button"
          onClick={() => setMobilePanel('form')}
          className={`py-2 rounded-lg text-xs font-semibold ${
            mobilePanel === 'form' ? 'bg-white text-[#172A3A] shadow-xs' : 'text-slate-600'
          }`}
        >
          {isFinal ? 'Ringkasan Laporan' : 'Formulir Laporan'}
        </button>
        <button
          type="button"
          onClick={() => setMobilePanel('preview')}
          className={`py-2 rounded-lg text-xs font-semibold ${
            mobilePanel === 'preview' ? 'bg-white text-[#172A3A] shadow-xs' : 'text-slate-600'
          }`}
        >
          Pratinjau PDF A4
        </button>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN */}
        <div
          className={`lg:col-span-6 space-y-3 ${
            mobilePanel === 'preview' ? 'hidden lg:block' : 'block'
          }`}
        >
          {isFinal ? (
            /* IMMUTABLE FINAL METADATA SUMMARY */
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="rounded-xl bg-[#E6F6F0] border border-[#12695E]/20 p-3.5 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[#0E6245] shrink-0 mt-0.5" />
                <div className="text-xs text-[#0E6245] space-y-1">
                  <div className="font-semibold">Dokumen Resmi Terkunci Permanen (FINAL)</div>
                  <p>
                    Isi surat, angka laporan, snapshot data, dan berkas PDF asli tidak dapat diubah. Untuk koreksi, gunakan tombol <strong>Buat Revisi</strong>.
                  </p>
                  {draft.pdfHash && (
                    <div className="font-mono text-[10px] bg-white/70 px-2 py-1 rounded mt-1 break-all">
                      SHA-256: {draft.pdfHash}
                    </div>
                  )}
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <dt className="text-slate-500">Nomor Surat</dt>
                  <dd className="font-semibold text-[#172A3A] mt-0.5">{draft.reportNumber}</dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <dt className="text-slate-500">Periode & Tanggal Surat</dt>
                  <dd className="font-semibold text-[#172A3A] mt-0.5">
                    {getIndonesianMonthName(draft.reportMonth)} {draft.reportYear} ·{' '}
                    {formatIndonesianLongDate(draft.reportDate)}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <dt className="text-slate-500">Tujuan MPD</dt>
                  <dd className="font-semibold text-[#172A3A] mt-0.5">
                    {draft.frozenSnapshot?.recipient.recipientName ||
                      draft.recipientSnapshot.recipientName ||
                      '—'}
                  </dd>
                  <dd className="text-[11px] text-slate-500">
                    {draft.frozenSnapshot?.recipient.institution || draft.recipientSnapshot.institution}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <dt className="text-slate-500">Metode & Template</dt>
                  <dd className="font-semibold text-[#172A3A] mt-0.5">
                    {draft.entryMode} · {draft.templateName} (v{draft.templateVersion})
                  </dd>
                </div>
              </dl>

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                <div className="px-3.5 py-2.5 bg-slate-50 text-xs font-semibold text-[#172A3A] flex justify-between">
                  <span>Rincian Jumlah Kegiatan Final</span>
                  <span>Total: {draft.totalCount}</span>
                </div>
                {draft.categoryOrder.map((catId) => {
                  const catDef = CATEGORY_BY_ID[catId];
                  const key = catDef.countKey;
                  const cnt = draft.finalCounts[key] ?? 0;
                  const adj = draft.adjustments[key] ?? 0;
                  return (
                    <div key={catId} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-medium text-[#172A3A]">
                          {draft.categoryLabels[catId] || catDef.shortName}
                        </div>
                        {draft.entryMode === 'HYBRID' && adj !== 0 && (
                          <div className="text-[11px] text-amber-700">
                            Auto: {draft.automaticCounts[key]} | Penyesuaian:{' '}
                            {adj > 0 ? `+${adj}` : adj} ({draft.adjustmentReasons[key]})
                          </div>
                        )}
                      </div>
                      <span className="font-semibold text-[#172A3A] tabular-nums">
                        {formatCategoryCountForLetter({
                          count: cnt,
                          unit: draft.categoryUnits[catId] || catDef.defaultUnit,
                          useAutoTerbilang: draft.useAutoTerbilang,
                          manualTerbilangOverride: draft.manualTerbilangOverrides[catId],
                          zeroValueFormat: draft.zeroValueFormat,
                          customZeroValueText: draft.customZeroValueText,
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>

              {draft.revisionReason && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                  <strong>Alasan Revisi #{draft.revisionNumber}:</strong> {draft.revisionReason}
                </div>
              )}

              {attachments.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#172A3A]">
                    Lampiran Tersimpan ({attachments.length})
                  </div>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {attachments.map((att) => (
                      <div key={att.id} className="px-3 py-2 flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-[#172A3A]">{att.displayName}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const b = await api.downloadMonthlyReportAttachmentBytes(att);
                            triggerBrowserDownload(
                              new Blob([b as BlobPart], { type: att.mimeType }),
                              att.fileName,
                            );
                          }}
                          className="text-[#12695E] hover:underline shrink-0 ml-2"
                        >
                          Unduh
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* 10 STRUCTURED COLLAPSIBLE SECTIONS FOR DRAFT */
            <>
              {/* 1. PERIODE LAPORAN */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="period"
                  step="1"
                  title="Periode Laporan"
                  subtitle={`${getIndonesianMonthName(draft.reportMonth)} ${draft.reportYear} · ${draft.city}`}
                />
                {openSections.period && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Bulan Laporan
                      </label>
                      <select
                        value={draft.reportMonth}
                        onChange={(e) => handlePeriodSelect(Number(e.target.value), draft.reportYear)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                      >
                        {MONTHS_ID.map((m, idx) => (
                          <option key={m} value={idx + 1}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tahun Laporan
                      </label>
                      <input
                        type="number"
                        min={2000}
                        max={2100}
                        value={draft.reportYear}
                        onChange={(e) => {
                          const y = Number(e.target.value);
                          if (y >= 2000 && y <= 2100) handlePeriodSelect(draft.reportMonth, y);
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Tanggal Surat
                      </label>
                      <input
                        type="date"
                        value={draft.reportDate}
                        onChange={(e) => setDraft((p) => ({ ...p, reportDate: e.target.value }))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Kota / Tempat Surat
                      </label>
                      <input
                        type="text"
                        value={draft.city}
                        onChange={(e) => setDraft((p) => ({ ...p, city: e.target.value }))}
                        placeholder="cth: Bandung"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 2. PILIH TEMPLATE */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="template"
                  step="2"
                  title="Pilih Template Surat"
                  subtitle={draft.templateName}
                />
                {openSections.template && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={draft.templateId || ''}
                        onChange={(e) => {
                          const found = bundle.templates.find((t) => t.id === e.target.value);
                          if (found) handleApplyTemplate(found);
                        }}
                        className="flex-1 min-w-[200px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                      >
                        {bundle.templates
                          .filter((t) => t.isActive)
                          .map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name} {tpl.isDefault ? '(Default)' : ''} — v{tpl.version}
                            </option>
                          ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setTplNameInput(`${draft.templateName} (Baru)`);
                          setTplDescInput('');
                          setSaveTemplateModal('NEW');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5 text-[#12695E]" />
                        <span>Simpan Template Baru</span>
                      </button>

                      {draft.templateId &&
                        bundle.templates.some((t) => t.id === draft.templateId) && (
                          <button
                            type="button"
                            onClick={() => {
                              const cur = bundle.templates.find((t) => t.id === draft.templateId);
                              setTplNameInput(cur?.name || draft.templateName);
                              setTplDescInput(cur?.description || '');
                              setSaveTemplateModal('UPDATE');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#12695E]/30 bg-[#E9F5F3] text-xs font-medium text-[#12695E]"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Perbarui Template</span>
                          </button>
                        )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Menyimpan template hanya menyimpan struktur, kop surat, redaksi, dan format tata letak — tidak pernah menyimpan nomor surat, periode, atau angka kegiatan bulan ini.
                    </p>
                  </div>
                )}
              </div>

              {/* 3. INFORMASI SURAT */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="letterInfo"
                  step="3"
                  title="Informasi Surat"
                  subtitle={draft.reportNumber || 'Nomor, Lampiran, dan Perihal'}
                />
                {openSections.letterInfo && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nomor Surat *
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={draft.reportNumber}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, reportNumber: e.target.value }))
                          }
                          placeholder="cth: 010/NOT/X/2026"
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                        />
                        <button
                          type="button"
                          disabled={generatingNumber}
                          onClick={handleGenerateNumber}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#12695E]/30 bg-[#E9F5F3] hover:bg-[#d8eee9] text-xs font-medium text-[#12695E] shrink-0"
                        >
                          <Hash className="w-3.5 h-3.5" />
                          <span>{generatingNumber ? 'Membuat...' : 'Nomor Otomatis'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Teks Lampiran di Surat
                        </label>
                        <input
                          type="text"
                          value={draft.attachmentLabel}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, attachmentLabel: e.target.value }))
                          }
                          placeholder="cth: 1 (satu) berkas"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Perihal Baris 1
                        </label>
                        <input
                          type="text"
                          value={draft.subjectLine1}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, subjectLine1: e.target.value }))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Perihal Baris 2 (mendukung variabel {'{monthName}'} {'{year}'})
                      </label>
                      <input
                        type="text"
                        value={draft.subjectLine2}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, subjectLine2: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 4. PENERIMA LAPORAN (MPD) */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="recipient"
                  step="4"
                  title="Penerima Laporan (MPD)"
                  subtitle={draft.recipientSnapshot.recipientName || 'Belum dipilih'}
                />
                {openSections.recipient && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={draft.recipientId || ''}
                        onChange={(e) => {
                          const rec =
                            bundle.recipients.find((r) => r.id === e.target.value) || null;
                          handleSelectRecipient(rec);
                        }}
                        className="flex-1 min-w-[200px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A]"
                      >
                        <option value="">-- Pilih dari Daftar Penerima MPD --</option>
                        {bundle.recipients
                          .filter((r) => r.isActive)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.recipientName} {r.region ? `(${r.region})` : ''}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setNewRecipientModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#12695E]" />
                        <span>Tambah Penerima</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Nama / Jabatan Tujuan *
                        </label>
                        <input
                          type="text"
                          value={draft.recipientSnapshot.recipientName}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              recipientSummary: e.target.value,
                              recipientSnapshot: {
                                ...p.recipientSnapshot,
                                recipientName: e.target.value,
                              },
                            }))
                          }
                          placeholder="cth: Ketua Majelis Pengawas Daerah Notaris"
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Instansi / Wilayah
                        </label>
                        <input
                          type="text"
                          value={draft.recipientSnapshot.region}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              recipientSnapshot: {
                                ...p.recipientSnapshot,
                                region: e.target.value,
                              },
                            }))
                          }
                          placeholder="cth: Kabupaten/Kota ..."
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Alamat Lengkap Tujuan
                        </label>
                        <textarea
                          rows={2}
                          value={draft.recipientSnapshot.address}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              recipientSnapshot: {
                                ...p.recipientSnapshot,
                                address: e.target.value,
                              },
                            }))
                          }
                          placeholder="Alamat kantor MPD tujuan..."
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 5. METODE PENGISIAN */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="method"
                  step="5"
                  title="Metode Pengisian Data"
                  subtitle={`Mode aktif: ${
                    draft.entryMode === 'MANUAL'
                      ? 'Manual'
                      : draft.entryMode === 'AUTOMATIC'
                        ? 'Otomatis'
                        : 'Hybrid (Otomatis + Penyesuaian)'
                  }`}
                />
                {openSections.method && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          {
                            id: 'MANUAL',
                            title: 'Manual',
                            desc: 'Isi langsung 4 angka kategori sesuai buku register.',
                          },
                          {
                            id: 'AUTOMATIC',
                            title: 'Otomatis',
                            desc: 'Hitung otomatis dari pencatatan kegiatan terkonfirmasi.',
                          },
                          {
                            id: 'HYBRID',
                            title: 'Hybrid',
                            desc: 'Otomatis ditambah penyesuaian +/- beserta alasannya.',
                          },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectEntryMode(m.id)}
                          className={`p-3 rounded-xl border text-left transition-colors ${
                            draft.entryMode === m.id
                              ? 'border-[#12695E] bg-[#E9F5F3]/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-bold text-[#172A3A]">{m.title}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                            {m.desc}
                          </div>
                        </button>
                      ))}
                    </div>

                    {draft.entryMode !== 'MANUAL' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700">
                            Sumber Perhitungan Otomatis
                          </label>
                          <select
                            value={draft.sourceMode}
                            onChange={(e) => {
                              const nextSrc = e.target.value as MonthlyReportSourceMode;
                              const nextCalc = calculateMonthlyActivitySummary({
                                year: draft.reportYear,
                                month: draft.reportMonth,
                                sourceMode: nextSrc,
                                activities: bundle.activities,
                                invoiceLinks: bundle.invoiceLinks,
                                documents: bundle.documents,
                                invoiceReportMetas: bundle.invoiceReportMetas,
                              });
                              setDraft((p) => {
                                const nextFinal =
                                  p.entryMode === 'AUTOMATIC'
                                    ? nextCalc.counts
                                    : computeHybridFinalCounts(
                                        nextCalc.counts,
                                        p.adjustments,
                                      ).finalCounts;
                                return {
                                  ...p,
                                  sourceMode: nextSrc,
                                  automaticCounts: nextCalc.counts,
                                  finalCounts: nextFinal,
                                  totalCount: sumMonthlyCounts(nextFinal),
                                  calculationSnapshot: nextCalc.snapshot,
                                };
                              });
                            }}
                            className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#172A3A]"
                          >
                            <option value="ALL_CONFIRMED">
                              Semua Kegiatan Terkonfirmasi (Invoice + Manual + Work)
                            </option>
                            <option value="INVOICE_ONLY">Hanya dari Invoice Final</option>
                            <option value="MANUAL_ONLY">Hanya Pencatatan Manual</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleRecalculateAuto}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-[#12695E]" />
                            <span>Hitung Ulang</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSourceModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#172A3A] text-white text-xs font-medium"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Lihat Sumber Data</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 6. RINCIAN JUMLAH KEGIATAN */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="counts"
                  step="6"
                  title="Rincian Jumlah Kegiatan"
                  subtitle={`Total: ${computedTotal} kegiatan (${draft.entryMode})`}
                />
                {openSections.counts && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {MONTHLY_ACTIVITY_CATEGORIES.map((cat) => {
                        const key = cat.countKey;
                        const autoVal = draft.automaticCounts[key] ?? 0;
                        const manualVal = draft.manualCounts[key] ?? 0;
                        const adjVal = draft.adjustments[key] ?? 0;
                        const finalVal = computedFinalCounts[key] ?? 0;
                        const autoTerb = formatActivityCountTerbilang(finalVal);
                        const manualTerb = draft.manualTerbilangOverrides[cat.id] || '';
                        const terbilangMismatch =
                          !draft.useAutoTerbilang &&
                          manualTerb.trim().length > 0 &&
                          manualTerb.trim().toLowerCase() !== autoTerb.toLowerCase();

                        return (
                          <div key={cat.id} className="p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-semibold text-[#172A3A]">
                                  {draft.categoryLabels[cat.id] || cat.shortName}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Pratinjau di surat:{' '}
                                  <strong className="text-[#172A3A]">
                                    {formatCategoryCountForLetter({
                                      count: finalVal,
                                      unit: draft.categoryUnits[cat.id] || cat.defaultUnit,
                                      useAutoTerbilang: draft.useAutoTerbilang,
                                      manualTerbilangOverride: manualTerb,
                                      zeroValueFormat: draft.zeroValueFormat,
                                      customZeroValueText: draft.customZeroValueText,
                                    })}
                                  </strong>
                                </div>
                              </div>

                              {/* Mode-specific controls */}
                              {draft.entryMode === 'MANUAL' && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDraft((p) => ({
                                        ...p,
                                        manualCounts: {
                                          ...p.manualCounts,
                                          [key]: Math.max(0, manualVal - 1),
                                        },
                                      }))
                                    }
                                    className="w-8 h-8 rounded-lg border border-slate-300 bg-white flex items-center justify-center"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    max={99999}
                                    value={manualVal}
                                    onChange={(e) => {
                                      const n = Math.max(
                                        0,
                                        Math.min(99999, Math.trunc(Number(e.target.value) || 0)),
                                      );
                                      setDraft((p) => ({
                                        ...p,
                                        manualCounts: { ...p.manualCounts, [key]: n },
                                      }));
                                    }}
                                    className="w-16 h-8 rounded-lg border border-slate-300 text-center text-xs font-bold tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDraft((p) => ({
                                        ...p,
                                        manualCounts: {
                                          ...p.manualCounts,
                                          [key]: Math.min(99999, manualVal + 1),
                                        },
                                      }))
                                    }
                                    className="w-8 h-8 rounded-lg border border-slate-300 bg-white flex items-center justify-center"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              {draft.entryMode === 'AUTOMATIC' && (
                                <div className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold text-[#172A3A] tabular-nums">
                                  Otomatis: {autoVal}
                                </div>
                              )}

                              {draft.entryMode === 'HYBRID' && (
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="text-slate-500 tabular-nums">
                                    Auto: <strong>{autoVal}</strong>
                                  </span>
                                  <span className="text-slate-400">+</span>
                                  <input
                                    type="number"
                                    value={adjVal}
                                    onChange={(e) => {
                                      const n = Math.trunc(Number(e.target.value) || 0);
                                      setDraft((p) => ({
                                        ...p,
                                        adjustments: { ...p.adjustments, [key]: n },
                                      }));
                                    }}
                                    aria-label={`Penyesuaian ${cat.shortName}`}
                                    className="w-16 h-8 rounded-lg border border-slate-300 text-center text-xs font-semibold tabular-nums"
                                  />
                                  <span className="text-slate-400">=</span>
                                  <span className="px-2.5 py-1 rounded-lg bg-[#E9F5F3] text-[#12695E] font-bold tabular-nums">
                                    {finalVal}
                                  </span>
                                </div>
                              )}
                            </div>

                            {draft.entryMode === 'HYBRID' &&
                              hybridCheck.negativeCategories.includes(cat.id) && (
                                <div className="text-[11px] text-red-700 flex items-center gap-1.5">
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  <span>Hasil akhir Hybrid tidak boleh kurang dari 0.</span>
                                </div>
                              )}

                            {draft.entryMode === 'HYBRID' && adjVal !== 0 && (
                              <div>
                                <input
                                  type="text"
                                  value={draft.adjustmentReasons[key]}
                                  onChange={(e) =>
                                    setDraft((p) => ({
                                      ...p,
                                      adjustmentReasons: {
                                        ...p.adjustmentReasons,
                                        [key]: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Wajib isi alasan penyesuaian (cth: 2 akta dicatat langsung di buku register)..."
                                  className="w-full rounded-lg border border-amber-300 bg-amber-50/50 px-2.5 py-1.5 text-xs text-[#172A3A]"
                                />
                              </div>
                            )}

                            {!draft.useAutoTerbilang && finalVal > 0 && (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  value={manualTerb}
                                  onChange={(e) =>
                                    setDraft((p) => ({
                                      ...p,
                                      manualTerbilangOverrides: {
                                        ...p.manualTerbilangOverrides,
                                        [cat.id]: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder={`Terbilang manual (otomatis: ${autoTerb})`}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                                />
                                {terbilangMismatch && (
                                  <div className="text-[11px] text-amber-700 flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>
                                      Berbeda dari terbilang otomatis ("{autoTerb}"). Pastikan sudah sesuai.
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}

                            {finalVal === 0 && (
                              <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={draft.nilConfirmedCategories.includes(cat.id)}
                                  onChange={(e) => {
                                    setDraft((p) => ({
                                      ...p,
                                      nilConfirmedCategories: e.target.checked
                                        ? Array.from(new Set([...p.nilConfirmedCategories, cat.id]))
                                        : p.nilConfirmedCategories.filter((c) => c !== cat.id),
                                    }));
                                  }}
                                  className="w-3.5 h-3.5 rounded border-slate-300 text-[#12695E]"
                                />
                                <span>Konfirmasi Nihil (memang 0 kegiatan pada bulan ini)</span>
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Formatting Controls */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Format Nilai Nol (Nihil)
                        </label>
                        <select
                          value={draft.zeroValueFormat}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              zeroValueFormat: e.target.value as ZeroValueFormatPreset,
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          {ZERO_VALUE_FORMAT_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {draft.zeroValueFormat === 'CUSTOM' && (
                          <input
                            type="text"
                            value={draft.customZeroValueText}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, customZeroValueText: e.target.value }))
                            }
                            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            placeholder="Teks nihil kustom..."
                          />
                        )}
                      </div>

                      <div className="space-y-2 flex flex-col justify-center">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.useAutoTerbilang}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, useAutoTerbilang: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 rounded border-slate-300 text-[#12695E]"
                          />
                          <span>Gunakan Terbilang Otomatis</span>
                        </label>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.showTotalRow}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, showTotalRow: e.target.checked }))
                            }
                            className="w-3.5 h-3.5 rounded border-slate-300 text-[#12695E]"
                          />
                          <span>Tampilkan Baris Total di Surat</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 7. ISI SURAT */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="body"
                  step="7"
                  title="Isi & Redaksi Surat"
                  subtitle="Salam pembuka, paragraf pembuka & penutup + variabel dinamis"
                />
                {openSections.body && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    {unresolvedVars.length > 0 && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          Variabel tidak dikenal terdeteksi: <strong>{unresolvedVars.join(', ')}</strong>
                        </span>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Salam Pembuka
                      </label>
                      <input
                        type="text"
                        value={draft.openingSalutation}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, openingSalutation: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-700">
                          Paragraf Pembuka
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setVarPickerTarget((t) => (t === 'opening' ? null : 'opening'))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#12695E] hover:underline"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>+ Sisipkan Variabel</span>
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        value={draft.openingParagraph}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, openingParagraph: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-relaxed"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-700">
                          Paragraf Penutup
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setVarPickerTarget((t) => (t === 'closing' ? null : 'closing'))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#12695E] hover:underline"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>+ Sisipkan Variabel</span>
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={draft.closingParagraph}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, closingParagraph: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-relaxed"
                      />
                    </div>

                    {varPickerTarget && (
                      <div className="rounded-xl border border-[#12695E]/30 bg-[#E9F5F3]/50 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold text-[#12695E]">
                          <span>
                            Pilih Variabel untuk{' '}
                            {varPickerTarget === 'opening' ? 'Paragraf Pembuka' : 'Paragraf Penutup'}
                          </span>
                          <button type="button" onClick={() => setVarPickerTarget(null)}>
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                          {TEMPLATE_VARIABLE_DEFINITIONS.map((v) => (
                            <button
                              key={v.key}
                              type="button"
                              onClick={() => insertVariable(v.token)}
                              title={`${v.description} — contoh: ${v.example}`}
                              className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#12695E] text-[11px] font-mono text-[#172A3A]"
                            >
                              {v.token}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 8. LAMPIRAN LAPORAN */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="attachments"
                  step="8"
                  title="Lampiran Laporan"
                  subtitle={
                    draft.attachmentMode === 'NONE'
                      ? 'Tanpa lampiran tambahan'
                      : draft.attachmentMode === 'ACTIVITY_RECAP'
                        ? 'Lampiran Rekap Kegiatan otomatis'
                        : `${attachments.length} file lampiran`
                  }
                />
                {openSections.attachments && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'NONE', label: 'Tanpa Lampiran' },
                          { id: 'MANUAL', label: 'Lampiran File Manual' },
                          { id: 'ACTIVITY_RECAP', label: 'Rekap Kegiatan Otomatis' },
                        ] as Array<{ id: MonthlyReportAttachmentMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, attachmentMode: opt.id }))}
                          className={`px-3 py-2 rounded-xl border text-xs font-medium ${
                            draft.attachmentMode === opt.id
                              ? 'border-[#12695E] bg-[#E9F5F3] text-[#12695E]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {draft.attachmentMode === 'ACTIVITY_RECAP' && (
                      <div className="rounded-xl bg-[#E9F5F3]/60 border border-[#12695E]/20 p-3 text-xs text-[#0E544B] flex items-start gap-2">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Halaman Lampiran Rekap Kegiatan ({liveCalc.includedActivities.length} catatan terkonfirmasi bulan ini) akan otomatis ditambahkan di halaman berikutnya pada PDF.
                        </span>
                      </div>
                    )}

                    {draft.attachmentMode === 'MANUAL' && (
                      <div className="space-y-2.5">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadAttachment(f);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          disabled={uploadingAtt}
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full py-3 rounded-xl border border-dashed border-[#12695E]/50 bg-[#E9F5F3]/30 hover:bg-[#E9F5F3]/60 text-xs font-medium text-[#12695E] inline-flex items-center justify-center gap-2"
                        >
                          <Upload className="w-4 h-4" />
                          <span>
                            {uploadingAtt
                              ? 'Mengunggah lampiran...'
                              : 'Unggah Lampiran (PDF / DOCX / XLSX / Gambar · maks. 10 MB)'}
                          </span>
                        </button>

                        {attachments.length > 0 && (
                          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                            {attachments.map((att, idx) => (
                              <div
                                key={att.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span className="truncate font-medium text-[#172A3A]">
                                    {att.displayName}
                                  </span>
                                  <span className="text-[11px] text-slate-400 shrink-0">
                                    {(att.fileSize / 1024).toFixed(0)} KB
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveAttachment(idx, -1)}
                                    className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === attachments.length - 1}
                                    onClick={() => handleMoveAttachment(idx, 1)}
                                    className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAttachment(att)}
                                    className="p-1 text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 9. TANDA TANGAN & STEMPEL */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="signature"
                  step="9"
                  title="Tanda Tangan & Stempel"
                  subtitle={`Stempel: ${
                    draft.stampConfig.mode === 'NONE'
                      ? 'Tidak dipakai'
                      : draft.stampConfig.mode === 'EXISTING_OFFICE_STAMP'
                        ? 'Stempel Kantor'
                        : 'Stempel Khusus Laporan'
                  }`}
                />
                {openSections.signature && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Nama Penandatangan
                        </label>
                        <input
                          type="text"
                          value={draft.signatureConfig.notaryName}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              signatureConfig: { ...p.signatureConfig, notaryName: e.target.value },
                            }))
                          }
                          placeholder={bundle.profile.fullName || 'Nama Notaris'}
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Jabatan Penandatangan
                        </label>
                        <input
                          type="text"
                          value={draft.signatureConfig.notaryPosition}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              signatureConfig: {
                                ...p.signatureConfig,
                                notaryPosition: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Posisi Blok Tanda Tangan
                        </label>
                        <select
                          value={draft.signatureConfig.alignment}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              signatureConfig: {
                                ...p.signatureConfig,
                                alignment: e.target.value as 'left' | 'right' | 'center',
                              },
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        >
                          <option value="right">Kanan (Standar)</option>
                          <option value="center">Tengah</option>
                          <option value="left">Kiri</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Mode Stempel
                        </label>
                        <select
                          value={draft.stampConfig.mode}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              stampConfig: {
                                ...p.stampConfig,
                                mode: e.target.value as
                                  | 'NONE'
                                  | 'EXISTING_OFFICE_STAMP'
                                  | 'CUSTOM_REPORT_STAMP',
                              },
                            }))
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        >
                          <option value="NONE">Tanpa Stempel</option>
                          <option value="EXISTING_OFFICE_STAMP">
                            Gunakan Stempel Kantor {officeStampBin ? '(Tersedia)' : '(Belum diunggah)'}
                          </option>
                          <option value="CUSTOM_REPORT_STAMP">
                            Stempel Khusus Laporan {customStampBin ? '(Tersedia)' : '(Belum diunggah)'}
                          </option>
                        </select>
                      </div>
                    </div>

                    {draft.stampConfig.mode !== 'NONE' && (
                      <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div>
                          <label className="block text-[11px] text-slate-600 mb-1">
                            Opasitas Stempel: {Math.round(draft.stampConfig.opacity * 100)}%
                          </label>
                          <input
                            type="range"
                            min={20}
                            max={100}
                            value={Math.round(draft.stampConfig.opacity * 100)}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                stampConfig: {
                                  ...p.stampConfig,
                                  opacity: Number(e.target.value) / 100,
                                },
                              }))
                            }
                            className="w-full accent-[#12695E]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-600 mb-1">
                            Lebar Stempel: {draft.stampConfig.widthPt} pt
                          </label>
                          <input
                            type="range"
                            min={80}
                            max={280}
                            step={5}
                            value={Math.max(80, Math.min(280, draft.stampConfig.widthPt))}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                stampConfig: { ...p.stampConfig, widthPt: Number(e.target.value) },
                              }))
                            }
                            className="w-full accent-[#12695E]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 10. RINGKASAN & VALIDASI */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <SectionHeader
                  id="validation"
                  step="10"
                  title="Ringkasan & Validasi Finalisasi"
                  subtitle={
                    validationErrors.length === 0
                      ? 'Siap difinalisasi'
                      : `${validationErrors.length} syarat belum terpenuhi`
                  }
                />
                {openSections.validation && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                    <label className="flex items-start gap-3 p-3 rounded-xl border border-[#12695E]/30 bg-[#E9F5F3]/50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.registerChecked}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, registerChecked: e.target.checked }))
                        }
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#12695E]"
                      />
                      <span className="text-xs text-[#172A3A] leading-relaxed">
                        Saya telah memeriksa kesesuaian jumlah Akta Notaril, Legalisasi, Waarmerking, dan Daftar Protes dengan <strong>buku register / repertorium kantor</strong>.
                      </span>
                    </label>

                    {validationErrors.length > 0 ? (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1">
                        {validationErrors.map((err, i) => (
                          <div key={i} className="text-xs text-amber-900 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{err}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-[#E6F6F0] text-[#0E6245] p-3 text-xs flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Semua validasi terpenuhi. Laporan siap difinalisasi.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* RIGHT COLUMN: STICKY FORMAL A4 PDF PREVIEW (Immune to Workspace Theme) */}
        <div
          className={`lg:col-span-6 lg:sticky lg:top-20 ${
            mobilePanel === 'form' ? 'hidden lg:block' : 'block'
          }`}
        >
          <PdfCanvasPreview
            pdfBytes={previewBytes}
            loading={previewLoading}
            error={previewError}
            onRetry={() => setPreviewNonce((n) => n + 1)}
            emptyMessage="Menyiapkan pratinjau surat A4..."
          />
        </div>
      </div>

      {/* MODAL: FINALIZE CONFIRMATION */}
      {confirmFinalizeOpen && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#172A3A]">Konfirmasi Finalisasi Laporan</h2>
              <button type="button" onClick={() => setConfirmFinalizeOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
                Setelah difinalisasi, <strong>nomor surat, angka kegiatan, teks surat, dan PDF resmi terkunci permanen</strong>. Koreksi di kemudian hari hanya dapat dilakukan dengan membuat <strong>Revisi Laporan</strong> baru.
              </div>
              <dl className="grid grid-cols-2 gap-2.5">
                <div>
                  <dt className="text-slate-500">Periode</dt>
                  <dd className="font-semibold text-[#172A3A]">
                    {getIndonesianMonthName(draft.reportMonth)} {draft.reportYear}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Nomor Surat</dt>
                  <dd className="font-semibold text-[#172A3A]">{draft.reportNumber}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500">Tujuan MPD</dt>
                  <dd className="font-semibold text-[#172A3A]">
                    {draft.recipientSnapshot.recipientName} {draft.recipientSnapshot.region}
                  </dd>
                </div>
              </dl>
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                {MONTHLY_ACTIVITY_CATEGORIES.map((c) => (
                  <div key={c.id} className="px-3 py-2 flex justify-between">
                    <span>{c.shortName}</span>
                    <strong className="tabular-nums">
                      {computedFinalCounts[c.countKey]} {c.defaultUnit}
                    </strong>
                  </div>
                ))}
                <div className="px-3 py-2 bg-slate-50 flex justify-between font-bold">
                  <span>Total Kegiatan</span>
                  <span className="tabular-nums">{computedTotal}</span>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={finalizing}
                onClick={() => setConfirmFinalizeOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={finalizing}
                onClick={handleConfirmFinalize}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-semibold disabled:opacity-50"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>{finalizing ? 'Memfinalisasi & Membuat PDF...' : 'Ya, Finalisasi Permanen'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: LIHAT SUMBER DATA */}
      {sourceModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#172A3A]">
                  Sumber Data Otomatis — {getIndonesianMonthName(draft.reportMonth)} {draft.reportYear}
                </h2>
                <p className="text-xs text-slate-500">
                  {liveCalc.includedActivities.length} kegiatan dihitung (dideduplikasi) ·{' '}
                  {liveCalc.excludedActivities.length} tidak dihitung
                </p>
              </div>
              <button type="button" onClick={() => setSourceModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div>
                <h3 className="font-semibold text-[#0E6245] mb-2">
                  Dihitung dalam Laporan ({liveCalc.includedActivities.length})
                </h3>
                {liveCalc.includedActivities.length === 0 ? (
                  <p className="text-slate-500">Tidak ada kegiatan terkonfirmasi pada periode ini.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {liveCalc.includedActivities.map((act) => (
                      <div key={act.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#172A3A]">
                            {CATEGORY_BY_ID[act.categoryId].shortName} ·{' '}
                            {formatIndonesianShortDate(act.activityDate)}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {act.clientReference || 'Tanpa klien'}
                            {act.registerNumber ? ` · Reg. ${act.registerNumber}` : ''}
                            {act.description ? ` · ${act.description}` : ''}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[#E6F6F0] text-[#0E6245] font-bold shrink-0 tabular-nums">
                          {act.quantity}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {liveCalc.excludedActivities.length > 0 && (
                <div>
                  <h3 className="font-semibold text-amber-800 mb-2">
                    Dikecualikan ({liveCalc.excludedActivities.length})
                  </h3>
                  <div className="divide-y divide-slate-100 rounded-xl border border-amber-200 bg-amber-50/40">
                    {liveCalc.excludedActivities.map((ex) => (
                      <div key={ex.activity.id} className="px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-[#172A3A]">
                            {CATEGORY_BY_ID[ex.activity.categoryId].shortName} ({ex.activity.quantity}) ·{' '}
                            {formatIndonesianShortDate(ex.activity.activityDate)}
                          </div>
                          <div className="text-[11px] text-amber-800">{ex.reason}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SAVE / UPDATE TEMPLATE */}
      {saveTemplateModal && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTemplateModalSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#172A3A]">
                {saveTemplateModal === 'NEW' ? 'Simpan sebagai Template Baru' : 'Perbarui Template Aktif'}
              </h2>
              <button type="button" onClick={() => setSaveTemplateModal(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Template *</label>
                <input
                  type="text"
                  required
                  value={tplNameInput}
                  onChange={(e) => setTplNameInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Deskripsi (Opsional)</label>
                <textarea
                  rows={2}
                  value={tplDescInput}
                  onChange={(e) => setTplDescInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Hanya kop surat, tata letak, redaksi, dan format nihil yang disimpan. Data angka kegiatan, periode, dan nomor surat tidak ikut disimpan ke template.
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveTemplateModal(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-semibold"
              >
                Simpan Template
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD RECIPIENT */}
      {newRecipientModal && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveNewRecipient}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#172A3A]">Tambah Penerima Laporan (MPD)</h2>
              <button type="button" onClick={() => setNewRecipientModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Tujuan *</label>
                <input
                  type="text"
                  required
                  value={newRecForm.recipientName}
                  onChange={(e) => setNewRecForm((f) => ({ ...f, recipientName: e.target.value }))}
                  placeholder="cth: Ketua Majelis Pengawas Daerah Notaris"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Instansi</label>
                  <input
                    type="text"
                    value={newRecForm.institution}
                    onChange={(e) => setNewRecForm((f) => ({ ...f, institution: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Wilayah Kab/Kota</label>
                  <input
                    type="text"
                    value={newRecForm.region}
                    onChange={(e) => setNewRecForm((f) => ({ ...f, region: e.target.value }))}
                    placeholder="cth: Kota Bandung"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Alamat Lengkap</label>
                <textarea
                  rows={2}
                  value={newRecForm.address}
                  onChange={(e) => setNewRecForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewRecipientModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-semibold"
              >
                Simpan Penerima
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: CREATE REVISION */}
      {revisionModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateRevision}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#172A3A]">Buat Revisi Laporan Bulanan</h2>
              <button type="button" onClick={() => setRevisionModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Laporan FINAL sebelumnya tetap tersimpan utuh di arsip. Sistem akan membuat draft revisi baru (#
                {(draft.revisionNumber || 0) + 1}) yang dapat Anda ubah dan finalisasi ulang.
              </p>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Alasan Revisi *</label>
                <textarea
                  rows={3}
                  required
                  value={revisionReasonInput}
                  onChange={(e) => setRevisionReasonInput(e.target.value)}
                  placeholder="cth: Koreksi 1 akta tambahan yang baru selesai diregister..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevisionModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creatingRevision}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {creatingRevision ? 'Membuat Draft Revisi...' : 'Buat Draft Revisi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONFIRM: PERIOD CHANGE */}
      {periodConfirm && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#172A3A]">Ubah Periode Laporan?</h3>
            <p className="text-slate-600">
              Anda memiliki angka manual atau penyesuaian Hybrid. Apakah ingin mereset angka manual saat berpindah ke{' '}
              <strong>
                {getIndonesianMonthName(periodConfirm.month)} {periodConfirm.year}
              </strong>
              ?
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPeriodConfirm(null)}
                className="px-3 py-1.5 rounded-xl border border-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => applyPeriodChange(periodConfirm.month, periodConfirm.year, false)}
                className="px-3 py-1.5 rounded-xl border border-[#12695E] text-[#12695E] font-medium"
              >
                Pertahankan Manual
              </button>
              <button
                type="button"
                onClick={() => applyPeriodChange(periodConfirm.month, periodConfirm.year, true)}
                className="px-3 py-1.5 rounded-xl bg-[#12695E] text-white font-semibold"
              >
                Reset & Hitung Ulang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM: SWITCH TO AUTOMATIC MODE */}
      {modeConfirm && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#172A3A]">Beralih ke Mode Otomatis?</h3>
            <p className="text-slate-600">
              Pada mode Otomatis, angka laporan hanya menggunakan data kegiatan terkonfirmasi sistem (penyesuaian Hybrid/Manual tidak digunakan di PDF). Lanjutkan?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModeConfirm(null)}
                className="px-3 py-1.5 rounded-xl border border-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => applyEntryModeChange(modeConfirm)}
                className="px-3.5 py-1.5 rounded-xl bg-[#12695E] text-white font-semibold"
              >
                Ya, Gunakan Otomatis
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
