import { archivedBranchIds, validateMove } from '@/domain/tree';
import type { Habit } from '@/domain/types';
import type { SQLiteDatabase } from 'expo-sqlite';
import { collapseGeneralChild, ensureGeneralChild, loadHabits, normalizeSiblingOrder } from './habitRows';

export async function moveHabit(db: SQLiteDatabase, id: string, parentId: string | null, index: number) {
  const { before, updatedAt, position } = await applyMove(db, id, parentId, index);
  // Keep the inverse in memory only for the lifetime of the notification.
  return async () => {
    await applyMove(db, id, before.parentId, before.sortOrder, { before, parentId, updatedAt, position });
  };
}

async function applyMove(
  db: SQLiteDatabase,
  id: string,
  parentId: string | null,
  index: number,
  undo?: { before: Habit; parentId: string | null; updatedAt: string; position: number },
) {
  let result!: { before: Habit; updatedAt: string; position: number };
  if (!Number.isInteger(index)) throw new Error('Invalid move position');
  await db.withTransactionAsync(async () => {
    const all = await loadHabits(db);
    const error = validateMove(all, id, parentId);
    if (error) throw new Error(error);
    const item = all.find(habit => habit.id === id)!;
    const archived = archivedBranchIds(all);
    if (item.isGeneral || archived.has(id)) throw new Error('Invalid move source');
    if (
      undo &&
      (item.parentId !== undo.parentId ||
        item.updatedAt !== undo.updatedAt ||
        item.sortOrder !== undo.position ||
        item.createdAt !== undo.before.createdAt)
    ) {
      throw new Error('Habit changed after the move');
    }
    const parent = all.find(habit => habit.id === parentId);
    if (parent?.isGeneral || (parent && archived.has(parent.id))) {
      throw new Error('Invalid move destination');
    }
    const now = new Date().toISOString();
    const changesParent = item.parentId !== parentId;
    if (changesParent && parentId) await ensureGeneralChild(db, parentId, item.type, now);

    const siblings = all
      .filter(habit => habit.parentId === parentId && !habit.isGeneral && habit.id !== id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const position = Math.max(0, Math.min(index, siblings.length));
    siblings.splice(position, 0, item);
    result = { before: item, updatedAt: changesParent ? now : item.updatedAt, position };

    // Root-only visibility flags are cleared when a habit leaves the top level.
    const isRoot = parentId === null;
    const visibility = undo?.before ?? item;
    await db.runAsync('UPDATE habits SET parent_id=?,hide_from_overview=?,is_hidden=?,updated_at=? WHERE id=?', [
      parentId,
      Number(isRoot && !!visibility.hideFromOverview),
      Number(isRoot && !!visibility.isHidden),
      result.updatedAt,
      id,
    ]);
    await normalizeSiblingOrder(db, item.parentId);
    for (let position = 0; position < siblings.length; position++) {
      await db.runAsync('UPDATE habits SET sort_order=? WHERE id=?', [position, siblings[position].id]);
    }
    if (changesParent) await collapseGeneralChild(db, item.parentId);
  });
  return result;
}
