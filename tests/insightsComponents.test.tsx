import { mocks, root, child, record, renderer, render, native, button } from './insightsComponentsHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { ChartHeader } from '../src/features/insights/ChartSection';
import { FilterModal } from '../src/features/insights/HabitFilter';
import { TimeGroupingMenu } from '../src/features/insights/TimeGroupingMenu';
import { Frequency, Streaks } from '../src/features/insights/DetailStatistics';
import { t } from '../src/i18n';
import { light } from '../src/theme';

it.each([true, false])('anchors the chart filter using native measurement when available (%s)', async measured => {
  const filter = vi.fn();
  await render(<ChartHeader chart="history" label="Root selection" onFilter={filter} c={light} />, measured);
  const trigger = renderer.root.find(node => (node.type as unknown) === 'Button' && !node.props.accessibilityLabel);
  await act(async () => trigger.props.onPress());
  expect(filter).toHaveBeenCalledWith(...(measured ? [{ x: 11, y: 22, width: 100, height: 40 }] : []));
});

it.each([true, false])('selects a grouping and dismisses its anchored popover (measurement: %s)', async measured => {
  const choose = vi.fn();
  await render(<TimeGroupingMenu scale="day" label="Grouping" onChoose={choose} c={light} pill={measured} />, measured);
  expect(button('Grouping').findAllByType('Icon' as React.ElementType)[0].props).toMatchObject({
    name: 'calendar-outline',
    accessible: false,
  });
  expect(
    button('Grouping')
      .findAllByType('Text' as React.ElementType)
      .map(node => node.props.children),
  ).toEqual([t('day')]);
  await act(async () => button('Grouping').props.onPress());
  expect(button('Grouping').props.accessibilityState.expanded).toBe(true);
  if (measured) expect(native('Popover').props.anchor).toEqual({ x: 11, y: 22, width: 100, height: 40 });
  expect(button(t('day')).props.accessibilityState.selected).toBe(true);
  await act(async () => button(t('quarter')).props.onPress());
  expect(choose).toHaveBeenCalledWith('quarter');
  expect(renderer.root.findAllByType('Popover' as React.ElementType)).toHaveLength(0);
  await act(async () => button('Grouping').props.onPress());
  await act(async () => native('Popover').props.onClose());
  expect(button('Grouping').props.accessibilityState.expanded).toBe(false);
});

it.each(['score', 'history', 'calendar', 'streaks', 'frequency'] as const)(
  'dispatches %s selection to the matching multi or single control',
  async filter => {
    const toggle = vi.fn(),
      single = vi.fn(),
      close = vi.fn();
    await render(
      <FilterModal
        anchor={null}
        filter={filter}
        setFilter={close}
        candidates={[root, child]}
        scoreIds={new Set(['root'])}
        historyIds={new Set(['root'])}
        calendarIds={new Set(['root'])}
        currentSingle="root"
        toggleMulti={toggle}
        setSingle={single}
        c={light}
      />,
    );
    const buttons = renderer.root.findAllByType('Button' as React.ElementType),
      multi = ['score', 'history', 'calendar'].includes(filter);
    expect(buttons[0].props.accessibilityRole).toBe(multi ? 'checkbox' : 'radio');
    expect(buttons[0].props.accessibilityState.checked).toBe(true);
    expect(buttons[1].props.accessibilityState.checked).toBe(false);
    await act(async () => buttons[1].props.onPress());
    expect(multi ? toggle : single).toHaveBeenCalledWith('child');
    expect(multi ? single : toggle).not.toHaveBeenCalled();
    await act(async () => native('Popover').props.onClose());
    expect(close).toHaveBeenCalledWith(null);
  },
);

it('renders Frequency history only for the selected branch and excludes future months', async () => {
  const other = { ...root, id: 'other' },
    entries = [
      record('child', 1, '2012-09-04'),
      record('child', 2),
      record('other', 1, '2000-01-01'),
      record('child', 1, '2027-01-01'),
    ];
  await render(
    <Frequency
      habit={root}
      habits={[root, child, other]}
      entries={entries}
      today="2026-09-08"
      color={light.accent}
      onFilter={vi.fn()}
      c={light}
    />,
  );
  const labels = renderer.root.findAll(node => (node.type as unknown) === 'Text').map(node => node.props.children);
  expect(labels[2]).toBe('Sep 12');
  expect(labels).toContain('Sep');
  const cells = renderer.root.findAll(node => (node.type as unknown) === 'View' && node.props.accessibilityLabel);
  expect(cells).toHaveLength(169 * 7);
  expect(cells.some(node => /^September 2026, .*: 1 \/ /.test(node.props.accessibilityLabel))).toBe(true);
  expect(mocks.scrollToEnd).toHaveBeenCalledWith({ animated: false });
  await act(async () => {
    native('ScrollView').props.onLayout();
    native('ScrollView').props.onContentSizeChange();
  });
  expect(mocks.scrollToEnd).toHaveBeenCalledTimes(3);
});

it('shows no streak for zero, unrelated, or future activity', async () => {
  const other = { ...root, id: 'other' };
  await render(
    <Streaks
      habit={root}
      habits={[root, child, other]}
      entries={[record('child', 0), record('other', 1), record('child', 1, '2026-09-09')]}
      today="2026-09-08"
      color={light.accent}
      onFilter={vi.fn()}
      c={light}
    />,
  );
  expect(
    renderer.root.findAll(node => (node.type as unknown) === 'Text' && node.props.children === t('noStreaks')),
  ).toHaveLength(1);
});
