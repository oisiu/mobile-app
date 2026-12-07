import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import { PieCategoryFilter } from '../../src/features/insights/PieCategoryFilter';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light, dark } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { t } from '../../src/i18n';
import Insights from '../../app/(tabs)/insights';

it('recalculates pie percentages from selected roots while leaving other charts and the grid unchanged', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', sortOrder: 1 },
    third = { ...habit, id: 'third', name: 'Yoga', sortOrder: 2 },
    inactive = { ...habit, id: 'inactive', name: 'Inactive', sortOrder: 3 };
  const record = (habitId: string, localDate: string) => ({
    id: habitId + localDate,
    habitId,
    localDate,
    value: 1,
    occurredAt: localDate,
    timezone: 'UTC',
    createdAt: localDate,
    updatedAt: localDate,
  });
  state.app = {
    ...state.app,
    habits: [habit, second, third, inactive],
    entries: [
      record(habit.id, '2026-09-08'),
      record(habit.id, '2026-09-07'),
      record(second.id, '2026-09-08'),
      record(third.id, '2026-09-08'),
    ],
  };
  const root = await render(<Insights />),
    pie = () => root.findAllByType('Svg' as React.ElementType)[0];
  await press(button(root, t('selectMultiple') + ' ' + t('habitContribution')));
  const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
  const choice = (name: string) =>
    modal.findAll(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityRole === 'checkbox' &&
        node.props.accessibilityLabel === name,
    )[0];
  await press(choice('Yoga'));
  await press(choice('Inactive'));
  expect(pie().props.accessibilityLabel).toContain(
    'Reading: ' + new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(2 / 3),
  );
  expect(pie().props.accessibilityLabel).not.toContain('Yoga');
  expect(root.findByType(PieCategoryFilter).props.selected).toHaveLength(2);
  await press(choice('Walking'));
  await press(choice('Reading'));
  expect(pie().props.accessibilityLabel).toContain(
    'Reading: ' + new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(1),
  );
  expect(root.findByType(PieCategoryFilter).props.selected).toHaveLength(1);
  expect(pie().findAllByType('Circle' as React.ElementType)).toHaveLength(1);
  expect(
    root.findAll(node => node.props.accessibilityLabel === t('openInsights') + ' Yoga, ' + t('activeDays') + ': 1/8')
      .length,
  ).toBeGreaterThan(0);
  expect(root.findAllByType(StrengthChart)[0].props.selected).toHaveLength(4);
  await press(button(root, t('week')));
  expect(root.findByType(PieCategoryFilter).props.selected.map((item: Habit) => item.id)).toEqual([habit.id]);
  const all = modal.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === t('allCategories'))
        .length > 0,
  )[0];
  await press(all);
  expect(root.findByType(PieCategoryFilter).props.selected).toHaveLength(4);
  await act(async () => modal.props.onRequestClose());
  expect(root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)).toHaveLength(0);
});

it.each([light, dark])('keeps each percentage in one text node outside the plot', async c => {
  const root = await render(
    <StrengthChart
      habit={habit}
      selected={[{ habit, color: c.accent }]}
      habits={[habit]}
      entries={[]}
      today="2026-09-08"
      buckets={[{ key: '2026-09-08', label: 'T', dates: new Set(['2026-09-08']) }]}
      bucketSize="day"
      c={c}
    />,
  );
  const labels = root
    .findAllByType('SvgText' as React.ElementType)
    .filter(node => typeof node.props.children === 'string' && node.props.children.endsWith('%'));
  expect(labels.map(node => node.props.children)).toEqual(['100%', '80%', '60%', '40%', '20%', '0%']);
  const plotLeft = root.findAllByType('Line' as React.ElementType)[0].props.x1;
  for (const label of labels) {
    expect(label.props.textAnchor).toBe('end');
    expect(label.props.x).toBeLessThanOrEqual(plotLeft - 8);
  }
  await act(async () => {
    root.findByType('View' as React.ElementType).props.onLayout({ nativeEvent: { layout: { width: 240 } } });
  });
  expect(root.findByType('Svg' as React.ElementType).props.width).toBe(240);
});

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
  expect(
    root.findAll(
      node => node.type === ('Text' as React.ElementType) && node.props.children === t('habitContributionHelp'),
    ),
  ).toHaveLength(1);
  expect(
    root.findAll(node => node.type === ('Text' as React.ElementType) && node.props.children === t('noActivityPeriod')),
  ).toHaveLength(1);
});

it('shows parent contribution slices and navigates historical months', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', sortOrder: 1 };
  const child = { ...habit, id: 'child', parentId: 'habit' };
  const record = (habitId: string, localDate: string) => ({
    id: habitId + localDate,
    habitId,
    localDate,
    value: 1,
    occurredAt: localDate,
    timezone: 'UTC',
    createdAt: localDate,
    updatedAt: localDate,
  });
  state.app = {
    ...state.app,
    habits: [habit, second, child],
    entries: [
      record('habit', '2026-09-01'),
      record('child', '2026-09-01'),
      record('child', '2026-09-02'),
      record('second', '2026-09-01'),
      record('second', '2026-08-01'),
    ],
  };
  const root = await render(<Insights />);
  const chart = () => root.findAllByType('Svg' as React.ElementType)[0];
  const legend = () =>
    root.findAll(
      node =>
        node.type === ('View' as React.ElementType) &&
        node.props.style?.justifyContent === 'center' &&
        node.props.style?.flexWrap === 'wrap',
    )[0];
  const legendNames = () =>
    legend()
      .findAllByType('Text' as React.ElementType)
      .map(node => node.props.children);
  expect(legendNames()).toEqual(['Reading', 'Walking']);
  expect(chart().props.accessibilityLabel).toContain(
    new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(2 / 3),
  );
  expect(chart().findAllByType('Path' as React.ElementType)).toHaveLength(2);
  expect(chart().findAllByType('SvgText' as React.ElementType)).toHaveLength(2);
  expect(
    root
      .findAll(
        node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.style?.width === '33.333333%',
      )
      .every(node => !JSON.stringify(node.props.accessibilityLabel).includes('%')),
  ).toBe(true);
  expect(chart().props.accessibilityLabel).not.toContain('child:');
  expect(button(root, t('nextPeriod')).props.disabled).toBe(true);
  await press(button(root, t('previousPeriod')));
  expect(button(root, t('nextPeriod')).props.disabled).toBe(false);
  expect(chart().props.accessibilityLabel).toContain(
    'Walking: ' + new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(1),
  );
  expect(chart().findAllByType('Circle' as React.ElementType)).toHaveLength(1);
  expect(legendNames()).toEqual(['Walking']);
  expect(chart().props.accessibilityLabel).not.toContain('Reading:');
  await press(button(root, t('nextPeriod')));
  expect(chart().findAllByType('Path' as React.ElementType)).toHaveLength(2);
  expect(chart().findAllByType('SvgText' as React.ElementType)).toHaveLength(2);
  expect(
    root
      .findAll(
        node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.style?.width === '33.333333%',
      )
      .every(node => !JSON.stringify(node.props.accessibilityLabel).includes('%')),
  ).toBe(true);
  expect(legendNames()).toEqual(['Reading', 'Walking']);
  await press(button(root, t('previousPeriod')));
  await press(button(root, t('previousPeriod')));
  expect(legendNames()).toEqual([]);
  expect(
    root.findAll(node => node.type === ('Text' as React.ElementType) && node.props.children === t('noActivityPeriod')),
  ).toHaveLength(1);
  expect(
    root.findAll(
      node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.style?.width === '33.333333%',
    ),
  ).toHaveLength(2);
});

it('groups parent icons in two columns with active days over elapsed period days', async () => {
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
  await press(periodButton(t('week')));
  const tiles = () =>
    root.findAll(
      node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.style?.width === '33.333333%',
    );
  expect(tiles()).toHaveLength(3);
  expect(tiles().map(node => node.props.accessibilityLabel.split(',')[0])).toEqual([
    t('openInsights') + ' Reading',
    t('openInsights') + ' Walking',
    t('openInsights') + ' Yoga',
  ]);
  expect(tiles()[0].props.accessibilityLabel).toContain('2/4');
  expect(tiles()[1].props.accessibilityLabel).toContain('0/4');
  expect(
    root.findAll(node => node.type === ('Text' as React.ElementType) && node.props.children === '5-11/10/2026'),
  ).toHaveLength(4);
  await press(button(root, t('previousPeriod')));
  expect(tiles()[0].props.accessibilityLabel).toContain('0/7');
  await press(periodButton(t('month')));
  expect(tiles()[0].props.accessibilityLabel).toContain('2/8');
  await press(periodButton(t('year')));
  expect(tiles()[0].props.accessibilityLabel).toContain('2/281');
});

it('opens each root detail from its icon and disables all tiles while navigation is pending', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', sortOrder: 1 };
  state.app = { ...state.app, habits: [habit, second] };
  const root = await render(<Insights />),
    tiles = () =>
      root.findAll(
        node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.style?.width === '33.333333%',
      );
  await press(tiles()[0]);
  expect(state.push).toHaveBeenLastCalledWith('/insight/habit');
  await press(tiles()[1]);
  expect(state.push).toHaveBeenLastCalledWith('/insight/second');
  state.pending = '/insight/second';
  await act(async () => renderer.update(<Insights />));
  expect(tiles().every(node => node.props.disabled)).toBe(true);
  expect(tiles()[1].props.accessibilityState.busy).toBe(true);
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

it('preserves the last selected pie category and supports add, remove, All and empty filters', async () => {
  const other = { ...habit, id: 'other', name: 'Other' },
    onChange = vi.fn(),
    roots = [
      { habit, color: light.accent },
      { habit: other, color: light.accent },
    ];
  const root = await render(<PieCategoryFilter roots={roots} selected={[habit]} onChange={onChange} c={light} />);
  await press(button(root, t('selectMultiple') + ' ' + t('habitContribution')));
  const choice = (name: string) =>
    root.find(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityRole === 'checkbox' &&
        node.props.accessibilityLabel === name,
    );
  await press(choice(habit.name));
  expect(onChange).not.toHaveBeenCalled();
  await press(choice(other.name));
  expect(onChange).toHaveBeenLastCalledWith(new Set([habit.id, other.id]));
  await act(async () =>
    renderer.update(<PieCategoryFilter roots={roots} selected={[habit, other]} onChange={onChange} c={light} />),
  );
  await press(choice(habit.name));
  expect(onChange).toHaveBeenLastCalledWith(new Set([other.id]));
  const all = root.find(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === t('allCategories'))
        .length > 0,
  );
  await press(all);
  expect(onChange).toHaveBeenLastCalledWith(null);
  await act(async () => root.findByType('Modal' as React.ElementType).props.onRequestClose());
  expect(root.findByType('Modal' as React.ElementType).props.visible).toBe(false);
  await act(async () => renderer.update(<PieCategoryFilter roots={[]} selected={[]} onChange={onChange} c={light} />));
  expect(button(root, t('selectMultiple') + ' ' + t('habitContribution')).props.disabled).toBe(true);
});
