import { mocks, renderer, HabitEditor, input, button, category, mount } from './editorHarness';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { t } from '../../src/i18n';
import { Habit } from '../../src/domain/types';

it('reorders child subtrees in the draft, restores clean state on undo, and saves nested sibling positions', async () => {
  const root: Habit = {
    id: 'root',
    parentId: null,
    name: 'Root',
    emoji: '✨',
    type: 'boolean',
    sortOrder: 0,
    isGeneral: false,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
  };
  mocks.id = 'root';
  mocks.habits = [
    root,
    { ...root, id: 'first', name: 'First', parentId: 'root' },
    { ...root, id: 'second', name: 'Second', parentId: 'root', sortOrder: 1 },
    { ...root, id: 'deep', name: 'Deep', parentId: 'first' },
    { ...root, id: 'other', name: 'Other', parentId: 'first', sortOrder: 1 },
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  const names = () =>
    renderer.root
      .findAll(node => (node.type as unknown) === 'TextInput' && node.props.accessibilityLabel === t('habitName'))
      .map(node => node.props.value);
  expect(button(t('moveUp') + ' First').props.disabled).toBe(true);
  expect(button(t('moveDown') + ' Second').props.disabled).toBe(true);
  await act(async () => button(t('moveDown') + ' First').props.onPress());
  expect(names()).toEqual(['Root', 'Second', 'First', 'Deep', 'Other']);
  expect(mocks.editTree).not.toHaveBeenCalled();
  expect(mocks.guard).toHaveBeenLastCalledWith(true);
  await act(async () => button(t('moveUp') + ' First').props.onPress());
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  await act(async () => button(t('moveUp') + ' Other').props.onPress());
  await act(async () => button(t('moveUp') + ' Second').props.onPress());
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree.mock.calls[0][1]).toEqual([
    expect.objectContaining({ id: 'root' }),
    expect.objectContaining({ id: 'second', index: 0 }),
    expect.objectContaining({ id: 'first', index: 1 }),
    expect.objectContaining({ id: 'other', index: 0 }),
    expect.objectContaining({ id: 'deep', index: 1 }),
  ]);
});

it('discards child reordering when leaving the editor with Back', async () => {
  const root: Habit = {
    id: 'root',
    parentId: null,
    name: 'Root',
    emoji: '✨',
    type: 'boolean',
    sortOrder: 0,
    isGeneral: false,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
  };
  mocks.id = 'root';
  mocks.habits = [
    root,
    { ...root, id: 'first', name: 'First', parentId: 'root' },
    { ...root, id: 'second', name: 'Second', parentId: 'root', sortOrder: 1 },
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('moveUp') + ' Second').props.onPress());
  const repeat = vi.fn();
  const goBack = async () => {
    mocks.dismissTo.mockImplementationOnce(() => mocks.removePrevented!({ repeat }));
    await act(async () => button(t('habitEditorBack')).props.onPress());
  };
  await goBack();
  expect(mocks.dismissTo).toHaveBeenCalledWith('/(tabs)');
  expect(mocks.alert).toHaveBeenCalledWith(
    t('discardTitle'),
    t('discardMessage'),
    expect.any(Array),
    expect.any(Object),
  );
  await act(async () => mocks.alert.mock.calls.at(-1)![2][0].onPress());
  expect(repeat).not.toHaveBeenCalled();
  expect(mocks.guard).toHaveBeenLastCalledWith(true);
  await goBack();
  await act(async () => mocks.alert.mock.calls.at(-1)![2][1].onPress());
  expect(repeat).toHaveBeenCalledOnce();
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  expect(mocks.editTree).not.toHaveBeenCalled();
  await act(async () => {
    renderer.update(<HabitEditor key="reopened" />);
  });
  expect(button(t('moveUp') + ' First').props.disabled).toBe(true);
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
});

it('reports child deletion review failures and stages a successful retry without deleting immediately', async () => {
  mocks.id = 'Root';
  mocks.habits = [category('Root'), category('Child', 'boolean', 'Root')];
  mocks.deletionImpact.mockRejectedValueOnce(new Error('Synthetic child review failure'));
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('delete') + ' Child').props.onPress());
  expect(mocks.alert).toHaveBeenLastCalledWith(t('couldNotSave'), 'Synthetic child review failure');
  expect(input(3).props.value).toBe('Child');
  expect(button(t('save')).props.disabled).toBe(false);
  let review!: Promise<void>;
  await act(async () => {
    review = button(t('delete') + ' Child').props.onPress();
  });
  expect(button(t('save')).props.disabled).toBe(true);
  await act(async () => {
    mocks.alert.mock.calls.at(-1)![2][1].onPress();
    await review;
  });
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(mocks.editTree).not.toHaveBeenCalled();
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree.mock.calls[0][3]).toEqual(['Child']);
});

it.each([false, true])(
  'only offers restoring archived habits and guards unsaved changes (archived: %s)',
  async archived => {
    mocks.id = 'Root';
    mocks.habits = [{ ...category('Root'), archivedAt: archived ? '2026-01-01' : null }];
    await act(async () => {
      mount(<HabitEditor />);
    });
    if (!archived) {
      expect(button(t('archive'))).toBeUndefined();
      expect(button(t('restore'))).toBeUndefined();
      return;
    }
    await act(async () => input(1).props.onChangeText('Unsaved name'));
    let action!: Promise<void>;
    await act(async () => {
      action = button(t(archived ? 'restore' : 'archive')).props.onPress();
    });
    expect(mocks.archive).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenLastCalledWith(
      t('archiveDraftTitle'),
      t('archiveDraftHelp'),
      expect.any(Array),
      expect.any(Object),
    );
    await act(async () => {
      mocks.alert.mock.calls.at(-1)![2][0].onPress();
      await action;
    });
    expect(mocks.archive).not.toHaveBeenCalled();
    expect(input(1).props.value).toBe('Unsaved name');
    await act(async () => {
      action = button(t(archived ? 'restore' : 'archive')).props.onPress();
    });
    await act(async () => {
      mocks.alert.mock.calls.at(-1)![2][1].onPress();
      await action;
    });
    expect(mocks.archive).toHaveBeenCalledExactlyOnceWith('Root', !archived);
    expect(mocks.editTree).not.toHaveBeenCalled();
    expect(mocks.dismissTo).toHaveBeenCalledOnce();
  },
);

it('keeps an invalid new-child draft open without treating validation as a committed save', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => input(1).props.onChangeText('Root'));
  await act(async () => button(t('addChild')).props.onPress());
  await act(async () => button(t('createNew')).props.onPress());
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.alert).toHaveBeenLastCalledWith(t('nameRequired'));
  expect(mocks.createTree).not.toHaveBeenCalled();
  expect(mocks.refresh).not.toHaveBeenCalled();
  expect(mocks.dismissTo).not.toHaveBeenCalled();
  await act(async () => input(3).props.onChangeText('Child'));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.createTree).toHaveBeenCalledOnce();
  expect(mocks.dismissTo).toHaveBeenCalledOnce();
});
