import { aggregateByDate, formatValue } from '@/domain/aggregation';
import type { ActivityEntry, Habit, HabitNode } from '@/domain/types';

export const homeRowHeight = 52;
export const homeGroupGap = 6;

export type HomeHabitItem = {
  habit: HabitNode;
  depth: number;
  rootId: string;
  groupEnd: boolean;
  siblings: HabitNode[];
  index: number;
  top: number;
  bottom: number;
};

export function visibleHomeHabits(roots: HabitNode[], expanded: Set<string>) {
  const result: HomeHabitItem[] = [];
  let top = 0;
  const visit = (siblings: HabitNode[], index: number, depth: number, rootId: string) => {
    const habit = siblings[index];
    const item: HomeHabitItem = {
      habit,
      depth,
      rootId,
      groupEnd: false,
      siblings,
      index,
      top,
      bottom: top + homeRowHeight,
    };
    result.push(item);
    top += homeRowHeight;
    if (expanded.has(habit.id)) habit.children.forEach((_, i) => visit(habit.children, i, depth + 1, rootId));
    // The entire visible subtree travels with this row.
    item.bottom = top;
  };
  for (const [index, root] of roots.entries()) {
    visit(roots, index, 0, root.id);
    result[result.length - 1].groupEnd = true;
    top += homeGroupGap;
  }
  return result;
}

export function homeDayValues(items: HomeHabitItem[], habits: Habit[], entries: ActivityEntry[], days: string[]) {
  // Preserve snapshot identity so adjacent windows reuse the shared entry index.
  return new Map(
    items.map(({ habit }) => {
      const values = aggregateByDate(habits, entries, habit.id, days);
      return [habit.id, new Map([...values].map(([date, value]) => [date, formatValue(habit.type, value)]))];
    }),
  );
}
