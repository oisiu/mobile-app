import { state, habit, renderer, mount, render, press, button } from '../support/screenHarness';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import React from 'react';

import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light } from '../../src/theme';
import { buildTimelineBuckets } from '../../src/domain/chartTimeline';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';

import { t } from '../../src/i18n';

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

it('groups History independently, preserves its selection, and loads older bars', async () => {
  state.app.habits = [habit, { ...habit, id: 'second', name: 'Second' }];
  const root = await render(<InsightDetailScreen />);
  const revealHistory = () =>
    act(async () =>
      root
        .findAllByType('ScrollView' as React.ElementType)[0]
        .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
    );
  await revealHistory();
  const chart = () => root.findByType(HistoryChart),
    score = root.findByType(StrengthChart).props.buckets;
  expect(chart().props.bucketSize).toBe('month');
  expect(chart().props.buckets).toHaveLength(36);
  const selected = chart().props.series.map((item: { habit: Habit }) => item.habit.id);
  for (const scale of ['week', 'month', 'quarter', 'year', 'day'] as const) {
    await press(button(root, t('historyGrouping')));
    const menu = root.find(
      node =>
        node.type === ('View' as React.ElementType) &&
        node.props.accessibilityRole === 'radiogroup' &&
        node.props.accessibilityLabel === t('historyGrouping'),
    );
    await press(
      menu.findAll(
        node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityLabel === t(scale),
      )[0],
    );
    expect(chart().props.bucketSize).toBe(scale);
    expect(chart().props.showValues).toBe(true);
    expect(chart().props.series.map((item: { habit: Habit }) => item.habit.id)).toEqual(selected);
    expect(root.findByType(StrengthChart).props.buckets).toBe(score);
  }
  const buckets = chart().props.buckets;
  await act(async () => chart().props.onLoadEarlier());
  expect(chart().props.buckets).toHaveLength(120);
  expect(chart().props.buckets.slice(-60)).toEqual(buckets);
  state.detailId = 'second';
  await act(async () => renderer.update(<InsightDetailScreen />));
  await revealHistory();
  expect(chart().props.bucketSize).toBe('month');
  expect(chart().props.buckets).toHaveLength(36);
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

it.each(['number', 'duration', 'boolean'] as const)(
  'labels the whole History stack in the displayed %s unit and keeps scrolling anchored',
  async type => {
    const scrollToEnd = vi.fn(),
      scrollTo = vi.fn(),
      load = vi.fn();
    const multiplier = type === 'duration' ? 3600 : 1;
    const values = [2, 0, 3],
      buckets = values.map((_, index) => ({
        key: `2026-0${index + 1}-01`,
        label: ['Jan', 'Apr', 'Jul'][index],
        dates: new Set([`2026-0${index + 1}-01`]),
      }));
    const series = [
      { habit: { ...habit, type }, color: light.accent, values: values.map(value => value * multiplier) },
      { habit: { ...habit, id: 'second', type }, color: light.text, values: values.map(value => value * multiplier) },
    ];
    await act(async () => {
      mount(
        <HistoryChart
          series={series}
          buckets={buckets}
          bucketSize="quarter"
          type={type}
          c={light}
          timeline
          showValues
          onLoadEarlier={load}
        />,
        { createNodeMock: () => ({ scrollToEnd, scrollTo }) },
      );
    });
    const root = renderer.root,
      labels = root.findAllByType('SvgText' as React.ElementType),
      totals = labels.filter(node => node.props.fontWeight === '600');
    expect(totals.map(node => node.props.children)).toEqual(['4', '6']);
    expect(totals.every(node => node.props.y >= 12 && node.props.y < 160)).toBe(true);
    expect(labels.filter(node => node.props.y === 177).map(node => node.props.children)).toEqual(['Jan', 'Apr', 'Jul']);
    if (type === 'duration')
      expect(root.findAllByType('Text' as React.ElementType).map(node => node.props.children)).toContain(t('hours'));
    const scroll = root.findByType('ScrollView' as React.ElementType);
    expect(scroll.props.showsHorizontalScrollIndicator).toBe(false);
    expect(scroll.props.bounces).toBe(false);
    expect(scroll.props.overScrollMode).toBe('never');
    await act(async () => scroll.props.onContentSizeChange(1000));
    expect(scrollToEnd).toHaveBeenCalledOnce();
    await act(async () => scroll.props.onScroll({ nativeEvent: { contentOffset: { x: 40 } } }));
    await act(async () => scroll.props.onContentSizeChange(2000));
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => scroll.props.onScrollEndDrag({ nativeEvent: { contentOffset: { x: 200 } } }));
    expect(load).not.toHaveBeenCalled();
    await act(async () => scroll.props.onScrollEndDrag({ nativeEvent: { contentOffset: { x: 0 } } }));
    expect(load).toHaveBeenCalledOnce();
    await act(async () => scroll.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 200 } } }));
    expect(load).toHaveBeenCalledOnce();
    await act(async () => scroll.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 0 } } }));
    expect(load).toHaveBeenCalledOnce();
  },
);

it.each(['day', 'week', 'month', 'quarter', 'year'] as const)(
  'renders narrow History %s bars with compact period spacing',
  async scale => {
    const buckets = Array.from({ length: 24 }, (_, index) => ({
      key: `2026-09-${String(index + 1).padStart(2, '0')}`,
      label: 'Sep',
      dates: new Set(['2026-09-01']),
    }));
    const root = await render(
      <HistoryChart
        timeline
        showValues
        series={[{ habit, color: light.accent, values: buckets.map(() => 1) }]}
        buckets={buckets}
        bucketSize={scale}
        type="boolean"
        c={light}
      />,
    );
    const bars = root.findAllByType('Rect' as React.ElementType);
    expect(bars).toHaveLength(24);
    expect(bars.every(bar => bar.props.width === 12)).toBe(true);
    const spacing = { day: 21, week: 38, month: 22, quarter: 22, year: 32 }[scale];
    expect(bars[1].props.x - bars[0].props.x).toBeCloseTo(spacing - 4 / 24);
  },
);

it('expands History spacing for readable totals without widening its bars', async () => {
  const buckets = Array.from({ length: 24 }, (_, index) => ({
    key: String(index),
    label: 'Sep',
    dates: new Set(['2026-09-01']),
  }));
  const root = await render(
    <HistoryChart
      timeline
      showValues
      series={[{ habit, color: light.accent, values: buckets.map(() => 9999) }]}
      buckets={buckets}
      bucketSize="month"
      type="number"
      c={light}
    />,
  );
  const bars = root.findAllByType('Rect' as React.ElementType);
  expect(bars[1].props.x - bars[0].props.x).toBeGreaterThan(22);
  expect(bars.every(bar => bar.props.width === 12)).toBe(true);
});
