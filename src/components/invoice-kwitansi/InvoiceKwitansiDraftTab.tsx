import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Eye,
  FileCheck2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  formatIndonesianShortDate,
  formatRupiah,
} from '../../shared/domain';
import {
  filterAndSortDocuments,
  type InvoiceKwitansiPresetFilter,
} from '../../shared/invoiceKwitansiDomain';
import type { DocumentType, NotaryDocument } from '../../shared/types';

interface InvoiceKwitansiDraftTabProps {
  documents: NotaryDocument[];
  loading: boolean;
  presetFilter?: InvoiceKwitansiPresetFilter;
  duplicatingId: string | null;
  onContinueDraft: (doc: NotaryDocument) => void;
  onPreviewDocument: (doc: NotaryDocument) => void;
  onDuplicateDocument: (doc: NotaryDocument) => void;
  onRequestDelete: (doc: NotaryDocument) => void;
  onCreateNew: (docType: DocumentType) => void;
}

function formatUpdatedAt(iso: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

export function InvoiceKwitansiDraftTab({
  documents,
  loading,
  presetFilter,
  duplicatingId,
  onContinueDraft,
  onPreviewDocument,
  onDuplicateDocument,
  onRequestDelete,
  onCreateNew,
}: InvoiceKwitansiDraftTabProps) {
  const [typeFilter, setTypeFilter] = useState<'ALL' | DocumentType>('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!presetFilter?.nonce) return;
    if (presetFilter.docType) {
      setTypeFilter(presetFilter.docType);
    }
  }, [presetFilter?.nonce, presetFilter?.docType]);

  const allDrafts = useMemo(
    () => documents.filter((d) => d.status === 'DRAFT'),
    [documents],
  );
  const draftInvoiceCount = useMemo(
    () => allDrafts.filter((d) => d.type === 'INVOICE').length,
    [allDrafts],
  );
  const draftKwitansiCount = useMemo(
    () => allDrafts.filter((d) => d.type === 'KWITANSI').length,
    [allDrafts],
  );

  const visibleDrafts = useMemo(
    () =>
      filterAndSortDocuments(allDrafts, {
        docType: typeFilter,
        status: 'DRAFT',
        search,
        sortKey: 'updated_desc',
      }),
    [allDrafts, typeFilter, search],
  );

  return (
    <div className="space-y-4">
      {/* Compact Draft Summary Strip */}
      <section className="grid grid-cols-3 gap-3" aria-label="Ringkasan draft">
        {[
          { label: 'Total Draft', count: allDrafts.length, filter: 'ALL' as const },
          { label: 'Draft Invoice', count: draftInvoiceCount, filter: 'INVOICE' as const },
          { label: 'Draft Kwitansi', count: draftKwitansiCount, filter: 'KWITANSI' as const },
        ].map((item) => {
          const active = typeFilter === item.filter;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setTypeFilter(item.filter)}
              className="p-4 border text-left transition-colors"
              style={{
                backgroundColor: active ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                borderRadius: 'var(--radius-card)',
              }}
            >
              <p
                className="text-xs font-medium"
                style={{
                  color: active ? 'var(--color-primary-text)' : 'var(--color-text-secondary)',
                }}
              >
                {item.label}
              </p>
              <p
                className="mt-1.5 text-2xl font-semibold tabular-nums"
                style={{ color: 'var(--color-text-primary)' }}
              >
                {loading ? '—' : item.count}
              </p>
            </button>
          );
        })}
      </section>

      {/* Filter & Search Bar */}
      <section
        className="p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <div
          className="inline-flex p-1 border self-start"
          style={{
            backgroundColor: 'var(--color-surface-elevated)',
            borderColor: 'var(--color-border)',
            borderRadius: 'var(--radius-button)',
          }}
        >
          {(
            [
              { id: 'ALL', label: 'Semua Draft' },
              { id: 'INVOICE', label: 'Invoice' },
              { id: 'KWITANSI', label: 'Kwitansi' },
            ] as const
          ).map((seg) => {
            const active = typeFilter === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => setTypeFilter(seg.id)}
                className="px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--color-surface)' : 'transparent',
                  color: active ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
                  borderRadius: 'calc(var(--radius-button) - 2px)',
                }}
              >
                {seg.label}
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--color-text-muted)' }}
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor, klien, atau perihal draft..."
            className="w-full h-10 pl-9 pr-3 text-xs border focus:outline-none"
            style={{
              backgroundColor: 'var(--color-background)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-primary)',
              borderRadius: 'var(--radius-button)',
            }}
          />
        </div>
      </section>

      {/* Draft List */}
      <section
        className="border overflow-hidden"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-14 rounded-xl"
                style={{ backgroundColor: 'var(--color-surface-elevated)' }}
              />
            ))}
          </div>
        ) : visibleDrafts.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
              {search.trim() || typeFilter !== 'ALL'
                ? 'Tidak ada draft yang cocok dengan filter.'
                : 'Belum ada draft tersimpan.'}
            </p>
            <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--color-text-muted)' }}>
              Dokumen yang Anda simpan sementara akan muncul di sini sehingga bisa dilanjutkan kapan saja tanpa membuat duplikat.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onCreateNew('INVOICE')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-foreground)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Buat Invoice</span>
              </button>
              <button
                type="button"
                onClick={() => onCreateNew('KWITANSI')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border"
                style={{
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text-primary)',
                  borderRadius: 'var(--radius-button)',
                }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Buat Kwitansi</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--color-divider)' }}>
            {visibleDrafts.map((doc) => (
              <div
                key={doc.id}
                className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <button
                      type="button"
                      onClick={() => onContinueDraft(doc)}
                      className="text-sm font-semibold hover:underline text-left truncate max-w-full"
                      style={{ color: 'var(--color-text-primary)' }}
                    >
                      {doc.letterNumber || '(Draft belum bernomor)'}
                    </button>
                    <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      · {doc.type === 'INVOICE' ? 'Invoice' : 'Kwitansi'} · Versi {doc.version}
                    </span>
                  </div>

                  <p className="text-xs truncate" style={{ color: 'var(--color-text-secondary)' }}>
                    {doc.clientName || 'Klien belum diisi'} · {doc.subject || 'Perihal belum diisi'}
                  </p>

                  <p
                    className="text-[11px] tabular-nums"
                    style={{ color: 'var(--color-text-muted)' }}
                  >
                    Tanggal dokumen: {formatIndonesianShortDate(doc.documentDate)} · Diperbarui:{' '}
                    {formatUpdatedAt(doc.updatedAt)} · Total:{' '}
                    <strong style={{ color: 'var(--color-text-primary)' }}>
                      {formatRupiah(doc.totalAmount)}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onContinueDraft(doc)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap min-h-[40px]"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-primary-foreground)',
                      borderRadius: 'var(--radius-button)',
                    }}
                  >
                    <span>Lanjutkan</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onPreviewDocument(doc)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border whitespace-nowrap min-h-[40px]"
                    style={{
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-text-primary)',
                      borderRadius: 'var(--radius-button)',
                    }}
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Preview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onContinueDraft(doc)}
                    title="Buka editor untuk finalisasi"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border whitespace-nowrap min-h-[40px]"
                    style={{
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-primary-text)',
                      borderRadius: 'var(--radius-button)',
                    }}
                  >
                    <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Finalisasi</span>
                  </button>

                  <button
                    type="button"
                    disabled={duplicatingId === doc.id}
                    onClick={() => onDuplicateDocument(doc)}
                    title="Duplikasi sebagai draft baru"
                    aria-label={`Duplikasi draft ${doc.letterNumber || doc.clientName}`}
                    className="p-2 border disabled:opacity-50 min-h-[40px] min-w-[40px] flex items-center justify-center"
                    style={{
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-text-secondary)',
                      borderRadius: 'var(--radius-button)',
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onRequestDelete(doc)}
                    title="Hapus draft"
                    aria-label={`Hapus draft ${doc.letterNumber || doc.clientName}`}
                    className="p-2 border min-h-[40px] min-w-[40px] flex items-center justify-center"
                    style={{
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-danger, #DC2626)',
                      borderRadius: 'var(--radius-button)',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
