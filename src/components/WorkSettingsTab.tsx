import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudCog,
  FileText,
  GitBranch,
  HardDrive,
  Layers,
  LayoutGrid,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  Tag,
  Users,
  BellRing,
} from 'lucide-react';
import { api } from '../lib/api';
import type { CloudStorageStatusResult } from '../lib/firebase';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  buildPresetWorkDashboardSettings,
  createDefaultWorkSettings,
  WORK_PRIORITY_LABELS,
  WORK_SERVICE_GROUPS,
  WORK_STATUS_BADGE_CLASSES,
  WORK_STATUS_CLASSIFICATION_LABELS,
} from '../shared/workDomain';
import type {
  WorkAssignee,
  WorkCategory,
  WorkDashboardSettings,
  WorkDocumentCategory,
  WorkListDisplayMode,
  WorkPriority,
  WorkServiceGroup,
  WorkSettings,
  WorkStatus,
  WorkStatusClassification,
  WorkStatusColor,
  WorkWorkflow,
} from '../shared/workTypes';

type WorkSettingsSection =
  | 'general'
  | 'services'
  | 'workflows'
  | 'documents'
  | 'pics'
  | 'reminders'
  | 'dashboard';

const STATUS_COLORS: WorkStatusColor[] = [
  'slate',
  'amber',
  'blue',
  'purple',
  'cyan',
  'teal',
  'green',
  'gray',
  'red',
];

export function WorkSettingsTab() {
  const [section, setSection] = useState<WorkSettingsSection>('general');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [settings, setSettings] = useState<WorkSettings>(createDefaultWorkSettings());
  const [dashSettings, setDashSettings] = useState<WorkDashboardSettings>(
    buildPresetWorkDashboardSettings('OPERATIONAL_OVERVIEW'),
  );
  const [categories, setCategories] = useState<WorkCategory[]>([]);
  const [statuses, setStatuses] = useState<WorkStatus[]>([]);
  const [workflows, setWorkflows] = useState<WorkWorkflow[]>([]);
  const [docCategories, setDocCategories] = useState<WorkDocumentCategory[]>([]);
  const [assignees, setAssignees] = useState<WorkAssignee[]>([]);

  // Storage health check & interactive guide
  const [storageStatus, setStorageStatus] = useState<CloudStorageStatusResult | null>(null);
  const [checkingStorage, setCheckingStorage] = useState(false);

  // Forms for inline CRUD
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [newCatForm, setNewCatForm] = useState<{
    groupName: WorkServiceGroup;
    name: string;
    workflowId: string;
  }>({
    groupName: 'Lainnya',
    name: '',
    workflowId: 'wf_default',
  });
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  const [newStatusForm, setNewStatusForm] = useState<{
    name: string;
    classification: WorkStatusClassification;
    color: WorkStatusColor;
    sortOrder: number;
  }>({
    name: '',
    classification: 'ACTIVE',
    color: 'blue',
    sortOrder: 10,
  });
  const [editingStatusId, setEditingStatusId] = useState<string | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);

  const [newWfName, setNewWfName] = useState('');
  const [newWfDesc, setNewWfDesc] = useState('');
  const [newWfStatuses, setNewWfStatuses] = useState<string[]>(['st_new', 'st_in_progress', 'st_done']);
  const [editingWfId, setEditingWfId] = useState<string | null>(null);
  const [savingWf, setSavingWf] = useState(false);

  const [newDocCatName, setNewDocCatName] = useState('');
  const [newDocCatFolderId, setNewDocCatFolderId] = useState('fld_02_persyaratan');
  const [savingDocCat, setSavingDocCat] = useState(false);

  const [picForm, setPicForm] = useState({ name: '', roleTitle: '', contactInfo: '' });
  const [editingPicId, setEditingPicId] = useState<string | null>(null);
  const [savingPic, setSavingPic] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bundle, stHealth] = await Promise.all([
        api.getWorkDataBundle(),
        api.checkWorkCloudStorage(),
      ]);
      setSettings(bundle.settings);
      setDashSettings(bundle.dashboardSettings);
      setCategories(bundle.categories);
      setStatuses(bundle.statuses);
      setWorkflows(bundle.workflows);
      setDocCategories(bundle.documentCategories);
      setAssignees(bundle.assignees);
      setStorageStatus(stHealth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan Work Management.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRecheckStorage = async () => {
    setCheckingStorage(true);
    try {
      const res = await api.checkWorkCloudStorage(true);
      setStorageStatus(res);
    } finally {
      setCheckingStorage(false);
    }
  };

  const handleSaveSettings = async (customSuccess?: string) => {
    setSavingGeneral(true);
    setNotice(null);
    try {
      const { updatedAt: _u, ...payload } = settings;
      const saved = await api.saveWorkSettings(payload);
      setSettings(saved);
      setNotice({ type: 'ok', text: customSuccess || 'Pengaturan Work Management berhasil disimpan.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatForm.name.trim() || savingCat) return;
    setSavingCat(true);
    setNotice(null);
    try {
      const existing = categories.find((c) => c.id === editingCatId);
      const saved = await api.saveWorkCategory({
        id: editingCatId || undefined,
        groupName: newCatForm.groupName,
        name: newCatForm.name.trim(),
        workflowId: newCatForm.workflowId,
        isActive: existing ? existing.isActive : true,
        sortOrder: existing ? existing.sortOrder : categories.length + 1,
      });
      setCategories((prev) =>
        editingCatId
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [...prev, saved],
      );
      setEditingCatId(null);
      setNewCatForm({ groupName: 'Lainnya', name: '', workflowId: 'wf_default' });
      setNotice({ type: 'ok', text: `Layanan "${saved.name}" berhasil disimpan.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan layanan.' });
    } finally {
      setSavingCat(false);
    }
  };

  const handleToggleCategoryActive = async (cat: WorkCategory) => {
    try {
      const saved = await api.saveWorkCategory({
        id: cat.id,
        groupName: cat.groupName,
        name: cat.name,
        workflowId: cat.workflowId,
        isActive: !cat.isActive,
        sortOrder: cat.sortOrder,
      });
      setCategories((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memperbarui layanan.' });
    }
  };

  const handleSaveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStatusForm.name.trim() || savingStatus) return;
    setSavingStatus(true);
    setNotice(null);
    try {
      const existing = statuses.find((s) => s.id === editingStatusId);
      const saved = await api.saveWorkStatus({
        id: editingStatusId || undefined,
        name: newStatusForm.name.trim(),
        classification: newStatusForm.classification,
        color: newStatusForm.color,
        sortOrder: newStatusForm.sortOrder,
        isActive: existing ? existing.isActive : true,
      });
      setStatuses((prev) =>
        (editingStatusId ? prev.map((s) => (s.id === saved.id ? saved : s)) : [...prev, saved]).sort(
          (a, b) => a.sortOrder - b.sortOrder,
        ),
      );
      setEditingStatusId(null);
      setNewStatusForm({ name: '', classification: 'ACTIVE', color: 'blue', sortOrder: statuses.length + 2 });
      setNotice({ type: 'ok', text: `Status "${saved.name}" berhasil disimpan.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan status.' });
    } finally {
      setSavingStatus(false);
    }
  };

  const handleSaveWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWfName.trim() || newWfStatuses.length < 2 || savingWf) return;
    setSavingWf(true);
    setNotice(null);
    try {
      const existing = workflows.find((w) => w.id === editingWfId);
      const saved = await api.saveWorkWorkflow({
        id: editingWfId || '',
        name: newWfName.trim(),
        description: newWfDesc.trim(),
        statusIds: newWfStatuses,
        initialStatusId: newWfStatuses[0] || 'st_new',
        completedStatusIds: statuses
          .filter((s) => s.classification === 'COMPLETED' && newWfStatuses.includes(s.id))
          .map((s) => s.id),
        cancelledStatusIds: statuses
          .filter((s) => s.classification === 'CANCELLED' && newWfStatuses.includes(s.id))
          .map((s) => s.id),
        categoryIds: existing?.categoryIds || [],
        isDefault: existing?.isDefault || false,
        isActive: true,
      });
      setWorkflows((prev) =>
        editingWfId ? prev.map((w) => (w.id === saved.id ? saved : w)) : [...prev, saved],
      );
      setEditingWfId(null);
      setNewWfName('');
      setNewWfDesc('');
      setNotice({ type: 'ok', text: `Workflow "${saved.name}" berhasil disimpan.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan workflow.' });
    } finally {
      setSavingWf(false);
    }
  };

  const handleSaveDocCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocCatName.trim() || savingDocCat) return;
    setSavingDocCat(true);
    setNotice(null);
    try {
      const saved = await api.saveWorkDocumentCategory({
        name: newDocCatName.trim(),
        defaultFolderId: newDocCatFolderId,
        isActive: true,
        sortOrder: docCategories.length + 1,
      });
      setDocCategories((prev) => [...prev, saved]);
      setNewDocCatName('');
      setNotice({ type: 'ok', text: `Kategori dokumen "${saved.name}" ditambahkan.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan kategori dokumen.' });
    } finally {
      setSavingDocCat(false);
    }
  };

  const handleSavePic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!picForm.name.trim() || savingPic) return;
    setSavingPic(true);
    setNotice(null);
    try {
      const existing = assignees.find((a) => a.id === editingPicId);
      const saved = await api.saveWorkAssignee({
        id: editingPicId || undefined,
        name: picForm.name.trim(),
        roleTitle: picForm.roleTitle.trim(),
        contactInfo: picForm.contactInfo.trim(),
        isActive: existing ? existing.isActive : true,
      });
      setAssignees((prev) =>
        editingPicId ? prev.map((a) => (a.id === saved.id ? saved : a)) : [...prev, saved],
      );
      setEditingPicId(null);
      setPicForm({ name: '', roleTitle: '', contactInfo: '' });
      setNotice({ type: 'ok', text: `PIC "${saved.name}" berhasil disimpan.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menyimpan PIC.' });
    } finally {
      setSavingPic(false);
    }
  };

  const handleResetDashboardDefault = async () => {
    setNotice(null);
    try {
      const def = buildPresetWorkDashboardSettings('OPERATIONAL_OVERVIEW');
      const { updatedAt: _u, ...payload } = def;
      const saved = await api.saveWorkDashboardSettings(payload);
      setDashSettings(saved);
      setNotice({ type: 'ok', text: 'Layout Dashboard Work Management dikembalikan ke setelan default.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal mereset layout dashboard.' });
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 animate-pulse space-y-4">
        <div className="h-5 bg-slate-200 rounded w-56" />
        <div className="h-28 bg-slate-100 rounded w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-red-200 p-6 space-y-3">
        <p className="text-sm text-[#991B1B]">{error}</p>
        <button
          type="button"
          onClick={loadAll}
          className="px-4 py-2 rounded-xl bg-[#172A3A] text-white text-xs font-medium"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  return (
    <div id="panel-work" role="tabpanel" aria-labelledby="tab-work" className="space-y-5">
      {/* Sub-navigation pills */}
      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-2xl border border-slate-200/90">
        {[
          { id: 'general' as const, label: 'Umum & Penomoran', icon: Sliders },
          { id: 'services' as const, label: 'Jenis Layanan', icon: Tag },
          { id: 'workflows' as const, label: 'Status & Workflow', icon: GitBranch },
          { id: 'documents' as const, label: 'Dokumen & Cloud Storage', icon: HardDrive },
          { id: 'pics' as const, label: 'PIC / Penanggung Jawab', icon: Users },
          { id: 'reminders' as const, label: 'Pengingat Otomatis', icon: BellRing },
          { id: 'dashboard' as const, label: 'Dashboard & Tampilan', icon: LayoutGrid },
        ].map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setNotice(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#172A3A] text-white'
                  : 'text-[#172A3A]/75 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-sm flex items-center gap-2 border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#0E6245]'
              : 'bg-red-50 border-red-200 text-[#991B1B]'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 1. UMUM & PENOMORAN */}
      {section === 'general' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">Pengaturan Umum & Penomoran Pekerjaan</h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Atur prefix nomor pekerjaan otomatis, nilai default formulir baru, dan ambang batas operasional.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Prefix Nomor Pekerjaan</span>
              <input
                type="text"
                value={settings.workNumberPrefix}
                onChange={(e) => setSettings((s) => ({ ...s, workNumberPrefix: e.target.value }))}
                placeholder="NTR/WRK"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A]"
              />
              <span className="text-[11px] text-[#172A3A]/55">Contoh format: {settings.workNumberPrefix || 'NTR/WRK'}/XII/2026/001</span>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Tampilan Daftar Default</span>
              <select
                value={settings.defaultView}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, defaultView: e.target.value as WorkListDisplayMode }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A]"
              >
                <option value="board">Board (Kanban)</option>
                <option value="table">Table (Daftar Detail)</option>
                <option value="card">Card Grid</option>
                <option value="timeline">Timeline (Gantt)</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Prioritas Default Pekerjaan Baru</span>
              <select
                value={settings.defaultPriority}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, defaultPriority: e.target.value as WorkPriority }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A]"
              >
                {(['LOW', 'NORMAL', 'HIGH', 'URGENT'] as WorkPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {WORK_PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Mode Progres Default</span>
              <select
                value={settings.defaultProgressMode}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    defaultProgressMode: e.target.value as WorkSettings['defaultProgressMode'],
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A]"
              >
                <option value="AUTOMATIC">Otomatis dari Checklist</option>
                <option value="MANUAL">Input Persentase Manual</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Ambang Peringatan Deadline (Hari)</span>
              <input
                type="number"
                min={1}
                max={30}
                value={settings.deadlineWarningDays}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, deadlineWarningDays: Number(e.target.value || 3) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A] tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Ambang Over Budget Modal (%)</span>
              <input
                type="number"
                min={50}
                max={100}
                value={settings.overBudgetWarningPercent}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, overBudgetWarningPercent: Number(e.target.value || 80) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A] tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Ambang Stale / Macet (Hari)</span>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.staleWorkDaysThreshold}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, staleWorkDaysThreshold: Number(e.target.value || 7) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A] tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Estimasi Jatuh Tempo Invoice (Hari)</span>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.invoiceDueDaysAfterIssue}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, invoiceDueDaysAfterIssue: Number(e.target.value || 14) }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A] tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2.5 text-sm text-[#172A3A] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoNumberingEnabled}
                onChange={(e) => setSettings((s) => ({ ...s, autoNumberingEnabled: e.target.checked }))}
                className="rounded border-slate-300 text-[#12695E]"
              />
              <span>Aktifkan penomoran otomatis pekerjaan baru</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm text-[#172A3A] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showValueOnKanban}
                onChange={(e) => setSettings((s) => ({ ...s, showValueOnKanban: e.target.checked }))}
                className="rounded border-slate-300 text-[#12695E]"
              />
              <span>Tampilkan nilai layanan pada kartu Board Kanban</span>
            </label>
          </div>

          <div className="pt-2">
            <button
              type="button"
              disabled={savingGeneral}
              onClick={() => handleSaveSettings()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{savingGeneral ? 'Menyimpan...' : 'Simpan Pengaturan Umum'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. JENIS LAYANAN */}
      {section === 'services' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">Jenis Layanan Notaris / PPAT</h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Kelola kategori layanan dan hubungkan dengan workflow standar. Layanan bawaan tidak dihapus agar riwayat tetap aman, namun dapat dinonaktifkan.
            </p>
          </div>

          <form onSubmit={handleSaveCategory} className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-[#F8FAFC] p-4 rounded-xl border border-slate-200/80">
            <select
              value={newCatForm.groupName}
              onChange={(e) => setNewCatForm((f) => ({ ...f, groupName: e.target.value as WorkServiceGroup }))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
            >
              {WORK_SERVICE_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newCatForm.name}
              onChange={(e) => setNewCatForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nama layanan (mis. Akta Hibah)"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
            />
            <select
              value={newCatForm.workflowId}
              onChange={(e) => setNewCatForm((f) => ({ ...f, workflowId: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
            >
              {workflows.map((wf) => (
                <option key={wf.id} value={wf.id}>
                  Workflow: {wf.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingCat || !newCatForm.name.trim()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{editingCatId ? 'Simpan Edit' : 'Tambah Layanan'}</span>
              </button>
              {editingCatId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCatId(null);
                    setNewCatForm({ groupName: 'Lainnya', name: '', workflowId: 'wf_default' });
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#172A3A]"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#172A3A]/70 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Kelompok</th>
                  <th className="px-4 py-2.5 font-semibold">Nama Layanan</th>
                  <th className="px-4 py-2.5 font-semibold">Workflow</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((cat) => {
                  const wfName = workflows.find((w) => w.id === cat.workflowId)?.name || 'Workflow Standar';
                  return (
                    <tr key={cat.id} className={cat.isActive ? 'bg-white' : 'bg-slate-50/70 opacity-65'}>
                      <td className="px-4 py-2.5 text-[#172A3A]/75">{cat.groupName}</td>
                      <td className="px-4 py-2.5 font-medium text-[#172A3A]">{cat.name}</td>
                      <td className="px-4 py-2.5 text-[#172A3A]/75">{wfName}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            cat.isActive ? 'bg-emerald-50 text-[#0E6245]' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {cat.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(cat.id);
                            setNewCatForm({
                              groupName: cat.groupName,
                              name: cat.name,
                              workflowId: cat.workflowId,
                            });
                          }}
                          className="text-[#12695E] hover:underline font-medium"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCategoryActive(cat)}
                          className="text-[#172A3A]/70 hover:underline"
                        >
                          {cat.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. STATUS & WORKFLOW */}
      {section === 'workflows' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">Status Pekerjaan</h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Setiap status memiliki klasifikasi semantik (Aktif, Menunggu, Selesai, dll.) dan warna badge.
              </p>
            </div>

            <form onSubmit={handleSaveStatus} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-[#F8FAFC] p-4 rounded-xl border border-slate-200/80">
              <input
                type="text"
                value={newStatusForm.name}
                onChange={(e) => setNewStatusForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nama status baru..."
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
              />
              <select
                value={newStatusForm.classification}
                onChange={(e) =>
                  setNewStatusForm((f) => ({
                    ...f,
                    classification: e.target.value as WorkStatusClassification,
                  }))
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
              >
                {(Object.keys(WORK_STATUS_CLASSIFICATION_LABELS) as WorkStatusClassification[]).map((cl) => (
                  <option key={cl} value={cl}>
                    {WORK_STATUS_CLASSIFICATION_LABELS[cl]}
                  </option>
                ))}
              </select>
              <select
                value={newStatusForm.color}
                onChange={(e) =>
                  setNewStatusForm((f) => ({ ...f, color: e.target.value as WorkStatusColor }))
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
              >
                {STATUS_COLORS.map((c) => (
                  <option key={c} value={c}>
                    Warna: {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={newStatusForm.sortOrder}
                onChange={(e) => setNewStatusForm((f) => ({ ...f, sortOrder: Number(e.target.value || 1) }))}
                placeholder="Urutan"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A] tabular-nums"
              />
              <button
                type="submit"
                disabled={savingStatus || !newStatusForm.name.trim()}
                className="px-3 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
              >
                {editingStatusId ? 'Simpan Status' : '+ Tambah Status'}
              </button>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {statuses.map((st) => {
                const badge = WORK_STATUS_BADGE_CLASSES[st.color] || WORK_STATUS_BADGE_CLASSES.slate;
                return (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-white"
                  >
                    <div className="min-w-0 space-y-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-medium ${badge.bg} ${badge.text} ${badge.border}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                        {st.name}
                      </span>
                      <p className="text-[11px] text-[#172A3A]/60">
                        {WORK_STATUS_CLASSIFICATION_LABELS[st.classification]} · Urutan {st.sortOrder}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStatusId(st.id);
                        setNewStatusForm({
                          name: st.name,
                          classification: st.classification,
                          color: st.color,
                          sortOrder: st.sortOrder,
                        });
                      }}
                      className="text-xs font-medium text-[#12695E] hover:underline shrink-0"
                    >
                      Edit
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">Konfigurasi Workflow</h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Buat atau sesuaikan alur tahapan status untuk jenis layanan tertentu.
              </p>
            </div>

            <form onSubmit={handleSaveWorkflow} className="bg-[#F8FAFC] p-4 rounded-xl border border-slate-200/80 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newWfName}
                  onChange={(e) => setNewWfName(e.target.value)}
                  placeholder="Nama workflow (mis. Akta PPAT & BPN)"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
                />
                <input
                  type="text"
                  value={newWfDesc}
                  onChange={(e) => setNewWfDesc(e.target.value)}
                  placeholder="Deskripsi singkat"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-[#172A3A]">Tahapan Status yang Termasuk:</span>
                <div className="flex flex-wrap gap-2">
                  {statuses.map((st) => {
                    const checked = newWfStatuses.includes(st.id);
                    return (
                      <label
                        key={st.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                          checked ? 'bg-[#12695E]/10 border-[#12695E] text-[#12695E] font-medium' : 'bg-white border-slate-200 text-[#172A3A]/75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setNewWfStatuses((prev) =>
                              prev.includes(st.id)
                                ? prev.filter((id) => id !== st.id)
                                : [...prev, st.id],
                            )
                          }
                          className="sr-only"
                        />
                        <span>{st.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingWf || !newWfName.trim() || newWfStatuses.length < 2}
                  className="px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
                >
                  {editingWfId ? 'Simpan Workflow' : '+ Buat Workflow'}
                </button>
                {editingWfId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWfId(null);
                      setNewWfName('');
                      setNewWfDesc('');
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#172A3A]"
                  >
                    Batal
                  </button>
                )}
              </div>
            </form>

            <div className="space-y-2.5">
              {workflows.map((wf) => (
                <div
                  key={wf.id}
                  className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#12695E]" aria-hidden="true" />
                      <p className="text-sm font-semibold text-[#172A3A]">{wf.name}</p>
                      {wf.isDefault && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#172A3A]/65">{wf.description || '—'}</p>
                    <p className="text-xs text-[#172A3A]/75">
                      Tahapan: {wf.statusIds.map((id) => statuses.find((s) => s.id === id)?.name || id).join(' → ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWfId(wf.id);
                      setNewWfName(wf.name);
                      setNewWfDesc(wf.description);
                      setNewWfStatuses(wf.statusIds);
                    }}
                    className="text-xs font-medium text-[#12695E] hover:underline self-start sm:self-center"
                  >
                    Edit Workflow
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. DOKUMEN & CLOUD STORAGE */}
      {section === 'documents' && (
        <div className="space-y-5">
          {/* Hybrid Document Storage Live Status & Optional Cloud Storage Guide */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-emerald-50 text-[#0E6245]">
                  <CloudCog className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-[#172A3A]">
                      Status Penyimpanan Dokumen
                    </h2>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-[#0E6245] border border-emerald-200">
                      {storageStatus?.mode === 'cloud_storage'
                        ? 'Aktif · Firebase Cloud Storage'
                        : 'Aktif · Firestore Chunk Storage'}
                    </span>
                  </div>
                  <p className="text-xs text-[#172A3A]/70 mt-1">
                    {storageStatus?.message || 'Memeriksa kesiapan penyimpanan dokumen...'}
                  </p>
                  {storageStatus?.bucketName && (
                    <p className="text-[11px] text-[#172A3A]/55 font-mono mt-1">
                      Bucket Cloud Storage (opsional): gs://{storageStatus.bucketName}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={checkingStorage}
                onClick={handleRecheckStorage}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-[#172A3A] hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingStorage ? 'animate-spin' : ''}`} />
                <span>Cek Koneksi Storage</span>
              </button>
            </div>

            {!storageStatus?.reachable && (
              <details className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-[#172A3A]">
                <summary className="font-semibold text-[#172A3A] cursor-pointer flex items-center gap-1.5 select-none">
                  <ShieldCheck className="w-4 h-4 text-[#12695E] shrink-0" />
                  <span>Opsional: Panduan Aktivasi Firebase Cloud Storage untuk Arsip Skala Besar</span>
                </summary>
                <p className="mt-2.5 text-[#172A3A]/75 leading-relaxed">
                  Saat ini unggahan PDF, Office, dan gambar hingga 10 MB sudah berjalan penuh melalui Firestore Chunk Storage. Jika nanti Anda ingin beralih otomatis ke Firebase Cloud Storage:
                </p>
                <ol className="list-decimal list-inside space-y-1 mt-2 text-[#172A3A]/85 leading-relaxed">
                  <li>Buka Firebase Console proyek Anda (<span className="font-mono">premium-catalyst-j7854</span>).</li>
                  <li>Masuk ke menu <strong>Build → Storage</strong> di sidebar kiri.</li>
                  <li>Klik tombol <strong>Get Started</strong> dan pilih mode produksi (Production Mode).</li>
                  <li>Pilih lokasi bucket yang sesuai (disarankan sama dengan region Firestore / Asia Southeast).</li>
                  <li>Masuk ke tab <strong>Rules</strong> dan tempel aturan dari file <span className="font-mono">storage.rules</span> proyek (atau jalankan <span className="font-mono">firebase deploy --only storage</span>).</li>
                  <li>Jika preview berjalan di origin terpisah, atur CORS bucket agar mendukung domain aplikasi Anda.</li>
                  <li>Klik tombol <strong>Cek Koneksi Storage</strong> di atas — sistem akan otomatis menggunakan Cloud Storage begitu aktif.</li>
                </ol>
              </details>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">Kebijakan Upload & Verifikasi Dokumen</h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Batasi ukuran maksimal file (batas keamanan maksimum 10 MB) dan tentukan tipe file yang diizinkan.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#172A3A]">Batas Ukuran File per Dokumen (MB, maks 10 MB)</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={settings.maxUploadFileSizeMb}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      maxUploadFileSizeMb: Math.max(1, Math.min(10, Number(e.target.value || 10))),
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A] tabular-nums"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#172A3A]">Catatan Kebijakan Retensi Arsip</span>
                <input
                  type="text"
                  value={settings.retentionPolicyNote}
                  onChange={(e) => setSettings((s) => ({ ...s, retentionPolicyNote: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A]"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#172A3A]">Format File yang Diizinkan</span>
              <div className="flex flex-wrap gap-2">
                {ALLOWED_UPLOAD_EXTENSIONS.map((ext) => {
                  const checked = settings.allowedExtensions.includes(ext);
                  return (
                    <label
                      key={ext}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs uppercase cursor-pointer ${
                        checked
                          ? 'bg-[#12695E]/10 border-[#12695E] text-[#12695E] font-semibold'
                          : 'bg-white border-slate-200 text-[#172A3A]/70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSettings((s) => {
                            const next = s.allowedExtensions.includes(ext)
                              ? s.allowedExtensions.filter((x) => x !== ext)
                              : [...s.allowedExtensions, ext];
                            return { ...s, allowedExtensions: next.length > 0 ? next : [ext] };
                          })
                        }
                        className="sr-only"
                      />
                      .{ext}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2.5 text-sm text-[#172A3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.requireVerificationBeforeComplete}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, requireVerificationBeforeComplete: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#12695E]"
                />
                <span>Tampilkan peringatan jika ada checklist wajib / dokumen belum terverifikasi saat menyelesaikan pekerjaan</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-[#172A3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.keepDocumentVersionsOnArchive}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, keepDocumentVersionsOnArchive: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-[#12695E]"
                />
                <span>Simpan seluruh riwayat versi dokumen saat pekerjaan diarsipkan</span>
              </label>
            </div>

            <button
              type="button"
              disabled={savingGeneral}
              onClick={() => handleSaveSettings('Kebijakan dokumen berhasil disimpan.')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Kebijakan Dokumen</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#172A3A]">Kategori Dokumen Default</h3>
            <form onSubmit={handleSaveDocCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newDocCatName}
                onChange={(e) => setNewDocCatName(e.target.value)}
                placeholder="Nama kategori dokumen baru..."
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A]"
              />
              <select
                value={newDocCatFolderId}
                onChange={(e) => setNewDocCatFolderId(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#172A3A]"
              >
                {settings.defaultFolderStructure.map((f) => (
                  <option key={f.id} value={f.id}>
                    Folder: {f.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={savingDocCat || !newDocCatName.trim()}
                className="px-4 py-2 rounded-xl bg-[#172A3A] text-white text-sm font-medium disabled:opacity-50"
              >
                + Tambah Kategori Dokumen
              </button>
            </form>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {docCategories.map((dc) => {
                const fName =
                  settings.defaultFolderStructure.find((f) => f.id === dc.defaultFolderId)?.name ||
                  dc.defaultFolderId;
                return (
                  <div key={dc.id} className="p-3 rounded-xl border border-slate-200 flex items-center gap-2.5">
                    <FileText className="w-4 h-4 text-[#12695E] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#172A3A] truncate">{dc.name}</p>
                      <p className="text-[11px] text-[#172A3A]/60 truncate">Folder default: {fName}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 5. PIC / PENANGGUNG JAWAB */}
      {section === 'pics' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">Daftar PIC / Penanggung Jawab</h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Kelola notaris, asisten notaris, staf administrasi, dan kurir yang menangani pekerjaan dan checklist.
            </p>
          </div>

          <form onSubmit={handleSavePic} className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-[#F8FAFC] p-4 rounded-xl border border-slate-200/80">
            <input
              type="text"
              value={picForm.name}
              onChange={(e) => setPicForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nama lengkap PIC"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
            />
            <input
              type="text"
              value={picForm.roleTitle}
              onChange={(e) => setPicForm((f) => ({ ...f, roleTitle: e.target.value }))}
              placeholder="Jabatan (mis. Staf Akta / Notaris)"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
            />
            <input
              type="text"
              value={picForm.contactInfo}
              onChange={(e) => setPicForm((f) => ({ ...f, contactInfo: e.target.value }))}
              placeholder="Kontak (No. HP / Email internal)"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#172A3A]"
            />
            <button
              type="submit"
              disabled={savingPic || !picForm.name.trim()}
              className="px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
            >
              {editingPicId ? 'Simpan PIC' : '+ Tambah PIC'}
            </button>
          </form>

          {assignees.length === 0 ? (
            <p className="text-sm text-[#172A3A]/60 py-6 text-center">
              Belum ada PIC terdaftar. Tambahkan PIC pertama di formulir di atas.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {assignees.map((pic) => (
                <div key={pic.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#172A3A]">{pic.name}</p>
                    <p className="text-xs text-[#172A3A]/65">
                      {pic.roleTitle || 'Staf'} {pic.contactInfo ? `· ${pic.contactInfo}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                        pic.isActive ? 'bg-emerald-50 text-[#0E6245]' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {pic.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPicId(pic.id);
                        setPicForm({
                          name: pic.name,
                          roleTitle: pic.roleTitle,
                          contactInfo: pic.contactInfo,
                        });
                      }}
                      className="text-xs font-medium text-[#12695E] hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const saved = await api.saveWorkAssignee({
                          id: pic.id,
                          name: pic.name,
                          roleTitle: pic.roleTitle,
                          contactInfo: pic.contactInfo,
                          isActive: !pic.isActive,
                        });
                        setAssignees((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
                      }}
                      className="text-xs text-[#172A3A]/70 hover:underline"
                    >
                      {pic.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. PENGINGAT OTOMATIS */}
      {section === 'reminders' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">Pengingat & Notifikasi In-App</h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Aktifkan pusat notifikasi lonceng Notara dan atur jadwal pengingat default untuk setiap pekerjaan baru.
            </p>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-2.5 text-sm font-medium text-[#172A3A] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enableInAppNotifications}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, enableInAppNotifications: e.target.checked }))
                }
                className="rounded border-slate-300 text-[#12695E]"
              />
              <span>Aktifkan Pusat Pengingat In-App (Lonceng Notifikasi)</span>
            </label>

            <div className="pl-6 space-y-2 border-l-2 border-slate-100">
              {[
                { key: 'h7' as const, label: 'Pengingat H-7 sebelum target penyelesaian' },
                { key: 'h3' as const, label: 'Pengingat H-3 sebelum target penyelesaian' },
                { key: 'h1' as const, label: 'Pengingat H-1 sebelum target penyelesaian' },
                { key: 'onDeadline' as const, label: 'Pengingat tepat pada hari jatuh tempo (Hari-H)' },
                { key: 'overdue' as const, label: 'Pengingat mendesak saat pekerjaan melewati deadline (Overdue)' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center gap-2.5 text-sm text-[#172A3A]/85 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.defaultReminderConfig[opt.key]}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        defaultReminderConfig: {
                          ...s.defaultReminderConfig,
                          [opt.key]: e.target.checked,
                        },
                      }))
                    }
                    className="rounded border-slate-300 text-[#12695E]"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={savingGeneral}
            onClick={() => handleSaveSettings('Pengaturan pengingat berhasil disimpan.')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Pengaturan Pengingat</span>
          </button>
        </div>
      )}

      {/* 7. DASHBOARD & TAMPILAN */}
      {section === 'dashboard' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 lg:p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">Konfigurasi Dashboard Work Management</h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Preset aktif saat ini: <strong>{dashSettings.activePreset}</strong> · {dashSettings.visibleKpis.length} KPI aktif · {dashSettings.widgets.filter((w) => w.visible).length} widget aktif.
            </p>
          </div>
          <p className="text-xs text-[#172A3A]/75 leading-relaxed">
            Untuk mengubah KPI, ukuran/tipe grafik widget, atau urutan drag-and-drop, gunakan tombol{' '}
            <strong>Atur Dashboard</strong> langsung di halaman Work Management. Jika Anda ingin mengembalikan seluruh tata letak ke bawaan awal, gunakan tombol di bawah ini.
          </p>
          <button
            type="button"
            onClick={handleResetDashboardDefault}
            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-[#172A3A] hover:bg-slate-50"
          >
            Reset Layout Dashboard ke Default
          </button>
        </div>
      )}
    </div>
  );
}
