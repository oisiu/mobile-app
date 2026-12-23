import { entryIndex } from './entryIndex';
import { aggregateByDate, aggregationIndex } from './aggregation';
import { TimeBucket } from './analytics';
import { ActivityEntry, Habit } from './types';

export function buildFrequency(habit: Habit, habits: Habit[], entries: ActivityEntry[], buckets: TimeBucket[]) {
  const dates = new Set(buckets.flatMap(bucket => [...bucket.dates]));
  const activity = aggregateByDate(habits, entries, habit.id, [...dates]);
  const rows = Array.from({ length: 7 }, () => buckets.map(() => ({ count: 0, possible: 0, intensity: 0, size: 4 })));
  buckets.forEach((bucket, column) => {
    for (const date of bucket.dates) {
      const weekday = (new Date(`${date}T12:00:00`).getDay() + 6) % 7,
        cell = rows[weekday][column];
      cell.possible++;
      if ((activity.get(date) ?? 0) > 0) cell.count++;
    }
  });
  for (const row of rows)
    for (const cell of row) {
      cell.intensity = cell.possible ? cell.count / cell.possible : 0;
      cell.size = 4 + 18 * cell.intensity;
    }
  return { rows };
}

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

export function frequencyMonthCount(habit: Habit, habits: Habit[], entries: ActivityEntry[], today: string) {
  const { records } = entryIndex(entries);
  let first = today;
  for (const id of aggregationIndex(habits, entries).leafIds(habit.id)) {
    for (const date of records.get(id)?.keys() ?? []) if (date < first) first = date;
  }
  return Math.max(12, monthIndex(today) - monthIndex(first) + 1);
}
