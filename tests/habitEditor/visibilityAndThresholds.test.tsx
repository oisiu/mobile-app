import { mocks, renderer, HabitEditor, input, button, category, labeledInput, mount } from './editorHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { t } from '../../src/i18n';
import { Habit } from '../../src/domain/types';

it('creates a hidden root and guards unsaved visibility changes', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('visibility')).props.onPress());
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  expect(button(t('hideFromOverview')).props.accessibilityState.checked).toBe(false);
  await act(async () => button(t('hideFromOverview')).props.onPress());
  expect(mocks.guard).toHaveBeenLastCalledWith(true);
  await act(async () => button(t('hideFromOverview')).props.onPress());
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  await act(async () => {
    input(1).props.onChangeText('Private category');
    button(t('hideFromOverview')).props.onPress();
  });
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ parentId: null, hideFromOverview: true }));
});

it('offers visibility only for the root and can restore it to overview', async () => {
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
    hideFromOverview: true,
  };
  mocks.id = 'child';
  mocks.habits = [root, { ...root, id: 'child', parentId: 'root', hideFromOverview: undefined }];
  await act(async () => {
    mount(<HabitEditor />);
  });
  expect(button(t('visibility')).props.accessibilityValue.text).toBe(t('visibilityOverviewHidden'));
  await act(async () => button(t('visibility')).props.onPress());
  expect(
    renderer.root.findAll(node => (node.type as unknown) === 'Button' && node.props.accessibilityRole === 'switch'),
  ).toHaveLength(2);
  expect(button(t('hideFromOverview')).props.accessibilityState.checked).toBe(true);
  await act(async () => button(t('hideFromOverview')).props.onPress());
  expect(mocks.guard).toHaveBeenLastCalledWith(true);
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree.mock.calls[0][1][0]).toEqual(expect.objectContaining({ id: 'root', hideFromOverview: false }));
  expect(mocks.editTree.mock.calls[0][1][1].hideFromOverview).toBeUndefined();
});

it('creates and edits complete hiding without changing the separate overview preference', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('visibility')).props.onPress());
  await act(async () => {
    input(1).props.onChangeText('Hidden');
    button(t('hideCompletely')).props.onPress();
  });
  expect(button(t('hideCompletely')).props.accessibilityState.checked).toBe(true);
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ isHidden: true }));
  expect(mocks.create.mock.calls[0][0].hideFromOverview).toBeUndefined();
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
    isHidden: true,
  };
  mocks.id = 'root';
  mocks.habits = [root];
  await act(async () => renderer.update(<HabitEditor />));
  expect(button(t('visibility')).props.accessibilityValue.text).toBe(t('visibilityHidden'));
  await act(async () => button(t('visibility')).props.onPress());
  expect(button(t('hideCompletely')).props.accessibilityState.checked).toBe(true);
  await act(async () => button(t('hideCompletely')).props.onPress());
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree.mock.calls[0][1][0]).toEqual(expect.objectContaining({ id: 'root', isHidden: false }));
});

it.each(['number', 'duration'] as const)('creates a %s habit with an optional color threshold', async type => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => {
    input(1).props.onChangeText('Practice');
    button(t(type)).props.onPress();
  });
  const threshold = () =>
    renderer.root.findAll(
      node =>
        (node.type as unknown) === 'TextInput' &&
        node.props.accessibilityLabel === t('calendarThresholdFor', { name: 'Practice' }),
    )[0];
  await act(async () => threshold().props.onChangeText('2,5'));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create.mock.calls[0][0].calendarThreshold).toBe(type === 'duration' ? 150 : 2.5);
});

it.each(['number', 'duration'] as const)('preserves the %s threshold when reselecting the current type', async type => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => {
    input(1).props.onChangeText('Practice');
    button(t(type)).props.onPress();
  });
  const threshold = () =>
    renderer.root.findAll(
      node =>
        (node.type as unknown) === 'TextInput' &&
        node.props.accessibilityLabel === t('calendarThresholdFor', { name: 'Practice' }),
    )[0];
  await act(async () => threshold().props.onChangeText('2.5'));
  await act(async () => button(t(type)).props.onPress());
  expect(threshold().props.value).toBe('2.5');
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create.mock.calls[0][0].calendarThreshold).toBe(type === 'duration' ? 150 : 2.5);
});

it('preserves duration thresholds when changing units and rejects invalid drafts', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => {
    input(1).props.onChangeText('Practice');
    button(t('duration')).props.onPress();
  });
  const threshold = () =>
    renderer.root.findAll(
      node =>
        (node.type as unknown) === 'TextInput' &&
        node.props.accessibilityLabel === t('calendarThresholdFor', { name: 'Practice' }),
    )[0];
  await act(async () => threshold().props.onChangeText('30'));
  await act(async () => button(t('hours')).props.onPress());
  expect(threshold().props.value).toBe('0.5');
  await act(async () => threshold().props.onChangeText('-1'));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.alert).toHaveBeenLastCalledWith(t('invalidCalendarThreshold'));
  await act(async () => threshold().props.onChangeText(''));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create.mock.calls[0][0].calendarThreshold).toBeUndefined();
});

it('retains an invalid duration draft across unit changes and rejects non-finite values', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => {
    input(1).props.onChangeText('Practice');
    button(t('duration')).props.onPress();
  });
  const threshold = () =>
    renderer.root.findAll(
      node =>
        (node.type as unknown) === 'TextInput' &&
        node.props.accessibilityLabel === t('calendarThresholdFor', { name: 'Practice' }),
    )[0];
  await act(async () => threshold().props.onChangeText('invalid'));
  await act(async () => button(t('hours')).props.onPress());
  expect(threshold().props.value).toBe('invalid');
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).not.toHaveBeenCalled();
  await act(async () => threshold().props.onChangeText('1e309'));
  await act(async () => button(t('minutes')).props.onPress());
  expect(threshold().props.value).toBe('1e309');
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).not.toHaveBeenCalled();
});

it('rejects fractional-second and pasted non-decimal calendar thresholds without losing the draft', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => {
    input(1).props.onChangeText('Practice');
    button(t('duration')).props.onPress();
  });
  const threshold = () =>
    renderer.root.find(
      node =>
        (node.type as unknown) === 'TextInput' &&
        node.props.accessibilityLabel === t('calendarThresholdFor', { name: 'Practice' }),
    );
  for (const value of ['0.01', '1e2', '0x10']) {
    await act(async () => threshold().props.onChangeText(value));
    await act(async () => button(t('save')).props.onPress());
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenLastCalledWith(t('invalidCalendarThreshold'));
    expect(threshold().props.value).toBe(value);
  }
  await act(async () => threshold().props.onChangeText('0.01'));
  await act(async () => button(t('hours')).props.onPress());
  expect(threshold().props.value).toBe('0.01');
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).not.toHaveBeenCalled();
  await act(async () => threshold().props.onChangeText(String(1 / 3600)));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create.mock.calls[0][0].calendarThreshold).toBe(1);
});

it('keeps visibility and threshold edits in the draft when their panels close', async () => {
  mocks.id = 'Practice';
  mocks.habits = [{ ...category('Practice', 'duration'), calendarThreshold: 1800 }];
  await act(async () => {
    mount(<HabitEditor />);
  });

  const thresholdLabel = t('calendarThresholdFor', { name: 'Practice' });
  const infoLabel = t('chartInfo', { name: thresholdLabel });
  await act(async () => button(infoLabel).props.onPress());
  await act(async () => button(t('visibility')).props.onPress());
  await act(async () => button(t('hours')).props.onPress());
  expect(labeledInput(thresholdLabel).props.value).toBe('0.5');
  expect(mocks.guard).toHaveBeenLastCalledWith(false);

  await act(async () => {
    labeledInput(thresholdLabel).props.onChangeText('1.25');
    button(t('hideFromOverview')).props.onPress();
  });
  await act(async () => button(t('visibility')).props.onPress());
  await act(async () => button(infoLabel).props.onPress());
  expect(button(t('hideFromOverview'))).toBeUndefined();
  expect(button(t('visibility')).props.accessibilityValue.text).toBe(t('visibilityOverviewHidden'));
  expect(button(infoLabel).props.accessibilityState.expanded).toBe(false);
  expect(labeledInput(thresholdLabel).props.value).toBe('1.25');
  expect(mocks.guard).toHaveBeenLastCalledWith(true);
  expect(mocks.editTree).not.toHaveBeenCalled();

  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree).toHaveBeenCalledOnce();
  expect(mocks.editTree.mock.calls[0][1][0]).toMatchObject({
    id: 'Practice',
    hideFromOverview: true,
    calendarThreshold: 4500,
  });
});
