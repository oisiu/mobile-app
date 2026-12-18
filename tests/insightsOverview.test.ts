import { buildTree } from '../src/domain/tree';
import { describe, expect, it } from 'vitest';
import { buildInsightsOverview, buildRootActivitySeries } from '../src/domain/insightsOverview';
import { Entry, Habit } from '../src/domain/types';

const timestamp = '2026-01-01T00:00:00Z';
const habit = (id: string, type: Habit['type'] = 'number', parentId: string | null = null, sortOrder = 0): Habit => ({
  id,
  name: id,
  emoji: 'x',
  type,
  parentId,
  sortOrder,
  isGeneral: false,
  archivedAt: null,
  createdAt: timestamp,
  updatedAt: timestamp,
});
const entry = (habitId: string, localDate: string, value: number): Entry => ({
  id: `${habitId}-${localDate}`,
  habitId,
  localDate,
  value,
  occurredAt: timestamp,
  timezone: 'UTC',
  createdAt: timestamp,
  updatedAt: timestamp,
});

describe('Insights overview', () => {
  it('does not promote a visible child of an archived root into the parent overview', () => {
    const archived = { ...habit('archived'), archivedAt: timestamp },
      child = habit('child', 'number', 'archived');
    expect(buildInsightsOverview([archived, child], [], '2026-09-08').ranked).toEqual([]);
  });
  it('compares mixed root types by unique active dates including General and archived leaves', () => {
    const a = habit('a', 'boolean'),
      general = { ...habit('general', 'boolean', 'a'), isGeneral: true },
      child = { ...habit('child', 'boolean', 'a'), archivedAt: timestamp },
      b = habit('b', 'duration'),
      c = habit('c', 'number');
    const habits = [a, general, child, b, c],
      entries = [
        entry('general', '2026-09-01', 1),
        entry('child', '2026-09-01', 1),
        entry('child', '2026-09-02', 1),
        entry('b', '2026-09-01', 7200),
        entry('c', '2026-09-01', 0),
        entry('b', '2026-09-05', 3600),
      ];
    const buckets = [
      { key: 'elapsed', label: '', dates: new Set(['2026-09-01', '2026-09-02']) },
      { key: 'empty', label: '', dates: new Set<string>() },
    ];
    expect(buildRootActivitySeries([a, b, c], habits, entries, buckets).map(item => item.values)).toEqual([
      [2, 0],
      [1, 0],
      [0, 0],
    ]);
    expect(buildRootActivitySeries([], habits, entries, buckets)).toEqual([]);
  });
  it('rejects non-root, archived, General, missing and repeated comparison selections', () => {
    const root = habit('root'),
      child = habit('child', 'number', 'root'),
      archived = { ...habit('archived'), archivedAt: timestamp },
      general = { ...habit('general'), isGeneral: true };
    const selected = [child, archived, general, habit('missing'), root, root];
    expect(
      buildRootActivitySeries(selected, [root, child, archived, general], [], []).map(item => item.habit.id),
    ).toEqual(['root']);
  });
  it.each([
    ['2026-01-01', 1],
    ['2024-03-01', 61],
    ['2024-12-31', 366],
    ['2026-12-31', 365],
  ] as const)('uses elapsed year days on %s', (today, elapsedDays) => {
    expect(buildInsightsOverview([], [], today, 'year')).toMatchObject({ elapsedDays, ranked: [] });
  });
  it('ranks year-to-date activity across months, excluding prior years and future days', () => {
    const habits = [habit('regular'), habit('large')];
    const entries = [
      entry('regular', '2025-12-31', 100),
      entry('regular', '2026-01-01', 2),
      entry('regular', '2026-02-02', 3),
      entry('regular', '2026-09-08', 4),
      entry('regular', '2026-09-09', 100),
      entry('large', '2026-08-01', 50),
    ];
    const result = buildInsightsOverview(habits, entries, '2026-09-08', 'year');
    expect(result.elapsedDays).toBe(251);
    expect(result.ranked.map(({ habit, active, total }) => ({ id: habit.id, active, total }))).toEqual([
      { id: 'regular', active: 3, total: 9 },
      { id: 'large', active: 1, total: 50 },
    ]);
  });
  it('ranks the elapsed Monday–today week across month and year boundaries', () => {
    const habits = [habit('week'), habit('outside')];
    const entries = [
      entry('week', '2025-12-29', 2),
      entry('week', '2026-01-01', 3),
      entry('week', '2026-01-02', 99),
      entry('outside', '2025-12-28', 100),
    ];
    const result = buildInsightsOverview(habits, entries, '2026-01-01', 'week');
    expect(result.elapsedDays).toBe(4);
    expect(result.ranked.map(({ habit, active, total }) => ({ id: habit.id, active, total }))).toEqual([
      { id: 'week', active: 2, total: 5 },
      { id: 'outside', active: 0, total: 0 },
    ]);
    expect(buildInsightsOverview(habits, entries, '2026-01-01', 'month').elapsedDays).toBe(1);
  });
  it.each(['2026-09-01', '2026-09-03', '2026-04-30', '2026-01-31', '2024-02-29', '2026-02-28'])(
    'uses elapsed calendar days on %s',
    today => {
      const result = buildInsightsOverview([habit('a')], [entry('a', `${today.slice(0, 7)}-01`, 2)], today);
      expect(result.elapsedDays).toBe(Number(today.slice(-2)));
      expect(result.ranked[0]).toMatchObject({ active: 1, total: 2 });
    },
  );

  it('includes early-month records and excludes previous-month and future records', () => {
    const result = buildInsightsOverview(
      [habit('a')],
      [
        entry('a', '2026-08-31', 100),
        entry('a', '2026-09-01', 2),
        entry('a', '2026-09-15', 3),
        entry('a', '2026-09-16', 100),
      ],
      '2026-09-15',
    );
    expect(result.ranked[0]).toMatchObject({ active: 2, total: 5 });
    expect(result.elapsedDays).toBe(15);
  });

  it('ranks by active days, then total, then manual sibling order', () => {
    const habits = [
      habit('frequent'),
      habit('large'),
      habit('tie-last', 'number', null, 3),
      habit('tie-first', 'number', null, 2),
    ];
    const entries = [
      entry('frequent', '2026-09-01', 1),
      entry('frequent', '2026-09-02', 1),
      entry('large', '2026-09-01', 100),
      entry('tie-last', '2026-09-01', 5),
      entry('tie-first', '2026-09-01', 5),
    ];
    expect(buildInsightsOverview(habits, entries, '2026-09-03').ranked.map(row => row.habit.id)).toEqual([
      'frequent',
      'large',
      'tie-first',
      'tie-last',
    ]);
  });

  it('counts a Boolean branch once per active day across descendants', () => {
    const habits = [
      habit('root', 'boolean'),
      habit('child', 'boolean', 'root'),
      { ...habit('general', 'boolean', 'root'), isGeneral: true },
    ];
    const entries = [
      entry('child', '2026-09-01', 1),
      entry('general', '2026-09-01', 1),
      entry('general', '2026-09-02', 1),
    ];
    const result = buildInsightsOverview(habits, entries, '2026-09-03');
    expect(result.ranked).toHaveLength(1);
    expect(result.ranked[0]).toMatchObject({ active: 2, total: 1 });
  });

  it('retains duration seconds, counts zero as inactive, and excludes archived roots', () => {
    const habits = [habit('duration', 'duration'), habit('zero'), { ...habit('archived'), archivedAt: timestamp }];
    const entries = [
      entry('duration', '2026-09-01', 3600),
      entry('duration', '2026-09-02', 1800),
      entry('zero', '2026-09-01', 0),
      entry('archived', '2026-09-01', 99),
    ];
    const result = buildInsightsOverview(habits, entries, '2026-09-03');
    expect(result.ranked.map(({ habit, active, total }) => ({ id: habit.id, active, total }))).toEqual([
      { id: 'duration', active: 2, total: 5400 },
      { id: 'zero', active: 0, total: 0 },
    ]);
  });

  it('returns an empty ranking with a valid denominator when no habits exist', () => {
    expect(buildInsightsOverview([], [], '2026-01-01')).toMatchObject({
      elapsedDays: 1,
      ranked: [],
      summary: { active: 0, consistency: 0, trend: null },
    });
  });
});

it('excludes hidden roots from overview and comparison while preserving the Today tree', () => {
  const hidden = { ...habit('hidden'), hideFromOverview: true },
    visible = habit('visible', 'number', null, 1),
    child = habit('child', 'number', 'hidden');
  const habits = [hidden, visible, child],
    entries = [entry('child', '2026-01-01', 7), entry('visible', '2026-01-01', 1)];
  expect(buildInsightsOverview(habits, entries, '2026-01-01').ranked.map(item => item.habit.id)).toEqual(['visible']);
  expect(
    buildRootActivitySeries([hidden, visible], habits, entries, [
      { key: 'day', label: 'day', dates: new Set(['2026-01-01']) },
    ]).map(item => item.habit.id),
  ).toEqual(['visible']);
  expect(buildTree(habits).map(item => item.id)).toEqual(['hidden', 'visible']);
});

it('counts overlapping days once and compares equal elapsed spans independently for each branch', () => {
  const habits = [
    habit('a'),
    habit('b'),
    habit('child', 'number', 'a'),
    { ...habit('hidden'), hideFromOverview: true },
  ];
  const entries = [
    entry('child', '2026-09-01', 1),
    entry('child', '2026-09-02', 1),
    entry('b', '2026-09-02', 1),
    entry('b', '2026-09-03', 0),
    entry('hidden', '2026-09-03', 1),
    entry('b', '2026-09-04', 1),
    entry('child', '2026-08-03', 1),
    entry('child', '2026-08-04', 1),
    entry('b', '2026-08-01', 0),
  ];
  const result = buildInsightsOverview(habits, entries, '2026-09-03');
  expect(result.summary).toMatchObject({ active: 2, trend: 1 });
  expect(result.ranked.map(({ active, trend }) => [active, trend])).toEqual([
    [2, 1],
    [1, null],
  ]);
});

it('calculates consistency at the selected cutoff and distinguishes missing history from inactivity', () => {
  const habits = [habit('a'), habit('b')];
  const entries = Array.from({ length: 13 }, (_, i) => entry('a', '2026-09-' + String(i + 1).padStart(2, '0'), 1));
  const result = buildInsightsOverview(habits, entries, '2026-09-13');
  expect(result.summary).toEqual({ active: 13, consistency: 25, trend: null });
  const older = buildInsightsOverview(habits, entries, '2026-09-13', 'month', '2026-08-01');
  expect(older.summary).toEqual({ active: 0, consistency: 0, trend: null });
});

it('counts a full longer month while comparing only the days shared with February', () => {
  const result = buildInsightsOverview(
    [habit('a')],
    [entry('a', '2024-02-29', 1), entry('a', '2024-03-30', 1), entry('a', '2024-03-31', 1)],
    '2024-04-04',
    'month',
    '2024-03-01',
  );
  expect(result.elapsedDays).toBe(31);
  expect(result.summary).toMatchObject({ active: 2, trend: -1 });
  expect(result.ranked[0]).toMatchObject({ trend: -1 });
});
