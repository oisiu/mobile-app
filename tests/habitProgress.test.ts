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
