import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ClipboardList,
  Copy,
  FilePlus2,
  FileText,
  FolderOpen,
  GripVertical,
  History,
  ListChecks,
  MessageSquareText,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Printer,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { api, triggerBrowserDownload } from '../../lib/api';
import { buildSingleWorkSummaryPdfBytes } from '../../lib/workExport';
import {
  addDaysIso,
  formatIndonesianLongDate,
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
  normalizeWhitespaceAndCase,
} from '../../shared/domain';
import type {
  ChecklistStatus,
  EnrichedWorkItem,
  NotaryDocument,
  WorkActivity,
  WorkActivityEventType,
  WorkBlocker,
  WorkBlockerStatus,
  WorkBudgetRevision,
  WorkChecklistItem,
  WorkDataBundle,
  WorkDetailTabId,
  WorkDocumentVersion,
  WorkInvoicePrefillPayload,
  WorkNote,
  WorkNoteType,
  WorkProgressMode,
  WorkStatus,
} from '../../shared/types';
import {
  buildDuplicatedWorkDraftPayload,
  CHECKLIST_STATUS_LABELS,
  WORK_ACTIVITY_LABELS,
  WORK_NOTE_TYPE_LABELS,
  WORK_PRIORITY_LABELS,
  type WorkDuplicateSelectionOptions,
} from '../../shared/workDomain';
import {
  WorkBlockerBadge,
  WorkBudgetBar,
  WorkConfirmModal,
  WorkDeadlineBadge,
  WorkPriorityBadge,
  WorkStatusBadge,
} from './WorkBadges';
import { WorkDetailDocsTab } from './WorkDetailDocsTab';
import { WorkDetailFinanceTab } from './WorkDetailFinanceTab';
import { WorkMonthlyActivitySection } from '../monthly-report/WorkMonthlyActivitySection';

interface WorkDetailPageProps {
  bundle: WorkDataBundle;
  enriched: EnrichedWorkItem;
  initialTab?: WorkDetailTabId;
  onBack: () => void;
  onEditWork: (workId: string) => void;
  onDuplicateReady: (
    duplicateData: ReturnType<typeof buildDuplicatedWorkDraftPayload>,
  ) => void;
  onCreateDocumentFromWork: (prefill: WorkInvoicePrefillPayload) => void;
  onOpenExistingDocument: (doc: NotaryDocument) => void;
  onRefresh: () => Promise<void>;
}

const CHECKLIST_GROUP_OPTIONS = [
  { id: 'grp_persyaratan', name: 'Pengumpulan Persyaratan' },
  { id: 'grp_verifikasi', name: 'Verifikasi Data' },
  { id: 'grp_penyusunan', name: 'Penyusunan Dokumen' },
  { id: 'grp_admin', name: 'Proses Administrasi' },
  { id: 'grp_final', name: 'Review dan Finalisasi' },
  { id: 'grp_serah', name: 'Penyerahan Dokumen' },
];

function SortableChecklistRow({
  item,
  assigneeName,
  linkedDocs,
  canMoveUp,
  canMoveDown,
  onMove,
  onStatusChange,
  onEdit,
  onDelete,
  onGoToDocs,
}: {
  item: WorkChecklistItem;
  assigneeName: string;
  linkedDocs: Array<{ id: string; name: string; verified: boolean }>;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onStatusChange: (nextStatus: ChecklistStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
  onGoToDocs: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

  const verifiedCount = linkedDocs.filter((d) => d.verified).length;
  const needsVerifiedWarning =
    item.requiresVerification &&
    item.status !== 'NOT_APPLICABLE' &&
    verifiedCount === 0;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={`rounded-xl border p-3.5 bg-white transition-shadow ${
        isDragging
          ? 'border-[#12695E] shadow-md opacity-90 z-10'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            {...attributes}
            {...listeners}
            title="Seret untuk mengubah urutan"
            aria-label="Seret untuk mengubah urutan"
            className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-grab active:cursor-grabbing shrink-0 mt-0.5"
          >
            <GripVertical className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                {item.groupName}
              </span>
              {item.isRequired && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-red-50 text-[#991B1B] border border-red-200">
                  Wajib
                </span>
              )}
              {item.requiresVerification && (
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                  Perlu Dokumen Terverifikasi
                </span>
              )}
            </div>

            <p
              className={`text-sm font-semibold ${
                item.status === 'COMPLETED'
                  ? 'text-[#0E6245]'
                  : item.status === 'NOT_APPLICABLE'
                    ? 'text-slate-400 line-through'
                    : 'text-[#172A3A]'
              }`}
            >
              {item.title}
            </p>

            {item.description && (
              <p className="text-xs text-[#172A3A]/70 leading-relaxed">{item.description}</p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#172A3A]/65 pt-0.5">
              <span>PIC: {assigneeName}</span>
              <span>Target: {item.dueDate ? formatIndonesianShortDate(item.dueDate) : '—'}</span>
              {item.completedAt && (
                <span className="text-[#0E6245]">
                  Selesai: {formatIndonesianShortDate(item.completedAt.slice(0, 10))}
                </span>
              )}
            </div>

            {linkedDocs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {linkedDocs.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={onGoToDocs}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${
                      doc.verified
                        ? 'bg-emerald-50 text-[#0E6245] border-emerald-200'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    <FileText className="w-3 h-3" aria-hidden="true" />
                    <span className="truncate max-w-[160px]">{doc.name}</span>
                  </button>
                ))}
              </div>
            )}

            {needsVerifiedWarning && (
              <div className="inline-flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5 mt-1">
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Belum ada dokumen berstatus Terverifikasi Internal yang tertaut.</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex sm:hidden items-center gap-1">
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => onMove(-1)}
              aria-label="Naikkan urutan"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-35"
            >
              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => onMove(1)}
              aria-label="Turunkan urutan"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-35"
            >
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <select
            value={item.status}
            onChange={(e) => onStatusChange(e.target.value as ChecklistStatus)}
            aria-label={`Status checklist ${item.title}`}
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-[#172A3A]"
          >
            {(Object.keys(CHECKLIST_STATUS_LABELS) as ChecklistStatus[]).map((st) => (
              <option key={st} value={st}>
                {CHECKLIST_STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onEdit}
            title="Edit item checklist"
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Edit</span>
          </button>

          <button
            type="button"
            onClick={onDelete}
            title="Hapus item checklist"
            className="min-h-[38px] p-2 rounded-lg border border-red-200 text-[#991B1B] hover:bg-red-50"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function WorkDetailPage({
  bundle,
  enriched,
  initialTab,
  onBack,
  onEditWork,
  onDuplicateReady,
  onCreateDocumentFromWork,
  onOpenExistingDocument,
  onRefresh,
}: WorkDetailPageProps) {
  const { work } = enriched;
  const checklists = bundle.checklistsByWorkId[work.id] || [];
  const documents = bundle.documentsByWorkId[work.id] || [];
  const blockers = bundle.blockersByWorkId[work.id] || [];

  const [activeTab, setActiveTab] = useState<WorkDetailTabId>(initialTab || 'ringkasan');
  const [extras, setExtras] = useState<{
    notes: WorkNote[];
    activities: WorkActivity[];
    budgetRevisions: WorkBudgetRevision[];
    versionsByDocId: Record<string, WorkDocumentVersion[]>;
  }>({
    notes: [],
    activities: [],
    budgetRevisions: [],
    versionsByDocId: {},
  });
  const [loadingExtras, setLoadingExtras] = useState(true);
  const [statusBusy, setStatusBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Confirm modals
  const [completeWarningStatus, setCompleteWarningStatus] = useState<WorkStatus | null>(null);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);

  // Duplicate Modal
  const [dupModalOpen, setDupModalOpen] = useState(false);
  const [dupOptions, setDupOptions] = useState<WorkDuplicateSelectionOptions>({
    newWorkName: `${work.workName} (Salinan)`,
    copyService: true,
    copyDescription: true,
    copyWorkflow: true,
    copyChecklists: true,
    copyEstimatedCosts: true,
    copyServiceValue: true,
    copyFolderStructure: true,
    copyReminderConfig: true,
    copyClientBasicInfo: false,
    explicitDocumentIdsToLink: [],
  });

  // Single Work Summary PDF Modal
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfToggles, setPdfToggles] = useState({
    includeFinancial: true,
    includeCapitalCosts: true,
    includeInternalNotes: false,
  });
  const [pdfBusy, setPdfBusy] = useState(false);

  // Checklist Tab State
  const [manualModeDraft, setManualModeDraft] = useState<WorkProgressMode>(work.progressMode);
  const [manualPctDraft, setManualPctDraft] = useState<number>(work.manualProgress || 0);
  const [manualNoteDraft, setManualNoteDraft] = useState<string>(work.manualProgressNote || '');
  const [savingProgressMode, setSavingProgressMode] = useState(false);

  const [checklistModalOpen, setChecklistModalOpen] = useState(false);
  const [editingChecklist, setEditingChecklist] = useState<WorkChecklistItem | null>(null);
  const [chkForm, setChkForm] = useState({
    groupId: 'grp_persyaratan',
    groupName: 'Pengumpulan Persyaratan',
    title: '',
    description: '',
    isRequired: true,
    requiresVerification: false,
    status: 'NOT_STARTED' as ChecklistStatus,
    assigneeId: work.assigneeId || '',
    dueDate: '',
    notes: '',
  });
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [deletingChecklistId, setDeletingChecklistId] = useState<string | null>(null);
  const [selectedTplForChecklist, setSelectedTplForChecklist] = useState('');
  const [applyingTplChecklist, setApplyingTplChecklist] = useState(false);

  // Activities Filter State
  const [actSearch, setActSearch] = useState('');
  const [actTypeFilter, setActTypeFilter] = useState<'ALL' | WorkActivityEventType>('ALL');

  // Notes & Blockers State
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<WorkNote | null>(null);
  const [noteForm, setNoteForm] = useState({
    title: '',
    content: '',
    noteType: 'GENERAL' as WorkNoteType,
    noteDate: getJakartaTodayIso(),
    isPinned: false,
  });
  const [savingNote, setSavingNote] = useState(false);

  const [blockerModalOpen, setBlockerModalOpen] = useState(false);
  const [editingBlocker, setEditingBlocker] = useState<WorkBlocker | null>(null);
  const [blockerForm, setBlockerForm] = useState({
    title: '',
    description: '',
    cause: '',
    occurredDate: getJakartaTodayIso(),
    assigneeId: work.assigneeId || '',
    followUpPlan: '',
    targetResolutionDate: '',
    status: 'OPEN' as WorkBlockerStatus,
  });
  const [savingBlocker, setSavingBlocker] = useState(false);

  const loadExtras = useCallback(async () => {
    setLoadingExtras(true);
    try {
      const data = await api.getWorkDetailExtras(work.id);
      setExtras(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat riwayat pekerjaan.');
    } finally {
      setLoadingExtras(false);
    }
  }, [work.id]);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setManualModeDraft(work.progressMode);
    setManualPctDraft(work.manualProgress || 0);
    setManualNoteDraft(work.manualProgressNote || '');
  }, [work.progressMode, work.manualProgress, work.manualProgressNote]);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  const handleFullRefresh = useCallback(async () => {
    await onRefresh();
    await loadExtras();
  }, [onRefresh, loadExtras]);

  const workflowStatuses = useMemo(() => {
    const wf = bundle.workflows.find((w) => w.id === work.workflowId);
    const active = bundle.statuses.filter((s) => s.isActive);
    if (!wf || wf.statusIds.length === 0) {
      return [...active].sort((a, b) => a.sortOrder - b.sortOrder);
    }
    const orderMap = new Map(wf.statusIds.map((id, i) => [id, i]));
    return [...active].sort(
      (a, b) => (orderMap.get(a.id) ?? 99 + a.sortOrder) - (orderMap.get(b.id) ?? 99 + b.sortOrder),
    );
  }, [bundle.statuses, bundle.workflows, work.workflowId]);

  const assigneeMap = useMemo(
    () => new Map(bundle.assignees.map((a) => [a.id, a.name])),
    [bundle.assignees],
  );

  const docsById = useMemo(
    () => new Map(documents.map((d) => [d.id, d])),
    [documents],
  );

  const sortedChecklists = useMemo(
    () => [...checklists].sort((a, b) => a.sortOrder - b.sortOrder),
    [checklists],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const performStatusChange = async (nextStatus: WorkStatus) => {
    setStatusBusy(true);
    setErrorMsg(null);
    try {
      await api.changeWorkStatus({
        workId: work.id,
        newStatusId: nextStatus.id,
        newStatusName: nextStatus.name,
        newClassification: nextStatus.classification,
        previousStatusName: enriched.status.name,
      });
      setNoticeMsg(`Status pekerjaan diubah menjadi "${nextStatus.name}".`);
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleStatusSelect = (nextStatusId: string) => {
    if (nextStatusId === work.statusId) return;
    const target = bundle.statuses.find((s) => s.id === nextStatusId);
    if (!target) return;

    if (
      target.classification === 'COMPLETED' &&
      bundle.settings.requireVerificationBeforeComplete &&
      (enriched.requiredIncompleteCount > 0 ||
        enriched.docPendingCount > 0 ||
        enriched.docRevisionCount > 0)
    ) {
      setCompleteWarningStatus(target);
      return;
    }

    void performStatusChange(target);
  };

  const handleConfirmDuplicate = () => {
    const defaultWf =
      bundle.workflows.find((w) => w.isDefault) || bundle.workflows[0];
    if (!defaultWf) return;
    const payload = buildDuplicatedWorkDraftPayload(
      work,
      checklists,
      dupOptions,
      defaultWf,
      getJakartaTodayIso(),
    );
    setDupModalOpen(false);
    onDuplicateReady(payload);
  };

  const handleDownloadSummaryPdf = async () => {
    setPdfBusy(true);
    try {
      const bytes = await buildSingleWorkSummaryPdfBytes({
        profile: bundle.profile,
        enriched,
        checklists: sortedChecklists,
        documents,
        blockers,
        notes: extras.notes,
        toggles: pdfToggles,
      });
      const safeNum = work.workNumber.replace(/[/\\:*?"<>|]+/g, '-');
      triggerBrowserDownload(
        new Blob([bytes as BlobPart], { type: 'application/pdf' }),
        `Ringkasan-${safeNum}.pdf`,
      );
      setPdfModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat PDF ringkasan.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleToggleArchive = async () => {
    setArchiveBusy(true);
    setErrorMsg(null);
    try {
      await api.archiveOrRestoreWork({
        workId: work.id,
        archive: !work.isArchived,
      });
      setArchiveConfirmOpen(false);
      await handleFullRefresh();
      setNoticeMsg(
        work.isArchived
          ? 'Pekerjaan dipulihkan ke daftar aktif.'
          : 'Pekerjaan dipindahkan ke Arsip Pekerjaan.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status arsip.');
    } finally {
      setArchiveBusy(false);
    }
  };

  // Checklist handlers
  const handleSaveProgressMode = async () => {
    setSavingProgressMode(true);
    setErrorMsg(null);
    try {
      await api.updateWorkManualProgress({
        workId: work.id,
        progressMode: manualModeDraft,
        manualProgress: manualModeDraft === 'MANUAL' ? manualPctDraft : 0,
        note: manualNoteDraft,
      });
      setNoticeMsg('Mode perhitungan progres diperbarui.');
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui mode progres.');
    } finally {
      setSavingProgressMode(false);
    }
  };

  const openChecklistModal = (item?: WorkChecklistItem) => {
    if (item) {
      setEditingChecklist(item);
      setChkForm({
        groupId: item.groupId,
        groupName: item.groupName,
        title: item.title,
        description: item.description,
        isRequired: item.isRequired,
        requiresVerification: item.requiresVerification,
        status: item.status,
        assigneeId: item.assigneeId,
        dueDate: item.dueDate,
        notes: item.notes,
      });
    } else {
      setEditingChecklist(null);
      setChkForm({
        groupId: 'grp_persyaratan',
        groupName: 'Pengumpulan Persyaratan',
        title: '',
        description: '',
        isRequired: true,
        requiresVerification: false,
        status: 'NOT_STARTED',
        assigneeId: work.assigneeId || '',
        dueDate: '',
        notes: '',
      });
    }
    setChecklistModalOpen(true);
  };

  const handleSaveChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chkForm.title.trim()) return;
    setSavingChecklist(true);
    setErrorMsg(null);
    try {
      await api.saveChecklistItem({
        id: editingChecklist?.id,
        workId: work.id,
        groupId: chkForm.groupId,
        groupName: chkForm.groupName,
        title: chkForm.title.trim(),
        description: chkForm.description.trim(),
        isRequired: chkForm.isRequired,
        requiresVerification: chkForm.requiresVerification,
        status: chkForm.status,
        assigneeId: chkForm.assigneeId,
        dueDate: chkForm.dueDate,
        notes: chkForm.notes.trim(),
        documentRefs: editingChecklist?.documentRefs || [],
        sortOrder: editingChecklist?.sortOrder ?? sortedChecklists.length + 1,
      });
      setChecklistModalOpen(false);
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan item checklist.');
    } finally {
      setSavingChecklist(false);
    }
  };

  const handleQuickChecklistStatus = async (
    item: WorkChecklistItem,
    nextStatus: ChecklistStatus,
  ) => {
    setErrorMsg(null);
    try {
      await api.saveChecklistItem({
        id: item.id,
        workId: work.id,
        groupId: item.groupId,
        groupName: item.groupName,
        title: item.title,
        description: item.description,
        isRequired: item.isRequired,
        requiresVerification: item.requiresVerification,
        status: nextStatus,
        assigneeId: item.assigneeId,
        dueDate: item.dueDate,
        notes: item.notes,
        documentRefs: item.documentRefs,
        sortOrder: item.sortOrder,
      });
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status checklist.');
    }
  };

  const handleReorderChecklistList = async (nextOrdered: WorkChecklistItem[]) => {
    try {
      await api.reorderChecklists(
        work.id,
        nextOrdered.map((it, idx) => ({
          id: it.id,
          groupId: it.groupId,
          groupName: it.groupName,
          sortOrder: idx + 1,
        })),
      );
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengubah urutan checklist.');
    }
  };

  const handleChecklistDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = sortedChecklists.findIndex((c) => c.id === String(active.id));
    const newIdx = sortedChecklists.findIndex((c) => c.id === String(over.id));
    if (oldIdx < 0 || newIdx < 0) return;
    const next = arrayMove(sortedChecklists, oldIdx, newIdx);
    void handleReorderChecklistList(next);
  };

  const handleApplyChecklistTemplate = async () => {
    const tpl = bundle.templates.find((t) => t.id === selectedTplForChecklist);
    if (!tpl || tpl.checklistItems.length === 0) return;
    setApplyingTplChecklist(true);
    setErrorMsg(null);
    try {
      await api.applyChecklistTemplateItems(
        work.id,
        tpl.checklistItems,
        work.assigneeId,
        work.receivedDate,
      );
      setSelectedTplForChecklist('');
      setNoticeMsg(`Checklist dari template "${tpl.name}" berhasil ditambahkan.`);
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menerapkan checklist template.');
    } finally {
      setApplyingTplChecklist(false);
    }
  };

  // Notes & Blockers handlers
  const openNoteModal = (note?: WorkNote) => {
    if (note) {
      setEditingNote(note);
      setNoteForm({
        title: note.title,
        content: note.content,
        noteType: note.noteType,
        noteDate: note.noteDate,
        isPinned: note.isPinned,
      });
    } else {
      setEditingNote(null);
      setNoteForm({
        title: '',
        content: '',
        noteType: 'GENERAL',
        noteDate: getJakartaTodayIso(),
        isPinned: false,
      });
    }
    setNoteModalOpen(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteForm.title.trim() && !noteForm.content.trim()) return;
    setSavingNote(true);
    setErrorMsg(null);
    try {
      await api.saveWorkNote({
        id: editingNote?.id,
        workId: work.id,
        title: noteForm.title.trim() || WORK_NOTE_TYPE_LABELS[noteForm.noteType],
        content: noteForm.content.trim(),
        noteType: noteForm.noteType,
        noteDate: noteForm.noteDate,
        isPinned: noteForm.isPinned,
      });
      setNoteModalOpen(false);
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan catatan.');
    } finally {
      setSavingNote(false);
    }
  };

  const openBlockerModal = (blk?: WorkBlocker) => {
    if (blk) {
      setEditingBlocker(blk);
      setBlockerForm({
        title: blk.title,
        description: blk.description,
        cause: blk.cause,
        occurredDate: blk.occurredDate,
        assigneeId: blk.assigneeId,
        followUpPlan: blk.followUpPlan,
        targetResolutionDate: blk.targetResolutionDate,
        status: blk.status,
      });
    } else {
      setEditingBlocker(null);
      setBlockerForm({
        title: '',
        description: '',
        cause: '',
        occurredDate: getJakartaTodayIso(),
        assigneeId: work.assigneeId || '',
        followUpPlan: '',
        targetResolutionDate: addDaysIso(getJakartaTodayIso(), 3),
        status: 'OPEN',
      });
    }
    setBlockerModalOpen(true);
  };

  const handleSaveBlocker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockerForm.title.trim()) return;
    setSavingBlocker(true);
    setErrorMsg(null);
    try {
      await api.saveWorkBlocker({
        id: editingBlocker?.id,
        workId: work.id,
        title: blockerForm.title.trim(),
        description: blockerForm.description.trim(),
        cause: blockerForm.cause.trim(),
        occurredDate: blockerForm.occurredDate,
        assigneeId: blockerForm.assigneeId,
        followUpPlan: blockerForm.followUpPlan.trim(),
        targetResolutionDate: blockerForm.targetResolutionDate,
        status: blockerForm.status,
      });
      setBlockerModalOpen(false);
      await handleFullRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan kendala.');
    } finally {
      setSavingBlocker(false);
    }
  };

  const filteredActivities = useMemo(() => {
    const q = normalizeWhitespaceAndCase(actSearch);
    return extras.activities.filter((act) => {
      if (actTypeFilter !== 'ALL' && act.eventType !== actTypeFilter) return false;
      if (q) {
        const hay = normalizeWhitespaceAndCase(
          `${WORK_ACTIVITY_LABELS[act.eventType]} ${act.description} ${act.actorName} ${act.previousValue} ${act.newValue}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [extras.activities, actSearch, actTypeFilter]);

  const TABS: Array<{ id: WorkDetailTabId; label: string; count?: number }> = [
    { id: 'ringkasan', label: 'Ringkasan' },
    { id: 'checklist', label: 'Checklist & Progress', count: sortedChecklists.length },
    { id: 'dokumen', label: 'Dokumen Pendukung', count: enriched.docTotalCount },
    { id: 'keuangan', label: 'Keuangan & Biaya Modal' },
    { id: 'aktivitas', label: 'Riwayat Aktivitas', count: extras.activities.length },
    { id: 'catatan', label: 'Catatan & Kendala', count: blockers.length + extras.notes.length },
  ];

  const handlePrefillInvoice = (type: 'INVOICE' | 'KWITANSI') => {
    const val = enriched.financialSummary.effectiveServiceValue;
    onCreateDocumentFromWork({
      workId: work.id,
      workNumber: work.workNumber,
      workName: work.workName,
      type,
      clientName: work.clientSnapshot.name,
      subject: work.workName,
      lineItems: [{ description: work.workName, amount: val > 0 ? val : 0 }],
      estimatedCostItems: work.estimatedCostItems.map((it) => ({
        id: it.id,
        categoryId: it.categoryId,
        categoryName: it.categoryName,
        amount: it.amount,
        note: it.note,
      })),
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Workspace Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Daftar Pekerjaan</span>
              </button>
              <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-md bg-slate-100 text-[#172A3A] tabular-nums">
                {work.workNumber}
              </span>
              {work.isDraft && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900">
                  Draft
                </span>
              )}
              {work.isArchived && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-slate-200 text-slate-800">
                  Diarsipkan
                </span>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-[#172A3A] leading-snug break-words">
              {work.workName}
            </h1>

            <div className="flex flex-wrap items-center gap-2">
              <WorkStatusBadge status={enriched.status} />
              <WorkPriorityBadge priority={work.priority} />
              <WorkDeadlineBadge
                classification={enriched.deadlineStatus}
                daysToDeadline={enriched.daysToDeadline}
              />
              <WorkBlockerBadge count={enriched.openBlockerCount} />
              <span className="text-xs text-[#172A3A]/70">
                Layanan: <strong className="text-[#172A3A]">{work.workCategoryNameSnapshot}</strong>
              </span>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={work.statusId}
              disabled={statusBusy}
              onChange={(e) => handleStatusSelect(e.target.value)}
              aria-label="Ubah status pekerjaan"
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#172A3A]"
            >
              {workflowStatuses.map((s) => (
                <option key={s.id} value={s.id}>
                  Status: {s.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onEditWork(work.id)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDupOptions((prev) => ({
                  ...prev,
                  newWorkName: `${work.workName} (Salinan)`,
                  explicitDocumentIdsToLink: [],
                }));
                setDupModalOpen(true);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Duplikasi</span>
            </button>

            <button
              type="button"
              onClick={() => setPdfModalOpen(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>PDF Ringkasan</span>
            </button>

            <button
              type="button"
              onClick={() => setArchiveConfirmOpen(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              {work.isArchived ? (
                <>
                  <ArchiveRestore className="w-3.5 h-3.5 text-[#12695E]" aria-hidden="true" />
                  <span>Pulihkan</span>
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Arsipkan</span>
                </>
              )}
            </button>
          </div>
        </div>

        {(errorMsg || noticeMsg) && (
          <div className="space-y-2">
            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#991B1B] flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </span>
                <button type="button" onClick={() => setErrorMsg(null)} className="underline">
                  Tutup
                </button>
              </div>
            )}
            {noticeMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#0E6245] flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{noticeMsg}</span>
                </span>
                <button type="button" onClick={() => setNoticeMsg(null)} className="underline">
                  Tutup
                </button>
              </div>
            )}
          </div>
        )}

        {/* Sub-tab navigation */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200">
          {TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#172A3A] text-white'
                    : 'bg-slate-100/80 text-[#172A3A]/75 hover:bg-slate-200/70'
                }`}
              >
                <span>{t.label}</span>
                {typeof t.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-[#172A3A]'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: RINGKASAN */}
      {activeTab === 'ringkasan' && (
        <div className="space-y-5">
          {/* Quick Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2">
              <p className="text-xs font-medium text-[#172A3A]/65">Progress Pekerjaan</p>
              <p className="text-2xl font-bold text-[#12695E] tabular-nums">
                {enriched.progressPercent}%
              </p>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-[#12695E]"
                  style={{ width: `${enriched.progressPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-[#172A3A]/60">
                {work.progressMode === 'MANUAL'
                  ? 'Mode manual aktif'
                  : `${enriched.progressCompletedCount} dari ${enriched.progressApplicableCount} langkah selesai`}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-1.5">
              <p className="text-xs font-medium text-[#172A3A]/65">Kelengkapan Dokumen</p>
              <p className="text-2xl font-bold text-[#172A3A] tabular-nums">
                {enriched.docVerifiedCount}/{enriched.docTotalCount}
              </p>
              <p className="text-[11px] text-[#172A3A]/65">
                {enriched.docPendingCount} menunggu review · {enriched.docRevisionCount} perlu revisi
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-1.5">
              <p className="text-xs font-medium text-[#172A3A]/65">Nilai Jasa & Penagihan</p>
              <p className="text-xl font-bold text-[#172A3A] tabular-nums">
                {formatRupiah(enriched.financialSummary.effectiveServiceValue)}
              </p>
              <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                Invoice Final: {formatRupiah(enriched.financialSummary.totalInvoiceFinal)} · Sisa
                Piutang: {formatRupiah(enriched.financialSummary.remainingReceivable)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2">
              <p className="text-xs font-medium text-[#172A3A]/65">Anggaran vs Biaya Modal</p>
              <WorkBudgetBar summary={enriched.financialSummary} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Details */}
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#172A3A]">
                    Informasi Utama & Klien
                  </h2>
                  <button
                    type="button"
                    onClick={() => onEditWork(work.id)}
                    className="text-xs font-medium text-[#12695E] hover:underline"
                  >
                    Ubah Detail
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[#172A3A]/60">Nama Klien / Perusahaan</p>
                    <p className="font-semibold text-[#172A3A] mt-0.5">
                      {work.clientSnapshot.name || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#172A3A]/60">Kontak Person & Telepon</p>
                    <p className="font-medium text-[#172A3A] mt-0.5">
                      {work.clientSnapshot.contactPerson || '—'}
                      {work.clientSnapshot.phone ? ` · ${work.clientSnapshot.phone}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#172A3A]/60">PIC Internal</p>
                    <p className="font-semibold text-[#172A3A] mt-0.5">
                      {enriched.assignee?.name || 'Belum Ditugaskan'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#172A3A]/60">Workflow</p>
                    <p className="font-medium text-[#172A3A] mt-0.5">
                      {work.workflowSnapshot.name}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#172A3A]/60">Tanggal Masuk</p>
                    <p className="font-medium text-[#172A3A] mt-0.5 tabular-nums">
                      {formatIndonesianLongDate(work.receivedDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#172A3A]/60">Target Penyelesaian</p>
                    <p className="font-medium text-[#172A3A] mt-0.5 tabular-nums">
                      {work.targetDate
                        ? formatIndonesianLongDate(work.targetDate)
                        : 'Belum ditetapkan'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#172A3A]/60">Jadwal Follow-Up</p>
                    <p className="font-medium text-[#172A3A] mt-0.5 tabular-nums">
                      {work.followUpDate
                        ? formatIndonesianShortDate(work.followUpDate)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#172A3A]/60">Durasi Berjalan / Selesai</p>
                    <p className="font-medium text-[#172A3A] mt-0.5 tabular-nums">
                      {enriched.durationDays} hari
                      {work.completedAt
                        ? ` (Selesai ${formatIndonesianShortDate(work.completedAt)})`
                        : ''}
                    </p>
                  </div>
                </div>

                {work.description && (
                  <div className="pt-3 border-t border-slate-100">
                    <p className="text-xs font-medium text-[#172A3A]/65 mb-1">
                      Deskripsi Pekerjaan
                    </p>
                    <p className="text-xs text-[#172A3A]/85 leading-relaxed whitespace-pre-wrap">
                      {work.description}
                    </p>
                  </div>
                )}

                {work.specialInstructions && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3">
                    <p className="text-[11px] font-semibold text-amber-900 mb-0.5">
                      Instruksi Khusus
                    </p>
                    <p className="text-xs text-amber-900/90 whitespace-pre-wrap">
                      {work.specialInstructions}
                    </p>
                  </div>
                )}
              </div>

              <WorkMonthlyActivitySection
                workId={work.id}
                workName={work.workName}
                clientName={work.clientSnapshot.name}
              />

              {/* Incomplete Checklists Preview */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#172A3A]">
                    Tahapan Belum Selesai
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('checklist')}
                    className="text-xs font-medium text-[#12695E] hover:underline"
                  >
                    Kelola Semua ({sortedChecklists.length})
                  </button>
                </div>
                {sortedChecklists.filter(
                  (c) => c.status !== 'COMPLETED' && c.status !== 'NOT_APPLICABLE',
                ).length === 0 ? (
                  <p className="text-xs text-[#172A3A]/60 py-2">
                    Seluruh checklist pekerjaan ini telah selesai atau belum ditambahkan.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sortedChecklists
                      .filter(
                        (c) => c.status !== 'COMPLETED' && c.status !== 'NOT_APPLICABLE',
                      )
                      .slice(0, 5)
                      .map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#172A3A] truncate">{c.title}</p>
                            <p className="text-[11px] text-[#172A3A]/60">
                              {c.groupName} · {CHECKLIST_STATUS_LABELS[c.status]}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleQuickChecklistStatus(c, 'COMPLETED')}
                            className="px-2.5 py-1 rounded-lg bg-[#12695E]/10 text-[#12695E] font-medium hover:bg-[#12695E]/20 shrink-0"
                          >
                            Tandai Selesai
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Quick Actions & Previews */}
            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
                <h2 className="text-base font-semibold text-[#172A3A]">Aksi Cepat</h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('checklist');
                      openChecklistModal();
                    }}
                    className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-[#172A3A] inline-flex items-center gap-2"
                  >
                    <ListChecks className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                    <span>+ Checklist</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('dokumen')}
                    className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-[#172A3A] inline-flex items-center gap-2"
                  >
                    <FolderOpen className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                    <span>Unggah Dokumen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrefillInvoice('INVOICE')}
                    className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#12695E] text-white hover:bg-[#0E544B] text-xs font-medium inline-flex items-center gap-2"
                  >
                    <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                    <span>+ Buat Invoice</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('catatan');
                      openBlockerModal();
                    }}
                    className="min-h-[44px] px-3 py-2.5 rounded-xl border border-red-200 text-[#991B1B] hover:bg-red-50 text-xs font-medium inline-flex items-center gap-2"
                  >
                    <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                    <span>Catat Kendala</span>
                  </button>
                </div>
              </div>

              {/* Recent Documents */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#172A3A]">Dokumen Terbaru</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('dokumen')}
                    className="text-xs font-medium text-[#12695E] hover:underline"
                  >
                    Buka Folder
                  </button>
                </div>
                {documents.filter((d) => !d.isArchived).length === 0 ? (
                  <p className="text-xs text-[#172A3A]/60">Belum ada dokumen pendukung diunggah.</p>
                ) : (
                  <div className="space-y-2">
                    {documents
                      .filter((d) => !d.isArchived)
                      .slice(0, 4)
                      .map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#172A3A] truncate">{doc.displayName}</p>
                            <p className="text-[11px] text-[#172A3A]/60">
                              v{doc.currentVersionNumber} · {doc.categoryNameSnapshot}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                              doc.verificationStatus === 'VERIFIED_INTERNAL'
                                ? 'bg-emerald-100 text-[#0E6245]'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {doc.verificationStatus === 'VERIFIED_INTERNAL'
                              ? 'Terverifikasi'
                              : 'Review'}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Latest Activity */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#172A3A]">Aktivitas Terbaru</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('aktivitas')}
                    className="text-xs font-medium text-[#12695E] hover:underline"
                  >
                    Semua Aktivitas
                  </button>
                </div>
                {loadingExtras ? (
                  <p className="text-xs text-[#172A3A]/55">Memuat aktivitas...</p>
                ) : extras.activities.length === 0 ? (
                  <p className="text-xs text-[#172A3A]/55">Belum ada catatan aktivitas.</p>
                ) : (
                  <div className="space-y-2">
                    {extras.activities.slice(0, 5).map((act) => (
                      <div key={act.id} className="text-xs border-l-2 border-[#12695E]/40 pl-3 py-0.5">
                        <p className="font-medium text-[#172A3A]">{act.description}</p>
                        <p className="text-[11px] text-[#172A3A]/60">
                          {act.actorName} · {formatIndonesianShortDate(act.createdAt.slice(0, 10))}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CHECKLIST & PROGRESS */}
      {activeTab === 'checklist' && (
        <div className="space-y-5">
          {/* Progress Mode Panel */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#172A3A]">
                  Mode Perhitungan Progress Pekerjaan
                </h2>
                <p className="text-xs text-[#172A3A]/65">
                  Otomatis menghitung proporsi checklist selesai (status N/A dikecualikan). Mode
                  manual cocok untuk estimasi progres langsung.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-lg font-bold text-[#12695E] tabular-nums">
                  {enriched.progressPercent}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#172A3A]/75 mb-1">
                  Mode Progress
                </label>
                <select
                  value={manualModeDraft}
                  onChange={(e) => setManualModeDraft(e.target.value as WorkProgressMode)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A]"
                >
                  <option value="AUTOMATIC">Otomatis dari Checklist</option>
                  <option value="MANUAL">Manual (Override)</option>
                </select>
              </div>

              {manualModeDraft === 'MANUAL' && (
                <>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-medium text-[#172A3A]/75 mb-1">
                      Persentase Manual (0–100%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={manualPctDraft}
                      onChange={(e) =>
                        setManualPctDraft(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs tabular-nums"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-xs font-medium text-[#172A3A]/75 mb-1">
                      Catatan Progress Manual
                    </label>
                    <input
                      type="text"
                      value={manualNoteDraft}
                      onChange={(e) => setManualNoteDraft(e.target.value)}
                      placeholder="Contoh: Menunggu SK AHU terbit..."
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                </>
              )}

              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={savingProgressMode}
                  onClick={handleSaveProgressMode}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B] disabled:opacity-50"
                >
                  {savingProgressMode ? 'Menyimpan...' : 'Simpan Mode'}
                </button>
              </div>
            </div>
          </div>

          {/* Checklist Toolbar & List */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#172A3A]">
                  Daftar Tahapan & Checklist ({sortedChecklists.length})
                </h2>
                <p className="text-xs text-[#172A3A]/65">
                  Seret item pada desktop atau gunakan panah atas/bawah di mobile untuk mengatur urutan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedTplForChecklist}
                    onChange={(e) => setSelectedTplForChecklist(e.target.value)}
                    aria-label="Pilih template untuk ditambahkan"
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-[#172A3A]"
                  >
                    <option value="">+ Terapkan Template Checklist...</option>
                    {bundle.templates
                      .filter((t) => t.isActive && t.checklistItems.length > 0)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.checklistItems.length} item)
                        </option>
                      ))}
                  </select>
                  {selectedTplForChecklist && (
                    <button
                      type="button"
                      disabled={applyingTplChecklist}
                      onClick={handleApplyChecklistTemplate}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-medium hover:bg-slate-900 disabled:opacity-50"
                    >
                      {applyingTplChecklist ? 'Memproses...' : 'Tambahkan'}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openChecklistModal()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B] inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Tambah Checklist</span>
                </button>
              </div>
            </div>

            {sortedChecklists.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
                <ClipboardList className="w-8 h-8 mx-auto text-slate-400" aria-hidden="true" />
                <p className="text-sm font-medium text-[#172A3A]">Belum ada checklist pekerjaan</p>
                <p className="text-xs text-[#172A3A]/65">
                  Tambahkan checklist secara manual atau terapkan dari template layanan di atas.
                </p>
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleChecklistDragEnd}
              >
                <SortableContext
                  items={sortedChecklists.map((c) => c.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2.5">
                    {sortedChecklists.map((item, idx) => {
                      const linkedDocs = (item.documentRefs || [])
                        .map((docId) => docsById.get(docId))
                        .filter(Boolean)
                        .map((d) => ({
                          id: d!.id,
                          name: d!.displayName,
                          verified: d!.verificationStatus === 'VERIFIED_INTERNAL',
                        }));

                      return (
                        <SortableChecklistRow
                          key={item.id}
                          item={item}
                          assigneeName={
                            assigneeMap.get(item.assigneeId) ||
                            enriched.assignee?.name ||
                            'Belum Ditugaskan'
                          }
                          linkedDocs={linkedDocs}
                          canMoveUp={idx > 0}
                          canMoveDown={idx < sortedChecklists.length - 1}
                          onMove={(dir) => {
                            const next = arrayMove(sortedChecklists, idx, idx + dir);
                            void handleReorderChecklistList(next);
                          }}
                          onStatusChange={(nextSt) => handleQuickChecklistStatus(item, nextSt)}
                          onEdit={() => openChecklistModal(item)}
                          onDelete={() => setDeletingChecklistId(item.id)}
                          onGoToDocs={() => setActiveTab('dokumen')}
                        />
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DOKUMEN PENDUKUNG */}
      {activeTab === 'dokumen' && (
        <WorkDetailDocsTab
          bundle={bundle}
          work={work}
          documents={documents}
          checklists={sortedChecklists}
          versionsByDocId={extras.versionsByDocId}
          onRefresh={handleFullRefresh}
        />
      )}

      {/* TAB 4: KEUANGAN & BIAYA MODAL */}
      {activeTab === 'keuangan' && (
        <WorkDetailFinanceTab
          bundle={bundle}
          enriched={enriched}
          budgetRevisions={extras.budgetRevisions}
          onCreateDocumentFromWork={onCreateDocumentFromWork}
          onOpenExistingDocument={onOpenExistingDocument}
          onRefresh={handleFullRefresh}
        />
      )}

      {/* TAB 5: RIWAYAT AKTIVITAS */}
      {activeTab === 'aktivitas' && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">
                Log Aktivitas Pekerjaan (Append-Only)
              </h2>
              <p className="text-xs text-[#172A3A]/65">
                Rekam jejak otomatis perubahan status, dokumen, checklist, keuangan, dan kendala.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={actSearch}
                onChange={(e) => setActSearch(e.target.value)}
                placeholder="Cari aktivitas..."
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
              <select
                value={actTypeFilter}
                onChange={(e) =>
                  setActTypeFilter(e.target.value as 'ALL' | WorkActivityEventType)
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-[#172A3A]"
              >
                <option value="ALL">Semua Jenis Event</option>
                {(Object.keys(WORK_ACTIVITY_LABELS) as WorkActivityEventType[]).map((k) => (
                  <option key={k} value={k}>
                    {WORK_ACTIVITY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loadingExtras ? (
            <p className="text-xs text-[#172A3A]/60 py-6 text-center">Memuat log aktivitas...</p>
          ) : filteredActivities.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#172A3A]/60 space-y-1">
              <History className="w-7 h-7 mx-auto text-slate-300" aria-hidden="true" />
              <p>Belum ada aktivitas yang cocok dengan filter.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredActivities.map((act) => (
                <div
                  key={act.id}
                  className="rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-semibold text-[#172A3A]">
                        {WORK_ACTIVITY_LABELS[act.eventType] || act.eventType}
                      </span>
                      <span className="text-xs font-medium text-[#172A3A]/75">
                        oleh {act.actorName || 'Sistem'}
                      </span>
                    </div>
                    <p className="text-sm text-[#172A3A]">{act.description}</p>
                    {(act.previousValue || act.newValue) && (
                      <p className="text-[11px] text-[#172A3A]/65">
                        {act.previousValue && <span>Sebelumnya: {act.previousValue}</span>}
                        {act.previousValue && act.newValue && <span> → </span>}
                        {act.newValue && <span>Baru: {act.newValue}</span>}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] text-[#172A3A]/55 tabular-nums shrink-0">
                    {formatIndonesianShortDate(act.createdAt.slice(0, 10))} ·{' '}
                    {act.createdAt.slice(11, 16)} UTC
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: CATATAN & KENDALA */}
      {activeTab === 'catatan' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Kendala / Blockers */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#172A3A]">
                  Kendala / Hambatan ({blockers.length})
                </h2>
                <p className="text-xs text-[#172A3A]/65">
                  Pantau penyebab hambatan, tindak lanjut, dan target penyelesaian kendala.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openBlockerModal()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#991B1B] text-white text-xs font-medium hover:bg-red-900 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Catat Kendala</span>
              </button>
            </div>

            {blockers.length === 0 ? (
              <p className="text-xs text-[#172A3A]/60 py-6 text-center">
                Tidak ada kendala tercatat pada pekerjaan ini.
              </p>
            ) : (
              <div className="space-y-3">
                {blockers.map((blk) => (
                  <div
                    key={blk.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      blk.status === 'RESOLVED'
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-red-200 bg-red-50/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold mb-1 ${
                            blk.status === 'RESOLVED'
                              ? 'bg-emerald-100 text-[#0E6245]'
                              : blk.status === 'IN_PROGRESS'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-[#991B1B]'
                          }`}
                        >
                          {blk.status === 'RESOLVED'
                            ? 'Terselesaikan'
                            : blk.status === 'IN_PROGRESS'
                              ? 'Sedang Ditangani'
                              : 'Terbuka (Open)'}
                        </span>
                        <p className="text-sm font-semibold text-[#172A3A]">{blk.title}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openBlockerModal(blk)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#172A3A]"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.deleteWorkBlocker(work.id, blk.id);
                            await handleFullRefresh();
                          }}
                          className="p-1.5 rounded-lg border border-red-200 bg-white text-[#991B1B]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {blk.cause && (
                      <p className="text-xs text-[#172A3A]/80">
                        <strong>Penyebab:</strong> {blk.cause}
                      </p>
                    )}
                    {blk.followUpPlan && (
                      <p className="text-xs text-[#172A3A]/80">
                        <strong>Rencana Tindak Lanjut:</strong> {blk.followUpPlan}
                      </p>
                    )}
                    <p className="text-[11px] text-[#172A3A]/60 tabular-nums">
                      Terjadi: {formatIndonesianShortDate(blk.occurredDate)} · PIC:{' '}
                      {assigneeMap.get(blk.assigneeId) || '—'}
                      {blk.targetResolutionDate
                        ? ` · Target: ${formatIndonesianShortDate(blk.targetResolutionDate)}`
                        : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Catatan Pekerjaan */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#172A3A]">
                  Catatan Pekerjaan ({extras.notes.length})
                </h2>
                <p className="text-xs text-[#172A3A]/65">
                  Komunikasi klien, keputusan internal, dan catatan tindak lanjut.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNoteModal()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B] inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Catatan</span>
              </button>
            </div>

            {extras.notes.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#172A3A]/60 space-y-1">
                <MessageSquareText className="w-7 h-7 mx-auto text-slate-300" aria-hidden="true" />
                <p>Belum ada catatan terstruktur pada pekerjaan ini.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {extras.notes.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3.5 space-y-1.5 ${
                      n.isPinned ? 'border-[#12695E]/40 bg-[#12695E]/5' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-[#172A3A]">
                            {WORK_NOTE_TYPE_LABELS[n.noteType]}
                          </span>
                          <span className="text-[11px] text-[#172A3A]/55 tabular-nums">
                            {formatIndonesianShortDate(n.noteDate)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#172A3A]">{n.title}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title={n.isPinned ? 'Lepas pin' : 'Sematkan catatan'}
                          onClick={async () => {
                            await api.saveWorkNote({
                              id: n.id,
                              workId: work.id,
                              title: n.title,
                              content: n.content,
                              noteType: n.noteType,
                              noteDate: n.noteDate,
                              isPinned: !n.isPinned,
                            });
                            await handleFullRefresh();
                          }}
                          className={`p-1.5 rounded-lg border border-slate-200 bg-white ${
                            n.isPinned ? 'text-[#12695E]' : 'text-slate-400'
                          }`}
                        >
                          {n.isPinned ? (
                            <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openNoteModal(n)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.deleteWorkNote(work.id, n.id);
                            await handleFullRefresh();
                          }}
                          className="p-1.5 rounded-lg border border-red-200 bg-white text-[#991B1B]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {n.content && (
                      <p className="text-xs text-[#172A3A]/80 whitespace-pre-wrap leading-relaxed">
                        {n.content}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Checklist Add/Edit Modal */}
      {checklistModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveChecklist}
            className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#172A3A]">
                {editingChecklist ? 'Edit Item Checklist' : 'Tambah Item Checklist'}
              </h3>
              <button
                type="button"
                onClick={() => setChecklistModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">
                  Kelompok Tahapan
                </label>
                <select
                  value={chkForm.groupId}
                  onChange={(e) => {
                    const found = CHECKLIST_GROUP_OPTIONS.find((g) => g.id === e.target.value);
                    setChkForm((p) => ({
                      ...p,
                      groupId: e.target.value,
                      groupName: found?.name || e.target.value,
                    }));
                  }}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  {CHECKLIST_GROUP_OPTIONS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">
                  Judul Langkah / Syarat <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={chkForm.title}
                  onChange={(e) => setChkForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Contoh: KTP & NPWP Para Pendiri"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">Deskripsi</label>
                <textarea
                  rows={2}
                  value={chkForm.description}
                  onChange={(e) => setChkForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">Status</label>
                  <select
                    value={chkForm.status}
                    onChange={(e) =>
                      setChkForm((p) => ({ ...p, status: e.target.value as ChecklistStatus }))
                    }
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    {(Object.keys(CHECKLIST_STATUS_LABELS) as ChecklistStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {CHECKLIST_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">PIC Langkah</label>
                  <select
                    value={chkForm.assigneeId}
                    onChange={(e) => setChkForm((p) => ({ ...p, assigneeId: e.target.value }))}
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">Ikuti PIC Pekerjaan</option>
                    {bundle.assignees
                      .filter((a) => a.isActive)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">Target Tanggal</label>
                  <input
                    type="date"
                    value={chkForm.dueDate}
                    onChange={(e) => setChkForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chkForm.isRequired}
                    onChange={(e) => setChkForm((p) => ({ ...p, isRequired: e.target.checked }))}
                  />
                  <span>Wajib diselesaikan sebelum pekerjaan selesai</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chkForm.requiresVerification}
                    onChange={(e) =>
                      setChkForm((p) => ({ ...p, requiresVerification: e.target.checked }))
                    }
                  />
                  <span>Wajib tertaut dokumen terverifikasi</span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setChecklistModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingChecklist}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B] disabled:opacity-50"
              >
                {savingChecklist ? 'Menyimpan...' : 'Simpan Checklist'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Selective Duplication Modal */}
      {dupModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#172A3A]">
                Duplikasi Pekerjaan Secara Selektif
              </h3>
              <button
                type="button"
                onClick={() => setDupModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <p className="text-[#172A3A]/70 leading-relaxed">
                Pekerjaan baru akan dimulai dari awal dengan nomor pekerjaan baru, status{' '}
                <strong>Pekerjaan Baru</strong>, progress 0%, dan tanpa riwayat invoice atau biaya
                aktual lama.
              </p>

              <div>
                <label className="block font-medium text-[#172A3A]/80 mb-1">
                  Nama Pekerjaan Baru
                </label>
                <input
                  type="text"
                  value={dupOptions.newWorkName}
                  onChange={(e) =>
                    setDupOptions((p) => ({ ...p, newWorkName: e.target.value }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {[
                  { key: 'copyService', label: 'Jenis Layanan' },
                  { key: 'copyDescription', label: 'Deskripsi Pekerjaan' },
                  { key: 'copyWorkflow', label: 'Workflow & Tahapan' },
                  { key: 'copyChecklists', label: `Checklist (${sortedChecklists.length} item)` },
                  { key: 'copyEstimatedCosts', label: 'Estimasi Rincian Modal' },
                  { key: 'copyServiceValue', label: 'Estimasi Nilai Jasa' },
                  { key: 'copyFolderStructure', label: 'Struktur Folder Virtual' },
                  { key: 'copyReminderConfig', label: 'Konfigurasi Reminder' },
                  { key: 'copyClientBasicInfo', label: 'Info Dasar Klien (tanpa catatan rahasia)' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(
                        dupOptions[opt.key as keyof WorkDuplicateSelectionOptions],
                      )}
                      onChange={(e) =>
                        setDupOptions((p) => ({ ...p, [opt.key]: e.target.checked }))
                      }
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDupModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDuplicate}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B]"
              >
                Buat Form dari Salinan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Work Summary PDF Modal */}
      {pdfModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#172A3A]">
                Unduh Ringkasan Pekerjaan (PDF)
              </h3>
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-xs">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pdfToggles.includeFinancial}
                  onChange={(e) =>
                    setPdfToggles((p) => ({ ...p, includeFinancial: e.target.checked }))
                  }
                />
                <span>Sertakan ringkasan nilai jasa, invoice, & pembayaran</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!pdfToggles.includeFinancial}
                  checked={pdfToggles.includeFinancial && pdfToggles.includeCapitalCosts}
                  onChange={(e) =>
                    setPdfToggles((p) => ({ ...p, includeCapitalCosts: e.target.checked }))
                  }
                />
                <span>Sertakan biaya modal aktual & margin internal</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pdfToggles.includeInternalNotes}
                  onChange={(e) =>
                    setPdfToggles((p) => ({ ...p, includeInternalNotes: e.target.checked }))
                  }
                />
                <span>Sertakan catatan internal kantor</span>
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={handleDownloadSummaryPdf}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B] disabled:opacity-50"
              >
                {pdfBusy ? 'Membuat PDF...' : 'Unduh PDF Ringkasan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Note Add/Edit Modal */}
      {noteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveNote}
            className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#172A3A]">
                {editingNote ? 'Edit Catatan Pekerjaan' : 'Tambah Catatan Pekerjaan'}
              </h3>
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">Jenis Catatan</label>
                  <select
                    value={noteForm.noteType}
                    onChange={(e) =>
                      setNoteForm((p) => ({ ...p, noteType: e.target.value as WorkNoteType }))
                    }
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    {(Object.keys(WORK_NOTE_TYPE_LABELS) as WorkNoteType[]).map((t) => (
                      <option key={t} value={t}>
                        {WORK_NOTE_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={noteForm.noteDate}
                    onChange={(e) => setNoteForm((p) => ({ ...p, noteDate: e.target.value }))}
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">Judul</label>
                <input
                  type="text"
                  required
                  value={noteForm.title}
                  onChange={(e) => setNoteForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Contoh: Konfirmasi nama PT dari klien"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">Isi Catatan</label>
                <textarea
                  rows={4}
                  value={noteForm.content}
                  onChange={(e) => setNoteForm((p) => ({ ...p, content: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noteForm.isPinned}
                  onChange={(e) => setNoteForm((p) => ({ ...p, isPinned: e.target.checked }))}
                />
                <span>Sematkan di bagian atas catatan</span>
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingNote}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B] disabled:opacity-50"
              >
                {savingNote ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Blocker Add/Edit Modal */}
      {blockerModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveBlocker}
            className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#172A3A]">
                {editingBlocker ? 'Edit Kendala Pekerjaan' : 'Catat Kendala / Hambatan'}
              </h3>
              <button
                type="button"
                onClick={() => setBlockerModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">
                  Judul Kendala <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={blockerForm.title}
                  onChange={(e) => setBlockerForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Contoh: NPWP Komisaris masih berstatus NE"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">Status</label>
                  <select
                    value={blockerForm.status}
                    onChange={(e) =>
                      setBlockerForm((p) => ({
                        ...p,
                        status: e.target.value as WorkBlockerStatus,
                      }))
                    }
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="OPEN">Terbuka (Open)</option>
                    <option value="IN_PROGRESS">Sedang Ditangani</option>
                    <option value="RESOLVED">Terselesaikan</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">Tanggal Terjadi</label>
                  <input
                    type="date"
                    value={blockerForm.occurredDate}
                    onChange={(e) =>
                      setBlockerForm((p) => ({ ...p, occurredDate: e.target.value }))
                    }
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#172A3A]/75 mb-1">
                    Target Selesai Kendala
                  </label>
                  <input
                    type="date"
                    value={blockerForm.targetResolutionDate}
                    onChange={(e) =>
                      setBlockerForm((p) => ({
                        ...p,
                        targetResolutionDate: e.target.value,
                      }))
                    }
                    className="w-full min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">
                  Penyebab Kendala
                </label>
                <input
                  type="text"
                  value={blockerForm.cause}
                  onChange={(e) => setBlockerForm((p) => ({ ...p, cause: e.target.value }))}
                  placeholder="Contoh: Keterlambatan berkas klien / validasi sistem instansi"
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-medium text-[#172A3A]/75 mb-1">
                  Rencana Tindak Lanjut
                </label>
                <textarea
                  rows={2}
                  value={blockerForm.followUpPlan}
                  onChange={(e) =>
                    setBlockerForm((p) => ({ ...p, followUpPlan: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBlockerModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingBlocker}
                className="px-4 py-2 rounded-xl bg-[#991B1B] text-white text-xs font-medium hover:bg-red-900 disabled:opacity-50"
              >
                {savingBlocker ? 'Menyimpan...' : 'Simpan Kendala'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Complete Warning Modal */}
      <WorkConfirmModal
        open={Boolean(completeWarningStatus)}
        title="Konfirmasi Penyelesaian Pekerjaan"
        message={`Masih terdapat ${enriched.requiredIncompleteCount} checklist wajib belum selesai dan/atau ${enriched.docPendingCount + enriched.docRevisionCount} dokumen belum terverifikasi internal. Tetap tandai pekerjaan sebagai "${completeWarningStatus?.name || 'Selesai'}"?`}
        confirmLabel="Ya, Tandai Selesai"
        busy={statusBusy}
        onConfirm={() => {
          if (completeWarningStatus) {
            const st = completeWarningStatus;
            setCompleteWarningStatus(null);
            void performStatusChange(st);
          }
        }}
        onClose={() => setCompleteWarningStatus(null)}
      />

      {/* Confirm Delete Checklist Modal */}
      <WorkConfirmModal
        open={Boolean(deletingChecklistId)}
        title="Hapus Item Checklist"
        message="Item checklist yang dihapus akan memengaruhi perhitungan progres otomatis pekerjaan ini. Lanjutkan?"
        confirmLabel="Ya, Hapus"
        danger
        onConfirm={async () => {
          if (!deletingChecklistId) return;
          const id = deletingChecklistId;
          setDeletingChecklistId(null);
          await api.deleteChecklistItem(work.id, id);
          await handleFullRefresh();
        }}
        onClose={() => setDeletingChecklistId(null)}
      />

      {/* Confirm Archive / Restore Modal */}
      <WorkConfirmModal
        open={archiveConfirmOpen}
        title={work.isArchived ? 'Pulihkan Pekerjaan dari Arsip' : 'Arsipkan Pekerjaan'}
        message={
          work.isArchived
            ? `Pekerjaan "${work.workName}" akan dipulihkan ke daftar aktif Work Management.`
            : `Pekerjaan "${work.workName}" akan dipindahkan ke Arsip Pekerjaan. Dokumen, riwayat versi, invoice, dan biaya modal tetap terjaga.`
        }
        confirmLabel={work.isArchived ? 'Ya, Pulihkan' : 'Ya, Arsipkan'}
        busy={archiveBusy}
        onConfirm={handleToggleArchive}
        onClose={() => setArchiveConfirmOpen(false)}
      />
    </div>
  );
}
