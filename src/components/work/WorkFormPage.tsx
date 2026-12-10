import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ListChecks,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { api, ApiClientError } from '../../lib/api';
import {
  addDaysIso,
  formatIndonesianShortDate,
  formatRupiah,
  formatRupiahInputDigits,
  getJakartaTodayIso,
  parseRupiahInteger,
} from '../../shared/domain';
import type {
  WorkClientSnapshot,
  WorkDataBundle,
  WorkEstimatedCostItem,
  WorkItem,
  WorkPriority,
  WorkProgressMode,
  WorkReminderConfig,
  WorkServiceGroup,
  WorkTemplate,
  WorkVirtualFolder,
} from '../../shared/types';
import {
  calculateEstimatedModalTotal,
  DEFAULT_REMINDER_CONFIG,
  DEFAULT_VIRTUAL_FOLDERS,
  WORK_PRIORITY_LABELS,
} from '../../shared/workDomain';
import { WorkConfirmModal } from './WorkBadges';
import { WorkClientCombobox } from './WorkClientCombobox';
import {
  WorkDocumentUploadZone,
  type UploadedWorkFileDraftItem,
} from './WorkDocumentUploadZone';

export interface WorkFormInitialDraft {
  templateId?: string;
  duplicateData?: ReturnType<typeof import('../../shared/workDomain').buildDuplicatedWorkDraftPayload>;
}

interface WorkFormPageProps {
  bundle: WorkDataBundle;
  editingWorkId?: string | null;
  initialDraft?: WorkFormInitialDraft | null;
  onBack: () => void;
  onSaved: (work: WorkItem) => Promise<void> | void;
  onReloadBundle: () => Promise<void>;
}

interface DraftChecklistRow {
  localId: string;
  groupId: string;
  groupName: string;
  title: string;
  description: string;
  isRequired: boolean;
  requiresVerification: boolean;
  dueDate: string;
}

function makeTempId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`;
}

export function WorkFormPage({
  bundle,
  editingWorkId,
  initialDraft,
  onBack,
  onSaved,
  onReloadBundle,
}: WorkFormPageProps) {
  const editingWork = useMemo(
    () => (editingWorkId ? bundle.works.find((w) => w.id === editingWorkId) ?? null : null),
    [bundle.works, editingWorkId],
  );
  const isEditing = Boolean(editingWork);

  const stableNewWorkIdRef = useRef<string>(makeTempId('wrk'));
  const targetWorkId = editingWork?.id || stableNewWorkIdRef.current;

  const modalCategories = useMemo(
    () => bundle.expenseCategories.filter((c) => c.scope === 'MODAL' && c.isActive),
    [bundle.expenseCategories],
  );

  const groupedServiceCategories = useMemo(() => {
    const active = bundle.categories
      .filter((c) => c.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const map = new Map<WorkServiceGroup, typeof active>();
    for (const c of active) {
      const list = map.get(c.groupName) || [];
      list.push(c);
      map.set(c.groupName, list);
    }
    return Array.from(map.entries());
  }, [bundle.categories]);

  const activeTemplates = useMemo(
    () => bundle.templates.filter((t) => t.isActive),
    [bundle.templates],
  );
  const activeStatuses = useMemo(
    () => [...bundle.statuses].filter((s) => s.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    [bundle.statuses],
  );
  const activeWorkflows = useMemo(
    () => bundle.workflows.filter((w) => w.isActive),
    [bundle.workflows],
  );

  const todayIso = getJakartaTodayIso();
  const dup = initialDraft?.duplicateData;
  const initTpl = initialDraft?.templateId
    ? activeTemplates.find((t) => t.id === initialDraft.templateId) ?? null
    : null;

  const [autoNumbering, setAutoNumbering] = useState(
    !isEditing && bundle.settings.autoNumberingEnabled,
  );
  const [workNumber, setWorkNumber] = useState(editingWork?.workNumber || '');
  const [numberPreview, setNumberPreview] = useState('');
  const [workName, setWorkName] = useState(
    editingWork?.workName || dup?.workName || initTpl?.name || '',
  );
  const [templateId, setTemplateId] = useState(
    editingWork?.templateId || initTpl?.id || '',
  );
  const [workCategoryId, setWorkCategoryId] = useState(
    editingWork?.workCategoryId ||
      dup?.workCategoryId ||
      initTpl?.workCategoryId ||
      bundle.categories[0]?.id ||
      'wcat_lainnya',
  );
  const [workflowId, setWorkflowId] = useState(
    editingWork?.workflowId ||
      dup?.workflowId ||
      initTpl?.workflowId ||
      bundle.settings.defaultWorkflowId ||
      'wf_default',
  );
  const [statusId, setStatusId] = useState(
    editingWork?.statusId || dup?.statusId || activeStatuses[0]?.id || 'st_new',
  );
  const [priority, setPriority] = useState<WorkPriority>(
    editingWork?.priority ||
      dup?.priority ||
      initTpl?.defaultPriority ||
      bundle.settings.defaultPriority ||
      'NORMAL',
  );
  const [assigneeId, setAssigneeId] = useState(
    editingWork?.assigneeId || dup?.assigneeId || '',
  );
  const [clientId, setClientId] = useState(editingWork?.clientId || dup?.clientId || '');
  const [clientSnapshot, setClientSnapshot] = useState<WorkClientSnapshot>(
    editingWork?.clientSnapshot ||
      dup?.clientSnapshot || {
        id: '',
        clientType: 'INDIVIDUAL',
        name: '',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        notes: '',
      },
  );
  const [receivedDate, setReceivedDate] = useState(
    editingWork?.receivedDate || dup?.receivedDate || todayIso,
  );
  const [startDate, setStartDate] = useState(
    editingWork?.startDate || dup?.startDate || todayIso,
  );
  const [targetDate, setTargetDate] = useState(
    editingWork?.targetDate ||
      dup?.targetDate ||
      (initTpl ? addDaysIso(todayIso, initTpl.estimatedDurationDays) : ''),
  );
  const [followUpDate, setFollowUpDate] = useState(editingWork?.followUpDate || '');
  const [estimatedServiceValue, setEstimatedServiceValue] = useState(
    editingWork?.estimatedServiceValue ??
      dup?.estimatedServiceValue ??
      initTpl?.estimatedServiceValue ??
      0,
  );
  const [agreedServiceValue, setAgreedServiceValue] = useState<number | null>(
    editingWork?.agreedServiceValue ?? dup?.agreedServiceValue ?? null,
  );
  const [estimatedCostItems, setEstimatedCostItems] = useState<
    Array<WorkEstimatedCostItem & { customOtherName?: string }>
  >(
    editingWork?.estimatedCostItems ||
      dup?.estimatedCostItems ||
      initTpl?.estimatedCostItems ||
      [],
  );
  const [progressMode, setProgressMode] = useState<WorkProgressMode>(
    editingWork?.progressMode || bundle.settings.defaultProgressMode || 'AUTOMATIC',
  );
  const [manualProgress, setManualProgress] = useState(editingWork?.manualProgress ?? 0);
  const [folderStructure] = useState<WorkVirtualFolder[]>(
    editingWork?.folderStructure ||
      dup?.folderStructure ||
      initTpl?.folderStructure ||
      bundle.settings.defaultFolderStructure ||
      DEFAULT_VIRTUAL_FOLDERS,
  );
  const [reminderConfig, setReminderConfig] = useState<WorkReminderConfig>(
    editingWork?.reminderConfig ||
      dup?.reminderConfig ||
      initTpl?.reminderConfig ||
      bundle.settings.defaultReminderConfig ||
      DEFAULT_REMINDER_CONFIG,
  );
  const [description, setDescription] = useState(
    editingWork?.description || dup?.description || initTpl?.description || '',
  );
  const [externalRef, setExternalRef] = useState(editingWork?.externalRef || '');
  const [tagsRaw, setTagsRaw] = useState((editingWork?.tags || []).join(', '));
  const [internalNotes, setInternalNotes] = useState(editingWork?.internalNotes || '');
  const [specialInstructions, setSpecialInstructions] = useState(
    editingWork?.specialInstructions || '',
  );
  const [financialInternalNote, setFinancialInternalNote] = useState(
    editingWork?.financialInternalNote || '',
  );

  // Initial Checklists when creating new
  const [draftChecklists, setDraftChecklists] = useState<DraftChecklistRow[]>(() => {
    if (isEditing) return [];
    if (dup?.checklists) {
      return dup.checklists.map((c) => ({
        localId: makeTempId('dchk'),
        groupId: c.groupId,
        groupName: c.groupName,
        title: c.title,
        description: c.description,
        isRequired: c.isRequired,
        requiresVerification: c.requiresVerification,
        dueDate: '',
      }));
    }
    if (initTpl) {
      return initTpl.checklistItems.map((c) => ({
        localId: makeTempId('dchk'),
        groupId: c.groupId,
        groupName: c.groupName,
        title: c.title,
        description: c.description,
        isRequired: c.isRequired,
        requiresVerification: c.requiresVerification,
        dueDate:
          typeof c.relativeDueDays === 'number'
            ? addDaysIso(todayIso, c.relativeDueDays)
            : '',
      }));
    }
    return [];
  });

  const [stagedDocs, setStagedDocs] = useState<UploadedWorkFileDraftItem[]>([]);
  const [dirty, setDirty] = useState(Boolean(dup || initTpl));
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [templateConfirm, setTemplateConfirm] = useState<WorkTemplate | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isEditing || !autoNumbering) return;
    api
      .previewNextWorkNumber(bundle.settings.workNumberPrefix, receivedDate)
      .then((n) => setNumberPreview(n))
      .catch(() => setNumberPreview(''));
  }, [isEditing, autoNumbering, bundle.settings.workNumberPrefix, receivedDate]);

  const estimatedCostTotal = useMemo(
    () => calculateEstimatedModalTotal(estimatedCostItems),
    [estimatedCostItems],
  );

  const applyTemplateValues = (tpl: WorkTemplate) => {
    setTemplateId(tpl.id);
    if (!workName.trim()) setWorkName(tpl.name);
    setWorkCategoryId(tpl.workCategoryId);
    setWorkflowId(tpl.workflowId);
    setPriority(tpl.defaultPriority);
    if (!description.trim()) setDescription(tpl.description);
    setTargetDate(addDaysIso(receivedDate || todayIso, tpl.estimatedDurationDays));
    setEstimatedServiceValue(tpl.estimatedServiceValue);
    setEstimatedCostItems(tpl.estimatedCostItems.map((c) => ({ ...c, id: makeTempId('est') })));
    setReminderConfig({ ...tpl.reminderConfig });
    setDraftChecklists(
      tpl.checklistItems.map((c) => ({
        localId: makeTempId('dchk'),
        groupId: c.groupId,
        groupName: c.groupName,
        title: c.title,
        description: c.description,
        isRequired: c.isRequired,
        requiresVerification: c.requiresVerification,
        dueDate:
          typeof c.relativeDueDays === 'number'
            ? addDaysIso(receivedDate || todayIso, c.relativeDueDays)
            : '',
      })),
    );
    setDirty(true);
  };

  const handleSelectTemplate = (tplId: string) => {
    const tpl = activeTemplates.find((t) => t.id === tplId);
    if (!tpl) {
      setTemplateId('');
      return;
    }
    if (draftChecklists.length > 0 || estimatedCostItems.length > 0) {
      setTemplateConfirm(tpl);
    } else {
      applyTemplateValues(tpl);
    }
  };

  const handleCancelOrLeave = async () => {
    if (!dirty && stagedDocs.length === 0) {
      onBack();
      return;
    }
    setLeaveConfirmOpen(true);
  };

  const confirmLeaveAndCleanup = async () => {
    for (const doc of stagedDocs) {
      if (doc.storagePath) {
        await api.deleteWorkStorageObjectSafe(doc.storagePath);
      }
    }
    setLeaveConfirmOpen(false);
    onBack();
  };

  const handleSave = async (asDraft: boolean) => {
    if (saving) return;
    setErrorMsg(null);
    setFieldErrors({});

    if (!workName.trim()) {
      setFieldErrors({ workName: 'Nama pekerjaan wajib diisi.' });
      setErrorMsg('Lengkapi nama pekerjaan terlebih dahulu.');
      return;
    }
    if (!asDraft && !clientSnapshot.name.trim()) {
      setFieldErrors({ clientName: 'Nama klien wajib diisi sebelum menyimpan pekerjaan.' });
      setErrorMsg('Pilih atau ketik nama klien terlebih dahulu.');
      return;
    }

    const stillUploading = stagedDocs.some((d) => d.status === 'UPLOADING');
    if (stillUploading) {
      setErrorMsg('Tunggu unggahan file dokumen selesai terlebih dahulu.');
      return;
    }

    setSaving(true);
    try {
      const cat = bundle.categories.find((c) => c.id === workCategoryId);
      const wf = activeWorkflows.find((w) => w.id === workflowId) || activeWorkflows[0];
      const st = activeStatuses.find((s) => s.id === statusId) || activeStatuses[0];

      const resolvedEstCosts: WorkEstimatedCostItem[] = estimatedCostItems.map((it) => ({
        id: it.id,
        categoryId: it.categoryId,
        categoryName:
          it.categoryId === '__OTHER__'
            ? it.customOtherName?.trim() || it.categoryName || 'Lainnya'
            : it.categoryName,
        amount: Math.max(0, Math.round(it.amount || 0)),
        note: it.note || '',
      }));

      const uploadedStaged = stagedDocs
        .filter((d) => d.status === 'UPLOADED' && d.storagePath)
        .map((d) => ({
          id: d.documentId,
          versionId: d.versionId,
          originalFileName: d.originalFileName,
          displayName: d.displayName || d.originalFileName,
          fileExtension: d.fileExtension,
          mimeType: d.mimeType,
          fileSize: d.fileSize,
          sha256: d.sha256,
          storagePath: d.storagePath,
          categoryId: d.categoryId,
          categoryNameSnapshot: d.categoryNameSnapshot,
          folderId: d.folderId,
          notes: d.notes,
        }));

      const savedWork = await api.saveWork({
        id: targetWorkId,
        expectedVersion: editingWork?.version,
        autoGenerateNumber: !isEditing && autoNumbering,
        workNumberPrefix: bundle.settings.workNumberPrefix,
        workNumber: !isEditing && autoNumbering ? '' : workNumber.trim(),
        workName: workName.trim(),
        workCategoryId,
        workCategoryNameSnapshot: cat?.name || 'Layanan Lainnya',
        workflowId: wf?.id || 'wf_default',
        workflowSnapshot: {
          id: wf?.id || 'wf_default',
          name: wf?.name || 'Workflow Standar',
          statusIds: wf?.statusIds || activeStatuses.map((s) => s.id),
        },
        templateId,
        clientId,
        clientSnapshot,
        description,
        externalRef,
        tags: tagsRaw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        internalNotes,
        specialInstructions,
        financialInternalNote,
        statusId: st?.id || 'st_new',
        statusClassification: st?.classification || 'NOT_STARTED',
        priority,
        assigneeId,
        receivedDate,
        startDate,
        targetDate,
        followUpDate,
        estimatedServiceValue,
        agreedServiceValue,
        estimatedCostItems: resolvedEstCosts,
        progressMode,
        manualProgress,
        folderStructure,
        reminderConfig,
        isDraft: asDraft,
        initialChecklists: !isEditing
          ? draftChecklists
              .filter((c) => c.title.trim())
              .map((c, idx) => ({
                groupId: c.groupId || 'grp_persyaratan',
                groupName: c.groupName || 'Tahapan Kerja',
                title: c.title.trim(),
                description: c.description,
                isRequired: c.isRequired,
                requiresVerification: c.requiresVerification,
                dueDate: c.dueDate,
                assigneeId,
                sortOrder: idx + 1,
              }))
          : undefined,
        stagedDocuments: uploadedStaged,
      });

      await onSaved(savedWork);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pekerjaan.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={handleCancelOrLeave}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#172A3A]/70 hover:text-[#172A3A]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Kembali ke Work Management</span>
          </button>
          <h1 className="text-2xl font-semibold tracking-tight text-[#172A3A]">
            {isEditing
              ? `Edit Pekerjaan · ${editingWork?.workNumber}`
              : dup
                ? 'Duplikasi Pekerjaan Baru'
                : 'Pekerjaan Notaris Baru'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleCancelOrLeave}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A] hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A] hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>Simpan Draft</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave(false)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pekerjaan'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-[#991B1B] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: FORM SECTIONS */}
        <div className="lg:col-span-8 space-y-5">
          {/* 1. Template & Identity */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#172A3A]">
              1. Identitas Pekerjaan &amp; Template Layanan
            </h2>

            {!isEditing && activeTemplates.length > 0 && (
              <label className="block text-xs font-medium text-[#172A3A] space-y-1">
                <span>Pilih Template Layanan (Opsional — Memuat checklist, biaya modal &amp; target otomatis)</span>
                <select
                  value={templateId}
                  onChange={(e) => handleSelectTemplate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                >
                  <option value="">— Mulai tanpa template —</option>
                  {activeTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.checklistItems.length} langkah · {t.estimatedDurationDays} hari)
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="wf-worknumber" className="text-xs font-medium text-[#172A3A]">
                    Nomor Pekerjaan
                  </label>
                  {!isEditing && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[#12695E] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoNumbering}
                        onChange={(e) => setAutoNumbering(e.target.checked)}
                        className="accent-[#12695E]"
                      />
                      <span>Nomor Otomatis</span>
                    </label>
                  )}
                </div>
                <input
                  id="wf-worknumber"
                  type="text"
                  disabled={!isEditing && autoNumbering}
                  value={!isEditing && autoNumbering ? numberPreview || 'Otomatis saat disimpan' : workNumber}
                  onChange={(e) => {
                    setWorkNumber(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Contoh: NTR/WRK/XII/2026/001"
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm tabular-nums ${
                    !isEditing && autoNumbering ? 'bg-slate-50 text-[#12695E] font-medium border-slate-200' : 'bg-white border-slate-300'
                  } ${fieldErrors.workNumber ? 'border-[#991B1B]' : ''}`}
                />
                {fieldErrors.workNumber && (
                  <p className="text-xs text-[#991B1B]">{fieldErrors.workNumber}</p>
                )}
              </div>

              <label className="text-xs font-medium text-[#172A3A] space-y-1.5">
                <span>Jenis Layanan Notaris / PPAT</span>
                <select
                  value={workCategoryId}
                  onChange={(e) => {
                    const cat = bundle.categories.find((c) => c.id === e.target.value);
                    setWorkCategoryId(e.target.value);
                    if (cat?.workflowId) setWorkflowId(cat.workflowId);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                >
                  {groupedServiceCategories.map(([group, cats]) => (
                    <optgroup key={group} label={group}>
                      {cats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wf-workname" className="text-xs font-medium text-[#172A3A]">
                Nama Pekerjaan <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="wf-workname"
                type="text"
                value={workName}
                onChange={(e) => {
                  setWorkName(e.target.value);
                  setDirty(true);
                }}
                placeholder="Contoh: Pendirian PT Nusantara Digital Bersama"
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  fieldErrors.workName ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {fieldErrors.workName && (
                <p className="text-xs text-[#991B1B]">{fieldErrors.workName}</p>
              )}
            </div>

            <label className="block text-xs font-medium text-[#172A3A] space-y-1.5">
              <span>Deskripsi / Ruang Lingkup Pekerjaan</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
                placeholder="Ringkasan objek akta, para pihak, dan cakupan layanan..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </label>
          </section>

          {/* 2. Client CRM */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5">
            <h2 className="text-sm font-semibold text-[#172A3A] mb-3">2. Data Klien</h2>
            <WorkClientCombobox
              contacts={bundle.contacts}
              selectedClientId={clientId}
              clientSnapshot={clientSnapshot}
              error={fieldErrors.clientName}
              onSelectContact={(c) => {
                setClientId(c.id);
                setClientSnapshot({
                  id: c.id,
                  clientType: c.clientType,
                  name: c.name,
                  contactPerson: c.contactPerson,
                  phone: c.phone,
                  email: c.email,
                  address: c.address,
                  notes: c.notes,
                });
                setDirty(true);
              }}
              onSnapshotChange={(snap) => {
                setClientSnapshot(snap);
                setDirty(true);
              }}
              onContactCreated={() => {
                void onReloadBundle();
              }}
            />
          </section>

          {/* 3. Schedule, Workflow, PIC */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#172A3A]">
              3. Jadwal, Status &amp; Penanggung Jawab (PIC)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Workflow</span>
                <select
                  value={workflowId}
                  onChange={(e) => {
                    setWorkflowId(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {activeWorkflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Status Awal / Saat Ini</span>
                <select
                  value={statusId}
                  onChange={(e) => {
                    setStatusId(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {activeStatuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Prioritas</span>
                <select
                  value={priority}
                  onChange={(e) => {
                    setPriority(e.target.value as WorkPriority);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {(['LOW', 'NORMAL', 'HIGH', 'URGENT'] as WorkPriority[]).map((p) => (
                    <option key={p} value={p}>
                      {WORK_PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Tanggal Masuk</span>
                <input
                  type="date"
                  value={receivedDate}
                  onChange={(e) => {
                    setReceivedDate(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Tanggal Mulai</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Target Selesai (Deadline)</span>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => {
                    setTargetDate(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Jadwal Follow-Up</span>
                <input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => {
                    setFollowUpDate(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>PIC Internal / Staf Penanggung Jawab</span>
                <select
                  value={assigneeId}
                  onChange={(e) => {
                    setAssigneeId(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">— Belum Ditentukan —</option>
                  {bundle.assignees
                    .filter((a) => a.isActive)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.roleTitle})
                      </option>
                    ))}
                </select>
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Mode Hitung Progress</span>
                <div className="flex items-center gap-2">
                  <select
                    value={progressMode}
                    onChange={(e) => {
                      setProgressMode(e.target.value as WorkProgressMode);
                      setDirty(true);
                    }}
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="AUTOMATIC">Otomatis dari Checklist</option>
                    <option value="MANUAL">Input Persentase Manual</option>
                  </select>
                  {progressMode === 'MANUAL' && (
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={manualProgress}
                      onChange={(e) => setManualProgress(Number(e.target.value))}
                      className="w-20 rounded-xl border border-slate-300 px-2.5 py-2 text-xs tabular-nums"
                    />
                  )}
                </div>
              </label>
            </div>
          </section>

          {/* 4. Value & Initial Modal Budget */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#172A3A]">
                4. Nilai Jasa &amp; Estimasi Biaya Modal Awal (Non-Omzet)
              </h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Estimasi di sini hanya digunakan sebagai perencanaan &amp; pembanding anggaran. Omzet resmi di Dasbor Keuangan tetap berasal dari Invoice Final.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Estimasi Nilai Jasa (Rp)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={estimatedServiceValue ? formatRupiahInputDigits(estimatedServiceValue) : ''}
                  onChange={(e) => {
                    const p = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                    if (p !== null) {
                      setEstimatedServiceValue(p);
                      setDirty(true);
                    }
                  }}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Nilai Jasa Disepakati Klien (Rp — Opsional)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    agreedServiceValue !== null && agreedServiceValue > 0
                      ? formatRupiahInputDigits(agreedServiceValue)
                      : ''
                  }
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^\d]/g, '');
                    if (!digits) {
                      setAgreedServiceValue(null);
                    } else {
                      const p = parseRupiahInteger(digits);
                      if (p !== null) setAgreedServiceValue(p);
                    }
                    setDirty(true);
                  }}
                  placeholder="Kosongkan jika sama dengan estimasi"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </label>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#172A3A]">
                  Rincian Estimasi Biaya Modal ({estimatedCostItems.length} item)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const first = modalCategories[0];
                    setEstimatedCostItems((prev) => [
                      ...prev,
                      {
                        id: makeTempId('est'),
                        categoryId: first?.id || 'cat_modal_pnbp',
                        categoryName: first?.name || 'Voucher PNBP',
                        amount: 0,
                        note: '',
                      },
                    ]);
                    setDirty(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Pos Modal</span>
                </button>
              </div>

              {estimatedCostItems.map((row) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 p-2.5 bg-[#F8FAFC]"
                >
                  <select
                    value={row.categoryId}
                    onChange={(e) => {
                      const cat = modalCategories.find((c) => c.id === e.target.value);
                      setEstimatedCostItems((prev) =>
                        prev.map((x) =>
                          x.id === row.id
                            ? {
                                ...x,
                                categoryId: e.target.value,
                                categoryName:
                                  e.target.value === '__OTHER__'
                                    ? x.customOtherName || 'Lainnya'
                                    : cat?.name || 'Lainnya',
                              }
                            : x,
                        ),
                      );
                    }}
                    className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {modalCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                    <option value="__OTHER__">Lainnya (Ketik manual)</option>
                  </select>

                  {row.categoryId === '__OTHER__' && (
                    <input
                      type="text"
                      value={row.customOtherName ?? row.categoryName}
                      onChange={(e) =>
                        setEstimatedCostItems((prev) =>
                          prev.map((x) =>
                            x.id === row.id
                              ? { ...x, customOtherName: e.target.value, categoryName: e.target.value }
                              : x,
                          ),
                        )
                      }
                      placeholder="Nama pos biaya lainnya..."
                      className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  )}

                  <input
                    type="text"
                    inputMode="numeric"
                    value={row.amount ? formatRupiahInputDigits(row.amount) : ''}
                    onChange={(e) => {
                      const p = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                      if (p !== null) {
                        setEstimatedCostItems((prev) =>
                          prev.map((x) => (x.id === row.id ? { ...x, amount: p } : x)),
                        );
                      }
                    }}
                    placeholder="Nominal Rp"
                    className={`${
                      row.categoryId === '__OTHER__' ? 'sm:col-span-2' : 'sm:col-span-3'
                    } rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums`}
                  />

                  <input
                    type="text"
                    value={row.note}
                    onChange={(e) =>
                      setEstimatedCostItems((prev) =>
                        prev.map((x) => (x.id === row.id ? { ...x, note: e.target.value } : x)),
                      )
                    }
                    placeholder="Catatan singkat..."
                    className={`${
                      row.categoryId === '__OTHER__' ? 'sm:col-span-2' : 'sm:col-span-4'
                    } rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs`}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setEstimatedCostItems((prev) => prev.filter((x) => x.id !== row.id))
                    }
                    className="sm:col-span-1 p-1.5 rounded-lg text-slate-500 hover:text-[#991B1B] justify-self-end"
                    aria-label="Hapus pos modal"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* 5. Initial Checklist Builder (on new creation) */}
          {!isEditing && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[#172A3A]">
                    5. Checklist Tahapan Kerja Awal ({draftChecklists.length} langkah)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraftChecklists((prev) => [
                      ...prev,
                      {
                        localId: makeTempId('dchk'),
                        groupId: 'grp_persyaratan',
                        groupName: 'Pengumpulan Persyaratan',
                        title: '',
                        description: '',
                        isRequired: true,
                        requiresVerification: false,
                        dueDate: '',
                      },
                    ]);
                    setDirty(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Langkah</span>
                </button>
              </div>

              {draftChecklists.length === 0 ? (
                <p className="text-xs text-[#172A3A]/60">
                  Pilih template layanan di bagian atas atau tambahkan langkah checklist manual.
                </p>
              ) : (
                <div className="space-y-2">
                  {draftChecklists.map((c, idx) => (
                    <div
                      key={c.localId}
                      className="rounded-xl border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#F8FAFC]"
                    >
                      <input
                        type="text"
                        value={c.groupName}
                        onChange={(e) =>
                          setDraftChecklists((prev) =>
                            prev.map((x) =>
                              x.localId === c.localId ? { ...x, groupName: e.target.value } : x,
                            ),
                          )
                        }
                        placeholder="Tahap..."
                        className="sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={c.title}
                        onChange={(e) =>
                          setDraftChecklists((prev) =>
                            prev.map((x) =>
                              x.localId === c.localId ? { ...x, title: e.target.value } : x,
                            ),
                          )
                        }
                        placeholder={`Judul langkah #${idx + 1}...`}
                        className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                      />
                      <label className="sm:col-span-3 flex items-center gap-1.5 text-[11px] text-[#172A3A]">
                        <input
                          type="checkbox"
                          checked={c.isRequired}
                          onChange={(e) =>
                            setDraftChecklists((prev) =>
                              prev.map((x) =>
                                x.localId === c.localId
                                  ? { ...x, isRequired: e.target.checked }
                                  : x,
                              ),
                            )
                          }
                          className="accent-[#12695E]"
                        />
                        <span>Wajib selesai</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftChecklists((prev) =>
                            prev.filter((x) => x.localId !== c.localId),
                          )
                        }
                        className="sm:col-span-1 p-1.5 text-slate-500 hover:text-[#991B1B] justify-self-end"
                        aria-label="Hapus langkah checklist"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 6. Document Upload Zone */}
          {!isEditing && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-[#172A3A]">
                  6. Unggah Dokumen Persyaratan Awal (Opsional)
                </h2>
                <p className="text-xs text-[#172A3A]/65 mt-0.5">
                  File tersimpan aman di penyimpanan cloud pribadi dan otomatis tertaut saat pekerjaan disimpan.
                </p>
              </div>
              <WorkDocumentUploadZone
                targetWorkId={targetWorkId}
                documentCategories={bundle.documentCategories}
                folders={folderStructure}
                maxSizeMb={bundle.settings.maxUploadFileSizeMb}
                allowedExtensions={bundle.settings.allowedExtensions}
                autoCommitToFirestore={false}
                stagedItems={stagedDocs}
                onStagedItemsChange={setStagedDocs}
              />
            </section>
          )}

          {/* 7. Internal Notes & Ref */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#172A3A]">
              {isEditing ? '5. Catatan Internal & Referensi' : '7. Catatan Internal & Referensi'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Nomor Referensi Eksternal (AHU / OSS / BPN)</span>
                <input
                  type="text"
                  value={externalRef}
                  onChange={(e) => {
                    setExternalRef(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Contoh: AHU-0012345.AH.01.01..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>

              <label className="text-xs font-medium text-[#172A3A] space-y-1">
                <span>Label / Tag (pisahkan dengan koma)</span>
                <input
                  type="text"
                  value={tagsRaw}
                  onChange={(e) => {
                    setTagsRaw(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Contoh: PT PMA, Prioritas, Jakarta Selatan"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
            </div>

            <label className="block text-xs font-medium text-[#172A3A] space-y-1">
              <span>Instruksi Khusus / Syarat Penting</span>
              <textarea
                rows={2}
                value={specialInstructions}
                onChange={(e) => {
                  setSpecialInstructions(e.target.value);
                  setDirty(true);
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </label>

            <label className="block text-xs font-medium text-[#172A3A] space-y-1">
              <span>Catatan Internal Notaris &amp; Staf (Rahasia)</span>
              <textarea
                rows={2}
                value={internalNotes}
                onChange={(e) => {
                  setInternalNotes(e.target.value);
                  setDirty(true);
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </label>

            <label className="block text-xs font-medium text-[#172A3A] space-y-1">
              <span>Catatan Keuangan Internal</span>
              <input
                type="text"
                value={financialInternalNote}
                onChange={(e) => {
                  setFinancialInternalNote(e.target.value);
                  setDirty(true);
                }}
                placeholder="Catatan kesepakatan termin, DP, atau biaya khusus..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
          </section>
        </div>

        {/* RIGHT COLUMN: STICKY REAL-TIME SUMMARY */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#12695E]">
              Ringkasan Real-Time
            </p>
            <h3 className="text-base font-semibold text-[#172A3A] mt-0.5 break-words">
              {workName.trim() || 'Nama pekerjaan belum diisi'}
            </h3>
            <p className="text-xs text-[#172A3A]/65 tabular-nums mt-0.5">
              {!isEditing && autoNumbering
                ? numberPreview || 'Nomor otomatis'
                : workNumber || 'Nomor manual belum diisi'}
            </p>
          </div>

          <dl className="space-y-2.5 text-xs border-t border-slate-100 pt-3">
            <div className="flex justify-between gap-2">
              <dt className="text-[#172A3A]/60">Klien</dt>
              <dd className="font-medium text-[#172A3A] text-right truncate max-w-[200px]">
                {clientSnapshot.name || '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#172A3A]/60">Layanan</dt>
              <dd className="font-medium text-[#172A3A] text-right">
                {bundle.categories.find((c) => c.id === workCategoryId)?.name || '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#172A3A]/60">Prioritas</dt>
              <dd className="font-medium text-[#172A3A]">{WORK_PRIORITY_LABELS[priority]}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#172A3A]/60">Target Selesai</dt>
              <dd className="font-medium text-[#172A3A] tabular-nums">
                {targetDate ? formatIndonesianShortDate(targetDate) : 'Belum ditetapkan'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#172A3A]/60">Nilai Jasa Efektif</dt>
              <dd className="font-semibold text-[#12695E] tabular-nums">
                {formatRupiah(
                  agreedServiceValue !== null && agreedServiceValue > 0
                    ? agreedServiceValue
                    : estimatedServiceValue,
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#172A3A]/60">Estimasi Modal</dt>
              <dd className="font-semibold text-[#172A3A] tabular-nums">
                {formatRupiah(estimatedCostTotal)}
              </dd>
            </div>
            {!isEditing && (
              <>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#172A3A]/60">Langkah Checklist</dt>
                  <dd className="font-medium text-[#172A3A] tabular-nums">
                    {draftChecklists.filter((c) => c.title.trim()).length} langkah
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#172A3A]/60">Dokumen Terunggah</dt>
                  <dd className="font-medium text-[#172A3A] tabular-nums">
                    {stagedDocs.filter((d) => d.status === 'UPLOADED').length} file
                  </dd>
                </div>
              </>
            )}
          </dl>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="w-full py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pekerjaan'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(true)}
              className="w-full py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 disabled:opacity-50"
            >
              Simpan sebagai Draft
            </button>
          </div>
        </aside>
      </div>

      {/* Confirm Template Replacement */}
      <WorkConfirmModal
        open={Boolean(templateConfirm)}
        title="Terapkan Template Layanan?"
        message={`Menerapkan template "${templateConfirm?.name}" akan mengganti daftar checklist awal dan rincian estimasi biaya modal pada formulir ini.`}
        confirmLabel="Ya, Terapkan Template"
        onConfirm={() => {
          if (templateConfirm) applyTemplateValues(templateConfirm);
          setTemplateConfirm(null);
        }}
        onClose={() => setTemplateConfirm(null)}
      />

      {/* Confirm Leave with Unsaved Changes */}
      <WorkConfirmModal
        open={leaveConfirmOpen}
        title="Tinggalkan Formulir?"
        message="Anda memiliki perubahan atau berkas yang belum disimpan. Jika keluar sekarang, perubahan belum tersimpan dan file baru di formulir akan dibersihkan."
        confirmLabel="Ya, Tinggalkan Halaman"
        danger
        onConfirm={() => void confirmLeaveAndCleanup()}
        onClose={() => setLeaveConfirmOpen(false)}
      />
    </div>
  );
}
