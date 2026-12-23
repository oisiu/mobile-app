import { buildQuarterHistoryWindow } from '../src/domain/detailWindow';
import { describe, expect, it } from 'vitest';
import {
  buildHistorySeries,
  createHistoryReader,
  buildHistoryWindow,
  historyAxis,
  historyWeekLabel,
  shiftHistoryAnchor,
} from '../src/domain/history';
import { Entry, Habit } from '../src/domain/types';
const now = '2026-09-08T12:00:00Z';
const habit = (
  id: string,
  type: Habit['type'] = 'number',
  parentId: string | null = null,
  isGeneral = false,
): Habit => ({
  id,
  type,
  parentId,
  isGeneral,
  name: id,
  emoji: '📖',
  sortOrder: 0,
  archivedAt: null,
  createdAt: now,
  updatedAt: now,
});
const entry = (habitId: string, date: string, value: number): Entry => ({
  id: habitId + date,
  habitId,
  localDate: date,
  value,
  occurredAt: now,
  timezone: 'UTC',
  createdAt: now,
  updatedAt: now,
});

describe('History ranges', () => {
  it('shows a full week, with future positions empty', () => {
    expect(buildHistoryWindow('week', '2026-09-08', '2026-09-08').buckets.map(bucket => bucket.dates.size)).toEqual([
      1, 1, 0, 0, 0, 0, 0,
    ]);
  });
  it.each([
    ['2026-01-04', 31],
    ['2026-04-04', 30],
    ['2026-02-04', 28],
    ['2024-02-04', 29],
  ] as const)('retains every day of month %s', (anchor, count) => {
    const window = buildHistoryWindow('month', anchor, anchor);
    expect(window.buckets).toHaveLength(count);
    expect(window.buckets[0].label).toBe('1');
    expect(window.buckets.at(-1)?.label).toBe(String(count));
    expect(window.buckets[3].dates.size).toBe(1);
    expect(window.buckets[4].dates.size).toBe(0);
  });
  it('shows twelve monthly buckets including the current month and leap February', () => {
    const window = buildHistoryWindow('quarter', '2026-09-08', '2026-09-08');
    expect(window.buckets).toHaveLength(12);
    expect(window.buckets[0].key).toBe('2025-10');
    expect(window.buckets[11].key).toBe('2026-09');
    expect(window.buckets[11].dates.size).toBe(8);
    expect(buildHistoryWindow('quarter', '2024-03-10', '2026-09-08').buckets[10].dates.size).toBe(29);
  });
  it('retains six annual buckets and leap year totals', () => {
    const window = buildHistoryWindow('year', '2026-09-08', '2026-09-08');
    expect(window.buckets.map(bucket => bucket.key)).toEqual(['2021', '2022', '2023', '2024', '2025', '2026']);
    expect(window.buckets[3].dates.size).toBe(366);
    expect([...window.buckets[5].dates].at(-1)).toBe('2026-09-08');
  });
});

describe('History navigation', () => {
  it('uses ISO week years and moves complete weeks across years', () => {
    expect(historyWeekLabel('2025-12-29')).toBe('1 2026');
    expect(historyWeekLabel('2026-12-28')).toBe('53 2026');
    expect(shiftHistoryAnchor('2026-01-01', 'week', -1, '2026-01-01')).toBe('2025-12-22');
    expect(shiftHistoryAnchor('2026-01-01', 'week', 1, '2026-01-01')).toBe('2025-12-29');
  });
  it('steps calendar months, twelve-month windows and six-year windows', () => {
    expect(shiftHistoryAnchor('2026-01-31', 'month', -1, '2026-09-08')).toBe('2025-12-01');
    expect(shiftHistoryAnchor('2026-09-08', 'month', 1, '2026-09-08')).toBe('2026-09-01');
    expect(shiftHistoryAnchor('2026-09-08', 'quarter', -1, '2026-09-08')).toBe('2025-09-01');
    expect(shiftHistoryAnchor('2025-09-01', 'quarter', 1, '2026-09-08')).toBe('2026-09-01');
    expect(shiftHistoryAnchor('2026-09-08', 'year', -1, '2026-09-08')).toBe('2020-01-01');
    expect(shiftHistoryAnchor('2026-09-08', 'year', 1, '2026-09-08')).toBe('2026-01-01');
  });
});
describe('History aggregation', () => {
  it('assigns child records to the selected child and leaves direct records with the parent', () => {
    const root = habit('root'),
      general = habit('general', 'number', 'root', true),
      child = habit('child', 'number', 'root');
    const buckets = buildHistoryWindow('quarter', '2026-12-01', '2026-09-08').buckets;
    const series = buildHistorySeries(
      [root, child],
      [root, general, child],
      [
        entry('general', '2026-01-01', 2),
        entry('child', '2026-01-01', 3),
        entry('child', '2025-01-01', 99),
        entry('child', '2026-10-01', 99),
      ],
      buckets,
    );
    expect(series.map(item => item.habit.id).sort()).toEqual(['child', 'root']);
    expect(series.find(item => item.habit.id === 'root')!.values[0]).toBe(2);
    expect(series.find(item => item.habit.id === 'child')!.values[0]).toBe(3);
    expect(series.every(item => item.values[9] === 0)).toBe(true);
  });
  it('counts Boolean branch activity once per day, including hidden descendants', () => {
    const root = habit('root', 'boolean'),
      a = habit('a', 'boolean', 'root'),
      b = habit('b', 'boolean', 'root');
    const buckets = buildHistoryWindow('year', '2026-09-08', '2026-09-08').buckets;
    const [series] = buildHistorySeries(
      [root],
      [root, a, b],
      [
        entry('a', '2026-01-01', 1),
        entry('b', '2026-01-01', 1),
        entry('a', '2026-01-02', 1),
        entry('b', '2026-01-03', 0),
      ],
      buckets,
    );
    expect(series.values[5]).toBe(2);
  });
  it('sums duration seconds across quarters and leaves empty buckets at zero', () => {
    const leaf = habit('leaf', 'duration'),
      buckets = buildHistoryWindow('quarter', '2026-09-08', '2026-09-08').buckets;
    expect(
      buildHistorySeries(
        [leaf],
        [leaf],
        [entry('leaf', '2026-01-01', 3600), entry('leaf', '2026-03-31', 1800), entry('leaf', '2026-04-01', 60)],
        buckets,
      )[0].values,
    ).toEqual([0, 0, 0, 3600, 0, 1800, 60, 0, 0, 0, 0, 0]);
    expect(buildHistorySeries([leaf], [leaf], [], buckets)[0].values).toEqual(Array(12).fill(0));
  });
});

describe('History Y-axis', () => {
  it.each([0, 1, 3, 8, 17, 100, 1200, 25000, 0.002, 0.35, 2.75])(
    'uses rounded steps covering a numeric peak of %s',
    value => {
      const axis = historyAxis([value], 'number');
      expect(axis.max).toBeGreaterThanOrEqual(value);
      expect(axis.ticks[0]).toBe(0);
      expect(axis.ticks.at(-1)).toBe(axis.max);
      expect(axis.ticks.length).toBeGreaterThanOrEqual(2);
      expect(axis.ticks.length).toBeLessThanOrEqual(6);
      expect(new Set(axis.ticks).size).toBe(axis.ticks.length);
      expect(axis.ticks.every(tick => Number.isFinite(tick))).toBe(true);
    },
  );
  it('keeps Boolean active-day ticks whole and handles empty inputs', () => {
    expect(historyAxis([1], 'boolean').ticks).toEqual([0, 1]);
    expect(historyAxis([7], 'boolean').ticks).toEqual([0, 2, 4, 6, 8]);
    expect(historyAxis([], 'number').ticks).toEqual([0, 1, 2, 3, 4]);
  });
  it.each([
    [45, 1, 'seconds'],
    [90, 60, 'minutes'],
    [5400, 3600, 'hours'],
  ] as const)('scales %s duration seconds with a visible unit', (value, divisor, unit) => {
    const axis = historyAxis([value], 'duration');
    expect(axis.divisor).toBe(divisor);
    expect(axis.unit).toBe(unit);
    expect(axis.max * axis.divisor).toBeGreaterThanOrEqual(value);
  });
});

describe('History overlapping selections', () => {
  it.each(['boolean', 'number', 'duration'] as const)(
    'prioritizes deepest selected %s branches and retains intermediate General contributions',
    type => {
      const root = habit('sport', type),
        gym = habit('gym', type, 'sport'),
        arms = habit('arms', type, 'gym'),
        legs = habit('legs', type, 'gym'),
        general = habit('general', type, 'gym', true);
      const habits = [root, gym, arms, legs, general],
        value = type === 'boolean' ? 1 : 8;
      const entries = [
        entry('arms', '2026-01-01', value),
        entry('legs', '2026-01-01', value),
        entry('general', '2026-01-01', value),
      ];
      const buckets = buildHistoryWindow('quarter', '2026-12-01', '2026-09-08').buckets;
      const series = buildHistorySeries([root, gym, arms, root], habits, entries, buckets);
      expect(series.map(s => s.habit.id)).toEqual(['sport', 'gym', 'arms']);
      expect(series.map(s => s.values[0])).toEqual(type === 'boolean' ? [0, 0.5, 0.5] : [0, 16, 8]);
      expect(series[0].records[0]).toHaveLength(0);
      expect(series[1].records[0]).toHaveLength(2);
      expect(buildHistorySeries([root], habits, entries, buckets)[0].values[0]).toBe(type === 'boolean' ? 1 : 24);
    },
  );
  it('includes archived branches and zeros while leaving an empty selection empty', () => {
    const root = habit('root'),
      child = { ...habit('child', 'number', 'root'), archivedAt: now },
      buckets = buildHistoryWindow('week', '2026-09-08', '2026-09-08').buckets;
    const entries = [entry('child', '2026-09-07', 0), entry('child', '2026-09-08', 8)];
    const [series] = buildHistorySeries([root], [root, child], entries, buckets);
    expect(series.values.slice(0, 2)).toEqual([0, 8]);
    expect(series.records[0]).toHaveLength(1);
    expect(buildHistorySeries([], [root, child], entries, buckets)).toEqual([]);
  });
});

describe('History stacked contributions', () => {
  it.each(['number', 'duration'] as const)('splits a parent total of ten into two child halves for %s', type => {
    const root = habit('root', type),
      a = habit('a', type, 'root'),
      b = habit('b', type, 'root'),
      habits = [root, a, b];
    const buckets = buildHistoryWindow('quarter', '2026-12-01', '2026-09-08').buckets;
    const entries = [entry('a', '2026-01-01', 5), entry('b', '2026-01-01', 5)];
    for (const selected of [
      [root, a, b],
      [b, a, root],
    ]) {
      const series = buildHistorySeries(selected, habits, entries, buckets);
      expect(series.find(s => s.habit.id === 'root')!.values[0]).toBe(0);
      expect(series.find(s => s.habit.id === 'a')!.values[0]).toBe(5);
      expect(series.find(s => s.habit.id === 'b')!.values[0]).toBe(5);
      expect(series.reduce((sum, s) => sum + s.values[0], 0)).toBe(10);
    }
  });
  it('splits shared Boolean days equally and counts exclusive days once', () => {
    const root = habit('root', 'boolean'),
      a = habit('a', 'boolean', 'root'),
      b = habit('b', 'boolean', 'root'),
      habits = [root, a, b];
    const buckets = buildHistoryWindow('quarter', '2026-12-01', '2026-09-08').buckets;
    const series = buildHistorySeries(
      habits,
      habits,
      [
        entry('a', '2026-01-01', 1),
        entry('b', '2026-01-01', 1),
        entry('a', '2026-01-02', 1),
        entry('b', '2026-01-03', 0),
      ],
      buckets,
    );
    expect(series.map(s => s.values[0])).toEqual([0, 1.5, 0.5]);
    expect(historyAxis([2], 'boolean').max).toBeGreaterThanOrEqual(2);
  });
});

it.each(['number', 'duration', 'boolean'] as const)('aggregates %s across all three months into one quarter', type => {
  const root = habit('root', type),
    window = buildQuarterHistoryWindow('2026-12-01', '2026-12-10');
  const records = [
    entry('root', '2026-10-01', 2),
    entry('root', '2026-11-01', 3),
    entry('root', '2026-12-01', 4),
    entry('root', '2026-12-11', 100),
    entry('root', '2026-09-30', 5),
  ];
  const series = buildHistorySeries([root], [root], records, window.buckets);
  expect(series[0].values.at(-1)).toBe(type === 'boolean' ? 3 : 9);
  expect(series[0].values.at(-2)).toBe(type === 'boolean' ? 1 : 5);
});

it('reuses History periods when prepending and isolates changed entries', () => {
  const root = habit('root');
  const buckets = buildHistoryWindow('week', '2026-09-08', '2026-09-08').buckets;
  const entries = [entry('root', '2026-09-08', 4), entry('root', '2026-09-07', 6)];
  const read = createHistoryReader([root], [root], entries);
  const [recent] = read(buckets.slice(1));
  const [extended] = read(buckets);
  expect(extended.records[1]).toBe(recent.records[0]);
  expect(extended.values.slice(0, 2)).toEqual([6, 4]);
  expect(createHistoryReader([root], [root], [])(buckets)[0].values[1]).toBe(0);
});
