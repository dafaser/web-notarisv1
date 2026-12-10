import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Link2,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatIndonesianShortDate, getJakartaTodayIso } from '../../shared/domain';
import {
  CATEGORY_BY_ID,
  MONTHLY_ACTIVITY_CATEGORIES,
} from '../../shared/monthlyReportDomain';
import type {
  MonthlyActivityCategoryId,
  NotaryActivityRecord,
  NotaryActivityWorkLink,
} from '../../shared/monthlyReportTypes';

interface WorkMonthlyActivitySectionProps {
  workId: string;
  workName: string;
  clientName: string;
}

export function WorkMonthlyActivitySection({
  workId,
  workName,
  clientName,
}: WorkMonthlyActivitySectionProps) {
  const [loading, setLoading] = useState(true);
  const [activities, setActivities] = useState<NotaryActivityRecord[]>([]);
  const [workLinks, setWorkLinks] = useState<NotaryActivityWorkLink[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [categoryId, setCategoryId] = useState<MonthlyActivityCategoryId>('NOTARIAL_DEED');
  const [quantity, setQuantity] = useState(1);
  const [activityDate, setActivityDate] = useState(getJakartaTodayIso());
  const [registerNumber, setRegisterNumber] = useState('');
  const [description, setDescription] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await api.getMonthlyReportBundle();
      setActivities(bundle.activities);
      setWorkLinks(bundle.workLinks);
    } catch {
      // Non-blocking inside Work Detail
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const linkedActivities = useMemo(() => {
    const linkedIds = new Set(
      workLinks
        .filter((l) => l.workId === workId && l.status === 'ACTIVE')
        .map((l) => l.activityId),
    );
    return activities.filter((a) => a.status === 'ACTIVE' && linkedIds.has(a.id));
  }, [activities, workLinks, workId]);

  const totalCount = useMemo(
    () => linkedActivities.reduce((sum, a) => sum + a.quantity, 0),
    [linkedActivities],
  );

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || quantity <= 0) return;
    setBusy(true);
    setNotice(null);
    try {
      await api.saveNotaryActivity({
        categoryId,
        quantity,
        activityDate,
        registerNumber: registerNumber.trim(),
        registerNumbers: registerNumber
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        sourceType: 'WORK_MANAGEMENT',
        clientReference: clientName,
        description: description.trim() || workName,
        verificationStatus: 'CONFIRMED',
        linkedWorkId: workId,
      });
      setQuantity(1);
      setRegisterNumber('');
      setDescription('');
      setShowAdd(false);
      setNotice('Kegiatan notaris berhasil dicatat dan terhubung ke Laporan Bulanan.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menyimpan kegiatan notaris.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async (activityId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.unlinkActivityFromWork(activityId, workId);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#E9F5F3] text-[#12695E] flex items-center justify-center">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#172A3A]">
              Pencatatan Kegiatan Laporan Bulanan
            </h2>
            <p className="text-[11px] text-slate-500">
              Terhubung ke satu entitas kegiatan agar tidak terhitung ganda jika ada banyak invoice termin.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-medium"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Catat Kegiatan</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-[#E6F6F0] text-[#0E6245] px-3.5 py-2 text-xs">
          {notice}
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={handleCreateActivity}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kategori Kegiatan
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value as MonthlyActivityCategoryId)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-[#172A3A]"
              >
                {MONTHLY_ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Jumlah
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg border border-slate-300 bg-white flex items-center justify-center"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={99999}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Math.trunc(Number(e.target.value) || 1)))}
                  className="w-full h-8 rounded-lg border border-slate-300 bg-white text-center text-xs font-semibold tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(99999, q + 1))}
                  className="w-8 h-8 rounded-lg border border-slate-300 bg-white flex items-center justify-center"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Tanggal Kegiatan
              </label>
              <input
                type="date"
                value={activityDate}
                onChange={(e) => setActivityDate(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#172A3A]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Nomor Register / Repertorium (Opsional)
              </label>
              <input
                type="text"
                value={registerNumber}
                onChange={(e) => setRegisterNumber(e.target.value)}
                placeholder="cth: 15/2026"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Keterangan
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={workName}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-1.5 rounded-lg bg-[#12695E] text-white text-xs font-medium disabled:opacity-50"
            >
              {busy ? 'Menyimpan...' : 'Simpan Kegiatan'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-slate-400">Memuat kegiatan terhubung...</p>
      ) : linkedActivities.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          Belum ada kegiatan Laporan Bulanan yang terhubung ke pekerjaan ini.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[#12695E]" />
            <span>
              {linkedActivities.length} catatan terhubung · Total {totalCount} kegiatan
            </span>
          </div>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {linkedActivities.map((act) => (
              <div
                key={act.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-[#172A3A]">
                      {CATEGORY_BY_ID[act.categoryId].shortName}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#E9F5F3] text-[#12695E] font-semibold tabular-nums">
                      {act.quantity} {CATEGORY_BY_ID[act.categoryId].defaultUnit}
                    </span>
                    <span className="text-slate-500">
                      {formatIndonesianShortDate(act.activityDate)}
                    </span>
                    {act.verificationStatus === 'CONFIRMED' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0E6245]" />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {act.registerNumber ? `Reg. ${act.registerNumber} · ` : ''}
                    {act.description || act.clientReference || '—'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleUnlink(act.id)}
                  title="Putuskan tautan dari pekerjaan ini"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
