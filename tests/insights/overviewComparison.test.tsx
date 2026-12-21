import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { OverviewLegend } from '../../src/features/insights/OverviewLegend';
import { buildRootActivitySeries } from '../../src/domain/insightsOverview';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import { PieCategoryFilter } from '../../src/features/insights/PieCategoryFilter';
import { habitAccentPalette } from '../../src/theme/habitColors';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { strengthSummary } from '../../src/domain/habitStrength';
import { t } from '../../src/i18n';
import Insights from '../../app/(tabs)/insights';

it('compares only root scores with one, several or all curves and twelve-month Year', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', color: 'blue' as const, sortOrder: 1 },
    third = { ...habit, id: 'third', name: 'Yoga', color: 'pink' as const, sortOrder: 2 },
    child = { ...habit, id: 'child', name: 'Child', parentId: habit.id };
  state.app = { ...state.app, habits: [{ ...habit, color: 'green' }, second, third, child] };
  const root = await render(<Insights />),
    score = () => root.findByType(StrengthChart);
  expect(score().props.selected.map((item: { habit: Habit }) => item.habit.id)).toEqual(['habit', 'second', 'third']);
  expect(score().props.showSummary).toBe(false);
  await press(button(root, t('selectMultiple')));
  const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
  const choices = () =>
    modal.findAll(
      node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityRole === 'checkbox',
    );
  expect(choices().map(node => node.props.accessibilityLabel)).toEqual(['Reading', 'Walking', 'Yoga']);
  await press(choices()[2]);
  expect(score().props.selected).toHaveLength(2);
  await press(choices()[1]);
  expect(score().props.selected).toHaveLength(1);
  await press(choices()[0]);
  expect(score().props.selected).toHaveLength(1);
  const all = modal.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === t('allCategories'))
        .length > 0,
  )[0];
  await press(all);
  expect(score().props.selected).toHaveLength(3);
  expect(score().props.selected.map((item: { color: string }) => item.color)).toEqual([
    habitAccentPalette.green,
    habitAccentPalette.blue,
    habitAccentPalette.pink,
  ]);
  await press(button(root, t('year')));
  expect(score().props.bucketSize).toBe('month');
  expect(root.findByType(HistoryChart).props.bucketSize).toBe('month');
  expect(root.findAll(node => node.props.accessibilityLabel === t('year') + ' ' + t('score'))).toHaveLength(0);
  expect(root.findAll(node => node.props.accessibilityLabel === t('quarter') + ' ' + t('history'))).toHaveLength(0);
  expect(score().props.buckets).toHaveLength(12);
  expect(score().props.buckets[0].key).toBe('2025-10');
  expect(score().props.buckets[11].key).toBe('2026-09');
  await press(button(root, t('previousPeriod') + ' ' + t('score')));
  expect(score().props.buckets[11].key).toBe('2025-12');
  expect(root.findByType(HistoryChart).props.buckets[11].key).toBe('2025-12');
  await press(button(root, t('nextPeriod')));
  expect(score().props.buckets[11].key).toBe('2026-09');
  expect(root.findByType(HistoryChart).props.buckets[11].key).toBe('2026-09');
  expect(button(root, t('nextPeriod') + ' ' + t('score')).props.disabled).toBe(true);
  await press(button(root, t('month')));
  expect(score().props.buckets[0].key).toBe('2026-09-01');
  expect(score().props.selected).toHaveLength(3);
});

it('shows daily overview History bars and filters one, two or all roots independently from Score', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', type: 'duration' as const, sortOrder: 1 },
    third = { ...habit, id: 'third', name: 'Yoga', sortOrder: 2 },
    child = { ...habit, id: 'child', name: 'Child', parentId: habit.id };
  const record = (habitId: string, value: number) => ({
    id: habitId,
    habitId,
    localDate: '2026-09-08',
    value,
    occurredAt: '2026-09-08',
    timezone: 'UTC',
    createdAt: '2026-09-08',
    updatedAt: '2026-09-08',
  });
  state.app = {
    ...state.app,
    habits: [habit, second, third, child],
    entries: [record('habit', 1), record('child', 1), record('second', 3600)],
  };
  const root = await render(<Insights />),
    history = () => root.findByType(HistoryChart);
  await press(button(root, t('month')));
  expect(history().props.buckets).toHaveLength(30);
  expect(history().props.series.map((item: { values: number[] }) => item.values[7])).toEqual([1, 1, 0]);
  expect(history().props.type).toBe('boolean');
  const totals = () =>
    history()
      .findAllByType('SvgText' as React.ElementType)
      .filter(node => node.props.fontWeight === '600');
  expect(history().props.showValues).toBe(true);
  expect(totals().map(node => node.props.children)).toEqual(['2']);
  await press(button(root, t('selectMultiple') + ' ' + t('history')));
  const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
  const choices = () =>
    modal.findAll(
      node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityRole === 'checkbox',
    );
  expect(choices().map(node => node.props.accessibilityLabel)).toEqual(['Reading', 'Walking', 'Yoga']);
  await press(choices()[2]);
  expect(history().props.series).toHaveLength(2);
  await press(choices()[1]);
  expect(history().props.series).toHaveLength(1);
  expect(totals().map(node => node.props.children)).toEqual(['1']);
  expect(root.findByType(StrengthChart).props.selected).toHaveLength(3);
  const all = modal.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === t('allCategories'))
        .length > 0,
  )[0];
  await press(all);
  expect(history().props.series).toHaveLength(3);
  expect(totals().map(node => node.props.children)).toEqual(['2']);
  await press(button(root, t('year')));
  expect(history().props.buckets).toHaveLength(12);
  expect(history().props.buckets[0].key).toBe('2025-10');
});

it('does not recompute history or hidden single-habit summaries when opening comparison filters', async () => {
  const root = await render(<Insights />);
  expect(strengthSummary).not.toHaveBeenCalled();
  const calls = vi.mocked(buildRootActivitySeries).mock.calls.length;
  await press(button(root, t('selectMultiple') + ' ' + t('history')));
  expect(buildRootActivitySeries).toHaveBeenCalledTimes(calls);
  const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
  await act(async () => modal.props.onRequestClose());
  expect(buildRootActivitySeries).toHaveBeenCalledTimes(calls);
});

it('labels every third monthly History bucket while retaining all twelve bars', async () => {
  const buckets = Array.from({ length: 12 }, (_, index) => ({
    key: `2026-09-${String(index + 1).padStart(2, '0')}`,
    label: `m${index + 1}`,
    dates: new Set([`2026-${String(index + 1).padStart(2, '0')}-01`]),
  }));
  const root = await render(
    <HistoryChart
      series={[{ habit, color: light.accent, values: buckets.map(() => 1) }]}
      buckets={buckets}
      bucketSize="month"
      type="boolean"
      c={light}
    />,
  );
  expect(root.findAllByType('Rect' as React.ElementType)).toHaveLength(12);
  expect(
    root
      .findAllByType('SvgText' as React.ElementType)
      .filter(node => node.props.y === 177)
      .map(node => node.props.children),
  ).toEqual(['m1', 'm4', 'm7', 'm10']);
});

it('uses the chosen habit color for overview bars and score series', async () => {
  state.app = { ...state.app, habits: [{ ...habit, color: 'purple' }] };
  const overview = await render(<Insights />);
  expect(
    overview.findAll(
      node =>
        node.type === ('View' as React.ElementType) &&
        Array.isArray(node.props.style) &&
        node.props.style.some(
          (style: { backgroundColor?: string }) => style?.backgroundColor === habitAccentPalette.purple,
        ),
    ),
  ).not.toHaveLength(0);
  await act(async () => renderer.unmount());
  const detail = await render(<InsightDetailScreen />);
  expect(
    detail.findAll(
      node => node.type === ('Polyline' as React.ElementType) && node.props.stroke === habitAccentPalette.purple,
    ),
  ).not.toHaveLength(0);
});

it('highlights overview legends independently without changing values, filters or detail legends', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', sortOrder: 1 };
  const record = (habitId: string) => ({
    id: habitId,
    habitId,
    localDate: state.today,
    value: 1,
    occurredAt: state.today,
    timezone: 'UTC',
    createdAt: state.today,
    updatedAt: state.today,
  });
  state.app = { ...state.app, habits: [habit, second], entries: [record(habit.id), record(second.id)] };
  const root = await render(<Insights />),
    legends = () => root.findAllByType(OverviewLegend);
  const choice = (index: number, id: string) =>
    legends()[index].findAll(
      node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityLabel === id,
    )[0];
  expect(legends()).toHaveLength(3);
  expect(
    legends()[0]
      .findAllByType('Text' as React.ElementType)
      .map(node => node.props.children),
  ).toEqual(['Reading', 'Walking']);
  const pie = () => root.findAllByType('Svg' as React.ElementType)[0],
    label = pie().props.accessibilityLabel;
  await press(choice(0, 'Reading'));
  expect(
    pie()
      .findAllByType('Path' as React.ElementType)
      .map(node => node.props.opacity),
  ).toEqual([1, 0.22]);
  expect(choice(0, 'Reading').props.accessibilityState.selected).toBe(true);
  expect(pie().props.accessibilityLabel).toBe(label);
  expect(root.findByType(PieCategoryFilter).props.selected).toHaveLength(2);
  expect(root.findByType(StrengthChart).props.highlightedId).toBeNull();
  expect(root.findByType(StrengthChart).findAllByType('Circle' as React.ElementType)).toHaveLength(0);
  await press(choice(1, 'Walking'));
  expect(
    root
      .findByType(StrengthChart)
      .findAllByType('Polyline' as React.ElementType)
      .map(node => [node.props.opacity, node.props.strokeWidth]),
  ).toEqual([
    [0.22, 2],
    [1, 4],
  ]);
  await press(choice(2, 'Reading'));
  expect(
    root
      .findByType(HistoryChart)
      .findAllByType('Rect' as React.ElementType)
      .map(node => node.props.opacity),
  ).toEqual([1, 0.22]);
  expect(root.findByType(StrengthChart).props.selected).toHaveLength(2);
  expect(root.findByType(HistoryChart).props.series).toHaveLength(2);
  await press(choice(0, 'Reading'));
  expect(
    pie()
      .findAllByType('Path' as React.ElementType)
      .every(node => node.props.opacity === 1),
  ).toBe(true);
  await press(pie().findAllByType('Path' as React.ElementType)[1]);
  expect(choice(0, 'Walking').props.accessibilityState.selected).toBe(true);
  await press(pie().findAllByType('Path' as React.ElementType)[1]);
  expect(legends()[0].props.highlightedId).toBeNull();
  await press(root.findByType(StrengthChart).findAllByType('Polyline' as React.ElementType)[1]);
  expect(legends()[1].props.highlightedId).toBeNull();
  await press(root.findByType(StrengthChart).findAllByType('Polyline' as React.ElementType)[0]);
  expect(choice(1, 'Reading').props.accessibilityState.selected).toBe(true);
  await press(root.findByType(HistoryChart).findAllByType('Rect' as React.ElementType)[0]);
  expect(legends()[2].props.highlightedId).toBeNull();
  await press(root.findByType(HistoryChart).findAllByType('Rect' as React.ElementType)[1]);
  expect(choice(2, 'Walking').props.accessibilityState.selected).toBe(true);
  await act(async () => root.findByType(PieCategoryFilter).props.onChange(new Set(['second'])));
  expect(legends()[0].props.highlightedId).toBeNull();
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(renderer.root.findByType(StrengthChart).props.highlightedId).toBeUndefined();
  await act(async () =>
    renderer.update(
      <HistoryChart
        series={[{ habit, color: light.accent, values: [1] }]}
        buckets={[{ key: state.today, label: 'Today', dates: new Set([state.today]) }]}
        bucketSize="day"
        type="boolean"
        c={light}
      />,
    ),
  );
  expect(
    renderer.root
      .findAllByType('Text' as React.ElementType)
      .some(node => Array.isArray(node.props.children) && node.props.children[0] === habit.emoji),
  ).toBe(true);
});
