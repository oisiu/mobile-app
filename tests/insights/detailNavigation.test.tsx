import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { AppState } from 'react-native';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { t } from '../../src/i18n';

it('offers Edit and Move in the selected sub-habit header before charts load', async () => {
  const child = { ...habit, id: 'child', name: 'Child', parentId: habit.id };
  state.detailId = child.id;
  state.chartReady = false;
  state.app.habits = [habit, child];
  const root = await render(<InsightDetailScreen />);
  expect(button(root, t('moveHabitAction'))).toBeUndefined();
  await press(button(root, t('habitActions', { name: child.name })));
  expect(button(root, `${t('edit')} ${child.name}`)).toBeDefined();
  await press(button(root, t('moveHabitAction')));
  const title = t('moveHabitTitle', { name: `${child.emoji} ${child.name}`.trim() });
  const modal = root.findAllByType('Modal' as React.ElementType).find(node => node.props.visible)!;
  expect(modal.findByProps({ accessibilityRole: 'radiogroup', accessibilityLabel: title })).toBeDefined();
  expect(button(modal, t('topLevel'))).toBeDefined();
});

it.each([true, false])('reveals visible detail charts on tall screens when transition readiness is %s', async ready => {
  state.chartReady = ready;
  const root = await render(<InsightDetailScreen />);
  await act(async () =>
    root
      .findAllByType('ScrollView' as React.ElementType)[0]
      .props.onLayout({ nativeEvent: { layout: { height: 1000, width: 800 } } }),
  );
  if (!ready) {
    expect(root.findAllByType(HistoryChart)).toHaveLength(0);
    await act(async () =>
      root
        .findAllByType('ScrollView' as React.ElementType)[0]
        .props.onScroll({ nativeEvent: { contentOffset: { y: 100 } } }),
    );
    state.chartReady = true;
    await act(async () => renderer.update(<InsightDetailScreen />));
  }
  expect(root.findAllByType(HistoryChart)).toHaveLength(1);
  expect(button(root, t('chartInfo', { name: t('frequency') }))).toBeDefined();
});

it.each(['archived', 'deleted'] as const)(
  'removes %s categories from detail selections without duplicating the root curve',
  async action => {
    const child = { ...habit, id: 'child', parentId: habit.id, name: 'Child' };
    state.app = { ...state.app, habits: [habit, child] };
    const root = await render(<InsightDetailScreen />);
    await act(async () =>
      root
        .findAllByType('ScrollView' as React.ElementType)[0]
        .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
    );
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
    });
    for (const chart of ['score', 'history', 'calendar'] as const) {
      const header = root.findAll(
        node => typeof node.type === 'function' && node.type.name === 'ChartHeader' && node.props.chart === chart,
      )[0];
      await act(async () => header.props.onFilter());
      const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
      await press(
        modal.findAll(
          node =>
            node.type === ('TouchableOpacity' as React.ElementType) &&
            node.props.accessibilityRole === 'checkbox' &&
            node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === 'Child')
              .length > 0,
        )[0],
      );
      await act(async () => modal.props.onRequestClose());
    }
    expect(root.findByType(StrengthChart).props.selected).toHaveLength(2);
    state.app = {
      ...state.app,
      habits: action === 'deleted' ? [habit] : [habit, { ...child, archivedAt: state.today }],
    };
    await act(async () => renderer.update(<InsightDetailScreen />));
    expect(root.findByType(StrengthChart).props.selected.map((item: { habit: Habit }) => item.habit.id)).toEqual([
      habit.id,
    ]);
    expect(
      root
        .find(node => typeof node.type === 'function' && node.type.name === 'ActivityCalendar')
        .props.selected.map((item: Habit) => item.id),
    ).toEqual([habit.id]);
    expect(root.findByType(HistoryChart).props.series.map((item: { habit: Habit }) => item.habit.id)).toEqual([
      habit.id,
    ]);
    state.app = { ...state.app, habits: [habit, child] };
    await act(async () => renderer.update(<InsightDetailScreen />));
    expect(root.findByType(StrengthChart).props.selected.map((item: { habit: Habit }) => item.habit.id)).toEqual([
      habit.id,
    ]);
  },
);

it('keeps the first card slots mounted while transition and calendar loading finish', async () => {
  state.chartReady = false;
  let revealCalendar = () => {};
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
    revealCalendar = callback;
    return 1;
  });
  vi.stubGlobal('cancelIdleCallback', vi.fn());
  const root = await render(<InsightDetailScreen />);
  const slots = root.findAll(
    node => node.type === ('View' as React.ElementType) && [376, 266].includes(node.props.style?.minHeight),
  );
  expect(slots).toHaveLength(2);
  expect(slots[0].findAll(node => node.props.accessibilityRole === 'progressbar').length).toBeGreaterThan(0);
  expect(slots[1].findAll(node => node.props.accessibilityState?.busy).length).toBeGreaterThan(0);
  state.chartReady = true;
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(slots[0].findAllByType(StrengthChart)).toHaveLength(1);
  expect(slots[1].findAllByType('ActivityIndicator' as React.ElementType)).toHaveLength(0);
  expect(slots[1].findAll(node => node.props.accessibilityState?.busy).length).toBeGreaterThan(0);
  await act(async () => revealCalendar());
  expect(slots[1].findAll(node => node.props.accessibilityRole === 'progressbar')).toHaveLength(0);
});

it('opens only direct active sub-habits in the monthly breakdown, including from a revealed branch', async () => {
  const child = { ...habit, id: 'child', parentId: habit.id, name: 'Child' };
  state.app.habits = [
    habit,
    child,
    { ...child, id: 'leaf', parentId: 'child', name: 'Leaf' },
    { ...child, id: 'archived', archivedAt: state.today },
    { ...child, id: 'general', isGeneral: true },
  ];
  const root = await render(<InsightDetailScreen />);
  const rows = () =>
    root.findAll(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityLabel?.startsWith(t('openInsights') + ' '),
    );
  expect(rows()).toHaveLength(1);
  expect(rows()[0].props.accessibilityLabel).toContain('Child');
  await press(rows()[0]);
  expect(state.push).toHaveBeenLastCalledWith('/insight/child');
  state.revealHidden = '1';
  state.app.habits = [{ ...habit, isHidden: true }, child];
  await act(async () => renderer.update(<InsightDetailScreen />));
  await press(rows()[0]);
  expect(state.push).toHaveBeenLastCalledWith('/insight/child?revealHidden=1&revealedRoot=habit');
  state.revealHidden = undefined;
  state.app.habits = [habit];
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(rows()).toHaveLength(0);
});

it('preserves literal URL escapes in hidden root IDs through nested navigation', async () => {
  const hidden = { ...habit, id: 'walk%2F?# +', isHidden: true };
  const child = { ...habit, id: 'child', parentId: hidden.id, name: 'Child' };
  state.detailId = hidden.id;
  state.revealHidden = '1';
  state.app.habits = [hidden, child];
  const root = await render(<InsightDetailScreen />);
  await press(
    root.find(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityLabel?.startsWith(t('openInsights') + ' Child,'),
    ),
  );
  const href = state.push.mock.lastCall![0];
  const query = new URLSearchParams(href.split('?')[1]);
  state.revealedRoot = decodeURIComponent(query.get('revealedRoot')!);
  expect(state.revealedRoot).toBe(hidden.id);
  state.detailId = child.id;
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(button(root, t('habitActions', { name: child.name }))).toBeDefined();
});

it('refreshes an open detail at local midnight and after resuming on a later day', async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 8, 13, 23, 59, 59));
    state.today = '2026-09-13';
    const root = await render(<InsightDetailScreen />);
    const date = () => root.findByType(StrengthChart).props.today;
    expect(date()).toBe(state.today);
    state.today = '2026-09-14';
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(date()).toBe(state.today);
    state.today = '2026-09-15';
    const resume = vi.mocked(AppState.addEventListener).mock.lastCall![1];
    await act(async () => resume('active'));
    expect(date()).toBe(state.today);
  } finally {
    vi.useRealTimers();
  }
});
