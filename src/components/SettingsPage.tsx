import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ClipboardList,
  Landmark,
  Palette,
  Pencil,
  Plus,
  ReceiptText,
  Stamp,
  Trash2,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api';
import type { BankAccount, NotaryProfile, SettingsBundle } from '../shared/types';
import { AppearanceSettingsTab } from './appearance/AppearanceSettingsTab';
import { FinancialSettingsTab } from './FinancialSettingsTab';
import { InvoiceSettingsTab } from './invoice-adjustments/InvoiceSettingsTab';
import { MonthlyReportSettingsTab } from './monthly-report/MonthlyReportSettingsTab';
import { WorkSettingsTab } from './WorkSettingsTab';

export type SettingsTab =
  | 'profile'
  | 'banks'
  | 'stamp'
  | 'invoice'
  | 'finance'
  | 'work'
  | 'monthly-report'
  | 'appearance';

interface SettingsPageProps {
  initialTab?: SettingsTab;
  onSettingsChanged?: (bundle: SettingsBundle) => void;
}

export function SettingsPage({ initialTab = 'profile', onSettingsChanged }: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [appearanceDirty, setAppearanceDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<SettingsTab | null>(null);
  const [bundle, setBundle] = useState<SettingsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Profile form state
  const [profileForm, setProfileForm] = useState<NotaryProfile>({
    fullName: '',
    titleRegion: '',
    skText: '',
    skNumber: '',
    city: 'Jakarta',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string>>({});

  // Recipients state
  const [newRecipient, setNewRecipient] = useState('');
  const [addingRecipient, setAddingRecipient] = useState(false);
  const [recipientMsg, setRecipientMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [deletingRecipientId, setDeletingRecipientId] = useState<string | null>(null);

  // Bank Accounts state
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bankForm, setBankForm] = useState({
    bankName: '',
    accountNumber: '',
    accountHolder: '',
    isDefault: false,
  });
  const [savingBank, setSavingBank] = useState(false);
  const [bankMsg, setBankMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [bankFieldErrors, setBankFieldErrors] = useState<Record<string, string>>({});
  const [updatingBankId, setUpdatingBankId] = useState<string | null>(null);

  // Stamp state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stampPreviewUrl, setStampPreviewUrl] = useState<string | null>(null);
  const [uploadingStamp, setUploadingStamp] = useState(false);
  const [deletingStamp, setDeletingStamp] = useState(false);
  const [confirmDeleteStamp, setConfirmDeleteStamp] = useState(false);
  const [stampMsg, setStampMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStampPreview = useCallback(async () => {
    try {
      const url = await api.fetchStampBlobUrl();
      setStampPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch {
      setStampPreviewUrl(null);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getSettings();
      setBundle(data);
      setProfileForm(data.profile);
      onSettingsChanged?.(data);
      if (data.stamp) {
        await loadStampPreview();
      } else {
        setStampPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal memuat pengaturan.');
    } finally {
      setLoading(false);
    }
  }, [loadStampPreview, onSettingsChanged]);

  useEffect(() => {
    loadSettings();
    return () => {
      setStampPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [loadSettings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileFieldErrors({});
    try {
      const res = await api.saveProfile(profileForm);
      setProfileForm(res.profile);
      setBundle((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, profile: res.profile };
        onSettingsChanged?.(updated);
        return updated;
      });
      setProfileMsg({
        type: 'ok',
        text: 'Profil notaris berhasil disimpan. Perubahan berlaku untuk dokumen berikutnya.',
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setProfileMsg({ type: 'err', text: err.message });
        if (err.fieldErrors) setProfileFieldErrors(err.fieldErrors);
      } else {
        setProfileMsg({ type: 'err', text: 'Gagal menyimpan profil.' });
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingRecipient || !newRecipient.trim()) return;
    setAddingRecipient(true);
    setRecipientMsg(null);
    try {
      const res = await api.addRecipient(newRecipient.trim());
      setNewRecipient('');
      setBundle((prev) => {
        if (!prev) return prev;
        const nextRecipients = [...prev.recipients, res.recipient].sort((a, b) =>
          a.name.localeCompare(b.name, 'id'),
        );
        const updated = { ...prev, recipients: nextRecipients };
        onSettingsChanged?.(updated);
        return updated;
      });
      setRecipientMsg({ type: 'ok', text: `"${res.recipient.name}" ditambahkan ke daftar penerima.` });
    } catch (err) {
      setRecipientMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambahkan penerima.',
      });
    } finally {
      setAddingRecipient(false);
    }
  };

  const handleDeleteRecipient = async (id: string) => {
    setDeletingRecipientId(id);
    setRecipientMsg(null);
    try {
      await api.deleteRecipient(id);
      setBundle((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          recipients: prev.recipients.filter((r) => r.id !== id),
        };
        onSettingsChanged?.(updated);
        return updated;
      });
    } catch (err) {
      setRecipientMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus nama penerima.',
      });
    } finally {
      setDeletingRecipientId(null);
    }
  };

  const resetBankForm = () => {
    setEditingBankId(null);
    setBankForm({ bankName: '', accountNumber: '', accountHolder: '', isDefault: false });
    setBankFieldErrors({});
  };

  const startEditBank = (bank: BankAccount) => {
    setEditingBankId(bank.id);
    setBankForm({
      bankName: bank.bankName,
      accountNumber: bank.accountNumber,
      accountHolder: bank.accountHolder,
      isDefault: bank.isDefault,
    });
    setBankFieldErrors({});
    setBankMsg(null);
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBank) return;
    setSavingBank(true);
    setBankMsg(null);
    setBankFieldErrors({});
    try {
      if (editingBankId) {
        const res = await api.updateBankAccount(editingBankId, bankForm);
        setBundle((prev) => {
          if (!prev) return prev;
          const updated = {
            ...prev,
            bankAccounts: prev.bankAccounts.map((b) =>
              b.id === editingBankId ? res.bankAccount : b,
            ),
          };
          onSettingsChanged?.(updated);
          return updated;
        });
        setBankMsg({ type: 'ok', text: 'Rekening pembayaran berhasil diperbarui.' });
      } else {
        const res = await api.createBankAccount(bankForm);
        setBundle((prev) => {
          if (!prev) return prev;
          const updated = {
            ...prev,
            bankAccounts: [...prev.bankAccounts, res.bankAccount],
          };
          onSettingsChanged?.(updated);
          return updated;
        });
        setBankMsg({ type: 'ok', text: 'Rekening pembayaran baru berhasil ditambahkan.' });
      }
      resetBankForm();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setBankMsg({ type: 'err', text: err.message });
        if (err.fieldErrors) setBankFieldErrors(err.fieldErrors);
      } else {
        setBankMsg({ type: 'err', text: 'Gagal menyimpan rekening pembayaran.' });
      }
    } finally {
      setSavingBank(false);
    }
  };

  const handleToggleBankField = async (
    bank: BankAccount,
    patch: Partial<{ isDefault: boolean; isActive: boolean }>,
  ) => {
    setUpdatingBankId(bank.id);
    setBankMsg(null);
    try {
      const res = await api.updateBankAccount(bank.id, patch);
      setBundle((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          bankAccounts: prev.bankAccounts.map((b) => (b.id === bank.id ? res.bankAccount : b)),
        };
        onSettingsChanged?.(updated);
        return updated;
      });
    } catch (err) {
      setBankMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status rekening.',
      });
    } finally {
      setUpdatingBankId(null);
    }
  };

  const handleUploadStamp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setStampMsg({ type: 'err', text: 'Ukuran berkas melebihi batas maksimum 2 MB.' });
      return;
    }

    setUploadingStamp(true);
    setStampMsg(null);
    setConfirmDeleteStamp(false);
    try {
      const res = await api.uploadStamp(file);
      setBundle((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, stamp: res.stamp };
        onSettingsChanged?.(updated);
        return updated;
      });
      await loadStampPreview();
      setStampMsg({
        type: 'ok',
        text: 'Stempel berhasil diunggah dan divalidasi di server. Berlaku untuk dokumen berikutnya.',
      });
    } catch (err) {
      setStampMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah stempel.',
      });
    } finally {
      setUploadingStamp(false);
    }
  };

  const handleDeleteStamp = async () => {
    setDeletingStamp(true);
    setStampMsg(null);
    try {
      await api.deleteStamp();
      setConfirmDeleteStamp(false);
      setStampPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setBundle((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, stamp: null };
        onSettingsChanged?.(updated);
        return updated;
      });
      setStampMsg({
        type: 'ok',
        text: 'Stempel bawaan dihapus. Dokumen final yang sudah terbit tetap menyimpan stempel lamanya.',
      });
    } catch (err) {
      setStampMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus stempel.',
      });
    } finally {
      setDeletingStamp(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-[18px] border border-slate-200 p-8 animate-pulse space-y-4">
        <div className="h-6 bg-slate-200 rounded w-48" />
        <div className="h-10 bg-slate-100 rounded w-full max-w-md" />
        <div className="h-32 bg-slate-100 rounded w-full" />
      </div>
    );
  }

  if (loadError || !bundle) {
    return (
      <div className="bg-white rounded-[18px] border border-red-200 p-6 space-y-3">
        <p className="text-sm text-[#991B1B]">{loadError || 'Pengaturan tidak dapat dimuat.'}</p>
        <button
          type="button"
          onClick={loadSettings}
          className="px-4 py-2 rounded-xl bg-[#172A3A] text-white text-xs font-medium"
        >
          Muat Ulang Pengaturan
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#172A3A]">Pengaturan</h1>
        <p className="text-sm text-[#172A3A]/70">
          Atur identitas kop surat notaris, daftar penerima pembayaran, rekening bank, dan stempel bawaan.
          Perubahan hanya berlaku untuk dokumen berikutnya dan tidak mengubah PDF final sebelumnya.
        </p>
      </div>

      {/* Accessible Tabs */}
      <div
        role="tablist"
        aria-label="Bagian pengaturan"
        className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border border-slate-200/90 shadow-xs"
      >
        {[
          { id: 'profile' as const, label: 'Profil & Penerima', icon: User },
          { id: 'banks' as const, label: 'Rekening Pembayaran', icon: Landmark },
          { id: 'stamp' as const, label: 'Stempel', icon: Stamp },
          { id: 'invoice' as const, label: 'Invoice', icon: ReceiptText },
          { id: 'finance' as const, label: 'Keuangan', icon: Wallet },
          { id: 'work' as const, label: 'Work Management', icon: BriefcaseBusiness },
          { id: 'monthly-report' as const, label: 'Laporan Bulanan', icon: ClipboardList },
          { id: 'appearance' as const, label: 'Personalisasi', icon: Palette },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${tab.id}`}
              onClick={() => {
                if (activeTab === 'appearance' && tab.id !== 'appearance' && appearanceDirty) {
                  setPendingTab(tab.id);
                  return;
                }
                setActiveTab(tab.id);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#12695E] text-white shadow-xs'
                  : 'text-[#172A3A]/75 hover:bg-[#F3F6F9] hover:text-[#172A3A]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Unsaved Personalisasi Guard Banner when switching Settings tabs */}
      {pendingTab && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            Anda memiliki perubahan <strong>Personalisasi</strong> yang belum disimpan. Tetap berpindah tab?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingTab(null)}
              className="px-3 py-1.5 rounded-lg border border-amber-300 font-medium"
            >
              Tetap di Personalisasi
            </button>
            <button
              type="button"
              onClick={() => {
                const target = pendingTab;
                setPendingTab(null);
                setAppearanceDirty(false);
                setActiveTab(target);
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold"
            >
              Buang &amp; Pindah Tab
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: PROFIL & PENERIMA */}
      {activeTab === 'profile' && (
        <div
          id="panel-profile"
          role="tabpanel"
          aria-labelledby="tab-profile"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          {/* Profil Notaris */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-4"
            noValidate
          >
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">Profil &amp; Kop Notaris</h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Digunakan pada kop surat bagian atas, kota tanggal penerbitan, dan nama terang pada PDF.
              </p>
            </div>

            {profileMsg && (
              <div
                role={profileMsg.type === 'err' ? 'alert' : 'status'}
                className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                  profileMsg.type === 'ok'
                    ? 'bg-[#E6F6F0] text-[#0E6245]'
                    : 'bg-[#FEF2F2] text-[#991B1B] border border-red-200'
                }`}
              >
                {profileMsg.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{profileMsg.text}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="prof-fullname" className="block text-sm font-medium text-[#172A3A]">
                Nama Lengkap dengan Gelar <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="prof-fullname"
                type="text"
                value={profileForm.fullName}
                onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                placeholder="Contoh: Dr. Ratna Wulandari, S.H., M.Kn."
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  profileFieldErrors.fullName ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {profileFieldErrors.fullName && (
                <p className="text-xs text-[#991B1B]">{profileFieldErrors.fullName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prof-region" className="block text-sm font-medium text-[#172A3A]">
                Jabatan atau Wilayah Kerja
              </label>
              <input
                id="prof-region"
                type="text"
                value={profileForm.titleRegion}
                onChange={(e) => setProfileForm((p) => ({ ...p, titleRegion: e.target.value }))}
                placeholder="Contoh: Notaris & PPAT Kota Administrasi Jakarta Selatan"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="prof-sktext" className="block text-sm font-medium text-[#172A3A]">
                  Teks SK
                </label>
                <input
                  id="prof-sktext"
                  type="text"
                  value={profileForm.skText}
                  onChange={(e) => setProfileForm((p) => ({ ...p, skText: e.target.value }))}
                  placeholder="Contoh: SK Menteri Hukum dan HAM RI"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prof-sknumber" className="block text-sm font-medium text-[#172A3A]">
                  Nomor SK
                </label>
                <input
                  id="prof-sknumber"
                  type="text"
                  value={profileForm.skNumber}
                  onChange={(e) => setProfileForm((p) => ({ ...p, skNumber: e.target.value }))}
                  placeholder="Contoh: No. AHU-00412.AH.02.01-Tahun 2024"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prof-city" className="block text-sm font-medium text-[#172A3A]">
                Kota Penerbitan <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="prof-city"
                type="text"
                value={profileForm.city}
                onChange={(e) => setProfileForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="Contoh: Jakarta"
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  profileFieldErrors.city ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {profileFieldErrors.city && (
                <p className="text-xs text-[#991B1B]">{profileFieldErrors.city}</p>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                {savingProfile ? 'Menyimpan Profil...' : 'Simpan Profil'}
              </button>
            </div>
          </form>

          {/* Daftar Penerima Pembayaran ("Kepada") */}
          <div className="lg:col-span-5 bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">
                Daftar Penerima Pembayaran (“Kepada”)
              </h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Simpan nama penerima yang sering dipakai agar mudah dicari dari formulir dokumen.
                Duplikat dicegah otomatis tanpa membedakan kapital dan spasi.
              </p>
            </div>

            <form onSubmit={handleAddRecipient} className="flex gap-2">
              <label htmlFor="new-recipient-input" className="sr-only">
                Tambah nama penerima pembayaran baru
              </label>
              <input
                id="new-recipient-input"
                type="text"
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder="Nama penerima pembayaran..."
                className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={addingRecipient || !newRecipient.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Tambah</span>
              </button>
            </form>

            {recipientMsg && (
              <p
                role={recipientMsg.type === 'err' ? 'alert' : 'status'}
                className={`text-xs rounded-xl px-3 py-2 ${
                  recipientMsg.type === 'ok'
                    ? 'bg-[#E6F6F0] text-[#0E6245]'
                    : 'bg-[#FEF2F2] text-[#991B1B] border border-red-200'
                }`}
              >
                {recipientMsg.text}
              </p>
            )}

            {bundle.recipients.length === 0 ? (
              <div className="rounded-xl bg-[#F3F6F9] p-4 text-xs text-[#172A3A]/70">
                Belum ada nama penerima tersimpan. Nama profil notaris tetap dapat digunakan sebagai nilai bawaan di formulir dokumen.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                {bundle.recipients.map((rec) => (
                  <li
                    key={rec.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm bg-white"
                  >
                    <span className="text-[#172A3A] break-words min-w-0">{rec.name}</span>
                    <button
                      type="button"
                      disabled={deletingRecipientId === rec.id}
                      aria-label={`Hapus penerima ${rec.name}`}
                      onClick={() => handleDeleteRecipient(rec.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#991B1B] hover:bg-red-50 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REKENING PEMBAYARAN */}
      {activeTab === 'banks' && (
        <div
          id="panel-banks"
          role="tabpanel"
          aria-labelledby="tab-banks"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          {/* Add / Edit Bank Form */}
          <form
            onSubmit={handleSaveBank}
            className="lg:col-span-5 bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-4 self-start"
            noValidate
          >
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">
                {editingBankId ? 'Edit Rekening Pembayaran' : 'Tambah Rekening Pembayaran'}
              </h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Nomor rekening disimpan sebagai teks sehingga angka nol di depan tetap terjaga.
              </p>
            </div>

            {bankMsg && (
              <div
                role={bankMsg.type === 'err' ? 'alert' : 'status'}
                className={`rounded-xl px-3.5 py-2.5 text-xs ${
                  bankMsg.type === 'ok'
                    ? 'bg-[#E6F6F0] text-[#0E6245]'
                    : 'bg-[#FEF2F2] text-[#991B1B] border border-red-200'
                }`}
              >
                {bankMsg.text}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="bank-name" className="block text-sm font-medium text-[#172A3A]">
                Nama Bank <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="bank-name"
                type="text"
                value={bankForm.bankName}
                onChange={(e) => setBankForm((b) => ({ ...b, bankName: e.target.value }))}
                placeholder="Contoh: Bank Nusantara Mandiri"
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  bankFieldErrors.bankName ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {bankFieldErrors.bankName && (
                <p className="text-xs text-[#991B1B]">{bankFieldErrors.bankName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="bank-number" className="block text-sm font-medium text-[#172A3A]">
                Nomor Rekening <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="bank-number"
                type="text"
                inputMode="numeric"
                value={bankForm.accountNumber}
                onChange={(e) => setBankForm((b) => ({ ...b, accountNumber: e.target.value }))}
                placeholder="Contoh: 001234567890"
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm tabular-nums ${
                  bankFieldErrors.accountNumber ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {bankFieldErrors.accountNumber && (
                <p className="text-xs text-[#991B1B]">{bankFieldErrors.accountNumber}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="bank-holder" className="block text-sm font-medium text-[#172A3A]">
                Atas Nama <span className="text-[#991B1B]">*</span>
              </label>
              <input
                id="bank-holder"
                type="text"
                value={bankForm.accountHolder}
                onChange={(e) => setBankForm((b) => ({ ...b, accountHolder: e.target.value }))}
                placeholder="Contoh: Notaris Contoh Fiktif"
                className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
                  bankFieldErrors.accountHolder ? 'border-[#991B1B]' : 'border-slate-300'
                }`}
              />
              {bankFieldErrors.accountHolder && (
                <p className="text-xs text-[#991B1B]">{bankFieldErrors.accountHolder}</p>
              )}
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#172A3A] pt-1">
              <input
                type="checkbox"
                checked={bankForm.isDefault}
                onChange={(e) => setBankForm((b) => ({ ...b, isDefault: e.target.checked }))}
                className="w-4 h-4 rounded border-slate-300 accent-[#12695E]"
              />
              <span>Jadikan rekening bawaan (dapat lebih dari satu)</span>
            </label>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={savingBank}
                className="px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
              >
                {savingBank
                  ? 'Menyimpan...'
                  : editingBankId
                    ? 'Simpan Perubahan'
                    : 'Tambah Rekening'}
              </button>
              {editingBankId && (
                <button
                  type="button"
                  onClick={resetBankForm}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-[#172A3A] hover:bg-slate-50"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          {/* Bank Accounts List */}
          <div className="lg:col-span-7 bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#172A3A]">Daftar Rekening Tersimpan</h2>
              <p className="text-xs text-[#172A3A]/65 mt-0.5">
                Rekening berstatus bawaan akan otomatis tercentang saat membuat dokumen baru.
              </p>
            </div>

            {bundle.bankAccounts.length === 0 ? (
              <div className="rounded-xl bg-[#F3F6F9] p-6 text-center text-xs text-[#172A3A]/70">
                Belum ada rekening pembayaran. Tambahkan minimal satu rekening untuk menerbitkan Invoice.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                {bundle.bankAccounts.map((bank) => (
                  <div
                    key={bank.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      bank.isActive ? 'bg-white' : 'bg-slate-50/80 opacity-75'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#172A3A]">
                          {bank.bankName}
                        </span>
                        <span className="text-sm font-mono tabular-nums text-[#172A3A]">
                          {bank.accountNumber}
                        </span>
                      </div>
                      <p className="text-xs text-[#172A3A]/75">atas nama {bank.accountHolder}</p>
                      <p className="text-xs text-[#172A3A]/60">
                        {bank.isActive ? 'Aktif' : 'Nonaktif'}
                        {bank.isDefault && bank.isActive ? ' · Rekening Bawaan' : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {bank.isActive && (
                        <button
                          type="button"
                          disabled={updatingBankId === bank.id}
                          onClick={() =>
                            handleToggleBankField(bank, { isDefault: !bank.isDefault })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            bank.isDefault
                              ? 'border-[#12695E] bg-[#12695E]/10 text-[#12695E]'
                              : 'border-slate-300 text-[#172A3A]/75 hover:bg-slate-100'
                          }`}
                        >
                          {bank.isDefault && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                          <span>{bank.isDefault ? 'Bawaan' : 'Set Bawaan'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => startEditBank(bank)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 text-[#172A3A] hover:bg-slate-100"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={updatingBankId === bank.id}
                        onClick={() =>
                          handleToggleBankField(bank, {
                            isActive: !bank.isActive,
                            isDefault: !bank.isActive ? bank.isDefault : false,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 text-[#172A3A]/80 hover:bg-slate-100"
                      >
                        {bank.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: STEMPEL */}
      {activeTab === 'stamp' && (
        <div
          id="panel-stamp"
          role="tabpanel"
          aria-labelledby="tab-stamp"
          className="bg-white rounded-[18px] border border-slate-200/90 shadow-xs p-6 max-w-2xl space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-[#172A3A]">Stempel Bawaan Kantor</h2>
            <p className="text-xs text-[#172A3A]/65 mt-0.5">
              Unggah gambar stempel format PNG atau JPG maksimal 2 MB. Format file divalidasi langsung dari isi biner gambar di server. Proporsi asli gambar selalu dipertahankan pada PDF tanpa membuat tanda tangan otomatis.
            </p>
          </div>

          {stampMsg && (
            <div
              role={stampMsg.type === 'err' ? 'alert' : 'status'}
              className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 ${
                stampMsg.type === 'ok'
                  ? 'bg-[#E6F6F0] text-[#0E6245]'
                  : 'bg-[#FEF2F2] text-[#991B1B] border border-red-200'
              }`}
            >
              {stampMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{stampMsg.text}</span>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg"
            onChange={handleUploadStamp}
            className="hidden"
            aria-label="Pilih berkas gambar stempel PNG atau JPG"
          />

          {bundle.stamp && stampPreviewUrl ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 flex flex-col items-center justify-center gap-3">
                <img
                  src={stampPreviewUrl}
                  alt="Pratinjau stempel kantor notaris"
                  className="max-h-40 max-w-[260px] object-contain"
                />
                <p className="text-xs text-[#172A3A]/65 tabular-nums">
                  {bundle.stamp.mimeType === 'image/png' ? 'PNG' : 'JPEG'} · {bundle.stamp.width} ×{' '}
                  {bundle.stamp.height} px · {Math.max(1, Math.round(bundle.stamp.sizeBytes / 1024))} KB
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={uploadingStamp}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>{uploadingStamp ? 'Mengunggah...' : 'Ganti Stempel'}</span>
                </button>

                {confirmDeleteStamp ? (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingStamp}
                      onClick={handleDeleteStamp}
                      className="px-4 py-2.5 rounded-xl bg-[#991B1B] text-white text-sm font-medium"
                    >
                      {deletingStamp ? 'Menghapus...' : 'Ya, Hapus Stempel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteStamp(false)}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-[#172A3A]"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteStamp(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-[#991B1B] hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Hapus Stempel</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-[#F8FAFC] p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200 text-[#172A3A]/60 flex items-center justify-center mx-auto">
                <Stamp className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#172A3A]">Belum ada stempel diunggah</p>
                <p className="text-xs text-[#172A3A]/65">
                  Pilih file PNG (latar transparan disarankan) atau JPG maksimal 2 MB.
                </p>
              </div>
              <button
                type="button"
                disabled={uploadingStamp}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{uploadingStamp ? 'Mengunggah...' : 'Unggah Stempel'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: INVOICE (PENYESUAIAN TAGIHAN & TEMPLATE) */}
      {activeTab === 'invoice' && <InvoiceSettingsTab />}

      {/* TAB 5: KEUANGAN */}
      {activeTab === 'finance' && <FinancialSettingsTab />}

      {/* TAB 6: WORK MANAGEMENT */}
      {activeTab === 'work' && <WorkSettingsTab />}

      {/* TAB 7: LAPORAN BULANAN */}
      {activeTab === 'monthly-report' && <MonthlyReportSettingsTab />}

      {/* TAB 8: PERSONALISASI */}
      {activeTab === 'appearance' && <AppearanceSettingsTab onDirtyChange={setAppearanceDirty} />}
    </div>
  );
}
