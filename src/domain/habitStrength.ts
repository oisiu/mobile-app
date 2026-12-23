import { TimeBucket } from './analytics';
import { ActivityEntry, Habit } from './types';
import { branchDates } from './aggregation';

// Daily exponential smoothing: thirteen consecutive active days reach 50%.
const retention = 2 ** (-1 / 13);
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T12:00:00Z`) / 86400000);

export function habitStrength(
  habit: Habit,
  habits: Habit[],
  entries: ActivityEntry[],
  buckets: TimeBucket[],
): number[] {
  return createStrengthReader(habit, habits, entries)(buckets);
}

export function createStrengthReader(habit: Habit, habits: Habit[], entries: ActivityEntry[]) {
  const activity = branchDates(habits, entries, habit.id);
  const score = scoreReader(activity);
  const cache = new WeakMap<TimeBucket, number>();
  return (buckets: TimeBucket[]) =>
    buckets.map(bucket => {
      const known = cache.get(bucket);
      if (known !== undefined) return known;
      let total = 0;
      for (const date of bucket.dates) total += score(date);
      const average = bucket.dates.size ? total / bucket.dates.size : 0;
      cache.set(bucket, average);
      return average;
    });
}

// A score changes only on active days and otherwise decays at a constant rate.
// Cache one prefix per immutable branch so other habits' edits leave it usable.
const readers = new WeakMap<ReadonlySet<string>, (date: string) => number>();
export function scoreReader(activity: ReadonlySet<string>) {
  const cached = readers.get(activity);
  if (cached) return cached;
  const dates = [...activity].sort();
  const scores = new Float64Array(dates.length);
  let previous = 0;
  for (let i = 0; i < dates.length; i++) {
    const day = dayNumber(dates[i]);
    scores[i] = (i ? scores[i - 1] * retention ** (day - previous) : 0) + (1 - retention) * 100;
    previous = day;
  }
  const read = (date: string) => {
    let low = 0,
      high = dates.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (dates[mid] <= date) low = mid + 1;
      else high = mid;
    }
    if (!low) return 0;
    const last = low - 1;
    return Math.min(100, scores[last] * retention ** (dayNumber(date) - dayNumber(dates[last])));
  };
  readers.set(activity, read);
  return read;
}

export function strengthSummary(habit: Habit, habits: Habit[], entries: ActivityEntry[], today: string) {
  const date = (days: number) =>
    new Date(Date.parse(`${today}T12:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
  const [year, month, current] = habitStrength(
    habit,
    habits,
    entries,
    [365, 30, 0].map(days => ({ key: date(days), label: '', dates: new Set([date(days)]) })),
  );
  let total = 0;
  for (const day of branchDates(habits, entries, habit.id)) if (day <= today) total++;
  return { current, monthChange: current - month, yearChange: current - year, total };
}
