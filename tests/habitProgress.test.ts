import { entryIndex, replaceEntryDays } from '../src/domain/entryIndex';
import { aggregationIndex, branchDates } from '../src/domain/aggregation';
import { branchRecords } from '../src/domain/branchDay';
import { scoreReader } from '../src/domain/habitStrength';
import { buildInsightsOverview } from '../src/domain/insightsOverview';
import { visibleHabitSnapshot } from '../src/domain/habitVisibility';
import { expect, it, vi } from 'vitest';
import { detailProgress } from '../src/domain/habitProgress';
import { booleanAnalysis } from '../src/domain/booleanAnalysis';
import type { Habit, Entry } from '../src/domain/types';

const today = '2026-10-04';
const root: Habit = {
  id: 'root',
  name: 'Practice',
  emoji: '',
  parentId: null,
  sortOrder: 0,
  type: 'duration',
  isGeneral: false,
  archivedAt: null,
  createdAt: today,
  updatedAt: today,
};
const entry = (habitId: string, localDate: string, value = 60): Entry => ({
  habitId,
  localDate,
  value,
  id: habitId + localDate,
  occurredAt: localDate,
  timezone: 'UTC',
  createdAt: today,
  updatedAt: today,
});

it('counts distinct dates across descendants, preserving totals and a streak that crosses months', () => {
  const child = { ...root, id: 'child', parentId: root.id },
    leaf = { ...child, id: 'leaf', parentId: child.id };
  const general = { ...child, id: 'general', isGeneral: true },
    old = { ...child, id: 'old', archivedAt: today };
  const entries = [
    entry('old', '2026-09-03'),
    entry('leaf', '2026-09-01'),
    entry('leaf', '2026-09-30'),
    entry('general', '2026-10-01'),
    entry('old', '2026-10-01'),
    entry('leaf', '2026-10-02'),
    entry('leaf', '2026-10-03'),
    entry('leaf', '2026-10-05'),
  ];
  expect(detailProgress(root, [child], [root, child, leaf, general, old], entries, today)).toEqual({
    current: 4,
    best: 4,
    active: 3,
    elapsedDays: 4,
    total: 240,
    rows: [{ habit: child, active: 2, trend: 1 }],
  });
});

it('breaks a streak after a full missed day and only counts a stored zero in Activity mode', () => {
  const entries = [entry(root.id, '2026-10-01'), entry(root.id, '2026-10-02'), entry(root.id, today, 0)];
  expect(detailProgress(root, [], [root], entries, today)).toMatchObject({
    best: 2,
    current: 0,
    total: 120,
    active: 2,
    rows: [],
  });
  const activity = booleanAnalysis([root], entries);
  expect(detailProgress(activity.habits[0], [], activity.habits, activity.entries, today)).toMatchObject({
    best: 2,
    current: 1,
    total: null,
    active: 3,
  });
  expect(detailProgress(root, [], [root], [], today)).toMatchObject({ best: 0, current: 0, total: 0, active: 0 });
});

it('reuses indexed dates and ignores unrelated branches when calculating detail progress', () => {
  const other = { ...root, id: 'other' };
  const habits = [root, other];
  const entries = [entry(root.id, today), entry('other', '2026-10-03')];
  const scan = vi.spyOn(entries, Symbol.iterator);
  try {
    for (let i = 0; i < 2; i++)
      expect(detailProgress(root, [], habits, entries, today)).toMatchObject({ active: 1, current: 1, total: 60 });
    expect(scan).toHaveBeenCalledOnce();
  } finally {
    scan.mockRestore();
  }
});

it('patches both dates of a move, keeps prior snapshots intact and invalidates only affected scores', () => {
  const other = { ...root, id: 'other' },
    child = { ...root, id: 'child', parentId: root.id },
    general = { ...child, id: 'general', isGeneral: true };
  const habits = [root, child, general, other];
  const from = '2020-01-03',
    to = '2020-01-04';
  const entries = [entry(child.id, from), entry(other.id, from), entry(general.id, today, 0)];
  const original = aggregationIndex(habits, entries);
  const score = (records: Entry[], id: string) => scoreReader(branchDates(habits, records, id));
  const before = score(entries, root.id),
    stable = score(entries, other.id);
  const scan = vi.spyOn(entries, Symbol.iterator);
  const moved = replaceEntryDays(entries, new Set([from, to]), [entry(other.id, from), entry(child.id, to)]);
  const current = aggregationIndex(habits, moved);
  expect(scan).not.toHaveBeenCalled();
  expect(current.has(child.id, from)).toBe(false);
  expect(current.value(child.id, to)).toBe(60);
  expect(original.value(child.id, from)).toBe(60);
  expect(original.has(child.id, to)).toBe(false);
  expect(entryIndex(moved).records.get(other.id)).toBe(entryIndex(entries).records.get(other.id));
  expect(score(moved, other.id)).toBe(stable);
  expect(score(moved, root.id)).not.toBe(before);
  expect(score(moved, root.id)(from)).toBe(0);
  expect(before(from)).toBeGreaterThan(0);
  expect(branchRecords(habits, moved, root, to).map(r => r.entry.habitId)).toEqual([child.id]);
  expect(
    booleanAnalysis(habits, moved, root.id)
      .entries.map(e => e.habitId)
      .sort(),
  ).toEqual(['child', 'general']);
  expect(buildInsightsOverview(habits, moved, today, 'month', to)).toEqual(
    buildInsightsOverview(habits, [...moved], today, 'month', to),
  );
  scan.mockRestore();
});

it('shares filtered snapshots across tabs without leaking hidden records or confusing zero with removal', () => {
  const hidden = { ...root, id: 'hidden', isHidden: true },
    habits = [root, hidden];
  const entries = [entry(root.id, today), entry(hidden.id, today), entry(root.id, '2025-01-01')];
  const visible = visibleHabitSnapshot(habits, entries);
  expect(visibleHabitSnapshot(habits, entries).entries).toBe(visible.entries);
  const zero = replaceEntryDays(entries, new Set([today]), [entry(root.id, today, 0), entry(hidden.id, today)]);
  const filtered = visibleHabitSnapshot(habits, zero);
  expect(filtered.habits).toBe(visible.habits);
  const index = entryIndex(filtered.entries);
  expect(index.records.has(hidden.id)).toBe(false);
  expect(index.days.get(today)).toEqual([entry(root.id, today, 0)]);
  expect(index.days.get('2025-01-01')).toBe(entryIndex(visible.entries).days.get('2025-01-01'));
  expect(index.active.get(root.id)?.has(today)).toBe(false);
  const cleared = replaceEntryDays(zero, new Set([today]), [entry(hidden.id, today)]);
  expect(entryIndex(visibleHabitSnapshot(habits, cleared).entries).days.has(today)).toBe(false);
  expect(entryIndex(visibleHabitSnapshot(habits, cleared, hidden.id).entries).days.get(today)).toEqual([
    entry(hidden.id, today),
  ]);
});
