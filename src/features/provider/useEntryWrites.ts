import { covered, type DateRange } from './historyLoader';
import type { HabitRepository } from '@/data/repository';
import type { BranchEdit } from '@/domain/branchDay';
import type { Entry, Habit } from '@/domain/types';
import { EntryRefreshError } from '@/features/entryWriteError';
import { t } from '@/i18n';
import { useCallback, useRef } from 'react';

type Options = {
  gaps: DateRange[];
  repo: HabitRepository | null;
  habits: Habit[];
  refreshDates: (dates: string[]) => Promise<void>;
  publishedRevision: () => number;
  showSuccess: (message: string) => void;
};
const branchErrors = {
  BRANCH_DAY_CHANGED: 'branchChangedError',
  BRANCH_CONFLICT: 'branchConflictHelp',
  BRANCH_DATE: 'branchDateError',
  BRANCH_VALUE: 'invalidNumber',
} as const;

function entryHabitName(habits: Habit[], habitId: string) {
  const habit = habits.find(item => item.id === habitId);
  const visibleHabit = habit?.isGeneral ? habits.find(item => item.id === habit.parentId) : habit;
  return visibleHabit ? `${visibleHabit.emoji} ${visibleHabit.name}`.trim() : t('habitName');
}

export function useEntryWrites({ repo, habits, gaps, refreshDates, publishedRevision, showSuccess }: Options) {
  const queue = useRef(Promise.resolve());
  const enqueue = useCallback((write: () => Promise<void>) => {
    const next = queue.current.then(write);
    queue.current = next.catch(() => {});
    return next;
  }, []);

  // A retry is valid only until a newer snapshot has been published.
  const failed = useRef<{ key: string; revision: number; message: string } | null>(null);
  const publish = useCallback(
    async (key: string, dates: string[], message: string) => {
      try {
        await refreshDates(dates);
      } catch {
        failed.current = { key, revision: publishedRevision(), message };
        throw new EntryRefreshError();
      }
      failed.current = null;
      showSuccess(message);
    },
    [refreshDates, publishedRevision, showSuccess],
  );
  const retry = useCallback(
    (key: string, dates: string[]) => {
      const request = failed.current;
      if (request?.key === key && request.revision === publishedRevision()) return publish(key, dates, request.message);
    },
    [publish, publishedRevision],
  );

  const changeEntry = useCallback(
    (habitId: string, date: string, value: number | null) =>
      enqueue(async () => {
        if (!repo) throw new Error(t('couldNotSave'));
        if (!covered(gaps, date)) throw new Error(t('loadingHistory'));
        const key = JSON.stringify(['entry', habitId, date, value]);
        const recovery = retry(key, [date]);
        if (recovery) return recovery;
        const target = habits.find(habit => habit.parentId === habitId && habit.isGeneral)?.id ?? habitId;
        const currentEntries = await repo.activity(date, date);
        const previous = currentEntries.find(entry => entry.habitId === target)?.value ?? null;
        if (previous === value) {
          await refreshDates([date]);
          return;
        }

        if (value === null) await repo.clearEntry(habitId, date);
        else await repo.saveEntry({ habitId, value, localDate: date });
        const name = entryHabitName(habits, habitId);
        const message = previous === null ? 'recordAdded' : value === null ? 'recordRemoved' : 'recordUpdated';
        await publish(key, [date], t(message, { name }));
      }),
    [repo, enqueue, gaps, habits, refreshDates, publish, retry],
  );

  const changeBranchDay = useCallback(
    (habitId: string, date: string, expected: Entry[], edits: BranchEdit[], destination: string) =>
      enqueue(async () => {
        if (!repo) throw new Error(t('couldNotSave'));
        if (!covered(gaps, date) || !covered(gaps, destination)) throw new Error(t('loadingHistory'));
        const key = JSON.stringify(['branch', habitId, date, expected, edits, destination]);
        const dates = [date, destination];
        const recovery = retry(key, dates);
        if (recovery) return recovery;
        try {
          await repo.editBranchDay(habitId, date, expected, edits, destination);
        } catch (error) {
          if (error instanceof Error) {
            const message = branchErrors[error.message as keyof typeof branchErrors];
            if (message) throw new Error(t(message));
          }
          throw error;
        }
        const habit = habits.find(item => item.id === habitId);
        const name = habit ? `${habit.emoji} ${habit.name}` : t('habitName');
        await publish(key, dates, t('branchChanged', { name }));
      }),
    [repo, enqueue, gaps, habits, publish, retry],
  );

  return { changeEntry, changeBranchDay };
}
