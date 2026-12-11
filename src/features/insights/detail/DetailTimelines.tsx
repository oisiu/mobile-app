import type { BucketSize } from '@/domain/analytics';
import { buildTimelineBuckets } from '@/domain/chartTimeline';
import { buildHistorySeries } from '@/domain/history';
import type { Entry, Habit } from '@/domain/types';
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
  entries: Entry[];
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
  const buckets = useMemo(() => buildTimelineBuckets(scale, today, count), [scale, today, count]);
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
  const { scale, buckets, chooseScale, loadEarlier } = useTimeline(root.id, today, 'month');
  const historyData = useMemo(() => {
    if (!ready) return [];
    const selected = [...(ids.size ? ids : new Set([root.id]))].map(
      id => candidates.find(habit => habit.id === id) ?? root,
    );
    return buildHistorySeries(selected, habits, entries, buckets);
  }, [root, ready, ids, candidates, habits, entries, buckets]);

  if (!ready) return <DeferredCardSkeleton c={c} chart="history" />;
  const series = historyData.map(item => ({ ...item, color: habitAccent(item.habit, habits, c.accent) }));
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
