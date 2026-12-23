import { useHistoryRange } from '@/features/useHistoryRange';
import { covered } from '@/features/provider/historyLoader';
import { addDays } from '@/utils/dates';
import { calendarActivity, type CalendarFill } from '@/domain/calendarActivity';
import type { ActivityEntry, Habit } from '@/domain/types';
import { useApp } from '@/features/AppProvider';
import { useCallback, useEffect, useMemo, useState } from 'react';

const BUFFER = 8;
type Activity = Map<string, CalendarFill[]>;
type WeekCache = Map<string, Activity>;

export function useCalendarActivity(
  weeks: string[][],
  focus: string,
  loading: boolean,
  selected: Habit[],
  habits: Habit[],
  entries: ActivityEntry[],
) {
  const { habits: originalHabits, entries: originalEntries, gaps } = useApp();
  const calculate = useCallback(
    (dates: string[]) => calendarActivity(selected, habits, entries, dates, originalHabits, originalEntries),
    [selected, habits, entries, originalHabits, originalEntries],
  );
  // Keep the window anchored to Mondays when history is prepended.
  const [range, setRange] = useState(() => {
    const index = weeks.findIndex(week => week[6] >= focus);
    return { first: weeks[Math.max(0, index - 24)][0], last: weeks[Math.min(weeks.length - 1, index + 12)][0] };
  });
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: readonly { index?: number }[] }) => {
      const firstIndex = viewableItems[0]?.index;
      const lastIndex = viewableItems.at(-1)?.index;
      if (firstIndex == null || lastIndex == null) return;
      // Shift in blocks so a continuous swipe does not cancel idle work every frame.
      const start = Math.max(0, Math.floor(firstIndex / BUFFER) * BUFFER - BUFFER);
      const end = Math.min(weeks.length, (Math.floor(lastIndex / BUFFER) + 2) * BUFFER);
      const first = weeks[start][0],
        last = weeks[end - 1][0];
      setRange(previous => (previous.first === first && previous.last === last ? previous : { first, last }));
    },
    [weeks],
  );
  useHistoryRange(range.first, addDays(range.last, 6), !loading);
  const nearby = useMemo(
    () => weeks.filter(week => week[0] >= range.first && week[0] <= range.last && covered(gaps, week[0], week[6])),
    [weeks, range, gaps],
  );
  const [cache, setCache] = useState<{ calculate: typeof calculate; data: WeekCache }>();
  const data = cache?.calculate === calculate ? cache.data : undefined;
  useEffect(() => {
    if (loading) return;
    const missing = nearby.filter(week => !data?.has(week[0]));
    if (!missing.length) return;
    const load = () => {
      const activity = calculate(missing.flat());
      const next = new Map(data);
      for (const week of missing) next.set(week[0], activity);
      setCache({ calculate, data: next });
    };
    // Initial display already waits for the detail transition or dialog opening.
    if (!data) {
      load();
      return;
    }
    const task = requestIdleCallback(load, { timeout: 100 });
    return () => cancelIdleCallback(task);
  }, [loading, nearby, calculate, data]);

  return { data: loading ? undefined : data, onViewableItemsChanged, range };
}
