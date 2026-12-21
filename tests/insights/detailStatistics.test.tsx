import { state, habit, renderer, mount, render, press, button } from '../support/screenHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { t } from '../../src/i18n';

it.each([
  ['2026-01-01', 12, 'Oct 25'],
  ['1990-01-01', 441, 'Jan 90'],
])(
  'keeps Frequency weekdays fixed and opens at the latest month with history from %s',
  async (firstDate, count, firstLabel) => {
    const scrollToEnd = vi.fn();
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
    await act(async () => {
      mount(<InsightDetailScreen />, { createNodeMock: () => ({ scrollToEnd }) });
    });
    const root = renderer.root;
    await act(async () =>
      root
        .findAllByType('ScrollView' as React.ElementType)[0]
        .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
    );
    const frequency = root.find(node => typeof node.type === 'function' && node.type.name === 'Frequency'),
      scroll = frequency.findByType('ScrollView' as React.ElementType);
    expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
    const weekdays = Array.from({ length: 7 }, (_, i) =>
      new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(2024, 0, 1 + i)),
    );
    const labels = scroll.findAllByType('Text' as React.ElementType).map(node => node.props.children);
    expect(labels).toHaveLength(count);
    expect(labels[0]).toBe(firstLabel);
    expect(labels.at(-1)).toBe('Sep');
    const axis = scroll
      .parent!.findAllByType('View' as React.ElementType)
      .find(node => node.props.style?.width === 48)!;
    expect(axis.findAllByType('Text' as React.ElementType).map(node => node.props.children)).toEqual(weekdays);
    expect(scroll.parent!.children.indexOf(axis)).toBeGreaterThan(scroll.parent!.children.indexOf(scroll));
    expect(scroll.props.contentContainerStyle).toMatchObject({ flexGrow: 1, justifyContent: 'flex-end' });
    scrollToEnd.mockClear();
    await act(async () => {
      scroll.props.onLayout();
      scroll.props.onContentSizeChange();
    });
    expect(scrollToEnd).toHaveBeenCalledTimes(2);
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
  const frequencyLabels = () =>
    root
      .findAll(
        node => node.type === ('View' as React.ElementType) && node.props.accessibilityLabel?.match(/: \d+ \/ \d+ /),
      )
      .map(node => node.props.accessibilityLabel as string);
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
