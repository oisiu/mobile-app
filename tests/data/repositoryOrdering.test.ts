import { h, e, doc, setup } from './repositoryFixtures';
import { expect, it, vi } from 'vitest';
import { validateImport } from '../../src/domain/import';

it('keeps staged attachments in the preview order among newly created siblings', async () => {
  const { repo } = await setup();
  await repo.import(doc([h('root'), h('existing', null, 1)]));
  await repo.editTree(
    'root',
    [],
    [{ key: 'new', parentKey: 'root', name: 'New', emoji: '✨' }],
    [],
    [{ id: 'existing', parentKey: 'root', expectedParentId: null, index: 0 }],
  );
  const saved = await repo.export();
  expect(saved.habits.filter(h => h.parentId === 'root' && !h.isGeneral).map(h => [h.name, h.sortOrder])).toEqual([
    ['existing', 0],
    ['New', 1],
  ]);
  expect(() => validateImport(saved)).not.toThrow();
});

it('preserves draft insertion positions among existing, new and attached siblings at nested levels', async () => {
  const { repo } = await setup();
  await repo.import(
    doc(
      [
        h('root'),
        h('general', 'root', -1, true),
        h('existing', 'root'),
        h('nested-general', 'existing', -1, true),
        h('nested', 'existing'),
        h('source', null, 1),
      ],
      [e('record', 'nested')],
    ),
  );
  await repo.editTree(
    'root',
    [],
    [
      { key: 'first', parentKey: 'root', name: 'First', emoji: '✨', index: 0 },
      { key: 'nested-first', parentKey: 'existing', name: 'Nested first', emoji: '✨', index: 0 },
      { key: 'last', parentKey: 'root', name: 'Last', emoji: '✨', index: 3 },
    ],
    [],
    [{ id: 'source', parentKey: 'root', expectedParentId: null, index: 1 }],
  );
  const saved = await repo.export();
  expect(
    saved.habits.filter(item => item.parentId === 'root' && !item.isGeneral).map(item => [item.name, item.sortOrder]),
  ).toEqual([
    ['First', 0],
    ['source', 1],
    ['existing', 2],
    ['Last', 3],
  ]);
  expect(
    saved.habits
      .filter(item => item.parentId === 'existing' && !item.isGeneral)
      .map(item => [item.name, item.sortOrder]),
  ).toEqual([
    ['Nested first', 0],
    ['nested', 1],
  ]);
  expect(saved.entries).toEqual([e('record', 'nested')]);
  expect(() => validateImport(saved)).not.toThrow();
});

it('saves reordered existing children alongside new and attached siblings while preserving subtrees and records', async () => {
  const { repo, sqlite } = await setup();
  await repo.import(
    doc(
      [
        h('root'),
        h('general', 'root', -1, true),
        h('first', 'root'),
        h('first-general', 'first', -1, true),
        h('deep', 'first'),
        h('other', 'first', 1),
        h('second', 'root', 1),
        h('source', null, 1),
      ],
      [e('record', 'deep')],
    ),
  );
  const before = await repo.export();
  await repo.editTree(
    'root',
    [
      { id: 'second', name: 'second', emoji: '•', index: 0 },
      { id: 'first', name: 'first', emoji: '•', index: 3 },
      { id: 'other', name: 'other', emoji: '•', index: 0 },
      { id: 'deep', name: 'deep', emoji: '•', index: 1 },
    ],
    [{ key: 'new', parentKey: 'root', name: 'New', emoji: '✨', index: 1 }],
    [],
    [{ id: 'source', parentKey: 'root', expectedParentId: null, index: 2 }],
  );
  const saved = await repo.export(),
    siblings = (parent: string) =>
      saved.habits.filter(h => h.parentId === parent && !h.isGeneral).sort((a, b) => a.sortOrder - b.sortOrder);
  expect(siblings('root').map(h => h.name)).toEqual(['second', 'New', 'source', 'first']);
  expect(siblings('root').map(h => h.sortOrder)).toEqual([0, 1, 2, 3]);
  expect(siblings('first').map(h => h.id)).toEqual(['other', 'deep']);
  expect(siblings('first').map(h => h.sortOrder)).toEqual([0, 1]);
  expect(saved.entries).toEqual(before.entries);
  expect(saved.habits.filter(h => h.isGeneral).every(h => h.sortOrder === -1)).toBe(true);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(() => validateImport(saved)).not.toThrow();
});

it('rejects invalid existing-child positions and rolls back a failed reorder with its field edits', async () => {
  const { repo, db } = await setup();
  await repo.import(
    doc(
      [h('root'), h('general', 'root', -1, true), h('first', 'root'), h('second', 'root', 1)],
      [e('record', 'first')],
    ),
  );
  const before = await repo.export();
  for (const index of [-1, 0.5, NaN])
    await expect(repo.editTree('root', [{ id: 'first', name: 'Changed', emoji: '•', index }], [], [])).rejects.toThrow(
      'Invalid draft position',
    );
  for (const id of ['root', 'general'])
    await expect(repo.editTree('root', [{ id, name: id, emoji: '•', index: 0 }], [], [])).rejects.toThrow();
  const run = db.runAsync;
  vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
    if (sql.startsWith('UPDATE habits SET sort_order')) throw new Error('Synthetic reorder failure');
    return run(sql, params);
  });
  await expect(
    repo.editTree(
      'root',
      [
        { id: 'second', name: 'Changed', emoji: '•', index: 0 },
        { id: 'first', name: 'first', emoji: '•', index: 1 },
      ],
      [],
      [],
    ),
  ).rejects.toThrow('Synthetic reorder failure');
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
});

it('rejects conflicting final positions atomically and uses attachment positions for updated attached habits', async () => {
  const { repo } = await setup();
  await repo.import(
    doc(
      [h('root'), h('general', 'root', -1, true), h('first', 'root'), h('second', 'root', 1), h('source', null, 1)],
      [e('record', 'first')],
    ),
  );
  const before = await repo.export();
  await expect(
    repo.editTree(
      'root',
      [
        { id: 'first', name: 'Changed', emoji: '•', index: 0 },
        { id: 'second', name: 'second', emoji: '•', index: 0 },
      ],
      [{ key: 'new', parentKey: 'root', name: 'New', emoji: '✨', index: 1 }],
      [],
    ),
  ).rejects.toThrow('Conflicting draft positions');
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
  await repo.editTree(
    'root',
    [{ id: 'source', name: 'Source edited', emoji: '•', index: 99 }],
    [],
    [],
    [{ id: 'source', parentKey: 'root', expectedParentId: null, index: 0 }],
  );
  expect(
    (await repo.habits())
      .filter(h => h.parentId === 'root' && !h.isGeneral)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(h => h.id),
  ).toEqual(['source', 'first', 'second']);
});

it('rejects invalid insertion positions and rolls back a failed sibling-order write', async () => {
  const { repo, db } = await setup();
  await repo.import(doc([h('root')], [e('direct', 'root')]));
  const before = await repo.export();
  for (const index of [-1, 0.5, NaN])
    await expect(
      repo.editTree('root', [], [{ key: 'new', parentKey: 'root', name: 'New', emoji: '✨', index }], []),
    ).rejects.toThrow('Invalid draft position');
  const run = db.runAsync;
  vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
    if (sql.startsWith('UPDATE habits SET sort_order=')) throw new Error('Synthetic order failure');
    return run(sql, params);
  });
  await expect(
    repo.editTree('root', [], [{ key: 'new', parentKey: 'root', name: 'New', emoji: '✨', index: 0 }], []),
  ).rejects.toThrow('Synthetic order failure');
  expect(await repo.habits()).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
});
