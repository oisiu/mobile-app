import {
  mocks,
  habit,
  find,
  renderer,
  render,
  button,
  trigger,
  showMenu,
  open,
  isOpen,
  options,
  option,
  texts,
} from './habitActionsHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { HabitActionsMenu } from '../src/features/HabitActionsMenu';
import { formatMoveSummary, t } from '../src/i18n';

it.each(['Gym', 'Sport general', 'Old'])('offers Move only for eligible habits in the menu for %s', async id => {
  await render(id);
  expect(trigger().props.accessibilityLabel).toBe(t('habitActions', { name: id }));
  await showMenu();
  expect(texts()).toContain(t('edit'));
  expect(texts().includes(t('moveHabitAction'))).toBe(id === 'Gym');
  await act(async () => renderer.root.findByType('Popover' as React.ElementType).props.onClose());
  expect(trigger().props.accessibilityState.expanded).toBe(false);
});

it('lists the top level and compatible habits, and stays disabled until one is chosen', async () => {
  await render('Gym');
  expect(isOpen()).toBe(false);
  await open();
  expect(options().map(node => node.props.accessibilityLabel)).toEqual([t('topLevel'), 'Health']);
  expect(button(t('moveConfirm')).props.disabled).toBe(true);
  expect(renderer.root.findAllByType('TextInput' as React.ElementType)).toHaveLength(0);
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.move).not.toHaveBeenCalled();
});

it('previews the new path and what moves with the habit before confirming', async () => {
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  expect(option('Health').props.accessibilityState.selected).toBe(true);
  expect(texts()).toContain('Sport / Gym → Health / Gym');
  expect(texts()).toContain(formatMoveSummary({ habits: 1, records: 2 }));
  await act(async () => option(t('topLevel')).props.onPress());
  expect(texts()).toContain('Sport / Gym → Gym');
});

it('moves under the chosen habit after its other sub-habits, refreshes and confirms', async () => {
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.move).toHaveBeenCalledExactlyOnceWith('Gym', 'Health', Number.MAX_SAFE_INTEGER);
  expect(mocks.refresh).toHaveBeenCalledOnce();
  expect(mocks.dismissTo).not.toHaveBeenCalled();
  expect(mocks.showSuccess).toHaveBeenCalledWith(
    t('habitMoved', { name: 'Gym', destination: 'Health' }),
    expect.any(Function),
  );
  expect(isOpen()).toBe(false);
});

it('moves a sub-habit back to the top level', async () => {
  await render('Legs');
  await open();
  await act(async () => option(t('topLevel')).props.onPress());
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.move).toHaveBeenCalledExactlyOnceWith('Legs', null, Number.MAX_SAFE_INTEGER);
  expect(mocks.showSuccess).toHaveBeenCalledWith(
    t('habitMoved', { name: 'Legs', destination: t('topLevel') }),
    expect.any(Function),
  );
});

it('does not offer the top level to a habit that is already there', async () => {
  await render('Health');
  await open();
  expect(options().map(node => node.props.accessibilityLabel)).toEqual(['Sport', 'Sport / Gym', 'Sport / Gym / Legs']);
});

it('explains when there is nowhere to move a habit', async () => {
  await render('Reading');
  await open();
  expect(options()).toHaveLength(0);
  expect(texts()).toContain(t('noMoveDestinations'));
});

it('discards the selection when canceled', async () => {
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  await act(async () => button(t('cancel')).props.onPress());
  expect(isOpen()).toBe(false);
  expect(mocks.move).not.toHaveBeenCalled();
  await open();
  expect(options().every(node => !node.props.accessibilityState.selected)).toBe(true);
});

it('adds search for long lists and matches against the full path', async () => {
  mocks.habits = [
    habit('Target'),
    habit('Group', null, { sortOrder: 1 }),
    ...Array.from({ length: 8 }, (_, index) => habit(`Item ${index}`, 'Group', { sortOrder: index })),
  ];
  await render('Target');
  await open();
  const search = renderer.root.findByType('TextInput' as React.ElementType);
  expect(options()).toHaveLength(9);
  expect(renderer.root.findByType('Popover' as React.ElementType).props.bottomSheet).toBe(true);
  await act(async () => search.props.onChangeText('group / item 3'));
  expect(options().map(node => node.props.accessibilityLabel)).toEqual(['Group / Item 3']);
  await act(async () => search.props.onChangeText('nothing'));
  expect(options()).toHaveLength(0);
  expect(texts()).toContain(t('noMatchingHabits'));
});

it('labels hidden parents and descendants and leaves detail after moving into a hidden branch', async () => {
  mocks.habits.push(habit('Hidden', null, { isHidden: true }), habit('Nested', 'Hidden'));
  await render('Gym');
  await open();
  expect(option(t('hiddenHabitLabel', { name: 'Hidden' }))).toBeDefined();
  expect(texts()).toContain(t('hiddenHabitLabel', { name: 'Nested' }));
  await act(async () => option(t('hiddenHabitLabel', { name: 'Hidden / Nested' })).props.onPress());
  expect(texts()).toContain(t('moveHiddenWarning'));
  expect(mocks.dismissTo).not.toHaveBeenCalled();
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.move).toHaveBeenCalledExactlyOnceWith('Gym', 'Nested', Number.MAX_SAFE_INTEGER);
  expect(mocks.dismissTo).toHaveBeenCalledExactlyOnceWith('/(tabs)');
  expect(isOpen()).toBe(false);
});

it('shows only ancestor names as breadcrumbs and keeps full accessible paths', async () => {
  await render('Reading');
  await open();
  expect(texts()).not.toContain('Reading');
  await act(async () => button(t('cancel')).props.onPress());
  await act(async () =>
    renderer.update(
      <HabitActionsMenu habit={find('Legs')} editing={false} navigationPending={false} onEdit={vi.fn()} />,
    ),
  );
  await open();
  expect(texts()).toContain('Sport / Gym');
  expect(option('Sport / Gym')).toBeUndefined();
});

it('keeps imported habit IDs distinct from the top-level action', async () => {
  mocks.habits.push(habit('__top_level__', null, { name: 'Training' }));
  await render('Gym');
  await open();
  await act(async () => option('Training').props.onPress());
  expect(option(t('topLevel')).props.accessibilityState.selected).toBe(false);
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.move).toHaveBeenCalledExactlyOnceWith('Gym', '__top_level__', Number.MAX_SAFE_INTEGER);
});

it('blocks confirmation when a selected destination disappears before saving', async () => {
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  mocks.habits = mocks.habits.filter(item => item.id !== 'Health');
  await act(async () =>
    renderer.update(
      <HabitActionsMenu habit={find('Gym')} editing={false} navigationPending={false} onEdit={vi.fn()} />,
    ),
  );
  expect(button(t('moveConfirm')).props.disabled).toBe(true);
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.move).not.toHaveBeenCalled();
});
