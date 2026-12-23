import { state, habit, render, press, button, renderer } from '../support/screenHarness';
import { CalendarDialog } from '../../src/features/insights/CalendarDialog';
import { CalendarTimeline } from '../../src/features/insights/CalendarWeekTimeline';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, Animated } from 'react-native';
import * as activity from '../../src/domain/calendarActivity';
import { expect, it, vi } from 'vitest';
import { light } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { t } from '../../src/i18n';
import { CalendarDayBackground } from '../../src/features/CalendarDayBackground';

it('keeps Calendar weeks attached and its initial index stable when prepending history', async () => {
  const root = await render(<InsightDetailScreen />);
  const timeline = () => root.find(node => typeof node.type === 'function' && node.type.name === 'CalendarTimeline');
  const list = () =>
    timeline().find(node => typeof node.type === 'function' && node.props.horizontal && node.props.data);
  const initialIndex = list().props.initialScrollIndex;
  const firstWeek = list().props.data[0][0];
  expect(list().props.removeClippedSubviews).toBe(false);
  await act(async () => {
    list().props.onLayout({ nativeEvent: { layout: { width: 350 } } });
    list().props.onContentSizeChange(list().props.data.length * 21 - 3);
  });
  await act(async () => list().props.onScroll({ nativeEvent: { contentOffset: { x: 0 } } }));
  await act(async () => list().props.onScrollEndDrag());
  expect(list().props.data[0][0] < firstWeek).toBe(true);
  expect(list().props.initialScrollIndex).toBe(initialIndex);
  expect(list().props.data.some((week: string[]) => week[0] === firstWeek)).toBe(true);
});

it('keeps enlarged Calendar dates mounted while their activity loads', async () => {
  state.app = {
    ...state.app,
    entries: [{ id: 'entry', habitId: habit.id, value: 1, localDate: state.today }],
  };
  const root = await render(
    <CalendarDialog initialDate={state.today} calendarHabits={[habit]} color={light.accent} onClose={vi.fn()} />,
  );
  const cell = button(root, `Reading, ${state.today}`);
  expect(cell.props.accessibilityState).toEqual({ busy: true, disabled: true });
  expect(cell.findByType('Text' as React.ElementType).props.children).toBe(8);
  expect(cell.findAllByType(CalendarDayBackground)).toHaveLength(0);
  await press(cell);
  expect(state.app.changeEntry).not.toHaveBeenCalled();

  await act(async () => root.findByType('Modal' as React.ElementType).props.onShow());
  expect(cell.props.accessibilityState).toEqual({ busy: false, disabled: false });
  expect(cell.props.accessibilityLabel).toBe(`Reading, ${state.today}: ${t('active')}`);
  expect(cell.findByType(CalendarDayBackground)).toBeDefined();
});

it.each([18, 44])('retains stable week keys through repeated Calendar prepends with %s point cells', async cellSize => {
  const root = await render(
    <CalendarTimeline
      habit={habit}
      habits={[habit]}
      entries={[]}
      today={state.today}
      color={light.accent}
      c={light}
      cellSize={cellSize}
    />,
  );
  const list = () => root.find(node => typeof node.type === 'function' && node.props.horizontal && node.props.data);
  const step = cellSize + 3,
    initial = list().props.initialScrollIndex;
  await act(async () => {
    list().props.onLayout({ nativeEvent: { layout: { width: 350 } } });
    list().props.onContentSizeChange(list().props.data.length * step - 3);
  });
  for (let batch = 0; batch < 4; batch++) {
    const weeks = list().props.data as string[][],
      keys = weeks.map(list().props.keyExtractor);
    await act(async () => {
      list().props.onScroll({ nativeEvent: { contentOffset: { x: 0 } } });
      list().props.onMomentumScrollEnd();
    });
    const next = list().props.data as string[][];
    expect([52, 53]).toContain(next.length - weeks.length);
    expect(next.slice(-weeks.length).map(list().props.keyExtractor)).toEqual(keys);
    expect(list().props.initialScrollIndex).toBe(initial);
    expect(list().props.removeClippedSubviews).toBe(false);
    expect(list().props.getItemLayout(null, 5)).toEqual({ length: step, offset: 5 * step, index: 5 });
    await act(async () => list().props.onContentSizeChange(next.length * step - 3));
  }
});

it('stages two years of dates, fades in historical activity and reuses visited weeks', async () => {
  const historical = '2025-02-07';
  const record = {
    id: 'old',
    habitId: habit.id,
    localDate: historical,
    value: 1,
    occurredAt: '',
    timezone: 'UTC',
    createdAt: '',
    updatedAt: '',
  };
  const calculate = vi.spyOn(activity, 'calendarActivity');
  const idle = vi.fn();
  vi.stubGlobal('requestIdleCallback', idle);
  vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const timing = vi.spyOn(Animated, 'timing');
  const props = { habit, habits: [habit], today: state.today, c: light, color: light.accent, onOpenDate: vi.fn() };
  const root = await render(<CalendarTimeline {...props} entries={[record]} />);
  const list = () =>
    root.find(node => typeof node.type === 'function' && node.props.horizontal && node.props.data).props;
  const weeks: string[][] = list().data;
  expect(weeks[0]).toContain('2024-09-01');
  expect(calculate).toHaveBeenCalledOnce();
  const recent = calculate.mock.calls[0][3];
  expect(recent).toContain(state.today);
  expect(recent).not.toContain(historical);
  expect(recent.length).toBeLessThan(200);
  const index = weeks.findIndex(week => week.includes(historical));
  const show = async (position: number) =>
    act(async () => list().onViewableItemsChanged({ viewableItems: [{ index: position }] }));
  const week = () => list().renderItem({ item: weeks[index], index });
  let column!: ReactTestRenderer;
  await act(async () => {
    column = create(week());
  });
  try {
    expect(column.root.findAllByType('Text' as React.ElementType).map(node => node.props.children)).toContain(7);
    expect(column.root.findAllByType('TouchableOpacity' as React.ElementType)).toHaveLength(0);
    await show(index);
    await act(async () => column.update(week()));
    const cell = button(column.root, 'Reading, ' + historical);
    expect(cell.props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(idle).toHaveBeenCalledOnce();
    await act(async () => idle.mock.calls[0][0]());
    await act(async () => column.update(week()));
    expect(cell.props.accessibilityLabel).toBe('Reading, ' + historical + ': ' + t('active'));
    expect(cell.findByType(CalendarDayBackground)).toBeDefined();
    expect(timing).toHaveBeenCalledWith(expect.anything(), { toValue: 1, duration: 400, useNativeDriver: true });
    expect(calculate.mock.calls[1][3]).toContain(historical);
    expect(calculate.mock.calls[1][3]).not.toContain(state.today);
    await show(weeks.length - 1);
    await show(index);
    expect(idle).toHaveBeenCalledOnce();
    expect(calculate).toHaveBeenCalledTimes(2);
    await act(async () => renderer.update(<CalendarTimeline {...props} entries={[]} />));
    await act(async () => column.update(week()));
    expect(cell.props.accessibilityLabel).toBe('Reading, ' + historical + ': ' + t('inactive'));
    expect(cell.findAllByType(CalendarDayBackground)).toHaveLength(0);
  } finally {
    await act(async () => column.unmount());
  }
});
