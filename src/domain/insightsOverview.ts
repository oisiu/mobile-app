import { aggregate, aggregationIndex } from './aggregation';
import { strengthForDates } from './habitStrength';
import type { TimeBucket } from './analytics';
import { branchActivity, progressWindow } from './habitProgress';
import { buildTree } from './tree';
import { Entry, Habit } from './types';

export type OverviewPeriod = 'week' | 'month' | 'year';

export function buildInsightsOverview(
  habits: Habit[],
  entries: Entry[],
  today: string,
  period: OverviewPeriod = 'month',
  anchor = today,
) {
  const { window, dates, dateSet, counts } = progressWindow(period, anchor, today);
  const roots = buildTree(habits).filter(
    habit => habit.parentId === null && !habit.hideFromOverview && !habit.isHidden,
  );
  const { branches, overall } = branchActivity(roots, habits, entries, window.end);
  const lastDay = [{ key: window.end, label: '', dates: new Set([window.end]) }];
  let strength = 0;
  const ranked = branches
    .map(({ habit, activity }) => {
      strength += strengthForDates([...activity].sort(), lastDay)[0];
      const { active, trend } = counts(activity);
      return {
        habit,
        active,
        trend: trend === 0 ? null : trend,
        total: aggregate(habits, entries, habit.id, dateSet),
      };
    })
    .sort((a, b) => b.active - a.active || b.total - a.total || a.habit.sortOrder - b.habit.sortOrder);
  return {
    elapsedDays: dates.length,
    ranked,
    start: window.start,
    current: window.end === today,
    summary: {
      ...counts(overall),
      consistency: roots.length ? Math.round(strength / roots.length) : 0,
    },
  };
}

export function buildRootActivitySeries(selected: Habit[], habits: Habit[], entries: Entry[], buckets: TimeBucket[]) {
  const index = aggregationIndex(habits, entries),
    seen = new Set<string>();
  return selected
    .filter(habit => {
      const current = index.habitById.get(habit.id);
      if (
        !current ||
        current.parentId !== null ||
        current.isGeneral ||
        current.archivedAt ||
        current.hideFromOverview ||
        current.isHidden ||
        seen.has(current.id)
      )
        return false;
      seen.add(current.id);
      return true;
    })
    .map(habit => {
      const leaves = index.leafIds(habit.id);
      return {
        habit,
        values: buckets.map(
          bucket => [...bucket.dates].filter(date => leaves.some(id => index.value(id, date) > 0)).length,
        ),
      };
    });
}
