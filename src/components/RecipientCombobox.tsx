import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, UserCheck } from 'lucide-react';
import { normalizeWhitespaceAndCase } from '../shared/domain';
import type { Recipient } from '../shared/types';

interface RecipientComboboxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  recipients: Recipient[];
  profileFullName: string;
  onAddRecipient: (name: string) => Promise<void>;
  error?: string;
  disabled?: boolean;
}

export function RecipientCombobox({
  label,
  value,
  onChange,
  recipients,
  profileFullName,
  onAddRecipient,
  error,
  disabled = false,
}: RecipientComboboxProps) {
  const inputId = useId();
  const listboxId = useId();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [savingNew, setSavingNew] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccess, setAddSuccess] = useState<string | null>(null);

  const normalizedQuery = normalizeWhitespaceAndCase(value);

  const filteredRecipients = useMemo(() => {
    if (!normalizedQuery) return recipients;
    return recipients.filter((r) => r.normalizedName.includes(normalizedQuery));
  }, [recipients, normalizedQuery]);

  const exactExists = useMemo(() => {
    if (!normalizedQuery) return true;
    return recipients.some((r) => r.normalizedName === normalizedQuery);
  }, [recipients, normalizedQuery]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelect = (name: string) => {
    onChange(name);
    setOpen(false);
    setActiveIndex(-1);
    setAddError(null);
  };

  const handleSaveNew = async () => {
    const trimmed = value.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;
    setSavingNew(true);
    setAddError(null);
    setAddSuccess(null);
    try {
      await onAddRecipient(trimmed);
      onChange(trimmed);
      setAddSuccess(`"${trimmed}" disimpan ke daftar penerima.`);
      setOpen(false);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Gagal menyimpan nama penerima.');
    } finally {
      setSavingNew(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(filteredRecipients.length > 0 ? 0 : -1);
      } else if (filteredRecipients.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredRecipients.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && filteredRecipients.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? filteredRecipients.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && open && activeIndex >= 0 && filteredRecipients[activeIndex]) {
      e.preventDefault();
      handleSelect(filteredRecipients[activeIndex].name);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div ref={wrapperRef} className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-sm font-medium text-[#172A3A]">
          {label} <span className="text-[#991B1B]">*</span>
        </label>
        {profileFullName.trim() && !disabled && (
          <button
            type="button"
            onClick={() => handleSelect(profileFullName.trim())}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#12695E] hover:text-[#0E544B] transition-colors"
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Gunakan Nama Profil</span>
          </button>
        )}
      </div>

      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 && filteredRecipients[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          disabled={disabled}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
            setAddError(null);
            setAddSuccess(null);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Cari penerima tersimpan atau ketik nama baru..."
          className={`w-full rounded-xl border bg-white px-3.5 py-2.5 pr-10 text-sm text-[#172A3A] placeholder:text-slate-400 transition-colors disabled:bg-slate-50 disabled:text-slate-500 ${
            error ? 'border-[#991B1B]' : 'border-slate-300 focus:border-[#12695E]'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Tampilkan daftar penerima tersimpan"
          onClick={() => setOpen((prev) => !prev)}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-[#172A3A] rounded-lg"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {open && !disabled && (
          <div
            id={listboxId}
            role="listbox"
            className="absolute z-30 mt-1.5 w-full rounded-xl border border-slate-200 bg-white shadow-lg max-h-60 overflow-y-auto py-1"
          >
            {filteredRecipients.length > 0 ? (
              filteredRecipients.map((recipient, idx) => {
                const isSelected = recipient.normalizedName === normalizedQuery;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={recipient.id}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(recipient.name);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-sm flex items-center justify-between transition-colors ${
                      isActive
                        ? 'bg-[#12695E]/12 text-[#12695E]'
                        : isSelected
                          ? 'bg-slate-50 text-[#172A3A] font-medium'
                          : 'text-[#172A3A] hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{recipient.name}</span>
                    {isSelected && <span className="text-xs text-[#12695E] ml-2 shrink-0">Terpilih</span>}
                  </button>
                );
              })
            ) : (
              <div className="px-3.5 py-2.5 text-xs text-[#172A3A]/60">
                Tidak ada penerima yang cocok di daftar tersimpan.
              </div>
            )}

            {value.trim() && !exactExists && (
              <div className="border-t border-slate-100 mt-1 pt-1 px-2 pb-1">
                <button
                  type="button"
                  disabled={savingNew}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSaveNew();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-[#12695E] hover:bg-[#12695E]/10 transition-colors disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {savingNew
                      ? 'Menyimpan penerima...'
                      : `Simpan "${value.trim()}" ke daftar penerima`}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {value.trim() && !exactExists && !disabled && !open && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-xs text-[#172A3A]/65">
            Belum ada di daftar penerima tersimpan.
          </span>
          <button
            type="button"
            disabled={savingNew}
            onClick={handleSaveNew}
            className="text-xs font-medium text-[#12695E] hover:text-[#0E544B] whitespace-nowrap"
          >
            {savingNew ? 'Menyimpan...' : '+ Simpan ke Daftar'}
          </button>
        </div>
      )}

      {addSuccess && <p className="text-xs text-[#0E6245]">{addSuccess}</p>}
      {addError && <p className="text-xs text-[#991B1B]">{addError}</p>}
      {error && <p className="text-xs text-[#991B1B]">{error}</p>}
    </div>
  );
}
