import { day, state, habit, render, press, button } from '../support/screenHarness';
import { CalendarTimeline } from '../../src/features/insights/CalendarWeekTimeline';
import { CalendarEntryModal } from '../../src/features/insights/CalendarEntryModal';
import { habitAccentPalette } from '../../src/theme/habitColors';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { light } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { t } from '../../src/i18n';
import { CalendarDayBackground } from '../../src/features/CalendarDayBackground';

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
