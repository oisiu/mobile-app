import { replaceEntryDays } from '@/domain/entryIndex';
import { migrate } from '@/data/migrations';
import { HabitRepository } from '@/data/repository';
import type { ActivityEntry, Habit } from '@/domain/types';
import { todayLocal } from '@/domain/entries';
import { addDays } from '@/utils/dates';
import * as SQLite from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { covered, createHistoryLoader, type DateRange } from './historyLoader';

type Snapshot = { habits: Habit[]; entries: ActivityEntry[]; gaps: DateRange[] };
const empty: Snapshot = { habits: [], entries: [], gaps: [] };

async function readSnapshot(repo: HabitRepository): Promise<Snapshot> {
  const [habits, entries] = await Promise.all([repo.habits(), repo.activity()]);
  return { habits, entries, gaps: [] };
}

function sameEntryTargets(previous: Habit[], next: Habit[]) {
  if (previous.length !== next.length) return false;
  const byId = new Map(previous.map(h => [h.id, h]));
  return next.every(h => {
    const old = byId.get(h.id);
    return old && old.type === h.type && old.parentId === h.parentId && old.isGeneral === h.isGeneral;
  });
}

export function useAppData() {
  const [ready, setReady] = useState(false);
  const [repo, setRepo] = useState<HabitRepository | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>(empty);
  const latest = useRef(empty);
  const publish = useCallback((next: Snapshot) => {
    latest.current = next;
    setSnapshot(next);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const loader = useRef<ReturnType<typeof createHistoryLoader> | null>(null);
  const startupPending = useRef(false);
  const refreshQueue = useRef(Promise.resolve());
  const revision = useRef(0);
  const publishedRevision = useCallback(() => revision.current, []);
  const needsFullRead = useRef(false);
  const loadRecent = useCallback(
    async (nextRepo: HabitRepository) => {
      const from = addDays(todayLocal(), -59);
      const [habits, entries, older] = await Promise.all([
        nextRepo.habits(),
        nextRepo.activity(from, '9999-12-31'),
        nextRepo.lastEntryThrough(addDays(from, -1)).catch(() => undefined),
      ]);
      // If the history probe fails, recent dates are still authoritative.
      const through = older === undefined ? addDays(from, -1) : older;
      loader.current = through ? createHistoryLoader(nextRepo, through) : null;
      publish({ habits, entries, gaps: loader.current?.gaps ?? [] });
      setHistoryFailed(older === undefined);
    },
    [publish],
  );
  const enqueueRefresh = useCallback(
    (request?: string[] | 'habits' | 'restore' | 'deleted') => {
      if (!repo) return Promise.resolve();
      const pending = refreshQueue.current.then(async () => {
        const previous = latest.current;
        const habits = request === 'habits' && !needsFullRead.current ? await repo.habits() : null;
        if (request === 'restore') await loadRecent(repo);
        else if (request === 'deleted') {
          // The committed delete already guarantees an empty database.
          loader.current = null;
          publish(empty);
          setHistoryFailed(false);
        } else if (habits && sameEntryTargets(previous.habits, habits)) {
          publish({ ...previous, habits });
        } else if (
          !request ||
          request === 'habits' ||
          needsFullRead.current ||
          request.some(date => !covered(previous.gaps, date))
        ) {
          const next = habits ? { habits, entries: await repo.activity(), gaps: [] } : await readSnapshot(repo);
          loader.current = null;
          publish(next);
          setHistoryFailed(false);
        } else {
          const changed = new Set(request);
          const replacements: ActivityEntry[] = [];
          for (const date of changed) replacements.push(...(await repo.activity(date, date)));
          publish({ ...previous, entries: replaceEntryDays(previous.entries, changed, replacements) });
        }
        needsFullRead.current = false;
        revision.current++;
      });
      refreshQueue.current = pending.catch(() => {
        needsFullRead.current = true;
        if (loader.current) setHistoryFailed(true);
      });
      return pending;
    },
    [repo, publish, loadRecent],
  );
  const refresh = useCallback((mode?: 'habits' | 'restore' | 'deleted') => enqueueRefresh(mode), [enqueueRefresh]);
  const requestHistory = useCallback((from: string, to: string) => loader.current?.request({ from, to }), []);
  const retryHistory = useCallback(() => {
    if (needsFullRead.current) void refresh().catch(() => setHistoryFailed(true));
    else setHistoryFailed(false);
  }, [refresh]);

  const loadingHistory = snapshot.gaps.length > 0;
  // Yield between reads and let foreground writes join the same publication queue.
  useEffect(() => {
    if (!repo || historyFailed || !loadingHistory || !loader.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const run = () => {
      refreshQueue.current = refreshQueue.current.then(async () => {
        const task = loader.current;
        if (cancelled || !task || needsFullRead.current) return;
        const previous = latest.current;
        try {
          const update = await task.step(previous.entries);
          if (cancelled || task !== loader.current) return;
          if (update) {
            publish({ ...previous, ...update });
            if (!update.gaps.length) {
              loader.current = null;
              return;
            }
          }
          timer = setTimeout(run, 16);
        } catch {
          if (cancelled || task !== loader.current) return;
          publish({ ...previous, ...task.flush(previous.entries) });
          setHistoryFailed(true);
        }
      });
    };
    timer = setTimeout(run, 16);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [repo, historyFailed, publish, loadingHistory]);

  const retryStartup = useCallback(async () => {
    if (startupPending.current) return;
    startupPending.current = true;
    setError(null);
    setReady(false);
    let db: SQLite.SQLiteDatabase | undefined;
    try {
      db = await SQLite.openDatabaseAsync('oisiu.db');
      await migrate(db);
      const nextRepo = new HabitRepository(db);
      await loadRecent(nextRepo);
      setRepo(nextRepo);
      setReady(true);
    } catch (error) {
      if (db) await db.closeAsync().catch(() => {});
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      startupPending.current = false;
    }
  }, [loadRecent]);

  useEffect(() => {
    void retryStartup();
  }, [retryStartup]);
  return {
    ready,
    error,
    retryStartup,
    repo,
    refresh,
    refreshDates: enqueueRefresh,
    publishedRevision,
    historyFailed,
    retryHistory,
    requestHistory,
    ...snapshot,
  };
}
