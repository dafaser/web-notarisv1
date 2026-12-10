import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  FolderKanban,
  Layers,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatRupiah, parseRupiahInteger } from '../shared/domain';
import { buildCategoryLookupMap, DEFAULT_FINANCIAL_SETTINGS } from '../shared/financialDomain';
import type {
  CostTemplate,
  CostTemplateItem,
  ExpenseCategory,
  ExpenseScope,
  FinancialSettings,
} from '../shared/types';

export function FinancialSettingsTab() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [costTemplates, setCostTemplates] = useState<CostTemplate[]>([]);
  const [finSettings, setFinSettings] = useState<FinancialSettings>({
    ...DEFAULT_FINANCIAL_SETTINGS,
  });

  // 1. Category Manager State
  const [catScope, setCatScope] = useState<ExpenseScope>('MODAL');
  const [newCatName, setNewCatName] = useState('');
  const [addingCat, setAddingCat] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [savingCatId, setSavingCatId] = useState<string | null>(null);
  const [reorderingCats, setReorderingCats] = useState(false);
  const [catMsg, setCatMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 2. Cost Template Manager State
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplDescription, setTplDescription] = useState('');
  const [tplIsActive, setTplIsActive] = useState(true);
  const [tplItems, setTplItems] = useState<
    Array<{ categoryId: string; categoryName: string; amountInput: string; note: string }>
  >([]);
  const [savingTpl, setSavingTpl] = useState(false);
  const [deletingTplId, setDeletingTplId] = useState<string | null>(null);
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(null);
  const [tplMsg, setTplMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 3. Monthly Financial Targets State
  const [targetsEnabled, setTargetsEnabled] = useState(false);
  const [revTargetInput, setRevTargetInput] = useState('50000000');
  const [profitTargetInput, setProfitTargetInput] = useState('35000000');
  const [marginTargetInput, setMarginTargetInput] = useState('70');
  const [savingTargets, setSavingTargets] = useState(false);
  const [targetsMsg, setTargetsMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadFinancialSettingsData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const bundle = await api.getFinancialDataBundle();
      setCategories(bundle.categories);
      setCostTemplates(bundle.costTemplates);
      setFinSettings(bundle.financialSettings);
      setTargetsEnabled(bundle.financialSettings.targetsEnabled);
      setRevTargetInput(String(bundle.financialSettings.monthlyRevenueTarget || 0));
      setProfitTargetInput(String(bundle.financialSettings.monthlyProfitTarget || 0));
      setMarginTargetInput(String(bundle.financialSettings.profitMarginTargetPercent || 0));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal memuat pengaturan keuangan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFinancialSettingsData();
  }, [loadFinancialSettingsData]);

  const scopedCategories = useMemo(
    () => buildCategoryLookupMap(categories, catScope),
    [categories, catScope],
  );

  const modalCategories = useMemo(
    () => buildCategoryLookupMap(categories, 'MODAL'),
    [categories],
  );

  // --- Category Handlers ---
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCatName.trim();
    if (!clean || addingCat) return;
    setAddingCat(true);
    setCatMsg(null);
    try {
      const created = await api.createExpenseCategory({ scope: catScope, name: clean });
      setCategories((prev) => {
        const exists = prev.some((c) => c.id === created.id);
        return exists ? prev.map((c) => (c.id === created.id ? created : c)) : [...prev, created];
      });
      setNewCatName('');
      setCatMsg({ type: 'ok', text: `Kategori "${created.name}" siap digunakan.` });
    } catch (err) {
      setCatMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan kategori.',
      });
    } finally {
      setAddingCat(false);
    }
  };

  const handleSaveCategoryName = async (cat: ExpenseCategory) => {
    const clean = editingCatName.trim();
    if (!clean || savingCatId) return;
    setSavingCatId(cat.id);
    setCatMsg(null);
    try {
      const updated = await api.updateExpenseCategory(cat.id, { name: clean });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? updated : c)));
      setEditingCatId(null);
      setEditingCatName('');
      setCatMsg({ type: 'ok', text: `Nama kategori diperbarui menjadi "${updated.name}".` });
    } catch (err) {
      setCatMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui nama kategori.',
      });
    } finally {
      setSavingCatId(null);
    }
  };

  const handleToggleCategoryActive = async (cat: ExpenseCategory) => {
    if (savingCatId) return;
    setSavingCatId(cat.id);
    setCatMsg(null);
    try {
      const updated = await api.updateExpenseCategory(cat.id, { isActive: !cat.isActive });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? updated : c)));
    } catch (err) {
      setCatMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status kategori.',
      });
    } finally {
      setSavingCatId(null);
    }
  };

  const handleMoveCategory = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (reorderingCats || targetIdx < 0 || targetIdx >= scopedCategories.length) return;
    const reordered = [...scopedCategories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    const updatedOrder = reordered.map((c, i) => ({ ...c, sortOrder: i + 1 }));

    setReorderingCats(true);
    setCatMsg(null);
    setCategories((prev) => {
      const map = new Map(updatedOrder.map((c) => [c.id, c]));
      return prev.map((c) => map.get(c.id) || c);
    });
    try {
      await api.reorderExpenseCategories(updatedOrder.map((c) => c.id));
    } catch (err) {
      setCatMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan urutan kategori.',
      });
      await loadFinancialSettingsData();
    } finally {
      setReorderingCats(false);
    }
  };

  // --- Cost Template Handlers ---
  const resetTemplateForm = () => {
    setEditingTplId(null);
    setTplName('');
    setTplDescription('');
    setTplIsActive(true);
    setTplItems([]);
  };

  const startEditTemplate = (tpl: CostTemplate) => {
    setEditingTplId(tpl.id);
    setTplName(tpl.name);
    setTplDescription(tpl.description);
    setTplIsActive(tpl.isActive);
    setTplItems(
      tpl.items.map((it) => ({
        categoryId: it.categoryId,
        categoryName: it.categoryName,
        amountInput: String(it.defaultAmount),
        note: it.note || '',
      })),
    );
    setTplMsg(null);
  };

  const handleAddTemplateRow = () => {
    const firstModal = modalCategories.find((c) => c.isActive) || modalCategories[0];
    setTplItems((prev) => [
      ...prev,
      {
        categoryId: firstModal?.id || 'cat_modal_operasional',
        categoryName: firstModal?.name || 'Operasional',
        amountInput: '0',
        note: '',
      },
    ]);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTpl) return;
    if (!tplName.trim()) {
      setTplMsg({ type: 'err', text: 'Nama template biaya pekerjaan wajib diisi.' });
      return;
    }

    const cleanItems: CostTemplateItem[] = tplItems.map((row) => {
      const parsed = parseRupiahInteger(row.amountInput);
      return {
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        defaultAmount: parsed !== null && parsed >= 0 ? parsed : 0,
        note: row.note.trim(),
      };
    });

    setSavingTpl(true);
    setTplMsg(null);
    try {
      const saved = await api.saveCostTemplate({
        id: editingTplId || undefined,
        name: tplName.trim(),
        description: tplDescription.trim(),
        items: cleanItems,
        isActive: tplIsActive,
      });
      setCostTemplates((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        const next = exists ? prev.map((t) => (t.id === saved.id ? saved : t)) : [...prev, saved];
        return next.sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
      });
      setTplMsg({
        type: 'ok',
        text: editingTplId
          ? `Template "${saved.name}" berhasil diperbarui.`
          : `Template "${saved.name}" berhasil dibuat.`,
      });
      resetTemplateForm();
    } catch (err) {
      setTplMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan template biaya.',
      });
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (deletingTplId) return;
    setDeletingTplId(id);
    setTplMsg(null);
    try {
      await api.deleteCostTemplate(id);
      setCostTemplates((prev) => prev.filter((t) => t.id !== id));
      if (editingTplId === id) resetTemplateForm();
      setConfirmDeleteTplId(null);
      setTplMsg({ type: 'ok', text: 'Template rincian biaya dihapus.' });
    } catch (err) {
      setTplMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus template.',
      });
    } finally {
      setDeletingTplId(null);
    }
  };

  // --- Financial Target Handlers ---
  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTargets) return;

    const revTarget = parseRupiahInteger(revTargetInput) ?? 0;
    const profitTarget = parseRupiahInteger(profitTargetInput) ?? 0;
    const rawMargin = Number(marginTargetInput.replace(',', '.'));
    const marginTarget = Number.isFinite(rawMargin)
      ? Math.min(100, Math.max(0, rawMargin))
      : finSettings.profitMarginTargetPercent;

    setSavingTargets(true);
    setTargetsMsg(null);
    try {
      const saved = await api.saveFinancialSettings({
        targetsEnabled,
        monthlyRevenueTarget: revTarget,
        monthlyProfitTarget: profitTarget,
        profitMarginTargetPercent: marginTarget,
      });
      setFinSettings(saved);
      setRevTargetInput(String(saved.monthlyRevenueTarget));
      setProfitTargetInput(String(saved.monthlyProfitTarget));
      setMarginTargetInput(String(saved.profitMarginTargetPercent));
      setTargetsMsg({
        type: 'ok',
        text: 'Target keuangan bulanan berhasil disimpan.',
      });
    } catch (err) {
      setTargetsMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan target keuangan.',
      });
    } finally {
      setSavingTargets(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-[18px] border border-slate-200 p-6 animate-pulse space-y-4">
        <div className="h-5 bg-slate-200 rounded w-56" />
        <div className="h-24 bg-slate-100 rounded w-full" />
        <div className="h-24 bg-slate-100 rounded w-full" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white rounded-[18px] border border-red-200 p-6 space-y-3">
        <p className="text-sm text-[#991B1B]">{loadError}</p>
        <button
          type="button"
          onClick={loadFinancialSettingsData}
          className="px-4 py-2 rounded-xl bg-[#172A3A] text-white text-xs font-medium"
        >
          Muat Ulang Pengaturan Keuangan
        </button>
      </div>
    );
  }

  return (
    <div id="panel-finance" role="tabpanel" aria-labelledby="tab-finance" className="space-y-6">
      {/* SECTION 1: KATEGORI BIAYA MODAL & PENGELUARAN UMUM */}
      <div className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A] flex items-center gap-2">
              <FolderKanban className="w-4.5 h-4.5 text-[#12695E]" aria-hidden="true" />
              <span>Kategori Biaya Modal &amp; Pengeluaran Umum</span>
            </h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Tambahkan, ubah nama, nonaktifkan sementara, atau atur urutan kategori. Kategori tidak dihapus permanen agar laporan historis tetap akurat.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-[#F3F6F9] p-1 border border-slate-200/80 self-start">
            <button
              type="button"
              onClick={() => {
                setCatScope('MODAL');
                setEditingCatId(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                catScope === 'MODAL'
                  ? 'bg-white text-[#12695E] shadow-xs'
                  : 'text-[#172A3A]/70 hover:text-[#172A3A]'
              }`}
            >
              Biaya Modal Invoice
            </button>
            <button
              type="button"
              onClick={() => {
                setCatScope('UMUM');
                setEditingCatId(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                catScope === 'UMUM'
                  ? 'bg-white text-[#12695E] shadow-xs'
                  : 'text-[#172A3A]/70 hover:text-[#172A3A]'
              }`}
            >
              Pengeluaran Operasional
            </button>
          </div>
        </div>

        {catMsg && (
          <div
            role={catMsg.type === 'err' ? 'alert' : 'status'}
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 ${
              catMsg.type === 'ok'
                ? 'bg-[#E6F6F0] text-[#0E6245]'
                : 'bg-[#FEF2F2] text-[#991B1B] border border-red-200'
            }`}
          >
            {catMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{catMsg.text}</span>
          </div>
        )}

        <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={
              catScope === 'MODAL'
                ? 'Tambah kategori biaya modal (mis. Legalisasi Kemenkumham)...'
                : 'Tambah kategori operasional (mis. Iuran Notaris / BPJS)...'
            }
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={addingCat || !newCatName.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{addingCat ? 'Menambah...' : 'Tambah Kategori'}</span>
          </button>
        </form>

        <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
          {scopedCategories.map((cat, idx) => {
            const isEditing = editingCatId === cat.id;
            return (
              <div
                key={cat.id}
                className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  cat.isActive ? 'bg-white' : 'bg-slate-50/90 opacity-75'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="text-xs font-mono text-[#172A3A]/50 w-5 shrink-0 tabular-nums">
                    {idx + 1}.
                  </span>

                  {isEditing ? (
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <input
                        type="text"
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        className="flex-1 min-w-0 rounded-lg border border-slate-300 px-2.5 py-1 text-sm"
                        autoFocus
                      />
                      <button
                        type="button"
                        disabled={savingCatId === cat.id || !editingCatName.trim()}
                        onClick={() => handleSaveCategoryName(cat)}
                        className="p-1.5 rounded-lg bg-[#12695E] text-white hover:bg-[#0E544B] disabled:opacity-50"
                        aria-label="Simpan nama kategori"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(null);
                          setEditingCatName('');
                        }}
                        className="p-1.5 rounded-lg border border-slate-300 text-[#172A3A]/70 hover:bg-slate-100"
                        aria-label="Batal ubah nama"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-sm font-medium text-[#172A3A] break-words">
                        {cat.name}
                      </span>
                      <span className="text-[11px] text-[#172A3A]/55">
                        {cat.isDefault ? 'Bawaan' : 'Kustom'} · {cat.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0 || reorderingCats}
                      onClick={() => handleMoveCategory(idx, -1)}
                      className="p-1.5 rounded-lg border border-slate-200 text-[#172A3A]/70 hover:bg-slate-100 disabled:opacity-35"
                      title="Naikkan urutan"
                      aria-label={`Naikkan urutan ${cat.name}`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === scopedCategories.length - 1 || reorderingCats}
                      onClick={() => handleMoveCategory(idx, 1)}
                      className="p-1.5 rounded-lg border border-slate-200 text-[#172A3A]/70 hover:bg-slate-100 disabled:opacity-35"
                      title="Turunkan urutan"
                      aria-label={`Turunkan urutan ${cat.name}`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setEditingCatName(cat.name);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-medium text-[#172A3A] hover:bg-slate-100"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>Ubah</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingCatId === cat.id}
                      onClick={() => handleToggleCategoryActive(cat)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${
                        cat.isActive
                          ? 'border-slate-300 text-[#172A3A]/75 hover:bg-slate-100'
                          : 'border-[#12695E] bg-[#12695E]/10 text-[#12695E]'
                      }`}
                    >
                      {cat.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2: TEMPLATE RINCIAN BIAYA PEKERJAAN */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSaveTemplate}
          className="lg:col-span-6 bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-4 self-start"
          noValidate
        >
          <div>
            <h2 className="text-base font-semibold text-[#172A3A] flex items-center gap-2">
              <Layers className="w-4.5 h-4.5 text-[#12695E]" aria-hidden="true" />
              <span>
                {editingTplId ? 'Edit Template Rincian Biaya' : 'Tambah Template Rincian Biaya'}
              </span>
            </h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Terapkan template biaya modal sekali klik saat membuat Invoice jenis pekerjaan rutin (mis. Pendirian PT, CV, Perubahan Akta).
            </p>
          </div>

          {tplMsg && (
            <div
              role={tplMsg.type === 'err' ? 'alert' : 'status'}
              className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                tplMsg.type === 'ok'
                  ? 'bg-[#E6F6F0] text-[#0E6245]'
                  : 'bg-[#FEF2F2] text-[#991B1B] border border-red-200'
              }`}
            >
              {tplMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{tplMsg.text}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="tpl-name" className="block text-sm font-medium text-[#172A3A]">
              Nama Template <span className="text-[#991B1B]">*</span>
            </label>
            <input
              id="tpl-name"
              type="text"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="Contoh: Pendirian PT Perorangan"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tpl-desc" className="block text-sm font-medium text-[#172A3A]">
              Deskripsi Singkat
            </label>
            <input
              id="tpl-desc"
              type="text"
              value={tplDescription}
              onChange={(e) => setTplDescription(e.target.value)}
              placeholder="Contoh: Biaya standar PNBP, NPWP, NIB, dan kurir berkas"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#172A3A]">Pos Biaya Bawaan</span>
              <button
                type="button"
                onClick={handleAddTemplateRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#12695E]/10 text-[#12695E] hover:bg-[#12695E]/15 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Pos</span>
              </button>
            </div>

            {tplItems.length === 0 ? (
              <div className="rounded-xl bg-[#F3F6F9] p-3.5 text-xs text-[#172A3A]/70">
                Belum ada pos biaya. Klik &ldquo;Tambah Pos&rdquo; untuk menyusun komponen biaya template ini.
              </div>
            ) : (
              <div className="space-y-2">
                {tplItems.map((row, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <select
                        value={row.categoryId}
                        onChange={(e) => {
                          const selected = modalCategories.find((c) => c.id === e.target.value);
                          setTplItems((prev) =>
                            prev.map((it, i) =>
                              i === idx
                                ? {
                                    ...it,
                                    categoryId: selected?.id || e.target.value,
                                    categoryName: selected?.name || it.categoryName,
                                  }
                                : it,
                            ),
                          );
                        }}
                        aria-label={`Kategori pos ${idx + 1}`}
                        className="sm:col-span-6 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {modalCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                            {!c.isActive ? ' (Nonaktif)' : ''}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.amountInput}
                        onChange={(e) =>
                          setTplItems((prev) =>
                            prev.map((it, i) =>
                              i === idx
                                ? { ...it, amountInput: e.target.value.replace(/[^\d]/g, '') }
                                : it,
                            ),
                          )
                        }
                        placeholder="Nominal (Rp)"
                        aria-label={`Nominal bawaan pos ${idx + 1}`}
                        className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                      />

                      <button
                        type="button"
                        onClick={() =>
                          setTplItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="sm:col-span-1 p-1.5 rounded-lg text-slate-500 hover:text-[#991B1B] hover:bg-red-50 justify-self-end"
                        aria-label={`Hapus pos ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <input
                      type="text"
                      value={row.note}
                      onChange={(e) =>
                        setTplItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, note: e.target.value } : it)),
                        )
                      }
                      placeholder="Keterangan default (opsional)..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-[#172A3A] pt-1">
            <input
              type="checkbox"
              checked={tplIsActive}
              onChange={(e) => setTplIsActive(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
            />
            <span>Aktifkan template pada halaman Invoice & Kwitansi</span>
          </label>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={savingTpl}
              className="px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
            >
              {savingTpl
                ? 'Menyimpan...'
                : editingTplId
                  ? 'Perbarui Template'
                  : 'Simpan Template'}
            </button>
            {editingTplId && (
              <button
                type="button"
                onClick={resetTemplateForm}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-[#172A3A] hover:bg-slate-50"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-6 bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">Daftar Template Tersimpan</h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Total {costTemplates.length} template rincian biaya pekerjaan tersedia.
            </p>
          </div>

          {costTemplates.length === 0 ? (
            <div className="rounded-xl bg-[#F3F6F9] p-5 text-xs text-[#172A3A]/70 text-center">
              Belum ada template rincian biaya.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
              {costTemplates.map((tpl) => {
                const totalDefault = tpl.items.reduce((s, it) => s + (it.defaultAmount || 0), 0);
                return (
                  <div
                    key={tpl.id}
                    className={`p-4 space-y-2 ${tpl.isActive ? 'bg-white' : 'bg-slate-50/80 opacity-75'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#172A3A]">{tpl.name}</span>
                          <span className="text-[11px] text-[#172A3A]/60">
                            {tpl.items.length} pos · {formatRupiah(totalDefault)}
                          </span>
                          {!tpl.isActive && (
                            <span className="text-[11px] text-[#991B1B] font-medium">
                              Nonaktif
                            </span>
                          )}
                        </div>
                        {tpl.description && (
                          <p className="text-xs text-[#172A3A]/65 mt-0.5">{tpl.description}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditTemplate(tpl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-[#172A3A] hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        {confirmDeleteTplId === tpl.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingTplId === tpl.id}
                              onClick={() => handleDeleteTemplate(tpl.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#991B1B] text-white text-xs font-medium"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTplId(null)}
                              className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs text-[#172A3A]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTplId(tpl.id)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-[#991B1B] hover:bg-red-50"
                            aria-label={`Hapus template ${tpl.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* SECTION 3: TARGET KEUANGAN BULANAN */}
      <form
        onSubmit={handleSaveTargets}
        className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 max-w-3xl space-y-4"
        noValidate
      >
        <div>
          <h2 className="text-base font-semibold text-[#172A3A] flex items-center gap-2">
            <Target className="w-4.5 h-4.5 text-[#12695E]" aria-hidden="true" />
            <span>Target Keuangan Bulanan (Opsional)</span>
          </h2>
          <p className="text-xs text-[#172A3A]/65 mt-0.5">
            Aktifkan target omzet, target keuntungan bersih, dan target profit margin bulanan untuk memantau pencapaian pada widget Dasbor Keuangan.
          </p>
        </div>

        {targetsMsg && (
          <div
            role={targetsMsg.type === 'err' ? 'alert' : 'status'}
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 ${
              targetsMsg.type === 'ok'
                ? 'bg-[#E6F6F0] text-[#0E6245]'
                : 'bg-[#FEF2F2] text-[#991B1B] border border-red-200'
            }`}
          >
            {targetsMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{targetsMsg.text}</span>
          </div>
        )}

        <label className="flex items-center gap-2.5 text-sm font-medium text-[#172A3A]">
          <input
            type="checkbox"
            checked={targetsEnabled}
            onChange={(e) => setTargetsEnabled(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
          />
          <span>Aktifkan pemantauan target keuangan bulanan</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="tgt-revenue" className="block text-xs font-medium text-[#172A3A]">
              Target Omzet Bulanan (Rp)
            </label>
            <input
              id="tgt-revenue"
              type="text"
              inputMode="numeric"
              value={revTargetInput}
              onChange={(e) => setRevTargetInput(e.target.value.replace(/[^\d]/g, ''))}
              disabled={!targetsEnabled}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm tabular-nums disabled:bg-slate-50 disabled:text-slate-400"
            />
            <p className="text-[11px] text-[#172A3A]/60 tabular-nums">
              {formatRupiah(parseRupiahInteger(revTargetInput) ?? 0)}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tgt-profit" className="block text-xs font-medium text-[#172A3A]">
              Target Keuntungan Bulanan (Rp)
            </label>
            <input
              id="tgt-profit"
              type="text"
              inputMode="numeric"
              value={profitTargetInput}
              onChange={(e) => setProfitTargetInput(e.target.value.replace(/[^\d]/g, ''))}
              disabled={!targetsEnabled}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm tabular-nums disabled:bg-slate-50 disabled:text-slate-400"
            />
            <p className="text-[11px] text-[#172A3A]/60 tabular-nums">
              {formatRupiah(parseRupiahInteger(profitTargetInput) ?? 0)}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tgt-margin" className="block text-xs font-medium text-[#172A3A]">
              Target Profit Margin (%)
            </label>
            <input
              id="tgt-margin"
              type="text"
              inputMode="decimal"
              value={marginTargetInput}
              onChange={(e) => setMarginTargetInput(e.target.value)}
              disabled={!targetsEnabled}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm tabular-nums disabled:bg-slate-50 disabled:text-slate-400"
            />
            <p className="text-[11px] text-[#172A3A]/60">Rentang 0% – 100%</p>
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={savingTargets}
            className="px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium transition-colors disabled:opacity-50"
          >
            {savingTargets ? 'Menyimpan Target...' : 'Simpan Pengaturan Target'}
          </button>
        </div>
      </form>
    </div>
  );
}
