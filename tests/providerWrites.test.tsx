import { mocks, current, entryHabit, record, deferred } from './providerHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { t } from '../src/i18n';

it('refreshes the snapshot even when a requested entry value is already stored', async () => {
  mocks.habits.mockResolvedValue([entryHabit]);
  mocks.entries.mockResolvedValue([record]);
  await act(async () => current.changeEntry('root', record.localDate, 2));
  expect(current.entries).toEqual([record]);
  expect(mocks.saveEntry).not.toHaveBeenCalled();
  expect(mocks.clearEntry).not.toHaveBeenCalled();
});
it.each([2, null])('retries only snapshot publication after a committed entry change to %s', async value => {
  mocks.habits.mockResolvedValue([entryHabit]);
  const before = value === null ? [record] : [],
    after = value === null ? [] : [record];
  mocks.entries.mockResolvedValueOnce(before).mockRejectedValueOnce(new Error('Read failed')).mockResolvedValue(after);
  await act(async () => {
    await expect(current.changeEntry('root', record.localDate, value)).rejects.toMatchObject({
      name: 'EntryRefreshError',
    });
  });
  expect(current.toast).toBeNull();
  await act(async () => current.changeEntry('root', record.localDate, value));
  expect(value === null ? mocks.clearEntry : mocks.saveEntry).toHaveBeenCalledOnce();
  expect(current.entries).toEqual(after);
  expect(current.toast).not.toBeNull();
});
it.each(['edit', 'clear', 'move'] as const)(
  'does not repeat a committed branch %s after repeated refresh failures',
  async action => {
    const destination = action === 'move' ? '2026-10-14' : record.localDate,
      value = action === 'clear' ? null : 3;
    const edits = [{ id: record.id, value }],
      after = value === null ? [] : [{ ...record, value, localDate: destination }];
    mocks.entries
      .mockRejectedValueOnce(new Error('First read failed'))
      .mockRejectedValueOnce(new Error('Second read failed'))
      .mockResolvedValue(after);
    for (let attempt = 0; attempt < 2; attempt++)
      await act(async () => {
        await expect(
          current.changeBranchDay('root', record.localDate, [record], edits, destination),
        ).rejects.toMatchObject({ name: 'EntryRefreshError' });
      });
    expect(mocks.editBranchDay).toHaveBeenCalledOnce();
    expect(current.toast).toBeNull();
    await act(async () => current.changeBranchDay('root', record.localDate, [record], edits, destination));
    expect(mocks.editBranchDay).toHaveBeenCalledOnce();
    expect(current.entries).toEqual(after);
    expect(current.toast).not.toBeNull();
  },
);
it('retries a branch write failure instead of incorrectly treating it as committed', async () => {
  mocks.editBranchDay.mockRejectedValueOnce(new Error('Write failed'));
  await act(async () => {
    await expect(
      current.changeBranchDay('root', record.localDate, [record], [{ id: record.id, value: 3 }], record.localDate),
    ).rejects.toThrow('Write failed');
  });
  await act(async () =>
    current.changeBranchDay('root', record.localDate, [record], [{ id: record.id, value: 3 }], record.localDate),
  );
  expect(mocks.editBranchDay).toHaveBeenCalledTimes(2);
});

it.each(['BRANCH_DAY_CHANGED', 'BRANCH_CONFLICT', 'BRANCH_DATE', 'BRANCH_VALUE'] as const)(
  'translates a %s rejection without marking the write committed',
  async code => {
    mocks.editBranchDay.mockRejectedValueOnce(new Error(code));
    await act(async () => {
      await expect(
        current.changeBranchDay('root', record.localDate, [record], [{ id: record.id, value: 3 }], record.localDate),
      ).rejects.toThrow(
        t(
          (
            {
              BRANCH_DAY_CHANGED: 'branchChangedError',
              BRANCH_CONFLICT: 'branchConflictHelp',
              BRANCH_DATE: 'branchDateError',
              BRANCH_VALUE: 'invalidNumber',
            } as const
          )[code],
        ),
      );
    });
    expect(current.toast).toBeNull();
    await act(async () =>
      current.changeBranchDay('root', record.localDate, [record], [{ id: record.id, value: 3 }], record.localDate),
    );
    expect(mocks.editBranchDay).toHaveBeenCalledTimes(2);
  },
);

it('saves a fresh check after a failed refresh followed by clearing that day', async () => {
  const checked = { ...record, value: 1 };
  mocks.entries
    .mockResolvedValueOnce([])
    .mockRejectedValueOnce(new Error('Read failed'))
    .mockResolvedValueOnce([checked])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([checked]);
  await act(async () => {
    await expect(current.changeEntry('root', record.localDate, 1)).rejects.toMatchObject({ name: 'EntryRefreshError' });
    await current.changeEntry('root', record.localDate, null);
    await current.changeEntry('root', record.localDate, 1);
  });
  expect(mocks.saveEntry).toHaveBeenCalledTimes(2);
  expect(mocks.clearEntry).toHaveBeenCalledOnce();
  expect(current.entries).toEqual([checked]);
});

it('serializes independent checks and keeps unaffected dates without a full reload', async () => {
  const older = { ...record, id: 'old', localDate: '2025-01-03' };
  const second = { ...record, id: 'second', habitId: 'second' };
  mocks.habits.mockResolvedValue([entryHabit, { ...entryHabit, id: 'second' }]);
  mocks.entries.mockResolvedValueOnce([older]);
  await act(async () => current.refresh());
  const habits = current.habits;
  mocks.habits.mockClear();
  mocks.entries
    .mockClear()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([record])
    .mockResolvedValueOnce([record])
    .mockResolvedValueOnce([record, second]);
  const gate = deferred<void>();
  mocks.saveEntry.mockReturnValueOnce(gate.promise);
  let both!: Promise<void[]>;
  await act(async () => {
    both = Promise.all([
      current.changeEntry('root', record.localDate, 2),
      current.changeEntry('second', record.localDate, 2),
    ]);
  });
  expect(mocks.saveEntry).toHaveBeenCalledOnce();
  await act(async () => {
    gate.resolve();
    await both;
  });
  expect(mocks.saveEntry).toHaveBeenCalledTimes(2);
  expect(mocks.habits).not.toHaveBeenCalled();
  expect(current.habits).toBe(habits);
  expect(current.entries).toEqual([older, record, second]);
  expect(current.entries[0]).toBe(older);
  for (const args of mocks.entries.mock.calls) expect(args).toEqual([record.localDate, record.localDate]);
});

it('publishes both dates of a move together and preserves other days', async () => {
  const older = { ...record, id: 'old', localDate: '2025-01-03' };
  const moved = { ...record, localDate: '2026-10-12' };
  mocks.entries.mockResolvedValueOnce([older, record]);
  await act(async () => current.refresh());
  mocks.entries.mockClear().mockResolvedValueOnce([]).mockResolvedValueOnce([moved]);
  await act(async () =>
    current.changeBranchDay('root', record.localDate, [record], [{ id: record.id, value: 2 }], moved.localDate),
  );
  expect(mocks.entries.mock.calls).toEqual([
    [record.localDate, record.localDate],
    [moved.localDate, moved.localDate],
  ]);
  expect(current.entries).toEqual([older, moved]);
});

it('allows a queued write to proceed after the preceding write fails', async () => {
  mocks.saveEntry.mockRejectedValueOnce(new Error('Write failed'));
  await act(async () => {
    const first = current.changeEntry('root', record.localDate, 1);
    const second = current.changeEntry('second', record.localDate, 1);
    await expect(first).rejects.toThrow('Write failed');
    await second;
  });
  expect(mocks.saveEntry).toHaveBeenCalledTimes(2);
});
