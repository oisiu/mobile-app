import { day, state, habit, renderer, mount, render, press, button } from '../support/screenHarness';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import { CalendarEntryModal } from '../../src/features/insights/CalendarEntryModal';
import React from 'react';
import { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { strengthSummary } from '../../src/domain/habitStrength';
import { t } from '../../src/i18n';

describe('Consistency and analysis mode', () => {
  it.each(['number', 'duration'] as const)(
    'switches %s analysis to Boolean and restores original values',
    async type => {
      const typed = { ...habit, type },
        record = {
          id: 'record',
          habitId: habit.id,
          localDate: state.today,
          value: 120,
          occurredAt: state.today,
          timezone: 'UTC',
          createdAt: state.today,
          updatedAt: state.today,
        };
      state.app = { ...state.app, habits: [typed], entries: [record] };
      const root = await render(<InsightDetailScreen />);
      await act(async () =>
        root
          .findAllByType('ScrollView' as React.ElementType)[0]
          .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
      );
      expect(root.findByType(HistoryChart).props.type).toBe(type);
      await press(button(root, t('activity')));
      expect(root.findByType(HistoryChart).props.type).toBe('boolean');
      expect(root.findByType(HistoryChart).props.series[0].values.at(-1)).toBe(1);
      expect(root.findByType(StrengthChart).props.habit.type).toBe(type);
      expect(root.findByType(StrengthChart).props.entries[0]).toBe(record);
      expect(button(root, t('activity')).props.accessibilityState.selected).toBe(true);
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
      });
      const compact = root.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.props.accessibilityHint === t('openCalendarDay') &&
          node.props.accessibilityLabel?.startsWith(`Reading, ${state.today}:`),
      )[0];
      await press(compact);
      const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
      await act(async () => modal.props.onShow());
      await press(day(modal));
      expect(root.findByType(CalendarEntryModal).props.habit.type).toBe(type);
      expect(state.app.changeEntry).not.toHaveBeenCalled();
      await act(async () => root.findByType(CalendarEntryModal).props.setEditor(null));
      await act(async () => modal.props.onRequestClose());
      await press(button(root, t(type)));
      expect(root.findByType(HistoryChart).props.series[0].values.at(-1)).toBe(120);
      expect(root.findByType(StrengthChart).props.entries[0]).toBe(record);
      expect(state.app.changeEntry).not.toHaveBeenCalled();
    },
  );

  it('omits the analysis selector for Boolean categories', async () => {
    const root = await render(<InsightDetailScreen />);
    expect(root.findAll(node => node.props.accessibilityLabel === t('analysisView'))).toHaveLength(0);
  });

  it('groups Consistency independently and loads earlier dates without changing History', async () => {
    const root = await render(<InsightDetailScreen />);
    await act(async () =>
      root
        .findAllByType('ScrollView' as React.ElementType)[0]
        .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
    );
    const chart = () => root.findByType(StrengthChart);
    const history = root.findByType(HistoryChart).props.buckets;
    expect(chart().props.bucketSize).toBe('day');
    expect(chart().props.buckets.at(-1).label).toBe('8');
    for (const scale of ['week', 'month', 'quarter', 'year', 'day'] as const) {
      await press(button(root, t('consistencyGrouping')));
      const choice = root
        .find(
          node =>
            node.type === ('View' as React.ElementType) &&
            node.props.accessibilityRole === 'radiogroup' &&
            node.props.accessibilityLabel === t('consistencyGrouping'),
        )
        .findAll(
          node => node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityLabel === t(scale),
        )[0];
      await press(choice);
      expect(chart().props.bucketSize).toBe(scale);
      expect(root.findByType(HistoryChart).props.buckets).toBe(history);
    }
    const before = chart().props.buckets;
    await act(async () => chart().props.onLoadEarlier());
    expect(chart().props.buckets).toHaveLength(120);
    expect(chart().props.buckets.slice(-60)).toEqual(before);
    await press(button(root, t('consistencyGrouping')));
    await press(
      root
        .find(
          node =>
            node.type === ('View' as React.ElementType) &&
            node.props.accessibilityRole === 'radiogroup' &&
            node.props.accessibilityLabel === t('consistencyGrouping'),
        )
        .findAll(
          node =>
            node.type === ('TouchableOpacity' as React.ElementType) && node.props.accessibilityLabel === t('quarter'),
        )[0],
    );
    const buckets = chart().props.buckets;
    expect(buckets.at(-1).key).toBe('2026-07-01');
    const labels = chart().findAllByType('SvgText' as React.ElementType);
    // Labels near a tile edge are drawn by both neighbouring tiles.
    expect([
      ...new Map(labels.filter(node => node.props.y === 178).map(node => [node.props.x, node.props.children])).values(),
    ]).toEqual(buckets.map((bucket: { label: string }) => bucket.label));
    expect(labels.filter(node => node.props.y === 194).map(node => node.props.children)).toContain('2026');
  });
});

it('expands and collapses inline explanations independently without changing chart values', async () => {
  const root = await render(<InsightDetailScreen />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
  await act(async () =>
    root
      .findAllByType('ScrollView' as React.ElementType)[0]
      .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
  );
  for (const [chart, help] of [
    ['score', 'consistencyInfo'],
    ['history', 'historyInfo'],
    ['bestStreaks', 'streaksInfo'],
    ['frequency', 'frequencyInfo'],
  ] as const) {
    const info = () => button(root, t('chartInfo', { name: t(chart) }));
    expect(info().props.accessibilityState.expanded).toBe(false);
    expect(root.findAllByType('Text' as React.ElementType).map(node => node.props.children)).not.toContain(t(help));
    await press(info());
    expect(info().props.accessibilityState.expanded).toBe(true);
    expect(root.findAllByType('Text' as React.ElementType).map(node => node.props.children)).toContain(t(help));
    await press(info());
    expect(info().props.accessibilityState.expanded).toBe(false);
    expect(root.findAllByType('Text' as React.ElementType).map(node => node.props.children)).not.toContain(t(help));
  }
  expect(button(root, t('chartInfo', { name: t('calendar') }))).toBeUndefined();
  expect(state.app.changeEntry).not.toHaveBeenCalled();
  expect(root.findByType(StrengthChart).props.habit.id).toBe(habit.id);
});

it.each(['number', 'duration'] as const)(
  'keeps consistency totals and percentages unchanged across %s modes with zero records',
  async type => {
    const typed = { ...habit, type };
    const records = [120, 0, 20].map((value, index) => ({
      id: String(index),
      habitId: habit.id,
      localDate: `2026-09-0${index + 1}`,
      value,
      occurredAt: state.today,
      timezone: 'UTC',
      createdAt: state.today,
      updatedAt: state.today,
    }));
    state.app = { ...state.app, habits: [typed], entries: records };
    const root = await render(<InsightDetailScreen />);
    const summary = () => {
      const props = root.findByType(StrengthChart).props;
      return strengthSummary(props.habit, props.habits, props.entries, state.today);
    };
    const original = summary();
    expect(original.total).toBe(2);
    await press(button(root, t('activity')));
    expect(summary()).toEqual(original);
    await press(button(root, t(type)));
    expect(summary()).toEqual(original);
    expect(state.app.changeEntry).not.toHaveBeenCalled();
  },
);

it('removes shared time controls while retaining independent chart menus and Calendar', async () => {
  const root = await render(<InsightDetailScreen />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
  await act(async () =>
    root
      .findAllByType('ScrollView' as React.ElementType)[0]
      .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
  );
  expect(root.findAll(node => node.props.accessibilityLabel === t('analysisPeriod'))).toHaveLength(0);
  expect(button(root, t('previousPeriod'))).toBeUndefined();
  expect(button(root, t('nextPeriod'))).toBeUndefined();
  expect(button(root, t('consistencyGrouping'))).toBeDefined();
  expect(button(root, t('historyGrouping'))).toBeDefined();
  expect(root.findAll(node => node.props.accessibilityHint === t('openCalendarDay')).length).toBeGreaterThan(0);
});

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

it('removes the Activity mode selector after a quantity habit is permanently converted to Boolean', async () => {
  state.app = {
    ...state.app,
    habits: [{ ...habit, type: 'number' }],
    entries: [
      {
        id: 'record',
        habitId: habit.id,
        localDate: state.today,
        value: 0,
        occurredAt: state.today,
        timezone: 'UTC',
        createdAt: state.today,
        updatedAt: state.today,
      },
    ],
  };
  const root = await render(<InsightDetailScreen />);
  await press(button(root, t('activity')));
  expect(button(root, t('activity'))).toBeDefined();
  state.app = {
    ...state.app,
    habits: [habit],
    entries: (state.app.entries as import('../../src/domain/types').Entry[]).map(e => ({ ...e, value: 1 })),
  };
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(button(root, t('activity'))).toBeUndefined();
});

it('keeps Edit in the header and opens Move to below the charts for the selected sub-habit', async () => {
  const child = { ...habit, id: 'child', name: 'Child', parentId: habit.id };
  state.detailId = child.id;
  state.app.habits = [habit, child];
  const root = await render(<InsightDetailScreen />);
  await press(button(root, `${t('edit')} ${child.name}`));
  expect(state.push).toHaveBeenCalledExactlyOnceWith('/habit/child');
  expect(button(root, t('moveHabitAction'))).toBeUndefined();
  await act(async () =>
    root
      .findAllByType('ScrollView' as React.ElementType)[0]
      .props.onScroll({ nativeEvent: { contentOffset: { y: 800 } } }),
  );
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
