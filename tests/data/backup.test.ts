import { expect, it, vi } from 'vitest';
import { doc, h, e, setup } from './repositoryFixtures';
import { addDays } from '../../src/utils/dates';
import { exportEntriesCsv } from '../../src/domain/export';
import { MAX_INLINE_IMPORT_BYTES } from '../../src/domain/import';

async function* chunks(raw: string, width = 32767) {
  for (let i = 0; i < raw.length; i += width) yield raw.slice(i, i + width);
}

it('round trips a multi-year v1 backup above the inline threshold without full entry reads', async () => {
  const { repo } = await setup(),
    copy = await setup();
  const habits = Array.from({ length: 20 }, (_, i) => h('habit' + i, null, i));
  const entries = habits.flatMap(habit =>
    Array.from({ length: 1500 }, (_, i) => ({
      ...e(habit.id + '-' + i, habit.id),
      localDate: addDays('2020-01-01', i),
    })),
  );
  await repo.import(doc(habits, entries));
  const read = vi.spyOn(repo, 'entries'),
    progress = vi.fn();
  const parts: string[] = [];
  await repo.exportBackup(
    null,
    'json',
    async text => {
      parts.push(text);
    },
    progress,
  );
  expect(read).not.toHaveBeenCalled();
  expect(progress).toHaveBeenLastCalledWith(30000);
  const raw = parts.join('');
  expect(raw.length).toBeGreaterThan(MAX_INLINE_IMPORT_BYTES);
  const staged = await copy.repo.stageBackup(chunks(raw), progress);
  expect(staged.entries).toBe(entries.length);
  expect(await copy.repo.habits()).toHaveLength(0);
  await staged.commit();
  const saved = await copy.repo.entries();
  expect(saved).toHaveLength(entries.length);
  expect(saved.at(-1)).toEqual(entries.at(-1));
  expect(copy.sqlite.prepare('SELECT * FROM sqlite_temp_master').all()).toEqual([]);
});
it('accepts reordered pretty JSON across escaped characters and discards canceled transfers', async () => {
  const { repo, sqlite } = await setup();
  const entry = e('📖 " \\ } ], [', 'a');
  const raw = JSON.stringify({ entries: [entry], version: 1, habits: [h('a')] }, null, 2);
  const staged = await repo.stageBackup(chunks(raw, 1), vi.fn());
  await staged.discard();
  expect(sqlite.prepare('SELECT * FROM sqlite_temp_master').all()).toEqual([]);
  expect(await repo.habits()).toEqual([]);
  await (await repo.stageBackup(chunks(raw, 2), vi.fn())).commit();
  expect(await repo.entries()).toEqual([entry]);
});
it('exports scoped CSV with a single header across pages', async () => {
  const { repo } = await setup();
  const entries = Array.from({ length: 505 }, (_, i) => ({
    ...e(String(i), 'a'),
    localDate: addDays('2020-01-01', i),
  }));
  await repo.import(doc([h('a'), h('b', null, 1)], [...entries, e('other', 'b')]));
  let raw = '';
  await repo.exportBackup(
    ['a'],
    'csv',
    async text => {
      raw += text;
    },
    vi.fn(),
  );
  expect(raw).toBe(exportEntriesCsv(doc([h('a')], entries)));
});
it('rolls back a late daily conflict and cleans staged tables on duplicate or malformed data', async () => {
  const { repo, sqlite } = await setup();
  await repo.import(doc([h('root')], [e('saved', 'root')]));
  const entries = Array.from({ length: 260 }, (_, i) => ({
    ...e(String(i), 'new'),
    localDate: addDays('2020-01-01', i),
  }));
  const data = doc([h('root'), h('new', null, 1)], [...entries, e('collision', 'root')]);
  const staged = await repo.stageBackup(chunks(JSON.stringify(data)), vi.fn());
  await expect(staged.commit()).rejects.toThrow(/daily/i);
  expect(await repo.entries()).toEqual([e('saved', 'root')]);
  expect(await repo.habits()).toEqual([h('root')]);
  data.entries.push(entries[0]);
  for (const raw of [
    JSON.stringify(data),
    JSON.stringify(data).slice(0, -3),
    '{"entries":[{},]}',
    '{"entries":[],"entries":[]}',
  ]) {
    await expect(repo.stageBackup(chunks(raw), vi.fn())).rejects.toThrow();
    expect(sqlite.prepare('SELECT * FROM sqlite_temp_master').all()).toEqual([]);
  }
});
