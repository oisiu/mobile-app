import { day, state, habit, renderer, render, press, button } from '../support/screenHarness';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import { CalendarEntryModal } from '../../src/features/insights/CalendarEntryModal';
import React from 'react';
import { act } from 'react-test-renderer';
import { describe, expect, it } from 'vitest';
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
