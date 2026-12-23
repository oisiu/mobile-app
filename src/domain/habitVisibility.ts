import { createVisibleEntries } from './entryIndex';
import { ActivityEntry, Habit } from './types';

export function hiddenBranchIds(habits: Habit[], revealedRootId?: string) {
  const revealedRoot =
    revealedRootId === undefined
      ? undefined
      : habits.find(
          habit => habit.id === revealedRootId && habit.parentId === null && !habit.isGeneral && !habit.archivedAt,
        );
  const hidden = new Set(
    habits.filter(habit => habit.isHidden && habit.id !== revealedRoot?.id).map(habit => habit.id),
  );
  if (!hidden.size) return hidden;
  const children = new Map<string, string[]>();
  for (const habit of habits)
    if (habit.parentId) {
      const ids = children.get(habit.parentId) ?? [];
      ids.push(habit.id);
      children.set(habit.parentId, ids);
    }
  const pending = [...hidden];
  while (pending.length)
    for (const id of children.get(pending.pop()!) ?? [])
      if (!hidden.has(id)) {
        hidden.add(id);
        pending.push(id);
      }
  return hidden;
}

type Visibility = { habits: Habit[]; select: (entries: ActivityEntry[]) => ActivityEntry[] };
const views = new WeakMap<Habit[], Visibility>();

export function visibleHabitSnapshot(habits: Habit[], entries: ActivityEntry[], revealedRootId?: string) {
  // A temporary reveal is private to the detail route. Only cache the shared tab view.
  let view = revealedRootId === undefined ? views.get(habits) : undefined;
  if (!view) {
    const hidden = hiddenBranchIds(habits, revealedRootId);
    view = hidden.size
      ? { habits: habits.filter(habit => !hidden.has(habit.id)), select: createVisibleEntries(hidden) }
      : { habits, select: entries => entries };
    if (revealedRootId === undefined) views.set(habits, view);
  }
  return { habits: view.habits, entries: view.select(entries) };
}

const rootOnlyMessages = {
  hideFromOverview: 'Only top-level habits can be hidden from overview',
  isHidden: 'Only top-level habits can be hidden',
} as const;

/** Visibility flags are optional booleans that only a root habit may enable. */
export function assertRootOnlyVisibility(flag: keyof typeof rootOnlyMessages, value: unknown, isRoot: boolean) {
  if (value === undefined) return;
  if (typeof value !== 'boolean' || (value && !isRoot)) throw new Error(rootOnlyMessages[flag]);
}
