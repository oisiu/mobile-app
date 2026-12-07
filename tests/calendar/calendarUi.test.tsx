import { day, state, habit, renderer, render, press, button } from '../support/screenHarness';
import { CalendarDialog } from '../../src/features/insights/CalendarDialog';
import { CalendarTimeline } from '../../src/features/insights/CalendarWeekTimeline';
import { CalendarEntryModal } from '../../src/features/insights/CalendarEntryModal';
import { habitAccentPalette } from '../../src/theme/habitColors';
import React from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
import { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light } from '../../src/theme';
import { aggregate } from '../../src/domain/aggregation';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { habitStrength } from '../../src/domain/habitStrength';
import { t } from '../../src/i18n';
import Calendar from '../../app/(tabs)/calendar';
import { CalendarDayBackground } from '../../src/features/CalendarDayBackground';

const openCalendar = async () => {
  await render(<InsightDetailScreen />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
  const compact = renderer.root.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel?.startsWith('Reading, 2026-09-08:'),
  )[0];
  await press(compact);
  const modal = renderer.root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
  await act(async () => {
    modal.props.onShow();
  });
  return modal;
};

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

describe('Calendar dialog interactions', () => {
  it('isolates pending state from Score, shows feedback, and rejects duplicate taps and dismissal', async () => {
    let finish!: () => void;
    const save = vi.fn(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );
    state.app.changeEntry = save;
    const modal = await openCalendar(),
      cell = day(modal),
      close = button(modal, t('close'));
    const scoreCalls = vi.mocked(habitStrength).mock.calls.length,
      activityCalls = vi.mocked(aggregate).mock.calls.length;
    await act(async () => {
      cell.props.onPress();
      cell.props.onPress();
    });
    expect(save).toHaveBeenCalledExactlyOnceWith('habit', '2026-09-08', 1);
    expect(day(modal).props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(day(modal).findAllByType('ActivityIndicator' as React.ElementType)).toHaveLength(1);
    await press(close);
    await act(async () => modal.props.onRequestClose());
    expect(
      renderer.root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible),
    ).toHaveLength(1);
    expect(vi.mocked(habitStrength).mock.calls.length).toBe(scoreCalls);
    expect(vi.mocked(aggregate).mock.calls.length).toBe(activityCalls);
    await act(async () => finish());
    expect(day(modal).props.disabled).toBe(false);
    expect(day(modal).findAllByType('ActivityIndicator' as React.ElementType)).toHaveLength(0);
  });
  it('releases the pending guard after a failed write and allows retry', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
    state.app.changeEntry = save;
    const modal = await openCalendar();
    await press(day(modal));
    expect(state.alert).toHaveBeenCalledWith(t('couldNotSave'), 'disk full');
    expect(day(modal).props.disabled).toBe(false);
    await press(day(modal));
    expect(save).toHaveBeenCalledTimes(2);
  });
  it.each(['number', 'duration'] as const)(
    'opens a %s draft without recalculating Score and preserves failed drafts',
    async type => {
      state.app.habits = [{ ...habit, type }];
      state.app.changeEntry = vi.fn().mockRejectedValue(new Error('disk full'));
      const modal = await openCalendar(),
        scoreCalls = vi.mocked(habitStrength).mock.calls.length;
      await press(day(modal));
      const input = renderer.root.findByType('TextInput' as React.ElementType);
      await act(async () => input.props.onChangeText('2'));
      expect(vi.mocked(habitStrength).mock.calls.length).toBe(scoreCalls);
      const save = renderer.root.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === t('save'))
            .length > 0,
      )[0];
      await press(save);
      expect(state.app.changeEntry).toHaveBeenCalledWith('habit', '2026-09-08', type === 'duration' ? 120 : 2);
      expect(renderer.root.findByType('TextInput' as React.ElementType).props.value).toBe('2');
      await act(async () => modal.props.onRequestClose());
      expect(renderer.root.findAllByType('TextInput' as React.ElementType)).toHaveLength(0);
      expect(
        renderer.root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible),
      ).toHaveLength(1);
    },
  );
  it('blocks future dates and reflects committed activity', async () => {
    const modal = await openCalendar();
    expect(day(modal, '2026-09-09').props.disabled).toBe(true);
    await press(day(modal, '2026-09-09'));
    expect(state.app.changeEntry).not.toHaveBeenCalled();
    state.app = { ...state.app, entries: [{ id: 'entry', habitId: 'habit', value: 1, localDate: '2026-09-08' }] };
    await act(async () => renderer.update(<InsightDetailScreen />));
    expect(day(modal).props.accessibilityLabel).toContain(t('active'));
    await press(day(modal));
    expect(state.app.changeEntry).toHaveBeenCalledWith('habit', '2026-09-08', null);
  });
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

it.each(['boolean', 'number'] as const)(
  'combines Calendar selections, prioritizes child colors, and edits only the chosen %s habit',
  async type => {
    const parent = { ...habit, type, color: 'green' as const },
      child = { ...parent, id: 'child', parentId: habit.id, name: 'Child', color: 'blue' as const },
      sibling = { ...child, id: 'sibling', name: 'Sibling', color: 'purple' as const, sortOrder: 1 },
      general = { ...parent, id: 'general', parentId: habit.id, isGeneral: true };
    const record = (habitId: string) => ({
      id: habitId,
      habitId,
      value: 1,
      localDate: state.today,
      occurredAt: state.today,
      timezone: 'UTC',
      createdAt: '',
      updatedAt: '',
    });
    state.app = {
      ...state.app,
      habits: [parent, general, child, sibling],
      entries: [record(child.id), record(sibling.id), record(general.id)],
    };
    const root = await render(<InsightDetailScreen />);
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
    });
    const cell = () =>
      root.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.props.accessibilityHint === t('openCalendarDay') &&
          node.props.accessibilityLabel?.includes(state.today + ':'),
      )[0];
    expect(cell().findByType(CalendarDayBackground).props.colors).toEqual([
      habitAccentPalette.blue,
      habitAccentPalette.purple,
    ]);
    const header = root.find(
      node => typeof node.type === 'function' && node.type.name === 'ChartHeader' && node.props.chart === 'calendar',
    );
    await act(async () => header.props.onFilter());
    const filter = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
    const choice = (name: string) =>
      filter.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.props.accessibilityRole === 'checkbox' &&
          node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === name).length >
            0,
      )[0];
    await press(choice(child.name));
    expect(choice(child.name).props.accessibilityState.checked).toBe(true);
    expect(filter.props.visible).toBe(true);
    expect(root.findByType(StrengthChart).props.selected).toHaveLength(1);
    await act(async () => filter.props.onRequestClose());
    expect(cell().findByType(CalendarDayBackground).props.colors).toEqual([
      habitAccentPalette.blue,
      habitAccentPalette.purple,
    ]);
    await press(cell());
    const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
    await act(async () => modal.props.onShow());
    const target = modal.find(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityRole === 'radio' &&
        node.props.accessibilityLabel === child.name,
    );
    await press(target);
    expect(state.app.changeEntry).not.toHaveBeenCalled();
    const dayCell = () =>
      modal.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.props.accessibilityLabel?.includes(state.today + ':'),
      )[0];
    expect(dayCell().findByType(CalendarDayBackground).props.colors).toEqual([
      habitAccentPalette.blue,
      habitAccentPalette.purple,
    ]);
    await press(dayCell());
    if (type === 'number') {
      const editor = root.findByType(CalendarEntryModal);
      expect(editor.props.habit.id).toBe(child.id);
      await act(async () => editor.props.setEditor((current: { value: string }) => ({ ...current, value: '3' })));
      await act(async () => editor.props.onSave());
    }
    expect(state.app.changeEntry).toHaveBeenCalledExactlyOnceWith(child.id, state.today, type === 'number' ? 3 : null);
  },
);

it.each(['number', 'duration'] as const)(
  'uses fixed soft calendar colors below the original %s threshold in both modes',
  async type => {
    const typed = { ...habit, type, calendarThreshold: 120 };
    state.app = {
      ...state.app,
      habits: [typed],
      entries: [
        {
          id: 'record',
          habitId: habit.id,
          localDate: state.today,
          value: 60,
          occurredAt: state.today,
          timezone: 'UTC',
          createdAt: state.today,
          updatedAt: state.today,
        },
      ],
    };
    const root = await render(<InsightDetailScreen />);
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
    });
    const cell = () =>
      root.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.props.accessibilityHint === t('openCalendarDay') &&
          node.props.accessibilityLabel?.startsWith('Reading, ' + state.today + ':'),
      )[0];
    const fill = cell().findByType(CalendarDayBackground).props.colors[0];
    expect(fill.endsWith('4D')).toBe(true);
    expect(cell().props.accessibilityLabel).toContain(t('calendarBelowThreshold'));
    await press(button(root, t('activity')));
    expect(cell().findByType(CalendarDayBackground).props.colors[0]).toBe(fill);
    await press(cell());
    const modal = root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
    await act(async () => modal.props.onShow());
    expect(day(modal).findByType(CalendarDayBackground).props.colors[0]).toBe(fill);
    expect(state.app.changeEntry).not.toHaveBeenCalled();
  },
);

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

it.each(['future', 'saving', 'archived'] as const)(
  'blocks enlarged Calendar edits when %s, including stale press callbacks',
  async reason => {
    const selectedHabit = reason === 'archived' ? { ...habit, archivedAt: '2026-09-01' } : habit;
    const onSelectDate = vi.fn();
    const root = await render(
      <CalendarTimeline
        habit={selectedHabit}
        habits={[selectedHabit]}
        entries={[]}
        today={state.today}
        color={light.accent}
        c={light}
        initialDate={state.today}
        cellSize={44}
        saving={reason === 'saving'}
        onSelectDate={onSelectDate}
      />,
    );
    const date = reason === 'future' ? '2026-09-09' : state.today;
    const cell = root.findAll(
      node =>
        node.type === ('TouchableOpacity' as React.ElementType) &&
        node.props.accessibilityLabel?.startsWith(`Reading, ${date}:`),
    )[0];
    expect(cell.props.disabled).toBe(true);
    expect(cell.props.accessibilityState.disabled).toBe(true);
    await press(cell);
    expect(onSelectDate).not.toHaveBeenCalled();
  },
);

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
