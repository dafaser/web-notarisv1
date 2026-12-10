import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Info,
  Link2,
  Minus,
  Plus,
  Save,
  Search,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatIndonesianShortDate, getJakartaTodayIso, isValidIsoDate } from '../../shared/domain';
import {
  buildRegisterScope,
  CATEGORY_BY_ID,
  extractYearMonthFromIso,
  findPotentialDuplicateRegisterActivities,
  getIndonesianMonthName,
  MONTHLY_ACTIVITY_CATEGORIES,
} from '../../shared/monthlyReportDomain';

const CATEGORY_IDS: MonthlyActivityCategoryId[] = MONTHLY_ACTIVITY_CATEGORIES.map((c) => c.id);
import type {
  ActivityDateDefaultMode,
  ActivityVerificationStatus,
  InvoiceReportClassificationStatus,
  MonthlyActivityCategoryId,
  MonthlyReportSettings,
  NotaryActivityInvoiceLink,
  NotaryActivityRecord,
  NotaryActivityWorkLink,
} from '../../shared/monthlyReportTypes';

export interface InvoiceMonthlyActivityHandle {
  saveForInvoice: (invoiceId: string, resolvedClientName: string) => Promise<void>;
  hasPendingChanges: () => boolean;
}

interface CategoryRowState {
  existingActivityId?: string;
  quantity: number;
  activityDate: string;
  registerInput: string;
  description: string;
  verificationStatus: ActivityVerificationStatus;
}

interface InvoiceMonthlyActivitySectionProps {
  invoiceId: string | null;
  invoiceDate: string;
  clientName: string;
  workId?: string | null;
  isFinal?: boolean;
  defaultOpen?: boolean;
}

function createInitialRows(defaultDate: string): Record<MonthlyActivityCategoryId, CategoryRowState> {
  return {
    NOTARIAL_DEED: {
      quantity: 0,
      activityDate: defaultDate,
      registerInput: '',
      description: '',
      verificationStatus: 'CONFIRMED',
    },
    LEGALIZATION: {
      quantity: 0,
      activityDate: defaultDate,
      registerInput: '',
      description: '',
      verificationStatus: 'CONFIRMED',
    },
    WAARMERKING: {
      quantity: 0,
      activityDate: defaultDate,
      registerInput: '',
      description: '',
      verificationStatus: 'CONFIRMED',
    },
    PROTEST: {
      quantity: 0,
      activityDate: defaultDate,
      registerInput: '',
      description: '',
      verificationStatus: 'CONFIRMED',
    },
  };
}

function parseRegisterInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export const InvoiceMonthlyActivitySection = forwardRef<
  InvoiceMonthlyActivityHandle,
  InvoiceMonthlyActivitySectionProps
>(function InvoiceMonthlyActivitySection(
  { invoiceId, invoiceDate, clientName, workId = null, isFinal = false, defaultOpen = false },
  ref,
) {
  const [open, setOpen] = useState(defaultOpen);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);

  const [allActivities, setAllActivities] = useState<NotaryActivityRecord[]>([]);
  const [allInvoiceLinks, setAllInvoiceLinks] = useState<NotaryActivityInvoiceLink[]>([]);
  const [allWorkLinks, setAllWorkLinks] = useState<NotaryActivityWorkLink[]>([]);
  const [settings, setSettings] = useState<MonthlyReportSettings | null>(null);

  const [included, setIncluded] = useState(false);
  const [mode, setMode] = useState<'NEW' | 'LINK_EXISTING'>('NEW');
  const [activityDateMode, setActivityDateMode] = useState<ActivityDateDefaultMode>('INVOICE_DATE');
  const [customDate, setCustomDate] = useState(invoiceDate || getJakartaTodayIso());
  const [separatePerCategory, setSeparatePerCategory] = useState(false);
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<Record<MonthlyActivityCategoryId, CategoryRowState>>(() =>
    createInitialRows(invoiceDate || getJakartaTodayIso()),
  );
  const [linkedExistingIds, setLinkedExistingIds] = useState<string[]>([]);
  const [existingSearch, setExistingSearch] = useState('');

  const effectiveDefaultDate = useMemo(() => {
    if (activityDateMode === 'TODAY') return getJakartaTodayIso();
    if (activityDateMode === 'MANUAL' && isValidIsoDate(customDate)) return customDate;
    return isValidIsoDate(invoiceDate) ? invoiceDate : getJakartaTodayIso();
  }, [activityDateMode, customDate, invoiceDate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await api.getMonthlyReportBundle();
      setAllActivities(bundle.activities);
      setAllInvoiceLinks(bundle.invoiceLinks);
      setAllWorkLinks(bundle.workLinks);
      setSettings(bundle.settings);

      const activeById = new Map(
        bundle.activities.filter((a) => a.status === 'ACTIVE').map((a) => [a.id, a]),
      );

      if (invoiceId) {
        const meta = bundle.invoiceReportMetas.find((m) => m.invoiceId === invoiceId);
        const activeLinks = bundle.invoiceLinks.filter(
          (l) => l.invoiceId === invoiceId && l.status === 'ACTIVE',
        );
        const linkedActs = activeLinks
          .map((l) => activeById.get(l.activityId))
          .filter((a): a is NotaryActivityRecord => Boolean(a));

        const baseDate =
          meta?.defaultActivityDate ||
          (isValidIsoDate(invoiceDate) ? invoiceDate : getJakartaTodayIso());
        const nextRows = createInitialRows(baseDate);
        const sharedIds: string[] = [];

        // Check whether each linked activity is owned exclusively by this invoice or shared across multiple invoices
        for (const act of linkedActs) {
          const otherLinks = bundle.invoiceLinks.filter(
            (l) => l.activityId === act.id && l.status === 'ACTIVE' && l.invoiceId !== invoiceId,
          );
          const alreadyHasCategory = nextRows[act.categoryId].quantity > 0;
          if (otherLinks.length > 0 || act.sourceType !== 'INVOICE' || alreadyHasCategory) {
            sharedIds.push(act.id);
          } else {
            nextRows[act.categoryId] = {
              existingActivityId: act.id,
              quantity: act.quantity,
              activityDate: act.activityDate,
              registerInput:
                act.registerNumbers.length > 0
                  ? act.registerNumbers.join(', ')
                  : act.registerNumber,
              description: act.description,
              verificationStatus: act.verificationStatus,
            };
          }
        }

        if (meta) {
          setIncluded(meta.included);
          setActivityDateMode(meta.activityDateMode);
          setCustomDate(meta.defaultActivityDate);
          setSeparatePerCategory(meta.separatePerCategory);
          setNote(meta.note);
          setRows(nextRows);
          setLinkedExistingIds(sharedIds);
          if (sharedIds.length > 0 && CATEGORY_IDS.every((c) => nextRows[c].quantity === 0)) {
            setMode('LINK_EXISTING');
          }
          if (meta.included) setOpen(true);
        } else {
          const defIncluded = bundle.settings.enableInvoiceActivityByDefault;
          setIncluded(defIncluded);
          setActivityDateMode(bundle.settings.defaultActivityDateMode);
          setRows(createInitialRows(invoiceDate || getJakartaTodayIso()));
          setLinkedExistingIds([]);
        }
      } else {
        setIncluded(bundle.settings.enableInvoiceActivityByDefault);
        setActivityDateMode(bundle.settings.defaultActivityDateMode);
        setRows(createInitialRows(invoiceDate || getJakartaTodayIso()));
        setLinkedExistingIds([]);
      }
      setDirty(false);
    } catch {
      // Non-blocking: Invoice editor remains fully usable even if monthly report bundle fails to load
    } finally {
      setLoading(false);
    }
  }, [invoiceId, invoiceDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Keep per-category dates synced when separatePerCategory is off
  useEffect(() => {
    if (!separatePerCategory) {
      setRows((prev) => {
        const next = { ...prev };
        for (const catId of CATEGORY_IDS) {
          next[catId] = { ...next[catId], activityDate: effectiveDefaultDate };
        }
        return next;
      });
    }
  }, [effectiveDefaultDate, separatePerCategory]);

  const totalNewQty = useMemo(
    () => CATEGORY_IDS.reduce((sum, id) => sum + Math.max(0, rows[id].quantity), 0),
    [rows],
  );

  const linkedExistingActivities = useMemo(() => {
    const idSet = new Set(linkedExistingIds);
    return allActivities.filter((a) => a.status === 'ACTIVE' && idSet.has(a.id));
  }, [allActivities, linkedExistingIds]);

  const totalLinkedQty = useMemo(
    () => linkedExistingActivities.reduce((sum, a) => sum + a.quantity, 0),
    [linkedExistingActivities],
  );

  const totalCombinedQty = totalNewQty + totalLinkedQty;

  const periodBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const catId of CATEGORY_IDS) {
      const r = rows[catId];
      if (r.quantity > 0) {
        const dt = separatePerCategory && isValidIsoDate(r.activityDate) ? r.activityDate : effectiveDefaultDate;
        const { year, month } = extractYearMonthFromIso(dt);
        const key = `${getIndonesianMonthName(month)} ${year}`;
        map.set(key, (map.get(key) || 0) + r.quantity);
      }
    }
    for (const act of linkedExistingActivities) {
      const key = `${getIndonesianMonthName(act.activityMonth)} ${act.activityYear}`;
      map.set(key, (map.get(key) || 0) + act.quantity);
    }
    return Array.from(map.entries());
  }, [rows, separatePerCategory, effectiveDefaultDate, linkedExistingActivities]);

  const duplicateWarnings = useMemo(() => {
    const warnings: Array<{ categoryId: MonthlyActivityCategoryId; registerNumber: string }> = [];
    for (const catId of CATEGORY_IDS) {
      const r = rows[catId];
      if (r.quantity <= 0 || !r.registerInput.trim()) continue;
      const regs = parseRegisterInput(r.registerInput);
      const dt = separatePerCategory && isValidIsoDate(r.activityDate) ? r.activityDate : effectiveDefaultDate;
      const { year } = extractYearMonthFromIso(dt);
      const matches = findPotentialDuplicateRegisterActivities({
        activities: allActivities,
        categoryId: catId,
        registerScope: buildRegisterScope(catId, year),
        registerNumbers: regs,
        excludeActivityId: r.existingActivityId,
      });
      if (matches.length > 0) {
        warnings.push({ categoryId: catId, registerNumber: regs[0] });
      }
    }
    return warnings;
  }, [rows, separatePerCategory, effectiveDefaultDate, allActivities]);

  const availableExistingActivities = useMemo(() => {
    const workActIds = new Set(
      workId
        ? allWorkLinks
            .filter((l) => l.workId === workId && l.status === 'ACTIVE')
            .map((l) => l.activityId)
        : [],
    );
    const term = existingSearch.trim().toLowerCase();
    return allActivities
      .filter((a) => a.status === 'ACTIVE')
      .filter((a) => {
        if (!term) return true;
        return (
          a.clientReference.toLowerCase().includes(term) ||
          a.description.toLowerCase().includes(term) ||
          a.registerNumber.toLowerCase().includes(term) ||
          CATEGORY_BY_ID[a.categoryId].shortName.toLowerCase().includes(term)
        );
      })
      .sort((a, b) => {
        const aWork = workActIds.has(a.id) ? 1 : 0;
        const bWork = workActIds.has(b.id) ? 1 : 0;
        if (aWork !== bWork) return bWork - aWork;
        return b.activityDate.localeCompare(a.activityDate);
      })
      .slice(0, 30);
  }, [allActivities, allWorkLinks, workId, existingSearch]);

  const workActIdSet = useMemo(
    () =>
      new Set(
        workId
          ? allWorkLinks
              .filter((l) => l.workId === workId && l.status === 'ACTIVE')
              .map((l) => l.activityId)
          : [],
      ),
    [allWorkLinks, workId],
  );

  const invoiceLinkCountsByActId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of allInvoiceLinks) {
      if (l.status === 'ACTIVE') {
        counts.set(l.activityId, (counts.get(l.activityId) || 0) + 1);
      }
    }
    return counts;
  }, [allInvoiceLinks]);

  const updateRow = (
    catId: MonthlyActivityCategoryId,
    patch: Partial<CategoryRowState>,
  ) => {
    setRows((prev) => ({
      ...prev,
      [catId]: { ...prev[catId], ...patch },
    }));
    setDirty(true);
    setNotice(null);
  };

  const stepQuantity = (catId: MonthlyActivityCategoryId, delta: number) => {
    const current = rows[catId].quantity;
    const next = Math.max(0, Math.min(99999, current + delta));
    updateRow(catId, { quantity: next });
  };

  const toggleLinkExisting = (actId: string) => {
    setLinkedExistingIds((prev) =>
      prev.includes(actId) ? prev.filter((id) => id !== actId) : [...prev, actId],
    );
    setDirty(true);
    setNotice(null);
  };

  const persistRecording = useCallback(
    async (targetInvoiceId: string, resolvedClientName: string) => {
      const requireConfirm = settings?.requireActivityConfirmation ?? false;
      const entries = CATEGORY_IDS.filter((catId) => rows[catId].quantity > 0).map((catId) => {
        const r = rows[catId];
        const regs = parseRegisterInput(r.registerInput);
        const dt =
          separatePerCategory && isValidIsoDate(r.activityDate)
            ? r.activityDate
            : effectiveDefaultDate;
        const autoStatus: ActivityVerificationStatus =
          requireConfirm
            ? 'PENDING_CONFIRMATION'
            : r.quantity > 1 && regs.length === 0
              ? 'NEEDS_RECONCILIATION'
              : 'CONFIRMED';

        return {
          existingActivityId: r.existingActivityId,
          categoryId: catId,
          quantity: r.quantity,
          activityDate: dt,
          registerNumber: regs[0] || '',
          registerNumbers: regs,
          description: r.description.trim(),
          verificationStatus: r.existingActivityId ? r.verificationStatus : autoStatus,
        };
      });

      const hasAny = entries.length > 0 || linkedExistingIds.length > 0;
      const classificationStatus: InvoiceReportClassificationStatus = !included
        ? 'NOT_INCLUDED'
        : !hasAny
          ? 'UNCLASSIFIED'
          : requireConfirm
            ? 'PENDING_CONFIRMATION'
            : 'CONFIRMED';

      await api.saveInvoiceActivityRecording({
        invoiceId: targetInvoiceId,
        clientName: resolvedClientName,
        included,
        classificationStatus,
        activityDateMode,
        defaultActivityDate: effectiveDefaultDate,
        separatePerCategory,
        note,
        entries,
        linkedExistingActivityIds: linkedExistingIds,
        workId,
      });
      setDirty(false);
    },
    [
      settings,
      rows,
      separatePerCategory,
      effectiveDefaultDate,
      linkedExistingIds,
      included,
      activityDateMode,
      note,
      workId,
    ],
  );

  useImperativeHandle(
    ref,
    () => ({
      saveForInvoice: async (targetInvoiceId: string, resolvedClientName: string) => {
        if (!dirty && !included && linkedExistingIds.length === 0 && totalNewQty === 0) {
          return;
        }
        await persistRecording(targetInvoiceId, resolvedClientName);
      },
      hasPendingChanges: () => dirty,
    }),
    [dirty, included, linkedExistingIds.length, totalNewQty, persistRecording],
  );

  const handleManualSavePostFinal = async () => {
    if (!invoiceId || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      await persistRecording(invoiceId, clientName);
      await loadData();
      setNotice({
        type: 'ok',
        text: 'Pencatatan Laporan Bulanan berhasil disimpan. PDF Invoice Final dan data keuangan tidak berubah.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pencatatan laporan bulanan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const statusBadge = !included ? (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
      Tidak Termasuk
    </span>
  ) : totalCombinedQty > 0 ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#E6F6F0] text-[#0E6245]">
      <CheckCircle2 className="w-3 h-3" />
      Tercatat ({totalCombinedQty} kegiatan)
    </span>
  ) : (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
      Belum Diisi
    </span>
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#E9F5F3] text-[#12695E] flex items-center justify-center shrink-0 mt-0.5">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#172A3A]">
                Pencatatan Laporan Bulanan
              </h3>
              {!loading && statusBadge}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Opsional · Tidak mempengaruhi PDF Invoice atau perhitungan keuangan
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4">
          {notice && (
            <div
              role={notice.type === 'err' ? 'alert' : 'status'}
              className={`rounded-xl px-4 py-2.5 text-xs flex items-center gap-2 ${
                notice.type === 'ok'
                  ? 'bg-[#E6F6F0] text-[#0E6245]'
                  : 'bg-[#FEF2F2] border border-red-200 text-[#991B1B]'
              }`}
            >
              <span>{notice.text}</span>
            </div>
          )}

          {/* Toggle include */}
          <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
            <input
              type="checkbox"
              checked={included}
              onChange={(e) => {
                setIncluded(e.target.checked);
                setDirty(true);
                setNotice(null);
              }}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#12695E] focus:ring-[#12695E]"
            />
            <div>
              <div className="text-sm font-medium text-[#172A3A]">
                Sertakan dalam Pencatatan Laporan Bulanan
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Hitung jumlah kegiatan notaris (Akta, Legalisasi, Waarmerking, Protes) yang terkait dengan invoice ini untuk laporan bulanan MPD.
              </p>
            </div>
          </label>

          {included && (
            <div className="space-y-4">
              {/* Mode selector: New vs Link Existing (anti-double counting) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('NEW')}
                  className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors ${
                    mode === 'NEW'
                      ? 'border-[#12695E] bg-[#E9F5F3] text-[#12695E]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Catat Kegiatan Baru ({totalNewQty})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('LINK_EXISTING')}
                  className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors ${
                    mode === 'LINK_EXISTING'
                      ? 'border-[#12695E] bg-[#E9F5F3] text-[#12695E]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Hubungkan Kegiatan Existing ({linkedExistingIds.length})</span>
                </button>
              </div>

              {mode === 'NEW' ? (
                <div className="space-y-4">
                  {/* Activity Date Selector */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#12695E]" />
                          Tanggal Kegiatan Notaris
                        </span>
                      </label>
                      <select
                        value={activityDateMode}
                        onChange={(e) => {
                          setActivityDateMode(e.target.value as ActivityDateDefaultMode);
                          setDirty(true);
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A] focus:border-[#12695E] focus:outline-none"
                      >
                        <option value="INVOICE_DATE">
                          Mengikuti Tanggal Invoice ({formatIndonesianShortDate(invoiceDate || getJakartaTodayIso())})
                        </option>
                        <option value="TODAY">
                          Hari Ini ({formatIndonesianShortDate(getJakartaTodayIso())})
                        </option>
                        <option value="MANUAL">Pilih Tanggal Sendiri</option>
                      </select>
                    </div>

                    {activityDateMode === 'MANUAL' ? (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                          Tanggal Kegiatan Khusus
                        </label>
                        <input
                          type="date"
                          value={customDate}
                          onChange={(e) => {
                            setCustomDate(e.target.value);
                            setDirty(true);
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A] focus:border-[#12695E] focus:outline-none"
                        />
                      </div>
                    ) : (
                      <div className="flex items-end">
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Periode laporan dihitung berdasarkan <strong className="text-slate-700">tanggal kegiatan notaris</strong>, bukan tanggal pembayaran invoice.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Direct 4-row Number Stepper */}
                  <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                    {MONTHLY_ACTIVITY_CATEGORIES.map((cat) => {
                      const row = rows[cat.id];
                      const regs = parseRegisterInput(row.registerInput);
                      const needsReconcile = row.quantity > 1 && regs.length === 0;
                      const dupWarn = duplicateWarnings.find((w) => w.categoryId === cat.id);

                      return (
                        <div key={cat.id} className="p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#172A3A]">
                                {cat.shortName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {cat.description}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                aria-label={`Kurangi ${cat.shortName}`}
                                onClick={() => stepQuantity(cat.id, -1)}
                                disabled={row.quantity <= 0}
                                className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 disabled:opacity-40"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                max={99999}
                                step={1}
                                value={row.quantity}
                                onChange={(e) => {
                                  const n = Math.max(0, Math.min(99999, Math.trunc(Number(e.target.value) || 0)));
                                  updateRow(cat.id, { quantity: n });
                                }}
                                aria-label={`Jumlah ${cat.shortName}`}
                                className="w-16 h-8 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold text-[#172A3A] tabular-nums focus:border-[#12695E] focus:outline-none"
                              />
                              <button
                                type="button"
                                aria-label={`Tambah ${cat.shortName}`}
                                onClick={() => stepQuantity(cat.id, 1)}
                                className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {separatePerCategory && row.quantity > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1.5">
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  Tanggal Kegiatan
                                </label>
                                <input
                                  type="date"
                                  value={row.activityDate}
                                  onChange={(e) => updateRow(cat.id, { activityDate: e.target.value })}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-[#172A3A]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  No. Register / Repertorium
                                </label>
                                <input
                                  type="text"
                                  value={row.registerInput}
                                  onChange={(e) => updateRow(cat.id, { registerInput: e.target.value })}
                                  placeholder="cth: 12, 13"
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-[#172A3A]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  Keterangan Singkat
                                </label>
                                <input
                                  type="text"
                                  value={row.description}
                                  onChange={(e) => updateRow(cat.id, { description: e.target.value })}
                                  placeholder="cth: Akta Pendirian PT"
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-[#172A3A]"
                                />
                              </div>
                            </div>
                          )}

                          {needsReconcile && (
                            <div className="text-[11px] text-amber-700 flex items-center gap-1.5">
                              <Info className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Pencatatan agregat ({row.quantity} {cat.defaultUnit}) tanpa nomor register individual — ditandai perlu rekonsiliasi register.
                              </span>
                            </div>
                          )}

                          {dupWarn && (
                            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Nomor register <strong>{dupWarn.registerNumber}</strong> terdeteksi sudah ada pada kategori & tahun yang sama. Periksa agar tidak duplikat.
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Advanced toggle */}
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={separatePerCategory}
                      onChange={(e) => {
                        setSeparatePerCategory(e.target.checked);
                        setDirty(true);
                      }}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-[#12695E] focus:ring-[#12695E]"
                    />
                    <span>Atur Tanggal dan Referensi Register per Kegiatan</span>
                  </label>
                </div>
              ) : (
                /* LINK EXISTING ACTIVITIES (Prevent Double Counting for DP / Termin / Pelunasan) */
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#E9F5F3]/70 border border-[#12695E]/20 p-3 text-xs text-[#0E544B] flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      Gunakan mode ini jika invoice merupakan <strong>DP, termin, atau pelunasan</strong> untuk akta/kegiatan yang sudah pernah dicatat sebelumnya agar jumlah laporan bulanan tidak terhitung ganda.
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={existingSearch}
                      onChange={(e) => setExistingSearch(e.target.value)}
                      placeholder="Cari kegiatan berdasarkan klien, nomor register, atau keterangan..."
                      className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-[#172A3A] focus:border-[#12695E] focus:outline-none"
                    />
                  </div>

                  <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                    {availableExistingActivities.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        Belum ada catatan kegiatan aktif yang cocok.
                      </div>
                    ) : (
                      availableExistingActivities.map((act) => {
                        const checked = linkedExistingIds.includes(act.id);
                        const fromSameWork = workActIdSet.has(act.id);
                        const linkedCount = invoiceLinkCountsByActId.get(act.id) || 0;
                        return (
                          <label
                            key={act.id}
                            className={`flex items-start gap-3 p-3 cursor-pointer hover:bg-slate-50 ${
                              checked ? 'bg-[#E9F5F3]/50' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLinkExisting(act.id)}
                              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#12695E] focus:ring-[#12695E]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-semibold text-[#172A3A]">
                                  {CATEGORY_BY_ID[act.categoryId].shortName} · {act.quantity}{' '}
                                  {CATEGORY_BY_ID[act.categoryId].defaultUnit}
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  ({formatIndonesianShortDate(act.activityDate)})
                                </span>
                                {fromSameWork && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#E9F5F3] text-[#12695E] text-[10px] font-medium">
                                    Pekerjaan Sama
                                  </span>
                                )}
                                {linkedCount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                                    {linkedCount} Invoice terhubung
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600 truncate mt-0.5">
                                {act.clientReference || 'Tanpa nama klien'}
                                {act.registerNumber ? ` · Reg. ${act.registerNumber}` : ''}
                                {act.description ? ` · ${act.description}` : ''}
                              </div>
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Note */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Catatan Pencatatan (Opsional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="cth: Termin 1 dari 2, atau catatan verifikasi register..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#172A3A] focus:border-[#12695E] focus:outline-none"
                />
              </div>

              {/* Zero-count informational banner OR live summary */}
              {totalCombinedQty === 0 ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
                  <Info className="w-4 h-4 shrink-0" />
                  <span>
                    Belum ada jumlah kegiatan yang diisi. Invoice tidak akan menambah hitungan laporan bulanan.
                  </span>
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#172A3A]">
                    Total Dicatat: <strong>{totalCombinedQty} kegiatan</strong>
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {periodBreakdown.map(([periodLabel, count]) => (
                      <span
                        key={periodLabel}
                        className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-medium"
                      >
                        {periodLabel}: {count}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {isFinal && invoiceId && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={handleManualSavePostFinal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium transition-colors disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Pencatatan Laporan'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
