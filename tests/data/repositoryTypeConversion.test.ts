import { now, date, h, e, doc, setup } from './repositoryFixtures';
import { descendants } from '../../src/domain/tree';
import { expect, it, vi } from 'vitest';
import type { HabitRepository } from '../../src/data/repository';
import { validateImport } from '../../src/domain/import';
import { Habit } from '../../src/domain/types';

async function typeChangeRequest(repo: HabitRepository, id: string, to: Habit['type'], value?: number) {
  const all = await repo.habits(),
    root = all.find(h => h.id === id)!,
    branch = [root, ...descendants(all, id)],
    ids = new Set(branch.map(h => h.id));
  return {
    from: root.type,
    to,
    expectedHabitIds: [...ids],
    expectedEntries: (await repo.entries()).filter(e => ids.has(e.habitId)),
    ...(root.type === 'boolean' ? { trueValue: value } : to !== 'boolean' ? { unitDurationSeconds: value } : {}),
  };
}

it.each(['number', 'duration'] as const)(
  'converts a complete Boolean branch to %s without losing history metadata',
  async to => {
    const { repo } = await setup();
    await repo.import(
      doc(
        [
          { ...h('root'), type: 'boolean' },
          { ...h('g', 'root', -1, true), type: 'boolean' },
          { ...h('child', 'root'), type: 'boolean' },
          { ...h('archived', 'root', 1), type: 'boolean', archivedAt: now },
          h('unrelated', null, 1),
        ],
        [
          e('direct', 'g', 1),
          e('false', 'child', 0),
          e('archived-record', 'archived', 1),
          e('unrelated-record', 'unrelated', 3),
        ],
      ),
    );
    const before = await repo.entries(),
      change = await typeChangeRequest(repo, 'root', to, to === 'number' ? 2 : 5400);
    await repo.editTree('root', [], [], [], [], change);
    const saved = await repo.export();
    expect(saved.habits.filter(h => change.expectedHabitIds.includes(h.id)).every(h => h.type === to)).toBe(true);
    expect(saved.entries.find(e => e.id === 'false')?.value).toBe(0);
    for (const id of ['direct', 'archived-record']) {
      const record = saved.entries.find(e => e.id === id)!;
      expect(record.value).toBe(to === 'number' ? 2 : 5400);
      expect({
        ...record,
        value: before.find(e => e.id === id)!.value,
        updatedAt: before.find(e => e.id === id)!.updatedAt,
      }).toEqual(before.find(e => e.id === id));
    }
    expect(saved.entries.find(e => e.id === 'unrelated-record')).toEqual(before.find(e => e.id === 'unrelated-record'));
    expect(() => validateImport(saved)).not.toThrow();
  },
);

it.each(['number', 'duration'] as const)(
  'permanently converts %s records including zero to Boolean and clears thresholds',
  async from => {
    const { repo } = await setup();
    await repo.import(
      doc(
        [
          { ...h('root'), type: from, calendarThreshold: 10 },
          { ...h('g', 'root', -1, true), type: from },
          { ...h('child', 'root'), type: from, calendarThreshold: 20 },
        ],
        [e('zero', 'g', 0), e('positive', 'child', 100)],
      ),
    );
    await repo.editTree('root', [], [], [], [], await typeChangeRequest(repo, 'root', 'boolean'));
    const saved = await repo.export();
    expect(saved.entries.map(e => e.value)).toEqual([1, 1]);
    expect(saved.habits.every(h => h.type === 'boolean' && h.calendarThreshold === undefined)).toBe(true);
    expect(() => validateImport(saved)).not.toThrow();
  },
);

it('converts quantities and durations proportionally using the chosen seconds per unit', async () => {
  const { repo } = await setup();
  await repo.import(doc([h('root')], [e('record', 'root', 2.5)]));
  await repo.editTree('root', [], [], [], [], await typeChangeRequest(repo, 'root', 'duration', 1800));
  expect((await repo.entries())[0].value).toBe(4500);
  await repo.editTree('root', [], [], [], [], await typeChangeRequest(repo, 'root', 'number', 1800));
  expect((await repo.entries())[0].value).toBe(2.5);
  const saved = await repo.export();
  expect(() => validateImport(saved)).not.toThrow();
});

it('rejects history changed after confirmation without saving other draft edits', async () => {
  const { repo } = await setup();
  await repo.import(doc([h('root')], [e('record', 'root', 2)]));
  const change = await typeChangeRequest(repo, 'root', 'boolean');
  await repo.saveEntry({ habitId: 'root', localDate: date, value: 4 });
  const before = await repo.export();
  await expect(
    repo.editTree('root', [{ id: 'root', name: 'Changed', emoji: '•' }], [], [], [], change),
  ).rejects.toThrow('TYPE_CHANGE_STALE');
  expect(await repo.habits()).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
});

it('rolls back type, history, thresholds and tree edits if a later write fails', async () => {
  const { repo, db } = await setup();
  await repo.import(
    doc(
      [{ ...h('root'), calendarThreshold: 20 }, h('g', 'root', -1, true), h('child', 'root')],
      [e('record', 'child', 2)],
    ),
  );
  const change = await typeChangeRequest(repo, 'root', 'boolean'),
    before = await repo.export(),
    run = db.runAsync;
  vi.spyOn(db, 'runAsync').mockImplementation(async (sql, params) => {
    if (sql.startsWith('UPDATE habits SET name=')) throw new Error('Synthetic conversion failure');
    return run(sql, params);
  });
  await expect(
    repo.editTree('root', [{ id: 'root', name: 'Changed', emoji: '•', calendarThreshold: null }], [], [], [], change),
  ).rejects.toThrow('Synthetic conversion failure');
  expect(await repo.habits()).toEqual(before.habits);
  expect(await repo.entries()).toEqual(before.entries);
});

it('converts only the original branch before adding compatible target-type categories and new children', async () => {
  const { repo } = await setup();
  await repo.import(
    doc(
      [{ ...h('root'), type: 'boolean' }, h('existing', null, 1)],
      [e('yes', 'root', 1), e('quantity', 'existing', 5)],
    ),
  );
  await repo.editTree(
    'root',
    [],
    [{ key: 'new', parentKey: 'root', name: 'New', emoji: '✨' }],
    [],
    [{ id: 'existing', parentKey: 'root', expectedParentId: null }],
    await typeChangeRequest(repo, 'root', 'number', 2),
  );
  const saved = await repo.export();
  expect(saved.entries.find(e => e.id === 'yes')?.value).toBe(2);
  expect(saved.entries.find(e => e.id === 'quantity')?.value).toBe(5);
  expect(saved.habits.every(h => h.type === 'number')).toBe(true);
  expect(() => validateImport(saved)).not.toThrow();
});
