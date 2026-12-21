import { renderer, render, button } from './editorControlsHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { HabitTypeConversion } from '../src/features/HabitTypeConversion';
import { HabitVisibility } from '../src/features/habitEditor/HabitVisibility';
import { CalendarThresholdInput } from '../src/features/CalendarThresholdInput';
import { light, dark } from '../src/theme';
import { t } from '../src/i18n';

it.each([light, dark])('summarizes visibility while collapsed and exposes independent switches on demand', async c => {
  const overview = vi.fn(),
    hidden = vi.fn();
  await render(
    <HabitVisibility hideFromOverview={false} onOverviewChange={overview} isHidden onHiddenChange={hidden} c={c} />,
  );
  const trigger = () => button(t('visibility'));
  expect(trigger().props.accessibilityState.expanded).toBe(false);
  expect(trigger().props.accessibilityValue).toEqual({ text: t('visibilityHidden') });
  expect(renderer.root.findAllByProps({ accessibilityRole: 'switch' })).toHaveLength(0);
  await act(async () => trigger().props.onPress());
  expect(trigger().props.accessibilityState.expanded).toBe(true);
  const first = button(t('hideFromOverview')),
    second = button(t('hideCompletely'));
  expect(first.props.accessibilityState.checked).toBe(false);
  expect(second.props.accessibilityState.checked).toBe(true);
  expect(first.findAllByType('Icon' as React.ElementType)[0].props).toMatchObject({
    name: 'pie-chart-outline',
    accessible: false,
  });
  expect(second.findAllByType('Icon' as React.ElementType)[0].props).toMatchObject({
    name: 'eye-off-outline',
    accessible: false,
  });
  expect(second.props.accessibilityHint).toContain('→');
  await act(async () => first.props.onPress());
  expect(overview).toHaveBeenCalledWith(true);
  expect(hidden).not.toHaveBeenCalled();
  await act(async () => second.props.onPress());
  expect(hidden).toHaveBeenCalledWith(false);
  await act(async () =>
    renderer.update(
      <HabitVisibility hideFromOverview onOverviewChange={overview} isHidden={false} onHiddenChange={hidden} c={c} />,
    ),
  );
  expect(
    button(t('hideFromOverview'))
      .findAllByType('Icon' as React.ElementType)
      .at(-1)?.props.name,
  ).toBe('checkbox');
  expect(
    button(t('hideCompletely'))
      .findAllByType('Icon' as React.ElementType)
      .at(-1)?.props.name,
  ).toBe('square-outline');
  await act(async () => trigger().props.onPress());
  expect(trigger().props.accessibilityValue).toEqual({ text: t('visibilityOverviewHidden') });
  expect(renderer.root.findAllByProps({ accessibilityRole: 'switch' })).toHaveLength(0);
});

it.each(['boolean', 'number', 'duration'] as const)(
  'shows a stable one-row type selector with icons and accessible examples for %s',
  async from => {
    const choose = vi.fn(),
      draft = { date: '', value: '', unit: 'minutes' as const };
    await render(
      <HabitTypeConversion
        from={from}
        type={from}
        onType={choose}
        draft={draft}
        onDraft={vi.fn()}
        hasHistory={false}
        c={light}
      />,
    );
    const group = renderer.root.find(
      node => (node.type as unknown) === 'View' && node.props.accessibilityLabel === t('changeHabitType'),
    );
    expect(group.props.style.flexDirection).toBe('row');
    expect(group.findAllByType('Button' as React.ElementType).map(node => node.props.accessibilityLabel)).toEqual([
      t('typeYesNo'),
      t('number'),
      t('duration'),
    ]);
    for (const type of ['boolean', 'number', 'duration'] as const) {
      const choice = () => button(t(type === 'boolean' ? 'typeYesNo' : type));
      await act(async () => choice().props.onPress());
      expect(choose).toHaveBeenLastCalledWith(type);
      await act(async () =>
        renderer.update(
          <HabitTypeConversion
            from={from}
            type={type}
            onType={choose}
            draft={draft}
            onDraft={vi.fn()}
            hasHistory={false}
            c={light}
          />,
        ),
      );
      expect(choice().props.accessibilityHint).toBe(t(`${type}ShortExample`));
      expect(choice().props.style.flexDirection).toBe('column');
      expect(choice().findByType('Icon' as React.ElementType).props.accessible).toBe(false);
      expect(renderer.root.findAllByProps({ children: t(`${type}ShortExample`) })).toHaveLength(0);
      expect(renderer.root.findAllByType('Input' as React.ElementType)).toHaveLength(0);
      expect(choice().props.accessibilityState.selected).toBe(true);
    }
  },
);

it('reveals threshold help without changing the value or the draft', async () => {
  const onChange = vi.fn();
  await render(<CalendarThresholdInput type="number" value={5} onChange={onChange} name="Practice" c={light} />);
  const field = renderer.root.findByType('Input' as React.ElementType);
  const label = t('chartInfo', { name: field.props.accessibilityLabel });
  const help = () => renderer.root.findAllByProps({ children: t('calendarThresholdHelp') });
  expect(help()).toHaveLength(0);
  await act(async () => button(label).props.onPress());
  expect(button(label).props.accessibilityState.expanded).toBe(true);
  expect(help().length).toBeGreaterThan(0);
  await act(async () => button(label).props.onPress());
  expect(help()).toHaveLength(0);
  expect(field.props.value).toBe('5');
  expect(onChange).not.toHaveBeenCalled();
});

it('keeps decimal input and duration unit conversion intact with concise conversion copy', async () => {
  const onDraft = vi.fn(),
    draft = { date: '', value: '1.5', unit: 'hours' as const };
  await render(
    <HabitTypeConversion
      from="number"
      type="duration"
      onType={vi.fn()}
      draft={draft}
      onDraft={onDraft}
      hasHistory
      c={light}
    />,
  );
  const input = renderer.root.findByType('Input' as React.ElementType);
  expect(input.props.accessibilityLabel).toBe(t('historyUnitDuration'));
  await act(async () => input.props.onChangeText('2,5'));
  expect(onDraft).toHaveBeenLastCalledWith({ ...draft, value: '2.5' });
  await act(async () => button(t('minutes')).props.onPress());
  expect(onDraft).toHaveBeenLastCalledWith({ ...draft, value: '90', unit: 'minutes' });
  await act(async () =>
    renderer.update(
      <HabitTypeConversion
        from="number"
        type="boolean"
        onType={vi.fn()}
        draft={draft}
        onDraft={onDraft}
        hasHistory
        c={light}
      />,
    ),
  );
  expect(renderer.root.findAllByType('Input' as React.ElementType)).toHaveLength(0);
  expect(
    renderer.root.findAll(
      node => (node.type as unknown) === 'Text' && node.props.children === t('historyToBooleanHelp'),
    ),
  ).toHaveLength(1);
});
