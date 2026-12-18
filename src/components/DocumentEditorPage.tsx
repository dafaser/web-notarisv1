import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useAppearance } from '../contexts/AppearanceContext';
import { api, ApiClientError } from '../lib/api';
import { getContextualCopy } from '../shared/appearanceRegistry';
import {
  calculateItemsTotal,
  formatIndonesianLongDate,
  formatIndonesianTerbilang,
  formatRupiah,
  formatRupiahInputDigits,
  getDocumentLabels,
  getJakartaTodayIso,
  parseRupiahInteger,
  sanitizePdfFilename,
  validateFinalDocumentPayload,
} from '../shared/domain';
import {
  calculateInvoiceAdjustments,
  createEmptyInvoiceAdjustments,
  formatIndonesianRate,
  hasActiveAdjustments,
  hasEffectiveAdjustments,
  sanitizePdfAdjustmentDisplay,
} from '../shared/invoiceAdjustmentDomain';
import type {
  CapitalCostItem,
  CostStatus,
  CostTemplate,
  DocumentLineItem,
  DocumentPayload,
  DocumentType,
  ExpenseCategory,
  InvoiceAdjustments,
  InvoiceAdjustmentSettings,
  InvoiceChargeTemplate,
  InvoiceFinancial,
  NotaryDocument,
  SettingsBundle,
  WorkInvoicePrefillPayload,
} from '../shared/types';
import {
  CapitalCostEditorSection,
  rowsFromCapitalCostItems,
  type EditableCostRow,
} from './CapitalCostEditorSection';
import {
  InvoiceAdjustmentsSection,
  InvoiceBillingSummaryBox,
} from './invoice-adjustments/InvoiceAdjustmentsSection';
import { PdfCanvasPreview } from './PdfCanvasPreview';
import { RecipientCombobox } from './RecipientCombobox';
import {
  InvoiceMonthlyActivitySection,
  type InvoiceMonthlyActivityHandle,
} from './monthly-report/InvoiceMonthlyActivitySection';

import type { InvoiceKwitansiTab } from '../shared/invoiceKwitansiDomain';

interface DocumentEditorPageProps {
  documentId: string | null;
  initialDocType?: DocumentType;
  defaultOpenMonthlySection?: boolean;
  workPrefill?: WorkInvoicePrefillPayload | null;
  onDocumentSavedForWork?: (workId: string, doc: NotaryDocument) => Promise<void> | void;
  onBackToDashboard: (targetTab?: InvoiceKwitansiTab) => void;
  onGoToSettings: () => void;
}

export function DocumentEditorPage({
  documentId,
  initialDocType = 'INVOICE',
  defaultOpenMonthlySection = false,
  workPrefill,
  onDocumentSavedForWork,
  onBackToDashboard,
  onGoToSettings,
}: DocumentEditorPageProps) {
  const { activeConfig, triggerCelebration } = useAppearance();
  const [settings, setSettings] = useState<SettingsBundle | null>(null);
  const [loadedDoc, setLoadedDoc] = useState<NotaryDocument | null>(null);
  const [initLoading, setInitLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  // Editable form state
  const [docId, setDocId] = useState<string | undefined>(documentId ?? undefined);
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [type, setType] = useState<DocumentType>(initialDocType);
  const [letterNumber, setLetterNumber] = useState('');
  const [clientName, setClientName] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [city, setCity] = useState('Jakarta');
  const [documentDate, setDocumentDate] = useState(getJakartaTodayIso());
  const [items, setItems] = useState<DocumentLineItem[]>([{ description: '', amount: 0 }]);
  const [terbilang, setTerbilang] = useState('');
  const [terbilangAutoSync, setTerbilangAutoSync] = useState(true);
  const [subject, setSubject] = useState('');
  const [selectedBankIds, setSelectedBankIds] = useState<string[]>([]);
  const [includeStamp, setIncludeStamp] = useState(false);

  // Invoice Adjustments (INVOICE ONLY — never applied to Kwitansi)
  const [invoiceAdjSettings, setInvoiceAdjSettings] = useState<InvoiceAdjustmentSettings | null>(
    null,
  );
  const [chargeTemplates, setChargeTemplates] = useState<InvoiceChargeTemplate[]>([]);
  const [adjustments, setAdjustments] = useState<InvoiceAdjustments>(() =>
    createEmptyInvoiceAdjustments(),
  );

  // Internal Capital Costs (INVOICE ONLY — never sent to PDF)
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [costTemplates, setCostTemplates] = useState<CostTemplate[]>([]);
  const [loadedFinancial, setLoadedFinancial] = useState<InvoiceFinancial | null>(null);
  const [costRows, setCostRows] = useState<EditableCostRow[]>([]);
  const [costStatus, setCostStatus] = useState<CostStatus>('BELUM_DICATAT');
  const [internalNote, setInternalNote] = useState('');
  const [savingPostFinalCosts, setSavingPostFinalCosts] = useState(false);
  const [postFinalCostNotice, setPostFinalCostNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Mobile toggle between form and live A4 preview
  const [mobilePanel, setMobilePanel] = useState<'form' | 'preview'>('form');

  // Preview PDF bytes (server-generated for Draft/New, stored binary for Final)
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const monthlyActivityRef = useRef<InvoiceMonthlyActivityHandle | null>(null);

  // Action states
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [versionConflict, setVersionConflict] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Finalize modal
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);

  // Finalized PDF download state
  const [downloadingFinal, setDownloadingFinal] = useState(false);
  const [downloadFinalError, setDownloadFinalError] = useState<string | null>(null);

  // Edit & Delete inside Lihat (Final document view)
  const [isEditingFinal, setIsEditingFinal] = useState(false);
  const [savingFinalEdit, setSavingFinalEdit] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState(false);
  const [deleteDocError, setDeleteDocError] = useState<string | null>(null);

  const isFinal = loadedDoc?.status === 'FINAL';
  const labels = getDocumentLabels(type);
  const itemsSubtotal = useMemo(() => calculateItemsTotal(items), [items]);
  const computedAdjustments = useMemo(
    () => (type === 'INVOICE' ? calculateInvoiceAdjustments(itemsSubtotal, adjustments) : null),
    [type, itemsSubtotal, adjustments],
  );
  const totalAmount =
    type === 'INVOICE' && computedAdjustments
      ? computedAdjustments.summary.grandTotal
      : itemsSubtotal;
  const effectivePdfDisplay = useMemo(
    () =>
      isEditingFinal && loadedDoc?.frozenSnapshot?.pdfAdjustmentDisplay
        ? sanitizePdfAdjustmentDisplay(loadedDoc.frozenSnapshot.pdfAdjustmentDisplay)
        : invoiceAdjSettings?.pdfDisplay ?? null,
    [isEditingFinal, loadedDoc, invoiceAdjSettings],
  );
  const activeBanks = useMemo(
    () => (settings?.bankAccounts ?? []).filter((b) => b.isActive),
    [settings],
  );

  const loadInitialData = useCallback(async () => {
    setInitLoading(true);
    setInitError(null);
    setVersionConflict(false);
    setDraftNotice(null);
    setFieldErrors({});
    setFinalizeError(null);
    setIsEditingFinal(false);
    setDeleteModalOpen(false);
    setDeleteDocError(null);
    try {
      const [settingsBundle, docRes, finDefaults, finRes, invoiceSettingsBundle] = await Promise.all([
        api.getSettings(),
        documentId ? api.getDocument(documentId) : Promise.resolve(null),
        api.ensureFinancialDefaults(),
        documentId ? api.getInvoiceFinancial(documentId) : Promise.resolve(null),
        api.getInvoiceSettingsBundle().catch(() => null),
      ]);
      setSettings(settingsBundle);
      setExpenseCategories(finDefaults.categories);
      setCostTemplates(finDefaults.costTemplates);
      setLoadedFinancial(finRes);
      if (invoiceSettingsBundle) {
        setInvoiceAdjSettings(invoiceSettingsBundle.settings);
        setChargeTemplates(invoiceSettingsBundle.templates);
      }

      if (docRes?.document) {
        const doc = docRes.document;
        setLoadedDoc(doc);
        setDocId(doc.id);
        setVersion(doc.version);
        setType(doc.type);
        setLetterNumber(doc.letterNumber);
        setClientName(doc.clientName);
        setRecipientName(doc.recipientName);
        setCity(doc.city || settingsBundle.profile.city || 'Jakarta');
        setDocumentDate(doc.documentDate || getJakartaTodayIso());
        const loadedItems = doc.items.length > 0 ? doc.items : [{ description: '', amount: 0 }];
        const loadedSubtotal = calculateItemsTotal(loadedItems);
        const loadedAdj =
          doc.type === 'INVOICE' && doc.invoiceAdjustments
            ? calculateInvoiceAdjustments(loadedSubtotal, doc.invoiceAdjustments)
            : createEmptyInvoiceAdjustments();
        setAdjustments(loadedAdj);
        const loadedGrandTotal =
          doc.type === 'INVOICE' && doc.invoiceAdjustments
            ? loadedAdj.summary.grandTotal
            : loadedSubtotal;
        const expectedAutoTerbilang = formatIndonesianTerbilang(loadedGrandTotal);
        const trimmedTerbilang = doc.terbilang.trim();
        setItems(loadedItems);
        setTerbilang(trimmedTerbilang ? doc.terbilang : expectedAutoTerbilang);
        setTerbilangAutoSync(!trimmedTerbilang || trimmedTerbilang === expectedAutoTerbilang);
        setSubject(doc.subject);
        setSelectedBankIds(doc.selectedBankIds || []);
        setIncludeStamp(doc.includeStamp);
        if (finRes) {
          setCostRows(rowsFromCapitalCostItems(finRes.costItems));
          setCostStatus(finRes.costStatus);
          setInternalNote(finRes.internalNote);
        } else {
          setCostRows([]);
          setCostStatus('BELUM_DICATAT');
          setInternalNote('');
        }
      } else if (workPrefill) {
        setLoadedDoc(null);
        setDocId(undefined);
        setVersion(undefined);
        setType(workPrefill.type);
        setLetterNumber('');
        setClientName(workPrefill.clientName);
        setRecipientName(settingsBundle.profile.fullName || '');
        setCity(settingsBundle.profile.city || 'Jakarta');
        setDocumentDate(getJakartaTodayIso());
        const initialItems =
          workPrefill.lineItems.length > 0
            ? workPrefill.lineItems.map((it) => ({ ...it }))
            : [{ description: workPrefill.workName, amount: 0 }];
        const initialSub = calculateItemsTotal(initialItems);
        const initialAdj = createEmptyInvoiceAdjustments(
          workPrefill.type === 'INVOICE' ? invoiceSettingsBundle?.settings : null,
        );
        const initialComputed =
          workPrefill.type === 'INVOICE'
            ? calculateInvoiceAdjustments(initialSub, initialAdj)
            : null;
        setAdjustments(initialComputed || initialAdj);
        setItems(initialItems);
        setTerbilang(
          formatIndonesianTerbilang(
            initialComputed ? initialComputed.summary.grandTotal : initialSub,
          ),
        );
        setTerbilangAutoSync(true);
        setSubject(workPrefill.subject);
        const defaultBankIds = settingsBundle.bankAccounts
          .filter((b) => b.isActive && b.isDefault)
          .map((b) => b.id);
        setSelectedBankIds(defaultBankIds);
        setIncludeStamp(Boolean(settingsBundle.stamp));
        const prefillCosts = workPrefill.type === 'INVOICE' ? workPrefill.estimatedCostItems : [];
        setCostRows(rowsFromCapitalCostItems(prefillCosts));
        setCostStatus(prefillCosts.length > 0 ? 'SEBAGIAN_DICATAT' : 'BELUM_DICATAT');
        setInternalNote(
          workPrefill.type === 'INVOICE'
            ? `Dibuat dari Pekerjaan ${workPrefill.workNumber} — ${workPrefill.workName}`
            : '',
        );
      } else {
        setLoadedDoc(null);
        setDocId(undefined);
        setVersion(undefined);
        setType(initialDocType);
        setLetterNumber('');
        setClientName('');
        setRecipientName(settingsBundle.profile.fullName || '');
        setCity(settingsBundle.profile.city || 'Jakarta');
        setDocumentDate(getJakartaTodayIso());
        setItems([{ description: '', amount: 0 }]);
        setAdjustments(
          createEmptyInvoiceAdjustments(
            initialDocType === 'INVOICE' ? invoiceSettingsBundle?.settings : null,
          ),
        );
        setTerbilang('');
        setTerbilangAutoSync(true);
        setSubject('');
        const defaultBankIds = settingsBundle.bankAccounts
          .filter((b) => b.isActive && b.isDefault)
          .map((b) => b.id);
        setSelectedBankIds(defaultBankIds);
        setIncludeStamp(Boolean(settingsBundle.stamp));
        setCostRows([]);
        setCostStatus('BELUM_DICATAT');
        setInternalNote('');
      }
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'Gagal memuat data formulir dokumen.');
    } finally {
      setInitLoading(false);
    }
  }, [documentId, workPrefill, initialDocType]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    if (initLoading || (isFinal && !isEditingFinal) || !terbilangAutoSync) return;
    const autoValue = formatIndonesianTerbilang(totalAmount);
    setTerbilang(autoValue);
    if (autoValue) {
      setFieldErrors((prev) => {
        if (!prev.terbilang) return prev;
        const next = { ...prev };
        delete next.terbilang;
        return next;
      });
    }
  }, [initLoading, isFinal, isEditingFinal, terbilangAutoSync, totalAmount]);

  const currentPayload = useMemo<DocumentPayload>(
    () => ({
      id: docId,
      expectedVersion: version,
      type,
      letterNumber,
      clientName,
      recipientName,
      city,
      documentDate,
      items,
      terbilang,
      subject,
      selectedBankIds,
      includeStamp,
      invoiceAdjustments:
        type === 'INVOICE' && computedAdjustments && hasActiveAdjustments(computedAdjustments)
          ? computedAdjustments
          : null,
      pdfAdjustmentDisplay: type === 'INVOICE' ? effectivePdfDisplay : null,
    }),
    [
      docId,
      version,
      type,
      letterNumber,
      clientName,
      recipientName,
      city,
      documentDate,
      items,
      terbilang,
      subject,
      selectedBankIds,
      includeStamp,
      computedAdjustments,
      effectivePdfDisplay,
    ],
  );

  // Debounced live server preview for New / Draft documents, or direct stored PDF load for Final documents
  const previewPayloadRef = useRef(currentPayload);
  previewPayloadRef.current = currentPayload;

  useEffect(() => {
    if (initLoading || initError || !settings) return;

    const controller = new AbortController();

    if (isFinal && loadedDoc && !isEditingFinal) {
      setPreviewLoading(true);
      setPreviewError(null);
      api
        .fetchFinalPdfBytes(loadedDoc.id, controller.signal)
        .then((bytes) => {
          setPreviewBytes(bytes);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setPreviewError(
            err instanceof Error ? err.message : 'Gagal memuat PDF final tersimpan.',
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setPreviewLoading(false);
        });

      return () => controller.abort();
    }

    const timer = setTimeout(() => {
      setPreviewLoading(true);
      setPreviewError(null);
      api
        .fetchPreviewPdfBytes(previewPayloadRef.current, controller.signal)
        .then((bytes) => {
          setPreviewBytes(bytes);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setPreviewError(
            err instanceof Error ? err.message : 'Gagal memperbarui pratinjau PDF dari server.',
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setPreviewLoading(false);
        });
    }, 380);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    initLoading,
    initError,
    settings,
    isFinal,
    isEditingFinal,
    loadedDoc,
    type,
    letterNumber,
    clientName,
    recipientName,
    city,
    documentDate,
    items,
    terbilang,
    subject,
    selectedBankIds,
    includeStamp,
    computedAdjustments,
    effectivePdfDisplay,
    previewNonce,
  ]);

  const handleAddRecipientFromForm = async (name: string) => {
    const res = await api.addRecipient(name);
    setSettings((prev) => {
      if (!prev) return prev;
      const next = [...prev.recipients, res.recipient].sort((a, b) =>
        a.name.localeCompare(b.name, 'id'),
      );
      return { ...prev, recipients: next };
    });
  };

  const handleAddItemRow = () => {
    setItems((prev) => [...prev, { description: '', amount: 0 }]);
  };

  const handleRemoveItemRow = (index: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleItemDescChange = (index: number, description: string) => {
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, description } : row)));
  };

  const handleItemAmountChange = (index: number, rawInput: string) => {
    const digitsOnly = rawInput.replace(/[^\d]/g, '');
    const parsed = parseRupiahInteger(digitsOnly);
    if (parsed === null) return;
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, amount: parsed } : row)));
  };

  const handleCopySubjectFromFirstItem = () => {
    const firstDesc = items[0]?.description?.trim() || '';
    if (firstDesc) {
      setSubject(firstDesc);
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.subject;
        return next;
      });
    }
  };

  const toggleBankSelection = (bankId: string) => {
    setSelectedBankIds((prev) =>
      prev.includes(bankId) ? prev.filter((id) => id !== bankId) : [...prev, bankId],
    );
  };

  const resolveCostItemsBeforeSave = useCallback(async (): Promise<CapitalCostItem[]> => {
    if (type !== 'INVOICE') return [];
    const resolved: CapitalCostItem[] = [];
    const updatedRows: EditableCostRow[] = [...costRows];

    for (let i = 0; i < updatedRows.length; i++) {
      const row = updatedRows[i];
      let finalCatId = row.categoryId;
      let finalCatName = row.categoryName;

      if (row.categoryId === '__OTHER__') {
        const customLabel = row.customName.trim() || 'Lainnya';
        if (row.saveAsNewCategory && customLabel && customLabel !== 'Lainnya') {
          const created = await api.createExpenseCategory({
            scope: 'MODAL',
            name: customLabel,
          });
          finalCatId = created.id;
          finalCatName = created.name;
          setExpenseCategories((prev) =>
            prev.some((c) => c.id === created.id) ? prev : [...prev, created],
          );
          updatedRows[i] = {
            ...row,
            categoryId: created.id,
            categoryName: created.name,
            customName: '',
            saveAsNewCategory: false,
          };
        } else {
          finalCatId = 'cat_modal_other';
          finalCatName = customLabel;
        }
      }

      resolved.push({
        id: row.id,
        categoryId: finalCatId,
        categoryName: finalCatName,
        amount: Number.isSafeInteger(row.amount) && row.amount >= 0 ? row.amount : 0,
        note: row.note.trim(),
      });
    }

    setCostRows(updatedRows);
    return resolved;
  }, [costRows, type]);

  const handleSaveDraft = async () => {
    if (savingDraft || finalizing || isFinal) return;
    setSavingDraft(true);
    setDraftNotice(null);
    setVersionConflict(false);
    try {
      const resolvedCosts = await resolveCostItemsBeforeSave();
      const payloadToSave: DocumentPayload =
        type === 'INVOICE'
          ? {
              ...currentPayload,
              internalCostItems: resolvedCosts,
              internalCostStatus: costStatus,
              internalNote,
            }
          : currentPayload;
      const res = await api.saveDraft(payloadToSave);
      setLoadedDoc(res.document);
      setDocId(res.document.id);
      setVersion(res.document.version);
      if (res.document.type === 'INVOICE' && monthlyActivityRef.current) {
        try {
          await monthlyActivityRef.current.saveForInvoice(res.document.id, res.document.clientName);
        } catch {
          // Non-blocking: draft invoice is already safely saved
        }
      }
      if (workPrefill?.workId && onDocumentSavedForWork) {
        await onDocumentSavedForWork(workPrefill.workId, res.document);
      }
      setDraftNotice({
        type: 'ok',
        text: `Draft tersimpan (Versi ${res.document.version}). Anda dapat melanjutkan kembali kapan saja.`,
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'VERSION_CONFLICT') {
          setVersionConflict(true);
        }
        setDraftNotice({ type: 'err', text: err.message });
      } else {
        setDraftNotice({ type: 'err', text: 'Gagal menyimpan draft dokumen.' });
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const handleOpenFinalizeConfirm = () => {
    if (finalizing || isFinal || !settings) return;
    setDraftNotice(null);
    setFinalizeError(null);

    const activeIds = new Set(activeBanks.map((b) => b.id));
    const errors = validateFinalDocumentPayload(
      currentPayload,
      settings.profile.fullName,
      activeIds,
    );
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0];
      setDraftNotice({ type: 'err', text: firstError });
      return;
    }

    setConfirmModalOpen(true);
  };

  const handleConfirmFinalize = async () => {
    if (finalizing || isFinal) return;
    setFinalizing(true);
    setFinalizeError(null);
    setFieldErrors({});
    try {
      const resolvedCosts = await resolveCostItemsBeforeSave();
      const payloadToFinalize: DocumentPayload =
        type === 'INVOICE'
          ? {
              ...currentPayload,
              internalCostItems: resolvedCosts,
              internalCostStatus: costStatus,
              internalNote,
            }
          : currentPayload;
      const res = await api.finalizeDocument(payloadToFinalize);
      setLoadedDoc(res.document);
      setDocId(res.document.id);
      setVersion(res.document.version);
      setConfirmModalOpen(false);
      if (res.document.type === 'INVOICE') {
        const fin = await api.getInvoiceFinancial(res.document.id);
        setLoadedFinancial(fin);
        if (monthlyActivityRef.current) {
          try {
            await monthlyActivityRef.current.saveForInvoice(
              res.document.id,
              res.document.clientName,
            );
          } catch {
            // Non-blocking: finalized invoice & PDF are already safely persisted
          }
        }
      }
      if (workPrefill?.workId && onDocumentSavedForWork) {
        await onDocumentSavedForWork(workPrefill.workId, res.document);
      }
      const successCopy = getContextualCopy(activeConfig.themeId, 'success_invoice');
      setDraftNotice({
        type: 'ok',
        text: 'Dokumen berhasil difinalisasi dan PDF resmi telah tersimpan secara permanen.',
      });
      triggerCelebration({
        title: res.document.type === 'INVOICE' ? successCopy.title : 'Kwitansi berhasil difinalisasi!',
        subtitle: `${res.document.letterNumber} · ${res.document.clientName}`,
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFinalizeError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
        if (err.code === 'VERSION_CONFLICT') setVersionConflict(true);
      } else {
        setFinalizeError(
          'Gagal memfinalisasi dokumen. Data draft Anda tetap aman dan Anda dapat mencoba lagi.',
        );
      }
    } finally {
      setFinalizing(false);
    }
  };

  const handleSavePostFinalCosts = async () => {
    if (!loadedDoc || loadedDoc.type !== 'INVOICE' || savingPostFinalCosts) return;
    setSavingPostFinalCosts(true);
    setPostFinalCostNotice(null);
    try {
      const resolvedCosts = await resolveCostItemsBeforeSave();
      const res = await api.saveInvoiceCosts({
        invoiceId: loadedDoc.id,
        costItems: resolvedCosts,
        costStatus,
        internalNote,
        expectedVersion: loadedFinancial?.version,
      });
      setLoadedFinancial(res.financial);
      setCostRows(rowsFromCapitalCostItems(res.financial.costItems));
      setCostStatus(res.financial.costStatus);
      setInternalNote(res.financial.internalNote);
      setPostFinalCostNotice({
        type: 'ok',
        text: 'Rincian biaya modal internal berhasil disimpan tanpa mengubah PDF final.',
      });
    } catch (err) {
      setPostFinalCostNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui biaya modal internal.',
      });
    } finally {
      setSavingPostFinalCosts(false);
    }
  };

  const handleDownloadFinalPdf = async () => {
    if (!loadedDoc || loadedDoc.status !== 'FINAL' || downloadingFinal) return;
    setDownloadingFinal(true);
    setDownloadFinalError(null);
    try {
      const filename = sanitizePdfFilename(loadedDoc.type, loadedDoc.letterNumber);
      await api.downloadFinalPdf(loadedDoc.id, filename);
    } catch (err) {
      setDownloadFinalError(
        err instanceof Error ? err.message : 'Gagal mengunduh PDF final.',
      );
    } finally {
      setDownloadingFinal(false);
    }
  };

  const syncFormFromLoadedDoc = useCallback(
    (doc: NotaryDocument, fin: InvoiceFinancial | null) => {
      const loadedItems = doc.items.length > 0 ? doc.items : [{ description: '', amount: 0 }];
      const loadedSub = calculateItemsTotal(loadedItems);
      const loadedAdj =
        doc.type === 'INVOICE' && doc.invoiceAdjustments
          ? calculateInvoiceAdjustments(loadedSub, doc.invoiceAdjustments)
          : createEmptyInvoiceAdjustments();
      const loadedGrand =
        doc.type === 'INVOICE' && doc.invoiceAdjustments ? loadedAdj.summary.grandTotal : loadedSub;
      const expectedAuto = formatIndonesianTerbilang(loadedGrand);
      const trimmedTerbilang = doc.terbilang.trim();
      setVersion(doc.version);
      setType(doc.type);
      setLetterNumber(doc.letterNumber);
      setClientName(doc.clientName);
      setRecipientName(doc.recipientName);
      setCity(doc.city || settings?.profile.city || 'Jakarta');
      setDocumentDate(doc.documentDate || getJakartaTodayIso());
      setItems(loadedItems);
      setAdjustments(loadedAdj);
      setTerbilang(trimmedTerbilang ? doc.terbilang : expectedAuto);
      setTerbilangAutoSync(!trimmedTerbilang || trimmedTerbilang === expectedAuto);
      setSubject(doc.subject);
      setSelectedBankIds(doc.selectedBankIds || []);
      setIncludeStamp(doc.includeStamp);
      if (fin) {
        setCostRows(rowsFromCapitalCostItems(fin.costItems));
        setCostStatus(fin.costStatus);
        setInternalNote(fin.internalNote);
      } else {
        setCostRows([]);
        setCostStatus('BELUM_DICATAT');
        setInternalNote('');
      }
    },
    [settings],
  );

  const handleStartEditFinal = () => {
    if (!loadedDoc || loadedDoc.status !== 'FINAL') return;
    syncFormFromLoadedDoc(loadedDoc, loadedFinancial);
    setFieldErrors({});
    setDraftNotice(null);
    setVersionConflict(false);
    setMobilePanel('form');
    setIsEditingFinal(true);
  };

  const handleCancelEditFinal = () => {
    if (savingFinalEdit) return;
    if (loadedDoc) {
      syncFormFromLoadedDoc(loadedDoc, loadedFinancial);
    }
    setFieldErrors({});
    setDraftNotice(null);
    setVersionConflict(false);
    setIsEditingFinal(false);
  };

  const handleSaveFinalChanges = async () => {
    if (!loadedDoc || loadedDoc.status !== 'FINAL' || savingFinalEdit || !settings) return;
    setDraftNotice(null);
    setVersionConflict(false);

    const activeIds = new Set(activeBanks.map((b) => b.id));
    const errors = validateFinalDocumentPayload(
      currentPayload,
      settings.profile.fullName,
      activeIds,
    );
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0];
      setDraftNotice({ type: 'err', text: firstError });
      return;
    }

    setSavingFinalEdit(true);
    try {
      const resolvedCosts = await resolveCostItemsBeforeSave();
      const payloadToUpdate: DocumentPayload =
        type === 'INVOICE'
          ? {
              ...currentPayload,
              internalCostItems: resolvedCosts,
              internalCostStatus: costStatus,
              internalNote,
            }
          : currentPayload;

      const res = await api.updateFinalDocument(payloadToUpdate);
      setLoadedDoc(res.document);
      setDocId(res.document.id);
      setVersion(res.document.version);
      if (res.document.type === 'INVOICE') {
        const fin = await api.getInvoiceFinancial(res.document.id);
        setLoadedFinancial(fin);
        if (fin) {
          setCostRows(rowsFromCapitalCostItems(fin.costItems));
          setCostStatus(fin.costStatus);
          setInternalNote(fin.internalNote);
        }
      } else {
        setLoadedFinancial(null);
        setCostRows([]);
        setCostStatus('BELUM_DICATAT');
        setInternalNote('');
      }
      setIsEditingFinal(false);
      setPreviewNonce((n) => n + 1);
      setDraftNotice({
        type: 'ok',
        text: 'Perubahan dokumen berhasil disimpan dan PDF resmi telah diperbarui.',
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
        if (err.code === 'VERSION_CONFLICT') setVersionConflict(true);
        setDraftNotice({ type: 'err', text: err.message });
      } else {
        setDraftNotice({
          type: 'err',
          text: 'Gagal menyimpan perubahan dokumen. Silakan coba lagi.',
        });
      }
    } finally {
      setSavingFinalEdit(false);
    }
  };

  const handleConfirmDeleteDocument = async () => {
    const targetId = loadedDoc?.id || docId;
    if (!targetId || deletingDoc) return;
    setDeletingDoc(true);
    setDeleteDocError(null);
    try {
      const targetTab: InvoiceKwitansiTab =
        loadedDoc?.status === 'DRAFT'
          ? 'draft'
          : loadedDoc?.type === 'KWITANSI'
            ? 'kwitansi'
            : 'invoice';
      await api.deleteDocument(targetId);
      setDeleteModalOpen(false);
      onBackToDashboard(targetTab);
    } catch (err) {
      setDeleteDocError(
        err instanceof Error ? err.message : 'Gagal menghapus dokumen.',
      );
    } finally {
      setDeletingDoc(false);
    }
  };

  if (initLoading) {
    return (
      <div className="bg-white rounded-[18px] border border-slate-200 p-8 animate-pulse space-y-4">
        <div className="h-6 bg-slate-200 rounded w-56" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div className="h-10 bg-slate-100 rounded-xl" />
            <div className="h-10 bg-slate-100 rounded-xl" />
            <div className="h-28 bg-slate-100 rounded-xl" />
          </div>
          <div className="h-96 bg-slate-100 rounded-xl" />
        </div>
      </div>
    );
  }

  if (initError || !settings) {
    return (
      <div className="bg-white rounded-[18px] border border-red-200 p-6 space-y-4">
        <p className="text-sm text-[#991B1B]">{initError || 'Gagal memuat formulir.'}</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadInitialData}
            className="px-4 py-2 rounded-xl bg-[#172A3A] text-white text-xs font-medium"
          >
            Coba Lagi
          </button>
          <button
            type="button"
            onClick={() => onBackToDashboard('overview')}
            className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-medium text-[#172A3A]"
          >
            Kembali ke Invoice &amp; Kwitansi
          </button>
        </div>
      </div>
    );
  }

  // READ-ONLY FINAL DOCUMENT VIEW (with Edit, Delete, and Unduh PDF)
  if (isFinal && loadedDoc && !isEditingFinal) {
    const snap = loadedDoc.frozenSnapshot;
    const finalReturnTab: InvoiceKwitansiTab =
      loadedDoc.type === 'KWITANSI' ? 'kwitansi' : 'invoice';
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onBackToDashboard(finalReturnTab)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#172A3A]/70 hover:text-[#172A3A]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kembali ke Invoice &amp; Kwitansi</span>
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-[#172A3A]">
                {loadedDoc.type === 'INVOICE' ? 'Detail Invoice' : 'Detail Kwitansi'}{' '}
                {loadedDoc.letterNumber}
              </h1>
              <span className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#E6F6F0] text-[#0E6245]">
                Final
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleStartEditFinal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#172A3A] text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDeleteDocError(null);
                setDeleteModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-[#991B1B] text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Hapus</span>
            </button>

            <button
              type="button"
              disabled={downloadingFinal}
              onClick={handleDownloadFinalPdf}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{downloadingFinal ? 'Mengunduh PDF...' : 'Unduh PDF'}</span>
            </button>
          </div>
        </div>

        {draftNotice && (
          <div
            role="status"
            className="rounded-xl bg-[#E6F6F0] text-[#0E6245] px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
              <span>{draftNotice.text}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingFinal}
                onClick={handleDownloadFinalPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E6245] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unduh PDF</span>
              </button>
              <button
                type="button"
                onClick={() => onBackToDashboard(finalReturnTab)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#0E6245] border border-[#0E6245]/25 text-xs font-medium hover:bg-white/90"
              >
                <span>
                  Kembali ke {loadedDoc.type === 'INVOICE' ? 'Tab Invoice' : 'Tab Kwitansi'}
                </span>
              </button>
            </div>
          </div>
        )}

        {downloadFinalError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-red-200 text-[#991B1B] px-4 py-3 text-sm flex items-center gap-2"
          >
            <AlertCircle className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
            <span>{downloadFinalError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Frozen Metadata Summary */}
          <div className="lg:col-span-5 bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-5">
            <div className="flex items-start gap-2.5 bg-[#F3F6F9] rounded-xl p-3.5 text-xs text-[#172A3A]/80">
              <Lock className="w-4 h-4 text-[#12695E] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Dokumen berstatus Final dan PDF resmi tersimpan di Firestore. Klik <strong>Edit</strong> untuk mengubah isi lalu simpan perubahan, atau <strong>Hapus</strong> untuk menghapus dokumen ini.
              </span>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2.5">
                <dt className="text-[#172A3A]/65">Nomor Surat</dt>
                <dd className="font-medium text-[#172A3A] text-right">{loadedDoc.letterNumber}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2.5">
                <dt className="text-[#172A3A]/65">{labels.clientLabel}</dt>
                <dd className="font-medium text-[#172A3A] text-right">{loadedDoc.clientName}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2.5">
                <dt className="text-[#172A3A]/65">{labels.recipientLabel}</dt>
                <dd className="text-[#172A3A] text-right">{loadedDoc.recipientName}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2.5">
                <dt className="text-[#172A3A]/65">Tempat &amp; Tanggal</dt>
                <dd className="text-[#172A3A] text-right tabular-nums">
                  {loadedDoc.city}, {formatIndonesianLongDate(loadedDoc.documentDate)}
                </dd>
              </div>
              {loadedDoc.type === 'INVOICE' &&
                loadedDoc.invoiceAdjustments &&
                hasEffectiveAdjustments(loadedDoc.invoiceAdjustments) && (
                  <div className="space-y-1.5 border-b border-slate-100 pb-2.5 text-xs">
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#172A3A]/65">Subtotal Rincian Biaya</dt>
                      <dd className="text-[#172A3A] text-right tabular-nums">
                        {formatRupiah(loadedDoc.invoiceAdjustments.summary.subtotal)}
                      </dd>
                    </div>
                    {loadedDoc.invoiceAdjustments.summary.discountAmount > 0 && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-[#172A3A]/65">
                          Diskon
                          {loadedDoc.invoiceAdjustments.discount.type === 'PERCENTAGE' &&
                          loadedDoc.invoiceAdjustments.discount.percentage > 0
                            ? ` (${formatIndonesianRate(loadedDoc.invoiceAdjustments.discount.percentage, 2)}%)`
                            : ''}
                        </dt>
                        <dd className="text-[#991B1B] text-right tabular-nums">
                          −{formatRupiah(loadedDoc.invoiceAdjustments.summary.discountAmount)}
                        </dd>
                      </div>
                    )}
                    {loadedDoc.invoiceAdjustments.summary.additionalChargesTotal !== 0 && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-[#172A3A]/65">
                          {loadedDoc.invoiceAdjustments.summary.additionalChargesTotal < 0
                            ? 'Pengurang Lainnya'
                            : 'Biaya Tambahan / Lainnya'}
                        </dt>
                        <dd
                          className={`text-right tabular-nums ${
                            loadedDoc.invoiceAdjustments.summary.additionalChargesTotal < 0
                              ? 'text-[#991B1B]'
                              : 'text-[#172A3A]'
                          }`}
                        >
                          {loadedDoc.invoiceAdjustments.summary.additionalChargesTotal < 0
                            ? `−${formatRupiah(Math.abs(loadedDoc.invoiceAdjustments.summary.additionalChargesTotal))}`
                            : `+${formatRupiah(loadedDoc.invoiceAdjustments.summary.additionalChargesTotal)}`}
                        </dd>
                      </div>
                    )}
                    {loadedDoc.invoiceAdjustments.summary.grossUpAmount > 0 && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-[#172A3A]/65">
                          PPh 21 (Gross Up{' '}
                          {formatIndonesianRate(loadedDoc.invoiceAdjustments.pph21GrossUp.ratePercent, 2)}
                          %)
                        </dt>
                        <dd className="text-[#172A3A] text-right tabular-nums">
                          +{formatRupiah(loadedDoc.invoiceAdjustments.summary.grossUpAmount)}
                        </dd>
                      </div>
                    )}
                  </div>
                )}
              <div className="flex justify-between gap-4 border-b border-slate-100 pb-2.5">
                <dt className="text-[#172A3A]/65">Total</dt>
                <dd className="font-semibold text-[#172A3A] text-right tabular-nums">
                  {formatRupiah(loadedDoc.totalAmount)}
                </dd>
              </div>
              <div className="space-y-1 border-b border-slate-100 pb-2.5">
                <dt className="text-[#172A3A]/65">Terbilang</dt>
                <dd className="text-[#172A3A] italic">{loadedDoc.terbilang}</dd>
              </div>
              <div className="space-y-1 border-b border-slate-100 pb-2.5">
                <dt className="text-[#172A3A]/65">Perihal</dt>
                <dd className="text-[#172A3A]">{loadedDoc.subject}</dd>
              </div>
              {snap && snap.banks.length > 0 && (
                <div className="space-y-1.5 border-b border-slate-100 pb-2.5">
                  <dt className="text-[#172A3A]/65">Rekening Tercetak</dt>
                  <dd className="space-y-1">
                    {snap.banks.map((b) => (
                      <div key={b.id} className="text-xs text-[#172A3A]">
                        <span className="font-medium">{b.bankName}</span>{' '}
                        <span className="font-mono tabular-nums">{b.accountNumber}</span> — a.n.{' '}
                        {b.accountHolder}
                      </div>
                    ))}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4 text-xs text-[#172A3A]/60 pt-1">
                <dt>Ukuran PDF Tersimpan</dt>
                <dd className="tabular-nums">
                  {loadedDoc.pdfSizeBytes
                    ? `${Math.max(1, Math.round(loadedDoc.pdfSizeBytes / 1024))} KB (${loadedDoc.pdfChunkCount} potongan)`
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Stored PDF Viewer */}
          <div className="lg:col-span-7">
            <PdfCanvasPreview
              pdfBytes={previewBytes}
              loading={previewLoading}
              error={previewError}
              onRetry={() => setPreviewNonce((n) => n + 1)}
              emptyMessage="Memuat PDF final tersimpan..."
            />
          </div>
        </div>

        {/* Post-finalization Capital Cost Editor (INVOICE ONLY) */}
        {loadedDoc.type === 'INVOICE' && (
          <div className="space-y-3 pt-2">
            {postFinalCostNotice && (
              <div
                role={postFinalCostNotice.type === 'err' ? 'alert' : 'status'}
                className={`rounded-xl px-4 py-3 text-xs flex items-center gap-2 ${
                  postFinalCostNotice.type === 'ok'
                    ? 'bg-[#E6F6F0] text-[#0E6245]'
                    : 'bg-[#FEF2F2] border border-red-200 text-[#991B1B]'
                }`}
              >
                <span>{postFinalCostNotice.text}</span>
              </div>
            )}

            <CapitalCostEditorSection
              revenueAmount={loadedDoc.totalAmount}
              rows={costRows}
              costStatus={costStatus}
              internalNote={internalNote}
              categories={expenseCategories}
              templates={costTemplates}
              onChangeRows={setCostRows}
              onChangeCostStatus={setCostStatus}
              onChangeInternalNote={setInternalNote}
              defaultOpen={false}
            />

              <div className="flex justify-end">
              <button
                type="button"
                disabled={savingPostFinalCosts}
                onClick={handleSavePostFinalCosts}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>
                  {savingPostFinalCosts
                    ? 'Menyimpan Biaya Modal...'
                    : 'Simpan Perubahan Biaya Modal'}
                </span>
              </button>
            </div>

            <InvoiceMonthlyActivitySection
              invoiceId={loadedDoc.id}
              invoiceDate={loadedDoc.documentDate}
              clientName={loadedDoc.clientName}
              workId={workPrefill?.workId ?? null}
              isFinal
              defaultOpen={defaultOpenMonthlySection}
            />
          </div>
        )}

        {/* DELETE FINAL DOCUMENT CONFIRMATION MODAL */}
        {deleteModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-doc-dialog-title"
            className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <h2 id="delete-doc-dialog-title" className="text-base font-semibold text-[#172A3A]">
                  Hapus {loadedDoc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'}?
                </h2>
                <button
                  type="button"
                  disabled={deletingDoc}
                  aria-label="Tutup dialog hapus dokumen"
                  onClick={() => setDeleteModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="p-6 space-y-3">
                {deleteDocError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B] flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{deleteDocError}</span>
                  </div>
                )}

                <p className="text-sm text-[#172A3A]/85 leading-relaxed">
                  Anda akan menghapus dokumen{' '}
                  <strong>{loadedDoc.letterNumber || loadedDoc.clientName}</strong> beserta berkas PDF resminya.
                  {loadedDoc.type === 'INVOICE'
                    ? ' Data biaya modal, ringkasan omzet dasbor, dan catatan pembayaran untuk invoice ini juga akan ikut dihapus.'
                    : ''}
                </p>
                <p className="text-xs text-[#991B1B]">
                  Tindakan ini bersifat permanen dan tidak dapat dibatalkan.
                </p>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={deletingDoc}
                  onClick={() => setDeleteModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A] hover:bg-slate-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingDoc}
                  onClick={handleConfirmDeleteDocument}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#991B1B] hover:bg-red-900 text-white text-sm font-medium disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>{deletingDoc ? 'Menghapus...' : 'Ya, Hapus Permanen'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // CREATE NEW / EDIT DRAFT / EDIT FINAL VIEW
  const editorReturnTab: InvoiceKwitansiTab = docId ? 'draft' : 'overview';
  const dynamicEditorTitle = isEditingFinal
    ? type === 'INVOICE'
      ? 'Edit Final Invoice'
      : 'Edit Final Kwitansi'
    : docId
      ? type === 'INVOICE'
        ? 'Edit Draft Invoice'
        : 'Edit Draft Kwitansi'
      : type === 'INVOICE'
        ? 'Buat Invoice Baru'
        : 'Buat Kwitansi Baru';

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={isEditingFinal ? handleCancelEditFinal : () => onBackToDashboard(editorReturnTab)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#172A3A]/70 hover:text-[#172A3A]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {isEditingFinal ? 'Kembali ke Detail Dokumen' : 'Kembali ke Invoice & Kwitansi'}
            </span>
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#172A3A]">
              {dynamicEditorTitle}
            </h1>
            {isEditingFinal ? (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#E6F6F0] text-[#0E6245]">
                Final · v{version ?? 1}
              </span>
            ) : docId ? (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#FEF5E7] text-[#9A5B06]">
                Draft · v{version ?? 1}
              </span>
            ) : null}
          </div>
        </div>

        {/* Desktop Quick Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {isEditingFinal ? (
            <>
              <button
                type="button"
                disabled={savingFinalEdit}
                onClick={handleCancelEditFinal}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#172A3A] text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Batal</span>
              </button>

              <button
                type="button"
                disabled={savingFinalEdit}
                onClick={handleSaveFinalChanges}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{savingFinalEdit ? 'Menyimpan Perubahan...' : 'Simpan Perubahan'}</span>
              </button>
            </>
          ) : (
            <>
              {docId && (
                <button
                  type="button"
                  disabled={savingDraft || finalizing}
                  onClick={() => {
                    setDeleteDocError(null);
                    setDeleteModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-[#991B1B] text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Hapus</span>
                </button>
              )}

              <button
                type="button"
                disabled={savingDraft || finalizing}
                onClick={handleSaveDraft}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#172A3A] text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{savingDraft ? 'Menyimpan Draft...' : 'Simpan Draft'}</span>
              </button>

              <button
                type="button"
                disabled={savingDraft || finalizing}
                onClick={handleOpenFinalizeConfirm}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                <span>Simpan Final</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Missing Profile Warning */}
      {!settings.profile.fullName.trim() && (
        <div
          role="status"
          className="rounded-2xl bg-[#FEF5E7] border border-amber-200 px-4 py-3 text-sm text-[#9A5B06] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span>
            Profil notaris belum dilengkapi. Anda tetap dapat menyimpan Draft, namun lengkapi Profil sebelum melakukan Finalisasi.
          </span>
          <button
            type="button"
            onClick={onGoToSettings}
            className="text-xs font-semibold underline whitespace-nowrap self-start sm:self-auto"
          >
            Buka Pengaturan Profil
          </button>
        </div>
      )}

      {/* Draft Save Feedback / Conflict */}
      {draftNotice && (
        <div
          role={draftNotice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            draftNotice.type === 'ok'
              ? 'bg-[#E6F6F0] text-[#0E6245]'
              : 'bg-[#FEF2F2] border border-red-200 text-[#991B1B]'
          }`}
        >
          <div className="flex items-start gap-2">
            {draftNotice.type === 'ok' ? (
              <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{draftNotice.text}</span>
          </div>
          {versionConflict && (
            <button
              type="button"
              onClick={loadInitialData}
              className="text-xs font-semibold underline whitespace-nowrap self-start sm:self-auto"
            >
              Muat Ulang Draft Terbaru
            </button>
          )}
        </div>
      )}

      {/* Mobile Switcher between Formulir and Pratinjau A4 */}
      <div
        role="tablist"
        aria-label="Tampilan formulir atau pratinjau A4"
        className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-xl bg-white border border-slate-200"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'form'}
          onClick={() => setMobilePanel('form')}
          className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
            mobilePanel === 'form'
              ? 'bg-[#12695E] text-white'
              : 'text-[#172A3A]/75 hover:bg-slate-50'
          }`}
        >
          Formulir Dokumen
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'preview'}
          onClick={() => setMobilePanel('preview')}
          className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
            mobilePanel === 'preview'
              ? 'bg-[#12695E] text-white'
              : 'text-[#172A3A]/75 hover:bg-slate-50'
          }`}
        >
          Pratinjau A4
        </button>
      </div>

      {/* Main Two-Column Desktop Split (Form Left + Sticky A4 Preview Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: FORM */}
        <div
          className={`lg:col-span-6 space-y-5 ${
            mobilePanel === 'preview' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
            {/* Document Type Selector */}
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-[#172A3A]">Jenis Dokumen</legend>
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    { id: 'INVOICE' as const, title: 'Invoice', desc: 'Tagihan resmi (wajib rekening)' },
                    { id: 'KWITANSI' as const, title: 'Kwitansi', desc: 'Bukti terima (rekening opsional)' },
                  ] as const
                ).map((opt) => {
                  const selected = type === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setType(opt.id)}
                      aria-pressed={selected}
                      className={`text-left rounded-xl border p-3.5 transition-colors ${
                        selected
                          ? 'border-[#12695E] bg-[#12695E]/8'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-sm font-semibold text-[#172A3A]">{opt.title}</p>
                      <p className="text-xs text-[#172A3A]/65 mt-0.5">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Letter Number */}
            <div className="space-y-1.5">
              <label htmlFor="doc-letter-no" className="block text-sm font-medium text-[#172A3A]">
                Nomor Surat <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="doc-letter-no"
                type="text"
                value={letterNumber}
                onChange={(e) => setLetterNumber(e.target.value)}
                placeholder="Contoh: 18/srt-inv/NAD/XI/2026"
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  fieldErrors.letterNumber ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {fieldErrors.letterNumber && (
                <p className="text-xs text-[#991B1B]">{fieldErrors.letterNumber}</p>
              )}
            </div>

            {/* Client Name */}
            <div className="space-y-1.5">
              <label htmlFor="doc-client" className="block text-sm font-medium text-[#172A3A]">
                {labels.clientLabel} <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="doc-client"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Nama perusahaan atau klien..."
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  fieldErrors.clientName ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {fieldErrors.clientName && (
                <p className="text-xs text-[#991B1B]">{fieldErrors.clientName}</p>
              )}
            </div>

            {/* Recipient Combobox */}
            <RecipientCombobox
              label={labels.recipientLabel}
              value={recipientName}
              onChange={setRecipientName}
              recipients={settings.recipients}
              profileFullName={settings.profile.fullName}
              onAddRecipient={handleAddRecipientFromForm}
              error={fieldErrors.recipientName}
            />

            {/* City & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="doc-city" className="block text-sm font-medium text-[#172A3A]">
                  Kota Penerbitan <span className="text-[#991B1B]">*</span>
                </label>
                <input
                  id="doc-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Jakarta"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                    fieldErrors.city ? 'border-[#991B1B]' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.city && (
                  <p className="text-xs text-[#991B1B]">{fieldErrors.city}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="doc-date" className="block text-sm font-medium text-[#172A3A]">
                  Tanggal Dokumen <span className="text-[#991B1B]">*</span>
                </label>
                <input
                  id="doc-date"
                  type="date"
                  value={documentDate}
                  onChange={(e) => setDocumentDate(e.target.value)}
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm tabular-nums ${
                    fieldErrors.documentDate ? 'border-[#991B1B]' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.documentDate && (
                  <p className="text-xs text-[#991B1B]">{fieldErrors.documentDate}</p>
                )}
              </div>
            </div>

            {/* Line Items Table: No. | Keterangan | Biaya */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#172A3A]">Rincian Biaya</h2>
                <button
                  type="button"
                  onClick={handleAddItemRow}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-[#12695E] bg-[#12695E]/10 hover:bg-[#12695E]/15 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Baris</span>
                </button>
              </div>

              {fieldErrors.items && (
                <p className="text-xs text-[#991B1B]">{fieldErrors.items}</p>
              )}

              <div className="space-y-3">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200/90 bg-[#F8FAFC] p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#172A3A]/70">
                        Baris {idx + 1}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Hapus baris rincian nomor ${idx + 1}`}
                          onClick={() => handleRemoveItemRow(idx)}
                          className="inline-flex items-center gap-1 text-xs text-[#991B1B] hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-7 space-y-1">
                        <label
                          htmlFor={`item-desc-${idx}`}
                          className="block text-xs font-medium text-[#172A3A]/75"
                        >
                          Keterangan
                        </label>
                        <textarea
                          id={`item-desc-${idx}`}
                          rows={2}
                          value={item.description}
                          onChange={(e) => handleItemDescChange(idx, e.target.value)}
                          placeholder="Contoh: Pembuatan Akta Pendirian PT..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm resize-y"
                        />
                      </div>
                      <div className="sm:col-span-5 space-y-1">
                        <label
                          htmlFor={`item-amount-${idx}`}
                          className="block text-xs font-medium text-[#172A3A]/75"
                        >
                          Biaya (Rupiah Bulat)
                        </label>
                        <div className="relative">
                          <span
                            aria-hidden="true"
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#172A3A]/60"
                          >
                            Rp
                          </span>
                          <input
                            id={`item-amount-${idx}`}
                            type="text"
                            inputMode="numeric"
                            value={formatRupiahInputDigits(item.amount)}
                            onChange={(e) => handleItemAmountChange(idx, e.target.value)}
                            placeholder="0"
                            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-right tabular-nums"
                          />
                        </div>
                        <p className="text-[11px] text-[#172A3A]/60 text-right tabular-nums">
                          {formatRupiah(item.amount)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Subtotal Rincian Biaya + Penyesuaian Tagihan (KHUSUS INVOICE) */}
              {type === 'INVOICE' && computedAdjustments && (
                <>
                  <div className="flex items-center justify-between rounded-lg bg-[var(--color-background)]/70 border border-[var(--color-border)] px-3.5 py-2 text-xs">
                    <span className="font-medium text-[var(--color-text-secondary)]">
                      Subtotal Rincian Biaya
                    </span>
                    <span className="font-semibold text-[var(--color-text-primary)] tabular-nums">
                      {formatRupiah(itemsSubtotal)}
                    </span>
                  </div>

                  <InvoiceAdjustmentsSection
                    subtotal={itemsSubtotal}
                    adjustments={computedAdjustments}
                    chargeTemplates={chargeTemplates}
                    fieldErrors={fieldErrors}
                    onChange={(nextAdj) => {
                      setAdjustments(nextAdj);
                      setFieldErrors((prev) => {
                        if (
                          !prev.pph21Rate &&
                          !prev.discountValue &&
                          !prev.additionalCharges &&
                          !prev.grandTotal
                        ) {
                          return prev;
                        }
                        const copy = { ...prev };
                        delete copy.pph21Rate;
                        delete copy.discountValue;
                        delete copy.additionalCharges;
                        delete copy.grandTotal;
                        return copy;
                      });
                    }}
                    defaultOpen={hasActiveAdjustments(computedAdjustments)}
                  />
                </>
              )}

              {/* Integrated Total Biaya / Ringkasan Tagihan */}
              <InvoiceBillingSummaryBox
                isInvoice={type === 'INVOICE'}
                itemsSubtotal={itemsSubtotal}
                adjustments={computedAdjustments}
              />
              {fieldErrors.grandTotal && (
                <p className="text-xs text-[var(--color-danger)]">{fieldErrors.grandTotal}</p>
              )}
            </div>

            {/* Terbilang (Otomatis dari Total Biaya / Grand Total, tetap dapat diedit manual) */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="doc-terbilang" className="block text-sm font-medium text-[#172A3A]">
                  Terbilang <span className="text-[#991B1B]">*</span>
                </label>
                {terbilangAutoSync ? (
                  <span className="text-[11px] font-medium text-[#12695E]">
                    Otomatis dari Total Biaya
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={totalAmount <= 0}
                    onClick={() => {
                      setTerbilangAutoSync(true);
                      setTerbilang(formatIndonesianTerbilang(totalAmount));
                      setFieldErrors((prev) => {
                        if (!prev.terbilang) return prev;
                        const next = { ...prev };
                        delete next.terbilang;
                        return next;
                      });
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#12695E] hover:text-[#0E544B] disabled:opacity-45"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Isi Otomatis</span>
                  </button>
                )}
              </div>
              <input
                id="doc-terbilang"
                type="text"
                value={terbilang}
                onChange={(e) => {
                  const val = e.target.value;
                  setTerbilang(val);
                  setTerbilangAutoSync(false);
                }}
                placeholder="Terisi otomatis saat biaya diisi (misal: Dua Juta Rupiah)"
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  fieldErrors.terbilang ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {!terbilangAutoSync &&
                totalAmount > 0 &&
                terbilang.trim() !== formatIndonesianTerbilang(totalAmount) && (
                  <div
                    role="status"
                    className="rounded-lg bg-[var(--color-warning-background)] border border-[var(--color-warning)]/25 px-3 py-2 text-xs text-[var(--color-warning)] flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      Terbilang manual berbeda dari Total Tagihan ({formatRupiah(totalAmount)}).
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTerbilangAutoSync(true);
                        setTerbilang(formatIndonesianTerbilang(totalAmount));
                      }}
                      className="font-semibold underline whitespace-nowrap"
                    >
                      Selaraskan Otomatis
                    </button>
                  </div>
                )}
              {fieldErrors.terbilang && (
                <p className="text-xs text-[#991B1B]">{fieldErrors.terbilang}</p>
              )}
            </div>

            {/* Perihal + Salin dari Keterangan */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="doc-subject" className="block text-sm font-medium text-[#172A3A]">
                  Perihal <span className="text-[#991B1B]">*</span>
                </label>
                <button
                  type="button"
                  disabled={!items[0]?.description?.trim()}
                  onClick={handleCopySubjectFromFirstItem}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#12695E] hover:text-[#0E544B] disabled:opacity-45"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salin dari Keterangan</span>
                </button>
              </div>
              <textarea
                id="doc-subject"
                rows={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ringkasan perihal dokumen..."
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm resize-y ${
                  fieldErrors.subject ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {fieldErrors.subject && (
                <p className="text-xs text-[#991B1B]">{fieldErrors.subject}</p>
              )}
            </div>

            {/* Bank Accounts Selection */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#172A3A]">
                    Rekening Pembayaran{' '}
                    {type === 'INVOICE' ? (
                      <span className="text-[#991B1B]">*</span>
                    ) : (
                      <span className="text-xs font-normal text-[#172A3A]/60">(Opsional)</span>
                    )}
                  </h2>
                  <p className="text-xs text-[#172A3A]/65">
                    Hanya rekening yang dicentang yang akan dicetak pada PDF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onGoToSettings}
                  className="text-xs font-medium text-[#12695E] hover:underline whitespace-nowrap"
                >
                  Kelola Rekening
                </button>
              </div>

              {fieldErrors.selectedBankIds && (
                <p className="text-xs text-[#991B1B]">{fieldErrors.selectedBankIds}</p>
              )}

              {activeBanks.length === 0 ? (
                <div className="rounded-xl bg-[#F3F6F9] p-3.5 text-xs text-[#172A3A]/75">
                  Belum ada rekening pembayaran aktif. Tambahkan rekening di menu Pengaturan agar dapat dipilih pada Invoice.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeBanks.map((bank) => {
                    const checked = selectedBankIds.includes(bank.id);
                    return (
                      <label
                        key={bank.id}
                        className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                          checked
                            ? 'border-[#12695E] bg-[#12695E]/6'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBankSelection(bank.id)}
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#12695E]"
                        />
                        <div className="text-xs space-y-0.5 min-w-0">
                          <p className="font-semibold text-[#172A3A]">
                            {bank.bankName}{' '}
                            <span className="font-mono tabular-nums">{bank.accountNumber}</span>
                          </p>
                          <p className="text-[#172A3A]/70">atas nama {bank.accountHolder}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Stamp Checkbox */}
            <div className="pt-2 border-t border-slate-100">
              <label className="flex items-start gap-3 text-sm text-[#172A3A]">
                <input
                  type="checkbox"
                  disabled={!settings.stamp}
                  checked={Boolean(settings.stamp && includeStamp)}
                  onChange={(e) => setIncludeStamp(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-[#12695E] disabled:opacity-40"
                />
                <div className="space-y-0.5">
                  <span className="font-medium">Sertakan stempel</span>
                  <p className="text-xs text-[#172A3A]/65">
                    {settings.stamp
                      ? 'Stempel bawaan akan dicetak proporsional di atas nama terang.'
                      : 'Belum ada stempel bawaan. Unggah stempel di halaman Pengaturan untuk mengaktifkan opsi ini.'}
                  </p>
                </div>
              </label>
            </div>

            {/* Bottom Submit Actions */}
            <div className="pt-3 border-t border-slate-200/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
              {isEditingFinal ? (
                <>
                  <button
                    type="button"
                    disabled={savingFinalEdit}
                    onClick={handleCancelEditFinal}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#172A3A] text-sm font-medium disabled:opacity-50"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    <span>Batal</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingFinalEdit}
                    onClick={handleSaveFinalChanges}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>{savingFinalEdit ? 'Menyimpan Perubahan...' : 'Simpan Perubahan'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={savingDraft || finalizing}
                    onClick={handleSaveDraft}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#172A3A] text-sm font-medium disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>{savingDraft ? 'Menyimpan Draft...' : 'Simpan Draft'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingDraft || finalizing}
                    onClick={handleOpenFinalizeConfirm}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
                  >
                    <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                    <span>Simpan Final</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Internal Capital Costs & Monthly Report Activity Recording (ONLY when Invoice) */}
          {type === 'INVOICE' && (
            <>
              <CapitalCostEditorSection
                revenueAmount={totalAmount}
                rows={costRows}
                costStatus={costStatus}
                internalNote={internalNote}
                categories={expenseCategories}
                templates={costTemplates}
                onChangeRows={setCostRows}
                onChangeCostStatus={setCostStatus}
                onChangeInternalNote={setInternalNote}
                defaultOpen={costRows.length > 0}
              />

              <InvoiceMonthlyActivitySection
                ref={monthlyActivityRef}
                invoiceId={docId ?? null}
                invoiceDate={documentDate}
                clientName={clientName}
                workId={workPrefill?.workId ?? null}
                isFinal={false}
                defaultOpen={false}
              />
            </>
          )}
        </div>

        {/* RIGHT COLUMN: STICKY LIVE SERVER A4 PREVIEW */}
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
          />
        </div>
      </div>

      {/* FINALIZATION CONFIRMATION MODAL */}
      {confirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="finalize-dialog-title"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 id="finalize-dialog-title" className="text-lg font-semibold text-[#172A3A]">
                  Konfirmasi Finalisasi {type === 'INVOICE' ? 'Invoice' : 'Kwitansi'}
                </h2>
                <p className="text-xs text-[#172A3A]/65 mt-0.5">
                  Periksa kembali ringkasan dan pratinjau A4 sebelum mengunci dokumen secara permanen.
                </p>
              </div>
              <button
                type="button"
                disabled={finalizing}
                aria-label="Tutup dialog konfirmasi"
                onClick={() => setConfirmModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4.5 h-4.5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {finalizeError && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] border border-red-200 px-4 py-3 text-sm text-[#991B1B] flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{finalizeError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-[#F3F6F9] p-4 text-xs">
                <div>
                  <p className="text-[#172A3A]/60">Nomor Surat</p>
                  <p className="font-semibold text-[#172A3A] mt-0.5">{letterNumber}</p>
                </div>
                <div>
                  <p className="text-[#172A3A]/60">{labels.clientLabel}</p>
                  <p className="font-semibold text-[#172A3A] mt-0.5">{clientName}</p>
                </div>
                <div>
                  <p className="text-[#172A3A]/60">Tanggal Dokumen</p>
                  <p className="font-semibold text-[#172A3A] mt-0.5 tabular-nums">
                    {city}, {formatIndonesianLongDate(documentDate)}
                  </p>
                </div>
                <div>
                  <p className="text-[#172A3A]/60">Total Nominal</p>
                  <p className="font-semibold text-[#172A3A] mt-0.5 tabular-nums">
                    {formatRupiah(totalAmount)}
                  </p>
                </div>
                {type === 'INVOICE' &&
                  computedAdjustments &&
                  hasEffectiveAdjustments(computedAdjustments) && (
                    <div className="sm:col-span-2 pt-2 mt-1 border-t border-slate-200/80 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div>
                        <p className="text-[#172A3A]/60">Subtotal Jasa</p>
                        <p className="font-medium text-[#172A3A] tabular-nums">
                          {formatRupiah(computedAdjustments.summary.subtotal)}
                        </p>
                      </div>
                      {computedAdjustments.summary.discountAmount > 0 && (
                        <div>
                          <p className="text-[#172A3A]/60">Diskon</p>
                          <p className="font-medium text-[#991B1B] tabular-nums">
                            −{formatRupiah(computedAdjustments.summary.discountAmount)}
                          </p>
                        </div>
                      )}
                      {computedAdjustments.summary.additionalChargesTotal !== 0 && (
                        <div>
                          <p className="text-[#172A3A]/60">
                            {computedAdjustments.summary.additionalChargesTotal < 0
                              ? 'Pengurang Lainnya'
                              : 'Biaya Lainnya'}
                          </p>
                          <p
                            className={`font-medium tabular-nums ${
                              computedAdjustments.summary.additionalChargesTotal < 0
                                ? 'text-[#991B1B]'
                                : 'text-[#172A3A]'
                            }`}
                          >
                            {computedAdjustments.summary.additionalChargesTotal < 0
                              ? `−${formatRupiah(Math.abs(computedAdjustments.summary.additionalChargesTotal))}`
                              : `+${formatRupiah(computedAdjustments.summary.additionalChargesTotal)}`}
                          </p>
                        </div>
                      )}
                      {computedAdjustments.summary.grossUpAmount > 0 && (
                        <div>
                          <p className="text-[#172A3A]/60">
                            PPh 21 ({formatIndonesianRate(computedAdjustments.pph21GrossUp.ratePercent, 2)}%)
                          </p>
                          <p className="font-medium text-[#172A3A] tabular-nums">
                            +{formatRupiah(computedAdjustments.summary.grossUpAmount)}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
              </div>

              <PdfCanvasPreview
                pdfBytes={previewBytes}
                loading={previewLoading}
                error={previewError}
                onRetry={() => setPreviewNonce((n) => n + 1)}
                maxHeightClass="max-h-[340px]"
              />

              <p className="text-xs text-[#172A3A]/70 leading-relaxed">
                Setelah difinalisasi, status dokumen berubah menjadi <strong>Final</strong>, file PDF asli disimpan permanen di Firestore, dan dokumen tidak dapat diubah lagi.
                {type === 'INVOICE'
                  ? ' Nilai invoice ini juga akan tercatat pada ringkasan dasbor sesuai tanggal dokumen.'
                  : ' Kwitansi tidak menambah nominal ringkasan invoice di dasbor.'}
              </p>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={finalizing}
                onClick={() => setConfirmModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A] hover:bg-slate-50 disabled:opacity-50"
              >
                Periksa Kembali
              </button>
              <button
                type="button"
                disabled={finalizing}
                onClick={handleConfirmFinalize}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
              >
                <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                <span>{finalizing ? 'Memfinalisasi & Menyimpan PDF...' : 'Konfirmasi & Finalisasi'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE DRAFT CONFIRMATION MODAL (when deleting inside Draft editor) */}
      {deleteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-draft-dialog-title"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 id="delete-draft-dialog-title" className="text-base font-semibold text-[#172A3A]">
                Hapus Draft Dokumen?
              </h2>
              <button
                type="button"
                disabled={deletingDoc}
                aria-label="Tutup dialog hapus draft"
                onClick={() => setDeleteModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-3">
              {deleteDocError && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B] flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{deleteDocError}</span>
                </div>
              )}

              <p className="text-sm text-[#172A3A]/85 leading-relaxed">
                Anda akan menghapus draft{' '}
                <strong>{letterNumber || clientName || 'dokumen ini'}</strong> secara permanen.
              </p>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingDoc}
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A] hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingDoc}
                onClick={handleConfirmDeleteDocument}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#991B1B] hover:bg-red-900 text-white text-sm font-medium disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>{deletingDoc ? 'Menghapus...' : 'Ya, Hapus Draft'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
