import type { ActivityEntry, Entry, Habit, HabitType } from '@/domain/types';
import { makeId } from '@/utils/id';
import type { SQLiteDatabase } from 'expo-sqlite';

interface HabitRow {
  id: string;
  parent_id: string | null;
  name: string;
  emoji: string;
  color: Habit['color'];
  calendar_threshold: number | null;
  hide_from_overview: number;
  is_hidden: number;
  type: HabitType;
  sort_order: number;
  is_general: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EntryRow {
  id: string;
  habit_id: string;
  value: number;
  occurred_at: string;
  local_date: string;
  timezone: string;
  created_at: string;
  updated_at: string;
}

/** Fields needed to insert a habit; optional preferences default to unset. */
export type NewHabit = Pick<Habit, 'id' | 'parentId' | 'name' | 'emoji' | 'type' | 'sortOrder'> &
  Partial<Pick<Habit, 'isGeneral' | 'archivedAt' | 'color' | 'calendarThreshold' | 'hideFromOverview' | 'isHidden'>> & {
    createdAt: string;
    updatedAt?: string;
  };

const GENERAL_NAME = 'General';
const GENERAL_EMOJI = '•';
const GENERAL_SORT_ORDER = -1;

// Optional preferences are omitted rather than stored as null/false so exports stay minimal.
function toHabit(row: HabitRow): Habit {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    emoji: row.emoji,
    ...(row.color ? { color: row.color } : {}),
    ...(row.hide_from_overview ? { hideFromOverview: true } : {}),
    ...(row.is_hidden ? { isHidden: true } : {}),
    ...(row.calendar_threshold != null ? { calendarThreshold: row.calendar_threshold } : {}),
    type: row.type,
    sortOrder: row.sort_order,
    isGeneral: !!row.is_general,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function shared(pool: Map<string, string>, value: string) {
  const known = pool.get(value);
  if (known !== undefined) return known;
  pool.set(value, value);
  return value;
}

// Scope string pools to a single read so deleted data is never pinned by the repository.
export function fullEntries(rows: EntryRow[]): Entry[] {
  const ids = new Map<string, string>(),
    dates = new Map<string, string>(),
    zones = new Map<string, string>();
  return rows.map(row => {
    const createdAt = row.created_at;
    const updatedAt = row.updated_at === createdAt ? createdAt : row.updated_at;
    return {
      id: row.id,
      habitId: shared(ids, row.habit_id),
      value: row.value,
      occurredAt:
        row.occurred_at === updatedAt ? updatedAt : row.occurred_at === createdAt ? createdAt : row.occurred_at,
      localDate: shared(dates, row.local_date),
      timezone: shared(zones, row.timezone),
      createdAt,
      updatedAt,
    };
  });
}

// Read only fields used for display and aggregation, including explicit zeroes.
export async function loadActivity(db: SQLiteDatabase, from?: string, to?: string): Promise<ActivityEntry[]> {
  const columns = 'SELECT habit_id AS habitId,local_date AS localDate,value FROM entries';
  const rows =
    from && to
      ? await db.getAllAsync<ActivityEntry>(columns + ' WHERE local_date BETWEEN ? AND ?', [from, to])
      : await db.getAllAsync<ActivityEntry>(columns);
  const ids = new Map<string, string>(),
    dates = new Map<string, string>();
  return rows.map(row => ({
    habitId: shared(ids, row.habitId),
    localDate: shared(dates, row.localDate),
    value: row.value,
  }));
}

export async function loadBranchEntries(db: SQLiteDatabase, rootId: string) {
  const rows = await db.getAllAsync<EntryRow>(
    `WITH RECURSIVE branch(id) AS (
       SELECT id FROM habits WHERE id=?
       UNION SELECT h.id FROM habits h JOIN branch b ON h.parent_id=b.id
     ) SELECT * FROM entries WHERE habit_id IN (SELECT id FROM branch)`,
    [rootId],
  );
  return fullEntries(rows);
}

export async function loadHabits(db: SQLiteDatabase): Promise<Habit[]> {
  const rows = await db.getAllAsync<HabitRow>('SELECT * FROM habits ORDER BY parent_id,sort_order');
  return rows.map(toHabit);
}

/** An entry needs its ancestor chain for archive checks and its direct children for General routing. */
export async function loadEntryHabits(db: SQLiteDatabase, id: string): Promise<Habit[]> {
  const rows = await db.getAllAsync<HabitRow>(
    `WITH RECURSIVE lineage(id, parent_id) AS (
       SELECT id, parent_id FROM habits WHERE id = ?
       UNION
       SELECT h.id, h.parent_id FROM habits h JOIN lineage ON h.id = lineage.parent_id
     )
     SELECT * FROM habits WHERE id IN (SELECT id FROM lineage) OR parent_id = ?`,
    [id, id],
  );
  return rows.map(toHabit);
}

export async function loadEntries(db: SQLiteDatabase, from?: string, to?: string): Promise<Entry[]> {
  const rows =
    from && to
      ? await db.getAllAsync<EntryRow>('SELECT * FROM entries WHERE local_date BETWEEN ? AND ?', [from, to])
      : await db.getAllAsync<EntryRow>('SELECT * FROM entries');
  return fullEntries(rows);
}

export async function insertHabit(db: SQLiteDatabase, habit: NewHabit): Promise<void> {
  await db.runAsync(
    'INSERT INTO habits(id,parent_id,name,emoji,type,sort_order,is_general,archived_at,created_at,updated_at,color,calendar_threshold,hide_from_overview,is_hidden) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [
      habit.id,
      habit.parentId,
      habit.name,
      habit.emoji,
      habit.type,
      habit.sortOrder,
      Number(habit.isGeneral ?? false),
      habit.archivedAt ?? null,
      habit.createdAt,
      habit.updatedAt ?? habit.createdAt,
      habit.color ?? null,
      habit.calendarThreshold ?? null,
      Number(habit.hideFromOverview ?? false),
      Number(habit.isHidden ?? false),
    ],
  );
}

/** Counts real (non-General) children; `null` counts roots. */
export async function countChildren(db: SQLiteDatabase, parentId: string | null): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) n FROM habits WHERE parent_id IS ? AND is_general=0',
    [parentId],
  );
  return row?.n ?? 0;
}

/** Rewrites real sibling positions as `0..n-1`, keeping their current relative order. */
export async function normalizeSiblingOrder(db: SQLiteDatabase, parentId: string | null): Promise<void> {
  const rows = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM habits WHERE parent_id IS ? AND is_general=0 ORDER BY sort_order,id',
    [parentId],
  );
  for (let index = 0; index < rows.length; index++) {
    await db.runAsync('UPDATE habits SET sort_order=? WHERE id=?', [index, rows[index].id]);
  }
}

async function findGeneralChildId(db: SQLiteDatabase, parentId: string): Promise<string | undefined> {
  const row = await db.getFirstAsync<{ id: string }>('SELECT id FROM habits WHERE parent_id=? AND is_general=1', [
    parentId,
  ]);
  return row?.id;
}

/**
 * A habit about to gain children needs a General child to own its direct records.
 * Creates one if missing and moves the parent's records onto it.
 */
export async function ensureGeneralChild(
  db: SQLiteDatabase,
  parentId: string,
  type: HabitType,
  now: string,
): Promise<void> {
  if (await findGeneralChildId(db, parentId)) return;
  const generalId = makeId();
  await insertHabit(db, {
    id: generalId,
    parentId,
    name: GENERAL_NAME,
    emoji: GENERAL_EMOJI,
    type,
    sortOrder: GENERAL_SORT_ORDER,
    isGeneral: true,
    createdAt: now,
  });
  await db.runAsync('UPDATE entries SET habit_id=? WHERE habit_id=?', [generalId, parentId]);
}

/**
 * A habit that lost its last real child becomes a leaf again:
 * its General records move back onto it and General is removed.
 */
export async function collapseGeneralChild(db: SQLiteDatabase, parentId: string | null): Promise<void> {
  if (!parentId || (await countChildren(db, parentId))) return;
  const generalId = await findGeneralChildId(db, parentId);
  if (!generalId) return;
  await db.runAsync('UPDATE entries SET habit_id=? WHERE habit_id=?', [parentId, generalId]);
  await db.runAsync('DELETE FROM habits WHERE id=?', [generalId]);
}
