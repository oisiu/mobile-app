import { date, h, e, doc, setup, updateHabit } from './repositoryFixtures';
import { describe, expect, it, vi } from 'vitest';
import type { SQLiteDatabase } from 'expo-sqlite';
import { migrate } from '../../src/data/migrations';
import { aggregate } from '../../src/domain/aggregation';
import { planImport, validateImport } from '../../src/domain/import';
import { Habit } from '../../src/domain/types';

describe('Appearance persistence and upgrade', () => {
  it('upgrades version 2 without changing legacy emojis or entries and is idempotent', async () => {
    const { repo, sqlite, db } = await setup();
    await repo.import(doc([{ ...h('old'), emoji: '✨✨' }], [e('record', 'old')]));
    sqlite.exec(
      'ALTER TABLE habits DROP COLUMN calendar_threshold; ALTER TABLE habits DROP COLUMN is_hidden; ALTER TABLE habits DROP COLUMN hide_from_overview; ALTER TABLE habits DROP COLUMN color; DELETE FROM schema_versions WHERE version>=3;',
    );
    await migrate(db as unknown as SQLiteDatabase);
    await migrate(db as unknown as SQLiteDatabase);
    expect(sqlite.prepare('SELECT color FROM habits').get()).toEqual({ color: null });
    expect((await repo.habits())[0].emoji).toBe('✨✨');
    expect(await repo.entries()).toEqual([e('record', 'old')]);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM schema_versions WHERE version=3').get()).toEqual({ n: 1 });
  });
  it('creates, updates, resets and exports colors while preserving a legacy emoji until changed', async () => {
    const { repo } = await setup(),
      id = await repo.create({ name: 'Colored', emoji: '👨‍👩‍👧‍👦', color: 'blue', type: 'number', parentId: null });
    expect((await repo.habits())[0].color).toBe('blue');
    await updateHabit(repo, id, { color: 'pink' });
    expect((await repo.export()).habits[0].color).toBe('pink');
    await updateHabit(repo, id, { color: null });
    expect((await repo.habits())[0].color).toBeUndefined();
    await repo.import(doc([{ ...h('legacy', null, 1), emoji: '✨✨' }]));
    await updateHabit(repo, 'legacy', { name: 'Renamed' });
    expect((await repo.habits()).find(h => h.id === 'legacy')?.emoji).toBe('✨✨');
    await expect(updateHabit(repo, 'legacy', { emoji: '💪💪' })).rejects.toThrow('INVALID_EMOJI');
    await updateHabit(repo, 'legacy', { emoji: '👍🏽' });
    expect((await repo.habits()).find(h => h.id === 'legacy')?.emoji).toBe('👍🏽');
  });
  it('stores root and child colors together and leaves records intact', async () => {
    const { repo } = await setup(),
      root = h('root');
    await repo.import(doc([root], [e('record', 'root')]));
    await repo.editTree(
      'root',
      [{ id: 'root', name: 'Root', emoji: '🇪🇸', color: 'purple' }],
      [{ key: 'new', parentKey: 'root', name: 'Child', emoji: '🏳️‍🌈', color: 'orange' }],
      [],
    );
    const exported = await repo.export();
    expect(exported.habits.find(h => h.id === 'root')?.color).toBe('purple');
    expect(exported.habits.find(h => h.name === 'Child')?.color).toBe('orange');
    expect(aggregate(exported.habits, exported.entries, 'root', new Set([date]))).toBe(5);
  });
  it('rejects invalid edits and rolls back color updates after a later failure', async () => {
    const { repo, sqlite } = await setup();
    await repo.import(doc([h('root')]));
    await expect(repo.create({ name: 'Bad', emoji: '✨✨', type: 'number', parentId: null })).rejects.toThrow(
      'INVALID_EMOJI',
    );
    await expect(
      repo.editTree('root', [], [{ key: 'new', parentKey: 'root', name: 'Bad', emoji: 'x' }], []),
    ).rejects.toThrow('INVALID_EMOJI');
    await expect(repo.editTree('root', [{ id: 'root', name: 'Root', emoji: '✨✨' }], [], [])).rejects.toThrow(
      'INVALID_EMOJI',
    );
    sqlite.exec("CREATE TRIGGER fail_child BEFORE INSERT ON habits BEGIN SELECT RAISE(ABORT,'injected failure'); END;");
    await expect(
      repo.editTree(
        'root',
        [{ id: 'root', name: 'Root', emoji: '✨', color: 'blue' }],
        [{ key: 'new', parentKey: 'root', name: 'Child', emoji: '✨' }],
        [],
      ),
    ).rejects.toThrow('injected failure');
    expect((await repo.habits())[0]).toEqual(h('root'));
  });
  it('accepts old colorless exports, round-trips chosen colors and rejects invalid/conflicting colors', async () => {
    const { repo } = await setup();
    await repo.import(doc([{ ...h('root'), color: 'teal' }]));
    await repo.import(await repo.export());
    expect((await repo.export()).habits[0].color).toBe('teal');
    await expect(repo.import(doc([{ ...h('root'), color: 'green' }]))).rejects.toThrow(/Habit conflict/);
    expect(() => validateImport(doc([{ ...h('bad'), color: '#fff' as Habit['color'] }]))).toThrow(/habit/);
    await repo.import(doc([h('old')]));
    expect((await repo.habits()).find(h => h.id === 'old')?.color).toBeUndefined();
  });
});

it('persists visibility through creation, tree edits, export and import without changing records', async () => {
  const { repo } = await setup();
  const id = await repo.create({ name: 'Hidden', emoji: '✨', type: 'number', parentId: null, hideFromOverview: true });
  await repo.saveEntry({ habitId: id, value: 4, localDate: date });
  const saved = await repo.export();
  expect(saved.habits[0].hideFromOverview).toBe(true);
  const copy = await setup();
  await copy.repo.import(saved);
  expect((await copy.repo.export()).habits).toEqual(saved.habits);
  await repo.editTree(id, [{ id, name: 'Visible', emoji: '✨', hideFromOverview: false }], [], []);
  expect((await repo.habits())[0].hideFromOverview).toBeUndefined();
  expect(await repo.entries()).toEqual(saved.entries);
  await repo.editTree(id, [{ id, name: 'Hidden again', emoji: '✨', hideFromOverview: true }], [], []);
  await repo.editTree(id, [{ id, name: 'Renamed', emoji: '✨' }], [], []);
  expect((await repo.habits())[0].hideFromOverview).toBe(true);
});

it('rejects hidden children and malformed visibility flags before mutations', async () => {
  const { repo } = await setup();
  await repo.import(doc([h('root'), h('general', 'root', -1, true), h('child', 'root')]));
  const before = await repo.export();
  await expect(
    repo.create({ name: 'Bad', emoji: '✨', type: 'number', parentId: 'root', hideFromOverview: true }),
  ).rejects.toThrow('Only top-level');
  await expect(
    repo.editTree('root', [{ id: 'child', name: 'Bad', emoji: '✨', hideFromOverview: true }], [], []),
  ).rejects.toThrow('Only top-level');
  expect(() => validateImport(doc([{ ...h('root'), hideFromOverview: 'yes' as unknown as boolean }]))).toThrow(
    'Invalid habit',
  );
  expect(() =>
    validateImport(doc([h('root'), h('general', 'root', -1, true), { ...h('child', 'root'), hideFromOverview: true }])),
  ).toThrow('Invalid habit');
  expect((await repo.export()).habits).toEqual(before.habits);
});

it('persists complete hiding and one-tap recovery while retaining branch records and overview visibility', async () => {
  const { repo } = await setup();
  const id = await repo.create({
    name: 'Hidden',
    emoji: '✨',
    type: 'number',
    parentId: null,
    isHidden: true,
    hideFromOverview: true,
  });
  await repo.create({ name: 'Child', emoji: '✨', type: 'number', parentId: id });
  await repo.saveEntry({ habitId: id, value: 3, localDate: date });
  const saved = await repo.export();
  expect(saved.habits.find(item => item.id === id)?.isHidden).toBe(true);
  const copy = await setup();
  await copy.repo.import(saved);
  expect((await copy.repo.export()).habits).toEqual(saved.habits);
  await repo.editTree(id, [{ id, name: 'Renamed', emoji: '✨' }], [], []);
  expect((await repo.habits()).find(item => item.id === id)?.isHidden).toBe(true);
  await repo.setHidden(id, false);
  expect((await repo.habits()).find(item => item.id === id)).toEqual(
    expect.objectContaining({ hideFromOverview: true }),
  );
  expect((await repo.habits()).find(item => item.id === id)?.isHidden).toBeUndefined();
  expect(await repo.entries()).toEqual(saved.entries);
  await repo.editTree(id, [{ id, name: 'Renamed', emoji: '✨', isHidden: true }], [], []);
  expect((await repo.habits()).find(item => item.id === id)?.isHidden).toBe(true);
  const child = (await repo.habits()).find(item => item.parentId === id && !item.isGeneral)!;
  await expect(repo.setHidden(child.id, true)).rejects.toThrow('Top-level');
  await expect(repo.setHidden('missing', false)).rejects.toThrow('Top-level');
  await expect(repo.create({ name: 'Bad', emoji: '✨', type: 'number', parentId: id, isHidden: true })).rejects.toThrow(
    'Only top-level',
  );
  await expect(repo.editTree(id, [{ id: child.id, name: 'Bad', emoji: '✨', isHidden: true }], [], [])).rejects.toThrow(
    'Only top-level',
  );
  expect(() => validateImport(doc([{ ...h('bad'), isHidden: 1 as unknown as boolean }]))).toThrow('Invalid habit');
  expect(() =>
    validateImport(doc([h('parent'), h('general', 'parent', -1, true), { ...h('child', 'parent'), isHidden: true }])),
  ).toThrow('Invalid habit');
});

it('rejects visibility conflicts and treats absent and false hidden flags equally for import identity', () => {
  expect(() => planImport(doc([h('root')]), doc([{ ...h('root'), isHidden: false }]))).not.toThrow();
  expect(() => planImport(doc([h('root')]), doc([{ ...h('root'), isHidden: true }]))).toThrow('Habit conflict');
});

it('persists, clears, exports and imports independent calendar thresholds', async () => {
  const { repo } = await setup();
  const id = await repo.create({ name: 'Pages', emoji: '📖', type: 'number', parentId: null, calendarThreshold: 10 });
  expect((await repo.habits())[0].calendarThreshold).toBe(10);
  await repo.editTree(
    id,
    [{ id, name: 'Pages', emoji: '📖', calendarThreshold: 20 }],
    [{ key: 'child', parentKey: id, name: 'Chapter', emoji: '📖', calendarThreshold: 5 }],
    [],
  );
  const data = await repo.export();
  const { repo: other } = await setup();
  await other.import(data);
  expect(await other.habits()).toEqual(await repo.habits());
  await updateHabit(repo, id, { calendarThreshold: null });
  expect((await repo.habits()).find(h => h.id === id)?.calendarThreshold).toBeUndefined();
  expect((await repo.habits()).find(h => h.name === 'Chapter')?.calendarThreshold).toBe(5);
  const changed = { ...data, habits: data.habits.map(h => (h.id === id ? { ...h, calendarThreshold: 30 } : h)) };
  await expect(other.import(changed)).rejects.toThrow();
});

it('rolls back thresholds, new descendants and redirected records on a hierarchy write failure', async () => {
  const { repo, db } = await setup();
  await repo.import(doc([{ ...h('root'), calendarThreshold: 10 }], [e('record', 'root')]));
  const before = await repo.export(),
    run = db.runAsync;
  vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
    if (sql.startsWith('INSERT INTO habits') && params?.includes('Child'))
      throw new Error('Synthetic threshold failure');
    return run(sql, params);
  });
  await expect(
    repo.editTree(
      'root',
      [{ id: 'root', name: 'Changed', emoji: '📖', calendarThreshold: 20 }],
      [{ key: 'child', parentKey: 'root', name: 'Child', emoji: '📖', calendarThreshold: 5 }],
      [],
    ),
  ).rejects.toThrow('Synthetic threshold failure');
  const after = await repo.export();
  expect(after.habits).toEqual(before.habits);
  expect(after.entries).toEqual(before.entries);
});

it('enforces threshold constraints for Boolean and General rows in SQLite', async () => {
  const { repo, sqlite } = await setup();
  await repo.import(
    doc([h('root'), h('general', 'root', -1, true), h('child', 'root'), { ...h('boolean', null, 1), type: 'boolean' }]),
  );
  for (const id of ['general', 'boolean'])
    expect(() => sqlite.prepare('UPDATE habits SET calendar_threshold=1 WHERE id=?').run(id)).toThrow();
  expect((await repo.habits()).every(habit => habit.calendarThreshold === undefined)).toBe(true);
});

it('enforces name limits on writes while preserving unchanged imported legacy names', async () => {
  const { repo } = await setup(),
    legacy = 'a'.repeat(60);
  await repo.import(doc([{ ...h('root'), name: legacy }]));
  await updateHabit(repo, 'root', { name: legacy, color: 'blue' });
  await expect(updateHabit(repo, 'root', { name: 'b'.repeat(26) })).rejects.toThrow('habitNameTooLong');
  await expect(repo.create({ name: ' ', emoji: '✨', type: 'number', parentId: null })).rejects.toThrow('nameRequired');
  await expect(repo.create({ name: 'b'.repeat(26), emoji: '✨', type: 'number', parentId: null })).rejects.toThrow(
    'habitNameTooLong',
  );
  await expect(
    repo.editTree(
      'root',
      [{ id: 'root', name: legacy, emoji: '•' }],
      [{ key: 'new', parentKey: 'root', name: 'b'.repeat(26), emoji: '✨' }],
      [],
    ),
  ).rejects.toThrow('habitNameTooLong');
  expect((await repo.habits()).map(item => item.name)).toEqual([legacy]);
  await repo.create({ name: 'b'.repeat(25), emoji: '✨', type: 'number', parentId: 'root' });
  expect((await repo.deletionImpact('root')).habits).toBe(2);
});

it('excludes internal General habits from deletion counts while including their records', async () => {
  const { repo } = await setup();
  await repo.import(
    doc(
      [h('root'), h('general', 'root', -1, true), h('child', 'root')],
      [e('direct', 'general'), e('child-record', 'child')],
    ),
  );
  expect(await repo.deletionImpact('root')).toEqual({ habits: 2, entries: 2 });
  expect(await repo.deletionImpact('child')).toEqual({ habits: 1, entries: 1 });
});
