import { createHistoryLoader, covered } from '../src/features/provider/historyLoader';
import { buildFrequency } from '../src/domain/frequency';
import { buildTimelineBuckets } from '../src/domain/chartTimeline';
import { buildHistorySeries } from '../src/domain/history';
import { calendarActivity } from '../src/domain/calendarActivity';
import { addDays } from '../src/utils/dates';
import { buildInsightsOverview } from '../src/domain/insightsOverview';
import { detailProgress } from '../src/domain/habitProgress';
import { strengthSummary } from '../src/domain/habitStrength';
import { booleanAnalysis } from '../src/domain/booleanAnalysis';
import { describe, expect, it, vi } from 'vitest';
import type { TreeDraftCreate, TreeDraftUpdate } from '../src/data/repository';
import type { ActivityEntry, Entry, ExportData, Habit } from '../src/domain/types';
import { validateImport } from '../src/domain/import';
import { buildTree } from '../src/domain/tree';
import { flatten, fromNode, type DraftNode } from '../src/features/habitEditor/draftTree';
import { openTestRepository } from './support/testDatabase';

vi.mock('expo-sqlite', () => ({}));

const now = '2025-01-01T00:00:00.000Z';
const date = '2025-01-01';

const habit = (id: string, parentId: string | null = null, sortOrder = 0, isGeneral = false): Habit => ({
  id,
  parentId,
  sortOrder,
  isGeneral,
  name: id,
  emoji: '•',
  type: 'number',
  archivedAt: null,
  createdAt: now,
  updatedAt: now,
});

const entry = (id: string, habitId: string, localDate = date): Entry => ({
  id,
  habitId,
  value: 5,
  localDate,
  occurredAt: now,
  timezone: 'UTC',
  createdAt: now,
  updatedAt: now,
});

const doc = (habits: Habit[], entries: Entry[] = []): ExportData => ({ version: 1, exportedAt: now, habits, entries });

/** root → General + first + second(→ General + nested), with one record on each leaf. */
const branch = () =>
  doc(
    [
      habit('root'),
      habit('root-general', 'root', -1, true),
      habit('first', 'root', 0),
      habit('second', 'root', 1),
      habit('second-general', 'second', -1, true),
      habit('nested', 'second', 0),
    ],
    [entry('direct', 'root-general'), entry('first-record', 'first'), entry('nested-record', 'nested')],
  );

async function seeded(data = branch()) {
  const opened = await openTestRepository();
  await opened.repo.import(data);
  return opened;
}

const ids = (habits: Habit[]) => habits.map(item => item.id).sort();
const owners = (entries: Entry[]) => Object.fromEntries(entries.map(item => [item.id, item.habitId]));

describe('Entry clearing', () => {
  it('removes only the selected leaf record for that date', async () => {
    const { repo } = await seeded({
      ...branch(),
      entries: [...branch().entries, entry('first-other-day', 'first', '2025-01-02')],
    });
    await repo.clearEntry('first', date);
    expect(owners(await repo.entries())).toEqual({
      direct: 'root-general',
      'first-other-day': 'first',
      'nested-record': 'nested',
    });
  });

  it('removes a parent’s direct record from General and keeps descendant records', async () => {
    const { repo } = await seeded();
    await repo.clearEntry('root', date);
    expect(owners(await repo.entries())).toEqual({ 'first-record': 'first', 'nested-record': 'nested' });
  });
});

describe('Habit removal', () => {
  it('cascades through the subtree and closes the gap in sibling order', async () => {
    const { repo } = await seeded();
    await repo.remove('first');
    const habits = await repo.habits();
    expect(ids(habits)).toEqual(['nested', 'root', 'root-general', 'second', 'second-general']);
    expect(habits.find(item => item.id === 'second')?.sortOrder).toBe(0);
    expect(owners(await repo.entries())).toEqual({ direct: 'root-general', 'nested-record': 'nested' });
  });

  it('returns General records to a parent that lost its last child', async () => {
    const { repo } = await seeded();
    await repo.saveEntry({ habitId: 'second', value: 3, localDate: '2025-01-02' });
    await repo.remove('nested');
    const habits = await repo.habits();
    expect(ids(habits)).toEqual(['first', 'root', 'root-general', 'second']);
    expect((await repo.entries()).filter(item => item.habitId === 'second').map(item => item.value)).toEqual([3]);
    expect(() => validateImport(doc(habits, []))).not.toThrow();
  });

  it('ignores an unknown habit', async () => {
    const { repo } = await seeded();
    const before = await repo.export();
    await repo.remove('missing');
    expect((await repo.export()).habits).toEqual(before.habits);
  });

  it('rolls back the deletion when a follow-up write fails', async () => {
    const { repo, db } = await seeded();
    const before = await repo.export();
    const run = db.runAsync;
    const failure = vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
      if (sql.startsWith('UPDATE habits SET sort_order')) throw new Error('Synthetic removal failure');
      return run(sql, params);
    });
    await expect(repo.remove('first')).rejects.toThrow('Synthetic removal failure');
    failure.mockRestore();
    const after = await repo.export();
    expect(after.habits).toEqual(before.habits);
    expect(after.entries).toEqual(before.entries);
  });
});

describe('Hierarchy save deletions', () => {
  const rootUpdate = { id: 'root', name: 'root', emoji: '•' };

  it('deletes a staged subtree, reorders siblings and keeps unrelated records', async () => {
    const { repo } = await seeded();
    await repo.editTree('root', [rootUpdate], [], ['first']);
    const habits = await repo.habits();
    expect(ids(habits)).toEqual(['nested', 'root', 'root-general', 'second', 'second-general']);
    expect(habits.find(item => item.id === 'second')?.sortOrder).toBe(0);
    expect(owners(await repo.entries())).toEqual({ direct: 'root-general', 'nested-record': 'nested' });
  });

  it('treats a nested selection as part of its deleted ancestor', async () => {
    const { repo } = await seeded();
    await repo.editTree('root', [rootUpdate], [], ['nested', 'second']);
    expect(ids(await repo.habits())).toEqual(['first', 'root', 'root-general']);
  });

  it('collapses General when every real child is deleted', async () => {
    const { repo } = await seeded();
    await repo.editTree('root', [rootUpdate], [], ['first', 'second']);
    expect(ids(await repo.habits())).toEqual(['root']);
    expect(owners(await repo.entries())).toEqual({ direct: 'root' });
  });

  it('rejects deleting the root, foreign habits and attachments into deleted branches', async () => {
    const { repo } = await seeded({ ...branch(), habits: [...branch().habits, habit('other', null, 1)] });
    const before = await repo.export();
    await expect(repo.editTree('root', [], [], ['root'])).rejects.toThrow('Invalid subtree deletion');
    await expect(repo.editTree('root', [], [], ['other'])).rejects.toThrow('Invalid subtree deletion');
    await expect(
      repo.editTree('root', [], [], ['second'], [{ id: 'other', parentKey: 'second', expectedParentId: null }]),
    ).rejects.toThrow('Deleted attachment destination');
    expect((await repo.export()).habits).toEqual(before.habits);
  });
});

it('preserves the visible draft order and archived sibling position when adding a child', async () => {
  const data = branch();
  data.habits.push({ ...habit('archived', 'root', 1), archivedAt: now });
  data.habits.find(item => item.id === 'second')!.sortOrder = 2;
  const { repo } = await seeded(data);
  const habits = await repo.habits();
  const nodes = buildTree(habits)[0].children.map(fromNode);
  const added: DraftNode = { key: 'new', name: 'New', emoji: '✨', color: null, calendarThreshold: null, children: [] };
  const updates: TreeDraftUpdate[] = [],
    creates: TreeDraftCreate[] = [];
  flatten([...nodes, added], 'root', updates, creates, habits);
  await repo.editTree('root', updates, creates, []);

  const stored = await repo.habits();
  expect(buildTree(stored)[0].children.map(child => child.name)).toEqual(['first', 'second', 'New']);
  expect(
    stored.filter(item => item.parentId === 'root' && !item.isGeneral).map(({ name, sortOrder }) => [name, sortOrder]),
  ).toEqual([
    ['first', 0],
    ['archived', 1],
    ['second', 2],
    ['New', 3],
  ]);
});

it('preserves exact imported names when saving unrelated hierarchy edits', async () => {
  const data = branch();
  data.habits.find(item => item.id === 'root')!.name = '  Original root  ';
  data.habits.find(item => item.id === 'first')!.name = '   ';
  const { repo } = await seeded(data);
  await repo.editTree(
    'root',
    [
      { id: 'root', name: '  Original root  ', emoji: '•', color: 'blue' },
      { id: 'first', name: '   ', emoji: '•' },
      { id: 'second', name: '  Renamed child  ', emoji: '•' },
    ],
    [],
    [],
  );
  const saved = new Map((await repo.habits()).map(item => [item.id, item]));
  expect(saved.get('root')).toMatchObject({ name: '  Original root  ', color: 'blue' });
  expect(saved.get('first')!.name).toBe('   ');
  expect(saved.get('second')!.name).toBe('Renamed child');
});

describe('Root creation through a hierarchy save', () => {
  const input = { name: 'New', emoji: '✨', type: 'number' as const, parentId: null };
  const child = { key: 'child', parentKey: '__new_root__', name: 'Child', emoji: '✨' };

  it('creates the root with its preferences and children in one write', async () => {
    const { repo } = await openTestRepository();
    const id = await repo.createTree({ ...input, color: 'blue', hideFromOverview: true }, [], [child], []);
    const habits = await repo.habits();
    expect(habits.find(item => item.id === id)).toMatchObject({ color: 'blue', hideFromOverview: true, sortOrder: 0 });
    expect(
      habits
        .filter(item => item.parentId === id)
        .map(item => item.name)
        .sort(),
    ).toEqual(['Child', 'General']);
    expect(() => validateImport(doc(habits))).not.toThrow();
  });

  it('rejects non-root input and non-boolean visibility without writing', async () => {
    const { repo } = await seeded();
    const before = await repo.export();
    await expect(repo.createTree({ ...input, parentId: 'root' }, [], [child], [])).rejects.toThrow('Invalid root');
    await expect(repo.createTree({ ...input, isHidden: 'yes' as unknown as boolean }, [], [child], [])).rejects.toThrow(
      'Invalid visibility',
    );
    expect((await repo.export()).habits).toEqual(before.habits);
  });
});

it('validates single entry writes without fetching the entire hierarchy', async () => {
  const { repo } = await seeded();
  const habits = vi.spyOn(repo, 'habits');
  await repo.saveEntry({ habitId: 'second', localDate: date, value: 17 });
  expect((await repo.entries(date, date)).find(item => item.habitId === 'second-general')?.value).toBe(17);
  await repo.clearEntry('second', date);
  expect(habits).not.toHaveBeenCalled();
  expect((await repo.entries(date, date)).some(item => item.habitId === 'second-general')).toBe(false);
  await expect(repo.saveEntry({ habitId: 'missing', localDate: date, value: 1 })).rejects.toThrow('Habit not found');
});

it('reconstructs ten years of SQLite history exactly after jumping to an older range', async () => {
  const today = '2025-01-01',
    cutoff = addDays(today, -59);
  const data = branch();
  data.entries = Array.from({ length: 3653 }, (_, i) => ({
    ...entry('e' + i, i % 3 === 0 ? 'nested' : i % 3 === 1 ? 'first' : 'root-general', addDays(today, -i)),
    value: i === 121 ? 0 : 1,
  }));
  const { repo } = await seeded(data);
  const habits = await repo.habits();
  const recent = await repo.activity(cutoff, today);
  expect(recent).toHaveLength(60);
  const latest = await repo.lastEntryThrough(addDays(cutoff, -1));
  expect(latest).toBe(addDays(today, -60));
  const loader = createHistoryLoader(repo, latest!);
  const leap = '2016-02-29';
  const stop = loader.request({ from: leap, to: leap });
  let snapshot = await loader.step(recent);
  expect(covered(snapshot!.gaps, leap)).toBe(true);
  expect(covered(snapshot!.gaps, leap, today)).toBe(false);
  stop();
  const whole = (await repo.export()).entries;
  expect(whole).toHaveLength(3653);
  for (let i = 0; i < 50 && snapshot!.gaps.length; i++) {
    const next = await loader.step(snapshot!.entries);
    if (next) snapshot = next;
  }
  expect(snapshot!.gaps).toEqual([]);
  const loaded = snapshot!.entries;
  const byDay = (rows: ActivityEntry[]) => new Map(rows.map(e => [e.localDate, e]));
  expect(byDay(loaded)).toEqual(byDay(whole.map(({ habitId, localDate, value }) => ({ habitId, localDate, value }))));
  expect(loaded).toHaveLength(whole.length);
  const root = habits.find(h => h.id === 'root')!;
  const months = buildTimelineBuckets('month', today, 121);
  const stats = (entries: ActivityEntry[]) => {
    const activity = booleanAnalysis(habits, entries, root.id);
    return [
      detailProgress(root, [], habits, entries, today),
      strengthSummary(root, habits, entries, today),
      buildFrequency(root, habits, entries, months),
      buildHistorySeries([root], habits, entries, months).map(series => series.values),
      calendarActivity([root], habits, entries, [leap, today, addDays(today, -121)]),
      buildInsightsOverview(habits, entries, today, 'year', '2020-03-01'),
      detailProgress(
        activity.habits.find(h => h.id === root.id)!,
        [],
        activity.habits,
        activity.entries,
        today,
      ),
    ];
  };
  expect(stats(loaded)).toEqual(stats(whole));
  expect(detailProgress(root, [], habits, loaded, today).current).toBe(121);
});

it('keeps compact activity separate from editable records and preserves moved metadata in JSON backups', async () => {
  const data = branch();
  const old = '2013-04-19',
    target = '2013-04-20';
  const original = {
    ...entry('historic', 'nested', old),
    value: 0,
    occurredAt: '2013-04-19T13:22:11Z',
    timezone: 'Europe/Madrid',
    createdAt: '2013-04-19T15:22:11Z',
    updatedAt: '2013-05-01T10:00:00Z',
  };
  data.entries.push(original);
  const { repo } = await seeded(data);
  const activity = await repo.activity(old, old);
  expect(activity).toEqual([{ habitId: 'nested', value: 0, localDate: old }]);
  expect((await repo.activity()).every(row => Object.keys(row).length === 3)).toBe(true);
  const reviewed = await repo.entries(old, old);
  expect(reviewed).toEqual([original]);
  expect(await repo.branchEntries('second')).toEqual(expect.arrayContaining([original]));
  expect((await repo.branchEntries('second')).every(row => row.habitId === 'nested')).toBe(true);
  await repo.editBranchDay('second', old, reviewed, [{ id: original.id, value: 2.5 }], target);
  expect(await repo.activity(old, target)).toEqual([{ habitId: 'nested', value: 2.5, localDate: target }]);
  expect(activity[0].value).toBe(0);
  await expect(repo.editBranchDay('second', old, reviewed, [{ id: original.id, value: 3 }], old)).rejects.toThrow(
    'BRANCH_DAY_CHANGED',
  );
  const saved = await repo.export();
  const moved = saved.entries.find(row => row.id === original.id)!;
  expect(moved).toEqual({ ...original, value: 2.5, localDate: target, updatedAt: expect.any(String) });
  expect(moved.updatedAt).not.toBe(original.updatedAt);
  const copy = await openTestRepository();
  await copy.repo.import(JSON.parse(JSON.stringify(saved)));
  expect(await copy.repo.entries(target, target)).toEqual([moved]);
});
