import { mocks, renderer, HabitEditor, colorButton, input, button, category, mount } from './editorHarness';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { t } from '../../src/i18n';
import { light } from '../../src/theme';
import { Habit } from '../../src/domain/types';

it.each([
  ['en-US', 'Back', 'Yes/No', 'Exercise done: ✓', 'Visibility', 'Hide from overview', 'Hide completely'],
  ['es-ES', 'Atrás', 'Sí/No', 'Ejercicio hecho: ✓', 'Visibilidad', 'Ocultar del resumen', 'Ocultar completamente'],
])('localizes the editor controls for %s', async (locale, back, yesNo, example, visibility, overview, hidden) => {
  const options = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, locale });
  vi.resetModules();
  try {
    const { HabitTypeConversion } = await import('../../src/features/HabitTypeConversion');
    const { HabitVisibility } = await import('../../src/features/habitEditor/HabitVisibility');
    const { EditorScreen } = await import('../../src/features/habitEditor/EditorScreen');
    await act(async () => {
      mount(
        <EditorScreen c={light} title="" onSave={vi.fn()}>
          <HabitTypeConversion
            from="boolean"
            type="boolean"
            onType={vi.fn()}
            draft={{ date: '', value: '', unit: 'minutes' }}
            onDraft={vi.fn()}
            hasHistory={false}
            c={light}
          />
          <HabitVisibility
            hideFromOverview={false}
            onOverviewChange={vi.fn()}
            isHidden={false}
            onHiddenChange={vi.fn()}
            c={light}
          />
        </EditorScreen>,
      );
    });
    const texts = renderer.root.findAll(node => (node.type as unknown) === 'Text').map(node => node.props.children);
    expect(texts).toContain(yesNo);
    expect(texts).not.toContain(example);
    expect(button(yesNo).props.accessibilityHint).toBe(example);
    expect(texts).toContain(back);
    expect(button(back).props.accessibilityLabel).toBe(back);
    expect(texts).toContain(visibility);
    expect(button(overview)).toBeUndefined();
    await act(async () => button(visibility).props.onPress());
    expect(button(overview).props.accessibilityRole).toBe('switch');
    expect(button(hidden).props.accessibilityRole).toBe('switch');
  } finally {
    vi.restoreAllMocks();
  }
});

it('creates a colored root with a complete family emoji without a code-unit limit', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  expect(input(0).props.maxLength).toBeUndefined();
  expect(input(0).props.accessibilityLabel).toBe(t('habitEmoji'));
  expect(
    renderer.root.findAll(node => (node.type as unknown) === 'Button' && node.props.accessibilityRole === 'radio'),
  ).toHaveLength(3);
  await act(async () => colorButton().props.onPress());
  await act(async () => {
    input(0).props.onChangeText('👨‍👩‍👧‍👦');
    input(1).props.onChangeText('Family');
    button(t('pink')).props.onPress();
  });
  expect(colorButton().props.accessibilityState.expanded).toBe(false);
  expect(colorButton().props.accessibilityLabel).toBe(t('habitColor') + ': ' + t('pink'));
  await act(async () => colorButton().props.onPress());
  expect(
    renderer.root.find(
      node =>
        (node.type as unknown) === 'Button' &&
        node.props.accessibilityRole === 'radio' &&
        node.props.accessibilityLabel === t('pink'),
    ).props.accessibilityState.checked,
  ).toBe(true);
  await act(async () => colorButton().props.onPress());
  expect(
    renderer.root.findAll(node => (node.type as unknown) === 'Button' && node.props.accessibilityRole === 'radio'),
  ).toHaveLength(3);
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).toHaveBeenCalledWith({
    name: 'Family',
    emoji: '👨‍👩‍👧‍👦',
    color: 'pink',
    type: 'boolean',
    parentId: null,
  });
  expect(mocks.dismissTo).toHaveBeenCalledWith('/(tabs)');
  expect(mocks.disablePrevention).toHaveBeenCalledBefore(mocks.dismissTo);
  expect(mocks.back).not.toHaveBeenCalled();
});

it('rejects multiple emojis with localized feedback and retains the draft', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => {
    input(0).props.onChangeText('✨✨');
    input(1).props.onChangeText('Name');
  });
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.alert).toHaveBeenCalledWith(t('invalidEmoji'));
  expect(input(0).props.value).toBe('✨✨');
});

it('preserves a legacy emoji during color editing and lets children reset to inheritance', async () => {
  const root: Habit = {
    id: 'root',
    parentId: null,
    name: 'Root',
    emoji: '✨✨',
    color: 'blue',
    type: 'boolean',
    sortOrder: 0,
    isGeneral: false,
    archivedAt: null,
    createdAt: '',
    updatedAt: '',
  };
  mocks.id = 'root';
  mocks.habits = [root, { ...root, id: 'child', parentId: 'root', name: 'Child', emoji: '👍🏽', color: 'pink' }];
  await act(async () => {
    mount(<HabitEditor />);
  });
  const triggers = renderer.root.findAll(
    node =>
      (node.type as unknown) === 'Button' &&
      node.props.accessibilityState?.expanded === false &&
      node.props.accessibilityLabel?.startsWith(t('habitColor')),
  );
  await act(async () => {
    triggers.forEach(trigger => trigger.props.onPress());
  });
  const automatic = renderer.root.findAll(
    node => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === t('automaticColor'),
  );
  await act(async () => {
    automatic[1].props.onPress();
    button(t('purple')).props.onPress();
  });
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree).toHaveBeenCalledWith(
    'root',
    [
      { id: 'root', name: 'Root', emoji: '✨✨', color: 'purple', calendarThreshold: null },
      { id: 'child', name: 'Child', emoji: '👍🏽', color: null, calendarThreshold: null },
    ],
    [],
    [],
  );
});

it.each([
  ['en-US', 'Habit color', 'Automatic', 'Soft wine'],
  ['es-ES', 'Color del hábito', 'Automático', 'Vino suave'],
])('localizes the collapsed color button and options for %s', async (locale, label, automatic, wine) => {
  const options = new Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, locale });
  vi.resetModules();
  const { HabitColorPicker } = await import('../../src/features/HabitColorPicker');
  const onChange = vi.fn();
  await act(async () => {
    mount(<HabitColorPicker value="wine" onChange={onChange} c={light} />);
  });
  expect(colorButton().props.accessibilityLabel).toBe(label + ': ' + wine);
  await act(async () => colorButton().props.onPress());
  expect(
    renderer.root.findAll(node => (node.type as unknown) === 'Button' && node.props.accessibilityRole === 'radio'),
  ).toHaveLength(14);
  const option = renderer.root.find(
    node =>
      (node.type as unknown) === 'Button' &&
      node.props.accessibilityRole === 'radio' &&
      node.props.accessibilityLabel === automatic,
  );
  await act(async () => option.props.onPress());
  expect(onChange).toHaveBeenCalledWith(null);
  expect(colorButton().props.accessibilityState.expanded).toBe(false);
  vi.restoreAllMocks();
});

it('defaults new roots to automatic and treats the untouched or reverted color as clean', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  expect(colorButton().props.accessibilityLabel).toBe(t('habitColor') + ': ' + t('automaticColor'));
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  await act(async () => colorButton().props.onPress());
  await act(async () => button(t('blue')).props.onPress());
  expect(mocks.guard).toHaveBeenLastCalledWith(true);
  await act(async () => colorButton().props.onPress());
  await act(async () => button(t('automaticColor')).props.onPress());
  expect(mocks.guard).toHaveBeenLastCalledWith(false);
  await act(async () => input(1).props.onChangeText('Automatic habit'));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.create).toHaveBeenCalledWith({
    name: 'Automatic habit',
    emoji: '✨',
    color: null,
    type: 'boolean',
    parentId: null,
  });
});

it('shows root and child name counts near the limit without truncating the draft', async () => {
  await act(async () => {
    mount(<HabitEditor />);
  });
  const counter = (count: number) =>
    renderer.root.findAll(
      node =>
        (node.type as unknown) === 'Text' &&
        node.props.accessibilityLabel === t('habitNameCount', { count, limit: 25 }),
    );
  // The counter stays out of the way until the limit is close.
  expect(counter(0)).toHaveLength(0);
  await act(async () => input(1).props.onChangeText('  🌱Plan  '));
  expect(counter(5)).toHaveLength(0);
  await act(async () => input(1).props.onChangeText('a'.repeat(20)));
  expect(counter(20)).toHaveLength(1);
  await act(async () => button(t('addChild')).props.onPress());
  await act(async () => button(t('createNew')).props.onPress());
  expect(counter(0)).toHaveLength(0);
  await act(async () => input(3).props.onChangeText('a'.repeat(26)));
  expect(counter(26)).toHaveLength(1);
  expect(input(3).props.value).toHaveLength(26);
});

it.each(['new', 'existing'] as const)('explains blank and overlong %s root names without writing', async mode => {
  if (mode === 'existing') {
    mocks.id = 'Root';
    mocks.habits = [category('Root')];
  }
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => input(1).props.onChangeText('   '));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.alert).toHaveBeenLastCalledWith(t('nameRequired'));
  await act(async () => input(1).props.onChangeText('a'.repeat(26)));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.alert).toHaveBeenLastCalledWith(t('habitNameTooLong', { limit: 25 }));
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.editTree).not.toHaveBeenCalled();
  expect(input(1).props.accessibilityHint).toBe(t('habitNameLimitHelp', { limit: 25 }));
});

it('validates child names while retaining unchanged legacy names', async () => {
  mocks.id = 'Root';
  mocks.habits = [{ ...category('Root'), name: 'a'.repeat(60) }];
  await act(async () => {
    mount(<HabitEditor />);
  });
  await act(async () => button(t('addChild')).props.onPress());
  await act(async () => button(t('createNew')).props.onPress());
  await act(async () => input(3).props.onChangeText('b'.repeat(26)));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.alert).toHaveBeenLastCalledWith(t('habitNameTooLong', { limit: 25 }));
  expect(mocks.editTree).not.toHaveBeenCalled();
  await act(async () => input(3).props.onChangeText('Valid child'));
  await act(async () => button(t('save')).props.onPress());
  expect(mocks.editTree).toHaveBeenCalledOnce();
});
