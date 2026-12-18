import { state, habit, render, press, button } from '../support/screenHarness';
import { CalendarDialog } from '../../src/features/insights/CalendarDialog';
import { CalendarTimeline } from '../../src/features/insights/CalendarWeekTimeline';
import React from 'react';
import { act } from 'react-test-renderer';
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
  for (let batch = 0; batch < 3; batch++) {
    const weeks = list().props.data as string[][],
      keys = weeks.map(list().props.keyExtractor);
    await act(async () => {
      list().props.onScroll({ nativeEvent: { contentOffset: { x: 0 } } });
      list().props.onMomentumScrollEnd();
    });
    const next = list().props.data as string[][];
    expect(next.length).toBeGreaterThan(weeks.length);
    expect(next.slice(-weeks.length).map(list().props.keyExtractor)).toEqual(keys);
    expect(list().props.initialScrollIndex).toBe(initial);
    expect(list().props.removeClippedSubviews).toBe(false);
    expect(list().props.getItemLayout(null, 5)).toEqual({ length: step, offset: 5 * step, index: 5 });
    await act(async () => list().props.onContentSizeChange(next.length * step - 3));
  }
});
