import React, { useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  CalendarRange,
  CheckCircle2,
  Columns3,
  Eye,
  FileCheck2,
  GanttChartSquare,
  Kanban,
  LayoutGrid,
  Pencil,
  Table as TableIcon,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  addDaysIso,
  formatIndonesianShortDate,
  formatRupiah,
  getJakartaTodayIso,
} from '../../shared/domain';
import { PAYMENT_STATUS_LABELS } from '../../shared/financialDomain';
import type {
  EnrichedWorkItem,
  WorkDataBundle,
  WorkListDisplayMode,
  WorkStatus,
  WorkTableColumnKey,
} from '../../shared/types';
import {
  ALL_WORK_TABLE_COLUMNS,
  calculateDateDiffDays,
  WORK_STATUS_BADGE_CLASSES,
} from '../../shared/workDomain';
import {
  WorkBlockerBadge,
  WorkDeadlineBadge,
  WorkPriorityBadge,
  WorkStatusBadge,
} from './WorkBadges';

interface WorkListViewsProps {
  bundle: WorkDataBundle;
  works: EnrichedWorkItem[];
  displayMode: WorkListDisplayMode;
  onChangeDisplayMode: (mode: WorkListDisplayMode) => void;
  onOpenWork: (workId: string) => void;
  onEditWork: (workId: string) => void;
  onQuickStatusChanged: (
    item: EnrichedWorkItem,
    nextStatus: WorkStatus,
  ) => Promise<void>;
  onArchiveWork: (item: EnrichedWorkItem) => Promise<void>;
  onSettingsUpdated: () => Promise<void> | void;
}

function KanbanCard({
  item,
  allStatuses,
  showValue,
  onOpenWork,
  onEditWork,
  onQuickStatusChanged,
}: {
  item: EnrichedWorkItem;
  allStatuses: WorkStatus[];
  showValue: boolean;
  onOpenWork: (workId: string) => void;
  onEditWork: (workId: string) => void;
  onQuickStatusChanged: (item: EnrichedWorkItem, nextStatus: WorkStatus) => Promise<void>;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: item.work.id,
    data: { workId: item.work.id, currentStatusId: item.work.statusId },
  });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs hover:border-[#12695E]/40 transition-colors"
    >
      <div className="flex items-start justify-between gap-2">
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing min-w-0 flex-1"
          title="Seret untuk memindahkan kolom status"
        >
          <p className="text-[11px] font-semibold text-[#12695E] tabular-nums">
            {item.work.workNumber}
          </p>
          <button
            type="button"
            onClick={() => onOpenWork(item.work.id)}
            className="text-left text-xs font-semibold text-[#172A3A] hover:text-[#12695E] line-clamp-2 mt-0.5"
          >
            {item.work.workName}
          </button>
        </div>
        <WorkPriorityBadge priority={item.work.priority} />
      </div>

      <p className="text-[11px] text-[#172A3A]/70 truncate">
        {item.work.clientSnapshot.name} · {item.work.workCategoryNameSnapshot}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <WorkDeadlineBadge
          classification={item.deadlineStatus}
          daysToDeadline={item.daysToDeadline}
        />
        <WorkBlockerBadge count={item.openBlockerCount} />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-[#172A3A]/70 tabular-nums">
          <span>Progres {item.progressPercent}%</span>
          <span>
            Berkas {item.docVerifiedCount}/{item.docTotalCount}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-[#12695E] rounded-full"
            style={{ width: `${item.progressPercent}%` }}
          />
        </div>
      </div>

      {showValue && item.financialSummary.effectiveServiceValue > 0 && (
        <p className="text-[11px] font-semibold text-[#172A3A] tabular-nums">
          Nilai: {formatRupiah(item.financialSummary.effectiveServiceValue)}
        </p>
      )}

      <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
        <select
          aria-label={`Ubah status ${item.work.workName}`}
          value={item.work.statusId}
          onChange={(e) => {
            const next = allStatuses.find((s) => s.id === e.target.value);
            if (next && next.id !== item.work.statusId) {
              void onQuickStatusChanged(item, next);
            }
          }}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2 py-1 text-[11px] text-[#172A3A]"
        >
          {allStatuses.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onEditWork(item.work.id)}
            aria-label={`Edit ${item.work.workName}`}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#172A3A]"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onOpenWork(item.work.id)}
            aria-label={`Buka detail ${item.work.workName}`}
            className="p-1.5 rounded-lg text-[#12695E] hover:bg-[#12695E]/10"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function KanbanColumn({
  status,
  items,
  allStatuses,
  showValue,
  onOpenWork,
  onEditWork,
  onQuickStatusChanged,
}: {
  status: WorkStatus;
  items: EnrichedWorkItem[];
  allStatuses: WorkStatus[];
  showValue: boolean;
  onOpenWork: (workId: string) => void;
  onEditWork: (workId: string) => void;
  onQuickStatusChanged: (item: EnrichedWorkItem, nextStatus: WorkStatus) => Promise<void>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  const palette = WORK_STATUS_BADGE_CLASSES[status.color] || WORK_STATUS_BADGE_CLASSES.slate;

  return (
    <div
      ref={setNodeRef}
      className={`w-[290px] shrink-0 rounded-2xl border p-3 flex flex-col max-h-[72vh] transition-colors ${
        isOver ? 'border-[#12695E] bg-[#12695E]/[0.05]' : 'border-slate-200/90 bg-[#F8FAFC]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-2.5 mb-2 border-b border-slate-200/80">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${palette.dot}`} />
          <span className="text-xs font-semibold text-[#172A3A] truncate">{status.name}</span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-[#172A3A] tabular-nums shrink-0">
          {items.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-[11px] text-slate-400">
            Seret kartu ke sini
          </div>
        ) : (
          items.map((item) => (
            <KanbanCard
              key={item.work.id}
              item={item}
              allStatuses={allStatuses}
              showValue={showValue}
              onOpenWork={onOpenWork}
              onEditWork={onEditWork}
              onQuickStatusChanged={onQuickStatusChanged}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function WorkListViews({
  bundle,
  works,
  displayMode,
  onChangeDisplayMode,
  onOpenWork,
  onEditWork,
  onQuickStatusChanged,
  onArchiveWork,
  onSettingsUpdated,
}: WorkListViewsProps) {
  const [sortField, setSortField] = useState<'updatedAt' | 'targetDate' | 'receivedDate' | 'progress' | 'workNumber'>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(bundle.settings.tablePreferences.pageSize || 15);
  const [columnModalOpen, setColumnModalOpen] = useState(false);
  const [savingColumns, setSavingColumns] = useState(false);
  const [visibleColsDraft, setVisibleColsDraft] = useState<WorkTableColumnKey[]>(
    bundle.settings.tablePreferences.visibleColumns,
  );
  const [colOrderDraft, setColOrderDraft] = useState<WorkTableColumnKey[]>(
    bundle.settings.tablePreferences.columnOrder,
  );
  const [timelineScale, setTimelineScale] = useState<'week' | 'month' | 'quarter'>('month');
  const [boardError, setBoardError] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const activeStatuses = useMemo(
    () => [...bundle.statuses].filter((s) => s.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    [bundle.statuses],
  );

  const sortedWorks = useMemo(() => {
    const arr = [...works];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'workNumber') {
        cmp = a.work.workNumber.localeCompare(b.work.workNumber, 'id');
      } else if (sortField === 'receivedDate') {
        cmp = a.work.receivedDate.localeCompare(b.work.receivedDate);
      } else if (sortField === 'targetDate') {
        cmp = (a.work.targetDate || '9999-12-31').localeCompare(b.work.targetDate || '9999-12-31');
      } else if (sortField === 'progress') {
        cmp = a.progressPercent - b.progressPercent;
      } else {
        cmp = a.work.updatedAt.localeCompare(b.work.updatedAt);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [works, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedWorks.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedWorks = sortedWorks.slice((safePage - 1) * pageSize, safePage * pageSize);

  const orderedVisibleColumns = useMemo(() => {
    const visSet = new Set(bundle.settings.tablePreferences.visibleColumns);
    return bundle.settings.tablePreferences.columnOrder.filter((k) => visSet.has(k));
  }, [bundle.settings.tablePreferences]);

  const handleKanbanDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const workId = String(active.id);
    const nextStatusId = String(over.id);
    const item = works.find((w) => w.work.id === workId);
    const nextStatus = activeStatuses.find((s) => s.id === nextStatusId);
    if (!item || !nextStatus || item.work.statusId === nextStatus.id) return;

    setBoardError(null);
    try {
      await onQuickStatusChanged(item, nextStatus);
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Gagal memperbarui status di Kanban.');
    }
  };

  const handleSaveColumnPreferences = async () => {
    setSavingColumns(true);
    try {
      const { updatedAt: _u, ...rest } = bundle.settings;
      await api.saveWorkSettings({
        ...rest,
        tablePreferences: {
          visibleColumns: visibleColsDraft,
          columnOrder: colOrderDraft,
          pageSize,
        },
      });
      await onSettingsUpdated();
      setColumnModalOpen(false);
    } finally {
      setSavingColumns(false);
    }
  };

  const toggleSort = (col: typeof sortField) => {
    if (sortField === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const renderTableCell = (item: EnrichedWorkItem, col: WorkTableColumnKey) => {
    const w = item.work;
    switch (col) {
      case 'workNumber':
        return <span className="font-semibold text-[#12695E] tabular-nums whitespace-nowrap">{w.workNumber}</span>;
      case 'workName':
        return (
          <button
            type="button"
            onClick={() => onOpenWork(w.id)}
            className="text-left font-semibold text-[#172A3A] hover:text-[#12695E] min-w-[180px]"
          >
            {w.workName}
          </button>
        );
      case 'clientName':
        return <span className="text-[#172A3A] whitespace-nowrap">{w.clientSnapshot.name}</span>;
      case 'service':
        return <span className="text-[#172A3A]/80 whitespace-nowrap">{w.workCategoryNameSnapshot}</span>;
      case 'receivedDate':
        return <span className="tabular-nums whitespace-nowrap">{formatIndonesianShortDate(w.receivedDate)}</span>;
      case 'targetDate':
        return (
          <div className="flex flex-col gap-1">
            <span className="tabular-nums whitespace-nowrap text-xs">
              {w.targetDate ? formatIndonesianShortDate(w.targetDate) : '—'}
            </span>
            <WorkDeadlineBadge classification={item.deadlineStatus} daysToDeadline={item.daysToDeadline} />
          </div>
        );
      case 'status':
        return <WorkStatusBadge status={item.status} />;
      case 'priority':
        return <WorkPriorityBadge priority={w.priority} />;
      case 'assignee':
        return <span className="whitespace-nowrap text-xs">{item.assignee?.name || 'Belum Ditentukan'}</span>;
      case 'progress':
        return (
          <div className="w-24 space-y-1">
            <span className="text-xs font-semibold tabular-nums">{item.progressPercent}%</span>
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-[#12695E]" style={{ width: `${item.progressPercent}%` }} />
            </div>
          </div>
        );
      case 'docCompleteness':
        return (
          <span className="tabular-nums text-xs">
            {item.docVerifiedCount}/{item.docTotalCount} terverifikasi
          </span>
        );
      case 'serviceValue':
        return (
          <span className="tabular-nums font-medium whitespace-nowrap">
            {formatRupiah(item.financialSummary.effectiveServiceValue)}
          </span>
        );
      case 'totalInvoice':
        return (
          <span className="tabular-nums font-medium whitespace-nowrap">
            {formatRupiah(item.financialSummary.totalInvoiceFinal)}
          </span>
        );
      case 'paymentStatus': {
        const fs = item.financialSummary;
        const label =
          fs.linkedInvoices.length === 0
            ? 'Belum Ditagihkan'
            : fs.remainingReceivable === 0 && fs.totalInvoiceFinal > 0
              ? PAYMENT_STATUS_LABELS.LUNAS
              : fs.paymentsReceived > 0
                ? PAYMENT_STATUS_LABELS.DIBAYAR_SEBAGIAN
                : PAYMENT_STATUS_LABELS.BELUM_DIBAYAR;
        return <span className="text-xs whitespace-nowrap">{label}</span>;
      }
      case 'updatedAt':
        return <span className="tabular-nums text-xs whitespace-nowrap">{formatIndonesianShortDate(w.updatedAt.slice(0, 10))}</span>;
      default:
        return null;
    }
  };

  // Timeline dates computation
  const todayIso = getJakartaTodayIso();
  const timelineWindow = useMemo(() => {
    const spanDays = timelineScale === 'week' ? 14 : timelineScale === 'month' ? 35 : 90;
    const leadDays = timelineScale === 'week' ? 3 : timelineScale === 'month' ? 7 : 14;
    const start = addDaysIso(todayIso, -leadDays);
    const end = addDaysIso(start, spanDays);
    return { start, end, spanDays };
  }, [timelineScale, todayIso]);

  const timelineItemsWithDeadline = sortedWorks.filter((e) => Boolean(e.work.targetDate));
  const timelineItemsWithoutDeadline = sortedWorks.filter((e) => !e.work.targetDate);

  return (
    <div className="space-y-4">
      {/* Display Mode Switcher & Table Config Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'board' as const, label: 'Kanban Board', icon: Kanban },
            { id: 'table' as const, label: 'Tabel', icon: TableIcon },
            { id: 'card' as const, label: 'Kartu', icon: LayoutGrid },
            { id: 'timeline' as const, label: 'Timeline', icon: GanttChartSquare },
          ].map((m) => {
            const Icon = m.icon;
            const active = displayMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeDisplayMode(m.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap min-h-[40px] ${
                  active
                    ? 'bg-[#12695E] text-white'
                    : 'text-[#172A3A]/75 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs text-[#172A3A]/70">
          <span className="tabular-nums font-medium">{works.length} pekerjaan ditampilkan</span>
          {displayMode === 'table' && (
            <button
              type="button"
              onClick={() => {
                setVisibleColsDraft(bundle.settings.tablePreferences.visibleColumns);
                setColOrderDraft(bundle.settings.tablePreferences.columnOrder);
                setColumnModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50"
            >
              <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Atur Kolom</span>
            </button>
          )}
        </div>
      </div>

      {boardError && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-[#991B1B]">
          {boardError}
        </div>
      )}

      {works.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-10 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#172A3A]">Tidak ada pekerjaan sesuai filter</p>
          <p className="text-xs text-[#172A3A]/65">
            Ubah filter pencarian/periode atau klik &ldquo;+ Pekerjaan Baru&rdquo; untuk memulai.
          </p>
        </div>
      ) : null}

      {/* MODE 1: KANBAN BOARD */}
      {works.length > 0 && displayMode === 'board' && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragEnd={handleKanbanDragEnd}
        >
          <div className="flex gap-3.5 overflow-x-auto pb-3">
            {activeStatuses.map((status) => (
              <KanbanColumn
                key={status.id}
                status={status}
                items={sortedWorks.filter((e) => e.work.statusId === status.id)}
                allStatuses={activeStatuses}
                showValue={bundle.settings.showValueOnKanban}
                onOpenWork={onOpenWork}
                onEditWork={onEditWork}
                onQuickStatusChanged={onQuickStatusChanged}
              />
            ))}
          </div>
        </DndContext>
      )}

      {/* MODE 2: TABLE */}
      {works.length > 0 && displayMode === 'table' && (
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[#172A3A]/75">
                <tr>
                  {orderedVisibleColumns.map((colKey) => {
                    const meta = ALL_WORK_TABLE_COLUMNS.find((c) => c.key === colKey);
                    const sortable =
                      colKey === 'workNumber' ||
                      colKey === 'receivedDate' ||
                      colKey === 'targetDate' ||
                      colKey === 'progress' ||
                      colKey === 'updatedAt';
                    return (
                      <th key={colKey} className="px-4 py-3 font-semibold whitespace-nowrap">
                        {sortable ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(colKey as typeof sortField)}
                            className="inline-flex items-center gap-1 hover:text-[#12695E]"
                          >
                            <span>{meta?.label || colKey}</span>
                            {sortField === colKey && (
                              <span>{sortDir === 'asc' ? '↑' : '↓'}</span>
                            )}
                          </button>
                        ) : (
                          meta?.label || colKey
                        )}
                      </th>
                    );
                  })}
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedWorks.map((item) => (
                  <tr key={item.work.id} className="hover:bg-slate-50/70">
                    {orderedVisibleColumns.map((colKey) => (
                      <td key={colKey} className="px-4 py-3 align-middle">
                        {renderTableCell(item, colKey)}
                      </td>
                    ))}
                    <td className="px-4 py-3 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenWork(item.work.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] font-medium hover:bg-[#12695E]/15"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Lihat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditWork(item.work.id)}
                          aria-label={`Edit ${item.work.workName}`}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {!item.work.isArchived && (
                          <button
                            type="button"
                            onClick={() => void onArchiveWork(item)}
                            aria-label={`Arsipkan ${item.work.workName}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                          >
                            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-[#172A3A]/70">Baris per halaman:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                {[10, 15, 25, 50].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="tabular-nums text-[#172A3A]/70">
                Halaman {safePage} dari {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODE 3: CARD / GRID */}
      {works.length > 0 && displayMode === 'card' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sortedWorks.map((item) => (
            <div
              key={item.work.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#12695E] tabular-nums">
                      {item.work.workNumber}
                    </p>
                    <h3 className="text-sm font-semibold text-[#172A3A] leading-snug mt-0.5">
                      {item.work.workName}
                    </h3>
                  </div>
                  <WorkPriorityBadge priority={item.work.priority} />
                </div>

                <p className="text-xs text-[#172A3A]/75">
                  {item.work.clientSnapshot.name} · {item.work.workCategoryNameSnapshot}
                </p>

                <div className="flex flex-wrap items-center gap-1.5">
                  <WorkStatusBadge status={item.status} />
                  <WorkDeadlineBadge
                    classification={item.deadlineStatus}
                    daysToDeadline={item.daysToDeadline}
                  />
                  <WorkBlockerBadge count={item.openBlockerCount} />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-[#172A3A]/75 tabular-nums">
                    <span>Progres Checklist: {item.progressPercent}%</span>
                    <span className="inline-flex items-center gap-1">
                      <FileCheck2 className="w-3.5 h-3.5 text-[#12695E]" aria-hidden="true" />
                      {item.docVerifiedCount}/{item.docTotalCount}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#12695E] rounded-full"
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-[#172A3A]/70 tabular-nums">
                  <div>
                    <span className="block text-[#172A3A]/50">Target Selesai</span>
                    <strong className="text-[#172A3A]">
                      {item.work.targetDate ? formatIndonesianShortDate(item.work.targetDate) : 'Belum ditetapkan'}
                    </strong>
                  </div>
                  <div>
                    <span className="block text-[#172A3A]/50">Total Invoice Final</span>
                    <strong className="text-[#172A3A]">
                      {formatRupiah(item.financialSummary.totalInvoiceFinal)}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenWork(item.work.id)}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium"
                >
                  <Eye className="w-4 h-4" aria-hidden="true" />
                  <span>Buka Detail</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditWork(item.work.id)}
                  className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 text-xs font-medium text-[#172A3A] hover:bg-slate-50"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODE 4: TIMELINE / GANTT */}
      {works.length > 0 && displayMode === 'timeline' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarRange className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-semibold text-[#172A3A]">
                    Timeline Target Pekerjaan
                  </h3>
                  <p className="text-xs text-[#172A3A]/65 tabular-nums">
                    Rentang: {formatIndonesianShortDate(timelineWindow.start)} –{' '}
                    {formatIndonesianShortDate(timelineWindow.end)} (Hari ini WIB ditandai garis merah)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 bg-[#F3F6F9] p-1 rounded-xl">
                {[
                  { id: 'week' as const, label: 'Mingguan' },
                  { id: 'month' as const, label: 'Bulanan' },
                  { id: 'quarter' as const, label: 'Kuartal' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setTimelineScale(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                      timelineScale === s.id
                        ? 'bg-white text-[#12695E] shadow-xs'
                        : 'text-[#172A3A]/70'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {timelineItemsWithDeadline.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#172A3A]/55">
                Belum ada pekerjaan dalam filter ini yang memiliki target penyelesaian.
              </p>
            ) : (
              <div className="space-y-2.5 overflow-x-auto">
                <div className="min-w-[640px] relative space-y-2">
                  {/* Today Marker */}
                  {(() => {
                    const offsetToday =
                      calculateDateDiffDays(timelineWindow.start, todayIso) ?? 0;
                    const todayPct = Math.max(
                      0,
                      Math.min(100, (offsetToday / timelineWindow.spanDays) * 100),
                    );
                    return (
                      <div
                        aria-hidden="true"
                        className="absolute top-0 bottom-0 w-px bg-[#991B1B]/60 z-10 pointer-events-none"
                        style={{ left: `calc(220px + (100% - 220px) * ${todayPct / 100})` }}
                      />
                    );
                  })()}

                  {timelineItemsWithDeadline.map((item) => {
                    const startD = item.work.startDate || item.work.receivedDate;
                    const endD = item.work.targetDate;
                    const sOff = Math.max(
                      0,
                      calculateDateDiffDays(timelineWindow.start, startD) ?? 0,
                    );
                    const eOff = Math.min(
                      timelineWindow.spanDays,
                      Math.max(
                        sOff + 1,
                        calculateDateDiffDays(timelineWindow.start, endD) ?? 1,
                      ),
                    );
                    const leftPct = Math.min(96, (sOff / timelineWindow.spanDays) * 100);
                    const widthPct = Math.max(
                      4,
                      ((eOff - sOff) / timelineWindow.spanDays) * 100,
                    );
                    const barColor =
                      item.deadlineStatus === 'TERLAMBAT' ||
                      item.deadlineStatus === 'JATUH_TEMPO_HARI_INI'
                        ? 'bg-[#991B1B]'
                        : item.deadlineStatus === 'MENDEKATI_DEADLINE'
                          ? 'bg-amber-500'
                          : item.work.statusClassification === 'COMPLETED'
                            ? 'bg-[#0E6245]'
                            : 'bg-[#12695E]';

                    return (
                      <div
                        key={item.work.id}
                        className="flex items-center gap-3 py-1.5 border-b border-slate-100"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenWork(item.work.id)}
                          className="w-[210px] shrink-0 text-left hover:text-[#12695E]"
                        >
                          <p className="text-xs font-semibold text-[#172A3A] truncate">
                            {item.work.workName}
                          </p>
                          <p className="text-[11px] text-[#172A3A]/60 truncate tabular-nums">
                            {item.work.workNumber} · {formatIndonesianShortDate(endD)}
                          </p>
                        </button>

                        <div className="flex-1 h-7 rounded-lg bg-slate-100 relative overflow-hidden">
                          <button
                            type="button"
                            onClick={() => onOpenWork(item.work.id)}
                            title={`${item.work.workName} (${item.progressPercent}%)`}
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            className={`absolute top-1 bottom-1 rounded-md text-white text-[10px] font-semibold px-2 truncate flex items-center ${barColor}`}
                          >
                            {item.progressPercent}%
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {timelineItemsWithoutDeadline.length > 0 && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2">
              <h4 className="text-xs font-semibold text-[#172A3A]">
                Pekerjaan Tanpa Target Deadline ({timelineItemsWithoutDeadline.length})
              </h4>
              <div className="flex flex-wrap gap-2">
                {timelineItemsWithoutDeadline.map((e) => (
                  <button
                    key={e.work.id}
                    type="button"
                    onClick={() => onOpenWork(e.work.id)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-xs text-[#172A3A]"
                  >
                    {e.work.workNumber} · {e.work.workName}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Column Visibility & Order Config Modal */}
      {columnModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="table-col-config-title"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="table-col-config-title" className="text-sm font-semibold text-[#172A3A]">
                Atur Kolom Tabel Pekerjaan
              </h3>
              <button
                type="button"
                onClick={() => setColumnModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 max-h-[65vh] overflow-y-auto space-y-1.5">
              {colOrderDraft.map((colKey, idx) => {
                const meta = ALL_WORK_TABLE_COLUMNS.find((c) => c.key === colKey);
                const checked = visibleColsDraft.includes(colKey);
                return (
                  <div
                    key={colKey}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    <label className="flex items-center gap-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setVisibleColsDraft((prev) =>
                            prev.includes(colKey)
                              ? prev.length > 1
                                ? prev.filter((k) => k !== colKey)
                                : prev
                              : [...prev, colKey],
                          )
                        }
                        className="w-4 h-4 rounded accent-[#12695E]"
                      />
                      <span>{meta?.label || colKey}</span>
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setColOrderDraft((prev) => {
                            const copy = [...prev];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            return copy;
                          })
                        }
                        className="p-1 rounded border border-slate-200 disabled:opacity-35"
                      >
                        <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === colOrderDraft.length - 1}
                        onClick={() =>
                          setColOrderDraft((prev) => {
                            const copy = [...prev];
                            [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                            return copy;
                          })
                        }
                        className="p-1 rounded border border-slate-200 disabled:opacity-35"
                      >
                        <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setColumnModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingColumns}
                onClick={handleSaveColumnPreferences}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium disabled:opacity-50"
              >
                {savingColumns ? 'Menyimpan...' : 'Simpan Kolom'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
