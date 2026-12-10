import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  List,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  addDaysIso,
  formatIndonesianLongDate,
  formatIndonesianShortDate,
  getJakartaTodayIso,
} from '../../shared/domain';
import type {
  DerivedCalendarAgendaItem,
  EnrichedWorkItem,
  WorkAgendaStatus,
  WorkAgendaType,
  WorkCalendarEvent,
  WorkDataBundle,
} from '../../shared/types';
import { buildDerivedCalendarAgenda, WORK_AGENDA_TYPE_LABELS } from '../../shared/workDomain';

interface WorkCalendarTabProps {
  bundle: WorkDataBundle;
  enrichedWorks: EnrichedWorkItem[];
  onOpenWork: (workId: string) => void;
  onRefresh: () => Promise<void>;
}

const AGENDA_BADGE_COLORS: Record<WorkAgendaType, string> = {
  WORK_RECEIVED: 'bg-slate-100 text-slate-700 border-slate-200',
  WORK_DEADLINE: 'bg-red-50 text-[#991B1B] border-red-200',
  CHECKLIST_DEADLINE: 'bg-amber-50 text-amber-800 border-amber-200',
  FOLLOW_UP: 'bg-blue-50 text-blue-800 border-blue-200',
  SIGNING: 'bg-purple-50 text-purple-800 border-purple-200',
  CLIENT_MEETING: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  DOCUMENT_HANDOVER: 'bg-emerald-50 text-[#0E6245] border-emerald-200',
  PAYMENT_DUE: 'bg-orange-50 text-orange-800 border-orange-200',
  CUSTOM: 'bg-[#12695E]/10 text-[#12695E] border-[#12695E]/25',
};

export function WorkCalendarTab({
  bundle,
  enrichedWorks,
  onOpenWork,
  onRefresh,
}: WorkCalendarTabProps) {
  const todayIso = getJakartaTodayIso();
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'agenda'>('month');
  const [anchorDate, setAnchorDate] = useState(todayIso);
  const [filterType, setFilterType] = useState<'ALL' | WorkAgendaType>('ALL');
  const [selectedAgenda, setSelectedAgenda] = useState<DerivedCalendarAgendaItem | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formState, setFormState] = useState({
    title: '',
    agendaType: 'SIGNING' as WorkAgendaType,
    workId: '',
    eventDate: todayIso,
    startTime: '10:00',
    endTime: '11:00',
    location: 'Kantor Notaris',
    assigneeId: '',
    notes: '',
    status: 'TERJADWAL' as WorkAgendaStatus,
  });

  const allAgendaItems = useMemo(() => {
    const items = buildDerivedCalendarAgenda({
      enrichedWorks,
      checklistsByWorkId: bundle.checklistsByWorkId,
      customEvents: bundle.calendarEvents,
      assignees: bundle.assignees,
      invoiceDueDaysAfterIssue: bundle.settings.invoiceDueDaysAfterIssue,
    });
    if (filterType === 'ALL') return items;
    return items.filter((it) => it.agendaType === filterType);
  }, [
    enrichedWorks,
    bundle.checklistsByWorkId,
    bundle.calendarEvents,
    bundle.assignees,
    bundle.settings.invoiceDueDaysAfterIssue,
    filterType,
  ]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, DerivedCalendarAgendaItem[]>();
    for (const item of allAgendaItems) {
      const arr = map.get(item.eventDate) || [];
      arr.push(item);
      map.set(item.eventDate, arr);
    }
    return map;
  }, [allAgendaItems]);

  const monthDays = useMemo(() => {
    const [y, m] = anchorDate.split('-').map(Number);
    const firstOfMonth = new Date(Date.UTC(y, m - 1, 1));
    const startWeekday = (firstOfMonth.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const gridStart = new Date(Date.UTC(y, m - 1, 1 - startWeekday));
    const cells: Array<{ iso: string; dayNum: number; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const dt = new Date(gridStart.getTime() + i * 86400000);
      cells.push({
        iso: dt.toISOString().slice(0, 10),
        dayNum: dt.getUTCDate(),
        inMonth: dt.getUTCMonth() === m - 1,
      });
    }
    return cells;
  }, [anchorDate]);

  const weekDays = useMemo(() => {
    const [y, m, d] = anchorDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const offsetMon = (dt.getUTCDay() + 6) % 7;
    const startIso = addDaysIso(anchorDate, -offsetMon);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(startIso, i));
  }, [anchorDate]);

  const shiftAnchor = (delta: number) => {
    if (viewMode === 'week') {
      setAnchorDate(addDaysIso(anchorDate, delta * 7));
      return;
    }
    const [y, m] = anchorDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setAnchorDate(dt.toISOString().slice(0, 10));
  };

  const openNewEventModal = (defaultDate?: string) => {
    setEditingEventId(null);
    setFormState({
      title: '',
      agendaType: 'SIGNING',
      workId: bundle.works.find((w) => !w.isArchived && !w.isDraft)?.id || '',
      eventDate: defaultDate || todayIso,
      startTime: '10:00',
      endTime: '11:00',
      location: 'Kantor Notaris',
      assigneeId: '',
      notes: '',
      status: 'TERJADWAL',
    });
    setFormOpen(true);
  };

  const openEditCustomEvent = (ev: WorkCalendarEvent) => {
    setEditingEventId(ev.id);
    setFormState({
      title: ev.title,
      agendaType: ev.agendaType,
      workId: ev.workId,
      eventDate: ev.eventDate,
      startTime: ev.startTime,
      endTime: ev.endTime,
      location: ev.location,
      assigneeId: ev.assigneeId,
      notes: ev.notes,
      status: ev.status,
    });
    setSelectedAgenda(null);
    setFormOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.title.trim()) return;
    setSaving(true);
    try {
      await api.saveWorkCalendarEvent({
        id: editingEventId || undefined,
        ...formState,
      });
      setFormOpen(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustomEvent = async (eventId: string) => {
    await api.deleteWorkCalendarEvent(eventId);
    setSelectedAgenda(null);
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#F3F6F9] p-1 rounded-xl">
            {[
              { id: 'month' as const, label: 'Bulanan', icon: Calendar },
              { id: 'week' as const, label: 'Mingguan', icon: Calendar },
              { id: 'agenda' as const, label: 'Daftar Agenda', icon: List },
            ].map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
                    viewMode === v.id ? 'bg-white text-[#12695E] shadow-xs' : 'text-[#172A3A]/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftAnchor(-1)}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50"
              aria-label="Periode sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(todayIso)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium hover:bg-slate-50"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => shiftAnchor(1)}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50"
              aria-label="Periode berikutnya"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="text-xs font-semibold text-[#172A3A] px-2">
              {formatIndonesianLongDate(anchorDate)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter jenis agenda"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as 'ALL' | WorkAgendaType)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="ALL">Semua Jenis Agenda</option>
            {Object.entries(WORK_AGENDA_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => openNewEventModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Tambah Agenda</span>
          </button>
        </div>
      </div>

      {/* MONTH GRID */}
      {viewMode === 'month' && (
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-[#F8FAFC] text-center text-[11px] font-semibold text-[#172A3A]/75 py-2.5">
            {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {monthDays.map((cell) => {
              const events = itemsByDate.get(cell.iso) || [];
              const isToday = cell.iso === todayIso;
              return (
                <div
                  key={cell.iso}
                  className={`min-h-[104px] p-1.5 flex flex-col gap-1 ${
                    !cell.inMonth ? 'bg-slate-50/70 opacity-60' : 'bg-white'
                  } ${isToday ? 'ring-2 ring-inset ring-[#12695E]' : ''}`}
                >
                  <div className="flex items-center justify-between px-1">
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        isToday ? 'text-[#12695E]' : 'text-[#172A3A]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    <button
                      type="button"
                      onClick={() => openNewEventModal(cell.iso)}
                      aria-label={`Tambah agenda pada ${cell.iso}`}
                      className="text-slate-400 hover:text-[#12695E] text-xs"
                    >
                      +
                    </button>
                  </div>
                  <div className="space-y-1 overflow-y-auto max-h-[82px]">
                    {events.slice(0, 3).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSelectedAgenda(ev)}
                        className={`w-full text-left px-1.5 py-1 rounded border text-[10px] font-medium truncate ${AGENDA_BADGE_COLORS[ev.agendaType]}`}
                      >
                        {ev.startTime ? `${ev.startTime} ` : ''}
                        {ev.title}
                      </button>
                    ))}
                    {events.length > 3 && (
                      <span className="block text-[10px] text-[#172A3A]/60 px-1">
                        +{events.length - 3} agenda lain
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* WEEK GRID */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5">
          {weekDays.map((iso) => {
            const events = itemsByDate.get(iso) || [];
            const isToday = iso === todayIso;
            return (
              <div
                key={iso}
                className={`rounded-2xl border bg-white p-3 space-y-2 ${
                  isToday ? 'border-[#12695E] ring-1 ring-[#12695E]' : 'border-slate-200/90'
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-semibold text-[#172A3A] tabular-nums">
                    {formatIndonesianShortDate(iso)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openNewEventModal(iso)}
                    className="text-xs text-[#12695E] font-semibold"
                  >
                    +
                  </button>
                </div>
                {events.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-4 text-center">Kosong</p>
                ) : (
                  <div className="space-y-1.5">
                    {events.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSelectedAgenda(ev)}
                        className={`w-full text-left p-2 rounded-xl border text-[11px] space-y-0.5 ${AGENDA_BADGE_COLORS[ev.agendaType]}`}
                      >
                        <p className="font-semibold line-clamp-2">{ev.title}</p>
                        {ev.workNumber && <p className="text-[10px] opacity-80">{ev.workNumber}</p>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* AGENDA LIST */}
      {viewMode === 'agenda' && (
        <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100">
          {allAgendaItems.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#172A3A]/60">
              Belum ada jadwal agenda, penandatanganan, atau deadline aktif.
            </p>
          ) : (
            allAgendaItems.map((ev) => (
              <div
                key={ev.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#172A3A] tabular-nums">
                      {formatIndonesianShortDate(ev.eventDate)}
                      {ev.startTime ? ` · ${ev.startTime}` : ''}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-medium ${AGENDA_BADGE_COLORS[ev.agendaType]}`}
                    >
                      {WORK_AGENDA_TYPE_LABELS[ev.agendaType]}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#172A3A]">{ev.title}</p>
                  <p className="text-xs text-[#172A3A]/65">
                    {[ev.workNumber, ev.clientName, ev.location].filter(Boolean).join(' · ') ||
                      ev.notes}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {ev.workId && (
                    <button
                      type="button"
                      onClick={() => onOpenWork(ev.workId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#12695E]/10 text-[#12695E] text-xs font-medium"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Buka Pekerjaan</span>
                    </button>
                  )}
                  {ev.customEvent && (
                    <button
                      type="button"
                      onClick={() => openEditCustomEvent(ev.customEvent!)}
                      className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Selected Agenda Detail Popover */}
      {selectedAgenda && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <span
                className={`px-2.5 py-0.5 rounded border text-xs font-medium ${AGENDA_BADGE_COLORS[selectedAgenda.agendaType]}`}
              >
                {WORK_AGENDA_TYPE_LABELS[selectedAgenda.agendaType]}
              </span>
              <button
                type="button"
                onClick={() => setSelectedAgenda(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-xs">
              <h3 className="text-base font-semibold text-[#172A3A]">{selectedAgenda.title}</h3>
              <p className="text-[#172A3A]/75 tabular-nums">
                Tanggal: <strong>{formatIndonesianLongDate(selectedAgenda.eventDate)}</strong>
                {selectedAgenda.startTime
                  ? ` · ${selectedAgenda.startTime}${selectedAgenda.endTime ? `–${selectedAgenda.endTime}` : ''}`
                  : ''}
              </p>
              {selectedAgenda.workNumber && (
                <p className="text-[#172A3A]/80">
                  Pekerjaan: <strong>{selectedAgenda.workNumber}</strong> — {selectedAgenda.workName}
                </p>
              )}
              {selectedAgenda.location && (
                <p className="text-[#172A3A]/75">Lokasi: {selectedAgenda.location}</p>
              )}
              {selectedAgenda.notes && (
                <p className="rounded-xl bg-[#F8FAFC] p-3 text-[#172A3A]/80">{selectedAgenda.notes}</p>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {selectedAgenda.customEvent && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditCustomEvent(selectedAgenda.customEvent!)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCustomEvent(selectedAgenda.customEvent!.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-[#991B1B] text-xs font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  </>
                )}
              </div>
              {selectedAgenda.workId && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedAgenda.workId;
                    setSelectedAgenda(null);
                    onOpenWork(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] text-white text-xs font-medium"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Buka Pekerjaan</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Event Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#172A3A]">
                {editingEventId ? 'Edit Agenda Kerja' : 'Tambah Agenda Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveEvent} className="p-5 space-y-3 text-xs">
              <label className="block font-medium text-[#172A3A] space-y-1">
                <span>Judul Agenda *</span>
                <input
                  type="text"
                  required
                  value={formState.title}
                  onChange={(e) => setFormState((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Contoh: Penandatanganan Akta Pendirian PT..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Jenis Agenda</span>
                  <select
                    value={formState.agendaType}
                    onChange={(e) =>
                      setFormState((f) => ({ ...f, agendaType: e.target.value as WorkAgendaType }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="SIGNING">Penandatanganan Akta</option>
                    <option value="CLIENT_MEETING">Pertemuan Klien</option>
                    <option value="FOLLOW_UP">Follow-up Klien</option>
                    <option value="DOCUMENT_HANDOVER">Penyerahan Dokumen</option>
                    <option value="CUSTOM">Agenda Custom</option>
                  </select>
                </label>
                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Tautkan Pekerjaan (Opsional)</span>
                  <select
                    value={formState.workId}
                    onChange={(e) => setFormState((f) => ({ ...f, workId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">— Agenda Kantor Umum —</option>
                    {bundle.works
                      .filter((w) => !w.isArchived)
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.workNumber} · {w.workName}
                        </option>
                      ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Tanggal</span>
                  <input
                    type="date"
                    required
                    value={formState.eventDate}
                    onChange={(e) => setFormState((f) => ({ ...f, eventDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </label>
                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Jam Mulai</span>
                  <input
                    type="time"
                    value={formState.startTime}
                    onChange={(e) => setFormState((f) => ({ ...f, startTime: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </label>
                <label className="font-medium text-[#172A3A] space-y-1">
                  <span>Jam Selesai</span>
                  <input
                    type="time"
                    value={formState.endTime}
                    onChange={(e) => setFormState((f) => ({ ...f, endTime: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </label>
              </div>

              <label className="block font-medium text-[#172A3A] space-y-1">
                <span>Lokasi</span>
                <input
                  type="text"
                  value={formState.location}
                  onChange={(e) => setFormState((f) => ({ ...f, location: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>

              <label className="block font-medium text-[#172A3A] space-y-1">
                <span>Catatan</span>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) => setFormState((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#12695E] text-white font-medium disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Agenda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
