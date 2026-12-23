import { entryIndex } from './entryIndex';
import { Entry, Habit } from './types';
import { descendants, habitsById } from './tree';
import { todayLocal, validateEntry } from './entries';

export type BranchEdit = { id: string; value: number | null };
export function branchRecords(habits: Habit[], entries: Entry[], root: Habit, date: string) {
  const records = new Map(entries.filter(e => e.localDate === date).map(e => [e.habitId, e]));
  const byId = habitsById(habits);
  const branch = [root, ...descendants(habits, root.id)],
    parents = new Set(habits.map(h => h.parentId));
  return branch
    .filter(h => !parents.has(h.id))
    .flatMap(habit => {
      const entry = records.get(habit.id);
      if (!entry) return [];
      const path: Habit[] = [habit];
      let current = habit;
      while (current.id !== root.id && current.parentId) {
        const parent = byId.get(current.parentId);
        if (!parent) break;
        path.unshift(parent);
        current = parent;
      }
      return [{ entry, habit, path, direct: habit.id === root.id || (habit.isGeneral && habit.parentId === root.id) }];
    });
}
export function validBranchDate(date: string, today = todayLocal()) {
  const parsed = new Date(`${date}T12:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date <= today &&
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}
export function planBranchEdit(
  habits: Habit[],
  entries: Entry[],
  root: Habit,
  date: string,
  expected: Entry[],
  edits: BranchEdit[],
  destination: string,
) {
  if (!validBranchDate(date) || !validBranchDate(destination)) throw new Error('BRANCH_DATE');
  const actual = branchRecords(habits, entries, root, date).map(r => r.entry);
  const reviewed = new Map(expected.map(entry => [entry.id, entry]));
  const updates = new Map(edits.map(edit => [edit.id, edit.value]));
  if (actual.length !== expected.length || edits.length !== actual.length || updates.size !== actual.length)
    throw new Error('BRANCH_DAY_CHANGED');
  const changes = actual.map(entry => {
    const prior = reviewed.get(entry.id);
    const value = updates.get(entry.id);
    if (
      !prior ||
      value === undefined ||
      prior.habitId !== entry.habitId ||
      prior.localDate !== entry.localDate ||
      prior.value !== entry.value ||
      prior.updatedAt !== entry.updatedAt
    )
      throw new Error('BRANCH_DAY_CHANGED');
    return { entry, value };
  });
  if (changes.some(({ value }) => value !== null && validateEntry(root.type, value, destination)))
    throw new Error('BRANCH_VALUE');
  const conflicts =
    destination === date
      ? []
      : changes.filter(
          ({ entry, value }) => value !== null && entryIndex(entries).records.get(entry.habitId)?.has(destination),
        );
  if (conflicts.length) throw new Error('BRANCH_CONFLICT');
  return changes;
}
