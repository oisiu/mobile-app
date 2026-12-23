import { entryIndex } from '@/domain/entryIndex';
import { aggregate } from '@/domain/aggregation';
import { buildTree, topLevelAncestor } from '@/domain/tree';
import type { ActivityEntry, Habit, HabitNode } from '@/domain/types';
import { habitChartColor } from '@/theme/habitColors';
import { useMemo } from 'react';

export type CalendarDayHabit = { habit: HabitNode; depth: number };
export type CalendarCategory = { id: string; name: string; color: string };

export function useCalendarData(
  habits: Habit[],
  entries: ActivityEntry[],
  allHabits: Habit[],
  accent: string,
  expanded: Set<string>,
  selectedDate: string | null,
) {
  const dayHabits = useMemo(() => {
    const rows: CalendarDayHabit[] = [];
    const visit = (habit: HabitNode, depth: number) => {
      rows.push({ habit, depth });
      if (expanded.has(habit.id)) habit.children.forEach(child => visit(child, depth + 1));
    };
    buildTree(habits).forEach(root => visit(root, 0));
    return rows;
  }, [habits, expanded]);
  const markers = useMemo(() => createMarkerReader(habits, allHabits, accent), [habits, allHabits, accent]);
  const categoriesForDay = useMemo(() => {
    const { days } = entryIndex(entries);
    return (date: string) => {
      const records = days.get(date);
      return records ? markers(records) : [];
    };
  }, [entries, markers]);
  const dayTotals = useMemo(
    () =>
      new Map(
        dayHabits.map(({ habit }) => [
          habit.id,
          selectedDate ? aggregate(habits, entries, habit.id, new Set([selectedDate])) : 0,
        ]),
      ),
    [dayHabits, habits, entries, selectedDate],
  );
  return { dayHabits, categoriesForDay, dayTotals };
}

// Each list requests markers only for mounted months. Unchanged days survive entry-only saves.
function createMarkerReader(habits: Habit[], allHabits: Habit[], accent: string) {
  const rootByHabit = new Map(habits.map(habit => [habit.id, topLevelAncestor(habits, habit.id)]));
  const cache = new WeakMap<ActivityEntry[], CalendarCategory[]>();
  const categories = new Map<string, CalendarCategory>();
  return (records: ActivityEntry[]) => {
    const known = cache.get(records);
    if (known) return known;
    const seen = new Set<string>(),
      values: CalendarCategory[] = [];
    for (const entry of records) {
      const root = rootByHabit.get(entry.habitId);
      if (!root || entry.value <= 0 || seen.has(root.id)) continue;
      seen.add(root.id);
      let marker = categories.get(root.id);
      if (!marker) {
        marker = { id: root.id, name: root.name, color: habitChartColor(root, allHabits, accent) };
        categories.set(root.id, marker);
      }
      values.push(marker);
    }
    values.sort((a, b) => (rootByHabit.get(a.id)?.sortOrder ?? 0) - (rootByHabit.get(b.id)?.sortOrder ?? 0));
    cache.set(records, values);
    return values;
  };
}
