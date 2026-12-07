import { now, date, h, e, doc, setup } from './repositoryFixtures';
import { describe, expect, it, vi } from 'vitest';
import { aggregate } from '../../src/domain/aggregation';
import { validateImport } from '../../src/domain/import';

describe('Existing category attachments', () => {
  it('groups recorded roots under a new category atomically and preserves metadata', async () => {
    const { repo } = await setup();
    await repo.import(
      doc(
        [
          { ...h('reading'), isHidden: true, hideFromOverview: true, color: 'blue' },
          h('painting', null, 1),
          h('general', 'painting', -1, true),
          h('canvas', 'painting'),
        ],
        [e('read', 'reading', 0), e('paint', 'canvas', 20)],
      ),
    );
    const before = await repo.entries();
    const id = await repo.createTree(
      { name: 'Leisure', emoji: '🎨', type: 'number', parentId: null },
      [],
      [],
      [
        { id: 'reading', parentKey: '__new_root__', expectedParentId: null },
        { id: 'painting', parentKey: '__new_root__', expectedParentId: null },
      ],
    );
    const saved = await repo.export();
    expect(saved.habits.filter(h => h.parentId === null).map(h => h.id)).toEqual([id]);
    expect(saved.habits.filter(h => h.parentId === id && !h.isGeneral).map(h => [h.id, h.sortOrder])).toEqual([
      ['reading', 0],
      ['painting', 1],
    ]);
    expect(saved.habits.find(h => h.id === 'reading')).toEqual(
      expect.objectContaining({ parentId: id, color: 'blue' }),
    );
    expect(saved.habits.find(h => h.id === 'reading')?.isHidden).toBeUndefined();
    expect(saved.habits.find(h => h.id === 'reading')?.hideFromOverview).toBeUndefined();
    expect(saved.entries).toEqual(before);
    expect(aggregate(saved.habits, saved.entries, id, new Set([date]))).toBe(20);
    expect(() => validateImport(saved)).not.toThrow();
  });
  it('moves a last child to a newly created grandchild and restores the former parent direct records', async () => {
    const { repo } = await setup();
    await repo.import(
      doc(
        [h('source'), h('source-general', 'source', -1, true), h('child', 'source'), h('target', null, 1)],
        [e('direct', 'source-general'), e('child-record', 'child'), e('target-record', 'target')],
      ),
    );
    await repo.editTree(
      'target',
      [],
      [{ key: 'new-child', parentKey: 'target', name: 'Arts', emoji: '🎨' }],
      [],
      [{ id: 'child', parentKey: 'new-child', expectedParentId: 'source' }],
    );
    const saved = await repo.export(),
      middle = saved.habits.find(h => h.name === 'Arts')!;
    expect(saved.habits.find(h => h.id === 'child')?.parentId).toBe(middle.id);
    expect(saved.habits.some(h => h.id === 'source-general')).toBe(false);
    expect(saved.entries.find(e => e.id === 'direct')).toEqual({ ...e('direct', 'source-general'), habitId: 'source' });
    expect(saved.entries.find(e => e.id === 'child-record')).toEqual(e('child-record', 'child'));
    expect(saved.entries.find(e => e.id === 'target-record')?.habitId).toBe(
      saved.habits.find(h => h.parentId === 'target' && h.isGeneral)?.id,
    );
    expect(() => validateImport(saved)).not.toThrow();
  });
  it('moves a nested subtree and normalizes remaining source siblings', async () => {
    const { repo } = await setup();
    await repo.import(
      doc(
        [
          h('source'),
          h('g', 'source', -1, true),
          h('branch', 'source'),
          h('branch-general', 'branch', -1, true),
          h('leaf', 'branch'),
          h('sibling', 'source', 1),
          h('target', null, 1),
        ],
        [e('nested', 'leaf')],
      ),
    );
    await repo.editTree('target', [], [], [], [{ id: 'branch', parentKey: 'target', expectedParentId: 'source' }]);
    const saved = await repo.export();
    expect(saved.habits.find(h => h.id === 'sibling')?.sortOrder).toBe(0);
    expect(saved.habits.find(h => h.id === 'leaf')?.parentId).toBe('branch');
    expect(saved.entries).toEqual([e('nested', 'leaf')]);
    expect(() => validateImport(saved)).not.toThrow();
  });
  it('rejects incompatible, stale, General, overlapping and cyclic attachments without changing data', async () => {
    const { repo } = await setup();
    await repo.import(
      doc([
        h('root'),
        h('g', 'root', -1, true),
        h('child', 'root'),
        h('other', null, 1),
        { ...h('boolean', null, 2), type: 'boolean' },
      ]),
    );
    const before = await repo.export();
    const invalid = [
      [{ id: 'boolean', parentKey: 'other', expectedParentId: null }],
      [{ id: 'child', parentKey: 'other', expectedParentId: null }],
      [{ id: 'g', parentKey: 'other', expectedParentId: 'root' }],
      [
        { id: 'root', parentKey: 'other', expectedParentId: null },
        { id: 'child', parentKey: 'other', expectedParentId: 'root' },
      ],
      [{ id: 'root', parentKey: 'child', expectedParentId: null }],
    ];
    for (const moves of invalid) {
      await expect(repo.editTree('other', [], [], [], moves)).rejects.toThrow();
      expect(await repo.habits()).toEqual(before.habits);
      expect(await repo.entries()).toEqual(before.entries);
    }
  });
  it('rolls back the new root, sibling changes and General transfers when an attachment write fails', async () => {
    const { repo, db } = await setup();
    await repo.import(doc([h('first'), h('second', null, 1)], [e('record', 'first')]));
    const before = await repo.export(),
      run = db.runAsync;
    vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
      if (sql.startsWith('UPDATE habits SET parent_id=') && params?.at(-1) === 'second')
        throw new Error('Synthetic attachment failure');
      return run(sql, params);
    });
    await expect(
      repo.createTree(
        { name: 'New', emoji: '✨', type: 'number', parentId: null },
        [],
        [],
        [
          { id: 'first', parentKey: '__new_root__', expectedParentId: null },
          { id: 'second', parentKey: '__new_root__', expectedParentId: null },
        ],
      ),
    ).rejects.toThrow('Synthetic attachment failure');
    expect(await repo.habits()).toEqual(before.habits);
    expect(await repo.entries()).toEqual(before.entries);
  });
});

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

it('treats active rows beneath an archived ancestor as archived for writes and attachments', async () => {
  const { repo } = await setup();
  await repo.import(
    doc(
      [
        h('root'),
        h('root-general', 'root', -1, true),
        { ...h('archived', 'root'), archivedAt: now },
        h('archived-general', 'archived', -1, true),
        h('leaf', 'archived'),
        h('source', null, 1),
      ],
      [e('record', 'leaf')],
    ),
  );
  const before = await repo.export();
  await expect(repo.create({ name: 'New', emoji: '', parentId: 'leaf', type: 'number' })).rejects.toThrow(
    'Invalid creation destination',
  );
  await expect(repo.move('source', 'leaf', 0)).rejects.toThrow('Invalid move destination');
  await expect(repo.saveEntry({ habitId: 'leaf', value: 8, localDate: date })).rejects.toThrow(
    'Archived habits cannot receive entries',
  );
  await expect(
    repo.editTree('root', [], [{ key: 'new', name: 'New', emoji: '', parentKey: 'leaf' }], []),
  ).rejects.toThrow('Invalid draft hierarchy');
  await expect(
    repo.editTree('root', [], [], [], [{ id: 'source', parentKey: 'leaf', expectedParentId: null }]),
  ).rejects.toThrow('Invalid attachment destination');
  await expect(
    repo.editTree('source', [], [], [], [{ id: 'leaf', parentKey: 'source', expectedParentId: 'archived' }]),
  ).rejects.toThrow('Invalid or changed category attachment');
  expect((await repo.export()).habits).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
  await repo.archive('archived', false);
  await repo.saveEntry({ habitId: 'leaf', value: 8, localDate: date });
  expect((await repo.entries())[0].value).toBe(8);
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

it('rolls back both source and destination direct-record transfers on a later attachment failure', async () => {
  const { repo, db } = await setup();
  await repo.import(
    doc(
      [
        h('source'),
        h('source-general', 'source', -1, true),
        h('child', 'source'),
        h('target', null, 1),
        h('second', null, 2),
      ],
      [e('source-direct', 'source-general'), e('target-direct', 'target'), e('child-entry', 'child')],
    ),
  );
  const before = await repo.export(),
    run = db.runAsync;
  vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
    if (sql.startsWith('UPDATE habits SET parent_id=') && params?.at(-1) === 'second')
      throw new Error('Synthetic later failure');
    return run(sql, params);
  });
  await expect(
    repo.editTree(
      'target',
      [],
      [],
      [],
      [
        { id: 'child', parentKey: 'target', expectedParentId: 'source' },
        { id: 'second', parentKey: 'target', expectedParentId: null },
      ],
    ),
  ).rejects.toThrow('Synthetic later failure');
  expect(await repo.habits()).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
  expect(() => validateImport({ ...before, exportedAt: 'now' })).not.toThrow();
});

it('preserves both parents direct records when moving the last child into a recorded leaf', async () => {
  const { repo } = await setup();
  await repo.import(
    doc(
      [h('source'), h('source-general', 'source', -1, true), h('child', 'source'), h('target', null, 1)],
      [e('source-direct', 'source-general', 0), e('target-direct', 'target'), e('child-record', 'child')],
    ),
  );
  await repo.move('child', 'target', 0);
  const saved = await repo.export(),
    general = saved.habits.find(h => h.parentId === 'target' && h.isGeneral)!;
  expect(saved.habits.some(h => h.id === 'source-general')).toBe(false);
  expect(saved.entries.find(e => e.id === 'source-direct')).toEqual({
    ...e('source-direct', 'source-general', 0),
    habitId: 'source',
  });
  expect(saved.entries.find(e => e.id === 'target-direct')).toEqual({
    ...e('target-direct', 'target'),
    habitId: general.id,
  });
  expect(saved.entries.find(e => e.id === 'child-record')).toEqual(e('child-record', 'child'));
  expect(() => validateImport(saved)).not.toThrow();
  await repo.move('child', null, 1);
  const detached = await repo.export();
  expect(detached.habits.some(h => h.id === general.id)).toBe(false);
  expect(detached.entries.find(e => e.id === 'target-direct')).toEqual(e('target-direct', 'target'));
  expect(() => validateImport(detached)).not.toThrow();
});
