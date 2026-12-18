import { aggregate, aggregationIndex } from './aggregation';
import { buildInsightWindow, shiftInsightAnchor } from './analytics';
import type { Entry, Habit } from './types';
import { addDays } from '../utils/dates';

export function progressWindow(period: 'week' | 'month' | 'year', anchor: string, today: string) {
  const window = buildInsightWindow(period, anchor, today);
  const previous = buildInsightWindow(period, shiftInsightAnchor(anchor, period, -1), today);
  const dates = window.buckets.flatMap(bucket => [...bucket.dates]);
  const priorDates = previous.buckets.flatMap(bucket => [...bucket.dates]);
  const matchedDays = Math.min(dates.length, priorDates.length);
  const currentEnd = dates[matchedDays - 1],
    priorEnd = priorDates[matchedDays - 1];
  const dateSet = new Set(dates);
  // Display the full period but compare equal prefixes, including across unequal months.
  const counts = (activity: Set<string>) => {
    let active = 0,
      matchedActive = 0,
      priorActive = 0;
    for (const date of activity) {
      if (dateSet.has(date)) {
        active++;
        if (date <= currentEnd) matchedActive++;
      } else if (date >= previous.start && date <= priorEnd) {
        priorActive++;
      }
    }
    return { active, trend: priorActive ? (matchedActive - priorActive) / priorActive : null };
  };
  return { window, dates, dateSet, counts };
}

export function branchActivity(roots: Habit[], habits: Habit[], entries: Entry[], end: string, parent?: Habit) {
  const index = aggregationIndex(habits, entries);
  const overall = new Set<string>();
  const byLeaf = new Map<string, Set<string>>();
  // General and archived leaves contribute to the parent without getting their own rows.
  if (parent) for (const id of index.leafIds(parent.id)) byLeaf.set(id, overall);
  const branches = roots.map(habit => {
    const activity = new Set<string>();
    for (const id of index.leafIds(habit.id)) byLeaf.set(id, activity);
    return { habit, activity };
  });
  for (const [id, branch] of byLeaf) {
    for (const date of index.activeDates(id) ?? []) {
      if (date > end) continue;
      branch.add(date);
      if (branch !== overall) overall.add(date);
    }
  }
  return { branches, overall };
}

export function detailProgress(root: Habit, children: Habit[], habits: Habit[], entries: Entry[], today: string) {
  const { dates, dateSet, counts } = progressWindow('month', today, today);
  const { overall, branches } = branchActivity(children, habits, entries, today, root);
  let current = 0,
    best = 0,
    previous = '';
  for (const date of [...overall].sort()) {
    current = previous && addDays(previous, 1) === date ? current + 1 : 1;
    best = Math.max(best, current);
    previous = date;
  }
  // An unfinished day can still extend yesterday's streak.
  if (previous < addDays(today, -1)) current = 0;
  return {
    current,
    best,
    active: counts(overall).active,
    elapsedDays: dates.length,
    total: root.type === 'boolean' ? null : aggregate(habits, entries, root.id, dateSet),
    rows: branches.map(({ habit, activity }) => ({ habit, ...counts(activity) })),
  };
}
