import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Briefcase,
  CalendarDays,
  Download,
  FileText,
  Layers,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import { useAppearance } from '../../contexts/AppearanceContext';
import { api } from '../../lib/api';
import { getContextualCopy } from '../../shared/appearanceRegistry';
import { NotaraMascot } from '../appearance/NotaraMascot';
import {
  formatIndonesianLongDate,
  formatRupiah,
  getJakartaTodayIso,
  normalizeWhitespaceAndCase,
} from '../../shared/domain';
import { getFinancialPeriodRange, isDateInRange } from '../../shared/financialDomain';
import type {
  EnrichedWorkItem,
  NotaryDocument,
  WorkDataBundle,
  WorkDashboardFilterState,
  WorkInvoicePrefillPayload,
  WorkListDisplayMode,
  WorkStatus,
  WorkSubRoute,
} from '../../shared/types';
import {
  computeWorkDashboardAndAnalytics,
  enrichAllWorks,
} from '../../shared/workDomain';
import { CustomizeWorkDashboardModal } from './CustomizeWorkDashboardModal';
import { WorkArchiveTab } from './WorkArchiveTab';
import { WorkConfirmModal } from './WorkBadges';
import { WorkCalendarTab } from './WorkCalendarTab';
import { WorkDetailPage } from './WorkDetailPage';
import { WorkExportModal } from './WorkExportModal';
import { WorkFormPage, type WorkFormInitialDraft } from './WorkFormPage';
import { WorkListViews } from './WorkListViews';
import { WorkSummaryDashboard } from './WorkSummaryDashboard';
import { WorkTemplatesTab } from './WorkTemplatesTab';

interface WorkManagementPageProps {
  subRoute: WorkSubRoute;
  onChangeSubRoute: (next: WorkSubRoute) => void;
  onCreateDocumentFromWork: (prefill: WorkInvoicePrefillPayload) => void;
  onOpenExistingDocument: (doc: NotaryDocument) => void;
  onOpenSettings: () => void;
  onBundleLoaded?: (bundle: WorkDataBundle) => void;
}

type MainModuleTab = 'overview' | 'calendar' | 'templates' | 'archive';

export function WorkManagementPage({
  subRoute,
  onChangeSubRoute,
  onCreateDocumentFromWork,
  onOpenExistingDocument,
  onOpenSettings,
  onBundleLoaded,
}: WorkManagementPageProps) {
  const { activeConfig, tokens, triggerCelebration } = useAppearance();
  const [bundle, setBundle] = useState<WorkDataBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mainTab, setMainTab] = useState<MainModuleTab>(
    subRoute.mode === 'templates' ? 'templates' : 'overview',
  );
  const [filters, setFilters] = useState<WorkDashboardFilterState>({
    periodPreset: 'THIS_MONTH',
    customStart: '',
    customEnd: '',
    categoryId: 'ALL',
    statusId: 'ALL',
    priority: 'ALL',
    assigneeId: 'ALL',
    clientSearch: '',
  });
  const [displayMode, setDisplayMode] = useState<WorkListDisplayMode>('board');
  const defaultsAppliedRef = useRef(false);

  const [pendingFormDraft, setPendingFormDraft] = useState<WorkFormInitialDraft | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const [completeWarning, setCompleteWarning] = useState<{
    item: EnrichedWorkItem;
    nextStatus: WorkStatus;
  } | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<EnrichedWorkItem | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    if (subRoute.mode === 'templates') {
      setMainTab('templates');
    } else if (subRoute.mode === 'home' && mainTab === 'templates') {
      setMainTab('overview');
    }
  }, [subRoute.mode, mainTab]);

  const loadBundle = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await api.getWorkDataBundle();
      setBundle(next);
      if (!defaultsAppliedRef.current) {
        setFilters((prev) => ({
          ...prev,
          periodPreset: next.dashboardSettings.defaultPeriod || 'THIS_MONTH',
        }));
        setDisplayMode(
          next.dashboardSettings.defaultView || next.settings.defaultView || 'board',
        );
        defaultsAppliedRef.current = true;
      }
      if (onBundleLoaded) {
        onBundleLoaded(next);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat data Work Management.',
      );
    } finally {
      setLoading(false);
    }
  }, [onBundleLoaded]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const enrichedWorks = useMemo(() => {
    if (!bundle) return [];
    return enrichAllWorks({
      works: bundle.works,
      statuses: bundle.statuses,
      categories: bundle.categories,
      assignees: bundle.assignees,
      checklistsByWorkId: bundle.checklistsByWorkId,
      documentsByWorkId: bundle.documentsByWorkId,
      blockersByWorkId: bundle.blockersByWorkId,
      invoiceLinks: bundle.invoiceLinks,
      workActualCosts: bundle.workActualCosts,
      documents: bundle.documents,
      invoiceFinancials: bundle.invoiceFinancials,
      payments: bundle.payments,
      settings: bundle.settings,
    });
  }, [bundle]);

  const computed = useMemo(() => {
    if (!bundle) return null;
    return computeWorkDashboardAndAnalytics({
      enrichedWorks,
      filters,
      activitiesByWorkId: bundle.activitiesByWorkId,
      blockersByWorkId: bundle.blockersByWorkId,
      staleThresholdDays: bundle.settings.staleWorkDaysThreshold,
    });
  }, [bundle, enrichedWorks, filters]);

  const listWorks = useMemo(() => {
    const range = getFinancialPeriodRange(filters.periodPreset, {
      jakartaTodayIso: getJakartaTodayIso(),
      customStart: filters.customStart,
      customEnd: filters.customEnd,
    });

    return enrichedWorks.filter((e) => {
      const w = e.work;
      if (w.isDraft || w.isArchived) return false;
      if (filters.categoryId !== 'ALL' && w.workCategoryId !== filters.categoryId) return false;
      if (filters.statusId !== 'ALL' && w.statusId !== filters.statusId) return false;
      if (filters.priority !== 'ALL' && w.priority !== filters.priority) return false;
      if (filters.assigneeId !== 'ALL' && w.assigneeId !== filters.assigneeId) return false;

      if (filters.clientSearch.trim()) {
        const q = normalizeWhitespaceAndCase(filters.clientSearch);
        const hit =
          normalizeWhitespaceAndCase(w.clientSnapshot.name).includes(q) ||
          normalizeWhitespaceAndCase(w.workName).includes(q) ||
          normalizeWhitespaceAndCase(w.workNumber).includes(q);
        if (!hit) return false;
      }

      // Active works stay visible across operational views; completed/cancelled respect period filter
      if (w.statusClassification === 'COMPLETED' || w.statusClassification === 'CANCELLED') {
        const refDate = w.completedAt || w.receivedDate;
        return isDateInRange(refDate, range) || isDateInRange(w.receivedDate, range);
      }

      return true;
    });
  }, [enrichedWorks, filters]);

  const draftWorks = useMemo(
    () => enrichedWorks.filter((e) => e.work.isDraft && !e.work.isArchived),
    [enrichedWorks],
  );

  const archivedWorks = useMemo(
    () => enrichedWorks.filter((e) => e.work.isArchived),
    [enrichedWorks],
  );

  const executeQuickStatusChange = async (item: EnrichedWorkItem, nextStatus: WorkStatus) => {
    setActionBusy(true);
    try {
      await api.changeWorkStatus({
        workId: item.work.id,
        newStatusId: nextStatus.id,
        newStatusName: nextStatus.name,
        newClassification: nextStatus.classification,
        previousStatusName: item.status.name,
      });
      await loadBundle();
      if (nextStatus.classification === 'COMPLETED') {
        const copy = getContextualCopy(activeConfig.themeId, 'success_work');
        triggerCelebration({
          title: copy.title,
          subtitle: `${item.work.workName} (${item.work.clientSnapshot.name})`,
        });
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal mengubah status.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickStatusRequested = async (item: EnrichedWorkItem, nextStatus: WorkStatus) => {
    if (!bundle) return;
    if (
      nextStatus.classification === 'COMPLETED' &&
      bundle.settings.requireVerificationBeforeComplete &&
      (item.requiredIncompleteCount > 0 ||
        item.docPendingCount > 0 ||
        item.docRevisionCount > 0)
    ) {
      setCompleteWarning({ item, nextStatus });
      return;
    }
    await executeQuickStatusChange(item, nextStatus);
  };

  if (loading && !bundle) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((k) => (
            <div
              key={k}
              className="h-24 rounded-2xl bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!bundle || !computed) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#991B1B] font-semibold">
          <AlertCircle className="w-5 h-5" aria-hidden="true" />
          <span>Gagal Memuat Work Management</span>
        </div>
        <p className="text-sm text-[#172A3A]/75">
          {loadError || 'Terjadi kendala saat mengambil data pekerjaan.'}
        </p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadBundle();
          }}
          className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium hover:bg-[#0E544B] inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Coba Muat Ulang</span>
        </button>
      </div>
    );
  }

  // SUB-ROUTE: NEW WORK FORM
  if (subRoute.mode === 'new') {
    const resolvedDraft: WorkFormInitialDraft | null =
      pendingFormDraft ||
      (subRoute.templateId ? { templateId: subRoute.templateId } : null);

    return (
      <WorkFormPage
        bundle={bundle}
        initialDraft={resolvedDraft}
        onBack={() => {
          setPendingFormDraft(null);
          onChangeSubRoute({ mode: 'home' });
        }}
        onSaved={async (saved) => {
          setPendingFormDraft(null);
          await loadBundle();
          onChangeSubRoute({ mode: 'detail', workId: saved.id });
        }}
        onReloadBundle={loadBundle}
      />
    );
  }

  // SUB-ROUTE: EDIT WORK FORM
  if (subRoute.mode === 'edit') {
    return (
      <WorkFormPage
        bundle={bundle}
        editingWorkId={subRoute.workId}
        onBack={() =>
          onChangeSubRoute({ mode: 'detail', workId: subRoute.workId })
        }
        onSaved={async (saved) => {
          await loadBundle();
          onChangeSubRoute({ mode: 'detail', workId: saved.id });
        }}
        onReloadBundle={loadBundle}
      />
    );
  }

  // SUB-ROUTE: WORK DETAIL WORKSPACE
  if (subRoute.mode === 'detail') {
    const targetEnriched = enrichedWorks.find((e) => e.work.id === subRoute.workId);
    if (!targetEnriched) {
      return (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center space-y-3">
          <Briefcase className="w-10 h-10 mx-auto text-slate-300" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[#172A3A]">
            Pekerjaan Tidak Ditemukan
          </h2>
          <p className="text-xs text-[#172A3A]/65">
            Data pekerjaan mungkin telah dihapus atau ID tidak valid.
          </p>
          <button
            type="button"
            onClick={() => onChangeSubRoute({ mode: 'home' })}
            className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium"
          >
            Kembali ke Work Management
          </button>
        </div>
      );
    }

    return (
      <WorkDetailPage
        bundle={bundle}
        enriched={targetEnriched}
        initialTab={subRoute.initialTab}
        onBack={() => onChangeSubRoute({ mode: 'home' })}
        onEditWork={(workId) => onChangeSubRoute({ mode: 'edit', workId })}
        onDuplicateReady={(duplicateData) => {
          setPendingFormDraft({ duplicateData });
          onChangeSubRoute({ mode: 'new' });
        }}
        onCreateDocumentFromWork={onCreateDocumentFromWork}
        onOpenExistingDocument={onOpenExistingDocument}
        onRefresh={loadBundle}
      />
    );
  }

  // MAIN WORK MANAGEMENT HOME
  const todayLabel = formatIndonesianLongDate(getJakartaTodayIso());

  return (
    <div className="space-y-5">
      {loadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#991B1B] flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <button type="button" onClick={() => setLoadError(null)} className="underline">
            Tutup
          </button>
        </div>
      )}

      {/* Top Executive Operational Banner */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {activeConfig.mascot.enabled &&
              activeConfig.mascot.mascotId !== 'none' &&
              activeConfig.mascot.placements.workManagement && (
                <div
                  className="hidden sm:flex items-center justify-center rounded-2xl p-1.5 border shrink-0"
                  style={{
                    backgroundColor: 'var(--color-primary-soft)',
                    borderColor: 'var(--color-border-tint)',
                  }}
                >
                  <NotaraMascot
                    mascotId={activeConfig.mascot.mascotId}
                    expression="holding-checklist"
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
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#12695E]">
                Hari ini (WIB): {todayLabel}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold text-[#172A3A]">
                Work Management Notaris & PPAT
              </h1>
              <p className="text-xs text-[#172A3A]/65">
                Pantau progres akta, kelengkapan berkas, tenggat waktu, biaya modal kerja, dan
                penagihan invoice dalam satu ruang kerja.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPendingFormDraft(null);
                onChangeSubRoute({ mode: 'new' });
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-semibold hover:bg-[#0E544B] inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Pekerjaan Baru</span>
            </button>

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Unduh Laporan</span>
            </button>

            <button
              type="button"
              onClick={() => setCustomizeOpen(true)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Atur Dashboard</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50 inline-flex items-center gap-1.5"
              title="Pengaturan Work Management"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Pengaturan</span>
            </button>
          </div>
        </div>

        {/* Module Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMainTab('overview');
                if (subRoute.mode !== 'home') onChangeSubRoute({ mode: 'home' });
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
                mainTab === 'overview'
                  ? 'bg-[#172A3A] text-white'
                  : 'bg-slate-100 text-[#172A3A]/75 hover:bg-slate-200/70'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
              <span>Ringkasan & Daftar Pekerjaan</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMainTab('calendar');
                if (subRoute.mode !== 'home') onChangeSubRoute({ mode: 'home' });
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
                mainTab === 'calendar'
                  ? 'bg-[#172A3A] text-white'
                  : 'bg-slate-100 text-[#172A3A]/75 hover:bg-slate-200/70'
              }`}
            >
              <CalendarDays className="w-4 h-4" aria-hidden="true" />
              <span>Kalender & Agenda</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMainTab('templates');
                onChangeSubRoute({ mode: 'templates' });
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
                mainTab === 'templates'
                  ? 'bg-[#172A3A] text-white'
                  : 'bg-slate-100 text-[#172A3A]/75 hover:bg-slate-200/70'
              }`}
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
              <span>Template Pekerjaan</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMainTab('archive');
                if (subRoute.mode !== 'home') onChangeSubRoute({ mode: 'home' });
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 ${
                mainTab === 'archive'
                  ? 'bg-[#172A3A] text-white'
                  : 'bg-slate-100 text-[#172A3A]/75 hover:bg-slate-200/70'
              }`}
            >
              <Archive className="w-4 h-4" aria-hidden="true" />
              <span>Arsip Pekerjaan</span>
              {archivedWorks.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-white text-[#172A3A] text-[11px] tabular-nums">
                  {archivedWorks.length}
                </span>
              )}
            </button>
          </div>

          <div className="hidden md:flex items-center gap-4 text-xs text-[#172A3A]/70 tabular-nums">
            <span>
              Aktif:{' '}
              <strong className="text-[#172A3A]">
                {computed.activeMatchesFilter.length}
              </strong>
            </span>
            <span>
              Terlambat:{' '}
              <strong
                className={
                  computed.overdueWorks.length > 0 ? 'text-[#991B1B]' : 'text-[#0E6245]'
                }
              >
                {computed.overdueWorks.length}
              </strong>
            </span>
            <span>
              Nilai Jasa Periode:{' '}
              <strong className="text-[#172A3A]">
                {formatRupiah(computed.kpis.total_service_value.value ?? 0)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Saved Drafts Quick Resume Banner */}
      {mainTab === 'overview' && draftWorks.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-900">
            <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Anda memiliki <strong>{draftWorks.length} draft pekerjaan</strong> yang belum
              dipublikasikan ke operasional aktif.
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {draftWorks.slice(0, 3).map((d) => (
              <button
                key={d.work.id}
                type="button"
                onClick={() => onChangeSubRoute({ mode: 'edit', workId: d.work.id })}
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                Lanjutkan: {d.work.workName}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MODULE TAB CONTENT */}
      {mainTab === 'overview' && (
        <div className="space-y-6">
          <WorkSummaryDashboard
            bundle={bundle}
            computed={computed}
            filters={filters}
            onChangeFilters={setFilters}
            onOpenWork={(workId) => onChangeSubRoute({ mode: 'detail', workId })}
            onOpenCustomize={() => setCustomizeOpen(true)}
          />

          <WorkListViews
            bundle={bundle}
            works={listWorks}
            displayMode={displayMode}
            onChangeDisplayMode={setDisplayMode}
            onOpenWork={(workId) => onChangeSubRoute({ mode: 'detail', workId })}
            onEditWork={(workId) => onChangeSubRoute({ mode: 'edit', workId })}
            onQuickStatusChanged={handleQuickStatusRequested}
            onArchiveWork={async (item) => {
              setArchiveTarget(item);
            }}
            onSettingsUpdated={loadBundle}
          />
        </div>
      )}

      {mainTab === 'calendar' && (
        <WorkCalendarTab
          bundle={bundle}
          enrichedWorks={enrichedWorks}
          onOpenWork={(workId) => onChangeSubRoute({ mode: 'detail', workId })}
          onRefresh={loadBundle}
        />
      )}

      {mainTab === 'templates' && (
        <WorkTemplatesTab
          bundle={bundle}
          onUseTemplate={(templateId) => {
            setPendingFormDraft({ templateId });
            onChangeSubRoute({ mode: 'new', templateId });
          }}
          onRefresh={loadBundle}
        />
      )}

      {mainTab === 'archive' && (
        <WorkArchiveTab
          archivedWorks={archivedWorks}
          documentsByWorkId={bundle.documentsByWorkId}
          onOpenWork={(workId) => onChangeSubRoute({ mode: 'detail', workId })}
          onRefresh={loadBundle}
        />
      )}

      {/* Customize Dashboard Modal */}
      <CustomizeWorkDashboardModal
        open={customizeOpen}
        currentSettings={bundle.dashboardSettings}
        onSaved={(next) => {
          setBundle((prev) => (prev ? { ...prev, dashboardSettings: next } : prev));
          setDisplayMode(next.defaultView);
          setCustomizeOpen(false);
        }}
        onClose={() => setCustomizeOpen(false)}
      />

      {/* Export Modal */}
      <WorkExportModal
        open={exportOpen}
        bundle={bundle}
        computed={computed}
        filteredWorks={listWorks}
        allEnrichedWorks={enrichedWorks}
        onClose={() => setExportOpen(false)}
      />

      {/* Complete Verification Warning Modal */}
      <WorkConfirmModal
        open={Boolean(completeWarning)}
        title="Konfirmasi Penyelesaian Pekerjaan"
        message={
          completeWarning
            ? `Pekerjaan "${completeWarning.item.work.workName}" masih memiliki ${completeWarning.item.requiredIncompleteCount} checklist wajib belum selesai atau dokumen belum terverifikasi. Tetap ubah status menjadi "${completeWarning.nextStatus.name}"?`
            : ''
        }
        confirmLabel="Ya, Tandai Selesai"
        busy={actionBusy}
        onConfirm={() => {
          if (completeWarning) {
            const target = completeWarning;
            setCompleteWarning(null);
            void executeQuickStatusChange(target.item, target.nextStatus);
          }
        }}
        onClose={() => setCompleteWarning(null)}
      />

      {/* Archive Confirm Modal */}
      <WorkConfirmModal
        open={Boolean(archiveTarget)}
        title="Arsipkan Pekerjaan"
        message={
          archiveTarget
            ? `Pindahkan pekerjaan "${archiveTarget.work.workName}" ke Arsip Pekerjaan? Semua dokumen, riwayat versi, dan catatan keuangan tetap tersimpan aman.`
            : ''
        }
        confirmLabel="Ya, Arsipkan"
        busy={actionBusy}
        onConfirm={async () => {
          if (!archiveTarget) return;
          setActionBusy(true);
          try {
            await api.archiveOrRestoreWork({
              workId: archiveTarget.work.id,
              archive: true,
            });
            setArchiveTarget(null);
            await loadBundle();
          } finally {
            setActionBusy(false);
          }
        }}
        onClose={() => setArchiveTarget(null)}
      />
    </div>
  );
}
