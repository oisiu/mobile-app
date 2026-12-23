import { entryIndex } from './entryIndex';
import { habitsById } from './tree';
import { ActivityEntry, Habit } from './types';

type AggregationIndex = {
  habitById: ReadonlyMap<string, Habit>;
  directId: (habitId: string) => string;
  leafIds: (habitId: string) => string[];
  value: (habitId: string, date: string) => number;
  activeDates: (habitId: string) => ReadonlySet<string> | undefined;
  active: (habitId: string, date: string) => boolean;
  has: (habitId: string, date: string) => boolean;
};
const aggregationIndexes = new WeakMap<Habit[], WeakMap<ActivityEntry[], AggregationIndex>>();

export function aggregationIndex(habits: Habit[], entries: ActivityEntry[]): AggregationIndex {
  let byEntries = aggregationIndexes.get(habits);
  if (!byEntries) {
    byEntries = new WeakMap();
    aggregationIndexes.set(habits, byEntries);
  }
  const cached = byEntries.get(entries);
  if (cached) return cached;
  const habitById = habitsById(habits),
    direct = new Map<string, string>(),
    children = new Map<string, string[]>(),
    leaves = new Map<string, string[]>(),
    { records, active: activeValues } = entryIndex(entries);
  for (const habit of habits)
    if (habit.parentId) {
      if (habit.isGeneral) direct.set(habit.parentId, habit.id);
      const ids = children.get(habit.parentId) ?? [];
      ids.push(habit.id);
      children.set(habit.parentId, ids);
    }
  const leafIds = (habitId: string): string[] => {
    const known = leaves.get(habitId);
    if (known) return known;
    const result: string[] = [],
      stack = [habitId];
    while (stack.length) {
      const id = stack.pop()!,
        kids = children.get(id) ?? [];
      if (kids.length) stack.push(...kids);
      else result.push(id);
    }
    leaves.set(habitId, result);
    return result;
  };
  const index = {
    habitById,
    directId: (id: string) => direct.get(id) ?? id,
    leafIds,
    value: (habitId: string, date: string) => records.get(habitId)?.get(date)?.value ?? 0,
    activeDates: (habitId: string) => activeValues.get(habitId),
    active: (habitId: string, date: string) => activeValues.get(habitId)?.has(date) ?? false,
    has: (habitId: string, date: string) => records.get(habitId)?.has(date) ?? false,
  };
  byEntries.set(entries, index);
  return index;
}

export function aggregate(habits: Habit[], entries: ActivityEntry[], habitId: string, dates: Set<string>): number {
  const index = aggregationIndex(habits, entries),
    root = index.habitById.get(habitId);
  if (!root) return 0;
  const leaves = index.leafIds(habitId),
    dateList = [...dates];
  if (root.type === 'boolean') return leaves.some(id => dateList.some(date => index.active(id, date))) ? 1 : 0;
  let total = 0;
  for (const id of leaves) for (const date of dateList) total += index.value(id, date);
  return total;
}
// Resolve the hierarchy once for a whole date window instead of once per cell.
export function aggregateByDate(
  habits: Habit[],
  entries: ActivityEntry[],
  habitId: string,
  dates: readonly string[],
): Map<string, number> {
  const index = aggregationIndex(habits, entries),
    habit = index.habitById.get(habitId);
  if (!habit) return new Map(dates.map(date => [date, 0]));
  const leaves = index.leafIds(habitId);
  return new Map(
    dates.map(date => {
      if (habit.type === 'boolean') return [date, leaves.some(id => index.active(id, date)) ? 1 : 0];
      let total = 0;
      for (const id of leaves) total += index.value(id, date);
      return [date, total];
    }),
  );
}

export function formatValue(type: Habit['type'], value: number): string {
  if (type === 'boolean') return value ? '✓' : '–';
  if (!value) return '–';
  if (type === 'number') return Number(value.toFixed(2)).toString();
  const minutes = Math.round(value / 60),
    h = Math.floor(minutes / 60),
    m = minutes % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || '<1m';
}

// Keep a branch union only while the same immutable leaf activity sets contribute to it.
const emptyActivity = new Set<string>();
type Branch = { sources: ReadonlySet<string>[]; dates: ReadonlySet<string> };
const branches = new WeakMap<Habit[], Map<string, Branch>>();
export function branchDates(habits: Habit[], entries: ActivityEntry[], id: string): ReadonlySet<string> {
  const index = aggregationIndex(habits, entries);
  const sources = index.leafIds(id).map(leaf => index.activeDates(leaf) ?? emptyActivity);
  if (sources.length === 1) return sources[0];
  let cache = branches.get(habits);
  if (!cache) {
    cache = new Map();
    branches.set(habits, cache);
  }
  const saved = cache.get(id);
  if (saved && sources.every((source, i) => source === saved.sources[i])) return saved.dates;
  const dates = new Set<string>();
  for (const source of sources) for (const date of source) dates.add(date);
  cache.set(id, { sources, dates });
  return dates;
}
