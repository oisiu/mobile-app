import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import Home from '../../app/(tabs)/index';
import React from 'react';
import { act } from 'react-test-renderer';
import { BackHandler } from 'react-native';
import { expect, it, vi } from 'vitest';
import { t } from '../../src/i18n';

async function setup() {
  const habits = [
    habit,
    { ...habit, id: 'books', name: 'Books', parentId: habit.id },
    { ...habit, id: 'fiction', name: 'Fiction', parentId: 'books' },
    { ...habit, id: 'run', name: 'Run', sortOrder: 1 },
    { ...habit, id: 'secret', name: 'Private', isHidden: true },
    { ...habit, id: 'child', name: 'Secret child', parentId: 'secret' },
  ];
  state.app = { ...state.app, ready: true, habits };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 407 } } }),
  );
  const menu = () => press(button(root, t('homeActions')));
  const handles = () => root.findAllByType('DragHandle' as React.ElementType);
  const label = (name: string) => button(root, t('openInsights') + ' ' + name);
  return { root, menu, handles, label };
}

it('opens the Home menu without a fade and dismisses it on Back', async () => {
  const { root, menu } = await setup();
  await menu();
  const modal = root.findByType('Modal' as React.ElementType);
  expect(modal.props.animationType).toBe('none');
  await act(async () => modal.props.onRequestClose());
  expect(button(root, t('homeActions')).props.accessibilityState.expanded).toBe(false);
  expect(state.push).not.toHaveBeenCalled();
});

it('expands every level from a partial tree and collapses all without revealing hidden branches', async () => {
  const { root, menu, label } = await setup();
  await press(button(root, 'Reading, ' + t('expand')));
  expect(label('Books')).toBeDefined();
  expect(label('Fiction')).toBeUndefined();
  await menu();
  await press(button(root, t('expandAll')));
  expect(label('Fiction')).toBeDefined();
  expect(label('Secret child')).toBeUndefined();
  await menu();
  await press(button(root, t('collapseAll')));
  expect(label('Books')).toBeUndefined();
  await press(button(root, 'Reading, ' + t('expand')));
  expect(label('Fiction')).toBeUndefined();
});

it('shows handles only for rows with siblings in reorder mode and restores normal taps with Done', async () => {
  const { root, menu, handles, label } = await setup();
  expect(handles()).toHaveLength(0);
  await menu();
  await press(button(root, t('expandAll')));
  await menu();
  await press(button(root, t('reorderHabits')));
  expect(handles().map(node => node.props.name)).toEqual(['Reading', 'Run']);
  expect(button(root, t('homeActions'))).toBeUndefined();
  await press(button(root, t('finishReorder')));
  expect(handles()).toHaveLength(0);
  await press(label('Books'));
  expect(state.push).toHaveBeenCalledWith('/insight/books');
});

it('prevents a long press from opening Insights on release and exits on Android Back', async () => {
  const { root, handles, label } = await setup();
  await act(async () => label('Reading').props.onLongPress());
  expect(handles()).toHaveLength(2);
  expect(button(root, 'Reading').props.onPress).toBeUndefined();
  expect(state.push).not.toHaveBeenCalled();
  const back = vi.mocked(BackHandler.addEventListener).mock.lastCall!;
  await act(async () => {
    expect(back[1]({ type: 'hardwareBackPress', timeStamp: 1 })).toBe(true);
  });
  expect(handles()).toHaveLength(0);
  await act(async () => label('Reading').props.onLongPress());
  state.app = { ...state.app, habits: [habit] };
  await act(async () => renderer.update(<Home />));
  expect(handles()).toHaveLength(0);
  expect(label('Reading').props.onLongPress).toBeUndefined();
  expect(button(root, t('homeActions'))).toBeDefined();
});

it('reveals reorderable children under a single root and steps within their parent', async () => {
  const { handles, menu, root } = await setup();
  const move = vi.fn();
  state.app = {
    ...state.app,
    repo: { move },
    refresh: vi.fn(),
    habits: [
      habit,
      { ...habit, id: 'books', name: 'Books', parentId: habit.id },
      { ...habit, id: 'papers', name: 'Papers', parentId: habit.id, sortOrder: 1 },
    ],
  };
  await act(async () => renderer.update(<Home />));
  await menu();
  await press(button(root, t('reorderHabits')));
  expect(handles().map(node => node.props.name)).toEqual(['Books', 'Papers']);
  await act(async () => handles()[1].props.onStep(-1));
  expect(move).toHaveBeenCalledExactlyOnceWith('papers', habit.id, 0);
});

it('limits date swipes to value cells and disables them during reordering', async () => {
  const { root, label } = await setup();
  const swipes = () => root.findAllByType('GestureDetector' as React.ElementType);
  expect(swipes()).toHaveLength(2);
  for (const swipe of swipes()) {
    expect(swipe.props.gesture).toMatchObject({ enabled: true, activeOffsetX: [-10, 10], failOffsetY: [-10, 10] });
    expect(swipe.findAllByType('Pressable' as React.ElementType).length).toBeGreaterThan(0);
    expect(swipe.findAllByType('TouchableOpacity' as React.ElementType)).toHaveLength(0);
  }
  await act(async () => label('Reading').props.onLongPress());
  expect(swipes().every(swipe => !swipe.props.gesture.enabled)).toBe(true);
});
