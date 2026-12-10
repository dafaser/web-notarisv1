import assert from 'node:assert/strict';
import test from 'node:test';
import {
  auditColorContrast,
  generateDynamicPalette,
  getContrastRatio,
  isValidHexColor,
  normalizeHexColor,
  pickAccessibleForeground,
} from '../src/shared/appearanceColorEngine';
import {
  COLOR_SCHEME_LIST,
  createDefaultAppearanceConfig,
  getContextualCopy,
  isSeasonalActiveNow,
  resetAllAppearance,
  resetColorOnly,
  resetDecorationsOnly,
  resetThemeOnly,
  resetTypographyOnly,
  resolveAppearanceTokens,
  sanitizeAppearanceConfig,
  serializePresetConfig,
  STARTER_PRESETS,
  THEME_LIST,
} from '../src/shared/appearanceRegistry';

test('HEX validation & normalization handles valid and invalid inputs safely', () => {
  assert.equal(isValidHexColor('#12695E'), true);
  assert.equal(isValidHexColor('#f472b6'), true);
  assert.equal(isValidHexColor('#ABC'), true);
  assert.equal(isValidHexColor('12695E'), false);
  assert.equal(isValidHexColor('#GGGGGG'), false);
  assert.equal(isValidHexColor(''), false);

  assert.equal(normalizeHexColor('#abc'), '#AABBCC');
  assert.equal(normalizeHexColor('#f9a8d4'), '#F9A8D4');
  assert.equal(normalizeHexColor('invalid', '#12695E'), '#12695E');
});

test('WCAG 2.2 contrast engine picks dark foreground for light pastel Baby Pink and white for dark Notary Teal', () => {
  const babyPinkFg = pickAccessibleForeground('#F9A8D4');
  assert.equal(babyPinkFg, '#0F172A');
  assert.ok(getContrastRatio('#F9A8D4', babyPinkFg) >= 4.5);

  const notaryTealFg = pickAccessibleForeground('#12695E');
  assert.equal(notaryTealFg, '#FFFFFF');
  assert.ok(getContrastRatio('#12695E', notaryTealFg) >= 4.5);

  const audit = auditColorContrast('#12695E', 'light');
  assert.ok(audit.ratio >= 4.5);
  assert.equal(audit.warning, null);
});

test('Dynamic palette generation produces full valid token set for Light and Dark modes', () => {
  const lightPal = generateDynamicPalette('#EC4899', 'light');
  const darkPal = generateDynamicPalette('#EC4899', 'dark');

  assert.equal(lightPal.primary, '#EC4899');
  assert.equal(darkPal.primary, '#EC4899');
  assert.equal(lightPal.chart.length, 5);
  assert.equal(darkPal.chart.length, 5);
  assert.ok(isValidHexColor(lightPal.primaryHover));
  assert.ok(isValidHexColor(darkPal.primaryHover));
  assert.ok(darkPal.primarySoft.length > 0);
});

test('All 8 themes and 20 built-in color schemes exist and can combine independently', () => {
  assert.equal(THEME_LIST.length, 8);
  assert.equal(COLOR_SCHEME_LIST.length, 20);
  assert.equal(STARTER_PRESETS.length, 6);

  // Example: Professional Theme + Rose Pink Color Scheme without Kawaii mascot
  const config = sanitizeAppearanceConfig({
    themeId: 'professional',
    colorSchemeId: 'rose-pink',
    appearanceMode: 'light',
  });
  const tokens = resolveAppearanceTokens(config, 'light');
  assert.equal(tokens.dataAttributes['data-theme'], 'professional');
  assert.equal(tokens.dataAttributes['data-color'], 'rose-pink');
  assert.equal(tokens.primaryHex, '#DB6398');
  assert.equal(config.mascot.enabled, false);
});

test('Sanitizer falls back gracefully on corrupted/unknown theme, color, or font values', () => {
  const sanitized = sanitizeAppearanceConfig({
    themeId: 'nonexistent-theme',
    colorSchemeId: 'unknown-color',
    appearanceMode: 'invalid-mode',
    typography: { fontFamily: 'comic-sans', fontSize: 'huge', fontWeight: 'ultra' },
    background: { type: 'pattern', patternOpacity: 99, patternSpacing: 999 },
    seasonal: { enabled: false, collectionId: 'bogus' },
  });

  assert.equal(sanitized.themeId, 'professional');
  assert.equal(sanitized.colorSchemeId, 'notary-teal');
  assert.equal(sanitized.appearanceMode, 'light');
  assert.equal(sanitized.typography.fontFamily, 'inter');
  assert.equal(sanitized.typography.fontSize, 'default');
  assert.ok(sanitized.background.patternOpacity <= 0.35);
  assert.ok(sanitized.background.patternSpacing <= 64);
  assert.equal(sanitized.seasonal.enabled, false);
});

test('Preset serialization strips non-appearance business fields cleanly', () => {
  const dirtyInput = {
    ...createDefaultAppearanceConfig(),
    themeId: 'kawaii' as const,
    colorSchemeId: 'baby-pink' as const,
    invoiceList: ['SECRET-INV-001'],
    clientName: 'PT Rahasia',
  };
  const serialized = serializePresetConfig(dirtyInput as unknown as ReturnType<typeof createDefaultAppearanceConfig>);
  assert.equal(serialized.themeId, 'kawaii');
  assert.equal(serialized.colorSchemeId, 'baby-pink');
  assert.equal('invoiceList' in serialized, false);
  assert.equal('clientName' in serialized, false);
});

test('Granular resets only affect their target group while full reset restores Professional + Notary Teal', () => {
  const customized = sanitizeAppearanceConfig({
    themeId: 'kawaii',
    colorSchemeId: 'lavender',
    appearanceMode: 'dark',
    typography: { fontFamily: 'nunito', fontSize: 'large', fontWeight: 'strong' },
    mascot: { enabled: true, mascotId: 'bunny', mascotName: 'Mochi' },
    decoration: { intensity: 'playful', backgroundDecoration: true, stickers: true, decorativeIllustrations: true },
  });

  const themeReset = resetThemeOnly(customized);
  assert.equal(themeReset.themeId, 'professional');
  assert.equal(themeReset.colorSchemeId, 'lavender'); // preserved!

  const colorReset = resetColorOnly(customized);
  assert.equal(colorReset.colorSchemeId, 'notary-teal');
  assert.equal(colorReset.themeId, 'kawaii'); // preserved!

  const typoReset = resetTypographyOnly(customized);
  assert.equal(typoReset.typography.fontFamily, 'inter');
  assert.equal(typoReset.colorSchemeId, 'lavender'); // preserved!

  const decoReset = resetDecorationsOnly(customized);
  assert.equal(decoReset.mascot.enabled, false);
  assert.equal(decoReset.decoration.intensity, 'none');
  assert.equal(decoReset.themeId, 'kawaii'); // preserved!

  const fullReset = resetAllAppearance();
  assert.equal(fullReset.themeId, 'professional');
  assert.equal(fullReset.colorSchemeId, 'notary-teal');
  assert.equal(fullReset.appearanceMode, 'light');
  assert.equal(fullReset.mascot.enabled, false);
  assert.equal(fullReset.seasonal.enabled, false);
});

test('Seasonal collections default OFF and respect optional date schedule', () => {
  const def = createDefaultAppearanceConfig();
  assert.equal(def.seasonal.enabled, false);
  assert.equal(isSeasonalActiveNow(def, '2026-08-17'), false);

  const scheduled = sanitizeAppearanceConfig({
    seasonal: {
      enabled: true,
      collectionId: 'indonesia-merdeka',
      intensity: 'subtle',
      autoSchedule: true,
      scheduleStartDate: '2026-08-01',
      scheduleEndDate: '2026-08-31',
    },
  });
  assert.equal(isSeasonalActiveNow(scheduled, '2026-08-17'), true);
  assert.equal(isSeasonalActiveNow(scheduled, '2026-09-01'), false);
  assert.equal(isSeasonalActiveNow(scheduled, '2026-07-31'), false);
});

test('Chart palette respects Follow Theme vs Standard Analytics and Kawaii microcopy stays scoped', () => {
  const followCfg = sanitizeAppearanceConfig({
    colorSchemeId: 'hot-pink',
    chartPreferences: { paletteMode: 'follow-theme' },
  });
  const stdCfg = sanitizeAppearanceConfig({
    colorSchemeId: 'hot-pink',
    chartPreferences: { paletteMode: 'standard-analytics' },
  });
  const followTokens = resolveAppearanceTokens(followCfg, 'light');
  const stdTokens = resolveAppearanceTokens(stdCfg, 'light');

  assert.equal(followTokens.chartColors[0], '#EC4899');
  assert.notEqual(stdTokens.chartColors[0], '#EC4899');

  assert.match(getContextualCopy('kawaii', 'success_invoice').title, /Yeay/);
  assert.doesNotMatch(getContextualCopy('professional', 'success_invoice').title, /Yeay/);
});
