import { aggregationIndex } from './aggregation';
import { entryIndex } from './entryIndex';
import { ActivityEntry, Habit } from './types';

// Numeric record presence counts as activity, including explicitly saved zero.
// Keep identifiers and hierarchy so every chart shares its normal branch rules.
export function booleanAnalysis(habits: Habit[], entries: ActivityEntry[], rootId?: string) {
  const numericIds = new Set(habits.filter(habit => habit.type !== 'boolean').map(habit => habit.id));
  const selected =
    rootId === undefined
      ? entries
      : aggregationIndex(habits, entries)
          .leafIds(rootId)
          .flatMap(id => [...(entryIndex(entries).records.get(id)?.values() ?? [])]);
  return {
    habits: habits.map(habit => (habit.type === 'boolean' ? habit : { ...habit, type: 'boolean' as const })),
    entries: selected.map(entry => (numericIds.has(entry.habitId) ? { ...entry, value: 1 } : entry)),
  };
}
