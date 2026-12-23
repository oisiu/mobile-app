import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { addDays } from '../../src/utils/dates';
import Home from '../../app/(tabs)/index';
import { CalendarEntryModal } from '../../src/features/insights/CalendarEntryModal';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { t } from '../../src/i18n';

it('uses guarded navigation and exposes pending state when creating a habit from Home', async () => {
  state.app = { ...state.app, ready: true };
  const root = await render(<Home />);
  await press(button(root, t('homeActions')));
  expect(button(root, t('reorderHabits'))).toBeUndefined();
  expect(button(root, t('expandAll'))).toBeUndefined();
  await press(button(root, t('addHabit')));
  expect(state.push).toHaveBeenCalledExactlyOnceWith('/habit');
  state.pending = '/habit';
  await act(async () => renderer.update(<Home />));
  expect(button(root, t('homeActions')).props.disabled).toBe(true);
  expect(button(root, t('homeActions')).props.accessibilityState).toMatchObject({ disabled: true, busy: true });
});

it('renders Home values for a fast historical swipe before scrolling ends and edits the visible date', async () => {
  const historical = addDays(state.today, -42),
    typed = { ...habit, type: 'number' as const };
  state.app = {
    ...state.app,
    ready: true,
    habits: [typed],
    entries: [
      {
        id: 'record',
        habitId: typed.id,
        value: 7,
        localDate: historical,
        occurredAt: '',
        timezone: 'UTC',
        createdAt: '',
        updatedAt: '',
      },
    ],
  };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 407 } } }),
  );
  const header = () =>
    root.find(
      node => node.type === ('ScrollView' as React.ElementType) && node.props.accessibilityHint === t('swipeHomeDates'),
    );
  await act(async () => header().props.onScroll({ nativeEvent: { contentOffset: { x: 42 * 50 } } }));
  const cell = root.find(
    node =>
      node.type === ('Pressable' as React.ElementType) && node.props.accessibilityLabel === `Reading, ${historical}, 7`,
  );
  expect(root.find(node => node.type === ('List' as React.ElementType)).props.removeClippedSubviews).toBe(false);
  expect(button(root, t('openInsights') + ' Reading')).toBeDefined();
  await press(cell);
  expect(root.findByType(CalendarEntryModal).props.editor.date).toBe(historical);
});

it('restores Home values at Today after a distant swipe without waiting for another native event', async () => {
  state.app = { ...state.app, ready: true };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 407 } } }),
  );
  const header = root.find(
    node => node.type === ('ScrollView' as React.ElementType) && node.props.accessibilityHint === t('swipeHomeDates'),
  );
  // The first event extends loaded history; the second lands far enough to unmount today.
  await act(async () => header.props.onScroll({ nativeEvent: { contentOffset: { x: 50 * 50 } } }));
  await act(async () => header.props.onScroll({ nativeEvent: { contentOffset: { x: 100 * 50 } } }));
  expect(
    root.findAll(
      node =>
        node.type === ('Pressable' as React.ElementType) &&
        node.props.accessibilityLabel?.startsWith(`Reading, ${state.today},`),
    ),
  ).toHaveLength(0);
  const today = root.find(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === t('today'))
        .length > 0,
  );
  await press(today);
  expect(
    root.findAll(
      node =>
        node.type === ('Pressable' as React.ElementType) &&
        node.props.accessibilityLabel === `Reading, ${state.today}, –`,
    ),
  ).toHaveLength(1);
});

it('keeps Home cells mounted during rapid accessible history steps', async () => {
  state.app = { ...state.app, ready: true };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 407 } } }),
  );
  const header = () =>
    root.find(
      node => node.type === ('ScrollView' as React.ElementType) && node.props.accessibilityHint === t('swipeHomeDates'),
    );
  await act(async () => {
    for (let i = 0; i < 10; i++) header().props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } });
  });
  for (let i = 50; i < 55; i++)
    expect(
      root.findAll(
        node =>
          node.type === ('Pressable' as React.ElementType) &&
          node.props.accessibilityLabel === `Reading, ${addDays(state.today, -i)}, –`,
      ),
    ).toHaveLength(1);
  await act(async () => header().props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
  expect(
    root.findAll(
      node =>
        node.type === ('Pressable' as React.ElementType) &&
        node.props.accessibilityLabel === `Reading, ${addDays(state.today, -45)}, –`,
    ),
  ).toHaveLength(1);
});

it('writes to the new local day when Home stays open at midnight', async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 8, 30, 23, 59, 59));
    state.today = '2026-09-30';
    state.app = { ...state.app, ready: true };
    const root = await render(<Home />);
    await act(async () =>
      root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 407 } } }),
    );
    state.today = '2026-10-01';
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    await press(
      root.find(
        node =>
          node.type === ('Pressable' as React.ElementType) &&
          node.props.accessibilityLabel === 'Reading, 2026-10-01, –',
      ),
    );
    expect(state.app.changeEntry).toHaveBeenCalledWith(habit.id, state.today, 1);
  } finally {
    vi.useRealTimers();
  }
});
