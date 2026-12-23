import { mocks, current, entryHabit, record, snapshots, renderer, deferred, mount } from './providerHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { Entry, Habit } from '../src/domain/types';

it('starts both refresh reads together and never publishes a mixed snapshot', async () => {
  const habits = deferred<Habit[]>(),
    entries = deferred<Entry[]>();
  mocks.habits.mockReturnValueOnce(habits.promise);
  mocks.entries.mockReturnValueOnce(entries.promise);
  const start = snapshots.length;
  let refresh!: Promise<void>;
  await act(async () => {
    refresh = current.refresh();
    await Promise.resolve();
  });
  expect(mocks.habits).toHaveBeenCalledTimes(2);
  expect(mocks.entries).toHaveBeenCalledTimes(2);
  const nextHabits = [{ id: 'new' }] as Habit[],
    nextEntries = [{ habitId: 'new' }] as Entry[];
  await act(async () => habits.resolve(nextHabits));
  expect(snapshots).toHaveLength(start);
  await act(async () => {
    entries.resolve(nextEntries);
    await refresh;
  });
  expect(snapshots.slice(start)).toEqual([{ habits: nextHabits, entries: nextEntries }]);
});
it('keeps the previous snapshot if either refresh read fails', async () => {
  const before = { habits: current.habits, entries: current.entries };
  mocks.habits.mockResolvedValueOnce([{ id: 'partial' }]);
  mocks.entries.mockRejectedValueOnce(new Error('read failed'));
  await act(async () => {
    await expect(current.refresh()).rejects.toThrow('read failed');
  });
  expect(current.habits).toBe(before.habits);
  expect(current.entries).toBe(before.entries);
});

it.each(['open', 'migrate', 'entries'] as const)(
  'recovers from %s startup failure and blocks duplicate retries',
  async stage => {
    await act(async () => renderer.unmount());
    mocks[stage].mockRejectedValueOnce(new Error('startup failure'));
    await act(async () => {
      mount();
    });
    expect(current.ready).toBe(false);
    expect(current.error).toBe('startup failure');
    if (stage !== 'open') expect(mocks.close).toHaveBeenCalled();
    const pending = deferred<Entry[]>();
    mocks.entries.mockReturnValueOnce(pending.promise);
    const opens = mocks.open.mock.calls.length;
    let retry!: Promise<void>;
    await act(async () => {
      retry = current.retryStartup();
      await current.retryStartup();
    });
    expect(mocks.open).toHaveBeenCalledTimes(opens + 1);
    expect(current.ready).toBe(false);
    expect(current.error).toBeNull();
    await act(async () => {
      pending.resolve([]);
      await retry;
    });
    expect(current.ready).toBe(true);
    expect(current.error).toBeNull();
  },
);
it('waits for the complete initial snapshot before becoming ready', async () => {
  await act(async () => renderer.unmount());
  const pending = deferred<Entry[]>();
  mocks.entries.mockReturnValueOnce(pending.promise);
  mocks.habits.mockResolvedValueOnce([{ id: 'loaded' }]);
  await act(async () => {
    mount();
  });
  expect(current.ready).toBe(false);
  expect(current.repo).toBeNull();
  expect(current.habits).toEqual([]);
  await act(async () => pending.resolve([{ habitId: 'loaded' }] as Entry[]));
  expect(current.ready).toBe(true);
  expect(current.habits).toEqual([{ id: 'loaded' }]);
  expect(current.entries).toEqual([{ habitId: 'loaded' }]);
});

it('serializes concurrent refreshes so every caller reads after the previous publication', async () => {
  const firstHabits = deferred<Habit[]>(),
    firstEntries = deferred<Entry[]>(),
    secondEntries = deferred<Entry[]>();
  const oldHabits = [{ ...entryHabit, name: 'Earlier' }],
    newHabits = [{ ...entryHabit, name: 'Latest' }];
  mocks.habits.mockReturnValueOnce(firstHabits.promise).mockResolvedValueOnce(newHabits);
  mocks.entries.mockReturnValueOnce(firstEntries.promise).mockReturnValueOnce(secondEntries.promise);
  const start = snapshots.length;
  let first!: Promise<void>, second!: Promise<void>;
  await act(async () => {
    first = current.refresh();
    second = current.refresh();
    await Promise.resolve();
  });
  expect(mocks.habits).toHaveBeenCalledTimes(2);
  expect(mocks.entries).toHaveBeenCalledTimes(2);
  await act(async () => {
    firstHabits.resolve(oldHabits);
    firstEntries.resolve([record]);
    await first;
  });
  expect(current.habits).toEqual(oldHabits);
  expect(current.entries).toEqual([record]);
  await act(async () => {
    secondEntries.resolve([{ ...record, value: 9 }]);
    await second;
  });
  expect(mocks.habits).toHaveBeenCalledTimes(3);
  expect(mocks.entries).toHaveBeenCalledTimes(3);
  expect(current.habits).toEqual(newHabits);
  expect(current.entries).toEqual([{ ...record, value: 9 }]);
  expect(snapshots.slice(start)).toEqual([
    { habits: oldHabits, entries: [record] },
    { habits: newHabits, entries: [{ ...record, value: 9 }] },
  ]);
});

it('continues queued refreshes after an earlier read fails', async () => {
  const firstEntries = deferred<Entry[]>();
  mocks.entries.mockReturnValueOnce(firstEntries.promise).mockResolvedValueOnce([record]);
  mocks.habits.mockResolvedValue([entryHabit]);
  let first!: Promise<void>, second!: Promise<void>;
  await act(async () => {
    first = current.refresh();
    second = current.refresh();
    await Promise.resolve();
  });
  const failed = expect(first).rejects.toThrow('Read failed');
  await act(async () => {
    firstEntries.reject(new Error('Read failed'));
    await failed;
    await second;
  });
  expect(current.entries).toEqual([record]);
  expect(current.habits).toEqual([entryHabit]);
});

it('publishes the known empty state after deletion without a fallible second read', async () => {
  mocks.habits.mockResolvedValueOnce([entryHabit]);
  mocks.entries.mockResolvedValueOnce([record]);
  await act(async () => current.refresh());
  expect(current.entries).toHaveLength(1);
  mocks.habits.mockClear();
  mocks.entries.mockClear();
  await act(async () => current.refresh('deleted'));
  expect(current.entries).toEqual([]);
  expect(current.habits).toEqual([]);
  expect(current.gaps).toEqual([]);
  expect(mocks.habits).not.toHaveBeenCalled();
  expect(mocks.entries).not.toHaveBeenCalled();
});
