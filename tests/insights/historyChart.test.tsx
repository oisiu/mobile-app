import { buildTimelineBuckets } from '../../src/domain/chartTimeline';
import { state, habit, renderer, mount, render, press, button } from '../support/screenHarness';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { t } from '../../src/i18n';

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

it('keeps a visible month in place when an older total widens every bar slot', async () => {
  const scrollTo = vi.fn(),
    load = vi.fn();
  const chart = (count: number) => {
    const buckets = buildTimelineBuckets('month', state.today, count);
    const values = buckets.map((_, i) => (count === 48 && i === 0 ? 999 : 5));
    return (
      <HistoryChart
        timeline
        showValues
        buckets={buckets}
        series={[{ habit, color: light.accent, values }]}
        bucketSize="month"
        type="number"
        c={light}
        onLoadEarlier={load}
      />
    );
  };
  await act(async () => {
    mount(chart(36), { createNodeMock: () => ({ scrollTo, scrollToEnd: vi.fn() }) });
  });
  const scroll = () => renderer.root.findByType('ScrollView' as React.ElementType).props;
  const barX = (index: number) => {
    // Adjacent SVG tiles both render bars at a tile boundary.
    const positions = new Set(
      renderer.root.findAllByType('Rect' as React.ElementType).map(node => node.props.x as number),
    );
    return scroll().style.marginLeft + [...positions][index];
  };
  const before = barX(0);
  await act(async () => scroll().onContentSizeChange(792));
  await act(async () => renderer.update(chart(48)));
  await act(async () => scroll().onContentSizeChange(1248));
  expect(barX(12) - scrollTo.mock.lastCall![0].x).toBeCloseTo(before);
});

it('loads more years when the measured History viewport fits the full initial chart', async () => {
  const buckets = buildTimelineBuckets('year', state.today, 12),
    load = vi.fn();
  const root = await render(
    <HistoryChart
      timeline
      showValues
      buckets={buckets}
      series={[]}
      bucketSize="year"
      type="number"
      c={light}
      onLoadEarlier={load}
    />,
  );
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 600 } } }),
  );
  expect(load).toHaveBeenCalledOnce();
});
