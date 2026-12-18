import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { habitAccentPalette } from '../../src/theme/habitColors';
import React from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { t } from '../../src/i18n';
import Calendar from '../../app/(tabs)/calendar';
import { CalendarDayBackground } from '../../src/features/CalendarDayBackground';

it('fills calendar days with translucent root sectors without emoji underlines', async () => {
  const second = { ...habit, id: 'second', name: 'Walking', color: 'purple' as const, sortOrder: 1 },
    zero = { ...habit, id: 'zero', name: 'Zero', sortOrder: 2 },
    child = { ...habit, id: 'child', parentId: habit.id };
  const record = (habitId: string, localDate: string, value = 1) => ({
    id: habitId + localDate,
    habitId,
    localDate,
    value,
    occurredAt: localDate,
    timezone: 'UTC',
    createdAt: localDate,
    updatedAt: localDate,
  });
  state.app = {
    ...state.app,
    habits: [{ ...habit, color: 'green' }, second, zero, child],
    entries: [
      record('second', '2026-09-08'),
      record('child', '2026-09-08'),
      record('habit', '2026-09-08'),
      record('zero', '2026-09-08', 0),
      record('second', '2026-09-07'),
    ],
  };
  const root = await render(<Calendar />);
  await act(async () => {
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } });
  });
  const cells = root.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel?.startsWith(t('editDay')),
  );
  const day = (date: string) => cells.find(node => node.props.accessibilityLabel.includes(date))!;
  expect(day('2026-09-08').findByType(CalendarDayBackground).props.colors).toEqual([
    habitAccentPalette.green,
    habitAccentPalette.purple,
  ]);
  expect(day('2026-09-08').props.accessibilityLabel).toContain('Reading, Walking');
  expect(day('2026-09-08').props.accessibilityLabel).not.toContain('Zero');
  expect(day('2026-09-07').findByType(CalendarDayBackground).props.colors).toEqual([habitAccentPalette.purple]);
  expect(day('2026-09-06').findByType(CalendarDayBackground).props.colors).toEqual([]);
  const background = day('2026-09-08').findByType(CalendarDayBackground);
  expect(background.findByType('View' as React.ElementType).props.style[1].opacity).toBe(0.3);
  expect(background.findAllByType('Path' as React.ElementType).map(node => node.props.fill)).toEqual([
    habitAccentPalette.green,
    habitAccentPalette.purple,
  ]);
  expect(background.findAllByType('Pattern' as React.ElementType)).toHaveLength(0);
  expect(
    day('2026-09-08').findAll(
      node => node.type === ('View' as React.ElementType) && node.props.style?.borderBottomWidth,
    ),
  ).toHaveLength(0);
});

it('keeps calendar cells free of habit icons with every active root color and expands day branches only through arrows', async () => {
  const roots = [
    habit,
    ...Array.from({ length: 3 }, (_, index) => ({
      ...habit,
      id: 'root-' + index,
      name: 'Root ' + index,
      sortOrder: index + 1,
      color: ['blue', 'pink', 'orange'][index] as Habit['color'],
    })),
  ];
  const child = { ...habit, id: 'child', parentId: habit.id, name: 'Child' },
    grandchild = { ...habit, id: 'grandchild', parentId: 'child', name: 'Grandchild' };
  const record = (habitId: string, value = 1) => ({
    id: habitId,
    habitId,
    localDate: state.today,
    value,
    occurredAt: state.today,
    timezone: 'UTC',
    createdAt: state.today,
    updatedAt: state.today,
  });
  state.app = {
    ...state.app,
    habits: [...roots, child, grandchild],
    entries: [record(grandchild.id), ...roots.slice(1).map(item => record(item.id))],
  };
  const root = await render(<Calendar />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  const cell = () =>
    root.findAll(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityLabel?.startsWith(t('editDay') + ' ' + state.today),
    )[0];
  expect(
    cell()
      .findAllByType('Text' as React.ElementType)
      .map(node => node.props.children),
  ).toEqual([8]);
  expect(cell().findByType(CalendarDayBackground).props.colors).toHaveLength(4);
  expect(cell().props.accessibilityLabel).toContain('Root 2');
  await press(cell());
  const list = () => root.findAll(node => node.props.data?.[0]?.habit)[0];
  const ids = () => list().props.data.map((item: { habit: Habit }) => item.habit.id);
  expect(ids()).toEqual(roots.map(item => item.id));
  expect(
    list().findAll(
      node =>
        node.type === ('Pressable' as React.ElementType) && node.props.accessibilityLabel === t('expand') + ' Reading',
    ),
  ).toHaveLength(0);
  await press(button(root, t('expand') + ' Reading'));
  expect(ids()).toContain('child');
  expect(ids()).not.toContain('grandchild');
  await press(button(root, t('expand') + ' Child'));
  expect(ids()).toContain('grandchild');
  await press(button(root, t('collapse') + ' Reading'));
  expect(ids()).toEqual(roots.map(item => item.id));
  await press(button(root, t('expand') + ' Reading'));
  expect(ids()).toContain('grandchild');
  await act(async () =>
    root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0].props.onRequestClose(),
  );
  await press(cell());
  expect(ids()).toEqual(roots.map(item => item.id));
});

it('shows real Calendar dates before activity is ready and enables editing after fills arrive', async () => {
  state.chartReady = false;
  const record = {
    id: 'record',
    habitId: habit.id,
    localDate: state.today,
    value: 1,
    occurredAt: state.today,
    timezone: 'UTC',
    createdAt: state.today,
    updatedAt: state.today,
  };
  state.app = { ...state.app, entries: [record] };
  let revealCalendar = () => {};
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
    revealCalendar = callback;
    return 1;
  });
  const root = await render(<InsightDetailScreen />);
  const cell = root.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel === `Reading, ${state.today}`,
  )[0];
  expect(cell).toBeDefined();
  expect(cell.props.disabled).toBe(true);
  expect(cell.findAllByType(CalendarDayBackground)).toHaveLength(0);
  await press(cell);
  expect(root.findAllByType('Modal' as React.ElementType).filter(node => node.props.visible)).toHaveLength(0);
  state.chartReady = true;
  await act(async () => renderer.update(<InsightDetailScreen />));
  await act(async () => revealCalendar());
  expect(cell.props.disabled).toBe(false);
  expect(cell.props.accessibilityLabel).toContain(t('active'));
  expect(cell.findByType(CalendarDayBackground).props.colors).toEqual([light.accent]);
  await press(cell);
  expect(root.findAllByType('Modal' as React.ElementType).some(node => node.props.visible)).toBe(true);
});

it('fades Calendar activity fills with native opacity while date boxes remain mounted', async () => {
  state.chartReady = false;
  vi.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const timing = vi.spyOn(Animated, 'timing');
  let revealCalendar = () => {};
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
    revealCalendar = callback;
    return 1;
  });
  const root = await render(<InsightDetailScreen />);
  const cell = root.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel === `Reading, ${state.today}`,
  )[0];
  state.chartReady = true;
  await act(async () => renderer.update(<InsightDetailScreen />));
  await act(async () => revealCalendar());
  expect(cell.props.disabled).toBe(false);
  expect(timing).toHaveBeenCalledWith(expect.anything(), { toValue: 1, duration: 400, useNativeDriver: true });
});
