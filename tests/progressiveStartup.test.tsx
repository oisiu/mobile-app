import { mocks, current, entryHabit, record, renderer, deferred, mount } from './providerHarness';
import { act } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { addDays } from '../src/utils/dates';
import { todayLocal } from '../src/domain/entries';
import type { Entry } from '../src/domain/types';
import { covered } from '../src/features/provider/historyLoader';

afterEach(() => {
  vi.useRealTimers();
});
const today = todayLocal(),
  cutoff = addDays(today, -59),
  old = addDays(today, -60);
const recent = { ...record, localDate: today },
  historic = { ...record, id: 'historic', localDate: old };
async function start(probe = Promise.resolve<string | null>(old)) {
  await act(async () => renderer.unmount());
  vi.useFakeTimers();
  mocks.habits.mockResolvedValue([entryHabit]);
  mocks.entries.mockReset().mockResolvedValueOnce([recent]);
  mocks.lastEntryThrough.mockReset().mockReturnValueOnce(probe).mockResolvedValue(null);
  await act(async () => {
    mount();
  });
}
async function tick() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(16);
  });
}

it('opens on 60 days and keeps a concurrent check when older records arrive', async () => {
  await start();
  expect(current.ready).toBe(true);
  expect(mocks.entries).toHaveBeenCalledExactlyOnceWith(cutoff, '9999-12-31');
  expect(current.entries).toEqual([recent]);
  expect(covered(current.gaps, old)).toBe(false);
  expect(covered(current.gaps, cutoff, today)).toBe(true);
  const read = deferred<Entry[]>();
  mocks.entries
    .mockReturnValueOnce(read.promise)
    .mockResolvedValueOnce([recent])
    .mockResolvedValueOnce([{ ...recent, value: 3 }]);
  await tick();
  expect(mocks.entries).toHaveBeenLastCalledWith(addDays(old, -89), old);
  await act(async () => {
    const save = current.changeEntry(entryHabit.id, today, 3);
    await Promise.resolve();
    read.resolve([historic]);
    await save;
  });
  expect(current.gaps).toEqual([]);
  expect(current.entries).toEqual(expect.arrayContaining([historic, { ...recent, value: 3 }]));
  expect(current.entries).toHaveLength(2);
});

it('applies edits to the final history even when staged batches predate the edit', async () => {
  await start();
  const earlier = { ...historic, id: 'earlier', localDate: addDays(old, -110) };
  mocks.lastEntryThrough.mockResolvedValueOnce(earlier.localDate);
  mocks.entries
    .mockResolvedValueOnce([historic])
    .mockResolvedValueOnce([recent])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([earlier]);
  await tick();
  expect(current.gaps.length).toBe(1);
  await act(async () => current.changeEntry(entryHabit.id, today, null));
  await tick();
  expect(current.gaps).toHaveLength(0);
  expect(current.entries).toHaveLength(2);
  expect(current.entries).toEqual(expect.arrayContaining([historic, earlier]));
});

it('prioritizes a distant requested date, preserves the intervening gap and retries failed history', async () => {
  await start();
  const far = { ...historic, id: 'far', localDate: addDays(old, -1200) };
  const cancel = current.requestHistory(far.localDate, far.localDate);
  mocks.entries
    .mockResolvedValueOnce([far])
    .mockRejectedValueOnce(new Error('interrupted'))
    .mockResolvedValueOnce([historic]);
  await tick();
  expect(mocks.entries).toHaveBeenLastCalledWith(addDays(far.localDate, -89), far.localDate);
  expect(covered(current.gaps, far.localDate)).toBe(true);
  expect(covered(current.gaps, far.localDate, today)).toBe(false);
  cancel?.();
  await tick();
  expect(current.historyFailed).toBe(true);
  expect(current.ready).toBe(true);
  expect(current.entries).toContainEqual(far);
  await act(async () => {
    current.retryHistory();
    current.retryHistory();
  });
  await tick();
  expect(current.historyFailed).toBe(false);
  expect(current.gaps).toHaveLength(0);
  expect(current.entries).toHaveLength(3);
  expect(mocks.entries).toHaveBeenCalledTimes(4);
});

it('discards staged history on a full publication and never resurrects deleted records', async () => {
  await start();
  mocks.lastEntryThrough.mockResolvedValueOnce(addDays(old, -100));
  mocks.entries.mockResolvedValueOnce([historic]).mockResolvedValueOnce([]);
  await tick();
  await act(async () => current.refresh());
  await tick();
  expect(current.gaps).toHaveLength(0);
  expect(current.entries).toEqual([]);
  expect(mocks.entries).toHaveBeenCalledTimes(3);
});

it('keeps recent dates usable when the history probe fails and completes on retry', async () => {
  const failed = deferred<string | null>();
  const starting = start(failed.promise);
  failed.promise.catch(() => {});
  failed.reject(new Error('unavailable'));
  await starting;
  expect(current.ready).toBe(true);
  expect(current.historyFailed).toBe(true);
  expect(covered(current.gaps, old)).toBe(false);
  mocks.entries.mockResolvedValueOnce([historic]);
  await act(async () => current.retryHistory());
  await tick();
  expect(current.gaps).toEqual([]);
  expect(current.entries).toContainEqual(historic);
});

it('skips background work for short histories', async () => {
  await start(Promise.resolve(null));
  await tick();
  expect(current.gaps).toEqual([]);
  expect(mocks.entries).toHaveBeenCalledOnce();
});

it('rejects unloaded edits and move targets even if a stale handler bypasses the placeholder', async () => {
  await start();
  await expect(current.changeEntry('root', old, 3)).rejects.toThrow();
  await expect(current.changeBranchDay('root', today, [recent], [{ id: recent.id, value: 3 }], old)).rejects.toThrow();
  expect(mocks.saveEntry).not.toHaveBeenCalled();
  expect(mocks.editBranchDay).not.toHaveBeenCalled();
});

it('retains the indexed snapshot and background work when editing only habit metadata', async () => {
  await start();
  const entries = current.entries,
    gaps = current.gaps;
  const renamed = { ...entryHabit, name: 'Updated', isHidden: true };
  mocks.habits.mockResolvedValueOnce([renamed]);
  await act(async () => current.refresh('habits'));
  expect(current.habits).toEqual([renamed]);
  expect(current.entries).toBe(entries);
  expect(current.gaps).toBe(gaps);
  expect(mocks.entries).toHaveBeenCalledOnce();
  mocks.entries.mockResolvedValueOnce([historic]);
  await tick();
  expect(current.habits).toEqual([renamed]);
  expect(current.entries).toContainEqual(historic);
});
it('reloads history for structural changes and recovery after a failed metadata read', async () => {
  await start();
  mocks.habits.mockRejectedValueOnce(new Error('failed'));
  await act(async () => {
    await expect(current.refresh('habits')).rejects.toThrow('failed');
  });
  mocks.entries.mockResolvedValueOnce([historic, recent]);
  await act(async () => current.refresh('habits'));
  expect(current.gaps).toEqual([]);
  expect(current.entries).toEqual([historic, recent]);
  mocks.habits.mockResolvedValueOnce([]);
  mocks.entries.mockResolvedValueOnce([]);
  await act(async () => current.refresh('habits'));
  expect(current.entries).toEqual([]);
});
it('loads a visible day before a later request for years of history', async () => {
  await start();
  const date = addDays(old, -700);
  current.requestHistory(date, date);
  current.requestHistory(addDays(old, -900), today);
  mocks.entries.mockResolvedValueOnce([]);
  await tick();
  expect(mocks.entries).toHaveBeenLastCalledWith(addDays(date, -89), date);
  expect(covered(current.gaps, date)).toBe(true);
});

it('restarts progressive loading on restore without a full history read', async () => {
  vi.useFakeTimers();
  mocks.entries.mockReset().mockResolvedValueOnce([recent]).mockResolvedValueOnce([historic]);
  mocks.lastEntryThrough.mockResolvedValueOnce(old).mockResolvedValue(null);
  await act(async () => current.refresh('restore'));
  expect(mocks.entries).toHaveBeenCalledExactlyOnceWith(cutoff, '9999-12-31');
  expect(covered(current.gaps, old)).toBe(false);
  await tick();
  expect(current.gaps).toEqual([]);
  expect(current.entries).toContainEqual(historic);
});
