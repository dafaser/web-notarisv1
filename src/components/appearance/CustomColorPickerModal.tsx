import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Heart,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  auditColorContrast,
  generateDynamicPalette,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  isValidHexColor,
  normalizeHexColor,
  rgbToHex,
} from '../../shared/appearanceColorEngine';
import type { CustomColorItem, ResolvedAppearanceMode } from '../../shared/appearanceTypes';

interface CustomColorPickerModalProps {
  open: boolean;
  initialHex: string;
  resolvedMode: ResolvedAppearanceMode;
  savedColors: CustomColorItem[];
  recentColors: string[];
  onApplyColor: (hex: string, customColorId?: string | null) => void;
  onSaveCustomColor: (payload: {
    id?: string;
    name: string;
    hexColor: string;
    isFavorite?: boolean;
  }) => Promise<CustomColorItem>;
  onDeleteCustomColor: (colorId: string) => Promise<void>;
  onClose: () => void;
}

export function CustomColorPickerModal({
  open,
  initialHex,
  resolvedMode,
  savedColors,
  recentColors,
  onApplyColor,
  onSaveCustomColor,
  onDeleteCustomColor,
  onClose,
}: CustomColorPickerModalProps) {
  const safeInitial = normalizeHexColor(initialHex);
  const initialHsv = hexToHsv(safeInitial);

  const [hue, setHue] = useState<number>(initialHsv.h);
  const [sat, setSat] = useState<number>(initialHsv.s);
  const [val, setVal] = useState<number>(initialHsv.v);
  const [hexInput, setHexInput] = useState<string>(safeInitial);
  const [colorName, setColorName] = useState<string>('');
  const [editingColorId, setEditingColorId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const currentHex = useMemo(() => hsvToHex(hue, sat, val), [hue, sat, val]);
  const rgb = useMemo(() => hexToRgb(currentHex), [currentHex]);
  const contrastAudit = useMemo(
    () => auditColorContrast(currentHex, resolvedMode),
    [currentHex, resolvedMode],
  );
  const previewPalette = useMemo(
    () => generateDynamicPalette(currentHex, resolvedMode),
    [currentHex, resolvedMode],
  );

  if (!open) return null;

  const syncFromHex = (raw: string) => {
    setHexInput(raw);
    if (isValidHexColor(raw)) {
      const normalized = normalizeHexColor(raw);
      const next = hexToHsv(normalized);
      setHue(next.h);
      setSat(next.s);
      setVal(next.v);
    }
  };

  const handleRgbChange = (channel: 'r' | 'g' | 'b', num: number) => {
    const clamped = Math.max(0, Math.min(255, Number.isFinite(num) ? Math.round(num) : 0));
    const nextRgb = { ...rgb, [channel]: clamped };
    const nextHex = rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b);
    const nextHsv = hexToHsv(nextHex);
    setHue(nextHsv.h);
    setSat(nextHsv.s);
    setVal(nextHsv.v);
    setHexInput(nextHex);
  };

  const handleHsvSlider = (nextH: number, nextS: number, nextV: number) => {
    setHue(nextH);
    setSat(nextS);
    setVal(nextV);
    setHexInput(hsvToHex(nextH, nextS, nextV));
  };

  const handleSave = async () => {
    if (saving) return;
    const trimmed = colorName.trim() || `Warna ${currentHex}`;
    setSaving(true);
    setFeedback(null);
    try {
      const existing = editingColorId
        ? savedColors.find((c) => c.id === editingColorId)
        : undefined;
      const saved = await onSaveCustomColor({
        id: editingColorId || undefined,
        name: trimmed,
        hexColor: currentHex,
        isFavorite: existing?.isFavorite ?? false,
      });
      setColorName('');
      setEditingColorId(null);
      setFeedback({ type: 'ok', text: `Warna "${saved.name}" berhasil disimpan.` });
      onApplyColor(saved.hexColor, saved.id);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan warna kustom.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFavorite = async (item: CustomColorItem) => {
    setBusyId(item.id);
    try {
      await onSaveCustomColor({
        id: item.id,
        name: item.name,
        hexColor: item.hexColor,
        isFavorite: !item.isFavorite,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (colorId: string) => {
    setBusyId(colorId);
    try {
      await onDeleteCustomColor(colorId);
      if (editingColorId === colorId) {
        setEditingColorId(null);
        setColorName('');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pemilih Warna Kustom Notara"
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 sticky top-0 z-10"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-divider)',
          }}
        >
          <div>
            <h3 className="text-base font-semibold">Pemilih Warna Kustom</h3>
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Atur HEX, RGB, atau Hue/Saturation/Brightness dengan validasi kontras WCAG 2.2 AA.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemilih warna"
            className="w-9 h-9 rounded-xl flex items-center justify-center border"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Interactive Color Area + Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-3">
              {/* Live Swatch Preview */}
              <div
                className="h-28 rounded-2xl border p-4 flex flex-col justify-between transition-colors"
                style={{
                  backgroundColor: currentHex,
                  borderColor: 'var(--color-border)',
                  color: previewPalette.primaryForeground,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide opacity-90">
                    {currentHex}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-semibold"
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.2)',
                      color: previewPalette.primaryForeground,
                    }}
                  >
                    Kontras {contrastAudit.ratio.toFixed(1)}:1 · {contrastAudit.level}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold">Tombol Utama Notara</span>
                </div>
              </div>

              {/* Generated Palette Strip */}
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { label: 'Utama', color: previewPalette.primary },
                  { label: 'Hover', color: previewPalette.primaryHover },
                  { label: 'Soft', color: previewPalette.primarySoft },
                  { label: 'Aksen', color: previewPalette.accent },
                  { label: 'Sekunder', color: previewPalette.secondary },
                ].map((sw) => (
                  <div key={sw.label} className="space-y-1 text-center">
                    <div
                      className="h-7 rounded-lg border"
                      style={{ backgroundColor: sw.color, borderColor: 'var(--color-border)' }}
                    />
                    <span className="text-[10px] block" style={{ color: 'var(--color-text-muted)' }}>
                      {sw.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Accessibility Audit Notice */}
              {contrastAudit.warning ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{contrastAudit.warning}</span>
                </div>
              ) : (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Kontras teks otomatis (<strong>{previewPalette.primaryForeground}</strong>) memenuhi standar keterbacaan WCAG 2.2 AA.
                  </span>
                </div>
              )}
            </div>

            {/* H/S/B Sliders + HEX/RGB Inputs */}
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'var(--color-text-secondary)' }}>Hue (Warna)</span>
                  <span className="tabular-nums font-medium">{Math.round(hue)}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={Math.round(hue)}
                  onChange={(e) => handleHsvSlider(Number(e.target.value), sat, val)}
                  className="w-full h-2.5 rounded-lg appearance-none cursor-pointer"
                  style={{
                    background:
                      'linear-gradient(to right, #EF4444, #F59E0B, #10B981, #06B6D4, #3B82F6, #8B5CF6, #EC4899, #EF4444)',
                  }}
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'var(--color-text-secondary)' }}>Saturation (Kepekatan)</span>
                  <span className="tabular-nums font-medium">{Math.round(sat)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(sat)}
                  onChange={(e) => handleHsvSlider(hue, Number(e.target.value), val)}
                  className="w-full accent-[var(--color-primary)]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'var(--color-text-secondary)' }}>Brightness (Kecerahan)</span>
                  <span className="tabular-nums font-medium">{Math.round(val)}%</span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={100}
                  value={Math.round(val)}
                  onChange={(e) => handleHsvSlider(hue, sat, Number(e.target.value))}
                  className="w-full accent-[var(--color-primary)]"
                />
              </div>

              {/* HEX & Native Picker */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    Kode HEX
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={currentHex}
                      onChange={(e) => syncFromHex(e.target.value)}
                      aria-label="Pilih warna dari palet sistem"
                      className="w-9 h-9 rounded-lg border p-0.5 shrink-0"
                      style={{ borderColor: 'var(--color-border)' }}
                    />
                    <input
                      type="text"
                      value={hexInput}
                      onChange={(e) => syncFromHex(e.target.value.toUpperCase())}
                      placeholder="#12695E"
                      maxLength={7}
                      className="w-full h-9 px-2.5 rounded-lg border text-xs font-mono uppercase"
                      style={{
                        backgroundColor: 'var(--color-input)',
                        borderColor: 'var(--color-border)',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--color-text-muted)' }}>
                    RGB (0–255)
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['r', 'g', 'b'] as const).map((ch) => (
                      <input
                        key={ch}
                        type="number"
                        min={0}
                        max={255}
                        value={rgb[ch]}
                        aria-label={`Nilai ${ch.toUpperCase()}`}
                        onChange={(e) => handleRgbChange(ch, Number(e.target.value))}
                        className="w-full h-9 px-1.5 rounded-lg border text-xs text-center tabular-nums"
                        style={{
                          backgroundColor: 'var(--color-input)',
                          borderColor: 'var(--color-border)',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Save Custom Color Form */}
          <div
            className="rounded-xl border p-3.5 space-y-2.5"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={colorName}
                onChange={(e) => setColorName(e.target.value)}
                placeholder="Beri nama warna kustom (mis. Pink Favoritku)..."
                maxLength={48}
                className="flex-1 h-9 px-3 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--color-input)',
                  borderColor: 'var(--color-border)',
                }}
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-foreground)',
                }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Menyimpan...' : editingColorId ? 'Perbarui Warna' : 'Simpan ke Warna Saya'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyColor(currentHex, null);
                  onClose();
                }}
                className="h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                style={{
                  borderColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Terapkan Langsung</span>
              </button>
            </div>
            {feedback && (
              <p
                className={`text-xs ${
                  feedback.type === 'ok' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </div>

          {/* Recently Used Colors */}
          {recentColors.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                Baru Digunakan
              </p>
              <div className="flex flex-wrap gap-2">
                {recentColors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => syncFromHex(hex)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: hex }} />
                    <span>{hex}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Saved Custom Colors Library */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                Warna Kustom Tersimpan ({savedColors.length})
              </p>
            </div>
            {savedColors.length === 0 ? (
              <p className="text-xs py-2" style={{ color: 'var(--color-text-muted)' }}>
                Belum ada warna kustom tersimpan. Simpan warna favorit Anda agar dapat digunakan kembali kapan saja.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {savedColors.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        syncFromHex(item.hexColor);
                        onApplyColor(item.hexColor, item.id);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <span
                        className="w-6 h-6 rounded-full shrink-0 border"
                        style={{
                          backgroundColor: item.hexColor,
                          borderColor: 'var(--color-border)',
                        }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{item.name}</p>
                        <p className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                          {item.hexColor}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        aria-label="Favoritkan warna"
                        onClick={() => void handleToggleFavorite(item)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-slate-500/10"
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            item.isFavorite ? 'fill-pink-500 text-pink-500' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        aria-label="Ubah nama warna"
                        onClick={() => {
                          setEditingColorId(item.id);
                          setColorName(item.name);
                          syncFromHex(item.hexColor);
                        }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-slate-500/10"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        aria-label="Hapus warna"
                        onClick={() => void handleDelete(item.id)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-red-600 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
