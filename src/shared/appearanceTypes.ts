export type ThemeId =
  | 'professional'
  | 'minimalist'
  | 'kawaii'
  | 'luxury'
  | 'nature'
  | 'dreamy'
  | 'glassmorphism'
  | 'modern-dark';

export type BuiltinColorSchemeId =
  | 'notary-teal'
  | 'rose-pink'
  | 'baby-pink'
  | 'hot-pink'
  | 'lavender'
  | 'lilac'
  | 'royal-purple'
  | 'ocean-blue'
  | 'sky-blue'
  | 'royal-blue'
  | 'sage-green'
  | 'emerald'
  | 'mint-green'
  | 'peach-coral'
  | 'apricot'
  | 'champagne-gold'
  | 'midnight-navy'
  | 'cherry-red'
  | 'mocha-brown'
  | 'graphite';

export type ColorSchemeId = BuiltinColorSchemeId | 'custom';

export type ColorApplicationLevel = 'accent-only' | 'balanced' | 'full';
export type AppearanceMode = 'light' | 'dark' | 'system';
export type ResolvedAppearanceMode = 'light' | 'dark';

export type FontFamilyId =
  | 'inter'
  | 'plus-jakarta-sans'
  | 'poppins'
  | 'nunito'
  | 'quicksand'
  | 'dm-sans'
  | 'manrope'
  | 'lato'
  | 'system';

export type FontSizeScale = 'small' | 'default' | 'large' | 'extra-large';
export type FontWeightScale = 'standard' | 'medium' | 'strong';

export type CardRadiusOption =
  | 'theme-default'
  | 'standard'
  | 'rounded'
  | 'extra-rounded'
  | 'soft-bubble';

export type CardStyleOption =
  | 'theme-default'
  | 'flat'
  | 'bordered'
  | 'soft-shadow'
  | 'elevated'
  | 'glass';

export type ButtonStyleOption = 'theme-default' | 'standard' | 'rounded' | 'pill' | 'soft';

export type HeaderStyleOption =
  | 'theme-default'
  | 'standard'
  | 'solid'
  | 'gradient'
  | 'minimal'
  | 'decorative'
  | 'glass';

export type SidebarStyleOption = 'standard' | 'compact' | 'icon-only' | 'rounded' | 'floating';
export type LayoutDensity = 'compact' | 'comfortable' | 'spacious';

export type MascotId =
  | 'none'
  | 'bunny'
  | 'kitty'
  | 'teddy'
  | 'panda'
  | 'capybara'
  | 'strawberry'
  | 'cloudy'
  | 'little-star';

export type MascotExpression =
  | 'default'
  | 'happy'
  | 'excited'
  | 'working'
  | 'sleeping'
  | 'celebrating'
  | 'thinking'
  | 'sad'
  | 'confused'
  | 'waving'
  | 'holding-document'
  | 'holding-money'
  | 'holding-calendar'
  | 'holding-checklist';

export type MascotSize = 'small' | 'medium' | 'large';
export type MascotPosition = 'bottom-right' | 'bottom-left' | 'top-right';
export type MascotFrequency = 'always' | 'balanced' | 'minimal';

export type DecorationIntensity = 'none' | 'subtle' | 'playful' | 'full';

export type BackgroundType =
  | 'theme-default'
  | 'solid'
  | 'gradient'
  | 'pattern'
  | 'gallery'
  | 'custom-image';

export type GradientPresetId =
  | 'rose-gradient'
  | 'lavender-dream'
  | 'ocean-breeze'
  | 'emerald-calm'
  | 'peach-sunset'
  | 'champagne-glow'
  | 'midnight-aurora'
  | 'pastel-rainbow'
  | 'custom';

export type BackgroundPatternId =
  | 'none'
  | 'dots'
  | 'grid'
  | 'soft-waves'
  | 'botanical-leaves'
  | 'tiny-hearts'
  | 'stars'
  | 'clouds'
  | 'sakura'
  | 'floral'
  | 'checkerboard'
  | 'geometric-lines'
  | 'elegant-marble'
  | 'abstract-shapes'
  | 'minimal-sparkles';

export type BackgroundGalleryCategory =
  | 'minimalist'
  | 'pastel'
  | 'cute'
  | 'nature'
  | 'luxury'
  | 'abstract'
  | 'botanical'
  | 'dreamy'
  | 'dark'
  | 'seasonal';

export type AnimationMode = 'off' | 'reduced' | 'normal' | 'playful';

export type CelebrationEffect =
  | 'confetti'
  | 'sparkles'
  | 'floating-hearts'
  | 'flower-petals'
  | 'star-burst'
  | 'soft-glow'
  | 'mascot-celebration';

export type SeasonalCollectionId =
  | 'ramadan-eid'
  | 'sakura'
  | 'valentine'
  | 'christmas-winter'
  | 'new-year'
  | 'indonesia-merdeka'
  | 'autumn'
  | 'birthday';

export type ChartPaletteMode = 'follow-theme' | 'standard-analytics';

export interface AppearanceTypographyConfig {
  fontFamily: FontFamilyId;
  fontSize: FontSizeScale;
  fontWeight: FontWeightScale;
}

export interface AppearanceComponentsConfig {
  cardRadius: CardRadiusOption;
  cardStyle: CardStyleOption;
  buttonStyle: ButtonStyleOption;
  headerStyle: HeaderStyleOption;
  sidebarStyle: SidebarStyleOption;
  layoutDensity: LayoutDensity;
}

export interface MascotPlacementsConfig {
  welcomeBanner: boolean;
  dashboard: boolean;
  sidebar: boolean;
  emptyState: boolean;
  successState: boolean;
  workManagement: boolean;
  calendar: boolean;
  financialDashboard: boolean;
  loadingState: boolean;
}

export interface AppearanceMascotConfig {
  enabled: boolean;
  mascotId: MascotId;
  mascotName: string;
  accentColor: string | null;
  size: MascotSize;
  position: MascotPosition;
  animationEnabled: boolean;
  frequency: MascotFrequency;
  placements: MascotPlacementsConfig;
}

export interface AppearanceDecorationConfig {
  intensity: DecorationIntensity;
  backgroundDecoration: boolean;
  stickers: boolean;
  decorativeIllustrations: boolean;
}

export interface AppearanceBackgroundConfig {
  type: BackgroundType;
  solidColor: string | null;
  gradientId: GradientPresetId | null;
  gradientDirection: number; // degrees 0-360
  gradientStartColor: string | null;
  gradientMiddleColor: string | null;
  gradientEndColor: string | null;
  gradientIntensity: number; // 0.1 - 1
  gradientOpacity: number; // 0.05 - 1
  patternId: BackgroundPatternId;
  patternOpacity: number; // 0.02 - 0.35
  patternScale: number; // 0.5 - 2
  patternSpacing: number; // 16 - 64
  patternColor: string | null;
  galleryItemId: string | null;
  customAssetId: string | null;
  imagePosition: 'center' | 'top' | 'bottom' | 'left' | 'right';
  imageFit: 'cover' | 'contain';
  overlayColor: string;
  overlayOpacity: number; // 0 - 0.85
  blurIntensity: number; // 0 - 16
  imageBrightness: number; // 0.5 - 1.4
  imageContrast: number; // 0.6 - 1.4
}

export interface AppearanceAnimationConfig {
  mode: AnimationMode;
  celebrationEnabled: boolean;
  celebrationEffect: CelebrationEffect;
  chartAnimation: boolean;
  mascotAnimation: boolean;
}

export interface AppearanceSeasonalConfig {
  enabled: boolean;
  collectionId: SeasonalCollectionId | null;
  intensity: DecorationIntensity;
  autoSchedule: boolean;
  scheduleStartDate: string | null; // YYYY-MM-DD optional
  scheduleEndDate: string | null; // YYYY-MM-DD optional
}

export interface AppearanceChartPreferences {
  paletteMode: ChartPaletteMode;
}

export interface AppearanceConfigPayload {
  schemaVersion: number;
  themeId: ThemeId;
  colorSchemeId: ColorSchemeId;
  customColorId: string | null;
  customPrimaryColor: string | null;
  colorApplicationLevel: ColorApplicationLevel;
  appearanceMode: AppearanceMode;
  typography: AppearanceTypographyConfig;
  components: AppearanceComponentsConfig;
  mascot: AppearanceMascotConfig;
  decoration: AppearanceDecorationConfig;
  background: AppearanceBackgroundConfig;
  animation: AppearanceAnimationConfig;
  seasonal: AppearanceSeasonalConfig;
  chartPreferences: AppearanceChartPreferences;
}

export interface AppearancePreferences extends AppearanceConfigPayload {
  activePresetId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppearancePreset {
  id: string;
  name: string;
  description: string;
  config: AppearanceConfigPayload;
  thumbnail: {
    themeId: ThemeId;
    primaryColor: string;
    surfaceColor: string;
    mode: AppearanceMode;
    mascotId: MascotId;
  };
  isFavorite: boolean;
  isDefault: boolean;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomColorItem {
  id: string;
  name: string;
  hexColor: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppearanceAsset {
  id: string;
  ownerId: string;
  assetType: 'custom-background';
  storagePath: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSize: number;
  width: number;
  height: number;
  status: 'ACTIVE' | 'DELETED';
  createdAt: string;
  updatedAt: string;
}

export interface AppearanceBundle {
  preferences: AppearancePreferences;
  presets: AppearancePreset[];
  customColors: CustomColorItem[];
  assets: AppearanceAsset[];
}

export interface ContrastAuditResult {
  ratio: number;
  level: 'AAA' | 'AA' | 'AA-Large' | 'FAIL';
  foreground: string;
  warning: string | null;
}

export interface DynamicColorPalette {
  primary: string;
  primaryHover: string;
  primaryActive: string;
  primarySoft: string;
  primaryForeground: string;
  secondary: string;
  accent: string;
  borderTint: string;
  backgroundTint: string;
  focusRing: string;
  disabled: string;
  chart: [string, string, string, string, string];
  contrastAudit: ContrastAuditResult;
}

export interface ResolvedAppearanceTokens {
  cssVars: Record<string, string>;
  dataAttributes: Record<string, string>;
  resolvedMode: ResolvedAppearanceMode;
  primaryHex: string;
  palette: DynamicColorPalette;
  chartColors: [string, string, string, string, string];
  contrastAudit: ContrastAuditResult;
}

export interface CelebrationTriggerPayload {
  title: string;
  subtitle?: string;
  effectOverride?: CelebrationEffect;
}
