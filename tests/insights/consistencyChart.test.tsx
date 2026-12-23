import { state, habit, renderer, mount, render } from '../support/screenHarness';
import { addDays } from '../../src/utils/dates';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import React from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { light } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { createStrengthReader, strengthSummary } from '../../src/domain/habitStrength';

it('adds month and year context to daily Consistency labels including the current month', async () => {
  const dates = ['2025-12-31', '2026-01-01', '2026-01-02', '2026-02-01', '2026-02-08'];
  const buckets = dates.map(key => ({ key, label: String(Number(key.slice(-2))), dates: new Set([key]) }));
  const root = await render(
    <StrengthChart
      habit={habit}
      selected={[{ habit, color: light.accent }]}
      habits={[habit]}
      entries={[]}
      today="2026-02-08"
      buckets={buckets}
      bucketSize="day"
      c={light}
      timeline
    />,
  );
  const labels = root.findAllByType('SvgText' as React.ElementType);
  for (const context of labels.filter(node => node.props.y === 194)) {
    const day = labels.find(node => node.props.y === 178 && node.props.x === context.props.x);
    expect(day).toBeDefined();
    expect(context.props.textAnchor).toBe('middle');
    expect(day?.props.textAnchor).toBe('middle');
  }
  expect(labels.filter(node => node.props.y === 178).map(node => node.props.children)).toEqual([
    '31',
    '1',
    '2',
    '1',
    '8',
  ]);
  const plot = root.findAllByType('Svg' as React.ElementType).find(node => node.props.accessible);
  expect(plot!.props.width - labels.filter(node => node.props.y === 178).at(-1)!.props.x).toBe(14);
  expect(labels.filter(node => node.props.y === 194).map(node => node.props.children)).toEqual(
    [dates[0], dates[1], dates[3]].map(key =>
      new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' }).format(new Date(`${key}T12:00:00`)),
    ),
  );
});

it('starts the consistency timeline at the latest dates without jumping on width changes', async () => {
  const scrollToEnd = vi.fn(),
    scrollTo = vi.fn(),
    load = vi.fn();
  await act(async () => {
    mount(
      <StrengthChart
        habit={habit}
        selected={[{ habit, color: light.accent }]}
        habits={[habit]}
        entries={[]}
        today={state.today}
        buckets={[{ key: state.today, label: '8', dates: new Set([state.today]) }]}
        bucketSize="day"
        c={light}
        timeline
        onLoadEarlier={load}
      />,
      { createNodeMock: () => ({ scrollToEnd, scrollTo }) },
    );
  });
  const scroll = renderer.root.findByType('ScrollView' as React.ElementType);
  expect(scroll.props.bounces).toBe(false);
  expect(scroll.props.overScrollMode).toBe('never');
  await act(async () => scroll.props.onContentSizeChange(1000));
  expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
  await act(async () => scroll.props.onScroll({ nativeEvent: { contentOffset: { x: 40 } } }));
  await act(async () => scroll.props.onContentSizeChange(2000));
  expect(scrollTo).not.toHaveBeenCalled();
  await act(async () => scroll.props.onScrollEndDrag({ nativeEvent: { contentOffset: { x: 200 } } }));
  expect(load).not.toHaveBeenCalled();
  await act(async () => scroll.props.onScrollEndDrag({ nativeEvent: { contentOffset: { x: 40 } } }));
  expect(load).toHaveBeenCalledOnce();
  await act(async () => scroll.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 200 } } }));
  expect(load).toHaveBeenCalledOnce();
  await act(async () => scroll.props.onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 0 } } }));
  expect(load).toHaveBeenCalledOnce();
});

it('draws years of Consistency and History as bounded tiles that join without gaps', async () => {
  const buckets = Array.from({ length: 1000 }, (_, index) => {
    const key = addDays('2026-09-08', index - 999);
    return { key, label: String(Number(key.slice(-2))), dates: new Set([key]) };
  });
  const plots = (root: ReturnType<typeof create>['root']) =>
    root.findAll(node => node.type === ('Svg' as React.ElementType) && node.props.accessible);
  const box = (plot: { props: Record<string, unknown> }) => String(plot.props.viewBox).split(' ').map(Number);
  const score = await render(
    <StrengthChart
      habit={habit}
      selected={[{ habit, color: light.accent }]}
      habits={[habit]}
      entries={[]}
      today="2026-09-08"
      buckets={buckets}
      bucketSize="day"
      c={light}
      timeline
    />,
  );
  // Only the latest tiles are mounted; a single image of this history would be 32,056 points wide.
  expect(plots(score)).toHaveLength(2);
  expect(plots(score).every(plot => plot.props.width <= 1200)).toBe(true);
  const [older, latest] = plots(score).map(box);
  expect(latest[0]).toBe(older[0] + older[2]);
  expect(latest[0] + latest[2]).toBe(1000 * 32 + 56);
  const xs = score
    .findAllByType('Polyline' as React.ElementType)
    .map(line => line.props.points.split(' ').map((point: string) => Number(point.split(',')[0])));
  expect(xs[0].at(-1)).toBeGreaterThan(latest[0]);
  expect(xs[1][0]).toBeLessThan(latest[0]);
  expect(score.findAllByType('Circle' as React.ElementType).length).toBeLessThan(100);
  expect(
    plots(score)
      .map(plot => plot.props.accessibilityLabel)
      .join(' '),
  ).toContain('2026-09-08');
  expect(plots(score)[1].props.accessibilityLabel).not.toContain(buckets[0].key);
  const history = await render(
    <HistoryChart
      series={[{ habit, color: light.accent, values: buckets.map(() => 1) }]}
      buckets={buckets}
      bucketSize="day"
      type="boolean"
      c={light}
      timeline
      showValues
    />,
  );
  expect(plots(history)).toHaveLength(2);
  expect(plots(history).every(plot => plot.props.width <= 1200)).toBe(true);
  const [olderBars, latestBars] = plots(history).map(box);
  expect(latestBars[0]).toBe(olderBars[0] + olderBars[2]);
  const bars = history.findAllByType('Rect' as React.ElementType);
  expect(bars.length).toBeLessThan(140);
  expect(bars.every(bar => bar.props.width === 12)).toBe(true);
});

it('keeps real Consistency axes visible without calculating data during loading', async () => {
  state.chartReady = false;
  const root = await render(<InsightDetailScreen />),
    chart = root.findByType(StrengthChart);
  expect(chart.props.loading).toBe(true);
  expect(createStrengthReader).not.toHaveBeenCalled();
  expect(strengthSummary).not.toHaveBeenCalled();
  expect(chart.findAllByType('Polyline' as React.ElementType)).toHaveLength(0);
  expect(chart.findAllByType('SvgText' as React.ElementType).some(node => node.props.children === '100%')).toBe(true);
  const plots = () => chart.findAll(node => node.type === ('Svg' as React.ElementType) && node.props.accessible);
  expect(plots().length).toBeGreaterThan(0);
  for (const plot of plots()) expect(plot.findAllByType('Line' as React.ElementType)).toHaveLength(6);
  state.chartReady = true;
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(root.findByType(StrengthChart)).toBe(chart);
  expect(chart.findAllByType('Polyline' as React.ElementType)).toHaveLength(plots().length);
});

it('draws the Consistency line quickly while axes stay visible', async () => {
  const motion = vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const timing = vi.spyOn(Animated, 'timing');
  const listener = vi.spyOn(Animated.Value.prototype, 'addListener');
  const root = await render(<InsightDetailScreen />),
    chart = root.findByType(StrengthChart);
  const before = chart.findAllByType('Polyline' as React.ElementType).at(-1)!.props.points;
  expect(before).not.toBe('');

  await act(async () => {
    listener.mock.calls[0][0]({ value: 0.5 });
  });
  const halfway = chart.findAllByType('Polyline' as React.ElementType).at(-1)!.props.points;
  expect(halfway).not.toBe(before);

  await act(async () => {
    listener.mock.calls[0][0]({ value: 1 });
  });
  expect(chart.findAllByType('Polyline' as React.ElementType).at(-1)!.props.points).not.toBe(halfway);

  expect(timing).toHaveBeenCalledWith(expect.anything(), {
    toValue: 1,
    delay: 600,
    duration: 600,
    useNativeDriver: false,
  });
  const calls = timing.mock.calls.length;
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(timing).toHaveBeenCalledTimes(calls);
  motion.mockRestore();
  timing.mockRestore();
  listener.mockRestore();
});

it.each(['enabled', 'unavailable'] as const)(
  'shows the whole Consistency line immediately when Reduce Motion is %s',
  async mode => {
    const motion = vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled');
    if (mode === 'enabled') motion.mockResolvedValue(true);
    else motion.mockRejectedValue(new Error('unavailable'));
    const timing = vi.spyOn(Animated, 'timing');
    const buckets = Array.from({ length: 20 }, (_, index) => ({
      key: `2026-09-${String(index + 1).padStart(2, '0')}`,
      label: String(index),
      dates: new Set(['2026-09-01']),
    }));
    const root = await render(
      <StrengthChart
        animateEntrance
        timeline
        habit={habit}
        selected={[{ habit, color: light.accent }]}
        habits={[habit]}
        entries={[]}
        today={state.today}
        buckets={buckets}
        bucketSize="day"
        c={light}
      />,
    );
    expect(root.findByType('Polyline' as React.ElementType).props.points.split(' ')).toHaveLength(20);
    expect(timing).not.toHaveBeenCalled();
  },
);

it('completes the draw when Reduce Motion changes and removes animation subscriptions on unmount', async () => {
  vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const remove = vi.fn(),
    subscribe = vi
      .spyOn(AccessibilityInfo, 'addEventListener')
      .mockReturnValue({ remove } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>);
  const stop = vi.spyOn(Animated.Value.prototype, 'stopAnimation'),
    removeListener = vi.spyOn(Animated.Value.prototype, 'removeListener');
  const buckets = Array.from({ length: 20 }, (_, index) => ({
    key: `2026-09-${String(index + 1).padStart(2, '0')}`,
    label: String(index),
    dates: new Set(['2026-09-01']),
  }));
  const root = await render(
    <StrengthChart
      animateEntrance
      timeline
      habit={habit}
      selected={[{ habit, color: light.accent }]}
      habits={[habit]}
      entries={[]}
      today={state.today}
      buckets={buckets}
      bucketSize="day"
      c={light}
    />,
  );
  const before = root.findByType('Polyline' as React.ElementType).props.points;
  await act(async () => (subscribe.mock.calls[0][1] as unknown as (value: boolean) => void)(true));
  expect(root.findByType('Polyline' as React.ElementType).props.points).not.toBe(before);
  expect(root.findByType('Polyline' as React.ElementType).props.points.split(' ')).toHaveLength(20);
  await act(async () => renderer.unmount());
  expect(stop).toHaveBeenCalled();
  expect(remove).toHaveBeenCalledOnce();
  expect(removeListener).toHaveBeenCalledWith('listener');
});

it('does not start the draw after unmount while its motion preference is pending', async () => {
  let resolveMotion: (value: boolean) => void = () => {};
  vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(
    new Promise(resolve => {
      resolveMotion = resolve;
    }),
  );
  const timing = vi.spyOn(Animated, 'timing');
  const buckets = [{ key: '2026-09-01', label: '1', dates: new Set(['2026-09-01']) }];
  await render(
    <StrengthChart
      animateEntrance
      habit={habit}
      selected={[{ habit, color: light.accent }]}
      habits={[habit]}
      entries={[]}
      today={state.today}
      buckets={buckets}
      bucketSize="day"
      c={light}
    />,
  );
  await act(async () => renderer.unmount());
  await act(async () => resolveMotion(false));
  expect(timing).not.toHaveBeenCalled();
});

it('shows a selected range and its scores and clears the readout on repeated taps or scrolling', async () => {
  const dates = ['2026-09-01', '2026-09-02'];
  const root = await render(
    <StrengthChart
      habit={habit}
      selected={[{ habit, color: light.accent }]}
      habits={[habit]}
      entries={[]}
      today={state.today}
      buckets={[{ key: dates[0], label: 'Sep', dates: new Set(dates) }]}
      bucketSize="month"
      c={light}
      timeline
    />,
  );
  const tap = () => act(async () => root.findByType('Rect' as React.ElementType).props.onPress());
  const readout = () => root.findAllByType('Text' as React.ElementType).map(node => node.props.children);
  await tap();
  expect(readout()).toContain('Reading · 0%');
  expect(readout().some(label => String(label).includes(' – '))).toBe(true);
  await tap();
  expect(readout()).not.toContain('Reading · 0%');
  await tap();
  await act(async () => root.findByType('ScrollView' as React.ElementType).props.onScrollBeginDrag());
  expect(readout()).not.toContain('Reading · 0%');
});
