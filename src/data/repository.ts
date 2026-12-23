import { BranchEdit, planBranchEdit } from '@/domain/branchDay';
import { assertCalendarThreshold } from '@/domain/calendarThreshold';
import { validateEntry } from '@/domain/entries';
import { assertHabitAppearance } from '@/domain/habitAppearance';
import { assertHabitName } from '@/domain/habitName';
import type { HabitTypeChange } from '@/domain/habitTypeChange';
import { assertRootOnlyVisibility } from '@/domain/habitVisibility';
import { exportBackup, stageBackup } from './backup';
import { validateImport } from '@/domain/import';
import { archivedBranchIds, descendants } from '@/domain/tree';
import type { TreeAttachment } from '@/domain/treeAttachments';
import { CreateHabitInput, Entry, EntryInput, ExportData, Habit } from '@/domain/types';
import { makeId } from '@/utils/id';
import { SQLiteDatabase } from 'expo-sqlite';
import {
  collapseGeneralChild,
  countChildren,
  ensureGeneralChild,
  insertHabit,
  loadEntries,
  loadActivity,
  loadBranchEntries,
  loadEntryHabits,
  loadHabits,
  normalizeSiblingOrder,
} from './habitRows';
import { moveHabit } from './habitMoves';
import type { TreeDraftCreate, TreeDraftUpdate } from './treeDraft';
import { writeHabitTree } from './treeWrites';

export type { TreeDraftCreate, TreeDraftUpdate } from './treeDraft';

const NEW_ROOT_KEY = '__new_root__';
const timestamp = () => new Date().toISOString();
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'local';

function assertCreateInput(input: CreateHabitInput) {
  assertHabitName(input.name);
  assertCalendarThreshold(input.type, input.calendarThreshold);
  assertHabitAppearance(input.emoji, input.color);
  const isRoot = input.parentId === null;
  assertRootOnlyVisibility('hideFromOverview', input.hideFromOverview, isRoot);
  assertRootOnlyVisibility('isHidden', input.isHidden, isRoot);
}

function assertCreationParent(all: Habit[], parentId: string, type: Habit['type']) {
  const parent = all.find(habit => habit.id === parentId);
  if (!parent) throw new Error('Parent not found');
  if (parent.isGeneral || archivedBranchIds(all).has(parent.id)) throw new Error('Invalid creation destination');
  if (parent.type !== type) throw new Error('A branch must use one type');
}

/** Direct input on a parent is stored on its General child. */
function entryTarget(all: Habit[], habit: Habit): Habit {
  const children = all.filter(item => item.parentId === habit.id);
  if (!children.length) return habit;
  const general = children.find(item => item.isGeneral);
  if (!general) throw new Error('General child missing');
  return general;
}

export class HabitRepository {
  constructor(private db: SQLiteDatabase) {}

  habits() {
    return loadHabits(this.db);
  }

  activity(from?: string, to?: string) {
    return loadActivity(this.db, from, to);
  }

  branchEntries(rootId: string) {
    return loadBranchEntries(this.db, rootId);
  }

  entries(from?: string, to?: string) {
    return loadEntries(this.db, from, to);
  }

  async lastEntryThrough(date: string) {
    const row = await this.db.getFirstAsync<{ local_date: string }>(
      'SELECT local_date FROM entries WHERE local_date <= ? ORDER BY local_date DESC LIMIT 1',
      [date],
    );
    return row?.local_date ?? null;
  }

  async deleteAllData() {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync('DELETE FROM entries');
      await this.db.runAsync('DELETE FROM habits');
    });
  }

  async create(input: CreateHabitInput) {
    assertCreateInput(input);
    const now = timestamp();
    const id = makeId();
    await this.db.withTransactionAsync(async () => {
      if (input.parentId) {
        assertCreationParent(await this.habits(), input.parentId, input.type);
        await ensureGeneralChild(this.db, input.parentId, input.type, now);
      }
      await insertHabit(this.db, {
        id,
        parentId: input.parentId,
        name: input.name.trim(),
        emoji: input.emoji,
        type: input.type,
        sortOrder: await countChildren(this.db, input.parentId),
        color: input.color,
        calendarThreshold: input.calendarThreshold,
        hideFromOverview: input.hideFromOverview,
        isHidden: input.isHidden,
        createdAt: now,
      });
    });
    return id;
  }

  async createTree(
    input: CreateHabitInput,
    updates: TreeDraftUpdate[],
    creates: TreeDraftCreate[],
    moves: TreeAttachment[],
    rootKey = NEW_ROOT_KEY,
  ) {
    const id = makeId();
    const resolveParent = <T extends { parentKey: string }>(item: T): T => ({
      ...item,
      parentKey: item.parentKey === rootKey ? id : item.parentKey,
    });
    await writeHabitTree(this.db, id, updates, creates.map(resolveParent), [], moves.map(resolveParent), input);
    return id;
  }

  async editTree(
    rootId: string,
    updates: TreeDraftUpdate[],
    creates: TreeDraftCreate[],
    deletes: string[],
    moves: TreeAttachment[] = [],
    typeChange?: HabitTypeChange,
  ) {
    await writeHabitTree(this.db, rootId, updates, creates, deletes, moves, undefined, typeChange);
  }

  async saveEntry(input: EntryInput) {
    const all = await loadEntryHabits(this.db, input.habitId);
    const habit = all.find(item => item.id === input.habitId);
    if (!habit) throw new Error('Habit not found');
    if (archivedBranchIds(all).has(habit.id)) throw new Error('Archived habits cannot receive entries');
    const error = validateEntry(habit.type, input.value, input.localDate);
    if (error) throw new Error(error);
    const target = entryTarget(all, habit);
    const now = timestamp();
    await this.db.runAsync(
      'INSERT INTO entries(id,habit_id,value,occurred_at,local_date,timezone,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(habit_id,local_date) DO UPDATE SET value=excluded.value,occurred_at=excluded.occurred_at,timezone=excluded.timezone,updated_at=excluded.updated_at',
      [
        makeId(),
        target.id,
        input.value,
        input.occurredAt ?? now,
        input.localDate,
        input.timezone ?? deviceTimezone(),
        now,
        now,
      ],
    );
  }

  async editBranchDay(habitId: string, date: string, expected: Entry[], edits: BranchEdit[], destination: string) {
    await this.db.withTransactionAsync(async () => {
      const habits = await this.habits();
      const root = habits.find(habit => habit.id === habitId);
      if (!root) throw new Error('BRANCH_DAY_CHANGED');
      const records = await this.entries(date, date);
      if (destination !== date) records.push(...(await this.entries(destination, destination)));
      const changes = planBranchEdit(habits, records, root, date, expected, edits, destination);
      const now = timestamp();
      for (const { entry, value } of changes) {
        if (value === null) {
          await this.db.runAsync('DELETE FROM entries WHERE id=? AND local_date=?', [entry.id, date]);
        } else if (value !== entry.value || destination !== date) {
          await this.db.runAsync('UPDATE entries SET value=?,local_date=?,updated_at=? WHERE id=?', [
            value,
            destination,
            now,
            entry.id,
          ]);
        }
      }
    });
  }

  async clearEntry(habitId: string, date: string) {
    await this.db.runAsync(
      'DELETE FROM entries WHERE habit_id = COALESCE((SELECT id FROM habits WHERE parent_id = ? AND is_general = 1), ?) AND local_date = ?',
      [habitId, habitId, date],
    );
  }

  move(id: string, parentId: string | null, index: number) {
    return moveHabit(this.db, id, parentId, index);
  }

  async setHidden(id: string, hidden: boolean) {
    const habit = (await this.habits()).find(item => item.id === id);
    if (!habit || habit.parentId !== null || habit.isGeneral) throw new Error('Top-level habit not found');
    await this.db.runAsync('UPDATE habits SET is_hidden=?,updated_at=? WHERE id=?', [Number(hidden), timestamp(), id]);
  }

  async archive(id: string, archived: boolean) {
    const ids = await this.branchIds(id);
    const time = archived ? timestamp() : null;
    await this.db.withTransactionAsync(async () => {
      for (const habitId of ids) {
        await this.db.runAsync('UPDATE habits SET archived_at=? WHERE id=?', [time, habitId]);
      }
    });
  }

  async remove(id: string) {
    const item = (await this.habits()).find(habit => habit.id === id);
    if (!item) return;
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync('DELETE FROM habits WHERE id=?', [id]);
      await normalizeSiblingOrder(this.db, item.parentId);
      await collapseGeneralChild(this.db, item.parentId);
    });
  }

  async deletionImpact(id: string) {
    const all = await this.habits();
    const ids = [id, ...descendants(all, id).map(habit => habit.id)];
    const placeholders = ids.map(() => '?').join(',');
    const row = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) n FROM entries WHERE habit_id IN (${placeholders})`,
      ids,
    );
    return {
      habits: all.filter(habit => ids.includes(habit.id) && !habit.isGeneral).length,
      entries: row?.n ?? 0,
    };
  }

  async export(): Promise<ExportData> {
    return {
      version: 1,
      exportedAt: timestamp(),
      habits: await this.habits(),
      entries: await this.entries(),
    };
  }

  exportBackup(
    scope: string[] | null,
    kind: 'json' | 'csv',
    write: (text: string) => Promise<void>,
    progress: (count: number) => void,
  ) {
    return exportBackup(this.db, scope, kind, write, progress);
  }

  stageBackup(chunks: AsyncIterable<string>, progress: (count: number) => void) {
    return stageBackup(this.db, chunks, progress);
  }

  async import(raw: unknown) {
    const staged = await stageBackup(this.db, validateImport(raw), () => {});
    await staged.commit();
  }

  private async branchIds(id: string) {
    return [id, ...descendants(await this.habits(), id).map(habit => habit.id)];
  }
}
