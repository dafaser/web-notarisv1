import React, { useMemo, useRef, useState } from 'react';
import { Building2, ChevronDown, Plus, Search, User, X } from 'lucide-react';
import { api } from '../../lib/api';
import { normalizeWhitespaceAndCase } from '../../shared/domain';
import type { WorkClientSnapshot, WorkClientType, WorkContact } from '../../shared/types';

interface WorkClientComboboxProps {
  contacts: WorkContact[];
  selectedClientId: string;
  clientSnapshot: WorkClientSnapshot;
  error?: string;
  onSelectContact: (contact: WorkContact) => void;
  onSnapshotChange: (snapshot: WorkClientSnapshot) => void;
  onContactCreated: (contact: WorkContact) => void;
}

export function WorkClientCombobox({
  contacts,
  selectedClientId,
  clientSnapshot,
  error,
  onSelectContact,
  onSnapshotChange,
  onContactCreated,
}: WorkClientComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [newForm, setNewForm] = useState({
    clientType: 'INDIVIDUAL' as WorkClientType,
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  });

  const filteredContacts = useMemo(() => {
    const q = normalizeWhitespaceAndCase(search);
    if (!q) return contacts.slice(0, 30);
    return contacts.filter(
      (c) =>
        normalizeWhitespaceAndCase(c.name).includes(q) ||
        normalizeWhitespaceAndCase(c.contactPerson).includes(q) ||
        normalizeWhitespaceAndCase(c.phone).includes(q),
    );
  }, [contacts, search]);

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.name.trim()) {
      setSaveErr('Nama klien wajib diisi.');
      return;
    }
    setSaving(true);
    setSaveErr(null);
    try {
      const created = await api.saveWorkContact(newForm);
      onContactCreated(created);
      onSelectContact(created);
      setModalOpen(false);
      setOpen(false);
      setNewForm({
        clientType: 'INDIVIDUAL',
        name: '',
        contactPerson: '',
        phone: '',
        email: '',
        address: '',
        notes: '',
      });
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : 'Gagal menambahkan klien CRM.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={containerRef} className="space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <label htmlFor="work-client-name" className="block text-sm font-medium text-[#172A3A]">
          Klien <span className="text-[#991B1B]">*</span>
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-[#172A3A] hover:bg-slate-50"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pilih dari Daftar Klien ({contacts.length})</span>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSaveErr(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#12695E]/10 text-[#12695E] hover:bg-[#12695E]/15 text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tambah Klien Baru</span>
          </button>
        </div>
      </div>

      {open && (
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama klien, PIC, atau nomor telepon..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
            />
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white">
            {filteredContacts.length === 0 ? (
              <p className="p-3 text-xs text-slate-500 text-center">
                Tidak ada kontak klien cocok. Klik &ldquo;Tambah Klien Baru&rdquo; untuk membuat.
              </p>
            ) : (
              filteredContacts.map((c) => {
                const selected = c.id === selectedClientId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectContact(c);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-start justify-between gap-2 text-xs hover:bg-slate-50 ${
                      selected ? 'bg-[#12695E]/8' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {c.clientType === 'COMPANY' ? (
                        <Building2 className="w-4 h-4 text-[#12695E] shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <User className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-[#172A3A] truncate">{c.name}</p>
                        <p className="text-[11px] text-[#172A3A]/65 truncate">
                          {[c.contactPerson, c.phone, c.email].filter(Boolean).join(' · ') || 'Tanpa rincian kontak'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                      {c.clientType === 'COMPANY' ? 'Badan Usaha' : 'Perorangan'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Editable Snapshot Inputs for this Work */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2 space-y-1">
          <input
            id="work-client-name"
            type="text"
            value={clientSnapshot.name}
            onChange={(e) => onSnapshotChange({ ...clientSnapshot, name: e.target.value })}
            placeholder="Nama lengkap klien atau badan usaha (PT/CV/Yayasan)..."
            className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm ${
              error ? 'border-[#991B1B]' : 'border-slate-300'
            }`}
          />
          {error && <p className="text-xs text-[#991B1B]">{error}</p>}
        </div>

        <select
          aria-label="Jenis klien"
          value={clientSnapshot.clientType}
          onChange={(e) =>
            onSnapshotChange({ ...clientSnapshot, clientType: e.target.value as WorkClientType })
          }
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="INDIVIDUAL">Perorangan</option>
          <option value="COMPANY">Badan Usaha / Perusahaan</option>
        </select>

        <input
          type="text"
          aria-label="Nama PIC atau Penanggung Jawab Klien"
          value={clientSnapshot.contactPerson}
          onChange={(e) => onSnapshotChange({ ...clientSnapshot, contactPerson: e.target.value })}
          placeholder="Nama PIC Klien (jika perusahaan)..."
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
        />

        <input
          type="text"
          aria-label="Telepon atau WhatsApp Klien"
          value={clientSnapshot.phone}
          onChange={(e) => onSnapshotChange({ ...clientSnapshot, phone: e.target.value })}
          placeholder="No. Telepon / WhatsApp..."
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
        />

        <input
          type="email"
          aria-label="Email Klien"
          value={clientSnapshot.email}
          onChange={(e) => onSnapshotChange({ ...clientSnapshot, email: e.target.value })}
          placeholder="Email klien (opsional)..."
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
        />

        <input
          type="text"
          aria-label="Alamat Klien"
          value={clientSnapshot.address}
          onChange={(e) => onSnapshotChange({ ...clientSnapshot, address: e.target.value })}
          placeholder="Alamat klien (opsional)..."
          className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
        />
      </div>

      {/* Add CRM Client Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-crm-client-title"
          className="fixed inset-0 z-50 bg-[#172A3A]/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-[20px] border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 id="add-crm-client-title" className="text-base font-semibold text-[#172A3A]">
                Tambah Klien CRM Baru
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateContact} className="p-5 space-y-3.5">
              {saveErr && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#991B1B]">
                  {saveErr}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium text-[#172A3A] space-y-1">
                  <span>Jenis Klien</span>
                  <select
                    value={newForm.clientType}
                    onChange={(e) =>
                      setNewForm((f) => ({ ...f, clientType: e.target.value as WorkClientType }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="INDIVIDUAL">Perorangan</option>
                    <option value="COMPANY">Badan Usaha</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-[#172A3A] space-y-1">
                  <span>Nama Klien *</span>
                  <input
                    type="text"
                    required
                    value={newForm.name}
                    onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Contoh: PT Maju Jaya Sentosa"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-medium text-[#172A3A] space-y-1">
                  <span>PIC / Contact Person</span>
                  <input
                    type="text"
                    value={newForm.contactPerson}
                    onChange={(e) => setNewForm((f) => ({ ...f, contactPerson: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs font-medium text-[#172A3A] space-y-1">
                  <span>Telepon / WhatsApp</span>
                  <input
                    type="text"
                    value={newForm.phone}
                    onChange={(e) => setNewForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-[#172A3A] space-y-1">
                <span>Email</span>
                <input
                  type="email"
                  value={newForm.email}
                  onChange={(e) => setNewForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs font-medium text-[#172A3A] space-y-1">
                <span>Alamat</span>
                <input
                  type="text"
                  value={newForm.address}
                  onChange={(e) => setNewForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs font-medium text-[#172A3A] space-y-1">
                <span>Catatan Internal Klien</span>
                <textarea
                  rows={2}
                  value={newForm.notes}
                  onChange={(e) => setNewForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-[#172A3A]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-sm font-medium disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Klien'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
