import { mocks, renderer, HabitEditor, input, button, category, mount } from './editorHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import EditHabitRoute from '../../app/habit/[id]';
import { t } from '../../src/i18n';

it('edits an imported habit with the ID new through the edit route', async () => {
  mocks.id = 'new';
  mocks.habits = [{ ...category('new'), name: 'Imported habit' }];
  await act(async () => {
    mount(<EditHabitRoute />);
  });
  expect(input(1).props.value).toBe('Imported habit');
  await act(async () => input(1).props.onChangeText('Updated habit'));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree).toHaveBeenCalledOnce();
  expect(mocks.editTree.mock.calls[0][0]).toBe('new');
  expect(mocks.create).not.toHaveBeenCalled();
});

it('Back returns to Home without saving or bypassing the draft guard', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('habitEditorBack')).props.onPress());
  expect(mocks.dismissTo).toHaveBeenCalledWith('/(tabs)');
  expect(mocks.back).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.editTree).not.toHaveBeenCalled();
  expect(mocks.disablePrevention).not.toHaveBeenCalled();
});

it.each(['new', 'existing'] as const)(
  'keeps the form mounted and releases the draft guard after a %s save',
  async mode => {
    if (mode === 'existing') {
      mocks.id = 'Root';
      mocks.habits = [category('Root')];
    }
    let finishRefresh!: () => void;
    mocks.refresh.mockReturnValueOnce(new Promise<void>(resolve => (finishRefresh = resolve)));
    await act(async () => {
      mount(<HabitEditor />);
    });
    const form = () =>
      renderer.root.find(node => (node.type as unknown) === 'View' && node.props.collapsable === false);
    const originalForm = form();
    await act(async () => input(1).props.onChangeText('Saved name'));
    let save!: Promise<void>;
    await act(async () => {
      save = button(t('save')).props.onPress();
    });
    expect(form()).toBe(originalForm);
    expect(form().props.pointerEvents).toBe('none');
    expect(mocks.guard).toHaveBeenLastCalledWith(true);
    expect(mocks.dismissTo).not.toHaveBeenCalled();
    await act(async () => {
      finishRefresh();
      await save;
    });
    expect(form()).toBe(originalForm);
    expect(form().props.pointerEvents).toBe('auto');
    expect(mocks.disablePrevention).toHaveBeenCalledBefore(mocks.dismissTo);
    expect(mocks.guard).toHaveBeenLastCalledWith(false);
    expect(mocks.dismissTo).toHaveBeenCalledExactlyOnceWith('/(tabs)');
  },
);

it.each(['new', 'existing'] as const)('retries only refresh after a committed %s save', async mode => {
  if (mode === 'existing') {
    mocks.id = 'Root';
    mocks.habits = [category('Root')];
  }
  mocks.refresh.mockRejectedValueOnce(new Error('Synthetic refresh failure'));
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => input(1).props.onChangeText('Saved name'));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.alert).toHaveBeenLastCalledWith(t('habitSavedRefreshFailed'), t('habitSavedRefreshFailedHelp'));
  expect(mocks.dismissTo).not.toHaveBeenCalled();
  expect(
    renderer.root.findAll(node => (node.type as unknown) === 'View' && node.props.pointerEvents === 'none').length,
  ).toBeGreaterThan(0);
  await act(async () => button(t('save')).props.onPress());
  expect(mode === 'new' ? mocks.create : mocks.editTree).toHaveBeenCalledOnce();
  expect(mocks.refresh).toHaveBeenCalledTimes(2);
  expect(mocks.dismissTo).toHaveBeenCalledExactlyOnceWith('/(tabs)');
});

it.each(['restore', 'delete'] as const)(
  'guards duplicate %s writes and retries refresh without repeating the mutation',
  async action => {
    mocks.id = 'Root';
    mocks.habits = [{ ...category('Root'), archivedAt: action === 'restore' ? '2026-01-01' : null }];
    mocks.refresh.mockRejectedValueOnce(new Error('Refresh failed'));
    await act(async () => {
      mount(<HabitEditor />);
    });
    const start = () => button(t(action === 'restore' ? 'restore' : 'delete')).props.onPress();
    if (action === 'restore')
      await act(async () => {
        await Promise.all([start(), start()]);
      });
    else {
      await act(async () => {
        await Promise.all([start(), start()]);
      });
      expect(mocks.deletionImpact).toHaveBeenCalledOnce();
      const confirm = mocks.alert.mock.calls[0][2][1].onPress;
      await act(async () => {
        await Promise.all([confirm(), confirm()]);
      });
    }
    expect(action === 'restore' ? mocks.archive : mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.alert).toHaveBeenLastCalledWith(t('habitSavedRefreshFailed'), t('habitSavedRefreshFailedHelp'));
    await act(async () => button(t('save')).props.onPress());
    expect(action === 'restore' ? mocks.archive : mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
    expect(mocks.dismissTo).toHaveBeenCalledExactlyOnceWith('/(tabs)');
  },
);

it.each(['restore', 'delete', 'impact'] as const)('reports %s failures and allows a retry', async action => {
  mocks.id = 'Root';
  mocks.habits = [{ ...category('Root'), archivedAt: action === 'restore' ? '2026-01-01' : null }];
  const operation = action === 'restore' ? mocks.archive : action === 'delete' ? mocks.remove : mocks.deletionImpact;
  operation.mockRejectedValueOnce(new Error('Synthetic action failure'));
  await act(async () => {
    mount(<HabitEditor />);
  });
  const trigger = () => button(t(action === 'restore' ? 'restore' : 'delete')).props.onPress();
  await act(async () => trigger());
  if (action === 'delete') await act(async () => mocks.alert.mock.calls[0][2][1].onPress());
  expect(mocks.alert).toHaveBeenLastCalledWith(t('couldNotSave'), 'Synthetic action failure');
  expect(mocks.refresh).not.toHaveBeenCalled();
  await act(async () => trigger());
  if (action !== 'restore') await act(async () => mocks.alert.mock.calls.at(-1)![2][1].onPress());
  expect(mocks.dismissTo).toHaveBeenCalledExactlyOnceWith('/(tabs)');
});

it.each(['rename', 'hideCompletely', 'hideFromOverview'] as const)(
  'dismisses stale detail routes after saving %s from a descendant editor',
  async change => {
    mocks.id = 'Child';
    mocks.habits = [category('Root'), category('Child', 'boolean', 'Root')];
    await act(async () => {
      mount(<HabitEditor />);
    });
    if (change === 'rename') await act(async () => input(1).props.onChangeText('Renamed'));
    else {
      await act(async () => button(t('visibility')).props.onPress());
      await act(async () => button(t(change)).props.onPress());
    }
    await act(async () => button(t('save')).props.onPress());
    expect(mocks.editTree).toHaveBeenCalledOnce();
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(mocks.disablePrevention).toHaveBeenCalledBefore(mocks.dismissTo);
    expect(mocks.dismissTo).toHaveBeenCalledWith('/(tabs)');
    expect(mocks.back).not.toHaveBeenCalled();
  },
);
