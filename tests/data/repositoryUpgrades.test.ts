import { h, e, doc, setup, updateHabit } from './repositoryFixtures';
import { expect, it, vi } from 'vitest';
import type { SQLiteDatabase } from 'expo-sqlite';
import { migrate } from '../../src/data/migrations';
import { validateImport } from '../../src/domain/import';

it('upgrades the six-color constraint without changing trees or entries', async () => {
  const { repo, sqlite, db } = await setup();
  await repo.import(
    doc(
      [{ ...h('root'), color: 'blue' }, h('general', 'root', -1, true), { ...h('child', 'root'), color: 'pink' }],
      [e('record', 'child')],
    ),
  );
  sqlite.exec(
    "ALTER TABLE habits RENAME COLUMN color TO expanded_color; ALTER TABLE habits ADD COLUMN color TEXT CHECK(color IS NULL OR color IN ('green','blue','purple','orange','pink','teal')); UPDATE habits SET color=expanded_color; ALTER TABLE habits DROP COLUMN expanded_color; ALTER TABLE habits DROP COLUMN calendar_threshold; ALTER TABLE habits DROP COLUMN is_hidden; ALTER TABLE habits DROP COLUMN hide_from_overview; DELETE FROM schema_versions WHERE version>=4;",
  );
  const before = await repo.export();
  expect(() => sqlite.prepare("UPDATE habits SET color='yellow' WHERE id='root'").run()).toThrow();
  await migrate(db as unknown as SQLiteDatabase);
  await migrate(db as unknown as SQLiteDatabase);
  const after = await repo.export();
  expect(after.habits).toEqual(before.habits);
  expect(after.entries).toEqual(before.entries);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(sqlite.prepare('SELECT COUNT(*) n FROM schema_versions WHERE version=4').get()).toEqual({ n: 1 });
  await updateHabit(repo, 'root', { color: 'yellow' });
  expect((await repo.habits()).find(habit => habit.id === 'root')?.color).toBe('yellow');
  for (const color of ['red', 'yellow', 'lime', 'cyan', 'brown', 'gray'] as const) {
    const id = await repo.create({ name: color, emoji: '', color, type: 'number', parentId: null });
    expect((await repo.export()).habits.find(habit => habit.id === id)?.color).toBe(color);
  }
  const exported = await repo.export();
  expect(() => validateImport(exported)).not.toThrow();
  await repo.import(exported);
});

it('upgrades existing habits for soft wine and round-trips the new color', async () => {
  const { repo, sqlite, db } = await setup();
  await repo.import(
    doc(
      [
        { ...h('root'), color: 'purple', calendarThreshold: 2, hideFromOverview: true },
        h('general', 'root', -1, true),
        { ...h('child', 'root'), color: 'pink' },
      ],
      [e('record', 'child')],
    ),
  );
  sqlite.exec(
    "ALTER TABLE habits RENAME COLUMN color TO newer_color; ALTER TABLE habits ADD COLUMN color TEXT CHECK(color IS NULL OR color IN ('red','orange','yellow','lime','green','teal','cyan','blue','purple','pink','brown','gray')); UPDATE habits SET color=newer_color; ALTER TABLE habits DROP COLUMN newer_color; DELETE FROM schema_versions WHERE version=8;",
  );
  const before = await repo.export();
  expect(() => sqlite.prepare("UPDATE habits SET color='wine' WHERE id='root'").run()).toThrow();
  await migrate(db as unknown as SQLiteDatabase);
  await migrate(db as unknown as SQLiteDatabase);
  const after = await repo.export();
  expect(after.habits).toEqual(before.habits);
  expect(after.entries).toEqual(before.entries);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(sqlite.prepare('SELECT COUNT(*) n FROM schema_versions WHERE version=8').get()).toEqual({ n: 1 });
  await updateHabit(repo, 'root', { color: 'wine' });
  const exported = await repo.export();
  expect(exported.habits.find(habit => habit.id === 'root')?.color).toBe('wine');
  const copy = await setup();
  await copy.repo.import(exported);
  expect((await copy.repo.export()).habits).toEqual(exported.habits);
});

it('rolls back a failed palette upgrade before retrying', async () => {
  const { repo, sqlite, db } = await setup();
  await repo.import(doc([{ ...h('root'), color: 'green' }], [e('record', 'root')]));
  sqlite.exec(
    'ALTER TABLE habits DROP COLUMN calendar_threshold; ALTER TABLE habits DROP COLUMN is_hidden; ALTER TABLE habits DROP COLUMN hide_from_overview; DELETE FROM schema_versions WHERE version>=4;',
  );
  const before = await repo.export(),
    original = db.execAsync;
  const failure = vi.spyOn(db, 'execAsync').mockImplementation(async sql => {
    if (sql.startsWith('ALTER TABLE habits RENAME COLUMN color')) {
      sqlite.exec('ALTER TABLE habits RENAME COLUMN color TO legacy_color;');
      throw new Error('injected palette failure');
    }
    await original(sql);
  });
  await expect(migrate(db as unknown as SQLiteDatabase)).rejects.toThrow('injected palette failure');
  failure.mockRestore();
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
  expect(sqlite.prepare('SELECT MAX(version) version FROM schema_versions').get()).toEqual({ version: 3 });
  await migrate(db as unknown as SQLiteDatabase);
  expect((await repo.export()).habits).toEqual(before.habits);
});

it('upgrades a legacy numeric Alcohol leaf once, preserving its records in General', async () => {
  const { repo, sqlite, db } = await setup();
  await repo.import(
    doc(
      [
        { ...h('vices'), name: 'Vices', emoji: '🚬' },
        h('vices-general', 'vices', -1, true),
        { ...h('alcohol', 'vices'), name: 'Alcohol', emoji: '🍺' },
      ],
      [e('record', 'alcohol', 3)],
    ),
  );
  sqlite.exec(
    'ALTER TABLE habits DROP COLUMN calendar_threshold; ALTER TABLE habits DROP COLUMN is_hidden; ALTER TABLE habits DROP COLUMN hide_from_overview; ALTER TABLE habits DROP COLUMN color; DELETE FROM schema_versions WHERE version>=2;',
  );
  await migrate(db as unknown as SQLiteDatabase);
  await migrate(db as unknown as SQLiteDatabase);
  const habits = await repo.habits(),
    children = habits.filter(h => h.parentId === 'alcohol'),
    general = children.find(h => h.isGeneral)!;
  expect(children.filter(h => !h.isGeneral).map(h => h.name)).toEqual(['Beer', 'Cocktails', 'Wine', 'Shots']);
  expect(children.filter(h => !h.isGeneral).map(h => h.sortOrder)).toEqual([0, 1, 2, 3]);
  expect(await repo.entries()).toEqual([{ ...e('record', 'alcohol', 3), habitId: general.id }]);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('rolls back a failed soft-wine migration, then retries without changing stored preferences or history', async () => {
  const { repo, sqlite, db } = await setup();
  await repo.import(
    doc([{ ...h('root'), color: 'purple', calendarThreshold: 2, isHidden: true }], [e('record', 'root')]),
  );
  sqlite.exec('DELETE FROM schema_versions WHERE version=8;');
  const before = await repo.export(),
    exec = db.execAsync;
  const failure = vi.spyOn(db, 'execAsync').mockImplementation(async sql => {
    if (sql.startsWith('ALTER TABLE habits RENAME COLUMN color TO previous_color')) {
      sqlite.exec('ALTER TABLE habits RENAME COLUMN color TO previous_color;');
      throw new Error('Synthetic wine migration failure');
    }
    await exec(sql);
  });
  await expect(migrate(db as unknown as SQLiteDatabase)).rejects.toThrow('Synthetic wine migration failure');
  failure.mockRestore();
  expect(sqlite.prepare('SELECT MAX(version) version FROM schema_versions').get()).toEqual({ version: 7 });
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
  await migrate(db as unknown as SQLiteDatabase);
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
  await updateHabit(repo, 'root', { color: 'wine' });
  expect((await repo.habits())[0].color).toBe('wine');
});

it('upgrades existing habits to visible defaults and runs visibility migration only once', async () => {
  const { repo, db, sqlite } = await setup();
  await repo.import(doc([h('root')], [e('record', 'root')]));
  const before = await repo.export();
  sqlite.exec(
    'ALTER TABLE habits DROP COLUMN calendar_threshold; ALTER TABLE habits DROP COLUMN is_hidden; ALTER TABLE habits DROP COLUMN hide_from_overview; DELETE FROM schema_versions WHERE version>=5;',
  );
  await migrate(db as unknown as SQLiteDatabase);
  await migrate(db as unknown as SQLiteDatabase);
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
  expect(sqlite.prepare('SELECT MAX(version) version FROM schema_versions').get()?.version).toBe(8);
});

it('adds complete visibility to existing databases without touching previous visibility or entries', async () => {
  const { repo, sqlite, db } = await setup();
  await repo.import(doc([{ ...h('root'), hideFromOverview: true }], [e('record', 'root')]));
  const before = await repo.export();
  sqlite.exec(
    'ALTER TABLE habits DROP COLUMN calendar_threshold; ALTER TABLE habits DROP COLUMN is_hidden; DELETE FROM schema_versions WHERE version>=6;',
  );
  await migrate(db as unknown as SQLiteDatabase);
  await migrate(db as unknown as SQLiteDatabase);
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
});

it('upgrades version 6 without changing records and rejects invalid thresholds before writes', async () => {
  const { repo, db, sqlite } = await setup();
  await repo.import(doc([h('numeric')], [e('record', 'numeric')]));
  sqlite.exec('ALTER TABLE habits DROP COLUMN calendar_threshold; DELETE FROM schema_versions WHERE version>=7;');
  await migrate(db as unknown as SQLiteDatabase);
  await migrate(db as unknown as SQLiteDatabase);
  expect(await repo.entries()).toEqual([e('record', 'numeric')]);
  expect((await repo.habits())[0].calendarThreshold).toBeUndefined();
  await expect(
    repo.create({ name: 'Invalid', emoji: '📖', type: 'boolean', parentId: null, calendarThreshold: 1 }),
  ).rejects.toThrow();
  await expect(updateHabit(repo, 'numeric', { calendarThreshold: -1 })).rejects.toThrow();
  await expect(
    repo.editTree('numeric', [{ id: 'numeric', name: 'Changed', emoji: '•', calendarThreshold: 0 }], [], []),
  ).rejects.toThrow();
  expect((await repo.habits())[0].name).toBe('numeric');
  for (const threshold of [0, -1, Infinity])
    expect(() => validateImport(doc([{ ...h('invalid'), calendarThreshold: threshold }]))).toThrow();
  expect(() => validateImport(doc([{ ...h('duration'), type: 'duration', calendarThreshold: 0.5 }]))).toThrow();
  expect(sqlite.prepare('SELECT MAX(version) version FROM schema_versions').get()?.version).toBe(8);
});
