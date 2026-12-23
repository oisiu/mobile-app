import { BucketSize, TimeBucket } from '@/domain/analytics';
import { createStrengthReader, strengthSummary } from '@/domain/habitStrength';
import { ActivityEntry, Habit } from '@/domain/types';
import { t } from '@/i18n';
import { light } from '@/theme';
import { Text } from '@/theme/Typography';
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { AXIS_WIDTH, StrengthAxis, createStrengthPlot, strengthGeometry, timelineSlot, percent } from './StrengthPlot';
import { useRevealAnimation } from '@/features/useRevealAnimation';
import { dateLabel } from './calendarLabels';
import { PLOT_HEIGHT } from './chartShared';
import { timelineTiles, useTimelineTiles } from './timelineTiles';
import { useTimelineScroll } from './useTimelineScroll';

type Props = {
  habit: Habit;
  selected: { habit: Habit; color: string }[];
  habits: Habit[];
  entries: ActivityEntry[];
  today: string;
  buckets: TimeBucket[];
  bucketSize: BucketSize;
  c: typeof light;
  showSummary?: boolean;
  showPoints?: boolean;
  highlightedId?: string | null;
  onHighlight?: (id: string | null) => void;
  timeline?: boolean;
  onLoadEarlier?: () => void;
  loading?: boolean;
  animateEntrance?: boolean;
};

const SUMMARY_LABELS = ['score', 'last30Days', 'lastYear', 'totalDays'] as const;
/** Runs the left-to-right entrance draw; returns its 0–1 progress. */
function useDrawProgress(enabled: boolean, loading: boolean) {
  const [drawProgress, setDrawProgress] = useState(enabled ? 0 : 1);
  const waiting = loading || !enabled;
  const progress = useRevealAnimation({
    waiting,
    initial: enabled ? 0 : 1,
    timing: { delay: 600, duration: 600, useNativeDriver: false },
    onShown: () => setDrawProgress(1),
  });
  useEffect(() => {
    if (waiting) return;
    const listener = progress.addListener(({ value }) => setDrawProgress(value));
    return () => progress.removeListener(listener);
  }, [waiting, progress]);
  return drawProgress;
}

export function StrengthChart({
  habit,
  selected,
  habits,
  entries,
  today,
  buckets,
  bucketSize,
  c,
  showSummary = true,
  showPoints = true,
  highlightedId = null,
  onHighlight,
  timeline = false,
  onLoadEarlier,
  loading = false,
  animateEntrance = false,
}: Props) {
  const [selectedKey, setSelectedKey] = useState<string>();
  const [width, setWidth] = useState(320);
  const summary = useMemo(
    () => (showSummary && !loading ? strengthSummary(habit, habits, entries, today) : null),
    [showSummary, loading, habit, habits, entries, today],
  );
  const readers = useMemo(
    () => (loading ? [] : selected.map(item => ({ item, read: createStrengthReader(item.habit, habits, entries) }))),
    [loading, selected, habits, entries],
  );
  const series = useMemo(
    () => readers.map(({ item, read }) => ({ ...item, values: read(buckets) })),
    [readers, buckets],
  );
  const tileWindow = useTimelineTiles();
  const drawProgress = useDrawProgress(animateEntrance, loading);

  const count = buckets.length;
  const plotWidth = timeline ? Math.max(width, count * timelineSlot(bucketSize) + 56) : width;
  const timelineScroll = useTimelineScroll(
    buckets,
    onLoadEarlier,
    strengthGeometry(plotWidth, count, bucketSize, timeline),
  );
  const renderPlot = createStrengthPlot({
    buckets,
    bucketSize,
    series,
    c,
    width,
    plotWidth,
    timeline,
    drawProgress,
    highlightedId,
    onHighlight,
    loading,
    showPoints,
    selectedKey,
    onSelect:
      timeline && showPoints && !loading
        ? key => setSelectedKey(previous => (previous === key ? undefined : key))
        : undefined,
  });
  const pointIndex = selectedKey ? buckets.findIndex(bucket => bucket.key === selectedKey) : -1;
  const pointDates = pointIndex >= 0 ? [...buckets[pointIndex].dates] : [];
  const change = (value: number) => {
    const points = Math.round(value);
    return {
      value: t('strengthPoints', { value: (points > 0 ? '+' : '') + points }),
      color: points > 0 ? c.positive : points < 0 ? c.danger : c.accent,
    };
  };
  const stats: { label: string; value: string; accessible: string; color?: string }[] = summary
    ? [
        { label: t('score'), value: percent(summary.current), accessible: t('strengthCurrent') },
        { label: t('last30Days'), ...change(summary.monthChange), accessible: t('strengthMonthChange') },
        { label: t('lastYear'), ...change(summary.yearChange), accessible: t('strengthYearChange') },
        { label: t('totalDays'), value: new Intl.NumberFormat().format(summary.total), accessible: t('strengthTotal') },
      ]
    : loading
      ? SUMMARY_LABELS.map(label => ({ label: t(label), value: '', accessible: '' }))
      : [];

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    timelineScroll.onScroll(event);
    tileWindow.onScroll(event);
  };

  return (
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {showSummary && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16, marginBottom: 8 }}>
          {stats.map(stat => (
            <View
              key={stat.label}
              accessible={!loading}
              accessibilityLabel={loading ? undefined : `${stat.accessible}: ${stat.value}`}
              style={{ flex: 1, minWidth: 56, alignItems: 'center' }}
            >
              {loading ? (
                <View
                  accessibilityRole="progressbar"
                  accessibilityLabel={stat.label}
                  style={{ width: 40, height: 23, borderRadius: 6, backgroundColor: c.soft }}
                />
              ) : (
                <Text style={{ color: stat.color ?? c.accent, fontSize: 18, fontWeight: '700' }}>{stat.value}</Text>
              )}
              <Text style={{ color: c.muted, textAlign: 'center', fontSize: 11 }}>{stat.label}</Text>
            </View>
          ))}
        </View>
      )}
      {timeline ? (
        <View>
          <StrengthAxis c={c} />
          <ScrollView
            style={{ marginLeft: AXIS_WIDTH }}
            {...timelineScroll}
            onScroll={onScroll}
            onScrollBeginDrag={() => {
              timelineScroll.onScrollBeginDrag();
              setSelectedKey(undefined);
            }}
            horizontal
            bounces={false}
            overScrollMode="never"
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            accessibilityLabel={t('consistencyTimeline')}
          >
            {timelineTiles(plotWidth).map(tile =>
              tileWindow.isMounted(tile) ? (
                renderPlot(tile)
              ) : (
                <View key={tile.fromEnd} style={{ width: tile.width, height: PLOT_HEIGHT }} />
              ),
            )}
          </ScrollView>
          {pointDates.length > 0 && (
            <View
              accessibilityLiveRegion="polite"
              style={{ padding: 8, backgroundColor: c.bg, borderRadius: 12, gap: 3 }}
            >
              <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center' }}>
                {dateLabel(pointDates[0]) +
                  (pointDates.length > 1 ? ' – ' + dateLabel(pointDates[pointDates.length - 1]) : '')}
              </Text>
              {series.map(item => (
                <Text
                  key={item.habit.id}
                  style={{ color: c.text, fontWeight: '600', fontSize: 14, textAlign: 'center' }}
                >
                  {item.habit.name + ' · ' + percent(item.values[pointIndex])}
                </Text>
              ))}
            </View>
          )}
        </View>
      ) : (
        renderPlot({ fromEnd: 0, x: 0, width: plotWidth })
      )}
    </View>
  );
}
