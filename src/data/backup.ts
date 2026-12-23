import { readBackup, writeBackup } from '@/domain/backup';
import { selectExportCategory } from '@/domain/export';
import { planImport, entryPageValidator } from '@/domain/import';
import type { Entry, ExportData, Habit } from '@/domain/types';
import type { SQLiteDatabase } from 'expo-sqlite';
import { type EntryRow, fullEntries, loadHabits, insertHabit } from './habitRows';

let transferId = 0;
type Progress = (count: number) => void;

export async function exportBackup(
  db: SQLiteDatabase,
  scope: string[] | null,
  kind: 'json' | 'csv',
  write: (text: string) => Promise<void>,
  progress: Progress,
) {
  const table = 'outgoing_' + ++transferId;
  let habits: Habit[] = [];
  try {
    await db.withTransactionAsync(async () => {
      habits = await loadHabits(db);
      await db.execAsync(`CREATE TEMP TABLE ${table} AS SELECT * FROM entries`);
    });
    const header = selectExportCategory(
      { version: 1, exportedAt: new Date().toISOString(), habits, entries: [] },
      scope,
    );
    const ids = new Set(header.habits.map(h => h.id));
    async function* pages() {
      let cursor = 0;
      while (true) {
        const rows = await db.getAllAsync<EntryRow & { cursor: number }>(
          `SELECT rowid AS cursor,* FROM ${table} WHERE rowid>? ORDER BY rowid LIMIT 500`,
          [cursor],
        );
        if (!rows.length) return;
        cursor = rows[rows.length - 1].cursor;
        yield fullEntries(rows.filter(row => ids.has(row.habit_id)));
      }
    }
    await writeBackup(header, pages(), kind, write, progress);
  } finally {
    await db.execAsync(`DROP TABLE IF EXISTS temp.${table}`);
  }
}

async function commit(db: SQLiteDatabase, table: string, incoming: ExportData) {
  await db.withTransactionAsync(async () => {
    const existing = await loadHabits(db);
    const { habits } = planImport({ ...incoming, habits: existing, entries: [] }, incoming);
    if (
      await db.getFirstAsync(`SELECT 1 FROM ${table} s JOIN entries e ON e.id=s.id
      WHERE (s.habit_id,s.value,s.occurred_at,s.local_date,s.timezone,s.created_at,s.updated_at)
      <> (e.habit_id,e.value,e.occurred_at,e.local_date,e.timezone,e.created_at,e.updated_at) LIMIT 1`)
    )
      throw new Error('Entry conflict');
    const known = new Set(existing.map(h => h.id));
    const pending = habits.filter(h => !known.has(h.id));
    while (pending.length) {
      const index = pending.findIndex(h => !h.parentId || known.has(h.parentId));
      const [habit] = pending.splice(index, 1);
      await insertHabit(db, habit);
      known.add(habit.id);
      if (habit.isGeneral)
        await db.runAsync('UPDATE entries SET habit_id=? WHERE habit_id=?', [habit.id, habit.parentId]);
    }
    // A leaf in the file may already be a branch on this device.
    if (await db.getFirstAsync(`SELECT 1 FROM ${table} s JOIN habits h ON h.parent_id=s.habit_id LIMIT 1`))
      throw new Error('Cannot restore entries onto a parent');
    if (
      await db.getFirstAsync(
        `SELECT 1 FROM ${table} s JOIN entries e ON e.habit_id=s.habit_id AND e.local_date=s.local_date WHERE e.id<>s.id LIMIT 1`,
      )
    )
      throw new Error('Daily entry conflict');
    // Drop staging inside the transaction so cleanup failure rolls the merge back.
    await db.execAsync(
      `INSERT INTO entries SELECT * FROM ${table} s WHERE NOT EXISTS (SELECT 1 FROM entries e WHERE e.id=s.id); DROP TABLE temp.${table}`,
    );
  });
}

export async function stageBackup(db: SQLiteDatabase, source: AsyncIterable<string> | ExportData, progress: Progress) {
  const table = 'incoming_' + ++transferId;
  const pages = table + '_pages';
  const discard = () => db.execAsync(`DROP TABLE IF EXISTS temp.${pages}; DROP TABLE IF EXISTS temp.${table}`);
  async function insert(entries: Entry[]) {
    for (let i = 0; i < entries.length; i += 100) {
      const rows = entries.slice(i, i + 100);
      await db.runAsync(
        `INSERT INTO ${table} VALUES ${rows.map(() => '(?,?,?,?,?,?,?,?)').join(',')}`,
        rows.flatMap(e => [e.id, e.habitId, e.value, e.occurredAt, e.localDate, e.timezone, e.createdAt, e.updatedAt]),
      );
    }
  }
  try {
    await db.execAsync(
      `CREATE TEMP TABLE ${table}(id TEXT PRIMARY KEY,habit_id TEXT,value REAL,occurred_at TEXT,local_date TEXT,timezone TEXT,created_at TEXT,updated_at TEXT,UNIQUE(habit_id,local_date))`,
    );
    let data: ExportData, count: number;
    if ('version' in source) {
      data = { ...source, entries: [] };
      count = source.entries.length;
      await insert(source.entries);
    } else {
      // JSON fields may arrive in any order. Keep pages local until the tree is validated.
      await db.execAsync(`CREATE TEMP TABLE ${pages}(payload TEXT)`);
      let total = 0;
      ({ data, count } = await readBackup(
        source,
        async page => {
          await db.runAsync(`INSERT INTO ${pages} VALUES (?)`, [JSON.stringify(page)]);
          total++;
        },
        progress,
      ));
      const validatePage = entryPageValidator(data.habits);
      for (let i = 1; i <= total; i++) {
        const row = await db.getFirstAsync<{ payload: string }>(`SELECT payload FROM ${pages} WHERE rowid=?`, [i]);
        await insert(validatePage(JSON.parse(row!.payload)));
        await db.runAsync(`DELETE FROM ${pages} WHERE rowid=?`, [i]);
      }
    }
    await db.execAsync(`DROP TABLE IF EXISTS temp.${pages}`);
    return {
      habits: data.habits.length,
      entries: count,
      discard,
      async commit() {
        try {
          await commit(db, table, data);
        } catch (error) {
          await discard();
          throw error;
        }
      },
    };
  } catch (error) {
    await discard();
    throw error;
  }
}
