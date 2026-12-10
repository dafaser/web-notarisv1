import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  X,
} from 'lucide-react';
import { formatRupiah } from '../../shared/domain';
import type {
  DeadlineClassification,
  WorkFinancialSummary,
  WorkPriority,
  WorkStatus,
  WorkVerificationStatus,
} from '../../shared/types';
import {
  DEADLINE_STATUS_LABELS,
  VERIFICATION_STATUS_LABELS,
  WORK_PRIORITY_LABELS,
  WORK_STATUS_BADGE_CLASSES,
} from '../../shared/workDomain';

export function WorkStatusBadge({ status }: { status: Pick<WorkStatus, 'name' | 'color'> }) {
  const palette = WORK_STATUS_BADGE_CLASSES[status.color] || WORK_STATUS_BADGE_CLASSES.slate;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-medium whitespace-nowrap ${palette.bg} ${palette.text} ${palette.border}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${palette.dot}`} aria-hidden="true" />
      <span>{status.name}</span>
    </span>
  );
}

const PRIORITY_STYLE: Record<WorkPriority, string> = {
  LOW: 'bg-slate-100 text-slate-700 border-slate-200',
  NORMAL: 'bg-blue-50 text-blue-800 border-blue-200',
  HIGH: 'bg-amber-50 text-amber-800 border-amber-200',
  URGENT: 'bg-red-50 text-[#991B1B] border-red-200 font-semibold',
};

export function WorkPriorityBadge({ priority }: { priority: WorkPriority }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${PRIORITY_STYLE[priority]}`}
    >
      {WORK_PRIORITY_LABELS[priority]}
    </span>
  );
}

export function WorkDeadlineBadge({
  classification,
  daysToDeadline,
}: {
  classification: DeadlineClassification;
  daysToDeadline: number | null;
}) {
  if (classification === 'BELUM_ADA_DEADLINE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium whitespace-nowrap">
        <Clock className="w-3 h-3" aria-hidden="true" />
        <span>{DEADLINE_STATUS_LABELS[classification]}</span>
      </span>
    );
  }
  if (classification === 'TERLAMBAT') {
    const overdueDays = daysToDeadline !== null ? Math.abs(daysToDeadline) : 0;
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[#991B1B] text-[11px] font-semibold whitespace-nowrap tabular-nums">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        <span>Terlambat {overdueDays > 0 ? `${overdueDays} hr` : ''}</span>
      </span>
    );
  }
  if (classification === 'JATUH_TEMPO_HARI_INI') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[#991B1B] text-[11px] font-semibold whitespace-nowrap">
        <Clock className="w-3 h-3" aria-hidden="true" />
        <span>Jatuh Tempo Hari Ini</span>
      </span>
    );
  }
  if (classification === 'MENDEKATI_DEADLINE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium whitespace-nowrap tabular-nums">
        <Clock className="w-3 h-3" aria-hidden="true" />
        <span>Sisa {daysToDeadline ?? 0} hr</span>
      </span>
    );
  }
  if (classification === 'SELESAI_TEPAT_WAKTU') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[#0E6245] text-[11px] font-medium whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        <span>Selesai Tepat Waktu</span>
      </span>
    );
  }
  if (classification === 'SELESAI_TERLAMBAT') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium whitespace-nowrap">
        <AlertCircle className="w-3 h-3" aria-hidden="true" />
        <span>Selesai Terlambat</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E6F6F0] text-[#0E6245] text-[11px] font-medium whitespace-nowrap tabular-nums">
      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
      <span>Aman {daysToDeadline !== null ? `(${daysToDeadline} hr)` : ''}</span>
    </span>
  );
}

export function WorkVerificationBadge({ status }: { status: WorkVerificationStatus }) {
  const styles: Record<WorkVerificationStatus, string> = {
    UNVERIFIED: 'bg-slate-100 text-slate-700 border-slate-200',
    WAITING_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
    VERIFIED_INTERNAL: 'bg-emerald-50 text-[#0E6245] border-emerald-200',
    NEEDS_REVISION: 'bg-orange-50 text-orange-800 border-orange-200',
    REJECTED: 'bg-red-50 text-[#991B1B] border-red-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${styles[status]}`}
    >
      {VERIFICATION_STATUS_LABELS[status]}
    </span>
  );
}

export function WorkBlockerBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[#991B1B] text-[11px] font-semibold whitespace-nowrap tabular-nums">
      <ShieldAlert className="w-3 h-3" aria-hidden="true" />
      <span>{count} Kendala</span>
    </span>
  );
}

export function WorkBudgetBar({
  summary,
  compact = false,
}: {
  summary: Pick<
    WorkFinancialSummary,
    'estimatedModalCost' | 'totalActualModalCost' | 'budgetUtilizationPercent' | 'budgetStatus'
  >;
  compact?: boolean;
}) {
  const pct = summary.budgetUtilizationPercent ?? 0;
  const barWidth = Math.min(100, Math.max(0, pct));
  const barColor =
    summary.budgetStatus === 'OVER_BUDGET'
      ? 'bg-[#991B1B]'
      : summary.budgetStatus === 'NEAR_LIMIT'
        ? 'bg-amber-500'
        : summary.budgetStatus === 'NORMAL'
          ? 'bg-[#12695E]'
          : 'bg-slate-300';

  const statusText =
    summary.budgetStatus === 'OVER_BUDGET'
      ? 'Melebihi Anggaran'
      : summary.budgetStatus === 'NEAR_LIMIT'
        ? 'Mendekati Batas Anggaran'
        : summary.budgetStatus === 'NORMAL'
          ? 'Sesuai Anggaran'
          : 'Belum Ada Anggaran';

  const statusTone =
    summary.budgetStatus === 'OVER_BUDGET'
      ? 'text-[#991B1B]'
      : summary.budgetStatus === 'NEAR_LIMIT'
        ? 'text-amber-800'
        : summary.budgetStatus === 'NORMAL'
          ? 'text-[#0E6245]'
          : 'text-slate-600';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={`font-semibold ${statusTone}`}>{statusText}</span>
        <span className="text-[#172A3A]/75 tabular-nums">
          {summary.budgetUtilizationPercent !== null ? `${summary.budgetUtilizationPercent.toFixed(0)}%` : '—'}
        </span>
      </div>
      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full transition-all ${barColor}`} style={{ width: `${barWidth}%` }} />
      </div>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#172A3A]/70 tabular-nums">
          <span>Aktual: {formatRupiah(summary.totalActualModalCost)}</span>
          <span>Estimasi: {formatRupiah(summary.estimatedModalCost)}</span>
        </div>
      )}
    </div>
  );
}

export function WorkConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Ya, Lanjutkan',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="work-confirm-dialog-title"
      className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h3 id="work-confirm-dialog-title" className="text-base font-semibold text-[#172A3A]">
            {title}
          </h3>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Tutup dialog konfirmasi"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 text-sm text-[#172A3A]/85 leading-relaxed">{message}</div>
        <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-[#172A3A] hover:bg-slate-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-white text-sm font-medium disabled:opacity-50 ${
              danger ? 'bg-[#991B1B] hover:bg-red-900' : 'bg-[#12695E] hover:bg-[#0E544B]'
            }`}
          >
            {busy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
