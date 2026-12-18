import { mocks, root, child, record, renderer, render, native, button } from './insightsComponentsHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { EntryRefreshError } from '../src/features/entryWriteError';
import { CalendarDialog } from '../src/features/insights/CalendarDialog';
import { t } from '../src/i18n';
import { light } from '../src/theme';

it('retains the original date and deleted value through Calendar refresh-only recovery', async () => {
  const change = vi.fn().mockRejectedValueOnce(new EntryRefreshError()).mockResolvedValue(undefined),
    close = vi.fn();
  mocks.app = { ...mocks.app, entries: [record(root.id, 5)], changeEntry: change };
  await render(
    <CalendarDialog initialDate="2026-09-08" calendarHabits={[root]} color={light.accent} onClose={close} />,
  );
  await act(async () => native('Modal').props.onShow());
  await act(async () => native('Timeline').props.onSelectDate('2026-09-08'));
  await act(async () => native('Editor').props.onClear());
  expect(native('Editor').props.locked).toBe(true);
  await act(async () =>
    native('Editor').props.setEditor((current: Record<string, unknown>) => ({
      ...current,
      date: '2026-09-07',
      value: '99',
    })),
  );
  await act(async () => native('Timeline').props.onSelectDate('2026-09-07'));
  expect(native('Editor').props.editor.date).toBe('2026-09-08');
  expect(native('Editor').props.editor.value).toBe('5');
  await act(async () => native('Editor').props.onSave());
  expect(change.mock.calls).toEqual([
    [root.id, '2026-09-08', null],
    [root.id, '2026-09-08', null],
  ]);
  expect(renderer.root.findAllByType('Editor' as React.ElementType)).toHaveLength(0);
  expect(close).not.toHaveBeenCalled();
});

it('keeps Calendar dismissal and duplicate writes blocked until a pending save completes', async () => {
  let complete = () => {};
  const change = vi.fn(
      () =>
        new Promise<void>(resolve => {
          complete = resolve;
        }),
    ),
    close = vi.fn();
  mocks.app = { ...mocks.app, changeEntry: change };
  await render(
    <CalendarDialog initialDate="2026-09-08" calendarHabits={[root, child]} color={light.accent} onClose={close} />,
  );
  await act(async () => native('Modal').props.onShow());
  await act(async () => native('Timeline').props.onSelectDate('2026-09-08'));
  await act(async () =>
    native('Editor').props.setEditor((current: Record<string, unknown>) => ({ ...current, value: '2' })),
  );
  let pending: Promise<void>;
  await act(async () => {
    pending = native('Editor').props.onSave();
  });
  expect(native('Editor').props.saving).toBe(true);
  expect(button(child.name).props.disabled).toBe(true);
  await act(async () => {
    void native('Editor').props.onSave();
    native('Modal').props.onRequestClose();
    native('Editor').props.setEditor(null);
  });
  expect(change).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  expect(native('Editor')).toBeDefined();
  await act(async () => {
    complete();
    await pending!;
  });
  expect(renderer.root.findAllByType('Editor' as React.ElementType)).toHaveLength(0);
  await act(async () => native('Modal').props.onRequestClose());
  expect(close).toHaveBeenCalledOnce();
});

it('keeps Calendar activity-mode edits in the original duration units and rejects invalid drafts', async () => {
  const duration = { ...root, type: 'duration' as const },
    close = vi.fn();
  mocks.app = { ...mocks.app, habits: [duration], entries: [record(root.id, 3600)] };
  await render(
    <CalendarDialog
      booleanView
      initialDate="2026-09-08"
      calendarHabits={[duration]}
      color={light.accent}
      onClose={close}
    />,
  );
  await act(async () => native('Modal').props.onShow());
  expect(native('Timeline').props.habit.type).toBe('boolean');
  await act(async () => native('Timeline').props.onSelectDate('2026-09-08'));
  expect(native('Editor').props.habit.type).toBe('duration');
  expect(native('Editor').props.editor).toMatchObject({ unit: 'hours', value: '1' });
  await act(async () =>
    native('Editor').props.setEditor((current: Record<string, unknown>) => ({ ...current, value: 'invalid' })),
  );
  await act(async () => native('Editor').props.onSave());
  expect(mocks.alert).toHaveBeenCalledWith(t('invalidNumber'));
  expect(mocks.app.changeEntry).not.toHaveBeenCalled();
  await act(async () => native('Modal').props.onRequestClose());
  expect(close).not.toHaveBeenCalled();
  expect(renderer.root.findAllByType('Editor' as React.ElementType)).toHaveLength(0);
});

it.each(['future', 'archived'] as const)('rejects %s dates or habits at the Calendar editor boundary', async reason => {
  const habit = reason === 'archived' ? { ...root, archivedAt: '2026-09-01' } : root;
  mocks.app = { ...mocks.app, habits: [habit] };
  await render(
    <CalendarDialog initialDate="2026-09-08" calendarHabits={[habit]} color={light.accent} onClose={vi.fn()} />,
  );
  await act(async () => native('Modal').props.onShow());
  await act(async () => native('Timeline').props.onSelectDate(reason === 'future' ? '2026-09-09' : '2026-09-08'));
  expect(renderer.root.findAllByType('Editor' as React.ElementType)).toHaveLength(0);
  expect(mocks.app.changeEntry).not.toHaveBeenCalled();
});
