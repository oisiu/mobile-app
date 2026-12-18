import { habit, renderer, render } from '../support/screenHarness';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { light } from '../../src/theme';
import { buildTimelineBuckets } from '../../src/domain/chartTimeline';
import { StrengthChart } from '../../src/features/insights/StrengthChart';

it.each([
  ['number', 9999],
  ['duration', 7200],
] as const)('keeps %s History labels inside their gutter and omits future readouts', async (type, value) => {
  const buckets = [
    { key: '2026-09-08', label: '8', dates: new Set(['2026-09-08']) },
    { key: '2026-09-09', label: '9', dates: new Set<string>() },
  ];
  const root = await render(
    <HistoryChart
      series={[{ habit: { ...habit, type }, color: light.accent, values: [value, 0] }]}
      buckets={buckets}
      bucketSize="day"
      type={type}
      c={light}
    />,
  );
  const svg = root.findByType('Svg' as React.ElementType);
  expect(svg.props.accessibilityLabel).toContain('2026-09-08');
  expect(svg.props.accessibilityLabel).not.toContain('2026-09-09');
  for (const node of root.findAllByType('SvgText' as React.ElementType).filter(node => node.props.textAnchor === 'end'))
    expect(node.props.x - String(node.props.children).length * 6).toBeGreaterThanOrEqual(0);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 240 } } }),
  );
  expect(svg.props.width).toBe(240);
});

it.each([28, 29, 30, 31])('keeps the final day readable on %i-day monthly axes', async days => {
  const buckets = Array.from({ length: days }, (_, index) => ({
    key: `2026-10-${index + 1}`,
    label: String(index + 1),
    dates: new Set<string>(),
  }));
  const root = await render(
    <>
      <StrengthChart
        habit={habit}
        selected={[{ habit, color: light.accent }]}
        habits={[habit]}
        entries={[]}
        today="2026-10-02"
        buckets={buckets}
        bucketSize="day"
        c={light}
      />
      <HistoryChart
        series={[{ habit, color: light.accent, values: buckets.map(() => 0) }]}
        buckets={buckets}
        bucketSize="day"
        type="boolean"
        c={light}
      />
    </>,
  );
  for (const chart of [root.findByType(StrengthChart), root.findByType(HistoryChart)]) {
    const labels = chart
      .findAllByType('SvgText' as React.ElementType)
      .filter(node => node.props.y === 178 || node.props.y === 177);
    expect(labels[0].props.children).toBe('1');
    expect(labels.at(-1)?.props.children).toBe(String(days));
    expect(labels.at(-1)?.props.x - labels.at(-2)?.props.x).toBeGreaterThanOrEqual(24);
  }
});

it.each([
  ['day', '2026-01-20', 21, ['Dec 2025', 'Jan 2026']],
  ['week', '2026-02-01', 6, ['2025', '2026']],
  ['month', '2026-11-19', 12, ['2025', '2026']],
  ['quarter', '2026-11-19', 13, ['2023', '2024', '2025', '2026']],
  ['year', '2026-11-19', 12, []],
] as const)('renders readable %s History axis rows across year boundaries', async (scale, today, count, expected) => {
  const buckets = buildTimelineBuckets(scale, today, count);
  const root = await render(
    <HistoryChart
      series={[{ habit, color: light.accent, values: buckets.map(() => 1) }]}
      buckets={buckets}
      bucketSize={scale}
      type="boolean"
      c={light}
      timeline
      showValues
    />,
  );
  const outer = root.findAllByType('View' as React.ElementType).find(node => node.props.onLayout)!;
  await act(async () => outer.props.onLayout({ nativeEvent: { layout: { width: 240 } } }));
  const plot = root.findAllByType('Svg' as React.ElementType).find(node => node.props.accessible)!;
  const labels = plot.findAllByType('SvgText' as React.ElementType);
  const primary = labels.filter(node => node.props.y === 177);
  const context = labels.filter(node => node.props.y === 193);
  expect(primary.map(node => node.props.children)).toEqual(buckets.map(bucket => bucket.label));
  const monthYear = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });
  expect(context.map(node => node.props.children)).toEqual(
    scale === 'day'
      ? [buckets[0], buckets[1]].map(bucket => monthYear.format(new Date(`${bucket.key}T12:00:00`)))
      : expected,
  );
  let previousRight = 0;
  for (const node of context) {
    const halfWidth = String(node.props.children).length * 3.25;
    expect(node.props.x - halfWidth).toBeGreaterThanOrEqual(previousRight);
    previousRight = node.props.x + halfWidth;
    expect(previousRight).toBeLessThanOrEqual(plot.props.width);
  }
});

it('centers History month/year context beneath daily buckets and fits short timelines to the viewport', async () => {
  const dates = ['2025-12-31', '2026-01-01', '2026-01-02', '2026-02-01', '2026-02-08'];
  const buckets = dates.map(key => ({ key, label: String(Number(key.slice(-2))), dates: new Set([key]) }));
  const series = [{ habit, color: light.accent, values: [1, 0, 1, 1, 1] }];
  const root = await render(
    <HistoryChart series={series} buckets={buckets} bucketSize="day" type="boolean" c={light} timeline />,
  );
  const outer = root.findAllByType('View' as React.ElementType).find(node => node.props.onLayout)!;
  await act(async () => outer.props.onLayout({ nativeEvent: { layout: { width: 420 } } }));
  const labels = root.findAllByType('SvgText' as React.ElementType),
    days = labels.filter(node => node.props.y === 177),
    context = labels.filter(node => node.props.y === 193);
  expect(days.map(node => node.props.children)).toEqual(['31', '1', '2', '1', '8']);
  expect(context.map(node => node.props.children)).toEqual(
    [dates[0], dates[1], dates[3]].map(key =>
      new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' }).format(new Date(`${key}T12:00:00`)),
    ),
  );
  for (const label of context) {
    expect(label.props.textAnchor).toBe('middle');
    expect(days.some(day => day.props.x === label.props.x)).toBe(true);
  }
  await act(async () =>
    renderer.update(
      <HistoryChart
        series={[{ ...series[0], values: [1] }]}
        buckets={[buckets[0]]}
        bucketSize="day"
        type="boolean"
        c={light}
        timeline
      />,
    ),
  );
  const scroll = root.findByType('ScrollView' as React.ElementType),
    plot = root.findAllByType('Svg' as React.ElementType).find(node => node.props.accessible)!;
  expect(plot.props.width).toBe(420 - scroll.props.style.marginLeft);
});
