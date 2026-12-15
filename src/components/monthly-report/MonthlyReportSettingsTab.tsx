import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Hash,
  Maximize2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { generateMonthlyReportPdfBytes } from '../../lib/monthlyReportPdfGenerator';
import type { MonthlyReportBundle } from '../../lib/monthlyReportStore';
import { getJakartaTodayIso } from '../../shared/domain';
import {
  createDefaultMonthlyReportTemplate,
  formatReportNumberPattern,
  MONTHLY_ACTIVITY_CATEGORIES,
  TEMPLATE_SAMPLE_PREVIEW_COUNTS,
  TEMPLATE_VARIABLE_DEFINITIONS,
  ZERO_VALUE_FORMAT_OPTIONS,
} from '../../shared/monthlyReportDomain';
import type {
  ActivityDateDefaultMode,
  MonthlyReportEntryMode,
  MonthlyReportRecipient,
  MonthlyReportSettings,
  MonthlyReportSourceMode,
  MonthlyReportTemplate,
  ZeroValueFormatPreset,
} from '../../shared/monthlyReportTypes';
import { PdfCanvasPreview } from '../PdfCanvasPreview';

type SubTab = 'general' | 'recipients' | 'designer' | 'numbering_stamp' | 'reminders';

export function MonthlyReportSettingsTab() {
  const [bundle, setBundle] = useState<MonthlyReportBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<SubTab>('designer');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Settings form
  const [settingsForm, setSettingsForm] = useState<MonthlyReportSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Recipient form
  const [editingRecId, setEditingRecId] = useState<string | null>(null);
  const [recForm, setRecForm] = useState({
    recipientName: '',
    position: 'Ketua',
    institution: 'Majelis Pengawas Daerah Notaris',
    region: '',
    address: '',
    city: '',
    province: '',
    postalCode: '',
    notes: '',
    isActive: true,
    isDefault: false,
  });
  const [savingRec, setSavingRec] = useState(false);

  // Template Designer state
  const [editingTemplate, setEditingTemplate] = useState<MonthlyReportTemplate | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [designerPreviewBytes, setDesignerPreviewBytes] = useState<Uint8Array | null>(null);
  const [designerPreviewLoading, setDesignerPreviewLoading] = useState(false);
  const [fullscreenPreview, setFullscreenPreview] = useState(false);
  const [varTarget, setVarTarget] = useState<'opening' | 'closing' | null>(null);

  // Stamp upload
  const [officeStampBin, setOfficeStampBin] = useState<{
    bytes: Uint8Array;
    dimensions: { width: number; height: number };
  } | null>(null);
  const [customStampBin, setCustomStampBin] = useState<{
    bytes: Uint8Array;
    dimensions: { width: number; height: number };
    previewUrl: string;
  } | null>(null);
  const [uploadingCustomStamp, setUploadingCustomStamp] = useState(false);
  const stampFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [b, office, custom] = await Promise.all([
        api.getMonthlyReportBundle(),
        api.fetchOfficeStampBinary().catch(() => null),
        api.fetchCustomMonthlyReportStampBytes().catch(() => null),
      ]);
      setBundle(b);
      setSettingsForm(b.settings);
      setEditingTemplate((prev) => {
        if (prev) {
          const updated = b.templates.find((t) => t.id === prev.id);
          if (updated) return updated;
        }
        return b.templates.find((t) => t.isDefault) || b.templates[0] || createDefaultMonthlyReportTemplate(b.profile);
      });
      if (office) setOfficeStampBin({ bytes: office.bytes, dimensions: office.dimensions });
      if (custom) {
        const url = URL.createObjectURL(
          new Blob([custom.bytes as BlobPart], { type: custom.mimeType }),
        );
        setCustomStampBin((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return { bytes: custom.bytes, dimensions: custom.dimensions, previewUrl: url };
        });
      } else {
        setCustomStampBin((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return null;
        });
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat pengaturan Laporan Bulanan.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Live A4 Preview for Template Designer (using TEMPLATE_SAMPLE_PREVIEW_COUNTS 52/0/0/0 strictly for preview!)
  useEffect(() => {
    if (subTab !== 'designer' || !editingTemplate || !bundle) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      if (!active) return;
      setDesignerPreviewLoading(true);
      try {
        const activeStamp =
          editingTemplate.stampConfig.mode === 'EXISTING_OFFICE_STAMP'
            ? officeStampBin
            : editingTemplate.stampConfig.mode === 'CUSTOM_REPORT_STAMP'
              ? customStampBin
              : null;

        const defaultRec =
          bundle.recipients.find((r) => r.id === editingTemplate.defaultRecipientId) ||
          bundle.recipients.find((r) => r.isDefault) ||
          bundle.recipients[0];

        const bytes = await generateMonthlyReportPdfBytes({
          profile: bundle.profile,
          letterhead: editingTemplate.letterheadConfig,
          reportNumber: formatReportNumberPattern({
            pattern: editingTemplate.numberingConfig.pattern,
            sequence: 10,
            month: 10,
            year: new Date().getFullYear(),
            officeCode: editingTemplate.numberingConfig.officeCode,
            padding: editingTemplate.numberingConfig.sequencePadding,
          }),
          reportMonth: 10,
          reportYear: new Date().getFullYear(),
          reportDate: getJakartaTodayIso(),
          city: bundle.profile.city || 'Jakarta',
          attachmentCount: 1,
          attachmentLabel: editingTemplate.defaultAttachmentLabel || '1 (satu) berkas',
          subjectLine1: editingTemplate.subjectLine1,
          subjectLine2: editingTemplate.subjectLine2,
          recipient: defaultRec
            ? {
                recipientName: defaultRec.recipientName,
                position: defaultRec.position,
                institution: defaultRec.institution,
                region: defaultRec.region,
                address: defaultRec.address,
                city: defaultRec.city,
                province: defaultRec.province,
                postalCode: defaultRec.postalCode,
              }
            : {
                recipientName: 'Ketua Majelis Pengawas Daerah Notaris',
                position: 'Ketua',
                institution: 'Majelis Pengawas Daerah Notaris',
                region: bundle.profile.city || 'Kota/Kabupaten Anda',
                address: 'Alamat Kantor MPD Tujuan (diatur di menu Penerima Laporan)',
                city: bundle.profile.city || '',
                province: '',
                postalCode: '',
              },
          openingSalutation: editingTemplate.openingSalutation,
          openingParagraph: editingTemplate.openingParagraph,
          counts: TEMPLATE_SAMPLE_PREVIEW_COUNTS,
          categoryLabels: editingTemplate.categoryLabels,
          categoryUnits: editingTemplate.categoryUnits,
          categoryOrder: editingTemplate.categoryOrder,
          showTotalRow: editingTemplate.showTotalRow,
          totalRowLabel: editingTemplate.totalRowLabel,
          useAutoTerbilang: editingTemplate.useAutoTerbilang,
          manualTerbilangOverrides: {},
          zeroValueFormat: editingTemplate.zeroValueFormat,
          customZeroValueText: editingTemplate.customZeroValueText,
          closingParagraph: editingTemplate.closingParagraph,
          signatureConfig: editingTemplate.signatureConfig,
          stampConfig: editingTemplate.stampConfig,
          footerConfig: editingTemplate.footerConfig,
          pageLayout: editingTemplate.pageLayout,
          stampBytes: activeStamp?.bytes || null,
          stampDimensions: activeStamp?.dimensions || null,
        });
        if (active) setDesignerPreviewBytes(bytes);
      } catch {
        // Keep previous preview on transient error
      } finally {
        if (active) setDesignerPreviewLoading(false);
      }
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [subTab, editingTemplate, bundle, officeStampBin, customStampBin]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm || savingSettings) return;
    setSavingSettings(true);
    setNotice(null);
    try {
      const { updatedAt: _u, ...payload } = settingsForm;
      const saved = await api.saveMonthlyReportSettings(payload);
      setSettingsForm(saved);
      setNotice({ type: 'ok', text: 'Pengaturan Laporan Bulanan berhasil disimpan.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recForm.recipientName.trim() || savingRec) return;
    setSavingRec(true);
    setNotice(null);
    try {
      await api.saveMonthlyReportRecipient({
        id: editingRecId || undefined,
        ...recForm,
      });
      setEditingRecId(null);
      setRecForm({
        recipientName: '',
        position: 'Ketua',
        institution: 'Majelis Pengawas Daerah Notaris',
        region: '',
        address: '',
        city: '',
        province: '',
        postalCode: '',
        notes: '',
        isActive: true,
        isDefault: false,
      });
      await loadAll();
      setNotice({ type: 'ok', text: 'Data penerima MPD berhasil disimpan.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan penerima MPD.',
      });
    } finally {
      setSavingRec(false);
    }
  };

  const handleSaveTemplate = async (asNew = false) => {
    if (!editingTemplate || savingTemplate) return;
    setSavingTemplate(true);
    setNotice(null);
    try {
      const saved = await api.saveMonthlyReportTemplate({
        ...editingTemplate,
        isNew: asNew,
        name: asNew ? `${editingTemplate.name} (Salinan)` : editingTemplate.name,
        isDefault: asNew ? false : editingTemplate.isDefault,
      });
      await loadAll();
      setEditingTemplate(saved);
      setNotice({
        type: 'ok',
        text: `Template "${saved.name}" (v${saved.version}) berhasil disimpan.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan template.',
      });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleUploadCustomStamp = async (file: File) => {
    if (uploadingCustomStamp) return;
    setUploadingCustomStamp(true);
    setNotice(null);
    try {
      await api.uploadCustomMonthlyReportStamp(file);
      await loadAll();
      setNotice({
        type: 'ok',
        text: 'Stempel khusus Laporan Bulanan berhasil diunggah (tidak mengubah stempel kantor utama).',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah stempel khusus.',
      });
    } finally {
      setUploadingCustomStamp(false);
    }
  };

  const sampleNumberPreview = useMemo(() => {
    if (!settingsForm) return '';
    return formatReportNumberPattern({
      pattern: settingsForm.numberingPreferences.pattern,
      sequence: 10,
      month: 10,
      year: new Date().getFullYear(),
      officeCode: settingsForm.numberingPreferences.officeCode,
      padding: settingsForm.numberingPreferences.sequencePadding,
    });
  }, [settingsForm]);

  if (loading || !bundle || !settingsForm) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        Memuat pengaturan Laporan Bulanan Notaris...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white rounded-2xl border border-slate-200 p-1.5">
        {(
          [
            { id: 'designer', label: 'Template & Kop Surat', icon: FileText },
            { id: 'recipients', label: `Penerima MPD (${bundle.recipients.length})`, icon: Users },
            { id: 'general', label: 'Pengaturan Umum', icon: Settings },
            { id: 'numbering_stamp', label: 'Nomor, Nihil & Stempel', icon: Hash },
            { id: 'reminders', label: 'Pengingat Laporan', icon: Bell },
          ] as Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                subTab === t.id
                  ? 'bg-[#12695E] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#E6F6F0] text-[#0E6245]'
              : 'bg-red-50 border border-red-200 text-red-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUBTAB: TEMPLATE & KOP SURAT DESIGNER                              */}
      {/* ================================================================= */}
      {subTab === 'designer' && editingTemplate && (
        <div className="space-y-4">
          {/* Template Selector Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={editingTemplate.id}
                onChange={(e) => {
                  const found = bundle.templates.find((t) => t.id === e.target.value);
                  if (found) setEditingTemplate(found);
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172A3A]"
              >
                {bundle.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.isDefault ? '(Default)' : ''} — v{t.version}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const fresh = createDefaultMonthlyReportTemplate(bundle.profile);
                  setEditingTemplate({
                    ...fresh,
                    id: '',
                    name: `Template Laporan Bulanan ${bundle.templates.length + 1}`,
                    isDefault: false,
                  });
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5 text-[#12695E]" />
                <span>Template Baru</span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveTemplate(true)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Duplikasi</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const std = createDefaultMonthlyReportTemplate(bundle.profile);
                  setEditingTemplate({
                    ...std,
                    id: editingTemplate.id,
                    name: editingTemplate.name,
                    isDefault: editingTemplate.isDefault,
                  });
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Standar</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {bundle.templates.length > 1 && editingTemplate.id && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteMonthlyReportTemplate(editingTemplate.id);
                    await loadAll();
                    setNotice({ type: 'ok', text: 'Template dihapus.' });
                  }}
                  className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50"
                  title="Hapus Template"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => handleSaveTemplate(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] hover:bg-[#0E544B] text-white text-xs font-semibold disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingTemplate ? 'Menyimpan...' : 'Simpan Template'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Designer Controls Left */}
            <div className="lg:col-span-6 space-y-4">
              {/* Identitas Template */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
                <h3 className="text-sm font-bold text-[#172A3A]">Identitas & Kop Surat</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Nama Template</label>
                    <input
                      type="text"
                      value={editingTemplate.name}
                      onChange={(e) =>
                        setEditingTemplate((t) => (t ? { ...t, name: e.target.value } : t))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div className="flex items-end gap-4 pb-1.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingTemplate.isDefault}
                        onChange={(e) =>
                          setEditingTemplate((t) =>
                            t ? { ...t, isDefault: e.target.checked } : t,
                          )
                        }
                        className="rounded border-slate-300 text-[#12695E]"
                      />
                      <span>Jadikan Default</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingTemplate.isActive}
                        onChange={(e) =>
                          setEditingTemplate((t) =>
                            t ? { ...t, isActive: e.target.checked } : t,
                          )
                        }
                        className="rounded border-slate-300 text-[#12695E]"
                      />
                      <span>Aktif</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Sumber Kop Surat</label>
                    <select
                      value={editingTemplate.letterheadConfig.source}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                letterheadConfig: {
                                  ...t.letterheadConfig,
                                  source: e.target.value as 'EXISTING_PROFILE' | 'CUSTOM',
                                },
                              }
                            : t,
                        )
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
                    >
                      <option value="EXISTING_PROFILE">Profil Notaris Utama</option>
                      <option value="CUSTOM">Kop Khusus Laporan</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Perataan Kop</label>
                    <select
                      value={editingTemplate.letterheadConfig.alignment}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                letterheadConfig: {
                                  ...t.letterheadConfig,
                                  alignment: e.target.value as 'center' | 'left',
                                },
                              }
                            : t,
                        )
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
                    >
                      <option value="center">Tengah (Standar)</option>
                      <option value="left">Rata Kiri</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Garis Pemisah</label>
                    <select
                      value={
                        editingTemplate.letterheadConfig.showDivider
                          ? editingTemplate.letterheadConfig.dividerStyle
                          : 'none'
                      }
                      onChange={(e) => {
                        const val = e.target.value as 'single' | 'double' | 'none';
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                letterheadConfig: {
                                  ...t.letterheadConfig,
                                  showDivider: val !== 'none',
                                  dividerStyle: val === 'none' ? t.letterheadConfig.dividerStyle : val,
                                },
                              }
                            : t,
                        );
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
                    >
                      <option value="double">Garis Ganda Resmi</option>
                      <option value="single">Garis Tunggal</option>
                      <option value="none">Tanpa Garis</option>
                    </select>
                  </div>
                </div>

                {editingTemplate.letterheadConfig.source === 'CUSTOM' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    <input
                      type="text"
                      value={editingTemplate.letterheadConfig.notaryName}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                letterheadConfig: {
                                  ...t.letterheadConfig,
                                  notaryName: e.target.value,
                                },
                              }
                            : t,
                        )
                      }
                      placeholder="Nama Notaris & Gelar"
                      className="rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                    <input
                      type="text"
                      value={editingTemplate.letterheadConfig.notaryTitle}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                letterheadConfig: {
                                  ...t.letterheadConfig,
                                  notaryTitle: e.target.value,
                                },
                              }
                            : t,
                        )
                      }
                      placeholder="Jabatan & Wilayah Kerja"
                      className="rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                    <input
                      type="text"
                      value={editingTemplate.letterheadConfig.decreeNumber}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                letterheadConfig: {
                                  ...t.letterheadConfig,
                                  decreeNumber: e.target.value,
                                },
                              }
                            : t,
                        )
                      }
                      placeholder="Nomor SK Menteri"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={editingTemplate.letterheadConfig.officeAddress}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                letterheadConfig: {
                                  ...t.letterheadConfig,
                                  officeAddress: e.target.value,
                                },
                              }
                            : t,
                        )
                      }
                      placeholder="Alamat Kantor"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 sm:col-span-2"
                    />
                  </div>
                )}
              </div>

              {/* Redaksi Surat */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
                <h3 className="text-sm font-bold text-[#172A3A]">Redaksi & Isi Surat</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Perihal Baris 1</label>
                    <input
                      type="text"
                      value={editingTemplate.subjectLine1}
                      onChange={(e) =>
                        setEditingTemplate((t) => (t ? { ...t, subjectLine1: e.target.value } : t))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Perihal Baris 2</label>
                    <input
                      type="text"
                      value={editingTemplate.subjectLine2}
                      onChange={(e) =>
                        setEditingTemplate((t) => (t ? { ...t, subjectLine2: e.target.value } : t))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-slate-700">Paragraf Pembuka</label>
                    <button
                      type="button"
                      onClick={() => setVarTarget((v) => (v === 'opening' ? null : 'opening'))}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#12695E] hover:underline"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>+ Sisipkan Variabel</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={editingTemplate.openingParagraph}
                    onChange={(e) =>
                      setEditingTemplate((t) =>
                        t ? { ...t, openingParagraph: e.target.value } : t,
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-slate-700">Paragraf Penutup</label>
                    <button
                      type="button"
                      onClick={() => setVarTarget((v) => (v === 'closing' ? null : 'closing'))}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#12695E] hover:underline"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>+ Sisipkan Variabel</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={editingTemplate.closingParagraph}
                    onChange={(e) =>
                      setEditingTemplate((t) =>
                        t ? { ...t, closingParagraph: e.target.value } : t,
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5"
                  />
                </div>

                {varTarget && (
                  <div className="rounded-xl border border-[#12695E]/30 bg-[#E9F5F3]/50 p-2.5 flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {TEMPLATE_VARIABLE_DEFINITIONS.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => {
                          setEditingTemplate((t) => {
                            if (!t) return t;
                            if (varTarget === 'opening') {
                              return { ...t, openingParagraph: `${t.openingParagraph} ${v.token}` };
                            }
                            return { ...t, closingParagraph: `${t.closingParagraph} ${v.token}` };
                          });
                          setVarTarget(null);
                        }}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]"
                      >
                        {v.token}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Tata Letak & Tipografi A4 + Footer */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
                <h3 className="text-sm font-bold text-[#172A3A]">Tipografi, Margin A4 & Footer</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Font Surat</label>
                    <select
                      value={editingTemplate.pageLayout.fontFamily}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                pageLayout: {
                                  ...t.pageLayout,
                                  fontFamily: e.target.value as 'TimesRoman' | 'Helvetica',
                                },
                              }
                            : t,
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="TimesRoman">Times Roman (Formal)</option>
                      <option value="Helvetica">Helvetica / Sans</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Ukuran Font: {editingTemplate.pageLayout.bodyFontSize} pt
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={13}
                      step={0.5}
                      value={editingTemplate.pageLayout.bodyFontSize}
                      onChange={(e) => {
                        const sz = Number(e.target.value);
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                pageLayout: {
                                  ...t.pageLayout,
                                  bodyFontSize: sz,
                                  listFontSize: sz,
                                },
                              }
                            : t,
                        );
                      }}
                      className="w-full accent-[#12695E]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Spasi Baris: {editingTemplate.pageLayout.lineHeight}
                    </label>
                    <input
                      type="range"
                      min={1.15}
                      max={1.7}
                      step={0.05}
                      value={editingTemplate.pageLayout.lineHeight}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                pageLayout: {
                                  ...t.pageLayout,
                                  lineHeight: Number(e.target.value),
                                },
                              }
                            : t,
                        )
                      }
                      className="w-full accent-[#12695E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      ['marginTop', 'Atas (pt)'],
                      ['marginBottom', 'Bawah (pt)'],
                      ['marginLeft', 'Kiri (pt)'],
                      ['marginRight', 'Kanan (pt)'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] text-slate-600 mb-1">{label}</label>
                      <input
                        type="number"
                        min={36}
                        max={84}
                        value={editingTemplate.pageLayout[field]}
                        onChange={(e) =>
                          setEditingTemplate((t) =>
                            t
                              ? {
                                  ...t,
                                  pageLayout: {
                                    ...t.pageLayout,
                                    [field]: Math.max(36, Math.min(84, Number(e.target.value) || 54)),
                                  },
                                }
                              : t,
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-center tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Stempel Default Template
                      </label>
                      <select
                        value={editingTemplate.stampConfig.mode}
                        onChange={(e) =>
                          setEditingTemplate((t) =>
                            t
                              ? {
                                  ...t,
                                  stampConfig: {
                                    ...t.stampConfig,
                                    mode: e.target.value as
                                      | 'NONE'
                                      | 'EXISTING_OFFICE_STAMP'
                                      | 'CUSTOM_REPORT_STAMP',
                                  },
                                }
                              : t,
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                      >
                        <option value="NONE">Tanpa Stempel</option>
                        <option value="EXISTING_OFFICE_STAMP">Stempel Kantor</option>
                        <option value="CUSTOM_REPORT_STAMP">Stempel Khusus</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Lebar Stempel: {editingTemplate.stampConfig.widthPt} pt
                      </label>
                      <input
                        type="range"
                        min={80}
                        max={280}
                        step={5}
                        value={Math.max(80, Math.min(280, editingTemplate.stampConfig.widthPt))}
                        onChange={(e) =>
                          setEditingTemplate((t) =>
                            t
                              ? {
                                  ...t,
                                  stampConfig: {
                                    ...t.stampConfig,
                                    widthPt: Number(e.target.value),
                                  },
                                }
                              : t,
                          )
                        }
                        className="w-full accent-[#12695E]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Opasitas Stempel: {Math.round(editingTemplate.stampConfig.opacity * 100)}%
                      </label>
                      <input
                        type="range"
                        min={40}
                        max={100}
                        value={Math.round(editingTemplate.stampConfig.opacity * 100)}
                        onChange={(e) =>
                          setEditingTemplate((t) =>
                            t
                              ? {
                                  ...t,
                                  stampConfig: {
                                    ...t.stampConfig,
                                    opacity: Number(e.target.value) / 100,
                                  },
                                }
                              : t,
                          )
                        }
                        className="w-full accent-[#12695E]"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingTemplate.footerConfig.enabled}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                footerConfig: { ...t.footerConfig, enabled: e.target.checked },
                              }
                            : t,
                        )
                      }
                      className="rounded border-slate-300 text-[#12695E]"
                    />
                    <span className="font-medium text-slate-700">Tampilkan Footer Alamat Kantor</span>
                  </label>
                  {editingTemplate.footerConfig.enabled && (
                    <input
                      type="text"
                      value={editingTemplate.footerConfig.textLine1}
                      onChange={(e) =>
                        setEditingTemplate((t) =>
                          t
                            ? {
                                ...t,
                                footerConfig: { ...t.footerConfig, textLine1: e.target.value },
                              }
                            : t,
                        )
                      }
                      placeholder="Alamat lengkap kantor · Telp · Email"
                      className="w-full rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Live A4 Preview Right */}
            <div className="lg:col-span-6 lg:sticky lg:top-20 space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-medium text-slate-500">
                  Pratinjau Langsung A4 (menggunakan contoh pratinjau 52 Akta Notaril & Nihil lainnya)
                </span>
                <button
                  type="button"
                  onClick={() => setFullscreenPreview(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#12695E] hover:underline"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Layar Penuh</span>
                </button>
              </div>
              <PdfCanvasPreview
                pdfBytes={designerPreviewBytes}
                loading={designerPreviewLoading}
                error={null}
                emptyMessage="Merender pratinjau template A4..."
              />
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUBTAB: MASTER PENERIMA LAPORAN (MPD)                              */}
      {/* ================================================================= */}
      {subTab === 'recipients' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSaveRecipient}
            className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-[#172A3A]">
              {editingRecId ? 'Edit Penerima MPD' : 'Tambah Penerima MPD Baru'}
            </h3>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nama Tujuan / Jabatan *</label>
              <input
                type="text"
                required
                value={recForm.recipientName}
                onChange={(e) => setRecForm((f) => ({ ...f, recipientName: e.target.value }))}
                placeholder="cth: Ketua Majelis Pengawas Daerah Notaris"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Instansi</label>
                <input
                  type="text"
                  value={recForm.institution}
                  onChange={(e) => setRecForm((f) => ({ ...f, institution: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Wilayah Kab/Kota</label>
                <input
                  type="text"
                  value={recForm.region}
                  onChange={(e) => setRecForm((f) => ({ ...f, region: e.target.value }))}
                  placeholder="cth: Kota Semarang"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Alamat Lengkap</label>
              <textarea
                rows={2}
                value={recForm.address}
                onChange={(e) => setRecForm((f) => ({ ...f, address: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={recForm.city}
                onChange={(e) => setRecForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="Kota"
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                value={recForm.postalCode}
                onChange={(e) => setRecForm((f) => ({ ...f, postalCode: e.target.value }))}
                placeholder="Kode Pos"
                className="rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recForm.isDefault}
                  onChange={(e) => setRecForm((f) => ({ ...f, isDefault: e.target.checked }))}
                  className="rounded border-slate-300 text-[#12695E]"
                />
                <span>Penerima Default</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recForm.isActive}
                  onChange={(e) => setRecForm((f) => ({ ...f, isActive: e.target.checked }))}
                  className="rounded border-slate-300 text-[#12695E]"
                />
                <span>Aktif</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              {editingRecId && (
                <button
                  type="button"
                  onClick={() => setEditingRecId(null)}
                  className="px-3 py-2 rounded-xl border border-slate-300"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={savingRec}
                className="px-4 py-2 rounded-xl bg-[#12695E] text-white font-semibold disabled:opacity-50"
              >
                {savingRec ? 'Menyimpan...' : 'Simpan Penerima'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 text-xs font-bold text-[#172A3A]">
              Daftar Penerima Laporan MPD ({bundle.recipients.length})
            </div>
            {bundle.recipients.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada penerima MPD tersimpan. Tambahkan alamat tujuan Majelis Pengawas Daerah Anda di formulir sebelah kiri.
              </div>
            ) : (
              bundle.recipients.map((rec: MonthlyReportRecipient) => (
                <div key={rec.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[#172A3A]">{rec.recipientName}</span>
                      {rec.isDefault && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E6F6F0] text-[#0E6245] text-[10px] font-semibold">
                          Default
                        </span>
                      )}
                      {!rec.isActive && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px]">
                          Nonaktif
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {rec.institution} {rec.region ? `· ${rec.region}` : ''}
                    </div>
                    {rec.address && <div className="text-slate-500 mt-0.5">{rec.address}</div>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRecId(rec.id);
                        setRecForm({
                          recipientName: rec.recipientName,
                          position: rec.position,
                          institution: rec.institution,
                          region: rec.region,
                          address: rec.address,
                          city: rec.city,
                          province: rec.province,
                          postalCode: rec.postalCode,
                          notes: rec.notes,
                          isActive: rec.isActive,
                          isDefault: rec.isDefault,
                        });
                      }}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteMonthlyReportRecipient(rec.id);
                        await loadAll();
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUBTAB: PENGATURAN UMUM                                            */}
      {/* ================================================================= */}
      {subTab === 'general' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs max-w-2xl"
        >
          <h3 className="text-sm font-bold text-[#172A3A]">Pengaturan Umum Laporan Bulanan</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Metode Pengisian Default
              </label>
              <select
                value={settingsForm.defaultEntryMode}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s ? { ...s, defaultEntryMode: e.target.value as MonthlyReportEntryMode } : s,
                  )
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              >
                <option value="HYBRID">Hybrid (Otomatis + Penyesuaian)</option>
                <option value="AUTOMATIC">Otomatis dari Pencatatan Kegiatan</option>
                <option value="MANUAL">Manual Langsung</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Sumber Perhitungan Otomatis Default
              </label>
              <select
                value={settingsForm.defaultSourceMode}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s ? { ...s, defaultSourceMode: e.target.value as MonthlyReportSourceMode } : s,
                  )
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              >
                <option value="ALL_CONFIRMED">Semua Kegiatan Terkonfirmasi</option>
                <option value="INVOICE_ONLY">Hanya dari Invoice Final</option>
                <option value="MANUAL_ONLY">Hanya Pencatatan Manual</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Periode Default Saat Buat Laporan Baru
              </label>
              <select
                value={settingsForm.defaultReportPeriod}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s
                      ? {
                          ...s,
                          defaultReportPeriod: e.target.value as
                            | 'PREVIOUS_MONTH'
                            | 'CURRENT_MONTH',
                        }
                      : s,
                  )
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              >
                <option value="PREVIOUS_MONTH">Bulan Sebelumnya (Standar Pelaporan MPD)</option>
                <option value="CURRENT_MONTH">Bulan Berjalan</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Default Tanggal Kegiatan pada Invoice
              </label>
              <select
                value={settingsForm.defaultActivityDateMode}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s
                      ? {
                          ...s,
                          defaultActivityDateMode: e.target.value as ActivityDateDefaultMode,
                        }
                      : s,
                  )
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              >
                <option value="INVOICE_DATE">Mengikuti Tanggal Invoice</option>
                <option value="TODAY">Hari Ini</option>
                <option value="MANUAL">Pilih Tanggal Sendiri</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.enableInvoiceActivityByDefault}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s ? { ...s, enableInvoiceActivityByDefault: e.target.checked } : s,
                  )
                }
                className="mt-0.5 rounded border-slate-300 text-[#12695E]"
              />
              <span>
                Aktifkan toggle "Sertakan dalam Pencatatan Laporan Bulanan" secara otomatis pada Invoice baru
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.requireActivityConfirmation}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s ? { ...s, requireActivityConfirmation: e.target.checked } : s,
                  )
                }
                className="mt-0.5 rounded border-slate-300 text-[#12695E]"
              />
              <span>
                Wajibkan verifikasi/konfirmasi manual sebelum kegiatan baru masuk perhitungan otomatis laporan
              </span>
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] text-white font-semibold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Umum'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* SUBTAB: NOMOR SURAT, FORMAT NIHIL & STEMPEL KHUSUS                 */}
      {/* ================================================================= */}
      {subTab === 'numbering_stamp' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-[#172A3A]">Penomoran Otomatis & Format Nihil</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Pola Nomor Surat (variabel: {'{sequence}'}, {'{officeCode}'}, {'{monthRoman}'}, {'{month}'}, {'{year}'})
                </label>
                <input
                  type="text"
                  value={settingsForm.numberingPreferences.pattern}
                  onChange={(e) =>
                    setSettingsForm((s) =>
                      s
                        ? {
                            ...s,
                            numberingPreferences: {
                              ...s.numberingPreferences,
                              pattern: e.target.value,
                            },
                          }
                        : s,
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                />
                <div className="mt-1 text-[11px] text-[#12695E]">
                  Pratinjau nomor: <strong>{sampleNumberPreview}</strong>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Kode Kantor / Notaris</label>
                <input
                  type="text"
                  value={settingsForm.numberingPreferences.officeCode}
                  onChange={(e) =>
                    setSettingsForm((s) =>
                      s
                        ? {
                            ...s,
                            numberingPreferences: {
                              ...s.numberingPreferences,
                              officeCode: e.target.value,
                            },
                          }
                        : s,
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Siklus Reset Nomor</label>
                <select
                  value={settingsForm.numberingPreferences.resetCycle}
                  onChange={(e) =>
                    setSettingsForm((s) =>
                      s
                        ? {
                            ...s,
                            numberingPreferences: {
                              ...s.numberingPreferences,
                              resetCycle: e.target.value as 'YEARLY' | 'MONTHLY',
                            },
                          }
                        : s,
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="YEARLY">Reset Setiap Tahun</option>
                  <option value="MONTHLY">Reset Setiap Bulan</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Format Nilai Nol (Nihil) Default
                </label>
                <select
                  value={settingsForm.defaultZeroValueFormat}
                  onChange={(e) =>
                    setSettingsForm((s) =>
                      s
                        ? {
                            ...s,
                            defaultZeroValueFormat: e.target.value as ZeroValueFormatPreset,
                          }
                        : s,
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                >
                  {ZERO_VALUE_FORMAT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] text-white font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Pengaturan Nomor & Nihil</span>
              </button>
            </div>
          </form>

          {/* Optional Custom Report Stamp */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <Stamp className="w-4 h-4 text-[#12695E]" />
              <h3 className="text-sm font-bold text-[#172A3A]">Stempel Khusus Laporan Bulanan</h3>
            </div>
            <p className="text-slate-500">
              Opsional. Jika Anda ingin menggunakan stempel berbeda dari stempel kantor utama (Invoice/Kwitansi), unggah gambar PNG/JPG transparan di sini.
            </p>

            {customStampBin ? (
              <div className="rounded-xl border border-slate-200 p-4 flex flex-col items-center gap-3 bg-slate-50">
                <img
                  src={customStampBin.previewUrl}
                  alt="Stempel Khusus Laporan Bulanan"
                  className="max-h-28 object-contain"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteCustomMonthlyReportStamp();
                    await loadAll();
                    setNotice({ type: 'ok', text: 'Stempel khusus laporan dihapus.' });
                  }}
                  className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Stempel Khusus</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-slate-500">
                Belum ada stempel khusus. Laporan dapat langsung memakai Stempel Kantor utama.
              </div>
            )}

            <input
              ref={stampFileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadCustomStamp(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploadingCustomStamp}
              onClick={() => stampFileInputRef.current?.click()}
              className="w-full py-2.5 rounded-xl border border-[#12695E] bg-[#E9F5F3] hover:bg-[#d8eee9] text-[#12695E] font-semibold inline-flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>
                {uploadingCustomStamp
                  ? 'Mengunggah...'
                  : customStampBin
                    ? 'Ganti Stempel Khusus Laporan'
                    : 'Unggah Stempel Khusus Laporan'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUBTAB: PENGINGAT LAPORAN                                          */}
      {/* ================================================================= */}
      {subTab === 'reminders' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs max-w-2xl"
        >
          <h3 className="text-sm font-bold text-[#172A3A]">Pengingat Pelaporan Bulanan ke MPD</h3>

          <label className="inline-flex items-center gap-2.5 cursor-pointer font-medium text-[#172A3A]">
            <input
              type="checkbox"
              checked={settingsForm.reminderPreferences.enabled}
              onChange={(e) =>
                setSettingsForm((s) =>
                  s
                    ? {
                        ...s,
                        reminderPreferences: {
                          ...s.reminderPreferences,
                          enabled: e.target.checked,
                        },
                      }
                    : s,
                )
              }
              className="rounded border-slate-300 text-[#12695E]"
            />
            <span>Aktifkan Pengingat Pelaporan Bulanan di Aplikasi</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Target Tanggal Mulai Draft (tiap bulan, 1–28)
              </label>
              <input
                type="number"
                min={1}
                max={28}
                value={settingsForm.reminderPreferences.targetDraftDay}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s
                      ? {
                          ...s,
                          reminderPreferences: {
                            ...s.reminderPreferences,
                            targetDraftDay: Math.max(1, Math.min(28, Number(e.target.value) || 5)),
                          },
                        }
                      : s,
                  )
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Batas Tanggal Kirim ke MPD (standar UUJN: tanggal 15)
              </label>
              <input
                type="number"
                min={1}
                max={28}
                value={settingsForm.reminderPreferences.targetSubmissionDay}
                onChange={(e) =>
                  setSettingsForm((s) =>
                    s
                      ? {
                          ...s,
                          reminderPreferences: {
                            ...s.reminderPreferences,
                            targetSubmissionDay: Math.max(
                              1,
                              Math.min(28, Number(e.target.value) || 15),
                            ),
                          },
                        }
                      : s,
                  )
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            {(
              [
                ['remindH7', 'Ingatkan H-7'],
                ['remindH3', 'Ingatkan H-3'],
                ['remindH1', 'Ingatkan H-1'],
                ['remindOnTargetDay', 'Ingatkan Hari H & Terlewat'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.reminderPreferences[key]}
                  onChange={(e) =>
                    setSettingsForm((s) =>
                      s
                        ? {
                            ...s,
                            reminderPreferences: {
                              ...s.reminderPreferences,
                              [key]: e.target.checked,
                            },
                          }
                        : s,
                    )
                  }
                  className="rounded border-slate-300 text-[#12695E]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600">
            Catatan: Karena Notara berjalan sebagai aplikasi web (SPA), evaluasi pengingat dilakukan otomatis setiap kali aplikasi dibuka berdasarkan waktu Asia/Jakarta (WIB).
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#12695E] text-white font-semibold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Pengaturan Pengingat</span>
            </button>
          </div>
        </form>
      )}

      {/* FULLSCREEN PREVIEW MODAL */}
      {fullscreenPreview && (
        <div className="fixed inset-0 z-50 bg-[#172A3A]/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-[#172A3A]">
                Pratinjau Penuh Template A4 — {editingTemplate?.name}
              </span>
              <button type="button" onClick={() => setFullscreenPreview(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto bg-slate-100 flex-1">
              <PdfCanvasPreview
                pdfBytes={designerPreviewBytes}
                loading={designerPreviewLoading}
                error={null}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
