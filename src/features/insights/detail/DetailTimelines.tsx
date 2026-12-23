import { useApp } from '@/features/AppProvider';
import { useHistoryRange } from '@/features/useHistoryRange';
import type { BucketSize } from '@/domain/analytics';
import { createTimelineReader } from '@/domain/chartTimeline';
import { createHistoryReader } from '@/domain/history';
import type { ActivityEntry, Habit } from '@/domain/types';
import type { PopoverAnchor } from '@/features/AnchoredPopover';
import { t } from '@/i18n';
import { habitAccent } from '@/theme/habitColors';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ChartCard } from '../ChartSection';
import { DeferredCardSkeleton } from '../DetailSkeletons';
import { selectionLabel } from '../HabitFilter';
import { HistoryChart } from '../HistoryChart';
import { StrengthChart } from '../StrengthChart';
import { extendTimelineCount, initialTimelineCount, TimeGroupingMenu } from '../TimeGroupingMenu';
import type { Palette } from '../detailStyles';

type Props = {
  root: Habit;
  habits: Habit[];
  entries: ActivityEntry[];
  today: string;
  ready: boolean;
  ids: Set<string>;
  candidates: Habit[];
  onFilter: (anchor?: PopoverAnchor) => void;
  c: Palette;
};

function useTimeline(id: string, today: string, initialScale: BucketSize) {
  const [scale, setScale] = useState(initialScale);
  const [count, setCount] = useState(() => initialTimelineCount(initialScale));
  const read = useMemo(() => createTimelineReader(scale, today), [scale, today]);
  const buckets = useMemo(() => read(count), [read, count]);
  useEffect(() => {
    setScale(initialScale);
    setCount(initialTimelineCount(initialScale));
  }, [id, initialScale]);
  const chooseScale = (value: BucketSize) => {
    setScale(value);
    setCount(initialTimelineCount(value));
  };
  const loadEarlier = () => setCount(value => extendTimelineCount(scale, value));
  return { scale, buckets, chooseScale, loadEarlier };
}

export function ConsistencyCard({
  root,
  storedRoot,
  habits,
  entries,
  today,
  ready,
  ids,
  candidates,
  onFilter,
  c,
}: Props & { storedRoot: Habit }) {
  const { scale, buckets, chooseScale, loadEarlier } = useTimeline(root.id, today, 'day');
  const selection = useMemo(() => {
    const selected = [...ids].flatMap(id => {
      const habit = candidates.find(item => item.id === id);
      return habit ? [habit] : [];
    });
    return (selected.length ? selected : [root]).map(habit => ({ habit, color: habitAccent(habit, habits, c.accent) }));
  }, [ids, candidates, root, habits, c.accent]);

  return (
    <View style={{ minHeight: 376 }}>
      <ChartCard
        chart="score"
        label={selectionLabel(ids, candidates)}
        onFilter={onFilter}
        c={c}
        loading={!ready}
        headerControl={
          <TimeGroupingMenu
            key={root.id}
            pill
            scale={scale}
            label={t('consistencyGrouping')}
            onChoose={chooseScale}
            c={c}
          />
        }
      >
        <StrengthChart
          key={`${root.id}-${scale}`}
          loading={!ready}
          animateEntrance
          habit={storedRoot}
          buckets={buckets}
          bucketSize={scale}
          selected={selection}
          habits={habits}
          entries={entries}
          today={today}
          c={c}
          timeline
          onLoadEarlier={loadEarlier}
        />
      </ChartCard>
    </View>
  );
}

export function HistoryCard({ root, habits, entries, today, ready, ids, candidates, onFilter, c }: Props) {
  const { scale, buckets: requested, chooseScale, loadEarlier } = useTimeline(root.id, today, 'month');
  const { gaps } = useApp();
  useHistoryRange(requested[0].key, today, ready);
  // Keep the existing chart mounted while an earlier extension is fetched.
  const boundary = gaps?.at(-1)?.to;
  const buckets = useMemo(
    () => (boundary ? requested.filter(bucket => bucket.key > boundary) : requested),
    [requested, boundary],
  );
  const loaded = buckets.length >= initialTimelineCount(scale);
  const read = useMemo(() => {
    if (!ready || !loaded) return null;
    const selected = [...(ids.size ? ids : new Set([root.id]))].map(
      id => candidates.find(habit => habit.id === id) ?? root,
    );
    return createHistoryReader(selected, habits, entries);
  }, [root, ready, loaded, ids, candidates, habits, entries]);
  const series = useMemo(
    () => read?.(buckets).map(item => ({ ...item, color: habitAccent(item.habit, habits, c.accent) })) ?? [],
    [read, buckets, habits, c.accent],
  );

  if (!ready || !loaded) return <DeferredCardSkeleton c={c} chart="history" />;
  return (
    <ChartCard
      chart="history"
      label={selectionLabel(ids, candidates)}
      onFilter={onFilter}
      c={c}
      headerControl={
        <TimeGroupingMenu key={root.id} pill scale={scale} label={t('historyGrouping')} onChoose={chooseScale} c={c} />
      }
    >
      <HistoryChart
        key={scale}
        series={series}
        buckets={buckets}
        bucketSize={scale}
        type={root.type}
        c={c}
        timeline
        showValues
        onLoadEarlier={loadEarlier}
      />
    </ChartCard>
  );
}
