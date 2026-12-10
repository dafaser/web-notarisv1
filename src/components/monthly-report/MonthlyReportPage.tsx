import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileArchive,
  FileCheck2,
  FilePlus2,
  FileText,
  Filter,
  Info,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { api, triggerBrowserDownload } from '../../lib/api';
import { buildMonthlyReportsZipBytes } from '../../lib/monthlyReportPdfGenerator';
import type { MonthlyReportBundle } from '../../lib/monthlyReportStore';
import {
  formatIndonesianLongDate,
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
} from '../../shared/domain';
import {
  buildRegisterScope,
  calculateMonthlyActivitySummary,
  CATEGORY_BY_ID,
  findPotentialDuplicateRegisterActivities,
  generateMonthlyReportReminders,
  getIndonesianMonthName,
  hasSourceActivitiesDriftedSinceFinal,
  MONTHLY_ACTIVITY_CATEGORIES,
  MONTHS_ID,
  sanitizeMonthlyReportFilename,
  selectActiveReportForPeriod,
} from '../../shared/monthlyReportDomain';
import type {
  ActivitySourceType,
  ActivityVerificationStatus,
  MonthlyActivityCategoryId,
  MonthlyReportRecord,
  MonthlyReportSubRoute,
  MonthlyReportSubmissionStatus,
  NotaryActivityRecord,
} from '../../shared/monthlyReportTypes';
import { MonthlyReportEditorPage } from './MonthlyReportEditorPage';

interface MonthlyReportPageProps {
  subRoute: MonthlyReportSubRoute;
  onChangeSubRoute: (next: MonthlyReportSubRoute) => void;
  onOpenSettings: () => void;
}

type MainTab = 'ringkasan' | 'kegiatan' | 'arsip';

const SUBMISSION_BADGE: Record<
  MonthlyReportSubmissionStatus,
  { label: string; cls: string }
> = {
  BELUM_DIKIRIM: {
    label: 'Belum Dikirim',
    cls: 'bg-slate-100 text-slate-700',
  },
  SUDAH_DIKIRIM: {
    label: 'Sudah Dikirim',
    cls: 'bg-blue-50 text-blue-700 border border-blue-200',
  },
  DITERIMA: {
    label: 'Diterima MPD',
    cls: 'bg-[#E6F6F0] text-[#0E6245]',
  },
};

export function MonthlyReportPage({
  subRoute,
  onChangeSubRoute,
  onOpenSettings,
}: MonthlyReportPageProps) {
  const [bundle, setBundle] = useState<MonthlyReportBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const todayIso = getJakartaTodayIso();
  const [curYear, curMonth] = todayIso.split('-').map(Number);

  const [activeTab, setActiveTab] = useState<MainTab>(() =>
    subRoute.mode === 'activities' ? 'kegiatan' : 'ringkasan',
  );
  const [selectedYear, setSelectedYear] = useState(curYear);
  const [selectedMonth, setSelectedMonth] = useState(curMonth);

  // Activity Log filters
  const [actSearch, setActSearch] = useState('');
  const [actCatFilter, setActCatFilter] = useState<string>('ALL');
  const [actSourceFilter, setActSourceFilter] = useState<string>('ALL');
  const [actVerifyFilter, setActVerifyFilter] = useState<string>('ALL');
  const [actShowCancelled, setActShowCancelled] = useState(false);
  const [actPeriodOnly, setActPeriodOnly] = useState(true);
  const [actPage, setActPage] = useState(1);
  const ACT_PAGE_SIZE = 15;

  // Archive filters
  const [archiveYear, setArchiveYear] = useState(curYear);
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveStatusFilter, setArchiveStatusFilter] = useState<'ALL' | 'DRAFT' | 'FINAL'>('ALL');
  const [selectedZipIds, setSelectedZipIds] = useState<string[]>([]);
  const [zipBusy, setZipBusy] = useState(false);

  // Modals & Drawers
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<NotaryActivityRecord | null>(null);
  const [actForm, setActForm] = useState({
    categoryId: 'NOTARIAL_DEED' as MonthlyActivityCategoryId,
    quantity: 1,
    activityDate: todayIso,
    registerInput: '',
    clientReference: '',
    description: '',
    verificationStatus: 'CONFIRMED' as ActivityVerificationStatus,
    linkedInvoiceId: '',
  });
  const [savingAct, setSavingAct] = useState(false);

  const [detailActivity, setDetailActivity] = useState<NotaryActivityRecord | null>(null);
  const [classifyModalOpen, setClassifyModalOpen] = useState(false);
  const [bulkClassifyIds, setBulkClassifyIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState<MonthlyActivityCategoryId>('NOTARIAL_DEED');
  const [bulkQtyPerInvoice, setBulkQtyPerInvoice] = useState(1);
  const [classifyingBusy, setClassifyingBusy] = useState(false);

  const loadBundle = useCallback(async (): Promise<MonthlyReportBundle> => {
    setLoadError(null);
    const data = await api.getMonthlyReportBundle();
    setBundle(data);
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadBundle()
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Gagal memuat data Laporan Bulanan Notaris.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadBundle]);

  useEffect(() => {
    if (subRoute.mode === 'activities') {
      setActiveTab('kegiatan');
    }
  }, [subRoute.mode]);

  const summaryCalc = useMemo(() => {
    if (!bundle) return null;
    return calculateMonthlyActivitySummary({
      year: selectedYear,
      month: selectedMonth,
      sourceMode: bundle.settings.defaultSourceMode,
      activities: bundle.activities,
      invoiceLinks: bundle.invoiceLinks,
      documents: bundle.documents,
      invoiceReportMetas: bundle.invoiceReportMetas,
    });
  }, [bundle, selectedYear, selectedMonth]);

  const activePeriodReport = useMemo(() => {
    if (!bundle) return null;
    return selectActiveReportForPeriod(bundle.reports, selectedYear, selectedMonth);
  }, [bundle, selectedYear, selectedMonth]);

  const draftPeriodReport = useMemo(() => {
    if (!bundle) return null;
    return (
      bundle.reports.find(
        (r) => r.reportYear === selectedYear && r.reportMonth === selectedMonth && r.status === 'DRAFT',
      ) || null
    );
  }, [bundle, selectedYear, selectedMonth]);

  const sourceDrifted = useMemo(() => {
    if (!bundle || !summaryCalc || !activePeriodReport || activePeriodReport.status !== 'FINAL') {
      return false;
    }
    return hasSourceActivitiesDriftedSinceFinal(activePeriodReport, summaryCalc);
  }, [bundle, summaryCalc, activePeriodReport]);

  const reminders = useMemo(() => {
    if (!bundle) return [];
    return generateMonthlyReportReminders({
      jakartaTodayIso: todayIso,
      reports: bundle.reports,
      settings: bundle.settings,
    });
  }, [bundle, todayIso]);

  // Final Invoices without classification meta yet
  const unclassifiedFinalInvoices = useMemo(() => {
    if (!bundle) return [];
    const metaById = new Map(bundle.invoiceReportMetas.map((m) => [m.invoiceId, m]));
    const activeLinkedInvoiceIds = new Set(
      bundle.invoiceLinks.filter((l) => l.status === 'ACTIVE').map((l) => l.invoiceId),
    );
    return bundle.documents
      .filter((d) => d.type === 'INVOICE' && d.status === 'FINAL')
      .filter((d) => {
        const meta = metaById.get(d.id);
        if (meta && (meta.classificationStatus === 'CONFIRMED' || meta.classificationStatus === 'NOT_INCLUDED')) {
          return false;
        }
        if (activeLinkedInvoiceIds.has(d.id)) return false;
        return true;
      })
      .sort((a, b) => b.documentDate.localeCompare(a.documentDate));
  }, [bundle]);

  const periodActivitiesAll = useMemo(() => {
    if (!bundle) return [];
    return bundle.activities.filter(
      (a) =>
        a.status === 'ACTIVE' &&
        a.activityYear === selectedYear &&
        a.activityMonth === selectedMonth,
    );
  }, [bundle, selectedYear, selectedMonth]);

  const pendingConfirmCount = useMemo(
    () =>
      periodActivitiesAll.filter(
        (a) =>
          a.verificationStatus === 'PENDING_CONFIRMATION' ||
          a.verificationStatus === 'NEEDS_RECONCILIATION',
      ).length,
    [periodActivitiesAll],
  );

  // Filtered Activity Log
  const filteredActivities = useMemo(() => {
    if (!bundle) return [];
    const q = actSearch.trim().toLowerCase();
    return bundle.activities.filter((a) => {
      if (!actShowCancelled && a.status === 'CANCELLED') return false;
      if (actPeriodOnly && (a.activityYear !== selectedYear || a.activityMonth !== selectedMonth)) {
        return false;
      }
      if (actCatFilter !== 'ALL' && a.categoryId !== actCatFilter) return false;
      if (actSourceFilter !== 'ALL' && a.sourceType !== actSourceFilter) return false;
      if (actVerifyFilter !== 'ALL' && a.verificationStatus !== actVerifyFilter) return false;
      if (q) {
        const match =
          a.clientReference.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.registerNumber.toLowerCase().includes(q) ||
          CATEGORY_BY_ID[a.categoryId].shortName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    bundle,
    actShowCancelled,
    actPeriodOnly,
    selectedYear,
    selectedMonth,
    actCatFilter,
    actSourceFilter,
    actVerifyFilter,
    actSearch,
  ]);

  const totalActPages = Math.max(1, Math.ceil(filteredActivities.length / ACT_PAGE_SIZE));
  const pagedActivities = useMemo(() => {
    const safePage = Math.min(actPage, totalActPages);
    const start = (safePage - 1) * ACT_PAGE_SIZE;
    return filteredActivities.slice(start, start + ACT_PAGE_SIZE);
  }, [filteredActivities, actPage, totalActPages]);

  // Archive Reports filtered
  const filteredArchiveReports = useMemo(() => {
    if (!bundle) return [];
    const q = archiveSearch.trim().toLowerCase();
    return bundle.reports.filter((r) => {
      if (r.reportYear !== archiveYear) return false;
      if (archiveStatusFilter !== 'ALL' && r.status !== archiveStatusFilter) return false;
      if (q) {
        const match =
          r.reportNumber.toLowerCase().includes(q) ||
          r.recipientSummary.toLowerCase().includes(q) ||
          getIndonesianMonthName(r.reportMonth).toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [bundle, archiveYear, archiveStatusFilter, archiveSearch]);

  const stepMonth = (delta: number) => {
    let m = selectedMonth + delta;
    let y = selectedYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setSelectedMonth(m);
    setSelectedYear(y);
  };

  const openNewActivityModal = (presetCategory?: MonthlyActivityCategoryId) => {
    setEditingActivity(null);
    const defaultDate =
      selectedYear === curYear && selectedMonth === curMonth
        ? todayIso
        : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;
    setActForm({
      categoryId: presetCategory || 'NOTARIAL_DEED',
      quantity: 1,
      activityDate: defaultDate,
      registerInput: '',
      clientReference: '',
      description: '',
      verificationStatus: 'CONFIRMED',
      linkedInvoiceId: '',
    });
    setActivityModalOpen(true);
  };

  const openEditActivityModal = (act: NotaryActivityRecord) => {
    setEditingActivity(act);
    setActForm({
      categoryId: act.categoryId,
      quantity: act.quantity,
      activityDate: act.activityDate,
      registerInput:
        act.registerNumbers.length > 0 ? act.registerNumbers.join(', ') : act.registerNumber,
      clientReference: act.clientReference,
      description: act.description,
      verificationStatus: act.verificationStatus,
      linkedInvoiceId: '',
    });
    setActivityModalOpen(true);
  };

  const handleSaveActivityForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAct) return;
    setSavingAct(true);
    setNotice(null);
    try {
      const regNums = Array.from(
        new Set(
          actForm.registerInput
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      );
      await api.saveNotaryActivity({
        id: editingActivity?.id,
        categoryId: actForm.categoryId,
        quantity: actForm.quantity,
        activityDate: actForm.activityDate,
        registerNumber: regNums[0] || '',
        registerNumbers: regNums,
        sourceType: editingActivity ? editingActivity.sourceType : 'MANUAL',
        clientReference: actForm.clientReference,
        description: actForm.description,
        verificationStatus: actForm.verificationStatus,
        linkedInvoiceId: actForm.linkedInvoiceId || undefined,
      });
      await loadBundle();
      setActivityModalOpen(false);
      setNotice({
        type: 'ok',
        text: editingActivity
          ? 'Catatan kegiatan berhasil diperbarui.'
          : 'Kegiatan notaris baru berhasil dicatat.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan catatan kegiatan.',
      });
    } finally {
      setSavingAct(false);
    }
  };

  const handleBulkClassifyInvoices = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || bulkClassifyIds.length === 0 || classifyingBusy) return;
    setClassifyingBusy(true);
    setNotice(null);
    try {
      for (const invId of bulkClassifyIds) {
        const inv = bundle.documents.find((d) => d.id === invId);
        if (!inv) continue;
        await api.saveInvoiceActivityRecording({
          invoiceId: inv.id,
          clientName: inv.clientName,
          included: true,
          classificationStatus: 'CONFIRMED',
          activityDateMode: 'INVOICE_DATE',
          defaultActivityDate: inv.documentDate,
          separatePerCategory: false,
          note: 'Diklasifikasi dari menu Klasifikasi Invoice Existing',
          entries: [
            {
              categoryId: bulkCategoryId,
              quantity: bulkQtyPerInvoice,
              activityDate: inv.documentDate,
              registerNumber: '',
              registerNumbers: [],
              description: inv.subject || inv.letterNumber,
              verificationStatus: 'CONFIRMED',
            },
          ],
          linkedExistingActivityIds: [],
        });
      }
      await loadBundle();
      setBulkClassifyIds([]);
      setClassifyModalOpen(false);
      setNotice({
        type: 'ok',
        text: `${bulkClassifyIds.length} Invoice berhasil diklasifikasikan ke kategori ${CATEGORY_BY_ID[bulkCategoryId].shortName}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengklasifikasikan invoice.',
      });
    } finally {
      setClassifyingBusy(false);
    }
  };

  const handleMarkInvoiceNotIncluded = async (invId: string, invDate: string, clientName: string) => {
    setClassifyingBusy(true);
    try {
      await api.saveInvoiceActivityRecording({
        invoiceId: invId,
        clientName,
        included: false,
        classificationStatus: 'NOT_INCLUDED',
        activityDateMode: 'INVOICE_DATE',
        defaultActivityDate: invDate,
        separatePerCategory: false,
        note: 'Ditandai tidak termasuk laporan bulanan (jasa non-akta/konsultasi)',
        entries: [],
        linkedExistingActivityIds: [],
      });
      await loadBundle();
    } finally {
      setClassifyingBusy(false);
    }
  };

  const handleBulkZipDownload = async (reportsToZip: MonthlyReportRecord[], label: string) => {
    const finals = reportsToZip.filter((r) => r.status === 'FINAL');
    if (finals.length === 0 || zipBusy) return;
    setZipBusy(true);
    setNotice(null);
    try {
      const items: Array<{
        month: number;
        year: number;
        revisionNumber: number;
        pdfBytes: Uint8Array;
        attachments?: Array<{ fileName: string; bytes: Uint8Array }>;
      }> = [];
      for (const rep of finals) {
        const pdfBytes = await api.fetchMonthlyReportFinalPdfBytes(rep.id);
        const atts = await api.listMonthlyReportAttachments(rep.id);
        const attBytes: Array<{ fileName: string; bytes: Uint8Array }> = [];
        for (const a of atts) {
          const b = await api.downloadMonthlyReportAttachmentBytes(a);
          attBytes.push({ fileName: a.fileName, bytes: b });
        }
        items.push({
          month: rep.reportMonth,
          year: rep.reportYear,
          revisionNumber: rep.revisionNumber,
          pdfBytes,
          attachments: attBytes,
        });
      }
      const zipBytes = buildMonthlyReportsZipBytes(items);
      const safeZipLabel = label.replace(/[^a-zA-Z0-9_-]+/g, '_');
      triggerBrowserDownload(
        new Blob([zipBytes as BlobPart], { type: 'application/zip' }),
        `Arsip_Laporan_Bulanan_${safeZipLabel}.zip`,
      );
      setNotice({
        type: 'ok',
        text: `Paket ZIP berisi ${finals.length} Laporan Bulanan FINAL berhasil diunduh.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh arsip ZIP laporan bulanan.',
      });
    } finally {
      setZipBusy(false);
    }
  };

  // Duplicate check inside Add/Edit activity modal
  const modalDuplicateMatches = useMemo(() => {
    if (!bundle || !actForm.registerInput.trim()) return [];
    const regs = actForm.registerInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const y = Number(actForm.activityDate.slice(0, 4)) || curYear;
    return findPotentialDuplicateRegisterActivities({
      activities: bundle.activities,
      categoryId: actForm.categoryId,
      registerScope: buildRegisterScope(actForm.categoryId, y),
      registerNumbers: regs,
      excludeActivityId: editingActivity?.id,
    });
  }, [bundle, actForm.registerInput, actForm.categoryId, actForm.activityDate, curYear, editingActivity?.id]);

  // Sub-route: Editor or Detail view
  if (
    bundle &&
    (subRoute.mode === 'new' || subRoute.mode === 'detail' || subRoute.mode === 'edit')
  ) {
    return (
      <MonthlyReportEditorPage
        bundle={bundle}
        reportId={subRoute.mode === 'new' ? null : subRoute.reportId}
        initialMonth={subRoute.mode === 'new' ? subRoute.month || selectedMonth : undefined}
        initialYear={subRoute.mode === 'new' ? subRoute.year || selectedYear : undefined}
        onBack={() => onChangeSubRoute({ mode: 'home' })}
        onRefreshBundle={loadBundle}
        onOpenReport={(id, editMode) =>
          onChangeSubRoute(editMode ? { mode: 'edit', reportId: id } : { mode: 'detail', reportId: id })
        }
      />
    );
  }

  if (loading && !bundle) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
        <ClipboardList className="w-8 h-8 text-[#12695E] mx-auto animate-pulse" />
        <p className="text-sm font-medium text-[#172A3A]">Memuat modul Laporan Bulanan Notaris...</p>
      </div>
    );
  }

  if (loadError || !bundle) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-6 text-center space-y-3">
        <AlertTriangle className="w-7 h-7 text-red-600 mx-auto" />
        <p className="text-sm text-red-800">{loadError || 'Data laporan bulanan tidak tersedia.'}</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadBundle().finally(() => setLoading(false));
          }}
          className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#12695E]">
            <Calendar className="w-3.5 h-3.5" />
            <span>{formatIndonesianLongDate(todayIso)} (WIB)</span>
          </div>
          <h1 className="text-xl font-bold text-[#172A3A] mt-1">Laporan Bulanan Notaris</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pencatatan kegiatan notaris (Akta, Legalisasi, Waarmerking, Protes) dan pembuatan surat laporan bulanan resmi ke MPD.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Pengaturan Template</span>
          </button>
          <button
            type="button"
            onClick={() => openNewActivityModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#12695E] bg-[#E9F5F3] hover:bg-[#d8eee9] text-xs font-semibold text-[#12695E]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Kegiatan</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeSubRoute({ mode: 'new', month: selectedMonth, year: selectedYear })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-semibold"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Buat Laporan</span>
          </button>
        </div>
      </div>

      {/* Reminders Strip */}
      {reminders.length > 0 && (
        <div className="space-y-2">
          {reminders.map((rem) => (
            <div
              key={rem.id}
              className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                rem.severity === 'urgent'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : rem.severity === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-[#E9F5F3]/70 border-[#12695E]/25 text-[#0E544B]'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Bell className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">{rem.title}</div>
                  <div className="opacity-90 mt-0.5">{rem.description}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  rem.reportId
                    ? onChangeSubRoute(
                        rem.actionType === 'CONTINUE_DRAFT'
                          ? { mode: 'edit', reportId: rem.reportId }
                          : { mode: 'detail', reportId: rem.reportId },
                      )
                    : onChangeSubRoute({ mode: 'new', month: rem.month, year: rem.year })
                }
                className="px-3 py-1.5 rounded-xl bg-white border border-current/20 font-semibold text-xs shrink-0 hover:opacity-90"
              >
                Buka Periode {getIndonesianMonthName(rem.month)}
              </button>
            </div>
          ))}
        </div>
      )}

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#E6F6F0] text-[#0E6245]'
              : 'bg-red-50 border border-red-200 text-red-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3 Primary Tabs (Strictly Monthly Report — NO Annual Report tab) */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white rounded-2xl border border-slate-200 p-1.5">
        {(
          [
            { id: 'ringkasan', label: 'Ringkasan' },
            {
              id: 'kegiatan',
              label: `Pencatatan Kegiatan (${bundle.activities.filter((a) => a.status === 'ACTIVE').length})`,
            },
            { id: 'arsip', label: `Arsip Laporan (${bundle.reports.length})` },
          ] as Array<{ id: MainTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-[#12695E] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: RINGKASAN                                                   */}
      {/* ================================================================= */}
      {activeTab === 'ringkasan' && summaryCalc && (
        <div className="space-y-5">
          {/* Period Navigator */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                aria-label="Bulan sebelumnya"
                className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4 text-slate-700" />
              </button>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172A3A]"
              >
                {MONTHS_ID.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={2000}
                max={2100}
                value={selectedYear}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  if (y >= 2000 && y <= 2100) setSelectedYear(y);
                }}
                className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172A3A] tabular-nums"
              />
              <button
                type="button"
                onClick={() => stepMonth(1)}
                aria-label="Bulan berikutnya"
                className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50"
              >
                <ChevronRight className="w-4 h-4 text-slate-700" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(curMonth);
                  setSelectedYear(curYear);
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700"
              >
                Bulan Ini
              </button>
            </div>

            <div className="text-xs text-slate-500">
              Periode aktif:{' '}
              <strong className="text-[#172A3A]">
                {getIndonesianMonthName(selectedMonth)} {selectedYear}
              </strong>{' '}
              · Total terkonfirmasi:{' '}
              <strong className="text-[#12695E] tabular-nums">
                {summaryCalc.totalCount} kegiatan
              </strong>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {MONTHLY_ACTIVITY_CATEGORIES.map((cat) => {
              const count = summaryCalc.counts[cat.countKey];
              const pendingInCat = periodActivitiesAll.filter(
                (a) =>
                  a.categoryId === cat.id &&
                  (a.verificationStatus === 'PENDING_CONFIRMATION' ||
                    a.verificationStatus === 'NEEDS_RECONCILIATION'),
              ).length;
              const isConfirmedNil =
                activePeriodReport?.nilConfirmedCategories.includes(cat.id) ?? false;

              let stateBadge: React.ReactNode;
              if (count > 0) {
                stateBadge = (
                  <span className="px-2 py-0.5 rounded-md bg-[#E6F6F0] text-[#0E6245] text-[10px] font-semibold">
                    Terkonfirmasi
                  </span>
                );
              } else if (pendingInCat > 0) {
                stateBadge = (
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                    Belum Diverifikasi ({pendingInCat})
                  </span>
                );
              } else if (isConfirmedNil) {
                stateBadge = (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                    Nihil Terkonfirmasi
                  </span>
                );
              } else {
                stateBadge = (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-medium">
                    Belum Ada Data
                  </span>
                );
              }

              return (
                <div
                  key={cat.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600">{cat.shortName}</span>
                      {stateBadge}
                    </div>
                    <div className="text-3xl font-bold text-[#172A3A] tabular-nums">
                      {count}{' '}
                      <span className="text-xs font-normal text-slate-500">{cat.defaultUnit}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{cat.description}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActCatFilter(cat.id);
                      setActPeriodOnly(true);
                      setActiveTab('kegiatan');
                    }}
                    className="text-xs font-medium text-[#12695E] hover:underline text-left"
                  >
                    Lihat Rincian →
                  </button>
                </div>
              );
            })}
          </div>

          {/* Bottom 2-Column Row: Report Status + Data Completeness */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Selected Month Report Status Card */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#172A3A]">
                    Status Laporan — {getIndonesianMonthName(selectedMonth)} {selectedYear}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Status pembuatan dan pengiriman surat laporan bulanan ke MPD untuk periode terpilih.
                  </p>
                </div>

                {activePeriodReport ? (
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      activePeriodReport.status === 'FINAL'
                        ? 'bg-[#E6F6F0] text-[#0E6245]'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {activePeriodReport.status === 'FINAL'
                      ? `FINAL${activePeriodReport.revisionNumber > 0 ? ` (Rev #${activePeriodReport.revisionNumber})` : ''}`
                      : 'DRAFT'}
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-medium">
                    Belum Dibuat
                  </span>
                )}
              </div>

              {sourceDrifted && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>Perhatian Perubahan Data:</strong> Ada catatan kegiatan di bulan ini yang ditambahkan/diubah setelah laporan difinalisasi. PDF FINAL tetap terkunci; buat <strong>Revisi Laporan</strong> jika diperlukan.
                  </div>
                </div>
              )}

              {activePeriodReport ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div>
                      <div className="text-slate-500">Nomor Surat</div>
                      <div className="font-semibold text-[#172A3A] mt-0.5">
                        {activePeriodReport.reportNumber || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Total Kegiatan</div>
                      <div className="font-semibold text-[#172A3A] mt-0.5 tabular-nums">
                        {activePeriodReport.totalCount} kegiatan
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Pengiriman MPD</div>
                      <div className="mt-0.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${
                            SUBMISSION_BADGE[activePeriodReport.submissionStatus].cls
                          }`}
                        >
                          {SUBMISSION_BADGE[activePeriodReport.submissionStatus].label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeSubRoute(
                          activePeriodReport.status === 'FINAL'
                            ? { mode: 'detail', reportId: activePeriodReport.id }
                            : { mode: 'edit', reportId: activePeriodReport.id },
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        {activePeriodReport.status === 'FINAL'
                          ? 'Lihat & Unduh PDF'
                          : 'Lanjutkan Draft'}
                      </span>
                    </button>

                    {draftPeriodReport && draftPeriodReport.id !== activePeriodReport.id && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSubRoute({ mode: 'edit', reportId: draftPeriodReport.id })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Lanjutkan Draft Revisi</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center space-y-3">
                  <p className="text-xs text-slate-600">
                    Belum ada draft maupun laporan final untuk{' '}
                    <strong>
                      {getIndonesianMonthName(selectedMonth)} {selectedYear}
                    </strong>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSubRoute({
                        mode: 'new',
                        month: selectedMonth,
                        year: selectedYear,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-semibold"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>Buat Laporan Bulan Ini</span>
                  </button>
                </div>
              )}
            </div>

            {/* Data Completeness Card */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#172A3A]">Kelengkapan Data</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pastikan kegiatan terkonfirmasi dan invoice telah diklasifikasi sebelum finalisasi.
                </p>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-700">Kegiatan terkonfirmasi bulan ini</span>
                  <strong className="text-[#0E6245] tabular-nums">
                    {summaryCalc.includedActivities.length} catatan
                  </strong>
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-700">Menunggu konfirmasi / rekonsiliasi</span>
                  <strong
                    className={`tabular-nums ${
                      pendingConfirmCount > 0 ? 'text-amber-700' : 'text-slate-600'
                    }`}
                  >
                    {pendingConfirmCount} catatan
                  </strong>
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-slate-700">Invoice Final belum diklasifikasi</span>
                  <strong
                    className={`tabular-nums ${
                      unclassifiedFinalInvoices.length > 0 ? 'text-amber-700' : 'text-slate-600'
                    }`}
                  >
                    {unclassifiedFinalInvoices.length} invoice
                  </strong>
                </div>
              </div>

              {unclassifiedFinalInvoices.length > 0 && (
                <button
                  type="button"
                  onClick={() => setClassifyModalOpen(true)}
                  className="w-full py-2.5 rounded-xl border border-[#12695E] bg-[#E9F5F3] hover:bg-[#d8eee9] text-[#12695E] text-xs font-semibold"
                >
                  Klasifikasi {unclassifiedFinalInvoices.length} Invoice Existing
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: PENCATATAN KEGIATAN                                         */}
      {/* ================================================================= */}
      {activeTab === 'kegiatan' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={actSearch}
                    onChange={(e) => {
                      setActSearch(e.target.value);
                      setActPage(1);
                    }}
                    placeholder="Cari klien, nomor register, atau keterangan..."
                    className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <select
                  value={actCatFilter}
                  onChange={(e) => {
                    setActCatFilter(e.target.value);
                    setActPage(1);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="ALL">Semua Kategori</option>
                  {MONTHLY_ACTIVITY_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.shortName}
                    </option>
                  ))}
                </select>
                <select
                  value={actSourceFilter}
                  onChange={(e) => {
                    setActSourceFilter(e.target.value);
                    setActPage(1);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="ALL">Semua Sumber</option>
                  <option value="INVOICE">Invoice</option>
                  <option value="MANUAL">Manual</option>
                  <option value="WORK_MANAGEMENT">Work Management</option>
                </select>
                <select
                  value={actVerifyFilter}
                  onChange={(e) => {
                    setActVerifyFilter(e.target.value);
                    setActPage(1);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="ALL">Semua Status Verifikasi</option>
                  <option value="CONFIRMED">Terkonfirmasi</option>
                  <option value="PENDING_CONFIRMATION">Menunggu Konfirmasi</option>
                  <option value="NEEDS_RECONCILIATION">Perlu Rekonsiliasi</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {unclassifiedFinalInvoices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setClassifyModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold"
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span>Klasifikasi Invoice ({unclassifiedFinalInvoices.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openNewActivityModal()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Catat Kegiatan</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={actPeriodOnly}
                  onChange={(e) => {
                    setActPeriodOnly(e.target.checked);
                    setActPage(1);
                  }}
                  className="rounded border-slate-300 text-[#12695E]"
                />
                <span>
                  Hanya periode {getIndonesianMonthName(selectedMonth)} {selectedYear}
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={actShowCancelled}
                  onChange={(e) => {
                    setActShowCancelled(e.target.checked);
                    setActPage(1);
                  }}
                  className="rounded border-slate-300 text-[#12695E]"
                />
                <span>Tampilkan yang dibatalkan</span>
              </label>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tanggal</th>
                    <th className="px-4 py-3 font-semibold">Kategori</th>
                    <th className="px-4 py-3 font-semibold text-right">Jumlah</th>
                    <th className="px-4 py-3 font-semibold">Register / Klien</th>
                    <th className="px-4 py-3 font-semibold">Sumber</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedActivities.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        Belum ada catatan kegiatan yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    pagedActivities.map((act) => {
                      const linkedInvCount = bundle.invoiceLinks.filter(
                        (l) => l.activityId === act.id && l.status === 'ACTIVE',
                      ).length;
                      return (
                        <tr
                          key={act.id}
                          className={`hover:bg-slate-50/70 ${
                            act.status === 'CANCELLED' ? 'opacity-50 line-through' : ''
                          }`}
                        >
                          <td className="px-4 py-3 whitespace-nowrap tabular-nums text-slate-700">
                            {formatIndonesianShortDate(act.activityDate)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#172A3A]">
                            {CATEGORY_BY_ID[act.categoryId].shortName}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-[#12695E] tabular-nums">
                            {act.quantity}
                          </td>
                          <td className="px-4 py-3 max-w-[260px]">
                            <div className="font-medium text-[#172A3A] truncate">
                              {act.clientReference || '—'}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {act.registerNumber ? `Reg. ${act.registerNumber} · ` : ''}
                              {act.description || 'Tanpa keterangan'}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px]">
                              {act.sourceType}
                              {linkedInvCount > 0 ? ` (${linkedInvCount} Inv)` : ''}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {act.status === 'CANCELLED' ? (
                              <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 text-[11px]">
                                Dibatalkan
                              </span>
                            ) : act.verificationStatus === 'CONFIRMED' ? (
                              <span className="px-2 py-0.5 rounded bg-[#E6F6F0] text-[#0E6245] text-[11px] font-medium">
                                Terkonfirmasi
                              </span>
                            ) : act.verificationStatus === 'NEEDS_RECONCILIATION' ? (
                              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px]">
                                Perlu Rekonsiliasi
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[11px]">
                                Menunggu Konfirmasi
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => setDetailActivity(act)}
                              title="Lihat Detail"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {act.status === 'ACTIVE' && (
                              <>
                                {act.verificationStatus !== 'CONFIRMED' && (
                                  <button
                                    type="button"
                                    title="Konfirmasi Kegiatan"
                                    onClick={async () => {
                                      await api.confirmNotaryActivity(act.id);
                                      await loadBundle();
                                    }}
                                    className="p-1.5 rounded-lg text-[#0E6245] hover:bg-[#E6F6F0]"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Edit"
                                  onClick={() => openEditActivityModal(act)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Batalkan (Soft Cancel)"
                                  onClick={async () => {
                                    await api.cancelNotaryActivity(act.id);
                                    await loadBundle();
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {totalActPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Menampilkan {pagedActivities.length} dari {filteredActivities.length} catatan
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={actPage <= 1}
                    onClick={() => setActPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <span className="px-2 tabular-nums">
                    {actPage} / {totalActPages}
                  </span>
                  <button
                    type="button"
                    disabled={actPage >= totalActPages}
                    onClick={() => setActPage((p) => Math.min(totalActPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 disabled:opacity-40"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: ARSIP LAPORAN & STATUS 12 BULAN                             */}
      {/* ================================================================= */}
      {activeTab === 'arsip' && (
        <div className="space-y-5">
          {/* Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-slate-600">Tahun Arsip:</label>
              <input
                type="number"
                min={2000}
                max={2100}
                value={archiveYear}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  if (y >= 2000 && y <= 2100) setArchiveYear(y);
                }}
                className="w-24 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold tabular-nums"
              />
              <select
                value={archiveStatusFilter}
                onChange={(e) =>
                  setArchiveStatusFilter(e.target.value as 'ALL' | 'DRAFT' | 'FINAL')
                }
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Status</option>
                <option value="FINAL">Hanya FINAL</option>
                <option value="DRAFT">Hanya DRAFT</option>
              </select>
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="Cari nomor surat / bulan..."
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs min-w-[180px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedZipIds.length > 0 && (
                <button
                  type="button"
                  disabled={zipBusy}
                  onClick={() => {
                    const chosen = bundle.reports.filter((r) => selectedZipIds.includes(r.id));
                    void handleBulkZipDownload(chosen, `${archiveYear}_Terpilih`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#12695E] bg-[#E9F5F3] text-[#12695E] text-xs font-semibold"
                >
                  <FileArchive className="w-3.5 h-3.5" />
                  <span>Unduh ZIP Terpilih ({selectedZipIds.length})</span>
                </button>
              )}
              <button
                type="button"
                disabled={
                  zipBusy ||
                  filteredArchiveReports.filter((r) => r.status === 'FINAL').length === 0
                }
                onClick={() =>
                  handleBulkZipDownload(filteredArchiveReports, `Tahun_${archiveYear}`)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#172A3A] hover:bg-[#10202d] text-white text-xs font-semibold disabled:opacity-40"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>{zipBusy ? 'Membuat ZIP...' : `Unduh ZIP Tahun ${archiveYear}`}</span>
              </button>
            </div>
          </div>

          {/* Archive Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-3 w-8"></th>
                    <th className="px-4 py-3 font-semibold">Periode</th>
                    <th className="px-4 py-3 font-semibold">Nomor Surat</th>
                    <th className="px-4 py-3 font-semibold text-right">Total</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Pengiriman MPD</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredArchiveReports.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        Belum ada arsip laporan bulanan untuk tahun {archiveYear}.
                      </td>
                    </tr>
                  ) : (
                    filteredArchiveReports.map((rep) => {
                      const isSel = selectedZipIds.includes(rep.id);
                      return (
                        <tr key={rep.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-3">
                            {rep.status === 'FINAL' && (
                              <input
                                type="checkbox"
                                checked={isSel}
                                onChange={(e) =>
                                  setSelectedZipIds((prev) =>
                                    e.target.checked
                                      ? [...prev, rep.id]
                                      : prev.filter((id) => id !== rep.id),
                                  )
                                }
                                className="rounded border-slate-300 text-[#12695E]"
                              />
                            )}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#172A3A] whitespace-nowrap">
                            {getIndonesianMonthName(rep.reportMonth)} {rep.reportYear}
                            {rep.revisionNumber > 0 && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] text-slate-600">
                                Rev #{rep.revisionNumber}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {rep.reportNumber || <span className="italic text-slate-400">Belum diisi</span>}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-[#172A3A]">
                            {rep.totalCount}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {rep.status === 'FINAL' ? (
                              <span className="px-2 py-0.5 rounded bg-[#E6F6F0] text-[#0E6245] text-[11px] font-semibold">
                                FINAL {!rep.isActiveVersion ? '(Lama)' : ''}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-semibold">
                                DRAFT
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                SUBMISSION_BADGE[rep.submissionStatus].cls
                              }`}
                            >
                              {SUBMISSION_BADGE[rep.submissionStatus].label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onChangeSubRoute(
                                  rep.status === 'FINAL'
                                    ? { mode: 'detail', reportId: rep.id }
                                    : { mode: 'edit', reportId: rep.id },
                                )
                              }
                              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-[#172A3A]"
                            >
                              {rep.status === 'FINAL' ? 'Buka' : 'Edit'}
                            </button>
                            {rep.status === 'FINAL' ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  const bytes = await api.fetchMonthlyReportFinalPdfBytes(rep.id);
                                  triggerBrowserDownload(
                                    new Blob([bytes as BlobPart], { type: 'application/pdf' }),
                                    sanitizeMonthlyReportFilename(
                                      rep.reportMonth,
                                      rep.reportYear,
                                      rep.revisionNumber,
                                    ),
                                  );
                                }}
                                title="Unduh PDF Final"
                                className="p-1.5 rounded-lg text-[#12695E] hover:bg-[#E9F5F3]"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.deleteMonthlyReportDraft(rep.id);
                                  await loadBundle();
                                }}
                                title="Hapus Draft"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 12-Month Completeness Status Table (Monthly Tracking Only) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-[#172A3A]">
                Status Kelengkapan Laporan Bulanan ({archiveYear})
              </h2>
              <p className="text-xs text-slate-500">
                Pantau status pelaporan setiap bulan untuk memastikan tidak ada bulan yang terlewat dikirim ke MPD.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {MONTHS_ID.map((mName, idx) => {
                const mNum = idx + 1;
                const activeRep = selectActiveReportForPeriod(bundle.reports, archiveYear, mNum);
                return (
                  <div
                    key={mName}
                    className="rounded-xl border border-slate-200 p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[#172A3A]">{mName}</span>
                      {activeRep ? (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            activeRep.status === 'FINAL'
                              ? 'bg-[#E6F6F0] text-[#0E6245]'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {activeRep.status}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px]">
                          Belum
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {activeRep
                        ? `${activeRep.totalCount} kegiatan · ${SUBMISSION_BADGE[activeRep.submissionStatus].label}`
                        : 'Belum dibuat'}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        activeRep
                          ? onChangeSubRoute(
                              activeRep.status === 'FINAL'
                                ? { mode: 'detail', reportId: activeRep.id }
                                : { mode: 'edit', reportId: activeRep.id },
                            )
                          : onChangeSubRoute({ mode: 'new', month: mNum, year: archiveYear })
                      }
                      className="text-[11px] font-semibold text-[#12695E] hover:underline text-left"
                    >
                      {activeRep ? 'Buka Laporan →' : '+ Buat Laporan'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT ACTIVITY */}
      {activityModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveActivityForm}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#172A3A]">
                {editingActivity ? 'Edit Catatan Kegiatan' : 'Catat Kegiatan Notaris'}
              </h2>
              <button type="button" onClick={() => setActivityModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kategori *</label>
                  <select
                    value={actForm.categoryId}
                    onChange={(e) =>
                      setActForm((f) => ({
                        ...f,
                        categoryId: e.target.value as MonthlyActivityCategoryId,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    {MONTHLY_ACTIVITY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jumlah *</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setActForm((f) => ({ ...f, quantity: Math.max(1, f.quantity - 1) }))
                      }
                      className="w-9 h-9 rounded-xl border border-slate-300 flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={99999}
                      required
                      value={actForm.quantity}
                      onChange={(e) =>
                        setActForm((f) => ({
                          ...f,
                          quantity: Math.max(1, Math.min(99999, Math.trunc(Number(e.target.value) || 1))),
                        }))
                      }
                      className="flex-1 h-9 rounded-xl border border-slate-300 text-center font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setActForm((f) => ({ ...f, quantity: Math.min(99999, f.quantity + 1) }))
                      }
                      className="w-9 h-9 rounded-xl border border-slate-300 flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Tanggal Kegiatan *
                  </label>
                  <input
                    type="date"
                    required
                    value={actForm.activityDate}
                    onChange={(e) => setActForm((f) => ({ ...f, activityDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Status Verifikasi
                  </label>
                  <select
                    value={actForm.verificationStatus}
                    onChange={(e) =>
                      setActForm((f) => ({
                        ...f,
                        verificationStatus: e.target.value as ActivityVerificationStatus,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="CONFIRMED">Terkonfirmasi (masuk hitungan otomatis)</option>
                    <option value="PENDING_CONFIRMATION">Menunggu Konfirmasi</option>
                    <option value="NEEDS_RECONCILIATION">Perlu Rekonsiliasi</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Nomor Register / Repertorium (pisahkan koma jika lebih dari 1)
                </label>
                <input
                  type="text"
                  value={actForm.registerInput}
                  onChange={(e) => setActForm((f) => ({ ...f, registerInput: e.target.value }))}
                  placeholder="cth: 12, 13"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
                {modalDuplicateMatches.length > 0 && (
                  <div className="mt-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Terdeteksi {modalDuplicateMatches.length} catatan lain dengan nomor register yang sama di tahun ini.
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Nama Klien / Pihak Terkait (Opsional)
                </label>
                <input
                  type="text"
                  value={actForm.clientReference}
                  onChange={(e) => setActForm((f) => ({ ...f, clientReference: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Keterangan / Jenis Akta (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={actForm.description}
                  onChange={(e) => setActForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="cth: Akta Pendirian PT / Perubahan Anggaran Dasar"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActivityModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingAct}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingAct ? 'Menyimpan...' : 'Simpan Kegiatan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: KLASIFIKASI INVOICE EXISTING (SINGLE & BULK) */}
      {classifyModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleBulkClassifyInvoices}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#172A3A]">
                  Klasifikasi Invoice Final Existing ({unclassifiedFinalInvoices.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Tidak mengubah PDF Invoice Final maupun data keuangan. Hanya mencatat jumlah kegiatan untuk Laporan Bulanan.
                </p>
              </div>
              <button type="button" onClick={() => setClassifyModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Kategori untuk Invoice Terpilih
                  </label>
                  <select
                    value={bulkCategoryId}
                    onChange={(e) =>
                      setBulkCategoryId(e.target.value as MonthlyActivityCategoryId)
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                  >
                    {MONTHLY_ACTIVITY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Jumlah per Invoice
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={bulkQtyPerInvoice}
                    onChange={(e) =>
                      setBulkQtyPerInvoice(Math.max(1, Math.trunc(Number(e.target.value) || 1)))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 tabular-nums"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {unclassifiedFinalInvoices.length === 0 ? (
                  <div className="p-6 text-center text-slate-500">
                    Semua Invoice Final sudah diklasifikasi.
                  </div>
                ) : (
                  unclassifiedFinalInvoices.map((inv) => {
                    const checked = bulkClassifyIds.includes(inv.id);
                    return (
                      <div key={inv.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setBulkClassifyIds((prev) =>
                                e.target.checked
                                  ? [...prev, inv.id]
                                  : prev.filter((id) => id !== inv.id),
                              )
                            }
                            className="mt-0.5 rounded border-slate-300 text-[#12695E]"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[#172A3A] truncate">
                              {inv.letterNumber} · {inv.clientName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {formatIndonesianShortDate(inv.documentDate)} · {formatRupiah(inv.totalAmount)} ·{' '}
                              {inv.subject || '—'}
                            </div>
                          </div>
                        </label>
                        <button
                          type="button"
                          disabled={classifyingBusy}
                          onClick={() =>
                            handleMarkInvoiceNotIncluded(inv.id, inv.documentDate, inv.clientName)
                          }
                          className="text-[11px] text-slate-500 hover:text-slate-800 underline shrink-0"
                        >
                          Bukan Kegiatan
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                {bulkClassifyIds.length} invoice terpilih → +{bulkClassifyIds.length * bulkQtyPerInvoice}{' '}
                {CATEGORY_BY_ID[bulkCategoryId].shortName}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setClassifyModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={bulkClassifyIds.length === 0 || classifyingBusy}
                  className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {classifyingBusy
                    ? 'Menyimpan...'
                    : `Klasifikasi ${bulkClassifyIds.length} Invoice`}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* DRAWER: ACTIVITY DETAIL & AUDIT TRAIL */}
      {detailActivity && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/45 flex justify-end">
          <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#172A3A]">Detail Catatan Kegiatan</h2>
              <button type="button" onClick={() => setDetailActivity(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              <dl className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50">
                  <dt className="text-slate-500">Kategori</dt>
                  <dd className="font-semibold text-[#172A3A] mt-0.5">
                    {CATEGORY_BY_ID[detailActivity.categoryId].shortName}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <dt className="text-slate-500">Jumlah</dt>
                  <dd className="font-bold text-[#12695E] text-base mt-0.5 tabular-nums">
                    {detailActivity.quantity} {CATEGORY_BY_ID[detailActivity.categoryId].defaultUnit}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <dt className="text-slate-500">Tanggal Kegiatan</dt>
                  <dd className="font-semibold text-[#172A3A] mt-0.5">
                    {formatIndonesianLongDate(detailActivity.activityDate)}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <dt className="text-slate-500">Sumber</dt>
                  <dd className="font-semibold text-[#172A3A] mt-0.5">
                    {detailActivity.sourceType}
                  </dd>
                </div>
              </dl>

              <div className="space-y-1.5">
                <div className="font-semibold text-[#172A3A]">Nomor Register / Repertorium</div>
                <div className="text-slate-600">
                  {detailActivity.registerNumbers.length > 0
                    ? detailActivity.registerNumbers.join(', ')
                    : detailActivity.registerNumber || 'Tidak dicantumkan (agregat)'}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-semibold text-[#172A3A]">Klien & Keterangan</div>
                <div className="text-slate-600">
                  {detailActivity.clientReference || '—'} · {detailActivity.description || '—'}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="font-semibold text-[#172A3A]">Riwayat Audit</div>
                {bundle.auditLogs
                  .filter((l) => l.referenceId === detailActivity.id)
                  .slice(0, 10)
                  .map((log) => (
                    <div key={log.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="font-semibold text-[#172A3A]">{log.eventType}</div>
                      <div className="text-[11px] text-slate-600">
                        {log.newValue || log.reason || '—'}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {log.actorName} · {formatIndonesianShortDate(log.createdAt.slice(0, 10))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
