import { mocks, renderer, HabitEditor, input, button, category, mount } from './editorHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { formatMoveSummary, t } from '../../src/i18n';

const tap = async (label: string) => act(async () => button(label).props.onPress());
const chooseExisting = async () => {
  await tap(t('addChild'));
  await tap(t('addExisting'));
};

it('stages an external branch, excludes overlapping choices, and undoes without deleting', async () => {
  mocks.id = 'Health';
  mocks.habits = [
    category('Health'),
    category('Walk', 'boolean', 'Health'),
    category('Sport'),
    category('Gym', 'boolean', 'Sport'),
    category('Legs', 'boolean', 'Gym'),
    category('Water', 'number'),
    category('Sleep'),
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await chooseExisting();
  expect(button('Health')).toBeUndefined();
  expect(button('Health / Walk')).toBeUndefined();
  expect(button('Water')).toBeUndefined();
  await tap('Sport / Gym');
  expect(
    renderer.root.findAll(node => node.props.children === formatMoveSummary({ habits: 1, records: 0 })).length,
  ).toBeGreaterThan(0);
  expect(mocks.editTree).not.toHaveBeenCalled();
  expect(mocks.guard).toHaveBeenLastCalledWith(true);
  await tap(t('number'));
  expect(mocks.alert).toHaveBeenCalledWith(t('attachmentTypeLock'));
  await chooseExisting();
  for (const path of ['Sport', 'Sport / Gym', 'Sport / Gym / Legs']) expect(button(path)).toBeUndefined();
  expect(button('Sleep')).toBeDefined();
  await tap(t('cancel'));
  await tap(t('undoAttachment', { name: 'Gym' }));
  expect(mocks.deletionImpact).not.toHaveBeenCalled();
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  await chooseExisting();
  await tap('Sport / Gym');
  await tap(t('moveDown') + ' Gym');
  await tap(t('save'));
  expect(mocks.editTree).toHaveBeenCalledWith(
    'Health',
    [expect.objectContaining({ id: 'Health' }), expect.objectContaining({ id: 'Walk' })],
    [],
    [],
    [{ id: 'Gym', parentKey: 'Health', expectedParentId: 'Sport', index: 1 }],
  );
});

it('searches and attaches an existing root when saving a new habit', async () => {
  mocks.habits = Array.from({ length: 8 }, (_, i) => category('Habit ' + i));
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => input(1).props.onChangeText('New parent'));
  await chooseExisting();
  expect(
    renderer.root.findAll(node => node.props.children === t('chooseExisting', { name: 'New parent' })).length,
  ).toBeGreaterThan(0);
  expect(renderer.root.find(node => node.props.accessibilityViewIsModal).props.style.at(-1).bottom).toBe(0);
  const search = renderer.root.find(
    node => (node.type as unknown) === 'TextInput' && node.props.accessibilityLabel === t('searchHabits'),
  );
  await act(async () => search.props.onChangeText('missing'));
  expect(button('Habit 2')).toBeUndefined();
  await act(async () => search.props.onChangeText('habit 2'));
  expect(button('Habit 1')).toBeUndefined();
  await tap('Habit 2');
  await tap(t('number'));
  expect(mocks.alert).toHaveBeenCalledWith(t('attachmentTypeLock'));
  expect(mocks.createTree).not.toHaveBeenCalled();
  await tap(t('save'));
  const [inputData, updates, creates, moves, rootKey] = mocks.createTree.mock.calls[0];
  expect(inputData.name).toBe('New parent');
  expect(updates).toEqual([]);
  expect(creates).toEqual([]);
  expect(moves).toEqual([{ id: 'Habit 2', parentKey: rootKey, expectedParentId: null, index: 0 }]);
});

it('keeps an empty picker cancellable without changing the draft', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await chooseExisting();
  expect(renderer.root.findAll(node => node.props.children === t('noAttachments')).length).toBeGreaterThan(0);
  await tap(t('cancel'));
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
});

it('targets the tapped nested row and excludes its pending move throughout the editor', async () => {
  mocks.id = 'Health';
  mocks.habits = [
    category('Health'),
    category('Sport', 'boolean', 'Health'),
    category('Gym', 'boolean', 'Sport'),
    category('Yoga', 'boolean', 'Gym'),
    category('Strength'),
    category('Legs', 'boolean', 'Strength'),
    category('Walk'),
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await tap(t('addLevel') + ' Gym');
  expect(button(t('createNew'))).toBeDefined();
  await tap(t('addExisting'));
  await tap('Strength / Legs');
  expect(mocks.editTree).not.toHaveBeenCalled();
  await tap(t('number'));
  expect(mocks.alert).toHaveBeenCalledWith(t('attachmentTypeLock'));
  await chooseExisting();
  expect(button('Strength')).toBeUndefined();
  expect(button('Strength / Legs')).toBeUndefined();
  expect(button('Walk')).toBeDefined();
  await tap(t('cancel'));
  await tap(t('save'));
  expect(mocks.editTree.mock.calls[0][4]).toEqual([
    { id: 'Legs', expectedParentId: 'Strength', parentKey: 'Gym', index: 0 },
  ]);
});

it('creates a nested draft and attaches a habit under its temporary key', async () => {
  mocks.habits = [category('Walk')];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => input(1).props.onChangeText('Health'));
  await tap(t('addChild'));
  await tap(t('createNew'));
  await act(async () => input(3).props.onChangeText('Sport'));
  await tap(t('addLevel') + ' Sport');
  await tap(t('createNew'));
  await act(async () => input(5).props.onChangeText('Outdoors'));
  await tap(t('addLevel') + ' Outdoors');
  await tap(t('addExisting'));
  expect(
    renderer.root.findAll(node => node.props.children === t('chooseExisting', { name: 'Outdoors' })).length,
  ).toBeGreaterThan(0);
  await tap('Walk');
  expect(mocks.createTree).not.toHaveBeenCalled();
  await tap(t('save'));
  const [, , creates, moves, rootKey] = mocks.createTree.mock.calls[0];
  expect(creates).toEqual([
    expect.objectContaining({ name: 'Sport', parentKey: rootKey }),
    expect.objectContaining({ name: 'Outdoors', parentKey: creates[0].key }),
  ]);
  expect(moves).toEqual([{ id: 'Walk', expectedParentId: null, parentKey: creates[1].key, index: 0 }]);
});

it('labels hidden branches in Add existing while preserving the original source path', async () => {
  mocks.habits = [
    { ...category('Health'), isHidden: true },
    category('Gym', 'boolean', 'Health'),
    { ...category('Sport'), hideFromOverview: true },
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await chooseExisting();
  expect(button('Sport')).toBeDefined();
  expect(button(t('hiddenHabitLabel', { name: 'Health' }))).toBeDefined();
  const label = t('hiddenHabitLabel', { name: 'Health / Gym' });
  expect(button(label).props.accessibilityLabel).toBe(label);
  expect(
    renderer.root.findAll(node => node.props.children === t('hiddenHabitLabel', { name: '✨ Gym' })).length,
  ).toBeGreaterThan(0);
  await tap(label);
  expect(button(t('undoAttachment', { name: 'Gym' }))).toBeDefined();
});

it('opens branches expanded, keeps nested edits across collapse, and reveals new children', async () => {
  mocks.id = 'Health';
  mocks.habits = [
    category('Health'),
    category('Sport', 'boolean', 'Health'),
    category('Gym', 'boolean', 'Sport'),
    category('Walk'),
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  const toggle = (name: string, expanded: boolean) => t(expanded ? 'collapse' : 'expand') + ' ' + name;
  const hiddenGroups = () =>
    renderer.root.findAll(
      node => node.props.importantForAccessibility === 'no-hide-descendants' && node.props.style?.display === 'none',
    );
  expect(button(toggle('Health', true)).props.accessibilityState.expanded).toBe(true);
  expect(button(toggle('Sport', true)).props.accessibilityState.expanded).toBe(true);
  expect(button(toggle('Gym', true))).toBeUndefined();
  await tap(toggle('Sport', true));
  expect(hiddenGroups()).toHaveLength(1);
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  await tap(toggle('Health', true));
  expect(hiddenGroups()).toHaveLength(2);
  await tap(toggle('Health', false));
  expect(hiddenGroups()).toHaveLength(1);
  await tap(toggle('Sport', false));
  await act(async () => input(5).props.onChangeText('Strength'));
  await tap(toggle('Sport', true));
  await tap(t('addLevel') + ' Sport');
  await tap(t('addExisting'));
  await tap('Walk');
  expect(hiddenGroups()).toHaveLength(0);
  expect(input(5).props.value).toBe('Strength');
  await tap(toggle('Sport', true));
  await tap(t('save'));
  expect(mocks.editTree.mock.calls[0][1]).toContainEqual(expect.objectContaining({ id: 'Gym', name: 'Strength' }));
  expect(mocks.editTree.mock.calls[0][4]).toEqual([
    { id: 'Walk', parentKey: 'Sport', expectedParentId: null, index: 0 },
  ]);
});

it('uses the live draft breadcrumb only for a nested destination', async () => {
  mocks.id = 'Health';
  mocks.habits = [
    category('Health'),
    category('Sport', 'boolean', 'Health'),
    category('Gym', 'boolean', 'Sport'),
    category('Walk'),
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => input(3).props.onChangeText('Fitness'));
  const trail = () => renderer.root.findAll(node => node.props.children === 'Health / Fitness');
  await chooseExisting();
  expect(trail()).toHaveLength(0);
  await tap(t('cancel'));
  await tap(t('addLevel') + ' Gym');
  await tap(t('addExisting'));
  expect(trail().length).toBeGreaterThan(0);
  await tap(t('cancel'));
  expect(mocks.editTree).not.toHaveBeenCalled();
});
