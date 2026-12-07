import { now, date, h, e, doc, setup } from './repositoryFixtures';
import { describe, expect, it, vi } from 'vitest';
import { aggregate } from '../../src/domain/aggregation';
import { planImport, validateImport } from '../../src/domain/import';

describe('Safe import integrity', () => {
  it('persists root reordering with sequential positions while preserving descendants and entries', async () => {
    const { repo } = await setup();
    await repo.import(
      doc(
        [h('first'), h('general', 'first', -1, true), h('child', 'first'), h('second', null, 1), h('third', null, 2)],
        [e('record', 'child')],
      ),
    );
    await repo.move('first', null, 2);
    const saved = await repo.export();
    expect(saved.habits.filter(item => item.parentId === null).map(item => [item.id, item.sortOrder])).toEqual([
      ['second', 0],
      ['third', 1],
      ['first', 2],
    ]);
    expect(saved.habits.find(item => item.id === 'first')?.updatedAt).toBe(now);
    expect(saved.habits.find(item => item.id === 'child')?.parentId).toBe('first');
    expect(saved.entries).toEqual([e('record', 'child')]);
    expect(() => validateImport(saved)).not.toThrow();
    await repo.move('first', null, 0);
    expect((await repo.habits()).filter(item => item.parentId === null).map(item => item.id)).toEqual([
      'first',
      'second',
      'third',
    ]);
  });
  it('rolls back all sibling positions when a reorder write fails', async () => {
    const { repo, db } = await setup();
    await repo.import(doc([h('first'), h('second', null, 1), h('third', null, 2)]));
    const before = await repo.habits(),
      run = db.runAsync;
    let writes = 0;
    vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
      if (sql.startsWith('UPDATE habits SET sort_order') && ++writes === 2)
        throw new Error('Synthetic reorder failure');
      return run(sql, params);
    });
    await expect(repo.move('first', null, 2)).rejects.toThrow('Synthetic reorder failure');
    expect(await repo.habits()).toEqual(before);
  });
  it('deletes all archived and visible habits and records without removing migration history', async () => {
    const { repo, sqlite } = await setup();
    await repo.import(
      doc(
        [h('root'), h('general', 'root', -1, true), { ...h('child', 'root'), archivedAt: now }],
        [e('record', 'child')],
      ),
    );
    await repo.deleteAllData();
    expect(await repo.habits()).toEqual([]);
    expect(await repo.entries()).toEqual([]);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM schema_versions').get()?.n).toBeGreaterThan(0);
    await repo.deleteAllData();
    await repo.import(doc([h('fresh')], [e('fresh-record', 'fresh')]));
    expect(await repo.habits()).toHaveLength(1);
  });
  it('rolls back record deletion when deleting habits fails', async () => {
    const { repo, db } = await setup();
    await repo.import(doc([h('root')], [e('record', 'root')]));
    const run = db.runAsync;
    vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
      if (sql === 'DELETE FROM habits') throw new Error('Synthetic write failure');
      return run(sql, params);
    });
    await expect(repo.deleteAllData()).rejects.toThrow('Synthetic write failure');
    expect(await repo.entries()).toHaveLength(1);
    expect(await repo.habits()).toHaveLength(1);
  });
  it('appends new siblings in incoming order and supports repeated imports', async () => {
    const { repo } = await setup();
    await repo.import(doc([h('existing')]));
    const incoming = doc([h('last', null, 1), h('first')]);
    await repo.import(incoming);
    await repo.import(incoming);
    const exported = await repo.export();
    expect(exported.habits.map(h => [h.id, h.sortOrder])).toEqual([
      ['existing', 0],
      ['first', 1],
      ['last', 2],
    ]);
    expect(() => validateImport(exported)).not.toThrow();
  });
  it('imports a fresh hierarchy with children before parents in the file', async () => {
    const { repo } = await setup();
    await repo.import(doc([h('child', 'root'), h('general', 'root', -1, true), h('root')], [e('record', 'child')]));
    const exported = await repo.export();
    expect(exported.habits).toHaveLength(3);
    expect(aggregate(exported.habits, exported.entries, 'root', new Set([date]))).toBe(5);
  });
  it('preserves totals and entry metadata when an existing leaf becomes a branch', async () => {
    const { repo } = await setup(),
      root = h('root'),
      record = e('old', 'root');
    await repo.import(doc([root], [record]));
    const incoming = doc([h('child', 'root'), h('general', 'root', -1, true), root], [e('new', 'child', 3)]);
    await repo.import(incoming);
    await repo.import(incoming);
    const exported = await repo.export();
    expect(exported.entries.find(e => e.id === 'old')).toEqual({ ...record, habitId: 'general' });
    expect(aggregate(exported.habits, exported.entries, 'root', new Set([date]))).toBe(8);
    expect(() => validateImport(exported)).not.toThrow();
  });
  it('rejects a destination daily conflict after General routing without changing stored data', async () => {
    const { repo } = await setup(),
      root = h('root');
    await repo.import(doc([root], [e('old', 'root')]));
    await expect(
      repo.import(doc([root, h('general', 'root', -1, true), h('child', 'root')], [e('new', 'general')])),
    ).rejects.toThrow(/daily/i);
    expect((await repo.export()).habits).toEqual([root]);
    expect(await repo.entries()).toEqual([e('old', 'root')]);
  });
  it('rejects a second General when combining otherwise valid documents', () => {
    const root = h('root'),
      child = h('child', 'root');
    expect(() =>
      planImport(
        doc([root, child, h('general', 'root', -1, true)]),
        doc([root, child, h('other-general', 'root', -1, true)]),
      ),
    ).toThrow(/General/);
  });
  it('rolls back inserted children and transferred records after an injected write failure', async () => {
    const { repo, sqlite } = await setup(),
      root = h('root');
    await repo.import(doc([root], [e('old', 'root')]));
    sqlite.exec(
      "CREATE TRIGGER fail_entry BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT,'injected failure'); END;",
    );
    await expect(
      repo.import(doc([root, h('general', 'root', -1, true), h('child', 'root')], [e('new', 'child')])),
    ).rejects.toThrow('injected failure');
    expect((await repo.export()).habits).toEqual([root]);
    expect(await repo.entries()).toEqual([e('old', 'root')]);
  });
  it.each([
    [h('root'), h('child', 'root')],
    [h('general', null, -1, true)],
    [h('root'), h('general', 'root', 0, true), h('child', 'root')],
    [h('root'), h('general', 'root', -1, true)],
    [h('root'), h('general', 'root', -1, true), h('child', 'root'), h('nested', 'general')],
  ])('rejects noncanonical General structures %#', (...habits) => {
    expect(() => validateImport(doc(habits))).toThrow(/General/);
  });
  it('rejects direct parent records instead of accepting invisible totals', () => {
    expect(() =>
      validateImport(doc([h('root'), h('general', 'root', -1, true), h('child', 'root')], [e('record', 'root')])),
    ).toThrow(/entry/);
  });
});
