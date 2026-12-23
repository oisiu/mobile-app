import { describe, expect, it } from 'vitest';
import { aggregate, aggregationIndex, formatValue } from '../src/domain/aggregation';
import { assertHomogeneousAcyclic, buildTree, descendants, topLevelAncestor, validateMove } from '../src/domain/tree';
import {
  durationInputToSeconds,
  isCompleteDecimalInput,
  sanitizeDecimalInput,
  validateEntry,
} from '../src/domain/entries';
import { assertInlineImportSize, assertMergeSafe, MAX_INLINE_IMPORT_BYTES, validateImport } from '../src/domain/import';
import { Entry, ExportData, Habit } from '../src/domain/types';
import { addMonths, monthCalendarDays } from '../src/utils/dates';
import { bestActivityStreaks, buildInsightWindow, buildTimeBuckets, shiftInsightAnchor } from '../src/domain/analytics';
const now = '2026-01-01T00:00:00Z';
const h = (
  id: string,
  parentId: string | null,
  type: Habit['type'] = 'number',
  sortOrder = 0,
  isGeneral = false,
): Habit => ({
  id,
  parentId,
  name: id,
  emoji: 'x',
  type,
  sortOrder,
  isGeneral,
  archivedAt: null,
  createdAt: now,
  updatedAt: now,
});
const e = (id: string, habitId: string, value: number, date = '2025-12-31'): Entry => ({
  id,
  habitId,
  value,
  localDate: date,
  occurredAt: now,
  timezone: 'UTC',
  createdAt: now,
  updatedAt: now,
});
describe('aggregation', () => {
  it('sums deep leaves without double counting', () => {
    const hs = [h('r', null), h('p', 'r'), h('a', 'p'), h('b', 'r')],
      es = [e('1', 'a', 2), e('2', 'b', 3), e('3', 'p', 99)];
    expect(aggregate(hs, es, 'r', new Set(['2025-12-31']))).toBe(5);
  });
  it('ORs deeply nested booleans including General', () => {
    const hs = [h('r', null, 'boolean'), h('p', 'r', 'boolean'), h('g', 'p', 'boolean', -1, true)];
    expect(aggregate(hs, [e('1', 'g', 1)], 'r', new Set(['2025-12-31']))).toBe(1);
  });
  it('aggregates a reporting period', () => {
    const hs = [h('r', null, 'duration'), h('a', 'r', 'duration')];
    expect(
      aggregate(hs, [e('1', 'a', 60, '2025-12-30'), e('2', 'a', 120)], 'r', new Set(['2025-12-30', '2025-12-31'])),
    ).toBe(180);
  });
  it('reuses indexed lookups and preserves zero records', () => {
    const hs = [h('r', null), h('a', 'r')],
      es = [e('zero', 'a', 0), e('active', 'a', 2, '2025-12-30')],
      index = aggregationIndex(hs, es);
    expect(aggregationIndex(hs, es)).toBe(index);
    expect(index.leafIds('r')).toEqual(['a']);
    expect(index.value('a', '2025-12-30')).toBe(2);
    expect(index.active('a', '2025-12-30')).toBe(true);
    expect(index.active('a', '2025-12-31')).toBe(false);
    expect(index.has('a', '2025-12-31')).toBe(true);
  });
});
describe('formatting and empty aggregation', () => {
  it('handles missing habits and every display type', () => {
    expect(aggregate([], [], 'missing', new Set())).toBe(0);
    expect(formatValue('boolean', 1)).toBe('✓');
    expect(formatValue('boolean', 0)).toBe('–');
    expect(formatValue('number', 1.234)).toBe('1.23');
    expect(formatValue('number', 0)).toBe('–');
    expect(formatValue('duration', 3660)).toBe('1h 1m');
    expect(formatValue('duration', 1)).toBe('<1m');
  });
});
describe('tree', () => {
  it('builds ordered roots and children', () => {
    const t = buildTree([h('b', null, 'number', 1), h('a', null), h('c', 'a')]);
    expect(t.map(x => x.id)).toEqual(['a', 'b']);
    expect(t[0].children[0].id).toBe('c');
  });
  it('finds deep descendants and prevents cycles', () => {
    const hs = [h('a', null), h('b', 'a'), h('c', 'b')];
    expect(descendants(hs, 'a').map(x => x.id)).toEqual(['b', 'c']);
    expect(validateMove(hs, 'a', 'c')).toMatch(/descendant/);
    expect(topLevelAncestor(hs, 'c')?.id).toBe('a');
  });
  it('rejects mixed branches', () =>
    expect(() => assertHomogeneousAcyclic([h('a', null), h('b', 'a', 'boolean')])).toThrow(/Mixed/));
  it('allows duplicate sibling names', () =>
    expect(() =>
      assertHomogeneousAcyclic([
        { ...h('a', null), name: 'Same' },
        { ...h('b', null), name: 'Same' },
      ]),
    ).not.toThrow());
});
describe('tree edge cases', () => {
  it('validates every invalid move shape', () => {
    const hs = [h('a', null), h('b', 'a'), h('number', null), h('boolean', null, 'boolean')];
    expect(validateMove(hs, 'missing', null)).toMatch(/not found/);
    expect(validateMove(hs, 'a', 'a')).toMatch(/itself/);
    expect(validateMove(hs, 'b', 'missing')).toMatch(/Parent/);
    expect(validateMove(hs, 'number', 'boolean')).toMatch(/one type/);
    expect(validateMove(hs, 'b', null)).toBeNull();
  });
  it('handles missing, archived, orphaned, and cyclic structures', () => {
    expect(topLevelAncestor([], 'missing')).toBeUndefined();
    const archived = { ...h('archived', null), archivedAt: now };
    expect(buildTree([archived])).toHaveLength(0);
    expect(buildTree([archived], true)).toHaveLength(1);
    expect(() => assertHomogeneousAcyclic([h('orphan', 'missing')])).toThrow(/Missing/);
    expect(() => assertHomogeneousAcyclic([h('a', 'b'), h('b', 'a')])).toThrow(/Cycle/);
  });
});
describe('daily values', () => {
  it('rejects future and invalid typed values', () => {
    expect(validateEntry('number', 2, '2026-01-02', new Date('2026-01-01T12:00:00'))).toMatch(/Future/);
    expect(validateEntry('boolean', 2, '2026-01-01')).toMatch(/Boolean/);
    expect(validateEntry('duration', 1.5, '2026-01-01')).toMatch(/whole/);
  });
  it('allows only a single decimal number in numeric inputs', () => {
    expect(sanitizeDecimalInput('a12,3.4x')).toBe('12.34');
    expect(isCompleteDecimalInput('12.5')).toBe(true);
    expect(isCompleteDecimalInput('.5')).toBe(true);
    expect(isCompleteDecimalInput('.')).toBe(false);
    expect(isCompleteDecimalInput('')).toBe(false);
  });
});
describe('entry validation edges', () => {
  it('rejects malformed dates and negative or non-finite values', () => {
    expect(validateEntry('number', 1, 'bad')).toMatch(/Invalid date/);
    expect(validateEntry('number', -1, '2026-01-01')).toMatch(/non-negative/);
    expect(validateEntry('number', Number.NaN, '2026-01-01')).toMatch(/non-negative/);
    expect(validateEntry('number', 0, '2026-01-01')).toBeNull();
  });
});
describe('duration input', () => {
  it('converts minutes and hours to seconds', () => {
    expect(durationInputToSeconds(90, 'minutes')).toBe(5400);
    expect(durationInputToSeconds(1.5, 'hours')).toBe(5400);
  });
});
describe('imports', () => {
  const doc: ExportData = { version: 1, exportedAt: now, habits: [h('a', null)], entries: [e('e', 'a', 2)] };
  it('accepts valid export', () => expect(validateImport(doc)).toEqual(doc));
  it('limits whole-file parsing to small backups', () => {
    expect(() => assertInlineImportSize(undefined)).not.toThrow();
    expect(() => assertInlineImportSize(MAX_INLINE_IMPORT_BYTES)).not.toThrow();
    expect(() => assertInlineImportSize(MAX_INLINE_IMPORT_BYTES + 1)).toThrow(/too large/);
    expect(() => assertInlineImportSize(-1)).toThrow(/too large/);
  });
  it('allows an exact duplicate document to be safely skipped', () =>
    expect(() => assertMergeSafe(doc, doc)).not.toThrow());
  it('rejects bad ordering', () =>
    expect(() => validateImport({ ...doc, habits: [h('a', null), h('b', null)] })).toThrow(/ordering/));
  it('rejects unsafe daily merge', () =>
    expect(() => assertMergeSafe(doc, { ...doc, entries: [e('other', 'a', 3)] })).toThrow(/Daily/));
});
describe('import rejection paths', () => {
  const doc: ExportData = { version: 1, exportedAt: now, habits: [h('a', null)], entries: [e('e', 'a', 2)] };
  it('rejects malformed documents and habits', () => {
    expect(() => validateImport(null)).toThrow(/object/);
    expect(() => validateImport({ version: 2, habits: [], entries: [] })).toThrow(/malformed/);
    expect(() => validateImport({ ...doc, habits: [{ ...h('a', null), name: '' }] })).toThrow(/habit/);
    expect(() => validateImport({ ...doc, habits: [h('a', null), h('a', null, 'number', 1)] })).toThrow(
      /Duplicate habit/,
    );
  });
  it('rejects invalid and duplicate entries', () => {
    expect(() => validateImport({ ...doc, entries: [{ ...e('e', 'missing', 2) }] })).toThrow(/entry/);
    expect(() => validateImport({ ...doc, entries: [e('e', 'a', 2), e('e', 'a', 3, '2025-12-30')] })).toThrow(/entry/);
    expect(() => validateImport({ ...doc, entries: [e('e', 'a', 2), e('other', 'a', 3)] })).toThrow(/daily/);
  });
  it('rejects changed shared identities during merge', () => {
    expect(() => assertMergeSafe(doc, { ...doc, habits: [{ ...h('a', null), name: 'changed' }] })).toThrow(
      /Habit conflict/,
    );
    expect(() => assertMergeSafe(doc, { ...doc, entries: [{ ...e('e', 'a', 2), value: 3 }] })).toThrow(
      /Entry conflict/,
    );
  });
});
describe('calendar', () => {
  it('builds Monday-first padded months', () => {
    const days = monthCalendarDays('2026-08');
    expect(days.length % 7).toBe(0);
    expect(days[0]).toBeNull();
    expect(days[5]).toBe('2026-08-01');
    expect(days).toContain('2026-08-31');
  });
  it('moves across year boundaries', () => expect(addMonths('2026-12', 1)).toBe('2027-01'));
});
describe('insight periods', () => {
  it('builds comparable week, month and year buckets ending today', () => {
    const weeks = buildTimeBuckets('weeks', '2026-08-23'),
      months = buildTimeBuckets('months', '2026-08-23'),
      years = buildTimeBuckets('years', '2026-08-23');
    expect(weeks).toHaveLength(8);
    expect(months).toHaveLength(13);
    expect(years).toHaveLength(5);
    expect([...weeks.at(-1)!.dates].at(-1)).toBe('2026-08-23');
    expect([...months.at(-1)!.dates].at(-1)).toBe('2026-08-23');
    expect([...years.at(-1)!.dates].at(-1)).toBe('2026-08-23');
  });
});
describe('pannable insight windows', () => {
  it('defaults a week to Monday through the selected day', () => {
    const window = buildInsightWindow('week', '2026-08-30', '2026-08-30');
    expect(window.start).toBe('2026-08-24');
    expect(window.end).toBe('2026-08-30');
    expect(window.buckets).toHaveLength(7);
  });
  it('groups a quarter by weeks and a year by months', () => {
    expect(buildInsightWindow('quarter', '2026-08-30', '2026-08-30').buckets).toHaveLength(9);
    expect(buildInsightWindow('year', '2026-08-30', '2026-08-30').buckets).toHaveLength(8);
  });
  it('pans by complete periods across boundaries', () => {
    expect(shiftInsightAnchor('2026-01-05', 'week', -1)).toBe('2025-12-29');
    expect(shiftInsightAnchor('2026-01-01', 'quarter', -1)).toBe('2025-10-01');
    expect(shiftInsightAnchor('2026-08-30', 'year', -1)).toBe('2025-01-01');
  });
});
describe('insight window edges', () => {
  it('builds complete historical periods and shifts months', () => {
    expect(shiftInsightAnchor('2026-08-30', 'month', -1)).toBe('2026-07-01');
    expect(buildInsightWindow('month', '2026-07-15', '2026-08-30').buckets).toHaveLength(31);
    expect(buildInsightWindow('quarter', '2026-04-01', '2026-08-30').end).toBe('2026-06-30');
    expect(buildInsightWindow('year', '2025-08-30', '2026-08-30').buckets).toHaveLength(12);
  });
});
describe('insight streaks', () => {
  it('returns longest consecutive activity ranges first', () => {
    const result = bestActivityStreaks(
      new Set(['2026-08-01', '2026-08-02', '2026-08-04', '2026-08-05', '2026-08-06', '2026-07-01']),
      2,
    );
    expect(result).toEqual([
      { start: '2026-08-04', end: '2026-08-06', length: 3 },
      { start: '2026-08-01', end: '2026-08-02', length: 2 },
    ]);
  });
});

describe('duration rounding', () => {
  it.each([
    [3569, '59m'],
    [3570, '1h'],
    [3599, '1h'],
    [3600, '1h'],
    [7169, '1h 59m'],
    [7170, '2h'],
    [7199, '2h'],
    [7200, '2h'],
  ] as const)('formats %i seconds as %s without a 60-minute remainder', (seconds, expected) => {
    expect(formatValue('duration', seconds)).toBe(expected);
  });
});
