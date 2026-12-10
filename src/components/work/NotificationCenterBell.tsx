import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  FileWarning,
  Wallet,
} from 'lucide-react';
import { addDaysIso, formatIndonesianShortDate, getJakartaTodayIso } from '../../shared/domain';
import type { WorkReminderNotification } from '../../shared/workTypes';

interface NotificationCenterBellProps {
  notifications: WorkReminderNotification[];
  loading?: boolean;
  onRefresh?: () => void;
  onMarkRead: (notificationId: string) => Promise<void> | void;
  onMarkAllRead: () => Promise<void> | void;
  onSnooze: (notificationId: string, snoozedUntilIso: string) => Promise<void> | void;
  onOpenWork: (workId: string) => void;
}

export function NotificationCenterBell({
  notifications,
  loading = false,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onSnooze,
  onOpenWork,
}: NotificationCenterBellProps) {
  const [open, setOpen] = useState(false);
  const [filterUrgency, setFilterUrgency] = useState<'ALL' | 'UNREAD' | 'CRITICAL'>('ALL');
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (panelRef.current && e.target instanceof Node && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const criticalCount = notifications.filter((n) => !n.isRead && n.urgency === 'CRITICAL').length;

  const filtered = notifications.filter((n) => {
    if (filterUrgency === 'UNREAD') return !n.isRead;
    if (filterUrgency === 'CRITICAL') return n.urgency === 'CRITICAL';
    return true;
  });

  const renderKindIcon = (n: WorkReminderNotification) => {
    if (n.kind === 'WORK_OVERDUE' || n.kind === 'WORK_DEADLINE_TODAY') {
      return <AlertTriangle className="w-4 h-4 text-[#991B1B]" aria-hidden="true" />;
    }
    if (n.kind === 'DOCUMENT_INCOMPLETE' || n.kind === 'CHECKLIST_PENDING') {
      return <FileWarning className="w-4 h-4 text-amber-700" aria-hidden="true" />;
    }
    if (n.kind === 'INVOICE_DUE') {
      return <Wallet className="w-4 h-4 text-amber-700" aria-hidden="true" />;
    }
    return <CalendarClock className="w-4 h-4 text-[#12695E]" aria-hidden="true" />;
  };

  const todayIso = getJakartaTodayIso();

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) onRefresh?.();
        }}
        aria-label={`Pusat Pengingat (${unreadCount} belum dibaca)`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 bg-white text-[#172A3A] hover:bg-slate-50 transition-colors"
      >
        <Bell className="w-4.5 h-4.5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums ${
              criticalCount > 0 ? 'bg-[#991B1B]' : 'bg-[#12695E]'
            }`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pusat Notifikasi & Pengingat Pekerjaan"
          className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-auto sm:mt-2 w-[calc(100vw-24px)] sm:w-[410px] max-h-[80vh] flex flex-col rounded-2xl bg-white border border-slate-200/95 shadow-xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-[#F8FAFC]">
            <div>
              <h3 className="text-sm font-semibold text-[#172A3A]">Pengingat Pekerjaan</h3>
              <p className="text-[11px] text-[#172A3A]/65 tabular-nums">
                {unreadCount} belum dibaca · {notifications.length} total aktif
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => onMarkAllRead()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#12695E] hover:bg-[#12695E]/10 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tandai Semua Dibaca</span>
              </button>
            )}
          </div>

          <div className="px-4 py-2 border-b border-slate-100 flex items-center gap-1.5 bg-white">
            {[
              { id: 'ALL' as const, label: 'Semua' },
              { id: 'UNREAD' as const, label: `Belum Dibaca (${unreadCount})` },
              { id: 'CRITICAL' as const, label: 'Mendesak' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterUrgency(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  filterUrgency === tab.id
                    ? 'bg-[#172A3A] text-white'
                    : 'text-[#172A3A]/70 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading && notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#172A3A]/60">Memuat pengingat...</div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <Bell className="w-7 h-7 text-slate-300 mx-auto" aria-hidden="true" />
                <p className="text-sm font-medium text-[#172A3A]">Tidak ada pengingat</p>
                <p className="text-xs text-[#172A3A]/60">
                  Semua deadline, agenda, dan kelengkapan berkas dalam kondisi aman.
                </p>
              </div>
            ) : (
              filtered.map((item) => (
                <div
                  key={item.id}
                  className={`p-3.5 transition-colors ${
                    item.isRead ? 'bg-white' : 'bg-[#12695E]/[0.03]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        item.urgency === 'CRITICAL'
                          ? 'bg-red-50 border border-red-200'
                          : item.urgency === 'WARNING'
                            ? 'bg-amber-50 border border-amber-200'
                            : 'bg-[#12695E]/10 border border-[#12695E]/20'
                      }`}
                    >
                      {renderKindIcon(item)}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[#172A3A] leading-snug">
                          {item.title}
                        </p>
                        {!item.isRead && (
                          <span
                            aria-label="Belum dibaca"
                            className="w-2 h-2 rounded-full bg-[#12695E] shrink-0 mt-1"
                          />
                        )}
                      </div>
                      <p className="text-xs font-medium text-[#172A3A]/85 truncate">
                        {item.workNumber} · {item.workName}
                      </p>
                      <p className="text-[11px] text-[#172A3A]/65 leading-relaxed">
                        {item.description}
                      </p>
                      <p className="text-[11px] text-[#172A3A]/55 tabular-nums">
                        Tanggal acuan: {formatIndonesianShortDate(item.dueDate)}
                      </p>

                      <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (!item.isRead) void onMarkRead(item.id);
                            setOpen(false);
                            onOpenWork(item.workId);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#12695E] hover:bg-[#0E544B] text-white text-[11px] font-medium"
                        >
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          <span>Lihat Pekerjaan</span>
                        </button>

                        {!item.isRead && (
                          <button
                            type="button"
                            onClick={() => onMarkRead(item.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-medium text-[#172A3A]/80 hover:bg-slate-50"
                          >
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Tandai Dibaca</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onSnooze(item.id, addDaysIso(todayIso, 1))}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-medium text-[#172A3A]/75 hover:bg-slate-50"
                        >
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          <span>Tunda 1 Hari</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onSnooze(item.id, addDaysIso(todayIso, 3))}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-medium text-[#172A3A]/75 hover:bg-slate-50"
                        >
                          <span>Tunda 3 Hari</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
