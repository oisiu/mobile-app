import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { light } from '../../src/theme';
import { ContributionPie } from '../../src/features/insights/ContributionPie';
import { OverviewSummary, ProgressRow } from '../../src/features/insights/OverviewProgress';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import { PieCategoryFilter } from '../../src/features/insights/PieCategoryFilter';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { AppState } from 'react-native';
import { Habit } from '../../src/domain/types';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { t } from '../../src/i18n';
import Insights from '../../app/(tabs)/insights';

it('switches the Insights overview from Month to Year', async () => {
  const root = await render(<Insights />);
  const periodButton = (label: string) =>
    root.findAll(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === label).length >
          0,
    )[0];
  expect(periodButton(t('month')).props.accessibilityState.selected).toBe(true);
  await press(periodButton(t('year')));
  expect(periodButton(t('year')).props.accessibilityState.selected).toBe(true);
  expect(periodButton(t('month')).props.accessibilityState.selected).toBe(false);
  const info = button(root, t('chartInfo', { name: t('insights') }));
  expect(info.props.accessibilityState.expanded).toBe(false);
  await press(info);
  expect(info.props.accessibilityState.expanded).toBe(true);
  expect(
    root.findAll(
      node => node.type === ('Text' as React.ElementType) && node.props.children === t('habitContributionHelp'),
    ),
  ).toHaveLength(1);
  expect(
    root.findAll(node => node.type === ('Text' as React.ElementType) && node.props.children === t('noActivityPeriod')),
  ).toHaveLength(1);
});

it('shows compact habit rows in saved order with active days over elapsed period days', async () => {
  state.today = '2026-10-08';
  const second = { ...habit, id: 'second', name: 'Walking', sortOrder: 1 },
    third = { ...habit, id: 'third', name: 'Yoga', sortOrder: 2 };
  const record = (localDate: string) => ({
    id: localDate,
    habitId: habit.id,
    localDate,
    value: 1,
    occurredAt: localDate,
    timezone: 'UTC',
    createdAt: localDate,
    updatedAt: localDate,
  });
  state.app = { ...state.app, habits: [third, second, habit], entries: [record('2026-10-05'), record('2026-10-06')] };
  const root = await render(<Insights />);
  const periodButton = (label: string) =>
    root.findAll(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === label).length >
          0,
    )[0];
  const sections = [OverviewSummary, ContributionPie, ProgressRow];
  expect(
    root
      .findAll(node => sections.some(section => node.type === section))
      .slice(0, 3)
      .map(node => node.type),
  ).toEqual(sections);
  await press(periodButton(t('week')));
  const rows = () =>
    root.findAll(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityLabel?.startsWith(t('openInsights') + ' '),
    );
  expect(rows()).toHaveLength(3);
  expect(rows().map(node => node.props.accessibilityLabel.split(',')[0])).toEqual([
    t('openInsights') + ' Reading',
    t('openInsights') + ' Walking',
    t('openInsights') + ' Yoga',
  ]);
  expect(rows()[0].props.accessibilityLabel).toContain('2/4');
  expect(rows()[1].props.accessibilityLabel).toContain('0/4');
  expect(
    root.findAll(node => node.type === ('Text' as React.ElementType) && node.props.children === '5-11/10/2026'),
  ).toHaveLength(3);
  await press(button(root, t('previousPeriod')));
  expect(rows()[0].props.accessibilityLabel).toContain('0/7');
  await press(button(root, t('today')));
  expect(button(root, t('today'))).toBeUndefined();
  expect(rows()[0].props.accessibilityLabel).toContain('2/4');
  expect(button(root, t('activeDays') + ', 2/4')).toBeDefined();
  await press(periodButton(t('month')));
  expect(rows()[0].props.accessibilityLabel).toContain('2/8');
  await press(periodButton(t('year')));
  expect(rows()[0].props.accessibilityLabel).toContain('2/281');
});

it('opens each root detail from its row and disables all rows while navigation is pending', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', sortOrder: 1 };
  state.app = { ...state.app, habits: [habit, second] };
  const root = await render(<Insights />),
    rows = () =>
      root.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.props.accessibilityLabel?.startsWith(t('openInsights') + ' '),
      );
  await press(rows()[0]);
  expect(state.push).toHaveBeenLastCalledWith('/insight/habit');
  await press(rows()[1]);
  expect(state.push).toHaveBeenLastCalledWith('/insight/second');
  state.pending = '/insight/second';
  await act(async () => renderer.update(<Insights />));
  expect(rows().every(node => node.props.disabled)).toBe(true);
  expect(rows()[1].props.accessibilityState.busy).toBe(true);
});

it('handles empty analyses and recovers selection when the selected root is archived', async () => {
  state.app = { ...state.app, habits: [], entries: [] };
  const root = await render(<Insights />);
  expect(root.findAllByType(StrengthChart)).toHaveLength(0);
  expect(root.findAllByType(HistoryChart)).toHaveLength(0);
  const second = { ...habit, id: 'second', name: 'Walking' };
  state.app = { ...state.app, habits: [habit, second] };
  await act(async () => renderer.update(<Insights />));
  await press(button(root, t('selectMultiple')));
  const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
  const reading = modal.findAll(
    node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityLabel === 'Reading',
  )[0];
  await press(reading);
  expect(root.findByType(StrengthChart).props.selected.map((item: { habit: Habit }) => item.habit.id)).toEqual([
    'second',
  ]);
  state.app = { ...state.app, habits: [habit, { ...second, archivedAt: '2026-09-08' }] };
  await act(async () => renderer.update(<Insights />));
  expect(root.findByType(StrengthChart).props.selected.map((item: { habit: Habit }) => item.habit.id)).toEqual([
    'habit',
  ]);
});

it('removes hidden roots from every overview filter but retains their individual analysis', async () => {
  const hidden = { ...habit, hideFromOverview: true },
    visible = { ...habit, id: 'visible', name: 'Visible', sortOrder: 1 };
  state.app = { ...state.app, habits: [hidden, visible] };
  const root = await render(<Insights />);
  expect(root.findByType(PieCategoryFilter).props.roots.map((item: { habit: Habit }) => item.habit.id)).toEqual([
    'visible',
  ]);
  expect(root.findByType(StrengthChart).props.selected.map((item: { habit: Habit }) => item.habit.id)).toEqual([
    'visible',
  ]);
  expect(root.findByType(HistoryChart).props.series.map((item: { habit: Habit }) => item.habit.id)).toEqual([
    'visible',
  ]);
  expect(
    root.findAll(
      node =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith(t('openInsights') + ' ' + hidden.name),
    ),
  ).toHaveLength(0);
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(renderer.root.findByType(StrengthChart).props.habit.id).toBe(hidden.id);
});

it('shows relative active-day changes only for changed habits with a positive baseline', async () => {
  const habits = ['Up', 'Down', 'Same', 'New'].map((name, sortOrder) => ({ ...habit, name, id: name, sortOrder }));
  const entries = habits.flatMap(({ id }, index) =>
    [
      [8, [2, 4, 1, 0][index]],
      [9, [3, 3, 1, 1][index]],
    ].flatMap(([month, days]) =>
      Array.from({ length: days }, (_, i) => {
        const date = `2026-0${month}-0${i + 1}`;
        return {
          id: id + date,
          habitId: id,
          localDate: date,
          value: 1,
          occurredAt: date,
          timezone: 'UTC',
          createdAt: date,
          updatedAt: date,
        };
      }),
    ),
  );
  state.app = { ...state.app, habits, entries };
  const root = await render(<Insights />);
  const rows = root.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel?.startsWith(t('openInsights') + ' '),
  );
  const percent = new Intl.NumberFormat(undefined, { style: 'percent' });
  expect(rows[0].props.accessibilityLabel).toContain(t('activeDaysUp', { amount: percent.format(0.5) }));
  expect(rows[1].props.accessibilityLabel).toContain(t('activeDaysDown', { amount: percent.format(0.25) }));
  const arrows = rows
    .flatMap(row => row.findAllByType('Text' as React.ElementType).map(node => node.props.children))
    .filter(value => /^[↑↓]/.test(value));
  expect(arrows).toEqual(['↑ ' + percent.format(0.5), '↓ ' + percent.format(0.25)]);
  expect(rows[0].props.accessibilityLabel).toContain('3/8');
});

it.each([
  [2, 3, '↑ 50%', 'positive'],
  [4, 3, '↓ 25%', 'danger'],
  [2, 2, '0%', 'text'],
  [0, 2, '—', 'muted'],
] as const)(
  'presents the summary trend for %i prior and %i current active days',
  async (previous, current, expected, color) => {
    const entries = [previous, current].flatMap((days, index) =>
      Array.from({ length: days }, (_, day) => {
        const date = `2026-0${8 + index}-0${day + 1}`;
        return {
          id: date,
          habitId: habit.id,
          localDate: date,
          value: 1,
          occurredAt: date,
          timezone: 'UTC',
          createdAt: date,
          updatedAt: date,
        };
      }),
    );
    state.app = { ...state.app, entries };
    const root = await render(<Insights />);
    const metric = root.find(
      node =>
        node.type === ('View' as React.ElementType) && node.props.accessibilityLabel?.startsWith(t('vsMonth') + ', '),
    );
    const value = metric.findAllByType('Text' as React.ElementType)[0];
    expect(value.props.children).toBe(expected);
    expect(value.props.style).toContainEqual({ color: light[color] });
  },
);

it('follows the current month on resume and retains a deliberately selected past month', async () => {
  state.today = '2026-09-30';
  const root = await render(<Insights />);
  const elapsed = () => root.findByType(OverviewSummary).props.elapsedDays;
  const resume = vi.mocked(AppState.addEventListener).mock.lastCall![1];
  expect(elapsed()).toBe(30);
  state.today = '2026-10-01';
  await act(async () => resume('active'));
  expect(elapsed()).toBe(1);
  await press(button(root, t('previousPeriod')));
  state.today = '2026-11-02';
  await act(async () => resume('active'));
  expect(elapsed()).toBe(30);
});

it('virtualizes a long progress list while retaining the summary and comparison charts', async () => {
  const habits = Array.from({ length: 100 }, (_, i) => ({
    ...habit,
    id: 'habit-' + i,
    name: 'Task ' + i,
    sortOrder: i,
  }));
  state.app = { ...state.app, habits };
  const root = await render(<Insights />);
  const rows = root.findAllByType(ProgressRow);
  expect(rows).toHaveLength(8);
  expect(rows[7].props.item.habit.id).toBe('habit-7');
  expect(root.findByType(OverviewSummary)).toBeDefined();
  expect(root.findByType(StrengthChart).props.selected).toHaveLength(100);
});
