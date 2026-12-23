import { mocks, renderer, HabitEditor, input, button, category, labeledInput, mount } from './editorHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { language, t } from '../../src/i18n';

const historicalRecord = (id: string, value: number, habitId = 'Root'): import('../../src/domain/types').Entry => ({
  id,
  value,
  habitId,
  localDate: '2025-01-01',
  occurredAt: 'original',
  timezone: 'UTC',
  createdAt: 'created',
  updatedAt: 'updated',
});

it.each(['number', 'duration'] as const)(
  'asks before converting Boolean history to %s with the selected historical value',
  async type => {
    mocks.id = 'Root';
    mocks.habits = [category('Root'), category('Child', 'boolean', 'Root')];
    mocks.entries = [historicalRecord('yes', 1, 'Child')];
    await act(async () => {
      mount(<HabitEditor />);
    });
    await act(async () => button(t(type)).props.onPress());
    await act(async () =>
      labeledInput(t(type === 'number' ? 'historyQuantity' : 'historyDuration')).props.onChangeText(
        type === 'number' ? '2.5' : '1.5',
      ),
    );
    if (type === 'duration') await act(async () => button(t('hours')).props.onPress());
    let save!: Promise<void>;
    await act(async () => {
      save = button(t('save')).props.onPress();
      void button(t('save')).props.onPress();
    });
    expect(mocks.editTree).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenCalledOnce();
    expect(mocks.alert.mock.calls[0][0]).toBe(t('confirmHabitTypeChange'));
    expect(mocks.alert.mock.calls[0][1]).toContain(
      language === 'es' ? (type === 'number' ? '2,5' : '0,025 horas') : type === 'number' ? '2.5' : '0.025 hours',
    );
    await act(async () => {
      mocks.alert.mock.calls[0][2][1].onPress();
      await save;
    });
    expect(mocks.editTree).toHaveBeenCalledOnce();
    expect(mocks.editTree.mock.calls[0][5]).toEqual({
      from: 'boolean',
      to: type,
      trueValue: type === 'number' ? 2.5 : 90,
      expectedHabitIds: ['Root', 'Child'],
      expectedEntries: mocks.entries,
    });
    expect(mocks.dismissTo).toHaveBeenCalledWith('/(tabs)');
    expect(mocks.back).not.toHaveBeenCalled();
  },
);

it('uses a duration-per-unit equivalence for proportional numeric conversion', async () => {
  mocks.id = 'Root';
  mocks.habits = [category('Root', 'number')];
  mocks.entries = [historicalRecord('record', 2)];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('duration')).props.onPress());
  await act(async () => labeledInput(t('historyUnitDuration')).props.onChangeText('30'));
  let save!: Promise<void>;
  await act(async () => {
    save = button(t('save')).props.onPress();
  });
  expect(mocks.alert.mock.calls[0][1]).toContain('30');
  await act(async () => {
    mocks.alert.mock.calls[0][2][1].onPress();
    await save;
  });
  expect(mocks.editTree.mock.calls[0][5].unitDurationSeconds).toBe(1800);
});

it('shows a small non-zero quantity in the conversion confirmation', async () => {
  mocks.id = 'Root';
  mocks.habits = [category('Root')];
  mocks.entries = [historicalRecord('yes', 1)];
  await act(async () => {
    mount(<HabitEditor />);
  });
  const quantity = '0.000000000000000000001';
  await act(async () => button(t('number')).props.onPress());
  await act(async () => labeledInput(t('historyQuantity')).props.onChangeText(quantity));
  let save!: Promise<void>;
  await act(async () => {
    save = button(t('save')).props.onPress();
  });
  const [, message, actions] = mocks.alert.mock.calls[0];
  await act(async () => {
    actions[1].onPress();
    await save;
  });
  expect(mocks.editTree.mock.calls[0][5].trueValue).toBe(Number(quantity));
  expect(message).toContain(language === 'es' ? quantity.replace('.', ',') : quantity);
});

it.each(['cancel', 'dismiss'] as const)(
  'leaves history and other draft edits unwritten when conversion confirmation is %s',
  async action => {
    mocks.id = 'Root';
    mocks.habits = [category('Root', 'number')];
    mocks.entries = [historicalRecord('zero', 0)];
    await act(async () => {
      mount(<HabitEditor />);
    });
    await act(async () => {
      input(1).props.onChangeText('Renamed');
      button(t('typeYesNo')).props.onPress();
    });
    let save!: Promise<void>;
    await act(async () => {
      save = button(t('save')).props.onPress();
    });
    expect(mocks.alert.mock.calls[0][1]).toBe(
      t('confirmBooleanConversion', { name: 'Renamed', habits: 1, records: 1, type: t('boolean'), value: '' }),
    );
    await act(async () => {
      if (action === 'cancel') mocks.alert.mock.calls[0][2][0].onPress();
      else mocks.alert.mock.calls[0][3].onDismiss();
      await save;
    });
    expect(mocks.editTree).not.toHaveBeenCalled();
    expect(mocks.back).not.toHaveBeenCalled();
    expect(input(1).props.value).toBe('Renamed');
    expect(button(t('save')).props.disabled).toBe(false);
  },
);

it('rejects blank, negative and fractional-second historical durations before confirmation', async () => {
  mocks.id = 'Root';
  mocks.habits = [category('Root')];
  mocks.entries = [historicalRecord('yes', 1)];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('duration')).props.onPress());
  for (const value of ['', '-1', '0.0001']) {
    await act(async () => labeledInput(t('historyDuration')).props.onChangeText(value));
    await act(async () => button(t('save')).props.onPress());
    expect(mocks.alert).toHaveBeenLastCalledWith(t('invalidHistoryValue'));
  }
  expect(mocks.editTree).not.toHaveBeenCalled();
});

it('restores unsaved thresholds and a clean draft when reverting a type selection', async () => {
  mocks.id = 'Root';
  mocks.habits = [
    { ...category('Root', 'number'), calendarThreshold: 10 },
    { ...category('Child', 'number', 'Root'), calendarThreshold: 20 },
  ];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('typeYesNo')).props.onPress());
  expect(
    renderer.root.findAll(
      node =>
        (node.type as unknown) === 'TextInput' &&
        node.props.accessibilityLabel === t('calendarThresholdFor', { name: 'Root' }),
    ),
  ).toHaveLength(0);
  await act(async () => button(t('number')).props.onPress());
  expect(labeledInput(t('calendarThresholdFor', { name: 'Root' })).props.value).toBe('10');
  expect(labeledInput(t('calendarThresholdFor', { name: 'Child' })).props.value).toBe('20');
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
});

it('retains the conversion draft and shows localized guidance if the reviewed history changed', async () => {
  mocks.id = 'Root';
  mocks.habits = [category('Root', 'number')];
  mocks.editTree.mockRejectedValueOnce(new Error('TYPE_CHANGE_STALE'));
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('typeYesNo')).props.onPress());
  let save!: Promise<void>;
  await act(async () => {
    save = button(t('save')).props.onPress();
  });
  await act(async () => {
    mocks.alert.mock.calls[0][2][1].onPress();
    await save;
  });
  expect(mocks.alert).toHaveBeenLastCalledWith(t('couldNotSave'), t('typeChangeStaleHelp'));
  expect(mocks.back).not.toHaveBeenCalled();
  expect(button(t('typeYesNo')).props.accessibilityState.selected).toBe(true);
});

it('changes an empty category without asking for an unused historical value', async () => {
  mocks.id = 'Root';
  mocks.habits = [category('Root')];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('number')).props.onPress());
  expect(
    renderer.root.findAll(
      node => (node.type as unknown) === 'TextInput' && node.props.accessibilityLabel === t('historyQuantity'),
    ),
  ).toHaveLength(0);
  let save!: Promise<void>;
  await act(async () => {
    save = button(t('save')).props.onPress();
  });
  expect(mocks.alert.mock.calls[0][1]).toBe(t('confirmEmptyHistory', { name: 'Root', habits: 1, type: t('number') }));
  await act(async () => {
    mocks.alert.mock.calls[0][2][1].onPress();
    await save;
  });
  expect(mocks.editTree.mock.calls[0][5].expectedEntries).toEqual([]);
});

it('rejects a conversion if the full branch differs from the displayed activity before confirmation', async () => {
  mocks.id = 'Root';
  mocks.habits = [category('Root', 'number')];
  mocks.entries = [historicalRecord('old', 0)];
  mocks.branchEntries.mockResolvedValueOnce([historicalRecord('old', 1)]);
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('boolean')).props.onPress());
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.branchEntries).toHaveBeenCalledWith('Root');
  expect(mocks.alert).toHaveBeenCalledWith(t('couldNotSave'), t('typeChangeStaleHelp'));
  expect(mocks.editTree).not.toHaveBeenCalled();
});
