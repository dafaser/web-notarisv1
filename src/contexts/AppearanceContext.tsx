import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '../lib/api';
import {
  appearanceStore,
  readAppearanceCache,
  writeAppearanceCache,
} from '../lib/appearanceStore';
import {
  createDefaultAppearancePreferences,
  FONT_REGISTRY,
  isSeasonalActiveNow,
  resolveAppearanceTokens,
  sanitizeAppearanceConfig,
  sanitizeAppearancePreferences,
} from '../shared/appearanceRegistry';
import type {
  AppearanceAsset,
  AppearanceBundle,
  AppearanceConfigPayload,
  AppearancePreferences,
  AppearancePreset,
  CelebrationTriggerPayload,
  CustomColorItem,
  FontFamilyId,
  ResolvedAppearanceMode,
  ResolvedAppearanceTokens,
} from '../shared/appearanceTypes';

const loadedFontsSet = new Set<string>(['inter', 'system']);

export function ensureGoogleFontLoaded(fontId: FontFamilyId): void {
  if (typeof document === 'undefined') return;
  const def = FONT_REGISTRY[fontId];
  if (!def || !def.googleFontsUrl || loadedFontsSet.has(fontId)) return;
  const linkId = `notara-font-${fontId}`;
  if (!document.getElementById(linkId)) {
    const link = document.createElement('link');
    link.id = linkId;
    link.rel = 'stylesheet';
    link.href = def.googleFontsUrl;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }
  loadedFontsSet.add(fontId);
}

export interface ActiveCelebrationEvent extends CelebrationTriggerPayload {
  id: string;
}

interface AppearanceContextValue {
  isAuthenticatedThemeActive: boolean;
  loadingBundle: boolean;
  bundle: AppearanceBundle;
  savedPreferences: AppearancePreferences;
  activeConfig: AppearanceConfigPayload;
  resolvedMode: ResolvedAppearanceMode;
  tokens: ResolvedAppearanceTokens;
  seasonalActiveNow: boolean;
  isTempPreviewActive: boolean;
  tempPreviewConfig: AppearanceConfigPayload | null;
  remoteUpdateAvailable: AppearancePreferences | null;
  customBgObjectUrl: string | null;
  assetUrlMap: Record<string, string>;
  activeCelebration: ActiveCelebrationEvent | null;
  ensureAssetUrl: (asset: AppearanceAsset) => Promise<string | null>;
  refreshBundle: () => Promise<AppearanceBundle | null>;
  savePreferences: (
    next: AppearanceConfigPayload,
    activePresetId?: string | null,
  ) => Promise<AppearancePreferences>;
  applyTempPreview: (config: AppearanceConfigPayload) => void;
  clearTempPreview: () => void;
  setEditorHasUnsavedChanges: (dirty: boolean) => void;
  acceptRemoteUpdate: () => void;
  dismissRemoteUpdate: () => void;
  triggerCelebration: (payload: CelebrationTriggerPayload) => void;
  dismissCelebration: () => void;
  setPresetsLocal: React.Dispatch<React.SetStateAction<AppearancePreset[]>>;
  setCustomColorsLocal: React.Dispatch<React.SetStateAction<CustomColorItem[]>>;
  setAssetsLocal: React.Dispatch<React.SetStateAction<AppearanceAsset[]>>;
}

const DEFAULT_PREFERENCES = createDefaultAppearancePreferences();
const DEFAULT_TOKENS = resolveAppearanceTokens(DEFAULT_PREFERENCES, 'light');

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

function applyTokensToDocumentRoot(tokens: ResolvedAppearanceTokens, active: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (!active) {
    root.classList.remove('dark', 'notara-workspace-themed');
    for (const key of Object.keys(DEFAULT_TOKENS.cssVars)) {
      root.style.removeProperty(key);
    }
    for (const attr of Object.keys(DEFAULT_TOKENS.dataAttributes)) {
      root.removeAttribute(attr);
    }
    return;
  }

  root.classList.add('notara-workspace-themed');
  if (tokens.resolvedMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  for (const [key, value] of Object.entries(tokens.cssVars)) {
    root.style.setProperty(key, value);
  }
  for (const [attr, value] of Object.entries(tokens.dataAttributes)) {
    root.setAttribute(attr, value);
  }
}

export function AppearanceProvider({
  authUid,
  children,
}: {
  authUid: string | null;
  children: React.ReactNode;
}) {
  const [savedPreferences, setSavedPreferences] =
    useState<AppearancePreferences>(DEFAULT_PREFERENCES);
  const [presets, setPresets] = useState<AppearancePreset[]>([]);
  const [customColors, setCustomColors] = useState<CustomColorItem[]>([]);
  const [assets, setAssets] = useState<AppearanceAsset[]>([]);
  const [loadingBundle, setLoadingBundle] = useState(false);

  const [tempPreviewConfig, setTempPreviewConfig] = useState<AppearanceConfigPayload | null>(null);
  const [remoteUpdateAvailable, setRemoteUpdateAvailable] =
    useState<AppearancePreferences | null>(null);
  const [activeCelebration, setActiveCelebration] = useState<ActiveCelebrationEvent | null>(null);

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [assetUrlMap, setAssetUrlMap] = useState<Record<string, string>>({});
  const assetUrlMapRef = useRef<Record<string, string>>({});
  const assetFetchInFlightRef = useRef<Record<string, Promise<string | null>>>({});
  const editorDirtyRef = useRef<boolean>(false);
  const lastSavedVersionRef = useRef<number>(1);
  const currentUidRef = useRef<string | null>(authUid);

  useEffect(() => {
    currentUidRef.current = authUid;
  }, [authUid]);

  // Listen to OS color scheme changes for System mode
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Revoke all ObjectURLs on unmount or auth change
  const revokeAllAssetUrls = useCallback(() => {
    const entries = Object.values(assetUrlMapRef.current);
    for (const url of entries) {
      if (url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
    }
    assetUrlMapRef.current = {};
    assetFetchInFlightRef.current = {};
    setAssetUrlMap({});
  }, []);

  useEffect(() => {
    return () => {
      revokeAllAssetUrls();
    };
  }, [revokeAllAssetUrls]);

  const refreshBundle = useCallback(async (): Promise<AppearanceBundle | null> => {
    if (!currentUidRef.current) return null;
    setLoadingBundle(true);
    try {
      const next = await api.getAppearanceBundle();
      if (!currentUidRef.current) return null;
      setSavedPreferences(next.preferences);
      lastSavedVersionRef.current = next.preferences.version;
      setPresets(next.presets);
      setCustomColors(next.customColors);
      setAssets(next.assets);
      return next;
    } catch {
      return null;
    } finally {
      setLoadingBundle(false);
    }
  }, []);

  // Hydrate UID-isolated cache & subscribe to Firestore cross-device sync
  useEffect(() => {
    if (!authUid) {
      setSavedPreferences(DEFAULT_PREFERENCES);
      setPresets([]);
      setCustomColors([]);
      setAssets([]);
      setTempPreviewConfig(null);
      setRemoteUpdateAvailable(null);
      setActiveCelebration(null);
      editorDirtyRef.current = false;
      revokeAllAssetUrls();
      applyTokensToDocumentRoot(DEFAULT_TOKENS, false);
      return;
    }

    // Immediate zero-flash hydration from UID-scoped cache
    const cached = readAppearanceCache(authUid);
    if (cached) {
      setSavedPreferences(cached);
      lastSavedVersionRef.current = cached.version;
    } else {
      setSavedPreferences(DEFAULT_PREFERENCES);
      lastSavedVersionRef.current = 1;
    }

    let cancelled = false;
    void refreshBundle();

    const unsubscribe = appearanceStore.subscribePreferences(
      authUid,
      (remotePrefs) => {
        if (cancelled) return;
        const sanitized = sanitizeAppearancePreferences(remotePrefs);
        if (editorDirtyRef.current && sanitized.version !== lastSavedVersionRef.current) {
          setRemoteUpdateAvailable(sanitized);
          return;
        }
        setSavedPreferences(sanitized);
        lastSavedVersionRef.current = sanitized.version;
        setRemoteUpdateAvailable(null);
      },
      () => {
        // Non-blocking fallback to cache on transient snapshot interruption
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authUid, refreshBundle, revokeAllAssetUrls]);

  const activeConfig: AppearanceConfigPayload = useMemo(() => {
    return tempPreviewConfig ? sanitizeAppearanceConfig(tempPreviewConfig) : savedPreferences;
  }, [tempPreviewConfig, savedPreferences]);

  const resolvedMode: ResolvedAppearanceMode = useMemo(() => {
    if (activeConfig.appearanceMode === 'dark') return 'dark';
    if (activeConfig.appearanceMode === 'light') return 'light';
    return systemPrefersDark ? 'dark' : 'light';
  }, [activeConfig.appearanceMode, systemPrefersDark]);

  const tokens = useMemo(
    () => resolveAppearanceTokens(activeConfig, resolvedMode),
    [activeConfig, resolvedMode],
  );

  const seasonalActiveNow = useMemo(() => isSeasonalActiveNow(activeConfig), [activeConfig]);

  // Apply CSS custom properties & data-* attributes ONLY when authenticated
  useEffect(() => {
    if (!authUid) {
      applyTokensToDocumentRoot(DEFAULT_TOKENS, false);
      return;
    }
    ensureGoogleFontLoaded(activeConfig.typography.fontFamily);
    applyTokensToDocumentRoot(tokens, true);
  }, [authUid, tokens, activeConfig.typography.fontFamily]);

  const ensureAssetUrl = useCallback(async (asset: AppearanceAsset): Promise<string | null> => {
    if (!asset?.id || !asset.storagePath) return null;
    if (assetUrlMapRef.current[asset.id]) {
      return assetUrlMapRef.current[asset.id];
    }
    const existing = assetFetchInFlightRef.current[asset.id];
    if (existing) return existing;

    const promise = api
      .loadAppearanceAssetBlobUrl(asset.storagePath, asset.mimeType)
      .then((url) => {
        delete assetFetchInFlightRef.current[asset.id];
        if (url && currentUidRef.current) {
          assetUrlMapRef.current[asset.id] = url;
          setAssetUrlMap((prev) => ({ ...prev, [asset.id]: url }));
          return url;
        }
        if (url && url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
        return null;
      })
      .catch(() => {
        delete assetFetchInFlightRef.current[asset.id];
        return null;
      });

    assetFetchInFlightRef.current[asset.id] = promise;
    return promise;
  }, []);

  // Auto-load custom background ObjectURL when active config uses a custom-image asset
  useEffect(() => {
    if (!authUid) return;
    if (activeConfig.background.type !== 'custom-image' || !activeConfig.background.customAssetId) {
      return;
    }
    const found = assets.find((a) => a.id === activeConfig.background.customAssetId);
    if (found && !assetUrlMapRef.current[found.id]) {
      void ensureAssetUrl(found);
    }
  }, [
    authUid,
    activeConfig.background.type,
    activeConfig.background.customAssetId,
    assets,
    ensureAssetUrl,
  ]);

  const customBgObjectUrl = useMemo(() => {
    if (activeConfig.background.type !== 'custom-image' || !activeConfig.background.customAssetId) {
      return null;
    }
    return assetUrlMap[activeConfig.background.customAssetId] || null;
  }, [activeConfig.background.type, activeConfig.background.customAssetId, assetUrlMap]);

  const savePreferences = useCallback(
    async (
      next: AppearanceConfigPayload,
      activePresetId: string | null = null,
    ): Promise<AppearancePreferences> => {
      const saved = await api.saveAppearancePreferences(next, activePresetId);
      setSavedPreferences(saved);
      lastSavedVersionRef.current = saved.version;
      setTempPreviewConfig(null);
      setRemoteUpdateAvailable(null);
      if (currentUidRef.current) {
        writeAppearanceCache(currentUidRef.current, saved);
      }
      return saved;
    },
    [],
  );

  const applyTempPreview = useCallback((config: AppearanceConfigPayload) => {
    const sanitized = sanitizeAppearanceConfig(config);
    ensureGoogleFontLoaded(sanitized.typography.fontFamily);
    setTempPreviewConfig(sanitized);
  }, []);

  const clearTempPreview = useCallback(() => {
    setTempPreviewConfig(null);
  }, []);

  const setEditorHasUnsavedChanges = useCallback((dirty: boolean) => {
    editorDirtyRef.current = dirty;
  }, []);

  const acceptRemoteUpdate = useCallback(() => {
    if (!remoteUpdateAvailable) return;
    setSavedPreferences(remoteUpdateAvailable);
    lastSavedVersionRef.current = remoteUpdateAvailable.version;
    setTempPreviewConfig(null);
    setRemoteUpdateAvailable(null);
  }, [remoteUpdateAvailable]);

  const dismissRemoteUpdate = useCallback(() => {
    setRemoteUpdateAvailable(null);
  }, []);

  const triggerCelebration = useCallback(
    (payload: CelebrationTriggerPayload) => {
      if (!authUid) return;
      if (!activeConfig.animation.celebrationEnabled && !payload.effectOverride) return;
      setActiveCelebration({
        ...payload,
        id: `cel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      });
    },
    [authUid, activeConfig.animation.celebrationEnabled],
  );

  const dismissCelebration = useCallback(() => {
    setActiveCelebration(null);
  }, []);

  const bundle: AppearanceBundle = useMemo(
    () => ({
      preferences: savedPreferences,
      presets,
      customColors,
      assets,
    }),
    [savedPreferences, presets, customColors, assets],
  );

  const value: AppearanceContextValue = useMemo(
    () => ({
      isAuthenticatedThemeActive: Boolean(authUid),
      loadingBundle,
      bundle,
      savedPreferences,
      activeConfig,
      resolvedMode,
      tokens,
      seasonalActiveNow,
      isTempPreviewActive: tempPreviewConfig !== null,
      tempPreviewConfig,
      remoteUpdateAvailable,
      customBgObjectUrl,
      assetUrlMap,
      activeCelebration,
      ensureAssetUrl,
      refreshBundle,
      savePreferences,
      applyTempPreview,
      clearTempPreview,
      setEditorHasUnsavedChanges,
      acceptRemoteUpdate,
      dismissRemoteUpdate,
      triggerCelebration,
      dismissCelebration,
      setPresetsLocal: setPresets,
      setCustomColorsLocal: setCustomColors,
      setAssetsLocal: setAssets,
    }),
    [
      authUid,
      loadingBundle,
      bundle,
      savedPreferences,
      activeConfig,
      resolvedMode,
      tokens,
      seasonalActiveNow,
      tempPreviewConfig,
      remoteUpdateAvailable,
      customBgObjectUrl,
      assetUrlMap,
      activeCelebration,
      ensureAssetUrl,
      refreshBundle,
      savePreferences,
      applyTempPreview,
      clearTempPreview,
      setEditorHasUnsavedChanges,
      acceptRemoteUpdate,
      dismissRemoteUpdate,
      triggerCelebration,
      dismissCelebration,
    ],
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) {
    throw new Error('useAppearance must be used inside AppearanceProvider');
  }
  return ctx;
}
