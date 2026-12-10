import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Heart,
  Image as ImageIcon,
  Layers,
  Monitor,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smile,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { ensureGoogleFontLoaded, useAppearance } from '../../contexts/AppearanceContext';
import { api } from '../../lib/api';
import { normalizeHexColor } from '../../shared/appearanceColorEngine';
import {
  BACKGROUND_GALLERY,
  COLOR_SCHEME_LIST,
  COLOR_SCHEME_REGISTRY,
  FONT_LIST,
  GRADIENT_PRESETS,
  MASCOT_LIST,
  PATTERN_LIST,
  resetAllAppearance,
  resetColorOnly,
  resetDecorationsOnly,
  resetThemeOnly,
  resetTypographyOnly,
  resolvePrimaryColorInfo,
  sanitizeAppearanceConfig,
  SEASONAL_COLLECTION_LIST,
  SMART_RECOMMENDATIONS,
  SOLID_BACKGROUND_PRESETS,
  STARTER_PRESETS,
  THEME_LIST,
  THEME_REGISTRY,
} from '../../shared/appearanceRegistry';
import type {
  AnimationMode,
  AppearanceAsset,
  AppearanceConfigPayload,
  AppearanceMode,
  AppearancePreset,
  BackgroundGalleryCategory,
  ButtonStyleOption,
  CardRadiusOption,
  CardStyleOption,
  CelebrationEffect,
  ColorApplicationLevel,
  DecorationIntensity,
  FontSizeScale,
  FontWeightScale,
  HeaderStyleOption,
  LayoutDensity,
  MascotFrequency,
  MascotPosition,
  MascotSize,
  SidebarStyleOption,
  ThemeId,
} from '../../shared/appearanceTypes';
import { CustomColorPickerModal } from './CustomColorPickerModal';
import { LiveWorkspacePreview } from './LiveWorkspacePreview';
import { NotaraMascot } from './NotaraMascot';
import { ThemeThumbnailCard } from './ThemeThumbnailCard';

type StudioSectionId =
  | 'theme'
  | 'color'
  | 'mode'
  | 'typography'
  | 'layout'
  | 'mascot'
  | 'background'
  | 'animation'
  | 'seasonal'
  | 'presets';

const STUDIO_SECTIONS: Array<{
  id: StudioSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'theme', label: 'Theme', icon: Wand2 },
  { id: 'color', label: 'Warna', icon: Palette },
  { id: 'mode', label: 'Mode', icon: Moon },
  { id: 'typography', label: 'Tipografi', icon: Type },
  { id: 'layout', label: 'Komponen', icon: Layers },
  { id: 'mascot', label: 'Mascot', icon: Smile },
  { id: 'background', label: 'Background', icon: ImageIcon },
  { id: 'animation', label: 'Animasi', icon: Sparkles },
  { id: 'seasonal', label: 'Seasonal', icon: Calendar },
  { id: 'presets', label: 'Preset', icon: Bookmark },
];

const GALLERY_CATEGORIES: Array<{ id: BackgroundGalleryCategory | 'all'; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'pastel', label: 'Pastel' },
  { id: 'cute', label: 'Cute' },
  { id: 'nature', label: 'Nature' },
  { id: 'luxury', label: 'Luxury' },
  { id: 'abstract', label: 'Abstract' },
  { id: 'botanical', label: 'Botanical' },
  { id: 'dreamy', label: 'Dreamy' },
  { id: 'dark', label: 'Dark' },
  { id: 'seasonal', label: 'Seasonal' },
];

const CELEBRATION_OPTIONS: Array<{ id: CelebrationEffect; label: string }> = [
  { id: 'confetti', label: 'Confetti Halus' },
  { id: 'sparkles', label: 'Sparkles' },
  { id: 'floating-hearts', label: 'Floating Hearts' },
  { id: 'flower-petals', label: 'Flower Petals' },
  { id: 'star-burst', label: 'Star Burst' },
  { id: 'soft-glow', label: 'Soft Glow' },
  { id: 'mascot-celebration', label: 'Mascot Celebration' },
];

const REC_COLLECTIONS = [
  'Semua',
  'Professional Collection',
  'Cute Collection',
  'Elegant Collection',
  'Calm Collection',
  'Bold Collection',
] as const;

function stripMetaForCompare(config: AppearanceConfigPayload): string {
  return JSON.stringify(sanitizeAppearanceConfig(config));
}

interface AppearanceSettingsTabProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export function AppearanceSettingsTab({ onDirtyChange }: AppearanceSettingsTabProps) {
  const {
    bundle,
    savedPreferences,
    resolvedMode,
    isTempPreviewActive,
    remoteUpdateAvailable,
    assetUrlMap,
    ensureAssetUrl,
    savePreferences,
    applyTempPreview,
    clearTempPreview,
    setEditorHasUnsavedChanges,
    acceptRemoteUpdate,
    dismissRemoteUpdate,
    triggerCelebration,
    setPresetsLocal,
    setCustomColorsLocal,
    setAssetsLocal,
  } = useAppearance();

  const [draft, setDraft] = useState<AppearanceConfigPayload>(() =>
    sanitizeAppearanceConfig(savedPreferences),
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(
    savedPreferences.activePresetId || null,
  );
  const [section, setSection] = useState<StudioSectionId>('theme');
  const [keepColorOnThemeChange, setKeepColorOnThemeChange] = useState(true);
  const [galleryCategory, setGalleryCategory] = useState<BackgroundGalleryCategory | 'all'>('all');
  const [recFilter, setRecFilter] = useState<(typeof REC_COLLECTIONS)[number]>('Semua');

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modals & Popovers
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [recentCustomColors, setRecentCustomColors] = useState<string[]>([]);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [presetDesc, setPresetDesc] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetBusyId, setPresetBusyId] = useState<string | null>(null);
  const [resetMenuOpen, setResetMenuOpen] = useState(false);
  const [confirmFullResetOpen, setConfirmFullResetOpen] = useState(false);

  // Custom Background Upload
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [bgUploadMsg, setBgUploadMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);

  // Track mode prior to auto-switching into Modern Dark so switching to another theme restores it cleanly
  const modeBeforeModernDarkRef = useRef<AppearanceMode | null>(null);
  const manualModeSelectedRef = useRef<boolean>(false);
  const [osPrefersDark, setOsPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setOsPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const draftResolvedMode =
    draft.appearanceMode === 'dark'
      ? 'dark'
      : draft.appearanceMode === 'light'
        ? 'light'
        : osPrefersDark
          ? 'dark'
          : 'light';

  const isDirty = useMemo(
    () => stripMetaForCompare(draft) !== stripMetaForCompare(savedPreferences),
    [draft, savedPreferences],
  );

  // Keep Temporary Whole-Workspace Preview synced live when active
  useEffect(() => {
    if (isTempPreviewActive) {
      applyTempPreview(draft);
    }
  }, [isTempPreviewActive, draft, applyTempPreview]);

  // Sync dirty state to context & parent SettingsPage & browser beforeunload
  useEffect(() => {
    setEditorHasUnsavedChanges(isDirty);
    onDirtyChange?.(isDirty);
    return () => {
      setEditorHasUnsavedChanges(false);
      onDirtyChange?.(false);
    };
  }, [isDirty, setEditorHasUnsavedChanges, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // Keep draft synced with savedPreferences when clean
  useEffect(() => {
    if (!isDirty) {
      setDraft(sanitizeAppearanceConfig(savedPreferences));
      setActivePresetId(savedPreferences.activePresetId || null);
    }
  }, [savedPreferences]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load selected font on-demand for live preview
  useEffect(() => {
    ensureGoogleFontLoaded(draft.typography.fontFamily);
  }, [draft.typography.fontFamily]);

  // When Typography section is opened, load all 8 fonts lazily so real multi-line previews display authentically
  useEffect(() => {
    if (section === 'typography') {
      for (const f of FONT_LIST) {
        ensureGoogleFontLoaded(f.id);
      }
    }
  }, [section]);

  // Ensure custom background thumbnails & preview URL load when Background section is active
  useEffect(() => {
    if (draft.background.type === 'custom-image' && draft.background.customAssetId) {
      const target = bundle.assets.find((a) => a.id === draft.background.customAssetId);
      if (target && !assetUrlMap[target.id]) {
        void ensureAssetUrl(target);
      }
    }
    if (section === 'background') {
      for (const asset of bundle.assets.slice(0, 8)) {
        if (!assetUrlMap[asset.id]) {
          void ensureAssetUrl(asset);
        }
      }
    }
  }, [section, draft.background.type, draft.background.customAssetId, bundle.assets, assetUrlMap, ensureAssetUrl]);

  const draftColorInfo = useMemo(() => resolvePrimaryColorInfo(draft), [draft]);
  const draftThemeDef = THEME_REGISTRY[draft.themeId] || THEME_REGISTRY.professional;
  const draftCustomBgUrl =
    draft.background.type === 'custom-image' && draft.background.customAssetId
      ? assetUrlMap[draft.background.customAssetId] || null
      : null;

  const updateDraft = (updater: (prev: AppearanceConfigPayload) => AppearanceConfigPayload) => {
    setDraft((prev) => sanitizeAppearanceConfig(updater(prev)));
    setStatusMsg(null);
  };

  const handleSelectTheme = (themeId: ThemeId) => {
    const def = THEME_REGISTRY[themeId];
    updateDraft((prev) => {
      let nextMode: AppearanceMode = prev.appearanceMode;
      if (themeId === 'modern-dark') {
        if (prev.themeId !== 'modern-dark' && prev.appearanceMode !== 'dark') {
          modeBeforeModernDarkRef.current = prev.appearanceMode;
        }
        nextMode = 'dark';
      } else if (prev.themeId === 'modern-dark') {
        if (modeBeforeModernDarkRef.current !== null) {
          nextMode = modeBeforeModernDarkRef.current;
          modeBeforeModernDarkRef.current = null;
        } else if (!manualModeSelectedRef.current && prev.appearanceMode === 'dark') {
          nextMode = 'light';
        }
      }

      const next: AppearanceConfigPayload = {
        ...prev,
        themeId,
        colorSchemeId: keepColorOnThemeChange ? prev.colorSchemeId : def.defaultColorSchemeId,
        customPrimaryColor: keepColorOnThemeChange ? prev.customPrimaryColor : null,
        customColorId: keepColorOnThemeChange ? prev.customColorId : null,
        appearanceMode: nextMode,
        mascot:
          themeId === 'kawaii' && !prev.mascot.enabled
            ? { ...prev.mascot, enabled: true, mascotId: 'bunny' }
            : prev.mascot,
        decoration:
          themeId === 'kawaii' && prev.decoration.intensity === 'none'
            ? {
                intensity: 'playful',
                backgroundDecoration: true,
                stickers: true,
                decorativeIllustrations: true,
              }
            : prev.decoration,
      };
      return next;
    });
  };

  const handleApplyColorScheme = (schemeId: AppearanceConfigPayload['colorSchemeId']) => {
    updateDraft((prev) => ({
      ...prev,
      colorSchemeId: schemeId,
      customPrimaryColor: schemeId === 'custom' ? prev.customPrimaryColor || '#12695E' : null,
      customColorId: schemeId === 'custom' ? prev.customColorId : null,
    }));
  };

  const handleApplyCustomHex = (hex: string, customColorId: string | null = null) => {
    const normalized = normalizeHexColor(hex);
    setRecentCustomColors((prev) => [normalized, ...prev.filter((c) => c !== normalized)].slice(0, 6));
    updateDraft((prev) => ({
      ...prev,
      colorSchemeId: 'custom',
      customPrimaryColor: normalized,
      customColorId,
    }));
  };

  const handleSaveChanges = async () => {
    if (saving) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      await savePreferences(draft, activePresetId);
      setStatusMsg({
        type: 'ok',
        text: 'Personalisasi workspace berhasil disimpan dan disinkronkan ke akun Anda.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan personalisasi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancelChanges = () => {
    setDraft(sanitizeAppearanceConfig(savedPreferences));
    setActivePresetId(savedPreferences.activePresetId || null);
    clearTempPreview();
    setStatusMsg(null);
  };

  const handleToggleTempPreview = () => {
    if (isTempPreviewActive) {
      clearTempPreview();
    } else {
      applyTempPreview(draft);
    }
  };

  const handleSavePresetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPreset || !presetName.trim()) return;
    setSavingPreset(true);
    try {
      const saved = await api.saveAppearancePreset({
        name: presetName.trim(),
        description: presetDesc.trim(),
        config: draft,
      });
      setPresetsLocal((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setActivePresetId(saved.id);
      setPresetName('');
      setPresetDesc('');
      setPresetModalOpen(false);
      setStatusMsg({ type: 'ok', text: `Preset "${saved.name}" berhasil disimpan.` });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan preset.',
      });
    } finally {
      setSavingPreset(false);
    }
  };

  const handleApplyPreset = (presetConfig: AppearanceConfigPayload, presetId: string | null) => {
    const clean = sanitizeAppearanceConfig(presetConfig);
    ensureGoogleFontLoaded(clean.typography.fontFamily);
    setDraft(clean);
    setActivePresetId(presetId);
    setStatusMsg({
      type: 'ok',
      text: 'Preset diterapkan ke pratinjau. Klik "Simpan Perubahan" untuk menjadikannya permanen.',
    });
  };

  const handleDuplicatePreset = async (preset: AppearancePreset) => {
    setPresetBusyId(preset.id);
    try {
      const copy = await api.saveAppearancePreset({
        name: `${preset.name} (Salinan)`,
        description: preset.description,
        config: preset.config,
      });
      setPresetsLocal((prev) => [copy, ...prev]);
    } finally {
      setPresetBusyId(null);
    }
  };

  const handleToggleFavoritePreset = async (preset: AppearancePreset) => {
    setPresetBusyId(preset.id);
    try {
      const updated = await api.saveAppearancePreset({
        id: preset.id,
        name: preset.name,
        description: preset.description,
        config: preset.config,
        isFavorite: !preset.isFavorite,
        isDefault: preset.isDefault,
      });
      setPresetsLocal((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } finally {
      setPresetBusyId(null);
    }
  };

  const handleSetDefaultPreset = async (preset: AppearancePreset) => {
    setPresetBusyId(preset.id);
    try {
      const updated = await api.saveAppearancePreset({
        id: preset.id,
        name: preset.name,
        description: preset.description,
        config: preset.config,
        isFavorite: preset.isFavorite,
        isDefault: true,
      });
      setPresetsLocal((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : { ...p, isDefault: false })),
      );
      await savePreferences(preset.config, preset.id);
      setDraft(sanitizeAppearanceConfig(preset.config));
      setActivePresetId(preset.id);
      setStatusMsg({ type: 'ok', text: `Preset "${preset.name}" dijadikan tampilan utama.` });
    } finally {
      setPresetBusyId(null);
    }
  };

  const handleUpdatePresetWithDraft = async (preset: AppearancePreset) => {
    setPresetBusyId(preset.id);
    try {
      const updated = await api.saveAppearancePreset({
        id: preset.id,
        name: preset.name,
        description: preset.description,
        config: draft,
        isFavorite: preset.isFavorite,
        isDefault: preset.isDefault,
      });
      setPresetsLocal((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setStatusMsg({ type: 'ok', text: `Preset "${preset.name}" diperbarui dengan pengaturan saat ini.` });
    } finally {
      setPresetBusyId(null);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    setPresetBusyId(presetId);
    try {
      await api.deleteAppearancePreset(presetId);
      setPresetsLocal((prev) => prev.filter((p) => p.id !== presetId));
      if (activePresetId === presetId) setActivePresetId(null);
    } finally {
      setPresetBusyId(null);
    }
  };

  const handleUploadCustomBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingBg) return;
    setUploadingBg(true);
    setBgUploadMsg(null);
    try {
      const asset = await api.uploadAppearanceBackground(file);
      setAssetsLocal((prev) => [asset, ...prev]);
      await ensureAssetUrl(asset);
      updateDraft((prev) => ({
        ...prev,
        background: {
          ...prev.background,
          type: 'custom-image',
          customAssetId: asset.id,
        },
      }));
      const isHybridFallback = asset.storagePath.startsWith('firestore://');
      setBgUploadMsg({
        type: 'ok',
        text: isHybridFallback
          ? `Gambar "${asset.fileName}" berhasil diunggah (Hybrid Storage aman) dan diterapkan ke pratinjau.`
          : `Gambar "${asset.fileName}" berhasil diunggah dan diterapkan ke pratinjau.`,
      });
    } catch (err) {
      setBgUploadMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunggah gambar latar.',
      });
    } finally {
      setUploadingBg(false);
    }
  };

  const handleDeleteBackgroundAsset = async (asset: AppearanceAsset) => {
    const usedByPreset = bundle.presets.find(
      (p) => p.config.background.customAssetId === asset.id,
    );
    if (usedByPreset) {
      setBgUploadMsg({
        type: 'err',
        text: `Gambar ini sedang dipakai oleh preset "${usedByPreset.name}". Ubah atau hapus preset tersebut terlebih dahulu.`,
      });
      return;
    }
    setDeletingAssetId(asset.id);
    setBgUploadMsg(null);
    try {
      await api.deleteAppearanceBackground(asset);
      setAssetsLocal((prev) => prev.filter((a) => a.id !== asset.id));
      if (draft.background.customAssetId === asset.id) {
        updateDraft((prev) => ({
          ...prev,
          background: { ...prev.background, type: 'theme-default', customAssetId: null },
        }));
      }
      setBgUploadMsg({ type: 'ok', text: `Gambar "${asset.fileName}" berhasil dihapus.` });
    } catch (err) {
      setBgUploadMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus gambar.',
      });
    } finally {
      setDeletingAssetId(null);
    }
  };

  const filteredGallery = useMemo(
    () =>
      galleryCategory === 'all'
        ? BACKGROUND_GALLERY
        : BACKGROUND_GALLERY.filter((item) => item.category === galleryCategory),
    [galleryCategory],
  );

  const filteredRecommendations = useMemo(
    () =>
      recFilter === 'Semua'
        ? SMART_RECOMMENDATIONS
        : SMART_RECOMMENDATIONS.filter((r) => r.collection === recFilter),
    [recFilter],
  );

  return (
    <div id="panel-appearance" role="tabpanel" aria-labelledby="tab-appearance" className="space-y-5">
      {/* Studio Header Card */}
      <section
        className="rounded-2xl border p-5 space-y-3"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                Personalisasi Workspace
              </h2>
              <span
                className="text-xs font-medium italic"
                style={{ color: 'var(--color-primary-text)' }}
              >
                — Your Workspace, Your Style.
              </span>
            </div>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--color-text-muted)' }}>
              Sesuaikan tampilan Notara dengan warna, tema, dan gaya yang mencerminkan preferensi Anda.
            </p>
          </div>

          {/* Active Summary Strip */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--color-text-muted)' }}>Theme:</span>
              <strong style={{ color: 'var(--color-text-primary)' }}>{draftThemeDef.name}</strong>
            </div>
            <span style={{ color: 'var(--color-border)' }}>|</span>
            <div className="flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-full border shrink-0"
                style={{ backgroundColor: draftColorInfo.primaryHex, borderColor: 'var(--color-border)' }}
              />
              <strong style={{ color: 'var(--color-text-primary)' }}>{draftColorInfo.label}</strong>
            </div>
            <span style={{ color: 'var(--color-border)' }}>|</span>
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--color-text-muted)' }}>Mode:</span>
              <strong className="capitalize" style={{ color: 'var(--color-text-primary)' }}>
                {draft.appearanceMode === 'system' ? `System (${resolvedMode})` : draft.appearanceMode}
              </strong>
            </div>
          </div>
        </div>

        {/* Protection Note */}
        <div
          className="rounded-xl border px-3.5 py-2 text-xs flex items-center gap-2"
          style={{
            backgroundColor: 'var(--color-primary-soft)',
            borderColor: 'var(--color-border-tint)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary-text)' }} aria-hidden="true" />
          <span>
            Personalisasi hanya mengubah tampilan workspace Anda. <strong>Format resmi PDF Invoice &amp; Kwitansi</strong>, kop surat, stempel, dan halaman Login tetap terjaga sesuai standar Notara.
          </span>
        </div>

        {/* Remote Cross-Device Conflict Banner */}
        {remoteUpdateAvailable && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Tampilan akun Anda baru diperbarui dari perangkat lain. Muat pembaruan atau lanjutkan draf ini?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  acceptRemoteUpdate();
                  setDraft(sanitizeAppearanceConfig(remoteUpdateAvailable));
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-700 text-white font-semibold"
              >
                Muat Versi Terbaru
              </button>
              <button
                type="button"
                onClick={dismissRemoteUpdate}
                className="px-2.5 py-1 rounded-lg border border-amber-300 font-medium"
              >
                Abaikan
              </button>
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 border ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{statusMsg.text}</span>
            </div>
            <button type="button" onClick={() => setStatusMsg(null)} aria-label="Tutup notifikasi">
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {/* Main 2-Column Studio Grid (Desktop) / 1-Column (Mobile) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Section Navigation + Active Controls */}
        <div className="xl:col-span-7 space-y-4">
          {/* Studio Section Tabs */}
          <div
            className="rounded-2xl border p-2 flex flex-wrap gap-1"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            {STUDIO_SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = section === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--color-primary)' : 'transparent',
                    color: active ? 'var(--color-primary-foreground)' : 'var(--color-text-secondary)',
                  }}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>

          {/* Mobile Quick Preview Trigger */}
          <div className="xl:hidden flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobilePreviewOpen(true)}
              className="flex-1 h-10 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-primary)',
                color: 'var(--color-primary-text)',
              }}
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              <span>Buka Live Preview</span>
            </button>
            <button
              type="button"
              onClick={handleToggleTempPreview}
              className="h-10 px-3 rounded-xl border text-xs font-medium whitespace-nowrap"
              style={{
                backgroundColor: isTempPreviewActive ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-primary)',
              }}
            >
              {isTempPreviewActive ? 'Tutup Pratinjau App' : 'Uji di Workspace'}
            </button>
          </div>

          {/* SECTION PANELS */}
          <section
            className="rounded-2xl border p-5 space-y-5"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            {/* 1. THEME SECTION */}
            {section === 'theme' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold">Pilih Theme Workspace (8 Karakter)</h3>
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      Theme bersifat independen dari Warna. Anda bebas menggabungkan Theme apa pun dengan warna favorit.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs shrink-0 select-none">
                    <input
                      type="checkbox"
                      checked={keepColorOnThemeChange}
                      onChange={(e) => setKeepColorOnThemeChange(e.target.checked)}
                      className="rounded accent-[var(--color-primary)]"
                    />
                    <span>Pertahankan warna saya saat ganti theme</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {THEME_LIST.map((theme) => (
                    <ThemeThumbnailCard
                      key={theme.id}
                      theme={theme}
                      selected={draft.themeId === theme.id}
                      previewMode={draftResolvedMode}
                      activeColorHex={draftColorInfo.primaryHex}
                      keepCurrentColor={keepColorOnThemeChange}
                      onSelect={() => handleSelectTheme(theme.id)}
                      onPreview={() => {
                        handleSelectTheme(theme.id);
                        setMobilePreviewOpen(true);
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* 2. COLOR SCHEME SECTION */}
            {section === 'color' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold">Skema Warna Utama (20 Warna + Kustom)</h3>
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      Mengubah tombol, indikator aktif, fokus input, dan aksen tanpa mengubah struktur Theme.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setColorPickerOpen(true)}
                    className="h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-primary-foreground)',
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Warna Kustom</span>
                  </button>
                </div>

                {/* 20 Built-In Color Swatches */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {COLOR_SCHEME_LIST.map((scheme) => {
                    const selected = draft.colorSchemeId === scheme.id;
                    return (
                      <button
                        key={scheme.id}
                        type="button"
                        onClick={() => handleApplyColorScheme(scheme.id)}
                        className="flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all"
                        style={{
                          borderColor: selected ? 'var(--color-primary)' : 'var(--color-border)',
                          backgroundColor: selected ? 'var(--color-primary-soft)' : 'transparent',
                        }}
                      >
                        <span
                          className="w-6 h-6 rounded-full shrink-0 border flex items-center justify-center"
                          style={{
                            backgroundColor: scheme.primary,
                            borderColor: 'rgba(0,0,0,0.12)',
                          }}
                        >
                          {selected && <Check className="w-3.5 h-3.5 text-white drop-shadow-xs" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{scheme.name}</p>
                          <p className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                            {scheme.primary}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Saved Custom Colors Quick Row */}
                {bundle.customColors.length > 0 && (
                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                    <p className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                      Warna Kustom Tersimpan Saya
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {bundle.customColors.map((cc) => {
                        const active =
                          draft.colorSchemeId === 'custom' &&
                          draft.customPrimaryColor?.toUpperCase() === cc.hexColor.toUpperCase();
                        return (
                          <button
                            key={cc.id}
                            type="button"
                            onClick={() => handleApplyCustomHex(cc.hexColor, cc.id)}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium"
                            style={{
                              borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                              backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                            }}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border"
                              style={{ backgroundColor: cc.hexColor, borderColor: 'rgba(0,0,0,0.12)' }}
                            />
                            <span>{cc.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Color Application Level */}
                <div className="space-y-2 pt-3 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <p className="text-xs font-semibold">Tingkat Penerapan Warna</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'accent-only',
                          title: 'Accent Only',
                          desc: 'Warna hanya pada tombol, link, ikon, dan indikator aktif.',
                        },
                        {
                          id: 'balanced',
                          title: 'Balanced',
                          desc: 'Tint lembut pada latar dan border. Nyaman untuk kerja harian.',
                        },
                        {
                          id: 'full',
                          title: 'Full Color',
                          desc: 'Nuansa warna lebih terasa pada sidebar, header, dan latar.',
                        },
                      ] as Array<{ id: ColorApplicationLevel; title: string; desc: string }>
                    ).map((opt) => {
                      const active = draft.colorApplicationLevel === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDraft((p) => ({ ...p, colorApplicationLevel: opt.id }))}
                          className="p-3 rounded-xl border text-left space-y-1 transition-all"
                          style={{
                            borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                            backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                          }}
                        >
                          <p className="text-xs font-semibold">{opt.title}</p>
                          <p className="text-[11px] leading-snug" style={{ color: 'var(--color-text-muted)' }}>
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Financial Chart Palette Preference */}
                <div className="space-y-2 pt-3 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <p className="text-xs font-semibold">Palet Warna Grafik Keuangan</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      {
                        id: 'follow-theme' as const,
                        title: 'Ikuti Warna Tema (Follow Theme)',
                        desc: 'Grafik selaras dengan skema warna pilihan; rugi/peringatan tetap merah/amber.',
                      },
                      {
                        id: 'standard-analytics' as const,
                        title: 'Standard Analytics',
                        desc: 'Gunakan palet analitik keuangan standar agar kontras data maksimal.',
                      },
                    ].map((opt) => {
                      const active = draft.chartPreferences.paletteMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              chartPreferences: { paletteMode: opt.id },
                            }))
                          }
                          className="p-3 rounded-xl border text-left space-y-1"
                          style={{
                            borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                            backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                          }}
                        >
                          <p className="text-xs font-semibold">{opt.title}</p>
                          <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 3. APPEARANCE MODE SECTION */}
            {section === 'mode' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold">Mode Tampilan</h3>
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Semua 8 Theme dan 20 Warna otomatis menyesuaikan kontrasnya pada Light &amp; Dark Mode.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: 'light',
                        title: 'Light Mode',
                        desc: 'Cerah, bersih, dan optimal untuk ruang kantor terang.',
                        icon: Sun,
                      },
                      {
                        id: 'dark',
                        title: 'Dark Mode',
                        desc: 'Permukaan gelap nyaman di mata tanpa membalik warna PDF resmi.',
                        icon: Moon,
                      },
                      {
                        id: 'system',
                        title: 'System Mode',
                        desc: 'Mengikuti pengaturan tampilan perangkat secara otomatis.',
                        icon: Monitor,
                      },
                    ] as Array<{
                      id: AppearanceMode;
                      title: string;
                      desc: string;
                      icon: React.ComponentType<{ className?: string }>;
                    }>
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = draft.appearanceMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          manualModeSelectedRef.current = true;
                          modeBeforeModernDarkRef.current = null;
                          updateDraft((p) => ({ ...p, appearanceMode: opt.id }));
                        }}
                        className="p-4 rounded-2xl border text-left space-y-2 transition-all"
                        style={{
                          borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                          backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                        }}
                      >
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center"
                          style={{
                            backgroundColor: active ? 'var(--color-primary)' : 'var(--color-surface-elevated)',
                            color: active ? 'var(--color-primary-foreground)' : 'var(--color-text-primary)',
                          }}
                        >
                          <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                        </div>
                        <p className="text-sm font-semibold">{opt.title}</p>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-muted)' }}>
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. TYPOGRAPHY SECTION */}
            {section === 'typography' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold">Tipografi Antarmuka</h3>
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Font dimuat on-demand saat dipilih. Tipografi resmi PDF Invoice &amp; Kwitansi tidak akan terpengaruh.
                  </p>
                </div>

                {/* Font Family Grid with real multi-line previews */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {FONT_LIST.map((font) => {
                    const active = draft.typography.fontFamily === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => {
                          ensureGoogleFontLoaded(font.id);
                          updateDraft((p) => ({
                            ...p,
                            typography: { ...p.typography, fontFamily: font.id },
                          }));
                        }}
                        className="p-3 rounded-xl border text-left space-y-1.5 transition-all"
                        style={{
                          borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                          backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{font.name}</span>
                          <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                            {font.tagline}
                          </span>
                        </div>
                        <div style={{ fontFamily: font.cssFamily }} className="space-y-0.5">
                          <p className="text-sm font-semibold leading-tight">
                            Notara — Workspace Digital Notaris
                          </p>
                          <p className="text-xs tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
                            INV/2026/12/018 · Rp 15.750.000
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Font Size & Weight */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Ukuran Teks</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'small', label: 'Small' },
                          { id: 'default', label: 'Default' },
                          { id: 'large', label: 'Large' },
                          { id: 'extra-large', label: 'Extra Large' },
                        ] as Array<{ id: FontSizeScale; label: string }>
                      ).map((sz) => (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              typography: { ...p.typography, fontSize: sz.id },
                            }))
                          }
                          className="h-9 rounded-xl border text-xs font-medium"
                          style={{
                            borderColor:
                              draft.typography.fontSize === sz.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border)',
                            backgroundColor:
                              draft.typography.fontSize === sz.id
                                ? 'var(--color-primary-soft)'
                                : 'transparent',
                          }}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Ketebalan Font</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'standard', label: 'Standard' },
                          { id: 'medium', label: 'Medium' },
                          { id: 'strong', label: 'Strong' },
                        ] as Array<{ id: FontWeightScale; label: string }>
                      ).map((wt) => (
                        <button
                          key={wt.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              typography: { ...p.typography, fontWeight: wt.id },
                            }))
                          }
                          className="h-9 rounded-xl border text-xs font-medium"
                          style={{
                            borderColor:
                              draft.typography.fontWeight === wt.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border)',
                            backgroundColor:
                              draft.typography.fontWeight === wt.id
                                ? 'var(--color-primary-soft)'
                                : 'transparent',
                          }}
                        >
                          {wt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 5. LAYOUT & COMPONENTS SECTION */}
            {section === 'layout' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold">Gaya Layout &amp; Komponen UI</h3>
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Sesuaikan bentuk kartu, gaya permukaan, kepadatan ruang, sidebar, header, dan tombol.
                  </p>
                </div>

                {/* Card Radius */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold">Bentuk Sudut Kartu (Card Radius)</p>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'theme-default', label: 'Ikuti Theme' },
                        { id: 'standard', label: 'Standard' },
                        { id: 'rounded', label: 'Rounded' },
                        { id: 'extra-rounded', label: 'Extra Rounded' },
                        { id: 'soft-bubble', label: 'Soft Bubble' },
                      ] as Array<{ id: CardRadiusOption; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            components: { ...p.components, cardRadius: opt.id },
                          }))
                        }
                        className="px-3 py-1.5 rounded-xl border text-xs font-medium"
                        style={{
                          borderColor:
                            draft.components.cardRadius === opt.id
                              ? 'var(--color-primary)'
                              : 'var(--color-border)',
                          backgroundColor:
                            draft.components.cardRadius === opt.id
                              ? 'var(--color-primary-soft)'
                              : 'transparent',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Card Style */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold">Gaya Kartu (Card Style)</p>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'theme-default', label: 'Ikuti Theme' },
                        { id: 'flat', label: 'Flat' },
                        { id: 'bordered', label: 'Bordered' },
                        { id: 'soft-shadow', label: 'Soft Shadow' },
                        { id: 'elevated', label: 'Elevated' },
                        { id: 'glass', label: 'Glass' },
                      ] as Array<{ id: CardStyleOption; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            components: { ...p.components, cardStyle: opt.id },
                          }))
                        }
                        className="px-3 py-1.5 rounded-xl border text-xs font-medium"
                        style={{
                          borderColor:
                            draft.components.cardStyle === opt.id
                              ? 'var(--color-primary)'
                              : 'var(--color-border)',
                          backgroundColor:
                            draft.components.cardStyle === opt.id
                              ? 'var(--color-primary-soft)'
                              : 'transparent',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Button Style & Layout Density */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Gaya Tombol</p>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'theme-default', label: 'Ikuti Theme' },
                          { id: 'standard', label: 'Standard' },
                          { id: 'rounded', label: 'Rounded' },
                          { id: 'pill', label: 'Pill' },
                          { id: 'soft', label: 'Soft' },
                        ] as Array<{ id: ButtonStyleOption; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              components: { ...p.components, buttonStyle: opt.id },
                            }))
                          }
                          className="px-3 py-1.5 rounded-xl border text-xs font-medium"
                          style={{
                            borderColor:
                              draft.components.buttonStyle === opt.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border)',
                            backgroundColor:
                              draft.components.buttonStyle === opt.id
                                ? 'var(--color-primary-soft)'
                                : 'transparent',
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Kepadatan Tata Letak (Density)</p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'compact', label: 'Compact' },
                          { id: 'comfortable', label: 'Comfortable' },
                          { id: 'spacious', label: 'Spacious' },
                        ] as Array<{ id: LayoutDensity; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              components: { ...p.components, layoutDensity: opt.id },
                            }))
                          }
                          className="h-9 rounded-xl border text-xs font-medium"
                          style={{
                            borderColor:
                              draft.components.layoutDensity === opt.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border)',
                            backgroundColor:
                              draft.components.layoutDensity === opt.id
                                ? 'var(--color-primary-soft)'
                                : 'transparent',
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Sidebar Style & Header Style */}
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Gaya Sidebar (Desktop)</p>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'standard', label: 'Standard' },
                          { id: 'compact', label: 'Compact' },
                          { id: 'icon-only', label: 'Icon Only' },
                          { id: 'rounded', label: 'Rounded' },
                          { id: 'floating', label: 'Floating' },
                        ] as Array<{ id: SidebarStyleOption; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              components: { ...p.components, sidebarStyle: opt.id },
                            }))
                          }
                          className="px-3 py-1.5 rounded-xl border text-xs font-medium"
                          style={{
                            borderColor:
                              draft.components.sidebarStyle === opt.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border)',
                            backgroundColor:
                              draft.components.sidebarStyle === opt.id
                                ? 'var(--color-primary-soft)'
                                : 'transparent',
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Gaya Header</p>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'theme-default', label: 'Ikuti Theme' },
                          { id: 'standard', label: 'Standard' },
                          { id: 'solid', label: 'Solid Color' },
                          { id: 'gradient', label: 'Gradient' },
                          { id: 'minimal', label: 'Minimal' },
                          { id: 'decorative', label: 'Decorative' },
                          { id: 'glass', label: 'Glass' },
                        ] as Array<{ id: HeaderStyleOption; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              components: { ...p.components, headerStyle: opt.id },
                            }))
                          }
                          className="px-3 py-1.5 rounded-xl border text-xs font-medium"
                          style={{
                            borderColor:
                              draft.components.headerStyle === opt.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border)',
                            backgroundColor:
                              draft.components.headerStyle === opt.id
                                ? 'var(--color-primary-soft)'
                                : 'transparent',
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 6. MASCOT & DECORATION SECTION */}
            {section === 'mascot' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold">Mascot &amp; Pendamping Workspace</h3>
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      Opsional (default mati). Mascot hanya tampil di area dekoratif dan tidak pernah muncul di PDF resmi.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold shrink-0">
                    <input
                      type="checkbox"
                      checked={draft.mascot.enabled}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          mascot: {
                            ...p.mascot,
                            enabled: e.target.checked,
                            mascotId:
                              e.target.checked && p.mascot.mascotId === 'none'
                                ? 'bunny'
                                : p.mascot.mascotId,
                          },
                        }))
                      }
                      className="rounded accent-[var(--color-primary)]"
                    />
                    <span>Aktifkan Mascot</span>
                  </label>
                </div>

                {/* 8 SVG Characters + None */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {MASCOT_LIST.map((m) => {
                    const active =
                      m.id === 'none'
                        ? !draft.mascot.enabled || draft.mascot.mascotId === 'none'
                        : draft.mascot.enabled && draft.mascot.mascotId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            mascot: {
                              ...p.mascot,
                              enabled: m.id !== 'none',
                              mascotId: m.id,
                            },
                          }))
                        }
                        className="p-2.5 rounded-xl border flex flex-col items-center gap-1.5 text-center transition-all"
                        style={{
                          borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                          backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                        }}
                      >
                        {m.id === 'none' ? (
                          <div className="w-11 h-11 rounded-full border border-dashed flex items-center justify-center text-xs">
                            <X className="w-4 h-4" aria-hidden="true" />
                          </div>
                        ) : (
                          <NotaraMascot
                            mascotId={m.id}
                            expression="happy"
                            size={44}
                            accentColor={draft.mascot.accentColor || draftColorInfo.primaryHex}
                          />
                        )}
                        <span className="text-[11px] font-semibold leading-tight">{m.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Mascot Customization */}
                {draft.mascot.enabled && draft.mascot.mascotId !== 'none' && (
                  <div className="space-y-4 pt-3 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--color-text-muted)' }}>
                          Nama Mascot
                        </label>
                        <input
                          type="text"
                          maxLength={32}
                          value={draft.mascot.mascotName}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              mascot: { ...p.mascot, mascotName: e.target.value },
                            }))
                          }
                          placeholder="Notara Buddy"
                          className="w-full h-9 px-3 rounded-xl border text-xs"
                          style={{
                            backgroundColor: 'var(--color-input)',
                            borderColor: 'var(--color-border)',
                          }}
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--color-text-muted)' }}>
                          Ukuran Mascot
                        </label>
                        <select
                          value={draft.mascot.size}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              mascot: { ...p.mascot, size: e.target.value as MascotSize },
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-xl border text-xs"
                          style={{
                            backgroundColor: 'var(--color-input)',
                            borderColor: 'var(--color-border)',
                          }}
                        >
                          <option value="small">Kecil (Small)</option>
                          <option value="medium">Sedang (Medium)</option>
                          <option value="large">Besar (Large)</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--color-text-muted)' }}>
                          Frekuensi Kemunculan
                        </label>
                        <select
                          value={draft.mascot.frequency}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              mascot: { ...p.mascot, frequency: e.target.value as MascotFrequency },
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-xl border text-xs"
                          style={{
                            backgroundColor: 'var(--color-input)',
                            borderColor: 'var(--color-border)',
                          }}
                        >
                          <option value="always">Selalu Tampil</option>
                          <option value="balanced">Seimbang</option>
                          <option value="minimal">Minimal</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--color-text-muted)' }}>
                          Posisi Preferensi
                        </label>
                        <select
                          value={draft.mascot.position}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              mascot: { ...p.mascot, position: e.target.value as MascotPosition },
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-xl border text-xs"
                          style={{
                            backgroundColor: 'var(--color-input)',
                            borderColor: 'var(--color-border)',
                          }}
                        >
                          <option value="bottom-right">Kanan Bawah</option>
                          <option value="bottom-left">Kiri Bawah</option>
                          <option value="top-right">Kanan Atas</option>
                        </select>
                      </div>

                      <div className="flex items-end gap-3">
                        <div className="flex-1">
                          <label className="text-[11px] font-medium block mb-1" style={{ color: 'var(--color-text-muted)' }}>
                            Warna Aksen Mascot
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={draft.mascot.accentColor || draftColorInfo.primaryHex}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  mascot: { ...p.mascot, accentColor: e.target.value },
                                }))
                              }
                              className="w-9 h-9 rounded-lg border p-0.5"
                              style={{ borderColor: 'var(--color-border)' }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  mascot: { ...p.mascot, accentColor: null },
                                }))
                              }
                              className="h-9 px-2.5 rounded-lg border text-[11px]"
                              style={{ borderColor: 'var(--color-border)' }}
                            >
                              Ikuti Warna Tema
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Per-Location Toggles */}
                    <div className="space-y-2">
                      <p className="text-xs font-semibold">Lokasi Kemunculan Mascot</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                        {(
                          [
                            { key: 'welcomeBanner', label: 'Banner Selamat Datang' },
                            { key: 'dashboard', label: 'Invoice & Kwitansi' },
                            { key: 'sidebar', label: 'Footer Sidebar' },
                            { key: 'emptyState', label: 'Empty State' },
                            { key: 'successState', label: 'Notifikasi Sukses' },
                            { key: 'workManagement', label: 'Work Management' },
                            { key: 'calendar', label: 'Kalender' },
                            { key: 'financialDashboard', label: 'Dasbor Keuangan' },
                            { key: 'loadingState', label: 'Loading State' },
                          ] as const
                        ).map((loc) => (
                          <label
                            key={loc.key}
                            className="flex items-center gap-2 px-2.5 py-2 rounded-xl border cursor-pointer"
                            style={{ borderColor: 'var(--color-border)' }}
                          >
                            <input
                              type="checkbox"
                              checked={draft.mascot.placements[loc.key]}
                              onChange={(e) =>
                                updateDraft((p) => ({
                                  ...p,
                                  mascot: {
                                    ...p.mascot,
                                    placements: {
                                      ...p.mascot.placements,
                                      [loc.key]: e.target.checked,
                                    },
                                  },
                                }))
                              }
                              className="rounded accent-[var(--color-primary)]"
                            />
                            <span className="truncate">{loc.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Decoration Intensity */}
                <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <p className="text-xs font-semibold">Intensitas Dekorasi Workspace</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'none', label: 'None (Bersih)' },
                        { id: 'subtle', label: 'Subtle' },
                        { id: 'playful', label: 'Playful' },
                        { id: 'full', label: 'Full' },
                      ] as Array<{ id: DecorationIntensity; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            decoration: {
                              ...p.decoration,
                              intensity: opt.id,
                              backgroundDecoration: opt.id !== 'none',
                              stickers: opt.id === 'playful' || opt.id === 'full',
                              decorativeIllustrations: opt.id !== 'none',
                            },
                          }))
                        }
                        className="h-9 rounded-xl border text-xs font-medium"
                        style={{
                          borderColor:
                            draft.decoration.intensity === opt.id
                              ? 'var(--color-primary)'
                              : 'var(--color-border)',
                          backgroundColor:
                            draft.decoration.intensity === opt.id
                              ? 'var(--color-primary-soft)'
                              : 'transparent',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 7. BACKGROUND WORKSPACE SECTION */}
            {section === 'background' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold">Background Workspace</h3>
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Pilih latar solid, gradien, 15 pola vektor ringan, galeri kurasi, atau unggah foto kustom (maks. 5 MB).
                  </p>
                </div>

                {/* Background Type Selector */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'theme-default', label: 'Default Theme' },
                      { id: 'solid', label: 'Solid Color' },
                      { id: 'gradient', label: 'Gradient' },
                      { id: 'pattern', label: 'Pola (15)' },
                      { id: 'gallery', label: 'Galeri Latar' },
                      { id: 'custom-image', label: 'Unggah Foto' },
                    ] as const
                  ).map((bt) => (
                    <button
                      key={bt.id}
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          background: { ...p.background, type: bt.id },
                        }))
                      }
                      className="px-3 py-1.5 rounded-xl border text-xs font-semibold"
                      style={{
                        borderColor:
                          draft.background.type === bt.id
                            ? 'var(--color-primary)'
                            : 'var(--color-border)',
                        backgroundColor:
                          draft.background.type === bt.id
                            ? 'var(--color-primary)'
                            : 'transparent',
                        color:
                          draft.background.type === bt.id
                            ? 'var(--color-primary-foreground)'
                            : 'var(--color-text-secondary)',
                      }}
                    >
                      {bt.label}
                    </button>
                  ))}
                </div>

                {/* Solid Color Options */}
                {draft.background.type === 'solid' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SOLID_BACKGROUND_PRESETS.map((sp) => {
                        const active = draft.background.solidColor === sp.hex;
                        return (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                background: { ...p.background, solidColor: sp.hex },
                              }))
                            }
                            className="flex items-center gap-2 p-2 rounded-xl border text-xs font-medium"
                            style={{
                              borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                            }}
                          >
                            <span
                              className="w-5 h-5 rounded-md border shrink-0"
                              style={{
                                backgroundColor: sp.hex || '#F3F6F9',
                                borderColor: 'rgba(0,0,0,0.12)',
                              }}
                            />
                            <span className="truncate">{sp.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span>Warna Kustom:</span>
                      <input
                        type="color"
                        value={draft.background.solidColor || '#F3F6F9'}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            background: { ...p.background, solidColor: e.target.value },
                          }))
                        }
                        className="w-9 h-8 rounded-lg border p-0.5"
                      />
                    </div>
                  </div>
                )}

                {/* Gradient Options */}
                {draft.background.type === 'gradient' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {GRADIENT_PRESETS.map((gp) => {
                        const active = draft.background.gradientId === gp.id;
                        return (
                          <button
                            key={gp.id}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                background: {
                                  ...p.background,
                                  gradientId: gp.id,
                                  gradientDirection: gp.direction,
                                  gradientStartColor: gp.start,
                                  gradientMiddleColor: gp.middle || null,
                                  gradientEndColor: gp.end,
                                },
                              }))
                            }
                            className="p-2 rounded-xl border text-left space-y-1.5"
                            style={{
                              borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                            }}
                          >
                            <div
                              className="h-10 rounded-lg border"
                              style={{
                                background: `linear-gradient(${gp.direction}deg, ${[gp.start, gp.middle, gp.end].filter(Boolean).join(', ')})`,
                                borderColor: 'rgba(0,0,0,0.08)',
                              }}
                            />
                            <p className="text-[11px] font-semibold truncate">{gp.name}</p>
                          </button>
                        );
                      })}
                    </div>

                    {/* Gradient Customizer */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--color-divider)' }}>
                      <div>
                        <label className="block mb-1">Arah ({draft.background.gradientDirection}°)</label>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={draft.background.gradientDirection}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                gradientId: 'custom',
                                gradientDirection: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block mb-1">
                          Opasitas ({Math.round(draft.background.gradientOpacity * 100)}%)
                        </label>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={Math.round(draft.background.gradientOpacity * 100)}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                gradientOpacity: Number(e.target.value) / 100,
                              },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <input
                          type="color"
                          aria-label="Warna awal gradien"
                          value={draft.background.gradientStartColor || '#FFE4EC'}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                gradientId: 'custom',
                                gradientStartColor: e.target.value,
                              },
                            }))
                          }
                          className="w-8 h-8 rounded border"
                        />
                        <input
                          type="color"
                          aria-label="Warna akhir gradien"
                          value={draft.background.gradientEndColor || '#E0F2FE'}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                gradientId: 'custom',
                                gradientEndColor: e.target.value,
                              },
                            }))
                          }
                          className="w-8 h-8 rounded border"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* 15 SVG Patterns */}
                {draft.background.type === 'pattern' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {PATTERN_LIST.map((pat) => {
                        const active = draft.background.patternId === pat.id;
                        return (
                          <button
                            key={pat.id}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                background: { ...p.background, patternId: pat.id },
                              }))
                            }
                            className="px-2.5 py-2 rounded-xl border text-[11px] font-medium truncate"
                            style={{
                              borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                              backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                            }}
                          >
                            {pat.name}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block mb-1">
                          Opasitas ({Math.round(draft.background.patternOpacity * 100)}%)
                        </label>
                        <input
                          type="range"
                          min={2}
                          max={35}
                          value={Math.round(draft.background.patternOpacity * 100)}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                patternOpacity: Number(e.target.value) / 100,
                              },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block mb-1">
                          Skala ({draft.background.patternScale.toFixed(1)}x)
                        </label>
                        <input
                          type="range"
                          min={5}
                          max={20}
                          value={Math.round(draft.background.patternScale * 10)}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                patternScale: Number(e.target.value) / 10,
                              },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block mb-1">
                          Jarak ({draft.background.patternSpacing}px)
                        </label>
                        <input
                          type="range"
                          min={16}
                          max={64}
                          value={draft.background.patternSpacing}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                patternSpacing: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* 10-Category Background Gallery */}
                {draft.background.type === 'gallery' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1">
                      {GALLERY_CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setGalleryCategory(cat.id)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-medium"
                          style={{
                            backgroundColor:
                              galleryCategory === cat.id
                                ? 'var(--color-primary-soft)'
                                : 'transparent',
                            color:
                              galleryCategory === cat.id
                                ? 'var(--color-primary-text)'
                                : 'var(--color-text-muted)',
                          }}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {filteredGallery.map((item) => {
                        const active = draft.background.galleryItemId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              updateDraft((p) => ({
                                ...p,
                                background: { ...p.background, galleryItemId: item.id },
                              }))
                            }
                            className="p-2 rounded-xl border text-left space-y-1.5"
                            style={{
                              borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                            }}
                          >
                            <div
                              className="h-14 rounded-lg border"
                              style={{
                                background: resolvedMode === 'dark' ? item.darkCss : item.lightCss,
                                borderColor: 'rgba(0,0,0,0.08)',
                              }}
                            />
                            <p className="text-[11px] font-semibold truncate">{item.name}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Custom Background Image Upload (Hybrid Storage up to 5 MB) */}
                {draft.background.type === 'custom-image' && (
                  <div className="space-y-4">
                    <div
                      className="rounded-xl border border-dashed p-4 flex flex-col sm:flex-row items-center justify-between gap-3"
                      style={{
                        borderColor: 'var(--color-border-tint)',
                        backgroundColor: 'var(--color-surface-elevated)',
                      }}
                    >
                      <div className="space-y-0.5 text-center sm:text-left">
                        <p className="text-xs font-semibold">Unggah Gambar Background Kustom</p>
                        <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                          Format JPG, PNG, atau WEBP (maks. 5 MB). Disimpan privat per akun dengan Hybrid Storage.
                        </p>
                      </div>
                      <input
                        ref={bgFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleUploadCustomBackground}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingBg}
                        onClick={() => bgFileInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                        style={{
                          backgroundColor: 'var(--color-primary)',
                          color: 'var(--color-primary-foreground)',
                        }}
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{uploadingBg ? 'Mengunggah...' : 'Pilih Gambar'}</span>
                      </button>
                    </div>

                    {bgUploadMsg && (
                      <p
                        className={`text-xs ${
                          bgUploadMsg.type === 'ok' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {bgUploadMsg.text}
                      </p>
                    )}

                    {/* Uploaded Assets List */}
                    {bundle.assets.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {bundle.assets.map((asset) => {
                          const active = draft.background.customAssetId === asset.id;
                          const thumbUrl = assetUrlMap[asset.id];
                          return (
                            <div
                              key={asset.id}
                              className="rounded-xl border p-2 space-y-1.5"
                              style={{
                                borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft((p) => ({
                                    ...p,
                                    background: {
                                      ...p.background,
                                      type: 'custom-image',
                                      customAssetId: asset.id,
                                    },
                                  }))
                                }
                                className="w-full h-16 rounded-lg overflow-hidden bg-slate-100 block"
                              >
                                {thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt={asset.fileName}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">
                                    Memuat...
                                  </div>
                                )}
                              </button>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[11px] font-medium truncate">{asset.fileName}</span>
                                <button
                                  type="button"
                                  disabled={deletingAssetId === asset.id}
                                  onClick={() => void handleDeleteBackgroundAsset(asset)}
                                  aria-label={`Hapus ${asset.fileName}`}
                                  className="text-red-600 hover:bg-red-500/10 p-1 rounded-md shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Image Controls: Fit, Position, Blur, Overlay, Brightness, Contrast */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--color-divider)' }}>
                      <div>
                        <label className="block mb-1">
                          Opasitas Overlay Readability ({Math.round(draft.background.overlayOpacity * 100)}%)
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={85}
                          value={Math.round(draft.background.overlayOpacity * 100)}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                overlayOpacity: Number(e.target.value) / 100,
                              },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block mb-1">
                          Intensitas Blur ({draft.background.blurIntensity}px)
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={16}
                          value={draft.background.blurIntensity}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: { ...p.background, blurIntensity: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block mb-1">
                          Kecerahan ({Math.round(draft.background.imageBrightness * 100)}%)
                        </label>
                        <input
                          type="range"
                          min={50}
                          max={140}
                          value={Math.round(draft.background.imageBrightness * 100)}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              background: {
                                ...p.background,
                                imageBrightness: Number(e.target.value) / 100,
                              },
                            }))
                          }
                          className="w-full accent-[var(--color-primary)]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block mb-1">Fit</label>
                          <select
                            value={draft.background.imageFit}
                            onChange={(e) =>
                              updateDraft((p) => ({
                                ...p,
                                background: {
                                  ...p.background,
                                  imageFit: e.target.value as 'cover' | 'contain',
                                },
                              }))
                            }
                            className="w-full h-8 px-2 rounded-lg border text-xs"
                            style={{ backgroundColor: 'var(--color-input)', borderColor: 'var(--color-border)' }}
                          >
                            <option value="cover">Cover</option>
                            <option value="contain">Contain</option>
                          </select>
                        </div>
                        <div>
                          <label className="block mb-1">Posisi</label>
                          <select
                            value={draft.background.imagePosition}
                            onChange={(e) =>
                              updateDraft((p) => ({
                                ...p,
                                background: {
                                  ...p.background,
                                  imagePosition: e.target.value as AppearanceConfigPayload['background']['imagePosition'],
                                },
                              }))
                            }
                            className="w-full h-8 px-2 rounded-lg border text-xs"
                            style={{ backgroundColor: 'var(--color-input)', borderColor: 'var(--color-border)' }}
                          >
                            <option value="center">Tengah</option>
                            <option value="top">Atas</option>
                            <option value="bottom">Bawah</option>
                            <option value="left">Kiri</option>
                            <option value="right">Kanan</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 8. ANIMATION & CELEBRATION SECTION */}
            {section === 'animation' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold">Animasi &amp; Efek Perayaan</h3>
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Hormati preferensi reduced motion. Efek perayaan hanya muncul setelah penyimpanan berhasil tanpa menghalangi kerja.
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold">Level Animasi Antarmuka</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'off', label: 'Off' },
                        { id: 'reduced', label: 'Reduced' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'playful', label: 'Playful' },
                      ] as Array<{ id: AnimationMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            animation: { ...p.animation, mode: m.id },
                          }))
                        }
                        className="h-9 rounded-xl border text-xs font-medium"
                        style={{
                          borderColor:
                            draft.animation.mode === m.id
                              ? 'var(--color-primary)'
                              : 'var(--color-border)',
                          backgroundColor:
                            draft.animation.mode === m.id
                              ? 'var(--color-primary-soft)'
                              : 'transparent',
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={draft.animation.mascotAnimation}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          animation: { ...p.animation, mascotAnimation: e.target.checked },
                        }))
                      }
                      className="rounded accent-[var(--color-primary)]"
                    />
                    <span>Animasi Mascot Halus</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={draft.animation.chartAnimation}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          animation: { ...p.animation, chartAnimation: e.target.checked },
                        }))
                      }
                      className="rounded accent-[var(--color-primary)]"
                    />
                    <span>Animasi Grafik</span>
                  </label>
                </div>

                <div className="space-y-3 pt-3 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={draft.animation.celebrationEnabled}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            animation: { ...p.animation, celebrationEnabled: e.target.checked },
                          }))
                        }
                        className="rounded accent-[var(--color-primary)]"
                      />
                      <span>Aktifkan Efek Perayaan (Finalisasi Invoice, Pembayaran, Pekerjaan Selesai)</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        triggerCelebration({
                          title: 'Pratinjau Efek Perayaan!',
                          subtitle: 'Efek ringan ini tampil setelah aksi penting berhasil tersimpan.',
                          effectOverride: draft.animation.celebrationEffect,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap"
                      style={{
                        borderColor: 'var(--color-primary)',
                        color: 'var(--color-primary-text)',
                      }}
                    >
                      Uji Efek
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {CELEBRATION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            animation: {
                              ...p.animation,
                              celebrationEnabled: true,
                              celebrationEffect: opt.id,
                            },
                          }))
                        }
                        className="px-3 py-2 rounded-xl border text-xs font-medium text-left"
                        style={{
                          borderColor:
                            draft.animation.celebrationEffect === opt.id
                              ? 'var(--color-primary)'
                              : 'var(--color-border)',
                          backgroundColor:
                            draft.animation.celebrationEffect === opt.id
                              ? 'var(--color-primary-soft)'
                              : 'transparent',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 9. SEASONAL COLLECTION SECTION */}
            {section === 'seasonal' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold">Edisi Musiman &amp; Momen Spesial (Opt-In)</h3>
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      Default selalu mati dan tidak pernah aktif otomatis tanpa pilihan Anda.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold shrink-0">
                    <input
                      type="checkbox"
                      checked={draft.seasonal.enabled}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          seasonal: {
                            ...p.seasonal,
                            enabled: e.target.checked,
                            collectionId:
                              e.target.checked && !p.seasonal.collectionId
                                ? 'ramadan-eid'
                                : p.seasonal.collectionId,
                          },
                        }))
                      }
                      className="rounded accent-[var(--color-primary)]"
                    />
                    <span>Aktifkan Edisi Musiman</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SEASONAL_COLLECTION_LIST.map((sc) => {
                    const active = draft.seasonal.enabled && draft.seasonal.collectionId === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            seasonal: {
                              ...p.seasonal,
                              enabled: true,
                              collectionId: sc.id,
                            },
                          }))
                        }
                        className="p-3 rounded-xl border text-left space-y-1.5"
                        style={{
                          borderColor: active ? 'var(--color-primary)' : 'var(--color-border)',
                          backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{sc.name}</span>
                          <div className="flex items-center gap-1">
                            {[sc.accentHex, sc.secondaryHex].map((hx) => (
                              <span
                                key={hx}
                                className="w-3 h-3 rounded-full"
                                style={{ backgroundColor: hx }}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-[11px] leading-snug" style={{ color: 'var(--color-text-muted)' }}>
                          {sc.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {draft.seasonal.enabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t text-xs" style={{ borderColor: 'var(--color-divider)' }}>
                    <div>
                      <label className="block mb-1 font-medium">Intensitas Ornamen</label>
                      <select
                        value={draft.seasonal.intensity}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            seasonal: {
                              ...p.seasonal,
                              intensity: e.target.value as DecorationIntensity,
                            },
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border text-xs"
                        style={{ backgroundColor: 'var(--color-input)', borderColor: 'var(--color-border)' }}
                      >
                        <option value="subtle">Subtle (Halus)</option>
                        <option value="playful">Playful</option>
                        <option value="full">Full</option>
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">Jadwal Mulai (Opsional)</label>
                      <input
                        type="date"
                        value={draft.seasonal.scheduleStartDate || ''}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            seasonal: {
                              ...p.seasonal,
                              autoSchedule: Boolean(e.target.value || p.seasonal.scheduleEndDate),
                              scheduleStartDate: e.target.value || null,
                            },
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border text-xs"
                        style={{ backgroundColor: 'var(--color-input)', borderColor: 'var(--color-border)' }}
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-medium">Jadwal Selesai (Opsional)</label>
                      <input
                        type="date"
                        value={draft.seasonal.scheduleEndDate || ''}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            seasonal: {
                              ...p.seasonal,
                              autoSchedule: Boolean(p.seasonal.scheduleStartDate || e.target.value),
                              scheduleEndDate: e.target.value || null,
                            },
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border text-xs"
                        style={{ backgroundColor: 'var(--color-input)', borderColor: 'var(--color-border)' }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 10. PRESETS & SMART RECOMMENDATIONS SECTION */}
            {section === 'presets' && (
              <div className="space-y-6">
                {/* My Saved Presets */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">Preset Saya ({bundle.presets.length})</h3>
                      <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        Simpan kombinasi favorit Anda untuk berganti suasana kerja dalam satu klik.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPresetModalOpen(true)}
                      className="h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      style={{
                        backgroundColor: 'var(--color-primary)',
                        color: 'var(--color-primary-foreground)',
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Simpan Preset Baru</span>
                    </button>
                  </div>

                  {bundle.presets.length === 0 ? (
                    <div
                      className="rounded-xl border border-dashed p-5 text-center text-xs"
                      style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                    >
                      Belum ada preset tersimpan. Atur tampilan favorit Anda lalu klik <strong>Simpan Preset Baru</strong>.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {bundle.presets.map((preset) => (
                        <div
                          key={preset.id}
                          className="rounded-xl border p-3 space-y-2.5"
                          style={{
                            borderColor:
                              activePresetId === preset.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border)',
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-7 h-7 rounded-lg shrink-0 border"
                                style={{
                                  backgroundColor: preset.thumbnail.primaryColor,
                                  borderColor: 'rgba(0,0,0,0.1)',
                                }}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate flex items-center gap-1">
                                  <span>{preset.name}</span>
                                  {preset.isDefault && (
                                    <Star className="w-3 h-3 fill-amber-400 text-amber-500 shrink-0" aria-hidden="true" />
                                  )}
                                </p>
                                <p className="text-[10px] truncate" style={{ color: 'var(--color-text-muted)' }}>
                                  {preset.description || `${THEME_REGISTRY[preset.config.themeId]?.name} · ${preset.config.appearanceMode}`}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={presetBusyId === preset.id}
                              onClick={() => void handleToggleFavoritePreset(preset)}
                              aria-label="Favoritkan preset"
                              className="p-1 rounded-lg hover:bg-slate-500/10"
                            >
                              <Heart
                                className={`w-3.5 h-3.5 ${
                                  preset.isFavorite ? 'fill-pink-500 text-pink-500' : ''
                                }`}
                              />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleApplyPreset(preset.config, preset.id)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--color-primary)',
                                color: 'var(--color-primary-foreground)',
                              }}
                            >
                              Terapkan
                            </button>
                            <button
                              type="button"
                              disabled={presetBusyId === preset.id}
                              onClick={() => void handleSetDefaultPreset(preset)}
                              className="px-2 py-1 rounded-lg border text-[11px]"
                              style={{ borderColor: 'var(--color-border)' }}
                            >
                              Jadikan Default
                            </button>
                            <button
                              type="button"
                              disabled={presetBusyId === preset.id}
                              onClick={() => void handleUpdatePresetWithDraft(preset)}
                              title="Perbarui preset ini dengan konfigurasi draf saat ini"
                              className="px-2 py-1 rounded-lg border text-[11px]"
                              style={{ borderColor: 'var(--color-border)' }}
                            >
                              Perbarui
                            </button>
                            <button
                              type="button"
                              disabled={presetBusyId === preset.id}
                              onClick={() => void handleDuplicatePreset(preset)}
                              aria-label="Duplikat preset"
                              className="p-1 rounded-lg border"
                              style={{ borderColor: 'var(--color-border)' }}
                            >
                              <Copy className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={presetBusyId === preset.id}
                              onClick={() => void handleDeletePreset(preset.id)}
                              aria-label="Hapus preset"
                              className="p-1 rounded-lg border text-red-600"
                              style={{ borderColor: 'var(--color-border)' }}
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 6 Starter Presets */}
                <div className="space-y-2.5 pt-4 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <h4 className="text-xs font-semibold">Starter Presets Bawaan Notara</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {STARTER_PRESETS.map((sp) => {
                      const primaryHex =
                        COLOR_SCHEME_REGISTRY[
                          sp.config.colorSchemeId === 'custom'
                            ? 'notary-teal'
                            : sp.config.colorSchemeId
                        ]?.primary || '#12695E';
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => handleApplyPreset(sp.config, null)}
                          className="p-3 rounded-xl border text-left flex items-center gap-3 hover:shadow-xs transition-all"
                          style={{ borderColor: 'var(--color-border)' }}
                        >
                          <span
                            className="w-8 h-8 rounded-xl shrink-0"
                            style={{ backgroundColor: primaryHex }}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{sp.name}</p>
                            <p className="text-[11px] line-clamp-1" style={{ color: 'var(--color-text-muted)' }}>
                              {sp.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5 Curated Smart Recommendations Collections */}
                <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--color-divider)' }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold">Rekomendasi Kombinasi Kurasi</h4>
                    <div className="flex flex-wrap gap-1">
                      {REC_COLLECTIONS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setRecFilter(col)}
                          className="px-2 py-1 rounded-lg text-[10px] font-medium"
                          style={{
                            backgroundColor:
                              recFilter === col ? 'var(--color-primary-soft)' : 'transparent',
                            color:
                              recFilter === col
                                ? 'var(--color-primary-text)'
                                : 'var(--color-text-muted)',
                          }}
                        >
                          {col.replace(' Collection', '')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredRecommendations.map((rec) => {
                      const hex =
                        COLOR_SCHEME_REGISTRY[
                          rec.config.colorSchemeId === 'custom'
                            ? 'notary-teal'
                            : rec.config.colorSchemeId
                        ]?.primary || '#12695E';
                      return (
                        <div
                          key={rec.id}
                          className="p-2.5 rounded-xl border flex items-center justify-between gap-2"
                          style={{ borderColor: 'var(--color-border)' }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-6 h-6 rounded-full shrink-0"
                              style={{ backgroundColor: hex }}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{rec.name}</p>
                              <p className="text-[10px] truncate" style={{ color: 'var(--color-text-muted)' }}>
                                {rec.subtitle}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(rec.config, null)}
                            className="px-2.5 py-1 rounded-lg border text-[11px] font-medium shrink-0"
                            style={{
                              borderColor: 'var(--color-primary)',
                              color: 'var(--color-primary-text)',
                            }}
                          >
                            Coba
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Sticky Live Workspace Preview & Action Bar (Desktop) */}
        <aside className="hidden xl:block xl:col-span-5 xl:sticky xl:top-20 space-y-4">
          <div
            className="rounded-2xl border p-4 space-y-4"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Live Preview Terisolasi</h3>
                <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  Perubahan hanya diterapkan ke workspace setelah Anda simpan.
                </p>
              </div>
              {isDirty && (
                <span className="text-[11px] font-semibold text-amber-600 whitespace-nowrap">
                  Belum disimpan
                </span>
              )}
            </div>

            <LiveWorkspacePreview
              config={draft}
              systemPrefersDark={osPrefersDark}
              customImageUrl={draftCustomBgUrl}
            />

            {/* Primary Save & Preview Actions */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-divider)' }}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving || !isDirty}
                  onClick={() => void handleSaveChanges()}
                  className="flex-1 h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--color-primary)',
                    color: 'var(--color-primary-foreground)',
                  }}
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleTempPreview}
                  className="h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  style={{
                    borderColor: isTempPreviewActive ? 'var(--color-primary)' : 'var(--color-border)',
                    backgroundColor: isTempPreviewActive ? 'var(--color-primary-soft)' : 'transparent',
                    color: isTempPreviewActive ? 'var(--color-primary-text)' : 'var(--color-text-primary)',
                  }}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isTempPreviewActive ? 'Tutup Uji' : 'Pratinjau di Workspace'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!isDirty}
                    onClick={handleCancelChanges}
                    className="h-8 px-2.5 rounded-lg border text-xs font-medium disabled:opacity-45"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => setPresetModalOpen(true)}
                    className="h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Simpan Preset</span>
                  </button>
                </div>

                {/* Granular Reset Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setResetMenuOpen((v) => !v)}
                    className="h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 text-red-600"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                  {resetMenuOpen && (
                    <div
                      className="absolute right-0 bottom-10 w-52 rounded-xl border shadow-xl py-1 z-30 text-xs"
                      style={{
                        backgroundColor: 'var(--color-surface)',
                        borderColor: 'var(--color-border)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((p) => resetThemeOnly(p));
                          setResetMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-500/10"
                      >
                        Reset Theme Saja
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((p) => resetColorOnly(p));
                          setResetMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-500/10"
                      >
                        Reset Warna Saja
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((p) => resetTypographyOnly(p));
                          setResetMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-500/10"
                      >
                        Reset Tipografi Saja
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((p) => resetDecorationsOnly(p));
                          setResetMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-500/10"
                      >
                        Reset Dekorasi &amp; Mascot
                      </button>
                      <div className="my-1 border-t" style={{ borderColor: 'var(--color-divider)' }} />
                      <button
                        type="button"
                        onClick={() => {
                          setResetMenuOpen(false);
                          setConfirmFullResetOpen(true);
                        }}
                        className="w-full px-3 py-2 text-left text-red-600 font-semibold hover:bg-red-500/10"
                      >
                        Reset Semua ke Default
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Compact Mobile Sticky Action Bar (only on <xl when dirty) */}
      {isDirty && (
        <div
          className="xl:hidden fixed bottom-[64px] inset-x-0 z-25 border-t px-4 py-2.5 shadow-lg flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
        >
          <button
            type="button"
            onClick={handleCancelChanges}
            className="h-9 px-3 rounded-xl border text-xs font-medium"
            style={{ borderColor: 'var(--color-border)' }}
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveChanges()}
            className="flex-1 h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            style={{
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-primary-foreground)',
            }}
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      )}

      {/* Custom Color Picker Modal */}
      <CustomColorPickerModal
        open={colorPickerOpen}
        initialHex={draftColorInfo.primaryHex}
        resolvedMode={resolvedMode}
        savedColors={bundle.customColors}
        recentColors={recentCustomColors}
        onApplyColor={handleApplyCustomHex}
        onSaveCustomColor={async (payload) => {
          const saved = await api.saveCustomColor(payload);
          setCustomColorsLocal((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
          return saved;
        }}
        onDeleteCustomColor={async (colorId) => {
          await api.deleteCustomColor(colorId);
          setCustomColorsLocal((prev) => prev.filter((c) => c.id !== colorId));
        }}
        onClose={() => setColorPickerOpen(false)}
      />

      {/* Mobile Fullscreen Live Preview Modal */}
      {mobilePreviewOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Live Preview Personalisasi"
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border p-4 space-y-4"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Live Preview Workspace</h3>
              <button
                type="button"
                onClick={() => setMobilePreviewOpen(false)}
                className="w-8 h-8 rounded-lg border flex items-center justify-center"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <LiveWorkspacePreview
              config={draft}
              systemPrefersDark={osPrefersDark}
              customImageUrl={draftCustomBgUrl}
              compact
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMobilePreviewOpen(false)}
                className="h-9 px-3.5 rounded-xl border text-xs font-medium"
                style={{ borderColor: 'var(--color-border)' }}
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={saving || !isDirty}
                onClick={async () => {
                  await handleSaveChanges();
                  setMobilePreviewOpen(false);
                }}
                className="h-9 px-4 rounded-xl text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-foreground)',
                }}
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save As Preset Modal */}
      {presetModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Simpan Preset Baru"
        >
          <form
            onSubmit={handleSavePresetSubmit}
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Simpan sebagai Preset Baru</h3>
              <button
                type="button"
                onClick={() => setPresetModalOpen(false)}
                className="w-8 h-8 rounded-lg border flex items-center justify-center"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium block mb-1">Nama Preset</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Mis. Pink Kawaii Santai"
                  className="w-full h-9 px-3 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--color-input)', borderColor: 'var(--color-border)' }}
                />
              </div>
              <div>
                <label className="text-xs font-medium block mb-1">Catatan Singkat (Opsional)</label>
                <input
                  type="text"
                  maxLength={140}
                  value={presetDesc}
                  onChange={(e) => setPresetDesc(e.target.value)}
                  placeholder="Mis. Untuk kerja sore biar lebih semangat"
                  className="w-full h-9 px-3 rounded-xl border text-xs"
                  style={{ backgroundColor: 'var(--color-input)', borderColor: 'var(--color-border)' }}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPresetModalOpen(false)}
                className="h-9 px-3.5 rounded-xl border text-xs font-medium"
                style={{ borderColor: 'var(--color-border)' }}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPreset || !presetName.trim()}
                className="h-9 px-4 rounded-xl text-xs font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-foreground)',
                }}
              >
                {savingPreset ? 'Menyimpan...' : 'Simpan Preset'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Full Reset Modal */}
      {confirmFullResetOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Reset Semua Personalisasi"
        >
          <div
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
            }}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <RefreshCw className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">Reset Semua ke Default Notara?</h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-muted)' }}>
                  Seluruh pengaturan Theme, Warna, Mode, Tipografi, Mascot, Background, dan Seasonal akan dikembalikan ke <strong>Professional + Notary Teal + Light Mode</strong>. Preset tersimpan Anda tidak dihapus.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmFullResetOpen(false)}
                className="h-9 px-3.5 rounded-xl border text-xs font-medium"
                style={{ borderColor: 'var(--color-border)' }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const defaults = resetAllAppearance();
                  setDraft(defaults);
                  setActivePresetId(null);
                  setConfirmFullResetOpen(false);
                  await savePreferences(defaults, null);
                  setStatusMsg({
                    type: 'ok',
                    text: 'Tampilan berhasil dikembalikan ke Default Notara (Professional + Notary Teal).',
                  });
                }}
                className="h-9 px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
              >
                Ya, Reset Semua
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
