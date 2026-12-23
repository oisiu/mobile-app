import { state, habit, renderer, render, press, button } from './support/screenHarness';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import React from 'react';
import { addDays } from '../src/utils/dates';
import { t } from '../src/i18n';
import Home from '../app/(tabs)/index';
import Insights from '../app/(tabs)/insights';
import Calendar from '../app/(tabs)/calendar';
import InsightDetailScreen from '../src/features/insights/InsightDetailScreen';
import { MetricStrip } from '../src/features/insights/OverviewProgress';
import { ContributionPie } from '../src/features/insights/ContributionPie';
import { StrengthChart } from '../src/features/insights/StrengthChart';
import { HistoryChart } from '../src/features/insights/HistoryChart';

function partial() {
  const requestHistory = vi.fn(),
    retryHistory = vi.fn();
  const entries = Array.from({ length: 60 }, (_, i) => ({
    id: String(i),
    habitId: habit.id,
    value: 1,
    localDate: addDays(state.today, -i),
    createdAt: '',
    updatedAt: '',
    occurredAt: '',
    timezone: 'UTC',
  }));
  state.app = {
    ...state.app,
    ready: true,
    gaps: [{ from: '0000-01-01', to: addDays(state.today, -60) }],
    entries,
    requestHistory,
    retryHistory,
  };
  return { requestHistory, retryHistory, entries };
}
it('keeps recent dates editable, prioritizes a distant swipe and never offers a check on an unknown date', async () => {
  const { requestHistory } = partial();
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 407 } } }),
  );
  const cell = (date: string) =>
    root.findAll(node => node.props.accessibilityLabel?.startsWith('Reading, ' + date + ', '))[0];
  expect(cell(state.today).props.onPress).toBeDefined();
  const header = root.find(
    node => node.type === ('ScrollView' as React.ElementType) && node.props.accessibilityHint === t('swipeHomeDates'),
  );
  for (const i of [50, 100])
    await act(async () => header.props.onScroll({ nativeEvent: { contentOffset: { x: i * 50 } } }));
  const old = addDays(state.today, -100);
  expect(requestHistory).toHaveBeenCalledWith(addDays(old, -4), old);
  expect(cell(old).props.onPress).toBeUndefined();
  expect(cell(old).props.accessibilityState.busy).toBe(true);
  state.app = { ...state.app, gaps: [] };
  await act(async () => renderer.update(<Home />));
  await press(cell(old));
  expect(state.app.changeEntry).toHaveBeenCalledWith(habit.id, old, 1);
});
it('shows known period totals while withholding unknown trends, scores and older pie data', async () => {
  state.today = '2026-08-31';
  partial();
  const root = await render(<Insights />);
  const metrics = () => root.findByType(MetricStrip).props.metrics.map((m: { value: string | null }) => m.value);
  expect(metrics()).toEqual(['31/31', null, null]);
  expect(root.findByType(StrengthChart).props.loading).toBe(true);
  expect(root.findByType(ContributionPie).props.total).toBe(31);
  await press(button(root, t('previousPeriod')));
  expect(root.findAllByType(ContributionPie)).toHaveLength(0);
  expect(root.findAllByType(MetricStrip)).toHaveLength(0);
  state.app = { ...state.app, gaps: [] };
  await act(async () => renderer.update(<Insights />));
  expect(root.findByType(ContributionPie).props.total).toBe(29);
  expect(metrics()[1]).toMatch(/%$/);
});
it('keeps a streak crossing the cutoff unknown until a gap is proven and delays lifetime metrics', async () => {
  const { entries } = partial();
  const root = await render(<InsightDetailScreen />);
  await act(async () =>
    root
      .findAllByType('ScrollView' as React.ElementType)[0]
      .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
  );
  const values = () => root.findByType(MetricStrip).props.metrics.map((m: { value: string | null }) => m.value);
  expect(values()).toEqual([null, null, '8/8']);
  expect(root.findAllByType(HistoryChart)).toHaveLength(0);
  expect(root.findByType(StrengthChart).props.loading).toBe(true);
  state.app = { ...state.app, entries: entries.slice(0, 5) };
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(values()[0]).toBe(t('manyStreakDays', { count: 5 }));
  expect(values()[1]).toBeNull();
  state.app = {
    ...state.app,
    gaps: [],
    entries: [...entries, { ...entries[0], id: 'older', localDate: addDays(state.today, -60) }],
  };
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(values().slice(0, 2)).toEqual([t('manyStreakDays', { count: 61 }), t('manyStreakDays', { count: 61 })]);
  expect(root.findByType(StrengthChart).props.loading).toBe(false);
  expect(root.findByType(HistoryChart)).toBeDefined();
});
it('keeps distant calendar dates numbered without reporting zero markers and retries from the calendar', async () => {
  const { retryHistory } = partial();
  state.app.historyFailed = true;
  const root = await render(<Calendar />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  const day = root.find(node => node.props.accessibilityLabel === '2026-06-01, ' + t('loadingHistory'));
  expect(day.props.onPress).toBeUndefined();
  expect(day.props.accessibilityState.disabled).toBe(true);
  const retry = button(root, t('historyFailed') + ', ' + t('retry'));
  await press(retry);
  expect(retryHistory).toHaveBeenCalledOnce();
});
