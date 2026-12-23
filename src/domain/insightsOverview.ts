import { aggregate, aggregationIndex, branchDates } from './aggregation';
import { scoreReader } from './habitStrength';
import type { TimeBucket } from './analytics';
import { progressWindow } from './habitProgress';
import { buildTree } from './tree';
import { ActivityEntry, Habit } from './types';

export type OverviewPeriod = 'week' | 'month' | 'year';

export function buildInsightsOverview(
  habits: Habit[],
  entries: ActivityEntry[],
  today: string,
  period: OverviewPeriod = 'month',
  anchor = today,
  range = progressWindow(period, anchor, today),
  scoreReady = true,
) {
  const { window, dates, dateSet, counts, comparisonDates } = range;
  const roots = buildTree(habits).filter(
    habit => habit.parentId === null && !habit.hideFromOverview && !habit.isHidden,
  );
  const overall = new Set<string>();
  let strength = 0;
  const ranked = roots
    .map(habit => {
      const activity = branchDates(habits, entries, habit.id);
      for (const date of comparisonDates) if (activity.has(date)) overall.add(date);
      if (scoreReady) strength += scoreReader(activity)(window.end);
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
      consistency: !scoreReady ? null : roots.length ? Math.round(strength / roots.length) : 0,
    },
  };
}

export function buildRootActivitySeries(
  selected: Habit[],
  habits: Habit[],
  entries: ActivityEntry[],
  buckets: TimeBucket[],
) {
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
