import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeChartDateContext,
  computeNiceYAxisScale,
  formatAdaptiveChartTickLabel,
  formatChartPeriodSubtitle,
  formatChartTooltipDate,
  formatCompactRupiahAxis,
  formatCountAxis,
  formatPercentAxis,
  getAdaptiveMaxTickCount,
  selectAdaptiveTickIndices,
} from '../src/shared/chartAxisDomain';

test('Responsive X-Axis caps match mobile (4-5), tablet (6-8), and desktop (6-12) without collisions', () => {
  assert.equal(getAdaptiveMaxTickCount(310), 4);
  assert.equal(getAdaptiveMaxTickCount(390), 5);
  assert.equal(getAdaptiveMaxTickCount(560), 6);
  assert.equal(getAdaptiveMaxTickCount(720), 8);
  assert.equal(getAdaptiveMaxTickCount(900), 9);
  assert.equal(getAdaptiveMaxTickCount(1240), 12);

  // 31-day monthly series on a 320px smartphone card
  const mobileTicks = selectAdaptiveTickIndices({
    totalPoints: 31,
    containerWidth: 320,
    plotWidth: 256,
    estimatedLabelPx: 38,
  });
  assert.ok(mobileTicks.length >= 2 && mobileTicks.length <= 4);
  assert.equal(mobileTicks[0], 0);
  assert.equal(mobileTicks[mobileTicks.length - 1], 30);

  // Verify no pair of ticks is closer than minimum collision gap
  for (let i = 1; i < mobileTicks.length; i += 1) {
    const prevX = (mobileTicks[i - 1] / 30) * 256;
    const currX = (mobileTicks[i] / 30) * 256;
    assert.ok(currX - prevX >= 36, `Expected non-overlapping ticks, got gap ${currX - prevX}`);
  }

  // 31-day monthly series on a 640px tablet widget
  const tabletTicks = selectAdaptiveTickIndices({
    totalPoints: 31,
    containerWidth: 640,
    plotWidth: 560,
    estimatedLabelPx: 44,
  });
  assert.ok(tabletTicks.length >= 5 && tabletTicks.length <= 8);
  assert.equal(tabletTicks[0], 0);
  assert.equal(tabletTicks[tabletTicks.length - 1], 30);

  // 31-day monthly series on a 1220px desktop full-width widget
  const desktopTicks = selectAdaptiveTickIndices({
    totalPoints: 31,
    containerWidth: 1220,
    plotWidth: 1120,
    estimatedLabelPx: 44,
  });
  assert.ok(desktopTicks.length >= 6 && desktopTicks.length <= 12);
  assert.equal(desktopTicks[0], 0);
  assert.equal(desktopTicks[desktopTicks.length - 1], 30);
});

test('Compact X-Axis date formatting omits redundant year and adapts to hourly, weekly, monthly, multi-month, and yearly ranges', () => {
  // Hourly
  const hourlyKeys = ['2026-12-15T08:00', '2026-12-15T12:00', '2026-12-15T16:00'];
  const hourlyCtx = analyzeChartDateContext(hourlyKeys);
  assert.equal(formatAdaptiveChartTickLabel(hourlyKeys[0], 'daily', hourlyCtx), '08:00');
  assert.equal(formatAdaptiveChartTickLabel(hourlyKeys[2], 'daily', hourlyCtx), '16:00');

  // Weekly 7-day range (Mon 14 Dec 2026 .. Sun 20 Dec 2026)
  const weeklyKeys = [
    '2026-12-14',
    '2026-12-15',
    '2026-12-16',
    '2026-12-17',
    '2026-12-18',
    '2026-12-19',
    '2026-12-20',
  ];
  const weeklyCtx = analyzeChartDateContext(weeklyKeys);
  assert.deepEqual(
    weeklyKeys.map((k) => formatAdaptiveChartTickLabel(k, 'daily', weeklyCtx)),
    ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'],
  );

  // Monthly daily range in same year -> "1 Des", "31 Des" (no year)
  const decKeys = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
  const decCtx = analyzeChartDateContext(decKeys);
  assert.equal(decCtx.sameYear, true);
  assert.equal(formatAdaptiveChartTickLabel('2026-12-01', 'daily', decCtx), '1 Des');
  assert.equal(formatAdaptiveChartTickLabel('2026-12-31', 'daily', decCtx), '31 Des');

  // Cross-year daily range -> includes short year
  const crossKeys = ['2026-12-20', '2026-12-28', '2027-01-05'];
  const crossCtx = analyzeChartDateContext(crossKeys);
  assert.equal(crossCtx.sameYear, false);
  assert.equal(formatAdaptiveChartTickLabel('2026-12-28', 'daily', crossCtx), "28 Des '26");
  assert.equal(formatAdaptiveChartTickLabel('2027-01-05', 'daily', crossCtx), "5 Jan '27");

  // Multi-month same year -> "Okt", "Nov", "Des"
  const multiMonthSame = ['2026-10', '2026-11', '2026-12'];
  const mmSameCtx = analyzeChartDateContext(multiMonthSame);
  assert.deepEqual(
    multiMonthSame.map((k) => formatAdaptiveChartTickLabel(k, 'monthly', mmSameCtx)),
    ['Okt', 'Nov', 'Des'],
  );

  // Multi-month cross year -> "Nov '26", "Jan '27"
  const multiMonthCross = ['2026-11', '2026-12', '2027-01'];
  const mmCrossCtx = analyzeChartDateContext(multiMonthCross);
  assert.equal(formatAdaptiveChartTickLabel('2026-11', 'monthly', mmCrossCtx), "Nov '26");
  assert.equal(formatAdaptiveChartTickLabel('2027-01', 'monthly', mmCrossCtx), "Jan '27");

  // Multi-year -> "2024", "2025", "2026"
  const yearlyKeys = ['2024', '2025', '2026'];
  const yearlyCtx = analyzeChartDateContext(yearlyKeys);
  assert.deepEqual(
    yearlyKeys.map((k) => formatAdaptiveChartTickLabel(k, 'yearly', yearlyCtx)),
    ['2024', '2025', '2026'],
  );
});

test('Period subtitle and tooltip full date format clearly in Indonesian', () => {
  assert.equal(
    formatChartPeriodSubtitle([], { startDate: '2026-12-01', endDateInclusive: '2026-12-31' }),
    'Desember 2026',
  );
  assert.equal(
    formatChartPeriodSubtitle([], { startDate: '2026-10-01', endDateInclusive: '2026-12-31' }),
    'Oktober – Desember 2026',
  );
  assert.equal(
    formatChartPeriodSubtitle([], { startDate: '2026-11-01', endDateInclusive: '2027-01-31' }),
    'November 2026 – Januari 2027',
  );
  assert.equal(
    formatChartPeriodSubtitle(['2026-07', '2026-08', '2026-12']),
    'Juli – Desember 2026',
  );

  assert.equal(formatChartTooltipDate('2026-12-22', 'daily'), '22 Desember 2026');
  assert.equal(formatChartTooltipDate('2026-12', 'monthly'), 'Desember 2026');
  assert.equal(formatChartTooltipDate('2026', 'yearly'), 'Tahun 2026');
  assert.equal(formatChartTooltipDate('2026-12-14', 'weekly'), '14 – 20 Desember 2026');
  assert.equal(
    formatChartTooltipDate('2026-12-28', 'weekly'),
    '28 Desember 2026 – 3 Januari 2027',
  );
});

test('Compact Y-Axis formatters and nice scale calculations cover currency, margin, counts, negatives, and all-zero data', () => {
  assert.equal(formatCompactRupiahAxis(0), 'Rp0');
  assert.equal(formatCompactRupiahAxis(500_000), 'Rp500 rb');
  assert.equal(formatCompactRupiahAxis(1_000_000), 'Rp1 jt');
  assert.equal(formatCompactRupiahAxis(2_500_000), 'Rp2,5 jt');
  assert.equal(formatCompactRupiahAxis(10_000_000), 'Rp10 jt');
  assert.equal(formatCompactRupiahAxis(1_000_000_000), 'Rp1 M');
  assert.equal(formatCompactRupiahAxis(-2_500_000), '-Rp2,5 jt');

  assert.equal(formatPercentAxis(0), '0%');
  assert.equal(formatPercentAxis(25), '25%');
  assert.equal(formatPercentAxis(-12.5), '-12,5%');
  assert.equal(formatCountAxis(0), '0');
  assert.equal(formatCountAxis(14), '14');
  assert.equal(formatCountAxis(1500), '1,5 rb');

  // Positive profit margin standard 0..100%
  const marginScale = computeNiceYAxisScale({ values: [18, 45, 72], unit: 'percent' });
  assert.deepEqual(marginScale.ticks, [0, 25, 50, 75, 100]);

  // Negative profit margin
  const negMarginScale = computeNiceYAxisScale({ values: [-35, 20, 60], unit: 'percent' });
  assert.ok(negMarginScale.min <= -35);
  assert.ok(negMarginScale.max >= 60);
  assert.ok(negMarginScale.ticks.includes(0));

  // Currency with negative net profit
  const currencyScale = computeNiceYAxisScale({
    values: [-1_200_000, 0, 3_800_000],
    unit: 'currency',
  });
  assert.ok(currencyScale.min <= -1_200_000);
  assert.ok(currencyScale.max >= 3_800_000);
  assert.ok(currencyScale.ticks.length <= 6);
  assert.ok(currencyScale.ticks.includes(0));

  // All-zero actual data produces sensible non-collapsed Y-Axis scale
  const zeroCurrency = computeNiceYAxisScale({ values: [0, 0, 0], unit: 'currency' });
  assert.ok(zeroCurrency.max > 0);
  assert.equal(zeroCurrency.min, 0);

  const zeroCount = computeNiceYAxisScale({ values: [0, 0], unit: 'count' });
  assert.deepEqual(zeroCount.ticks, [0, 1, 2, 3, 4]);
});
