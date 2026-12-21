import type { DraftNode } from '../src/features/habitEditor/draftTree';
import { renderer, render, button } from './editorControlsHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { AddChildButton, ChildRowActions } from '../src/features/habitEditor/ChildActions';
import { DraftRow } from '../src/features/habitEditor/DraftRow';
import { HabitColorPicker } from '../src/features/HabitColorPicker';
import { CalendarThresholdInput } from '../src/features/CalendarThresholdInput';
import { light } from '../src/theme';
import { t } from '../src/i18n';

it('disables reorder boundaries, hides reordering for one child, and names unnamed drafts', async () => {
  const move = vi.fn(),
    add = vi.fn(),
    remove = vi.fn();
  const actions = (name: string, siblingIndex: number, siblingCount: number) => (
    <ChildRowActions
      name={name}
      siblingIndex={siblingIndex}
      siblingCount={siblingCount}
      onAdd={add}
      onReorder={move}
      onRemove={remove}
      c={light}
    />
  );
  await render(actions(' ', 0, 2));
  await act(async () => button(t('moveUp') + ' ' + t('newCategory')).props.onPress());
  expect(move).not.toHaveBeenCalled();
  await act(async () => button(t('moveDown') + ' ' + t('newCategory')).props.onPress());
  expect(move).toHaveBeenCalledWith(1);
  await act(async () => renderer.update(actions('Last', 1, 2)));
  await act(async () => button(t('moveDown') + ' Last').props.onPress());
  expect(move).toHaveBeenCalledTimes(1);
  await act(async () => button(t('moveUp') + ' Last').props.onPress());
  expect(move).toHaveBeenCalledWith(-1);
  await act(async () => renderer.update(actions('Only', 0, 1)));
  // An only child keeps its add and delete actions but has nothing to reorder against.
  const labels = renderer.root
    .findAllByType('Button' as React.ElementType)
    .map(node => node.props.accessibilityLabel as string);
  expect(labels).toEqual([`${t('addLevel')} Only`, `${t('delete')} Only`]);
});

it('keeps every row action on one line and routes add, reorder and delete', async () => {
  const move = vi.fn(),
    add = vi.fn(),
    remove = vi.fn();
  await render(
    <ChildRowActions
      name="Gym"
      siblingIndex={0}
      siblingCount={3}
      onAdd={add}
      onReorder={move}
      onRemove={remove}
      c={light}
    />,
  );
  const row = renderer.root.findAllByType('View' as React.ElementType)[0];
  expect(row.props.style.flexDirection).toBe('row');
  expect(row.findAllByType('Button' as React.ElementType)).toHaveLength(4);
  expect(row.findAllByType('Text' as React.ElementType)).toHaveLength(0);
  await act(async () => button(`${t('addLevel')} Gym`).props.onPress());
  await act(async () => button(`${t('delete')} Gym`).props.onPress());
  expect(add).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledOnce();
  expect(move).not.toHaveBeenCalled();
});

it('labels the add button for the habit itself and for a named or unnamed sub-habit', async () => {
  const add = vi.fn();
  await render(<AddChildButton onAdd={add} c={light} />);
  await act(async () => button(t('addChild')).props.onPress());
  await act(async () => renderer.update(<AddChildButton onAdd={add} c={light} parentName="Gym" />));
  await act(async () => button(`${t('addLevel')} Gym`).props.onPress());
  await act(async () => renderer.update(<AddChildButton onAdd={add} c={light} parentName="  " />));
  await act(async () => button(`${t('addLevel')} ${t('newCategory')}`).props.onPress());
  expect(add).toHaveBeenCalledTimes(3);
});

it('caps cumulative nested indentation and forwards row edits to the correct child', async () => {
  const node = (key: string, children: DraftNode[] = []): DraftNode => ({
    key,
    name: key,
    emoji: '✨',
    color: null,
    calendarThreshold: null,
    children,
  });
  let tree = node('deep');
  for (let i = 7; i >= 0; i--) tree = node('level' + i, [tree]);
  const change = vi.fn(),
    add = vi.fn(),
    remove = vi.fn();
  await render(
    <DraftRow
      node={tree}
      ancestors="Root"
      collapsed={new Set()}
      onToggle={vi.fn()}
      depth={0}
      siblingIndex={0}
      siblingCount={1}
      type="number"
      c={light}
      onChange={change}
      onAdd={add}
      onRemove={remove}
      onReorder={vi.fn()}
    />,
  );
  const rows = renderer.root.findAllByType(DraftRow),
    margins = rows.map(row => row.findAllByType('View' as React.ElementType)[0].props.style.marginLeft);
  expect(margins).toEqual([0, 14, 14, 14, 14, 0, 0, 0, 0]);
  expect(margins.reduce((sum, value) => sum + value, 0)).toBe(56);
  const deep = rows.at(-1)!;
  await act(async () => deep.findByType(HabitColorPicker).props.onChange('wine'));
  expect(change).toHaveBeenLastCalledWith('deep', { color: 'wine' });
  await act(async () => deep.findByType(CalendarThresholdInput).props.onChange(2));
  expect(change).toHaveBeenLastCalledWith('deep', { calendarThreshold: 2 });
  const inputs = deep.findAllByType('Input' as React.ElementType);
  await act(async () => inputs[0].props.onChangeText('🌱'));
  expect(change).toHaveBeenLastCalledWith('deep', { emoji: '🌱' });
  await act(async () => inputs[1].props.onChangeText('Renamed'));
  expect(change).toHaveBeenLastCalledWith('deep', { name: 'Renamed' });
  const addButton = deep.find(
    node => (node.type as unknown) === 'Button' && node.props.accessibilityLabel === `${t('addLevel')} deep`,
  );
  const event = { currentTarget: {} };
  await act(async () => addButton.props.onPress(event));
  expect(add).toHaveBeenCalledWith(
    event,
    expect.objectContaining({ key: 'deep' }),
    expect.stringContaining('Root / level0 / level1'),
  );
  await act(async () => button(t('delete') + ' deep').props.onPress());
  expect(remove).toHaveBeenCalledWith(expect.objectContaining({ key: 'deep' }));
});
