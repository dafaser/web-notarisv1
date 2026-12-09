import React, { useMemo, useState } from 'react';
import {
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatIndonesianShortDate,
  formatRupiah,
  formatRupiahInputDigits,
  getJakartaTodayIso,
  parseRupiahInteger,
} from '../shared/domain';
import type { ExpenseCategory, GeneralExpense } from '../shared/types';

interface GeneralExpensesTabProps {
  expenses: GeneralExpense[];
  allExpensesInAccount: GeneralExpense[];
  categories: ExpenseCategory[];
  onRefresh: () => Promise<void>;
  externalModalOpen?: boolean;
  onCloseExternalModal?: () => void;
}

export function GeneralExpensesTab({
  expenses,
  allExpensesInAccount,
  categories,
  onRefresh,
  externalModalOpen = false,
  onCloseExternalModal,
}: GeneralExpensesTabProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showCancelled, setShowCancelled] = useState(false);

  const [editingExpense, setEditingExpense] = useState<GeneralExpense | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Form state
  const [expenseDate, setExpenseDate] = useState(getJakartaTodayIso());
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Transfer Bank');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const umumCategories = useMemo(
    () =>
      categories
        .filter((c) => c.scope === 'UMUM' && c.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories],
  );

  const allUmumById = useMemo(
    () => new Map(categories.filter((c) => c.scope === 'UMUM').map((c) => [c.id, c])),
    [categories],
  );

  const isDialogOpen = modalOpen || externalModalOpen;

  const openCreateModal = () => {
    setEditingExpense(null);
    setExpenseDate(getJakartaTodayIso());
    setCategoryId(umumCategories[0]?.id || 'cat_umum_operasional');
    setName('');
    setAmount(0);
    setPaymentMethod('Transfer Bank');
    setNote('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (exp: GeneralExpense) => {
    setEditingExpense(exp);
    setExpenseDate(exp.expenseDate);
    setCategoryId(exp.categoryId);
    setName(exp.name);
    setAmount(exp.amount);
    setPaymentMethod(exp.paymentMethod || 'Transfer Bank');
    setNote(exp.note);
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingExpense(null);
    onCloseExternalModal?.();
  };

  // Sync default category if external modal opened cleanly
  React.useEffect(() => {
    if (externalModalOpen && !editingExpense) {
      setExpenseDate(getJakartaTodayIso());
      setCategoryId(umumCategories[0]?.id || 'cat_umum_operasional');
      setName('');
      setAmount(0);
      setPaymentMethod('Transfer Bank');
      setNote('');
      setFormError(null);
    }
  }, [externalModalOpen, editingExpense, umumCategories]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    if (!name.trim()) {
      setFormError('Nama pengeluaran wajib diisi.');
      return;
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setFormError('Nominal pengeluaran harus berupa Rupiah bulat lebih dari Rp0.');
      return;
    }

    const selectedCat = allUmumById.get(categoryId) || umumCategories[0];
    setSaving(true);
    try {
      if (editingExpense) {
        await api.updateGeneralExpense(editingExpense.id, {
          expenseDate,
          categoryId: selectedCat?.id || categoryId,
          categoryName: selectedCat?.name || editingExpense.categoryName,
          name: name.trim(),
          amount,
          paymentMethod,
          note: note.trim(),
        });
      } else {
        await api.createGeneralExpense({
          expenseDate,
          categoryId: selectedCat?.id || 'cat_umum_operasional',
          categoryName: selectedCat?.name || 'Operasional',
          name: name.trim(),
          amount,
          paymentMethod,
          note: note.trim(),
        });
      }
      await onRefresh();
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran umum.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    setDeletingId(id);
    setActionError(null);
    try {
      await api.deleteGeneralExpense(id);
      setConfirmDeleteId(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus pengeluaran umum.');
    } finally {
      setDeletingId(null);
    }
  };

  const hasCancelledExpenses = useMemo(
    () => allExpensesInAccount.some((e) => e.status === 'DIBATALKAN'),
    [allExpensesInAccount],
  );

  const displayedList = useMemo(() => {
    const source = showCancelled
      ? allExpensesInAccount
      : expenses; // period-filtered active expenses
    return source.filter((item) => {
      if (!showCancelled && item.status !== 'AKTIF') return false;
      if (categoryFilter !== 'ALL' && item.categoryId !== categoryFilter) return false;
      if (search.trim()) {
        const needle = search.trim().toLowerCase();
        return (
          item.name.toLowerCase().includes(needle) ||
          item.categoryName.toLowerCase().includes(needle) ||
          item.note.toLowerCase().includes(needle)
        );
      }
      return true;
    });
  }, [showCancelled, allExpensesInAccount, expenses, categoryFilter, search]);

  const totalActiveInList = useMemo(
    () =>
      displayedList
        .filter((e) => e.status === 'AKTIF')
        .reduce((s, e) => s + e.amount, 0),
    [displayedList],
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">
              Pengeluaran Umum / Operasional Kantor
            </h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Catat gaji, sewa kantor, listrik, ATK, dan biaya operasional umum. Mengurangi Keuntungan Bersih tanpa menggandakan biaya modal Invoice.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Catat Pengeluaran</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className={`${hasCancelledExpenses ? 'md:col-span-5' : 'md:col-span-7'} relative`}>
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama pengeluaran atau catatan..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2 text-sm text-[#172A3A]"
            />
          </div>

          <div className={hasCancelledExpenses ? 'md:col-span-4' : 'md:col-span-5'}>
            <select
              aria-label="Filter kategori pengeluaran umum"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172A3A]"
            >
              <option value="ALL">Semua Kategori Operasional</option>
              {categories
                .filter((c) => c.scope === 'UMUM')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {!c.isActive ? '(Nonaktif)' : ''}
                  </option>
                ))}
            </select>
          </div>

          {hasCancelledExpenses && (
            <label className="md:col-span-3 flex items-center gap-2 text-xs text-[#172A3A]/80 cursor-pointer">
              <input
                type="checkbox"
                checked={showCancelled}
                onChange={(e) => setShowCancelled(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
              />
              <span>Tampilkan yang dibatalkan (semua periode)</span>
            </label>
          )}
        </div>

        {actionError && (
          <div role="alert" className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B]">
            {actionError}
          </div>
        )}
      </div>

      {/* Table / List */}
      <div className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200/80 bg-[#F8FAFC] flex items-center justify-between text-xs">
          <span className="font-semibold text-[#172A3A]">
            {displayedList.length} transaksi ditampilkan
          </span>
          <span className="font-semibold text-[#172A3A] tabular-nums">
            Total Aktif: {formatRupiah(totalActiveInList)}
          </span>
        </div>

        {displayedList.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-[#F3F6F9] text-[#172A3A]/55 flex items-center justify-center mx-auto">
              <Receipt className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#172A3A]">
                Belum ada pengeluaran operasional pada tampilan ini
              </p>
              <p className="text-xs text-[#172A3A]/65">
                Klik &quot;Catat Pengeluaran&quot; untuk menambahkan biaya operasional umum kantor notaris.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-[#172A3A]/70">
                  <th className="py-3 px-5 whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4">Nama Pengeluaran</th>
                  <th className="py-3 px-4 whitespace-nowrap">Metode</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Nominal</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-5 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {displayedList.map((exp) => {
                  const cancelled = exp.status === 'DIBATALKAN';
                  return (
                    <tr
                      key={exp.id}
                      className={cancelled ? 'bg-slate-50/70 opacity-65' : 'hover:bg-[#F8FAFC]'}
                    >
                      <td className="py-3 px-5 whitespace-nowrap tabular-nums text-[#172A3A]">
                        {formatIndonesianShortDate(exp.expenseDate)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-[#172A3A]/85">
                        {exp.categoryName}
                      </td>
                      <td className="py-3 px-4 text-[#172A3A]">
                        <p className="font-semibold">{exp.name}</p>
                        {exp.note && (
                          <p className="text-[11px] text-[#172A3A]/60 mt-0.5">{exp.note}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#172A3A]/75">
                        {exp.paymentMethod || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap text-[#172A3A]">
                        {formatRupiah(exp.amount)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            cancelled
                              ? 'bg-red-50 text-[#991B1B]'
                              : 'bg-[#E6F6F0] text-[#0E6245]'
                          }`}
                        >
                          {cancelled ? 'Dibatalkan' : 'Aktif'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        {confirmDeleteId === exp.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === exp.id}
                              onClick={() => handleDeleteExpense(exp.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#991B1B] text-white font-medium disabled:opacity-50"
                            >
                              {deletingId === exp.id ? 'Menghapus...' : 'Ya, Hapus'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === exp.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg border border-slate-300"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {!cancelled && (
                              <button
                                type="button"
                                onClick={() => openEditModal(exp)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#172A3A] hover:bg-slate-100"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(exp.id)}
                              aria-label={`Hapus pengeluaran ${exp.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[#991B1B] hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit General Expense Modal */}
      {isDialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gen-exp-modal-title"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2 id="gen-exp-modal-title" className="text-base font-semibold text-[#172A3A]">
                {editingExpense ? 'Edit Pengeluaran Operasional' : 'Catat Pengeluaran Operasional'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Tutup formulir pengeluaran"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-6 space-y-4">
              {formError && (
                <div role="alert" className="rounded-xl bg-[#FEF2F2] border border-red-200 px-3.5 py-2.5 text-xs text-[#991B1B]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="exp-date" className="block text-xs font-medium text-[#172A3A]">
                    Tanggal Pengeluaran
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="exp-cat" className="block text-xs font-medium text-[#172A3A]">
                    Kategori Pengeluaran
                  </label>
                  <select
                    id="exp-cat"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {umumCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="exp-name" className="block text-xs font-medium text-[#172A3A]">
                  Nama Pengeluaran <span className="text-[#991B1B]">*</span>
                </label>
                <input
                  id="exp-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Pembayaran Listrik Kantor Bulan Ini"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="exp-amt" className="block text-xs font-medium text-[#172A3A]">
                    Nominal (Rp) <span className="text-[#991B1B]">*</span>
                  </label>
                  <input
                    id="exp-amt"
                    type="text"
                    inputMode="numeric"
                    value={formatRupiahInputDigits(amount)}
                    onChange={(e) => {
                      const parsed = parseRupiahInteger(e.target.value.replace(/[^\d]/g, ''));
                      if (parsed !== null) setAmount(parsed);
                    }}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-right tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="exp-method" className="block text-xs font-medium text-[#172A3A]">
                    Metode Pembayaran
                  </label>
                  <select
                    id="exp-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Transfer Bank">Transfer Bank</option>
                    <option value="Kas Tunai">Kas Tunai</option>
                    <option value="QRIS">QRIS</option>
                    <option value="Kartu Debit / Kredit">Kartu Debit / Kredit</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="exp-note" className="block text-xs font-medium text-[#172A3A]">
                  Catatan (Opsional)
                </label>
                <textarea
                  id="exp-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Keterangan tambahan atau nomor kuitansi..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm resize-y"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={closeModal}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-[#172A3A]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : editingExpense ? 'Simpan Perubahan' : 'Simpan Pengeluaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
