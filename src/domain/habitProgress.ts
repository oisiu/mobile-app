import { aggregate, branchDates } from './aggregation';
import { buildInsightWindow, shiftInsightAnchor } from './analytics';
import type { ActivityEntry, Habit } from './types';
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
  const comparisonDates = [...dates, ...priorDates.slice(0, matchedDays)];
  // Display the full period but compare equal prefixes, including across unequal months.
  const counts = (activity: ReadonlySet<string>) => {
    let active = 0,
      matchedActive = 0,
      priorActive = 0;
    for (const date of comparisonDates) {
      if (!activity.has(date)) continue;
      if (dateSet.has(date)) {
        active++;
        if (date <= currentEnd) matchedActive++;
      } else if (date >= previous.start && date <= priorEnd) {
        priorActive++;
      }
    }
    return { active, trend: priorActive ? (matchedActive - priorActive) / priorActive : null };
  };
  return { window, dates, dateSet, counts, comparisonDates, previousStart: previous.start, priorEnd };
}

export function detailProgress(
  root: Habit,
  children: Habit[],
  habits: Habit[],
  entries: ActivityEntry[],
  today: string,
) {
  const { dates, dateSet, counts } = progressWindow('month', today, today);
  const overall = branchDates(habits, entries, root.id);
  let current = 0,
    best = 0,
    previous = '';
  for (const date of [...overall].sort()) {
    if (date > today) break;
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
    rows: children.map(habit => ({ habit, ...counts(branchDates(habits, entries, habit.id)) })),
  };
}
