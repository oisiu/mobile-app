import { state, habit, render, press, button } from '../support/screenHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { t } from '../../src/i18n';

it.each([
  ['2026-01-01', 12, 'Oct 25'],
  ['1990-01-01', 441, 'Jan 90'],
])(
  'keeps Frequency weekdays fixed and opens at the latest month with history from %s',
  async (firstDate, count, firstLabel) => {
    state.app = {
      ...state.app,
      entries: [
        {
          id: 'old',
          habitId: habit.id,
          localDate: firstDate,
          value: 1,
          occurredAt: '',
          timezone: 'UTC',
          createdAt: '',
          updatedAt: '',
        },
      ],
    };
    const root = await render(<InsightDetailScreen />);
    await act(async () =>
      root
        .findAllByType('ScrollView' as React.ElementType)[0]
        .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
    );
    const frequency = root.find(node => typeof node.type === 'function' && node.type.name === 'Frequency'),
      scroll = frequency.find(node => node.props.inverted && node.props.data);
    expect(scroll.props.data).toHaveLength(count);
    expect(scroll.props.getItemLayout(null, count - 1)).toEqual({
      length: 40,
      offset: 40 * (count - 1),
      index: count - 1,
    });
    const oldest = scroll.props.renderItem({ item: count - 1 });
    expect(oldest.props.children[1].props.children).toBe(firstLabel);
    const weekdays = Array.from({ length: 7 }, (_, i) =>
      new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(2024, 0, 1 + i)),
    );
    const labels = scroll.findAllByType('Text' as React.ElementType).map(node => node.props.children);
    expect(labels).toHaveLength(8);
    expect(labels[0]).toBe('Sep');
    const axis = scroll
      .parent!.findAllByType('View' as React.ElementType)
      .find(node => node.props.style?.width === 48)!;
    expect(axis.findAllByType('Text' as React.ElementType).map(node => node.props.children)).toEqual(weekdays);
    expect(scroll.parent!.children.indexOf(axis)).toBeGreaterThan(scroll.parent!.children.indexOf(scroll));
  },
);

it('uses complete history for streaks and monthly frequency without including future or unrelated records', async () => {
  const record = (localDate: string, habitId = habit.id, value = 1) => ({
    id: habitId + localDate,
    habitId,
    localDate,
    value,
    occurredAt: state.today,
    timezone: 'UTC',
    createdAt: state.today,
    updatedAt: state.today,
  });
  const other = { ...habit, id: 'other', name: 'Other' };
  state.app = {
    ...state.app,
    habits: [habit, other],
    entries: [
      record('2024-12-30'),
      record('2024-12-31'),
      record('2025-01-01'),
      record('2025-01-02'),
      record('2026-09-07'),
      record('2026-09-08'),
      record('2026-09-09'),
      record('2010-01-01', other.id),
    ],
  };
  const root = await render(<InsightDetailScreen />);
  await act(async () =>
    root
      .findAllByType('ScrollView' as React.ElementType)[0]
      .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
  );
  const streakCounts = () =>
    root
      .findAll(
        node =>
          node.type === ('Text' as React.ElementType) &&
          node.props.style?.color === 'white' &&
          node.props.style?.fontSize === 11 &&
          node.props.style?.fontWeight === '800',
      )
      .map(node => node.props.children);
  // Visit every virtual column to check totals across the entire range.
  const frequencyLabels = (): string[] => {
    const list = root.find(node => node.props.inverted && node.props.data);
    return list.props.data.flatMap((item: number) =>
      list.props
        .renderItem({ item })
        .props.children[0].map(
          (cell: React.ReactElement<{ accessibilityLabel: string }>) => cell.props.accessibilityLabel,
        ),
    );
  };
  const frequencyTotal = () =>
    frequencyLabels().reduce((sum, label) => sum + Number(label.match(/: (\d+) \/ /)![1]), 0);
  expect(streakCounts()).toEqual([4, 2]);
  expect(frequencyTotal()).toBe(6);
  expect(frequencyLabels()).toHaveLength(22 * 7);
  const possible = (month: string) =>
    frequencyLabels()
      .filter(label => label.startsWith(month + ','))
      .reduce((sum, label) => sum + Number(label.match(/\/ (\d+) /)![1]), 0);
  expect(possible('December 2024')).toBe(31);
  expect(possible('February 2025')).toBe(28);
  expect(possible('September 2026')).toBe(8);
  for (const label of ['consistencyGrouping', 'historyGrouping'] as const) {
    await press(button(root, t(label)));
    const menu = root.find(
      node =>
        node.type === ('View' as React.ElementType) &&
        node.props.accessibilityRole === 'radiogroup' &&
        node.props.accessibilityLabel === t(label),
    );
    await press(
      menu.findAll(
        node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityLabel === t('year'),
      )[0],
    );
    expect(streakCounts()).toEqual([4, 2]);
    expect(frequencyTotal()).toBe(6);
  }
});
