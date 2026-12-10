import {
  ensureMinimumContrast,
  generateDynamicPalette,
  hexToRgba,
  isValidHexColor,
  mixHex,
  normalizeHexColor,
  STANDARD_ANALYTICS_CHART_PALETTE_DARK,
  STANDARD_ANALYTICS_CHART_PALETTE_LIGHT,
} from './appearanceColorEngine';
import type {
  AnimationMode,
  AppearanceConfigPayload,
  AppearanceMode,
  AppearancePreferences,
  BackgroundGalleryCategory,
  BackgroundPatternId,
  BackgroundType,
  BuiltinColorSchemeId,
  ButtonStyleOption,
  CardRadiusOption,
  CardStyleOption,
  CelebrationEffect,
  ChartPaletteMode,
  ColorApplicationLevel,
  ColorSchemeId,
  DecorationIntensity,
  FontFamilyId,
  FontSizeScale,
  FontWeightScale,
  GradientPresetId,
  HeaderStyleOption,
  LayoutDensity,
  MascotId,
  MascotPosition,
  MascotSize,
  MascotFrequency,
  ResolvedAppearanceMode,
  ResolvedAppearanceTokens,
  SeasonalCollectionId,
  SidebarStyleOption,
  ThemeId,
} from './appearanceTypes';

export const APPEARANCE_SCHEMA_VERSION = 1;

// ============================================================================
// 1. THEME REGISTRY (8 DISTINCT THEMES)
// ============================================================================

export interface ThemeSurfaceSet {
  background: string;
  surface: string;
  surfaceElevated: string;
  sidebar: string;
  sidebarText: string;
  header: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  divider: string;
  input: string;
  shadowCard: string;
  shadowModal: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  shortTag: string;
  description: string;
  defaultColorSchemeId: BuiltinColorSchemeId;
  defaultFontFamily: FontFamilyId;
  defaultCardRadius: Exclude<CardRadiusOption, 'theme-default'>;
  defaultCardStyle: Exclude<CardStyleOption, 'theme-default'>;
  defaultButtonStyle: Exclude<ButtonStyleOption, 'theme-default'>;
  defaultHeaderStyle: Exclude<HeaderStyleOption, 'theme-default'>;
  defaultPatternId: BackgroundPatternId;
  defaultMascotId: MascotId;
  defaultDecorationIntensity: DecorationIntensity;
  defaultAnimationMode: AnimationMode;
  usesFriendlyMicrocopy: boolean;
  light: ThemeSurfaceSet;
  dark: ThemeSurfaceSet;
}

export const THEME_REGISTRY: Record<ThemeId, ThemeDefinition> = {
  professional: {
    id: 'professional',
    name: 'Professional',
    shortTag: 'Default Notara',
    description: 'Tampilan formal, profesional, dan terstruktur untuk aktivitas administrasi sehari-hari.',
    defaultColorSchemeId: 'notary-teal',
    defaultFontFamily: 'inter',
    defaultCardRadius: 'rounded',
    defaultCardStyle: 'bordered',
    defaultButtonStyle: 'standard',
    defaultHeaderStyle: 'standard',
    defaultPatternId: 'none',
    defaultMascotId: 'none',
    defaultDecorationIntensity: 'none',
    defaultAnimationMode: 'normal',
    usesFriendlyMicrocopy: false,
    light: {
      background: '#F3F6F9',
      surface: '#FFFFFF',
      surfaceElevated: '#FFFFFF',
      sidebar: '#FFFFFF',
      sidebarText: '#172A3A',
      header: 'rgba(255, 255, 255, 0.96)',
      textPrimary: '#172A3A',
      textSecondary: '#334155',
      textMuted: '#64748B',
      border: '#E2E8F0',
      divider: '#E2E8F0',
      input: '#FFFFFF',
      shadowCard: '0 1px 2px rgba(23, 42, 58, 0.04)',
      shadowModal: '0 20px 50px rgba(23, 42, 58, 0.16)',
    },
    dark: {
      background: '#0C121E',
      surface: '#141D2E',
      surfaceElevated: '#1A263B',
      sidebar: '#101827',
      sidebarText: '#E2E8F0',
      header: 'rgba(16, 24, 39, 0.95)',
      textPrimary: '#F1F5F9',
      textSecondary: '#CBD5E1',
      textMuted: '#94A3B8',
      border: '#253349',
      divider: '#1F2C40',
      input: '#0F172A',
      shadowCard: '0 1px 3px rgba(0, 0, 0, 0.35)',
      shadowModal: '0 24px 60px rgba(0, 0, 0, 0.55)',
    },
  },
  minimalist: {
    id: 'minimalist',
    name: 'Minimalist',
    shortTag: 'Tenang & Bersih',
    description: 'Tampilan sederhana dan bersih yang berfokus penuh pada informasi dan keterbacaan.',
    defaultColorSchemeId: 'midnight-navy',
    defaultFontFamily: 'dm-sans',
    defaultCardRadius: 'standard',
    defaultCardStyle: 'flat',
    defaultButtonStyle: 'standard',
    defaultHeaderStyle: 'minimal',
    defaultPatternId: 'none',
    defaultMascotId: 'none',
    defaultDecorationIntensity: 'none',
    defaultAnimationMode: 'reduced',
    usesFriendlyMicrocopy: false,
    light: {
      background: '#FAFAFA',
      surface: '#FFFFFF',
      surfaceElevated: '#FFFFFF',
      sidebar: '#FFFFFF',
      sidebarText: '#18181B',
      header: '#FFFFFF',
      textPrimary: '#18181B',
      textSecondary: '#3F3F46',
      textMuted: '#71717A',
      border: '#E4E4E7',
      divider: '#F4F4F5',
      input: '#FFFFFF',
      shadowCard: 'none',
      shadowModal: '0 12px 32px rgba(0, 0, 0, 0.10)',
    },
    dark: {
      background: '#09090B',
      surface: '#121215',
      surfaceElevated: '#18181B',
      sidebar: '#0E0E11',
      sidebarText: '#F4F4F5',
      header: '#0E0E11',
      textPrimary: '#FAFAFA',
      textSecondary: '#D4D4D8',
      textMuted: '#A1A1AA',
      border: '#27272A',
      divider: '#1F1F23',
      input: '#121215',
      shadowCard: 'none',
      shadowModal: '0 18px 44px rgba(0, 0, 0, 0.6)',
    },
  },
  kawaii: {
    id: 'kawaii',
    name: 'Kawaii',
    shortTag: 'Cute Edition',
    description: 'Ruang kerja yang lucu, menyenangkan, dan penuh karakter dengan sudut membulat lembut.',
    defaultColorSchemeId: 'rose-pink',
    defaultFontFamily: 'nunito',
    defaultCardRadius: 'extra-rounded',
    defaultCardStyle: 'soft-shadow',
    defaultButtonStyle: 'pill',
    defaultHeaderStyle: 'decorative',
    defaultPatternId: 'tiny-hearts',
    defaultMascotId: 'bunny',
    defaultDecorationIntensity: 'playful',
    defaultAnimationMode: 'playful',
    usesFriendlyMicrocopy: true,
    light: {
      background: '#FFF7FA',
      surface: '#FFFFFF',
      surfaceElevated: '#FFFDFD',
      sidebar: '#FFFDFE',
      sidebarText: '#3B2538',
      header: 'rgba(255, 253, 254, 0.96)',
      textPrimary: '#331E30',
      textSecondary: '#5A3E55',
      textMuted: '#886882',
      border: '#F3D4E4',
      divider: '#F8E3EE',
      input: '#FFFFFF',
      shadowCard: '0 6px 20px rgba(219, 99, 152, 0.08)',
      shadowModal: '0 22px 54px rgba(157, 53, 100, 0.16)',
    },
    dark: {
      background: '#17111C',
      surface: '#221929',
      surfaceElevated: '#2B2034',
      sidebar: '#1C1423',
      sidebarText: '#F9EAF4',
      header: 'rgba(28, 20, 35, 0.94)',
      textPrimary: '#FDF2F8',
      textSecondary: '#E7CEE0',
      textMuted: '#B89AB0',
      border: '#3E2D4A',
      divider: '#32243D',
      input: '#1B1422',
      shadowCard: '0 8px 24px rgba(0, 0, 0, 0.36)',
      shadowModal: '0 24px 56px rgba(0, 0, 0, 0.58)',
    },
  },
  luxury: {
    id: 'luxury',
    name: 'Luxury',
    shortTag: 'Eksklusif & Elegan',
    description: 'Tampilan elegan dan eksklusif dengan sentuhan visual premium bernuansa hangat.',
    defaultColorSchemeId: 'champagne-gold',
    defaultFontFamily: 'manrope',
    defaultCardRadius: 'rounded',
    defaultCardStyle: 'elevated',
    defaultButtonStyle: 'standard',
    defaultHeaderStyle: 'gradient',
    defaultPatternId: 'geometric-lines',
    defaultMascotId: 'none',
    defaultDecorationIntensity: 'subtle',
    defaultAnimationMode: 'normal',
    usesFriendlyMicrocopy: false,
    light: {
      background: '#F7F4EE',
      surface: '#FFFDF9',
      surfaceElevated: '#FFFFFF',
      sidebar: '#FBF8F1',
      sidebarText: '#231F1A',
      header: 'rgba(255, 253, 249, 0.96)',
      textPrimary: '#1F1B16',
      textSecondary: '#474036',
      textMuted: '#786F63',
      border: '#E5DCCB',
      divider: '#EDE5D7',
      input: '#FFFFFF',
      shadowCard: '0 4px 16px rgba(79, 63, 35, 0.07)',
      shadowModal: '0 24px 56px rgba(31, 27, 22, 0.2)',
    },
    dark: {
      background: '#0E0D0B',
      surface: '#171512',
      surfaceElevated: '#201D18',
      sidebar: '#12100E',
      sidebarText: '#F5EFE4',
      header: 'rgba(18, 16, 14, 0.95)',
      textPrimary: '#FAF6EE',
      textSecondary: '#D8CFC0',
      textMuted: '#A19686',
      border: '#342E24',
      divider: '#28231B',
      input: '#14120F',
      shadowCard: '0 6px 22px rgba(0, 0, 0, 0.45)',
      shadowModal: '0 28px 64px rgba(0, 0, 0, 0.68)',
    },
  },
  nature: {
    id: 'nature',
    name: 'Nature',
    shortTag: 'Organik & Tenang',
    description: 'Suasana kerja yang tenang dengan nuansa alam dan elemen botanikal yang lembut.',
    defaultColorSchemeId: 'sage-green',
    defaultFontFamily: 'plus-jakarta-sans',
    defaultCardRadius: 'rounded',
    defaultCardStyle: 'soft-shadow',
    defaultButtonStyle: 'rounded',
    defaultHeaderStyle: 'standard',
    defaultPatternId: 'botanical-leaves',
    defaultMascotId: 'none',
    defaultDecorationIntensity: 'subtle',
    defaultAnimationMode: 'normal',
    usesFriendlyMicrocopy: false,
    light: {
      background: '#F3F6F1',
      surface: '#FCFDFB',
      surfaceElevated: '#FFFFFF',
      sidebar: '#F8FAF6',
      sidebarText: '#1F2F22',
      header: 'rgba(252, 253, 251, 0.95)',
      textPrimary: '#1B2A1E',
      textSecondary: '#3E5242',
      textMuted: '#687C6C',
      border: '#DAE5D8',
      divider: '#E6EEE4',
      input: '#FFFFFF',
      shadowCard: '0 3px 12px rgba(45, 78, 52, 0.06)',
      shadowModal: '0 20px 50px rgba(27, 42, 30, 0.16)',
    },
    dark: {
      background: '#0E1510',
      surface: '#152018',
      surfaceElevated: '#1C2B20',
      sidebar: '#111A14',
      sidebarText: '#E6F0E8',
      header: 'rgba(17, 26, 20, 0.95)',
      textPrimary: '#EFF6F0',
      textSecondary: '#C5D8C8',
      textMuted: '#8FA793',
      border: '#273A2C',
      divider: '#1F2F23',
      input: '#121C15',
      shadowCard: '0 4px 18px rgba(0, 0, 0, 0.4)',
      shadowModal: '0 24px 60px rgba(0, 0, 0, 0.62)',
    },
  },
  dreamy: {
    id: 'dreamy',
    name: 'Dreamy',
    shortTag: 'Pastel & Estetik',
    description: 'Tampilan lembut dan estetik dengan nuansa awan, bintang, dan gradasi pastel tenang.',
    defaultColorSchemeId: 'lavender',
    defaultFontFamily: 'quicksand',
    defaultCardRadius: 'extra-rounded',
    defaultCardStyle: 'soft-shadow',
    defaultButtonStyle: 'rounded',
    defaultHeaderStyle: 'gradient',
    defaultPatternId: 'clouds',
    defaultMascotId: 'cloudy',
    defaultDecorationIntensity: 'subtle',
    defaultAnimationMode: 'normal',
    usesFriendlyMicrocopy: false,
    light: {
      background: '#F5F3FF',
      surface: '#FFFFFF',
      surfaceElevated: '#FEFDFF',
      sidebar: '#FAF9FF',
      sidebarText: '#2A2246',
      header: 'rgba(255, 255, 255, 0.94)',
      textPrimary: '#241C3E',
      textSecondary: '#4B416E',
      textMuted: '#7B729D',
      border: '#E4DEFA',
      divider: '#EEEAFD',
      input: '#FFFFFF',
      shadowCard: '0 8px 24px rgba(124, 98, 198, 0.08)',
      shadowModal: '0 24px 56px rgba(76, 56, 140, 0.16)',
    },
    dark: {
      background: '#110F21',
      surface: '#19162E',
      surfaceElevated: '#221E3D',
      sidebar: '#141226',
      sidebarText: '#EDE9FE',
      header: 'rgba(20, 18, 38, 0.94)',
      textPrimary: '#F5F3FF',
      textSecondary: '#D5CEF2',
      textMuted: '#9F96C4',
      border: '#312B54',
      divider: '#262142',
      input: '#151228',
      shadowCard: '0 8px 24px rgba(0, 0, 0, 0.4)',
      shadowModal: '0 24px 60px rgba(0, 0, 0, 0.62)',
    },
  },
  glassmorphism: {
    id: 'glassmorphism',
    name: 'Glassmorphism',
    shortTag: 'Modern Panel Kaca',
    description: 'Tampilan modern dengan panel transparan lembut dan efek kaca yang tetap tajam dibaca.',
    defaultColorSchemeId: 'ocean-blue',
    defaultFontFamily: 'plus-jakarta-sans',
    defaultCardRadius: 'extra-rounded',
    defaultCardStyle: 'glass',
    defaultButtonStyle: 'rounded',
    defaultHeaderStyle: 'glass',
    defaultPatternId: 'abstract-shapes',
    defaultMascotId: 'none',
    defaultDecorationIntensity: 'subtle',
    defaultAnimationMode: 'normal',
    usesFriendlyMicrocopy: false,
    light: {
      background: '#EBF2FA',
      surface: 'rgba(255, 255, 255, 0.80)',
      surfaceElevated: 'rgba(255, 255, 255, 0.92)',
      sidebar: 'rgba(255, 255, 255, 0.78)',
      sidebarText: '#14263D',
      header: 'rgba(255, 255, 255, 0.76)',
      textPrimary: '#112238',
      textSecondary: '#314763',
      textMuted: '#5C728F',
      border: 'rgba(148, 179, 214, 0.45)',
      divider: 'rgba(148, 179, 214, 0.30)',
      input: 'rgba(255, 255, 255, 0.90)',
      shadowCard: '0 8px 28px rgba(30, 58, 104, 0.08)',
      shadowModal: '0 24px 60px rgba(17, 34, 56, 0.18)',
    },
    dark: {
      background: '#0A1222',
      surface: 'rgba(20, 32, 54, 0.78)',
      surfaceElevated: 'rgba(26, 42, 70, 0.90)',
      sidebar: 'rgba(14, 23, 41, 0.82)',
      sidebarText: '#E2ECFA',
      header: 'rgba(14, 23, 41, 0.76)',
      textPrimary: '#F0F6FF',
      textSecondary: '#C5D5EC',
      textMuted: '#8EA5C7',
      border: 'rgba(148, 184, 230, 0.22)',
      divider: 'rgba(148, 184, 230, 0.15)',
      input: 'rgba(15, 25, 44, 0.88)',
      shadowCard: '0 10px 30px rgba(0, 0, 0, 0.38)',
      shadowModal: '0 28px 64px rgba(0, 0, 0, 0.64)',
    },
  },
  'modern-dark': {
    id: 'modern-dark',
    name: 'Modern Dark',
    shortTag: 'Charcoal Premium',
    description: 'Tampilan modern berkontras tajam dengan karakter arang-navy dan aksen luminans elegan.',
    defaultColorSchemeId: 'midnight-navy',
    defaultFontFamily: 'manrope',
    defaultCardRadius: 'rounded',
    defaultCardStyle: 'bordered',
    defaultButtonStyle: 'standard',
    defaultHeaderStyle: 'solid',
    defaultPatternId: 'grid',
    defaultMascotId: 'none',
    defaultDecorationIntensity: 'subtle',
    defaultAnimationMode: 'normal',
    usesFriendlyMicrocopy: false,
    light: {
      background: '#ECEFF4',
      surface: '#F9FAFC',
      surfaceElevated: '#FFFFFF',
      sidebar: '#172130',
      sidebarText: '#E2E8F0',
      header: '#FFFFFF',
      textPrimary: '#0F172A',
      textSecondary: '#334155',
      textMuted: '#64748B',
      border: '#D5DCE6',
      divider: '#E2E8F0',
      input: '#FFFFFF',
      shadowCard: '0 2px 8px rgba(15, 23, 42, 0.06)',
      shadowModal: '0 22px 52px rgba(15, 23, 42, 0.18)',
    },
    dark: {
      background: '#080C14',
      surface: '#111826',
      surfaceElevated: '#182235',
      sidebar: '#0C111C',
      sidebarText: '#E2E8F0',
      header: 'rgba(12, 17, 28, 0.94)',
      textPrimary: '#F8FAFC',
      textSecondary: '#CBD5E1',
      textMuted: '#94A3B8',
      border: '#243147',
      divider: '#1C2638',
      input: '#0D1320',
      shadowCard: '0 4px 16px rgba(0, 0, 0, 0.45)',
      shadowModal: '0 28px 64px rgba(0, 0, 0, 0.7)',
    },
  },
};

export const THEME_LIST: ThemeDefinition[] = Object.values(THEME_REGISTRY);

// ============================================================================
// 2. COLOR SCHEME REGISTRY (20 BUILT-IN SCHEMES)
// ============================================================================

export interface ColorSchemeDefinition {
  id: BuiltinColorSchemeId;
  name: string;
  group: 'Notaris' | 'Pink & Pastel' | 'Ungu' | 'Biru' | 'Hijau' | 'Hangat' | 'Netral';
  primary: string;
  deepShade: string;
  softTint: string;
}

export const COLOR_SCHEME_LIST: ColorSchemeDefinition[] = [
  { id: 'notary-teal', name: 'Notary Teal', group: 'Notaris', primary: '#12695E', deepShade: '#0E544B', softTint: '#E4EFEC' },
  { id: 'rose-pink', name: 'Rose Pink', group: 'Pink & Pastel', primary: '#DB6398', deepShade: '#9D3564', softTint: '#FCE7F3' },
  { id: 'baby-pink', name: 'Baby Pink', group: 'Pink & Pastel', primary: '#EBA5BF', deepShade: '#BD6688', softTint: '#FFF0F5' },
  { id: 'hot-pink', name: 'Hot Pink', group: 'Pink & Pastel', primary: '#EC4899', deepShade: '#BE185D', softTint: '#FCE7F3' },
  { id: 'lavender', name: 'Lavender', group: 'Ungu', primary: '#9671CF', deepShade: '#62449E', softTint: '#F1E9FC' },
  { id: 'lilac', name: 'Lilac', group: 'Ungu', primary: '#B39DDB', deepShade: '#7757A8', softTint: '#F4EEFF' },
  { id: 'royal-purple', name: 'Royal Purple', group: 'Ungu', primary: '#7C3AED', deepShade: '#5B21B6', softTint: '#EDE9FE' },
  { id: 'ocean-blue', name: 'Ocean Blue', group: 'Biru', primary: '#3675C8', deepShade: '#1E3A68', softTint: '#E6F0FC' },
  { id: 'sky-blue', name: 'Sky Blue', group: 'Biru', primary: '#5CA6CD', deepShade: '#316D92', softTint: '#E9F5FC' },
  { id: 'royal-blue', name: 'Royal Blue', group: 'Biru', primary: '#2563EB', deepShade: '#1D4ED8', softTint: '#DBEAFE' },
  { id: 'sage-green', name: 'Sage Green', group: 'Hijau', primary: '#789879', deepShade: '#405E42', softTint: '#EBF2E7' },
  { id: 'emerald', name: 'Emerald', group: 'Hijau', primary: '#059669', deepShade: '#047857', softTint: '#D1FAE5' },
  { id: 'mint-green', name: 'Mint Green', group: 'Hijau', primary: '#6EC9A8', deepShade: '#31866B', softTint: '#E5F8F0' },
  { id: 'peach-coral', name: 'Peach Coral', group: 'Hangat', primary: '#D98969', deepShade: '#A75A40', softTint: '#FFF0E5' },
  { id: 'apricot', name: 'Apricot', group: 'Hangat', primary: '#E8A66A', deepShade: '#A96C36', softTint: '#FFF3E7' },
  { id: 'champagne-gold', name: 'Champagne Gold', group: 'Hangat', primary: '#AD8C51', deepShade: '#6F5931', softTint: '#F7F0DF' },
  { id: 'midnight-navy', name: 'Midnight Navy', group: 'Netral', primary: '#334155', deepShade: '#172A3A', softTint: '#E5EAF0' },
  { id: 'cherry-red', name: 'Cherry Red', group: 'Hangat', primary: '#B83F52', deepShade: '#792C3D', softTint: '#FCE8EC' },
  { id: 'mocha-brown', name: 'Mocha Brown', group: 'Hangat', primary: '#92705B', deepShade: '#5B4134', softTint: '#F3EAE3' },
  { id: 'graphite', name: 'Graphite', group: 'Netral', primary: '#52525B', deepShade: '#27272A', softTint: '#F4F4F5' },
];

export const COLOR_SCHEME_REGISTRY: Record<BuiltinColorSchemeId, ColorSchemeDefinition> =
  Object.fromEntries(COLOR_SCHEME_LIST.map((c) => [c.id, c])) as Record<
    BuiltinColorSchemeId,
    ColorSchemeDefinition
  >;

// ============================================================================
// 3. FONT REGISTRY (8 GOOGLE FONTS ON-DEMAND + SYSTEM DEFAULT)
// ============================================================================

export interface FontDefinition {
  id: FontFamilyId;
  name: string;
  tagline: string;
  cssFamily: string;
  googleFontsUrl: string | null;
}

export const FONT_LIST: FontDefinition[] = [
  {
    id: 'inter',
    name: 'Inter',
    tagline: 'Professional Default',
    cssFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
  },
  {
    id: 'plus-jakarta-sans',
    name: 'Plus Jakarta Sans',
    tagline: 'Modern Professional',
    cssFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
  },
  {
    id: 'poppins',
    name: 'Poppins',
    tagline: 'Modern Rounded',
    cssFamily: '"Poppins", -apple-system, BlinkMacSystemFont, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap',
  },
  {
    id: 'nunito',
    name: 'Nunito',
    tagline: 'Friendly Rounded',
    cssFamily: '"Nunito", -apple-system, BlinkMacSystemFont, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800&display=swap',
  },
  {
    id: 'quicksand',
    name: 'Quicksand',
    tagline: 'Soft & Cute',
    cssFamily: '"Quicksand", -apple-system, BlinkMacSystemFont, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Quicksand:wght@400;500;600;700&display=swap',
  },
  {
    id: 'dm-sans',
    name: 'DM Sans',
    tagline: 'Clean Modern',
    cssFamily: '"DM Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap',
  },
  {
    id: 'manrope',
    name: 'Manrope',
    tagline: 'Elegant Modern',
    cssFamily: '"Manrope", -apple-system, BlinkMacSystemFont, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap',
  },
  {
    id: 'lato',
    name: 'Lato',
    tagline: 'Classic Professional',
    cssFamily: '"Lato", -apple-system, BlinkMacSystemFont, sans-serif',
    googleFontsUrl: 'https://fonts.googleapis.com/css2?family=Lato:wght@400;700&display=swap',
  },
  {
    id: 'system',
    name: 'System Default',
    tagline: 'Font Bawaan Perangkat',
    cssFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    googleFontsUrl: null,
  },
];

export const FONT_REGISTRY: Record<FontFamilyId, FontDefinition> = Object.fromEntries(
  FONT_LIST.map((f) => [f.id, f]),
) as Record<FontFamilyId, FontDefinition>;

// ============================================================================
// 4. MASCOT REGISTRY (8 ORIGINAL CHARACTERS + NONE)
// ============================================================================

export interface MascotDefinition {
  id: MascotId;
  name: string;
  subtitle: string;
  defaultAccent: string;
  suggestedNames: string[];
}

export const MASCOT_LIST: MascotDefinition[] = [
  { id: 'none', name: 'Tanpa Mascot', subtitle: 'Tampilan bersih tanpa karakter', defaultAccent: '#94A3B8', suggestedNames: [] },
  { id: 'bunny', name: 'Bunny', subtitle: 'Kelinci putih lembut bertelinga panjang', defaultAccent: '#F4A6C5', suggestedNames: ['Mochi', 'Nini', 'Bubu'] },
  { id: 'kitty', name: 'Kitty', subtitle: 'Kucing kecil ramah dengan aksen telinga manis', defaultAccent: '#C4A7E7', suggestedNames: ['Momo', 'Nara', 'Pipi'] },
  { id: 'teddy', name: 'Teddy', subtitle: 'Beruang hangat yang ramah dan tenang', defaultAccent: '#D9A077', suggestedNames: ['Bubu', 'Koko', 'Teddy'] },
  { id: 'panda', name: 'Panda', subtitle: 'Panda bulat minimalis yang bersahabat', defaultAccent: '#789879', suggestedNames: ['Pao', 'Bambu', 'Mochi'] },
  { id: 'capybara', name: 'Capybara', subtitle: 'Kapibara santai peneman fokus kerja', defaultAccent: '#C89B6E', suggestedNames: ['Capy', 'Santai', 'Yuzu'] },
  { id: 'strawberry', name: 'Strawberry', subtitle: 'Stroberi mungil ceria berdaun hijau', defaultAccent: '#EA6F88', suggestedNames: ['Berry', 'Pipi', 'Ichigo'] },
  { id: 'cloudy', name: 'Cloudy', subtitle: 'Awan lembut dengan ekspresi damai', defaultAccent: '#7DBAE0', suggestedNames: ['Awan', 'Kumo', 'Nara'] },
  { id: 'little-star', name: 'Little Star', subtitle: 'Bintang kecil ceria penuh semangat', defaultAccent: '#EAB308', suggestedNames: ['Bintang', 'Lumi', 'Hoshi'] },
];

// ============================================================================
// 5. BACKGROUND PRESETS, PATTERNS & GALLERY
// ============================================================================

export const SOLID_BACKGROUND_PRESETS: Array<{ id: string; name: string; hex: string | null }> = [
  { id: 'theme-default', name: 'Theme Default', hex: null },
  { id: 'neutral-white', name: 'Neutral White', hex: '#FFFFFF' },
  { id: 'soft-gray', name: 'Soft Gray', hex: '#F3F6F9' },
  { id: 'warm-ivory', name: 'Warm Ivory', hex: '#F8F5EE' },
  { id: 'soft-pink', name: 'Soft Pink', hex: '#FFF2F7' },
  { id: 'lavender-tint', name: 'Lavender Tint', hex: '#F5F0FF' },
  { id: 'sage-tint', name: 'Sage Tint', hex: '#F1F6F0' },
  { id: 'midnight', name: 'Midnight', hex: '#0F172A' },
];

export interface GradientPresetDefinition {
  id: Exclude<GradientPresetId, 'custom'>;
  name: string;
  direction: number;
  start: string;
  middle?: string;
  end: string;
  darkStart: string;
  darkEnd: string;
}

export const GRADIENT_PRESETS: GradientPresetDefinition[] = [
  { id: 'rose-gradient', name: 'Rose Gradient', direction: 135, start: '#FFF1F7', middle: '#FCE7F3', end: '#FDF2F8', darkStart: '#231320', darkEnd: '#14111D' },
  { id: 'lavender-dream', name: 'Lavender Dream', direction: 135, start: '#F5F0FF', middle: '#EDE9FE', end: '#F0F5FF', darkStart: '#1B1530', darkEnd: '#101424' },
  { id: 'ocean-breeze', name: 'Ocean Breeze', direction: 135, start: '#EFF6FF', middle: '#E6F2FC', end: '#F0FDFA', darkStart: '#0D1C30', darkEnd: '#0D1E26' },
  { id: 'emerald-calm', name: 'Emerald Calm', direction: 135, start: '#ECFDF5', middle: '#EFF7F1', end: '#F4FBF7', darkStart: '#0D2119', darkEnd: '#0F171A' },
  { id: 'peach-sunset', name: 'Peach Sunset', direction: 135, start: '#FFF7ED', middle: '#FFF0E5', end: '#FFF1F2', darkStart: '#261813', darkEnd: '#1C1319' },
  { id: 'champagne-glow', name: 'Champagne Glow', direction: 135, start: '#FBF8F0', middle: '#F6EFE0', end: '#FAF7F2', darkStart: '#1F1B14', darkEnd: '#12110E' },
  { id: 'midnight-aurora', name: 'Midnight Aurora', direction: 135, start: '#EEF2FF', middle: '#E0F2FE', end: '#F3E8FF', darkStart: '#0C1224', darkEnd: '#18112B' },
  { id: 'pastel-rainbow', name: 'Pastel Rainbow', direction: 135, start: '#FFF1F7', middle: '#F3F0FF', end: '#ECFDF5', darkStart: '#1E1525', darkEnd: '#101E20' },
];

export const PATTERN_LIST: Array<{ id: BackgroundPatternId; name: string }> = [
  { id: 'none', name: 'Tanpa Pattern' },
  { id: 'dots', name: 'Dots' },
  { id: 'grid', name: 'Grid' },
  { id: 'soft-waves', name: 'Soft Waves' },
  { id: 'botanical-leaves', name: 'Botanical Leaves' },
  { id: 'tiny-hearts', name: 'Tiny Hearts' },
  { id: 'stars', name: 'Stars' },
  { id: 'clouds', name: 'Clouds' },
  { id: 'sakura', name: 'Sakura' },
  { id: 'floral', name: 'Floral' },
  { id: 'checkerboard', name: 'Checkerboard' },
  { id: 'geometric-lines', name: 'Geometric Lines' },
  { id: 'elegant-marble', name: 'Elegant Marble' },
  { id: 'abstract-shapes', name: 'Abstract Shapes' },
  { id: 'minimal-sparkles', name: 'Minimal Sparkles' },
];

export interface BackgroundGalleryItem {
  id: string;
  name: string;
  category: BackgroundGalleryCategory;
  lightCss: string;
  darkCss: string;
  patternId?: BackgroundPatternId;
  patternOpacity?: number;
}

export const BACKGROUND_GALLERY: BackgroundGalleryItem[] = [
  {
    id: 'gal_min_paper',
    name: 'Kertas Arsip Halus',
    category: 'minimalist',
    lightCss: 'linear-gradient(180deg, #FAFAFA 0%, #F4F6F8 100%)',
    darkCss: 'linear-gradient(180deg, #0D1017 0%, #121824 100%)',
    patternId: 'grid',
    patternOpacity: 0.05,
  },
  {
    id: 'gal_pastel_rose',
    name: 'Pastel Blush Mist',
    category: 'pastel',
    lightCss: 'radial-gradient(circle at 12% 18%, #FCE7F3 0%, transparent 48%), radial-gradient(circle at 86% 80%, #EDE9FE 0%, transparent 50%), #FFF9FB',
    darkCss: 'radial-gradient(circle at 12% 18%, rgba(219,99,152,0.18) 0%, transparent 50%), radial-gradient(circle at 86% 80%, rgba(150,113,207,0.16) 0%, transparent 52%), #14101C',
  },
  {
    id: 'gal_cute_hearts',
    name: 'Pastel Hearts Studio',
    category: 'cute',
    lightCss: 'linear-gradient(135deg, #FFF5F8 0%, #FFF0F6 50%, #F7F2FF 100%)',
    darkCss: 'linear-gradient(135deg, #1A121F 0%, #201526 55%, #171426 100%)',
    patternId: 'tiny-hearts',
    patternOpacity: 0.1,
  },
  {
    id: 'gal_nature_meadow',
    name: 'Embun Pagi Hijau',
    category: 'nature',
    lightCss: 'radial-gradient(circle at 85% 15%, #DCFCE7 0%, transparent 45%), linear-gradient(160deg, #F4F8F2 0%, #EBF2E8 100%)',
    darkCss: 'radial-gradient(circle at 85% 15%, rgba(5,150,105,0.16) 0%, transparent 45%), linear-gradient(160deg, #0D1610 0%, #111D15 100%)',
    patternId: 'botanical-leaves',
    patternOpacity: 0.08,
  },
  {
    id: 'gal_luxury_marble',
    name: 'Ivory Champagne Silk',
    category: 'luxury',
    lightCss: 'radial-gradient(circle at 20% 20%, #F6EAD4 0%, transparent 48%), linear-gradient(145deg, #FAF7F0 0%, #F2ECE0 100%)',
    darkCss: 'radial-gradient(circle at 20% 20%, rgba(173,140,81,0.18) 0%, transparent 48%), linear-gradient(145deg, #100E0C 0%, #181410 100%)',
    patternId: 'elegant-marble',
    patternOpacity: 0.08,
  },
  {
    id: 'gal_abstract_wave',
    name: 'Gelombang Modern',
    category: 'abstract',
    lightCss: 'radial-gradient(circle at 10% 85%, #DBEAFE 0%, transparent 48%), radial-gradient(circle at 90% 10%, #E0F2FE 0%, transparent 45%), #F4F7FB',
    darkCss: 'radial-gradient(circle at 10% 85%, rgba(54,117,200,0.2) 0%, transparent 48%), radial-gradient(circle at 90% 10%, rgba(14,165,233,0.14) 0%, transparent 45%), #0B1322',
    patternId: 'soft-waves',
    patternOpacity: 0.08,
  },
  {
    id: 'gal_botanical_sage',
    name: 'Herbarium Sage',
    category: 'botanical',
    lightCss: 'linear-gradient(135deg, #F5F8F3 0%, #E8F0E5 100%)',
    darkCss: 'linear-gradient(135deg, #0F1711 0%, #142018 100%)',
    patternId: 'floral',
    patternOpacity: 0.08,
  },
  {
    id: 'gal_dreamy_clouds',
    name: 'Langit Awan Senja',
    category: 'dreamy',
    lightCss: 'radial-gradient(circle at 80% 20%, #E9D5FF 0%, transparent 46%), radial-gradient(circle at 20% 80%, #BAE6FD 0%, transparent 46%), #F8F7FF',
    darkCss: 'radial-gradient(circle at 80% 20%, rgba(150,113,207,0.2) 0%, transparent 46%), radial-gradient(circle at 20% 80%, rgba(92,166,205,0.16) 0%, transparent 46%), #110F22',
    patternId: 'clouds',
    patternOpacity: 0.09,
  },
  {
    id: 'gal_dark_obsidian',
    name: 'Obsidian Executive',
    category: 'dark',
    lightCss: 'linear-gradient(145deg, #E7ECF3 0%, #DCE4EE 100%)',
    darkCss: 'radial-gradient(circle at 80% 15%, rgba(59,130,246,0.15) 0%, transparent 42%), linear-gradient(145deg, #080C15 0%, #101726 100%)',
    patternId: 'geometric-lines',
    patternOpacity: 0.06,
  },
  {
    id: 'gal_seasonal_sakura',
    name: 'Musim Semi Sakura',
    category: 'seasonal',
    lightCss: 'radial-gradient(circle at 85% 15%, #FBCFE8 0%, transparent 45%), linear-gradient(150deg, #FFF7FA 0%, #FCEBF3 100%)',
    darkCss: 'radial-gradient(circle at 85% 15%, rgba(236,72,153,0.16) 0%, transparent 45%), linear-gradient(150deg, #191019 0%, #221422 100%)',
    patternId: 'sakura',
    patternOpacity: 0.1,
  },
];

// ============================================================================
// 6. SEASONAL COLLECTIONS (8 OPT-IN EDITIONS)
// ============================================================================

export interface SeasonalCollectionDefinition {
  id: SeasonalCollectionId;
  name: string;
  description: string;
  accentHex: string;
  secondaryHex: string;
  suggestedPattern: BackgroundPatternId;
  defaultWindowHint: string;
}

export const SEASONAL_COLLECTION_LIST: SeasonalCollectionDefinition[] = [
  {
    id: 'ramadan-eid',
    name: 'Ramadan & Eid Edition',
    description: 'Ornamen bulan sabit, lentera elegan, dan aksen emerald-emas hangat.',
    accentHex: '#059669',
    secondaryHex: '#AD8C51',
    suggestedPattern: 'geometric-lines',
    defaultWindowHint: 'Dapat diatur tanggal mulai & berakhir setiap tahun',
  },
  {
    id: 'sakura',
    name: 'Sakura Edition',
    description: 'Ilustrasi kelopak bunga sakura lembut bernuansa merah muda pucat.',
    accentHex: '#EC4899',
    secondaryHex: '#F9A8D4',
    suggestedPattern: 'sakura',
    defaultWindowHint: 'Maret – Mei (opsional)',
  },
  {
    id: 'valentine',
    name: "Valentine's Edition",
    description: 'Aksen hati mungil, pita lembut, dan sentuhan pastel romantis.',
    accentHex: '#DB6398',
    secondaryHex: '#F472B6',
    suggestedPattern: 'tiny-hearts',
    defaultWindowHint: 'Februari (opsional)',
  },
  {
    id: 'christmas-winter',
    name: 'Christmas & Winter Edition',
    description: 'Kepingan salju lembut dan nuansa musim dingin hangat.',
    accentHex: '#0284C7',
    secondaryHex: '#B83F52',
    suggestedPattern: 'stars',
    defaultWindowHint: 'Desember – Januari (opsional)',
  },
  {
    id: 'new-year',
    name: 'New Year Edition',
    description: 'Kilau bintang emas dan perayaan tahun baru yang elegan.',
    accentHex: '#CA8A04',
    secondaryHex: '#334155',
    suggestedPattern: 'minimal-sparkles',
    defaultWindowHint: 'Akhir Desember – Awal Januari (opsional)',
  },
  {
    id: 'indonesia-merdeka',
    name: 'Indonesia Merdeka Edition',
    description: 'Aksen merah putih modern dan ornamen Nusantara yang formal.',
    accentHex: '#B91C1C',
    secondaryHex: '#F8FAFC',
    suggestedPattern: 'geometric-lines',
    defaultWindowHint: 'Agustus (opsional)',
  },
  {
    id: 'autumn',
    name: 'Autumn Edition',
    description: 'Daun musim gugur hangat dengan palet cokelat karamel dan amber.',
    accentHex: '#C2410C',
    secondaryHex: '#92705B',
    suggestedPattern: 'botanical-leaves',
    defaultWindowHint: 'September – November (opsional)',
  },
  {
    id: 'birthday',
    name: 'Birthday Edition',
    description: 'Balon elegan, kue kecil, dan confetti ceria — aktif manual kapan saja.',
    accentHex: '#8B5CF6',
    secondaryHex: '#EC4899',
    suggestedPattern: 'minimal-sparkles',
    defaultWindowHint: 'Aktif manual sesuai keinginan',
  },
];

// ============================================================================
// 7. DEFAULT PREFERENCES, STARTER PRESETS & SMART RECOMMENDATIONS
// ============================================================================

export function createDefaultAppearanceConfig(): AppearanceConfigPayload {
  return {
    schemaVersion: APPEARANCE_SCHEMA_VERSION,
    themeId: 'professional',
    colorSchemeId: 'notary-teal',
    customColorId: null,
    customPrimaryColor: null,
    colorApplicationLevel: 'balanced',
    appearanceMode: 'light',
    typography: {
      fontFamily: 'inter',
      fontSize: 'default',
      fontWeight: 'standard',
    },
    components: {
      cardRadius: 'theme-default',
      cardStyle: 'theme-default',
      buttonStyle: 'theme-default',
      headerStyle: 'theme-default',
      sidebarStyle: 'standard',
      layoutDensity: 'comfortable',
    },
    mascot: {
      enabled: false,
      mascotId: 'none',
      mascotName: '',
      accentColor: null,
      size: 'medium',
      position: 'bottom-right',
      animationEnabled: true,
      frequency: 'balanced',
      placements: {
        welcomeBanner: true,
        dashboard: true,
        sidebar: false,
        emptyState: true,
        successState: true,
        workManagement: true,
        calendar: true,
        financialDashboard: false,
        loadingState: false,
      },
    },
    decoration: {
      intensity: 'none',
      backgroundDecoration: false,
      stickers: false,
      decorativeIllustrations: false,
    },
    background: {
      type: 'theme-default',
      solidColor: null,
      gradientId: null,
      gradientDirection: 135,
      gradientStartColor: null,
      gradientMiddleColor: null,
      gradientEndColor: null,
      gradientIntensity: 0.6,
      gradientOpacity: 0.85,
      patternId: 'none',
      patternOpacity: 0.08,
      patternScale: 1,
      patternSpacing: 32,
      patternColor: null,
      galleryItemId: null,
      customAssetId: null,
      imagePosition: 'center',
      imageFit: 'cover',
      overlayColor: '#FFFFFF',
      overlayOpacity: 0.35,
      blurIntensity: 0,
      imageBrightness: 1,
      imageContrast: 1,
    },
    animation: {
      mode: 'normal',
      celebrationEnabled: false,
      celebrationEffect: 'confetti',
      chartAnimation: true,
      mascotAnimation: true,
    },
    seasonal: {
      enabled: false,
      collectionId: null,
      intensity: 'subtle',
      autoSchedule: false,
      scheduleStartDate: null,
      scheduleEndDate: null,
    },
    chartPreferences: {
      paletteMode: 'follow-theme',
    },
  };
}

export function createDefaultAppearancePreferences(): AppearancePreferences {
  const now = new Date().toISOString();
  return {
    ...createDefaultAppearanceConfig(),
    activePresetId: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

function patchConfig(
  overrides: Partial<
    Omit<
      AppearanceConfigPayload,
      | 'typography'
      | 'components'
      | 'mascot'
      | 'decoration'
      | 'background'
      | 'animation'
      | 'seasonal'
      | 'chartPreferences'
    >
  > & {
    typography?: Partial<AppearanceConfigPayload['typography']>;
    components?: Partial<AppearanceConfigPayload['components']>;
    mascot?: Partial<Omit<AppearanceConfigPayload['mascot'], 'placements'>> & {
      placements?: Partial<AppearanceConfigPayload['mascot']['placements']>;
    };
    decoration?: Partial<AppearanceConfigPayload['decoration']>;
    background?: Partial<AppearanceConfigPayload['background']>;
    animation?: Partial<AppearanceConfigPayload['animation']>;
    seasonal?: Partial<AppearanceConfigPayload['seasonal']>;
    chartPreferences?: Partial<AppearanceConfigPayload['chartPreferences']>;
  },
): AppearanceConfigPayload {
  const base = createDefaultAppearanceConfig();
  return {
    ...base,
    ...overrides,
    typography: { ...base.typography, ...(overrides.typography || {}) },
    components: { ...base.components, ...(overrides.components || {}) },
    mascot: {
      ...base.mascot,
      ...(overrides.mascot || {}),
      placements: {
        ...base.mascot.placements,
        ...(overrides.mascot?.placements || {}),
      },
    },
    decoration: { ...base.decoration, ...(overrides.decoration || {}) },
    background: { ...base.background, ...(overrides.background || {}) },
    animation: { ...base.animation, ...(overrides.animation || {}) },
    seasonal: { ...base.seasonal, ...(overrides.seasonal || {}) },
    chartPreferences: { ...base.chartPreferences, ...(overrides.chartPreferences || {}) },
  };
}

export interface CuratedRecommendation {
  id: string;
  collection: 'Professional Collection' | 'Cute Collection' | 'Elegant Collection' | 'Calm Collection' | 'Bold Collection';
  name: string;
  subtitle: string;
  config: AppearanceConfigPayload;
}

export const STARTER_PRESETS: Array<{
  id: string;
  name: string;
  description: string;
  config: AppearanceConfigPayload;
}> = [
  {
    id: 'starter_office_mode',
    name: 'Office Mode',
    description: 'Professional + Notary Teal · Light · Compact · Tanpa Mascot',
    config: patchConfig({
      themeId: 'professional',
      colorSchemeId: 'notary-teal',
      appearanceMode: 'light',
      typography: { fontFamily: 'inter' },
      components: { layoutDensity: 'compact' },
    }),
  },
  {
    id: 'starter_pink_office',
    name: 'Pink Office',
    description: 'Professional + Rose Pink · Formal elegan dengan aksen pink tanpa dekorasi lucu',
    config: patchConfig({
      themeId: 'professional',
      colorSchemeId: 'rose-pink',
      appearanceMode: 'light',
      colorApplicationLevel: 'balanced',
      typography: { fontFamily: 'plus-jakarta-sans' },
      components: { layoutDensity: 'comfortable' },
      mascot: { enabled: false, mascotId: 'none' },
      decoration: { intensity: 'none', backgroundDecoration: false, stickers: false, decorativeIllustrations: false },
    }),
  },
  {
    id: 'starter_pink_paradise',
    name: 'Pink Paradise',
    description: 'Kawaii + Baby Pink · Bunny Mascot · Heart Pattern · Playful',
    config: patchConfig({
      themeId: 'kawaii',
      colorSchemeId: 'baby-pink',
      appearanceMode: 'light',
      colorApplicationLevel: 'full',
      typography: { fontFamily: 'nunito' },
      components: { cardRadius: 'extra-rounded', buttonStyle: 'pill' },
      mascot: { enabled: true, mascotId: 'bunny', mascotName: 'Mochi' },
      decoration: { intensity: 'playful', backgroundDecoration: true, stickers: true, decorativeIllustrations: true },
      background: { type: 'pattern', patternId: 'tiny-hearts', patternOpacity: 0.1 },
      animation: { mode: 'playful', celebrationEnabled: true, celebrationEffect: 'floating-hearts' },
    }),
  },
  {
    id: 'starter_lavender_dream',
    name: 'Lavender Dream',
    description: 'Dreamy + Lavender · Quicksand · Cloud Pattern · Cloudy Mascot',
    config: patchConfig({
      themeId: 'dreamy',
      colorSchemeId: 'lavender',
      appearanceMode: 'light',
      typography: { fontFamily: 'quicksand' },
      mascot: { enabled: true, mascotId: 'cloudy', mascotName: 'Kumo' },
      decoration: { intensity: 'subtle', backgroundDecoration: true, stickers: false, decorativeIllustrations: true },
      background: { type: 'pattern', patternId: 'clouds', patternOpacity: 0.1 },
    }),
  },
  {
    id: 'starter_midnight_executive',
    name: 'Midnight Executive',
    description: 'Luxury + Champagne Gold · Dark Mode · Manrope · Minimal Decoration',
    config: patchConfig({
      themeId: 'luxury',
      colorSchemeId: 'champagne-gold',
      appearanceMode: 'dark',
      typography: { fontFamily: 'manrope' },
      decoration: { intensity: 'subtle', backgroundDecoration: false, stickers: false, decorativeIllustrations: false },
    }),
  },
  {
    id: 'starter_forest_calm',
    name: 'Forest Calm',
    description: 'Nature + Sage Green · Light · Botanical Leaves',
    config: patchConfig({
      themeId: 'nature',
      colorSchemeId: 'sage-green',
      appearanceMode: 'light',
      typography: { fontFamily: 'plus-jakarta-sans' },
      background: { type: 'pattern', patternId: 'botanical-leaves', patternOpacity: 0.09 },
      decoration: { intensity: 'subtle', backgroundDecoration: true },
    }),
  },
];

export const SMART_RECOMMENDATIONS: CuratedRecommendation[] = [
  // Professional Collection
  { id: 'rec_prof_teal', collection: 'Professional Collection', name: 'Notara Classic Teal', subtitle: 'Professional + Notary Teal', config: patchConfig({ themeId: 'professional', colorSchemeId: 'notary-teal' }) },
  { id: 'rec_prof_ocean', collection: 'Professional Collection', name: 'Corporate Ocean', subtitle: 'Professional + Ocean Blue', config: patchConfig({ themeId: 'professional', colorSchemeId: 'ocean-blue' }) },
  { id: 'rec_prof_pink', collection: 'Professional Collection', name: 'Formal Rose Pink', subtitle: 'Professional + Rose Pink (Tanpa Mascot)', config: patchConfig({ themeId: 'professional', colorSchemeId: 'rose-pink', typography: { fontFamily: 'plus-jakarta-sans' } }) },
  { id: 'rec_prof_navy', collection: 'Professional Collection', name: 'Executive Navy', subtitle: 'Professional + Midnight Navy', config: patchConfig({ themeId: 'professional', colorSchemeId: 'midnight-navy' }) },
  { id: 'rec_min_graphite', collection: 'Professional Collection', name: 'Monochrome Focus', subtitle: 'Minimalist + Graphite', config: patchConfig({ themeId: 'minimalist', colorSchemeId: 'graphite', typography: { fontFamily: 'dm-sans' } }) },
  // Cute Collection
  { id: 'rec_cute_bunny', collection: 'Cute Collection', name: 'Mochi Bunny Pink', subtitle: 'Kawaii + Baby Pink + Bunny', config: patchConfig({ themeId: 'kawaii', colorSchemeId: 'baby-pink', colorApplicationLevel: 'full', typography: { fontFamily: 'nunito' }, mascot: { enabled: true, mascotId: 'bunny', mascotName: 'Mochi' }, decoration: { intensity: 'playful', backgroundDecoration: true, stickers: true, decorativeIllustrations: true }, background: { type: 'pattern', patternId: 'tiny-hearts', patternOpacity: 0.1 }, animation: { mode: 'playful', celebrationEnabled: true, celebrationEffect: 'floating-hearts' } }) },
  { id: 'rec_cute_kitty', collection: 'Cute Collection', name: 'Lavender Kitty', subtitle: 'Kawaii + Lavender + Kitty', config: patchConfig({ themeId: 'kawaii', colorSchemeId: 'lavender', typography: { fontFamily: 'quicksand' }, mascot: { enabled: true, mascotId: 'kitty', mascotName: 'Momo' }, decoration: { intensity: 'playful', backgroundDecoration: true, stickers: true, decorativeIllustrations: true }, background: { type: 'pattern', patternId: 'stars', patternOpacity: 0.1 }, animation: { mode: 'playful', celebrationEnabled: true, celebrationEffect: 'sparkles' } }) },
  { id: 'rec_cute_teddy', collection: 'Cute Collection', name: 'Peach Teddy', subtitle: 'Kawaii + Peach Coral + Teddy', config: patchConfig({ themeId: 'kawaii', colorSchemeId: 'peach-coral', typography: { fontFamily: 'nunito' }, mascot: { enabled: true, mascotId: 'teddy', mascotName: 'Bubu' }, decoration: { intensity: 'playful', backgroundDecoration: true, stickers: true, decorativeIllustrations: true }, background: { type: 'pattern', patternId: 'dots', patternOpacity: 0.1 } }) },
  { id: 'rec_cute_capy', collection: 'Cute Collection', name: 'Sage Capybara', subtitle: 'Kawaii + Sage Green + Capybara', config: patchConfig({ themeId: 'kawaii', colorSchemeId: 'sage-green', typography: { fontFamily: 'nunito' }, mascot: { enabled: true, mascotId: 'capybara', mascotName: 'Yuzu' }, decoration: { intensity: 'playful', backgroundDecoration: true, stickers: true, decorativeIllustrations: true }, background: { type: 'pattern', patternId: 'botanical-leaves', patternOpacity: 0.1 } }) },
  { id: 'rec_cute_cloudy', collection: 'Cute Collection', name: 'Sky Cloudy', subtitle: 'Kawaii + Sky Blue + Cloudy', config: patchConfig({ themeId: 'kawaii', colorSchemeId: 'sky-blue', typography: { fontFamily: 'quicksand' }, mascot: { enabled: true, mascotId: 'cloudy', mascotName: 'Kumo' }, decoration: { intensity: 'playful', backgroundDecoration: true, stickers: true, decorativeIllustrations: true }, background: { type: 'pattern', patternId: 'clouds', patternOpacity: 0.1 } }) },
  // Elegant Collection
  { id: 'rec_lux_gold', collection: 'Elegant Collection', name: 'Champagne Noir', subtitle: 'Luxury + Champagne Gold · Dark', config: patchConfig({ themeId: 'luxury', colorSchemeId: 'champagne-gold', appearanceMode: 'dark', typography: { fontFamily: 'manrope' }, decoration: { intensity: 'subtle' } }) },
  { id: 'rec_lux_mocha', collection: 'Elegant Collection', name: 'Warm Mocha Atelier', subtitle: 'Luxury + Mocha Brown · Light', config: patchConfig({ themeId: 'luxury', colorSchemeId: 'mocha-brown', appearanceMode: 'light', typography: { fontFamily: 'manrope' }, decoration: { intensity: 'subtle' } }) },
  { id: 'rec_lux_navy', collection: 'Elegant Collection', name: 'Sovereign Navy', subtitle: 'Luxury + Midnight Navy', config: patchConfig({ themeId: 'luxury', colorSchemeId: 'midnight-navy', appearanceMode: 'dark', typography: { fontFamily: 'manrope' } }) },
  { id: 'rec_glass_emerald', collection: 'Elegant Collection', name: 'Emerald Frost', subtitle: 'Glassmorphism + Emerald', config: patchConfig({ themeId: 'glassmorphism', colorSchemeId: 'emerald', typography: { fontFamily: 'plus-jakarta-sans' } }) },
  // Calm Collection
  { id: 'rec_nat_sage', collection: 'Calm Collection', name: 'Botanical Sage', subtitle: 'Nature + Sage Green', config: patchConfig({ themeId: 'nature', colorSchemeId: 'sage-green', background: { type: 'pattern', patternId: 'botanical-leaves', patternOpacity: 0.09 }, decoration: { intensity: 'subtle', backgroundDecoration: true } }) },
  { id: 'rec_drm_lav', collection: 'Calm Collection', name: 'Soft Lavender Sky', subtitle: 'Dreamy + Lavender', config: patchConfig({ themeId: 'dreamy', colorSchemeId: 'lavender', typography: { fontFamily: 'quicksand' }, background: { type: 'gradient', gradientId: 'lavender-dream' } }) },
  { id: 'rec_drm_sky', collection: 'Calm Collection', name: 'Airy Sky Blue', subtitle: 'Dreamy + Sky Blue', config: patchConfig({ themeId: 'dreamy', colorSchemeId: 'sky-blue', typography: { fontFamily: 'quicksand' }, background: { type: 'gradient', gradientId: 'ocean-breeze' } }) },
  { id: 'rec_min_ivory', collection: 'Calm Collection', name: 'Minimalist Warm Ivory', subtitle: 'Minimalist + Mocha Brown', config: patchConfig({ themeId: 'minimalist', colorSchemeId: 'mocha-brown', background: { type: 'solid', solidColor: '#F8F5EE' } }) },
  // Bold Collection
  { id: 'rec_dark_purple', collection: 'Bold Collection', name: 'Obsidian Royal', subtitle: 'Modern Dark + Royal Purple', config: patchConfig({ themeId: 'modern-dark', colorSchemeId: 'royal-purple', appearanceMode: 'dark', typography: { fontFamily: 'manrope' } }) },
  { id: 'rec_glass_ocean', collection: 'Bold Collection', name: 'Ocean Glass', subtitle: 'Glassmorphism + Ocean Blue', config: patchConfig({ themeId: 'glassmorphism', colorSchemeId: 'ocean-blue', typography: { fontFamily: 'plus-jakarta-sans' } }) },
  { id: 'rec_prof_cherry', collection: 'Bold Collection', name: 'Crimson Counsel', subtitle: 'Professional + Cherry Red', config: patchConfig({ themeId: 'professional', colorSchemeId: 'cherry-red', typography: { fontFamily: 'lato' } }) },
  { id: 'rec_min_hotpink', collection: 'Bold Collection', name: 'Modern Hot Pink', subtitle: 'Minimalist + Hot Pink', config: patchConfig({ themeId: 'minimalist', colorSchemeId: 'hot-pink', typography: { fontFamily: 'poppins' } }) },
];

// ============================================================================
// 8. VALIDATION, SANITIZATION, MIGRATION & SERIALIZATION
// ============================================================================

const VALID_THEMES = new Set<string>(Object.keys(THEME_REGISTRY));
const VALID_COLORS = new Set<string>([...Object.keys(COLOR_SCHEME_REGISTRY), 'custom']);
const VALID_COLOR_LEVELS = new Set<ColorApplicationLevel>(['accent-only', 'balanced', 'full']);
const VALID_MODES = new Set<AppearanceMode>(['light', 'dark', 'system']);
const VALID_FONTS = new Set<string>(Object.keys(FONT_REGISTRY));
const VALID_FONT_SIZES = new Set<FontSizeScale>(['small', 'default', 'large', 'extra-large']);
const VALID_FONT_WEIGHTS = new Set<FontWeightScale>(['standard', 'medium', 'strong']);
const VALID_CARD_RADII = new Set<CardRadiusOption>(['theme-default', 'standard', 'rounded', 'extra-rounded', 'soft-bubble']);
const VALID_CARD_STYLES = new Set<CardStyleOption>(['theme-default', 'flat', 'bordered', 'soft-shadow', 'elevated', 'glass']);
const VALID_BTN_STYLES = new Set<ButtonStyleOption>(['theme-default', 'standard', 'rounded', 'pill', 'soft']);
const VALID_HEADER_STYLES = new Set<HeaderStyleOption>(['theme-default', 'standard', 'solid', 'gradient', 'minimal', 'decorative', 'glass']);
const VALID_SIDEBAR_STYLES = new Set<SidebarStyleOption>(['standard', 'compact', 'icon-only', 'rounded', 'floating']);
const VALID_DENSITIES = new Set<LayoutDensity>(['compact', 'comfortable', 'spacious']);
const VALID_MASCOTS = new Set<string>(MASCOT_LIST.map((m) => m.id));
const VALID_MASCOT_SIZES = new Set<MascotSize>(['small', 'medium', 'large']);
const VALID_MASCOT_POS = new Set<MascotPosition>(['bottom-right', 'bottom-left', 'top-right']);
const VALID_MASCOT_FREQ = new Set<MascotFrequency>(['always', 'balanced', 'minimal']);
const VALID_DECOR_INTENSITY = new Set<DecorationIntensity>(['none', 'subtle', 'playful', 'full']);
const VALID_BG_TYPES = new Set<BackgroundType>(['theme-default', 'solid', 'gradient', 'pattern', 'gallery', 'custom-image']);
const VALID_PATTERNS = new Set<string>(PATTERN_LIST.map((p) => p.id));
const VALID_GRADIENTS = new Set<string>([...GRADIENT_PRESETS.map((g) => g.id), 'custom']);
const VALID_ANIM_MODES = new Set<AnimationMode>(['off', 'reduced', 'normal', 'playful']);
const VALID_CELEBRATIONS = new Set<CelebrationEffect>(['confetti', 'sparkles', 'floating-hearts', 'flower-petals', 'star-burst', 'soft-glow', 'mascot-celebration']);
const VALID_SEASONALS = new Set<string>(SEASONAL_COLLECTION_LIST.map((s) => s.id));
const VALID_CHART_MODES = new Set<ChartPaletteMode>(['follow-theme', 'standard-analytics']);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function pickEnum<T extends string>(val: unknown, valid: Set<string>, fallback: T): T {
  return typeof val === 'string' && valid.has(val) ? (val as T) : fallback;
}

function safeOptionalHex(val: unknown): string | null {
  return typeof val === 'string' && isValidHexColor(val) ? normalizeHexColor(val) : null;
}

function safeOptionalDate(val: unknown): string | null {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : null;
}

export function sanitizeAppearanceConfig(raw: unknown): AppearanceConfigPayload {
  const def = createDefaultAppearanceConfig();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  const typo = (r.typography && typeof r.typography === 'object' ? r.typography : {}) as Record<string, unknown>;
  const comp = (r.components && typeof r.components === 'object' ? r.components : {}) as Record<string, unknown>;
  const masc = (r.mascot && typeof r.mascot === 'object' ? r.mascot : {}) as Record<string, unknown>;
  const mPlace = (masc.placements && typeof masc.placements === 'object' ? masc.placements : {}) as Record<string, unknown>;
  const decor = (r.decoration && typeof r.decoration === 'object' ? r.decoration : {}) as Record<string, unknown>;
  const bg = (r.background && typeof r.background === 'object' ? r.background : {}) as Record<string, unknown>;
  const anim = (r.animation && typeof r.animation === 'object' ? r.animation : {}) as Record<string, unknown>;
  const seas = (r.seasonal && typeof r.seasonal === 'object' ? r.seasonal : {}) as Record<string, unknown>;
  const chart = (r.chartPreferences && typeof r.chartPreferences === 'object' ? r.chartPreferences : {}) as Record<string, unknown>;

  const colorSchemeId = pickEnum<ColorSchemeId>(r.colorSchemeId, VALID_COLORS, def.colorSchemeId);
  const customPrimaryColor = safeOptionalHex(r.customPrimaryColor);

  return {
    schemaVersion: APPEARANCE_SCHEMA_VERSION,
    themeId: pickEnum<ThemeId>(r.themeId, VALID_THEMES, def.themeId),
    colorSchemeId: colorSchemeId === 'custom' && !customPrimaryColor ? def.colorSchemeId : colorSchemeId,
    customColorId: typeof r.customColorId === 'string' ? r.customColorId.slice(0, 128) : null,
    customPrimaryColor,
    colorApplicationLevel: pickEnum<ColorApplicationLevel>(r.colorApplicationLevel, VALID_COLOR_LEVELS, def.colorApplicationLevel),
    appearanceMode: pickEnum<AppearanceMode>(r.appearanceMode, VALID_MODES, def.appearanceMode),
    typography: {
      fontFamily: pickEnum<FontFamilyId>(typo.fontFamily, VALID_FONTS, def.typography.fontFamily),
      fontSize: pickEnum<FontSizeScale>(typo.fontSize, VALID_FONT_SIZES, def.typography.fontSize),
      fontWeight: pickEnum<FontWeightScale>(typo.fontWeight, VALID_FONT_WEIGHTS, def.typography.fontWeight),
    },
    components: {
      cardRadius: pickEnum<CardRadiusOption>(comp.cardRadius, VALID_CARD_RADII, def.components.cardRadius),
      cardStyle: pickEnum<CardStyleOption>(comp.cardStyle, VALID_CARD_STYLES, def.components.cardStyle),
      buttonStyle: pickEnum<ButtonStyleOption>(comp.buttonStyle, VALID_BTN_STYLES, def.components.buttonStyle),
      headerStyle: pickEnum<HeaderStyleOption>(comp.headerStyle, VALID_HEADER_STYLES, def.components.headerStyle),
      sidebarStyle: pickEnum<SidebarStyleOption>(comp.sidebarStyle, VALID_SIDEBAR_STYLES, def.components.sidebarStyle),
      layoutDensity: pickEnum<LayoutDensity>(comp.layoutDensity, VALID_DENSITIES, def.components.layoutDensity),
    },
    mascot: {
      enabled: Boolean(masc.enabled),
      mascotId: pickEnum<MascotId>(masc.mascotId, VALID_MASCOTS, def.mascot.mascotId),
      mascotName: typeof masc.mascotName === 'string' ? masc.mascotName.trim().slice(0, 32) : '',
      accentColor: safeOptionalHex(masc.accentColor),
      size: pickEnum<MascotSize>(masc.size, VALID_MASCOT_SIZES, def.mascot.size),
      position: pickEnum<MascotPosition>(masc.position, VALID_MASCOT_POS, def.mascot.position),
      animationEnabled: typeof masc.animationEnabled === 'boolean' ? masc.animationEnabled : def.mascot.animationEnabled,
      frequency: pickEnum<MascotFrequency>(masc.frequency, VALID_MASCOT_FREQ, def.mascot.frequency),
      placements: {
        welcomeBanner: typeof mPlace.welcomeBanner === 'boolean' ? mPlace.welcomeBanner : def.mascot.placements.welcomeBanner,
        dashboard: typeof mPlace.dashboard === 'boolean' ? mPlace.dashboard : def.mascot.placements.dashboard,
        sidebar: typeof mPlace.sidebar === 'boolean' ? mPlace.sidebar : def.mascot.placements.sidebar,
        emptyState: typeof mPlace.emptyState === 'boolean' ? mPlace.emptyState : def.mascot.placements.emptyState,
        successState: typeof mPlace.successState === 'boolean' ? mPlace.successState : def.mascot.placements.successState,
        workManagement: typeof mPlace.workManagement === 'boolean' ? mPlace.workManagement : def.mascot.placements.workManagement,
        calendar: typeof mPlace.calendar === 'boolean' ? mPlace.calendar : def.mascot.placements.calendar,
        financialDashboard: typeof mPlace.financialDashboard === 'boolean' ? mPlace.financialDashboard : def.mascot.placements.financialDashboard,
        loadingState: typeof mPlace.loadingState === 'boolean' ? mPlace.loadingState : def.mascot.placements.loadingState,
      },
    },
    decoration: {
      intensity: pickEnum<DecorationIntensity>(decor.intensity, VALID_DECOR_INTENSITY, def.decoration.intensity),
      backgroundDecoration: Boolean(decor.backgroundDecoration),
      stickers: Boolean(decor.stickers),
      decorativeIllustrations: Boolean(decor.decorativeIllustrations),
    },
    background: {
      type: pickEnum<BackgroundType>(bg.type, VALID_BG_TYPES, def.background.type),
      solidColor: safeOptionalHex(bg.solidColor),
      gradientId: typeof bg.gradientId === 'string' && VALID_GRADIENTS.has(bg.gradientId)
        ? (bg.gradientId as GradientPresetId)
        : null,
      gradientDirection: Math.round(clampNum(bg.gradientDirection, 0, 360, def.background.gradientDirection)),
      gradientStartColor: safeOptionalHex(bg.gradientStartColor),
      gradientMiddleColor: safeOptionalHex(bg.gradientMiddleColor),
      gradientEndColor: safeOptionalHex(bg.gradientEndColor),
      gradientIntensity: Number(clampNum(bg.gradientIntensity, 0.1, 1, def.background.gradientIntensity).toFixed(2)),
      gradientOpacity: Number(clampNum(bg.gradientOpacity, 0.05, 1, def.background.gradientOpacity).toFixed(2)),
      patternId: pickEnum<BackgroundPatternId>(bg.patternId, VALID_PATTERNS, def.background.patternId),
      patternOpacity: Number(clampNum(bg.patternOpacity, 0.02, 0.35, def.background.patternOpacity).toFixed(2)),
      patternScale: Number(clampNum(bg.patternScale, 0.5, 2, def.background.patternScale).toFixed(2)),
      patternSpacing: Math.round(clampNum(bg.patternSpacing, 16, 64, def.background.patternSpacing)),
      patternColor: safeOptionalHex(bg.patternColor),
      galleryItemId: typeof bg.galleryItemId === 'string' ? bg.galleryItemId.slice(0, 64) : null,
      customAssetId: typeof bg.customAssetId === 'string' ? bg.customAssetId.slice(0, 128) : null,
      imagePosition: ['center', 'top', 'bottom', 'left', 'right'].includes(String(bg.imagePosition))
        ? (bg.imagePosition as AppearanceConfigPayload['background']['imagePosition'])
        : 'center',
      imageFit: bg.imageFit === 'contain' ? 'contain' : 'cover',
      overlayColor: safeOptionalHex(bg.overlayColor) || '#FFFFFF',
      overlayOpacity: Number(clampNum(bg.overlayOpacity, 0, 0.85, def.background.overlayOpacity).toFixed(2)),
      blurIntensity: Math.round(clampNum(bg.blurIntensity, 0, 16, def.background.blurIntensity)),
      imageBrightness: Number(clampNum(bg.imageBrightness, 0.5, 1.4, def.background.imageBrightness).toFixed(2)),
      imageContrast: Number(clampNum(bg.imageContrast, 0.6, 1.4, def.background.imageContrast).toFixed(2)),
    },
    animation: {
      mode: pickEnum<AnimationMode>(anim.mode, VALID_ANIM_MODES, def.animation.mode),
      celebrationEnabled: Boolean(anim.celebrationEnabled),
      celebrationEffect: pickEnum<CelebrationEffect>(anim.celebrationEffect, VALID_CELEBRATIONS, def.animation.celebrationEffect),
      chartAnimation: typeof anim.chartAnimation === 'boolean' ? anim.chartAnimation : def.animation.chartAnimation,
      mascotAnimation: typeof anim.mascotAnimation === 'boolean' ? anim.mascotAnimation : def.animation.mascotAnimation,
    },
    seasonal: {
      enabled: Boolean(seas.enabled),
      collectionId: typeof seas.collectionId === 'string' && VALID_SEASONALS.has(seas.collectionId)
        ? (seas.collectionId as SeasonalCollectionId)
        : null,
      intensity: pickEnum<DecorationIntensity>(seas.intensity, VALID_DECOR_INTENSITY, def.seasonal.intensity),
      autoSchedule: Boolean(seas.autoSchedule),
      scheduleStartDate: safeOptionalDate(seas.scheduleStartDate),
      scheduleEndDate: safeOptionalDate(seas.scheduleEndDate),
    },
    chartPreferences: {
      paletteMode: pickEnum<ChartPaletteMode>(chart.paletteMode, VALID_CHART_MODES, def.chartPreferences.paletteMode),
    },
  };
}

export function sanitizeAppearancePreferences(raw: unknown): AppearancePreferences {
  const def = createDefaultAppearancePreferences();
  const config = sanitizeAppearanceConfig(raw);
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  return {
    ...config,
    activePresetId: typeof r.activePresetId === 'string' ? r.activePresetId.slice(0, 128) : null,
    version: Math.max(1, Math.floor(clampNum(r.version, 1, 1000000, 1))),
    createdAt: typeof r.createdAt === 'string' && r.createdAt ? r.createdAt : def.createdAt,
    updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : def.updatedAt,
  };
}

/**
 * Extracts strictly visual configuration for preset storage (never includes business data).
 */
export function serializePresetConfig(config: AppearanceConfigPayload): AppearanceConfigPayload {
  return sanitizeAppearanceConfig(config);
}

// ============================================================================
// 9. GRANULAR RESET HELPERS
// ============================================================================

export function resetThemeOnly(current: AppearanceConfigPayload): AppearanceConfigPayload {
  return {
    ...current,
    themeId: 'professional',
    components: {
      ...current.components,
      cardRadius: 'theme-default',
      cardStyle: 'theme-default',
      buttonStyle: 'theme-default',
      headerStyle: 'theme-default',
    },
  };
}

export function resetColorOnly(current: AppearanceConfigPayload): AppearanceConfigPayload {
  return {
    ...current,
    colorSchemeId: 'notary-teal',
    customColorId: null,
    customPrimaryColor: null,
    colorApplicationLevel: 'balanced',
  };
}

export function resetTypographyOnly(current: AppearanceConfigPayload): AppearanceConfigPayload {
  return {
    ...current,
    typography: createDefaultAppearanceConfig().typography,
  };
}

export function resetDecorationsOnly(current: AppearanceConfigPayload): AppearanceConfigPayload {
  const def = createDefaultAppearanceConfig();
  return {
    ...current,
    mascot: def.mascot,
    decoration: def.decoration,
    seasonal: def.seasonal,
    animation: {
      ...current.animation,
      celebrationEnabled: false,
    },
  };
}

export function resetAllAppearance(): AppearanceConfigPayload {
  return createDefaultAppearanceConfig();
}

// ============================================================================
// 10. TOKEN RESOLVER (45+ SEMANTIC CSS VARIABLES)
// ============================================================================

const CARD_RADIUS_MAP: Record<Exclude<CardRadiusOption, 'theme-default'>, { card: string; input: string; modal: string }> = {
  standard: { card: '8px', input: '8px', modal: '12px' },
  rounded: { card: '14px', input: '10px', modal: '18px' },
  'extra-rounded': { card: '22px', input: '14px', modal: '24px' },
  'soft-bubble': { card: '28px', input: '18px', modal: '28px' },
};

const BUTTON_RADIUS_MAP: Record<Exclude<ButtonStyleOption, 'theme-default'>, string> = {
  standard: '10px',
  rounded: '14px',
  pill: '9999px',
  soft: '14px',
};

const FONT_SIZE_MAP: Record<FontSizeScale, string> = {
  small: '14px',
  default: '15px',
  large: '16.5px',
  'extra-large': '18px',
};

const DENSITY_SCALE_MAP: Record<LayoutDensity, string> = {
  compact: '0.86',
  comfortable: '1',
  spacious: '1.16',
};

const ANIM_DURATION_MAP: Record<AnimationMode, string> = {
  off: '0ms',
  reduced: '100ms',
  normal: '180ms',
  playful: '240ms',
};

export function resolveAppearanceMode(
  mode: AppearanceMode,
  systemPrefersDark: boolean,
): ResolvedAppearanceMode {
  if (mode === 'system') return systemPrefersDark ? 'dark' : 'light';
  return mode;
}

export function resolvePrimaryColorInfo(config: AppearanceConfigPayload): {
  primaryHex: string;
  deepShade?: string;
  softTint?: string;
  label: string;
} {
  if (config.colorSchemeId === 'custom' && config.customPrimaryColor && isValidHexColor(config.customPrimaryColor)) {
    return {
      primaryHex: normalizeHexColor(config.customPrimaryColor),
      label: `Kustom (${normalizeHexColor(config.customPrimaryColor)})`,
    };
  }
  const scheme =
    COLOR_SCHEME_REGISTRY[config.colorSchemeId as BuiltinColorSchemeId] ||
    COLOR_SCHEME_REGISTRY['notary-teal'];
  return {
    primaryHex: scheme.primary,
    deepShade: scheme.deepShade,
    softTint: scheme.softTint,
    label: scheme.name,
  };
}

export function isSeasonalActiveNow(config: AppearanceConfigPayload, todayIso?: string): boolean {
  if (!config.seasonal.enabled || !config.seasonal.collectionId) return false;
  if (!config.seasonal.autoSchedule) return true;
  const nowIso = todayIso || new Date().toISOString().slice(0, 10);
  if (config.seasonal.scheduleStartDate && nowIso < config.seasonal.scheduleStartDate) return false;
  if (config.seasonal.scheduleEndDate && nowIso > config.seasonal.scheduleEndDate) return false;
  return true;
}

export function resolveAppearanceTokens(
  rawConfig: AppearanceConfigPayload,
  resolvedMode: ResolvedAppearanceMode,
): ResolvedAppearanceTokens {
  const config = sanitizeAppearanceConfig(rawConfig);
  const theme = THEME_REGISTRY[config.themeId] || THEME_REGISTRY.professional;
  const surfaceSet = resolvedMode === 'dark' ? theme.dark : theme.light;
  const colorInfo = resolvePrimaryColorInfo(config);
  const palette = generateDynamicPalette(
    colorInfo.primaryHex,
    resolvedMode,
    colorInfo.deepShade,
    colorInfo.softTint,
  );
  const isDark = resolvedMode === 'dark';

  // Color application level controls how strongly the selected Color Scheme tints canvas/sidebar/cards
  let background = surfaceSet.background;
  let surface = surfaceSet.surface;
  let surfaceElevated = surfaceSet.surfaceElevated;
  let sidebar = surfaceSet.sidebar;
  let sidebarText = surfaceSet.sidebarText;
  let header = surfaceSet.header;
  let border = surfaceSet.border;

  if (config.colorApplicationLevel === 'balanced') {
    background = isDark
      ? mixHex(surfaceSet.background, palette.primary, 0.06)
      : mixHex(surfaceSet.background, palette.primary, 0.045);
    if (!surfaceSet.border.startsWith('rgba')) {
      border = mixHex(surfaceSet.border, palette.primary, isDark ? 0.14 : 0.12);
    }
  } else if (config.colorApplicationLevel === 'full') {
    background = isDark
      ? mixHex(surfaceSet.background, palette.primary, 0.14)
      : mixHex(surfaceSet.background, palette.primary, 0.12);
    if (!surfaceSet.surface.startsWith('rgba')) {
      surface = isDark
        ? mixHex(surfaceSet.surface, palette.primary, 0.08)
        : mixHex(surfaceSet.surface, palette.primary, 0.03);
    }
    if (!surfaceSet.sidebar.startsWith('rgba')) {
      sidebar = isDark
        ? mixHex(surfaceSet.sidebar, palette.primary, 0.12)
        : mixHex(surfaceSet.sidebar, palette.primary, 0.07);
    }
    if (!surfaceSet.border.startsWith('rgba')) {
      border = mixHex(surfaceSet.border, palette.primary, isDark ? 0.28 : 0.24);
    }
    header = isDark
      ? hexToRgba(mixHex('#0F172A', palette.primary, 0.22), 0.94)
      : hexToRgba(mixHex('#FFFFFF', palette.primary, 0.1), 0.95);
  }

  // Solid background override (respects dark mode contrast automatically if light solid chosen in dark mode)
  if (config.background.type === 'solid' && config.background.solidColor) {
    background = isDark
      ? mixHex('#0D1320', config.background.solidColor, 0.18)
      : config.background.solidColor;
  }

  // Header style overrides
  const effectiveHeaderStyle =
    config.components.headerStyle === 'theme-default'
      ? theme.defaultHeaderStyle
      : config.components.headerStyle;

  const bannerGradient = isDark
    ? `linear-gradient(135deg, ${mixHex('#0F172A', palette.primary, 0.28)} 0%, ${mixHex('#111827', palette.primary, 0.55)} 60%, ${palette.primary} 100%)`
    : `linear-gradient(135deg, ${mixHex('#172A3A', palette.primary, 0.35)} 0%, ${mixHex(palette.secondary, palette.primary, 0.45)} 58%, ${palette.primary} 100%)`;

  const resolvedCardRadius =
    config.components.cardRadius === 'theme-default'
      ? theme.defaultCardRadius
      : config.components.cardRadius;
  const resolvedCardStyle =
    config.components.cardStyle === 'theme-default'
      ? theme.defaultCardStyle
      : config.components.cardStyle;
  const resolvedButtonStyle =
    config.components.buttonStyle === 'theme-default'
      ? theme.defaultButtonStyle
      : config.components.buttonStyle;

  const radiusSpec = CARD_RADIUS_MAP[resolvedCardRadius];
  const buttonRadius = BUTTON_RADIUS_MAP[resolvedButtonStyle];

  let shadowCard = surfaceSet.shadowCard;
  if (resolvedCardStyle === 'flat') shadowCard = 'none';
  else if (resolvedCardStyle === 'bordered') shadowCard = '0 1px 2px rgba(15, 23, 42, 0.04)';
  else if (resolvedCardStyle === 'soft-shadow') {
    shadowCard = isDark
      ? '0 6px 20px rgba(0, 0, 0, 0.38)'
      : `0 6px 20px ${hexToRgba(palette.primary, 0.09)}`;
  } else if (resolvedCardStyle === 'elevated') {
    shadowCard = isDark
      ? '0 10px 28px rgba(0, 0, 0, 0.48)'
      : '0 8px 24px rgba(15, 23, 42, 0.09)';
  } else if (resolvedCardStyle === 'glass') {
    shadowCard = isDark
      ? '0 10px 30px rgba(0, 0, 0, 0.40)'
      : `0 8px 26px ${hexToRgba(palette.primary, 0.10)}`;
    if (!surface.startsWith('rgba')) {
      surface = isDark ? 'rgba(20, 30, 48, 0.78)' : 'rgba(255, 255, 255, 0.78)';
    }
  }

  const fontDef = FONT_REGISTRY[config.typography.fontFamily] || FONT_REGISTRY.inter;
  const primaryTextOnSurface = ensureMinimumContrast(
    palette.primary,
    isDark ? '#141D2E' : '#FFFFFF',
    4.5,
  );

  // Semantic status tokens — protected regardless of Color Scheme
  const semantic = isDark
    ? {
        success: '#34D399',
        successBg: 'rgba(16, 185, 129, 0.16)',
        warning: '#FBBF24',
        warningBg: 'rgba(245, 158, 11, 0.16)',
        danger: '#F87171',
        dangerBg: 'rgba(239, 68, 68, 0.16)',
        info: '#60A5FA',
      }
    : {
        success: '#0E6245',
        successBg: '#ECFDF5',
        warning: '#B45309',
        warningBg: '#FFFBEB',
        danger: '#991B1B',
        dangerBg: '#FEF2F2',
        info: '#1D4ED8',
      };

  const chartColors: [string, string, string, string, string] =
    config.chartPreferences.paletteMode === 'standard-analytics'
      ? isDark
        ? STANDARD_ANALYTICS_CHART_PALETTE_DARK
        : STANDARD_ANALYTICS_CHART_PALETTE_LIGHT
      : palette.chart;

  const cssVars: Record<string, string> = {
    '--color-primary': palette.primary,
    '--color-primary-hover': palette.primaryHover,
    '--color-primary-active': palette.primaryActive,
    '--color-primary-soft': palette.primarySoft,
    '--color-primary-foreground': palette.primaryForeground,
    '--color-primary-text': primaryTextOnSurface,
    '--color-secondary': palette.secondary,
    '--color-accent': palette.accent,
    '--color-background': background,
    '--color-surface': surface,
    '--color-surface-elevated': surfaceElevated,
    '--color-sidebar': sidebar,
    '--color-sidebar-text': sidebarText,
    '--color-sidebar-active': palette.primarySoft,
    '--color-header': header,
    '--color-banner-gradient': bannerGradient,
    '--color-text-primary': surfaceSet.textPrimary,
    '--color-text-secondary': surfaceSet.textSecondary,
    '--color-text-muted': surfaceSet.textMuted,
    '--color-border': border,
    '--color-border-tint': palette.borderTint,
    '--color-divider': surfaceSet.divider,
    '--color-input': surfaceSet.input,
    '--color-focus-ring': palette.focusRing,
    '--color-success': semantic.success,
    '--color-success-background': semantic.successBg,
    '--color-warning': semantic.warning,
    '--color-warning-background': semantic.warningBg,
    '--color-danger': semantic.danger,
    '--color-danger-background': semantic.dangerBg,
    '--color-info': semantic.info,
    '--color-chart-1': chartColors[0],
    '--color-chart-2': chartColors[1],
    '--color-chart-3': chartColors[2],
    '--color-chart-4': chartColors[3],
    '--color-chart-5': chartColors[4],
    '--radius-card': radiusSpec.card,
    '--radius-button': buttonRadius,
    '--radius-input': radiusSpec.input,
    '--radius-modal': radiusSpec.modal,
    '--shadow-card': shadowCard,
    '--shadow-modal': surfaceSet.shadowModal,
    '--font-family': fontDef.cssFamily,
    '--font-size-base': FONT_SIZE_MAP[config.typography.fontSize],
    '--font-weight-body':
      config.typography.fontWeight === 'strong'
        ? '500'
        : config.typography.fontWeight === 'medium'
          ? '450'
          : '400',
    '--spacing-scale': DENSITY_SCALE_MAP[config.components.layoutDensity],
    '--animation-duration': ANIM_DURATION_MAP[config.animation.mode],
    '--background-pattern': config.background.patternId,
    '--background-opacity': String(config.background.patternOpacity),
  };

  const dataAttributes: Record<string, string> = {
    'data-theme': config.themeId,
    'data-color': config.colorSchemeId,
    'data-mode': resolvedMode,
    'data-density': config.components.layoutDensity,
    'data-motion': config.animation.mode,
    'data-card-style': resolvedCardStyle,
    'data-button-style': resolvedButtonStyle,
    'data-header-style': effectiveHeaderStyle,
    'data-sidebar-style': config.components.sidebarStyle,
    'data-color-level': config.colorApplicationLevel,
    'data-font-size': config.typography.fontSize,
    'data-font-weight': config.typography.fontWeight,
  };

  return {
    cssVars,
    dataAttributes,
    resolvedMode,
    primaryHex: palette.primary,
    palette,
    chartColors,
    contrastAudit: palette.contrastAudit,
  };
}

/**
 * Contextual friendly microcopy helper for Kawaii Theme (never alters errors or critical confirmations).
 */
export function getContextualCopy(
  themeId: ThemeId,
  slot:
    | 'empty_invoices'
    | 'empty_works'
    | 'empty_documents'
    | 'success_invoice'
    | 'success_work'
    | 'success_payment',
): { title: string; subtitle: string } {
  const isKawaii = themeId === 'kawaii';
  switch (slot) {
    case 'empty_invoices':
      return isKawaii
        ? { title: 'Belum ada Invoice nih!', subtitle: 'Yuk, buat Invoice pertama Anda.' }
        : { title: 'Belum ada dokumen', subtitle: 'Buat Invoice atau Kwitansi pertama Anda untuk memulai.' };
    case 'empty_works':
      return isKawaii
        ? { title: 'Belum ada pekerjaan di sini.', subtitle: 'Tambahkan pekerjaan baru untuk memulai.' }
        : { title: 'Belum ada pekerjaan tercatat', subtitle: 'Tambahkan pekerjaan notaris baru untuk memulai pelacakan.' };
    case 'empty_documents':
      return isKawaii
        ? { title: 'Folder ini masih kosong.', subtitle: 'Tambahkan dokumen pendukung kapan saja.' }
        : { title: 'Belum ada berkas pada folder ini', subtitle: 'Unggah dokumen persyaratan atau draft kapan saja.' };
    case 'success_invoice':
      return isKawaii
        ? { title: 'Yeay! Invoice berhasil diterbitkan.', subtitle: 'Dokumen resmi telah tersimpan aman.' }
        : { title: 'Invoice berhasil diterbitkan.', subtitle: 'Dokumen resmi telah difinalisasi.' };
    case 'success_work':
      return isKawaii
        ? { title: 'Great job! Pekerjaan berhasil diselesaikan.', subtitle: 'Seluruh progres telah diperbarui.' }
        : { title: 'Pekerjaan berhasil diselesaikan.', subtitle: 'Status pekerjaan telah diperbarui.' };
    case 'success_payment':
      return isKawaii
        ? { title: 'Pembayaran berhasil dicatat!', subtitle: 'Catatan keuangan telah diperbarui.' }
        : { title: 'Pembayaran berhasil dicatat.', subtitle: 'Status pelunasan telah diperbarui.' };
  }
}
