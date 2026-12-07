import { now, h, e, doc, setup } from './repositoryFixtures';
import { expect, it, vi } from 'vitest';
import { validateImport } from '../../src/domain/import';

it('clears root visibility flags when a root moves into another category', async () => {
  const { repo } = await setup();
  await repo.import(
    doc([{ ...h('hidden'), isHidden: true, hideFromOverview: true }, h('target', null, 1)], [e('record', 'hidden')]),
  );
  await repo.move('hidden', 'target', 0);
  const saved = await repo.export(),
    moved = saved.habits.find(h => h.id === 'hidden')!;
  expect(moved.isHidden).toBeUndefined();
  expect(moved.hideFromOverview).toBeUndefined();
  expect(saved.entries).toEqual([e('record', 'hidden')]);
  expect(() => validateImport(saved)).not.toThrow();
});

it('rejects moving General nodes or placing categories below General and archived parents', async () => {
  const { repo } = await setup();
  await repo.import(
    doc([
      h('root'),
      h('general', 'root', -1, true),
      h('child', 'root'),
      h('other', null, 1),
      { ...h('archived', null, 2), archivedAt: now },
    ]),
  );
  const before = await repo.habits();
  await expect(repo.move('general', null, 0)).rejects.toThrow();
  await expect(repo.move('other', 'general', 0)).rejects.toThrow();
  await expect(repo.move('other', 'archived', 0)).rejects.toThrow();
  for (const index of [NaN, Infinity, 0.5])
    await expect(repo.move('other', null, index)).rejects.toThrow('Invalid move position');
  expect(await repo.habits()).toEqual(before);
});

it('rolls back destination records and General creation when a cross-parent move fails', async () => {
  const { repo, db } = await setup();
  await repo.import(doc([h('source'), h('target', null, 1)], [e('direct', 'target')]));
  const before = await repo.export(),
    run = db.runAsync;
  vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
    if (sql.startsWith('UPDATE habits SET parent_id=')) throw new Error('Synthetic move failure');
    return run(sql, params);
  });
  await expect(repo.move('source', 'target', 0)).rejects.toThrow('Synthetic move failure');
  expect(await repo.habits()).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
});

it('rejects creating children beneath General and archived parents without changing data', async () => {
  const { repo } = await setup();
  await repo.import(
    doc(
      [h('root'), h('general', 'root', -1, true), h('child', 'root'), { ...h('archived', null, 1), archivedAt: now }],
      [e('record', 'general')],
    ),
  );
  const before = await repo.export();
  for (const parentId of ['general', 'archived'])
    await expect(repo.create({ name: 'Child', emoji: '', type: 'number', parentId })).rejects.toThrow(
      'Invalid creation destination',
    );
  const after = await repo.export();
  expect(after.habits).toEqual(before.habits);
  expect(after.entries).toEqual(before.entries);
  expect(() => validateImport(after)).not.toThrow();
});

it('validates a new child against the parent state inside its transaction', async () => {
  const { repo, db, sqlite } = await setup();
  await repo.import(doc([h('root')], [e('record', 'root')]));
  const transaction = db.withTransactionAsync;
  vi.spyOn(db, 'withTransactionAsync').mockImplementationOnce(async action => {
    sqlite.prepare('UPDATE habits SET archived_at=? WHERE id=?').run(now, 'root');
    return transaction(action);
  });
  await expect(repo.create({ name: 'Child', emoji: '', type: 'number', parentId: 'root' })).rejects.toThrow(
    'Invalid creation destination',
  );
  expect(await repo.habits()).toEqual([{ ...h('root'), archivedAt: now }]);
  expect(await repo.entries()).toEqual([e('record', 'root')]);
});
