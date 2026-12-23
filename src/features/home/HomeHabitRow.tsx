import { HOME_VISIBLE_DAYS } from './dateWindow';
import type { ActivityEntry, Habit, HabitNode } from '@/domain/types';
import { habitRoutePath } from '@/features/habitRoutes';
import { t } from '@/i18n';
import { depthBackground } from '@/theme';
import { Text } from '@/theme/Typography';
import { habitAccent } from '@/theme/habitColors';
import { Ionicons } from '@expo/vector-icons';
import { memo, useMemo, type Dispatch, type SetStateAction } from 'react';
import { Animated, TouchableOpacity, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import type { useHomeDates } from './useHomeDates';
import { CategoryDragHandle } from './CategoryDragHandle';
import { HomeDayCells } from './HomeDayCells';
import { homeDayValues, homeGroupGap, type HomeHabitItem } from './homeMatrix';
import { s, type Palette } from './homeStyles';
import { rowOffset, type useHomeOrdering } from './useHomeOrdering';

type Props = {
  item: HomeHabitItem;
  habits: Habit[];
  expanded: Set<string>;
  setExpanded: Dispatch<SetStateAction<Set<string>>>;
  reordering: boolean;
  onReorder?: () => void;
  ordering: ReturnType<typeof useHomeOrdering>;
  pending: string | null;
  push: (href: string) => void;
  today: string;
  c: Palette;
  chunks: string[][];
  dayWidth: number;
  historyDays: number;
  start: number;
  end: number;
  valueSwipe: ReturnType<typeof useHomeDates>['valueSwipe'];
  dateTrackX: ReturnType<typeof Animated.multiply>;
  days: string[];
  entries: ActivityEntry[];
  onToggle: (habit: HabitNode, date: string) => void;
  onBranch: (habit: HabitNode, date: string) => void;
};
export const HomeHabitRow = memo(function HomeHabitRow({
  item,
  habits,
  expanded,
  setExpanded,
  ordering,
  reordering,
  onReorder,
  pending,
  push,
  today,
  c,
  chunks,
  dayWidth,
  historyDays,
  start,
  end,
  dateTrackX,
  valueSwipe,
  days,
  entries,
  onToggle,
  onBranch,
}: Props) {
  const values = useMemo(
    () => homeDayValues([item], habits, entries, days).get(item.habit.id),
    [item, habits, entries, days],
  );
  const { habit: h, depth, siblings, index, groupEnd } = item,
    { drag } = ordering;
  const swipe = usePanGesture({
    enabled: !reordering,
    runOnJS: true,
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    onActivate: () => valueSwipe.start(),
    onUpdate: event => valueSwipe.move(event.translationX),
    onDeactivate: event => {
      if (!event.canceled) valueSwipe.finish(event.translationX, event.velocityX);
    },
  });
  const handle = reordering && siblings.length > 1;
  const dragging = drag && item.top >= drag.source.top && item.top < drag.source.bottom;
  const offset = drag ? rowOffset(item, drag) : 0;
  const backgroundColor = depthBackground(c.card, c.soft, depth);
  const href = habitRoutePath('insight', h.id);
  // Keep the native parent stable when a drag first applies a transform.
  return (
    <View
      collapsable={false}
      style={[
        s.habitGroup,
        {
          backgroundColor: c.card,
          marginBottom: groupEnd ? homeGroupGap : 0,
          ...(offset ? { transform: [{ translateY: offset }] } : {}),
          ...(dragging ? { zIndex: 10, elevation: 4, opacity: 0.9 } : {}),
        },
      ]}
    >
      <View style={[s.row, { backgroundColor, marginBottom: 0 }]}>
        <View style={[s.frozenLabel, { backgroundColor }]}>
          {handle && (
            <CategoryDragHandle
              name={h.name}
              color={c.muted}
              disabled={ordering.ordering || pending !== null}
              onStart={() => ordering.startDrag(h.id)}
              onMove={ordering.moveDrag}
              onEnd={ordering.finishDrag}
              onCancel={ordering.cancelDrag}
              onStep={direction => void ordering.reorder(h.id, index + direction)}
            />
          )}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 0,
              top: 4,
              bottom: 4,
              width: 3,
              backgroundColor: habitAccent(h, habits, 'transparent'),
            }}
          />
          <TouchableOpacity
            disabled={reordering || pending !== null}
            accessibilityRole="button"
            accessibilityLabel={reordering ? h.name : `${t('openInsights')} ${h.name}`}
            accessibilityHint={!reordering && onReorder ? t('reorderShortcut') : undefined}
            onLongPress={onReorder}
            accessibilityState={{ busy: pending === href, disabled: reordering || pending !== null }}
            onPress={reordering ? undefined : () => push(href)}
            style={[s.label, { paddingLeft: (reordering ? (handle ? 0 : 36) : 10) + Math.min(depth, 4) * 6 }]}
          >
            <Text style={s.emoji}>{h.emoji}</Text>
            <Text numberOfLines={1} style={[s.name, { color: c.text, fontSize: 13 - Math.min(depth, 4) }]}>
              {h.name}
            </Text>
          </TouchableOpacity>
          {h.children.length > 0 && (
            <TouchableOpacity
              accessibilityLabel={`${h.name}, ${expanded.has(h.id) ? t('collapse') : t('expand')}`}
              onPress={() =>
                setExpanded(current => {
                  const next = new Set(current);
                  if (next.has(h.id)) next.delete(h.id);
                  else next.add(h.id);
                  return next;
                })
              }
              style={s.expand}
            >
              <Ionicons name={expanded.has(h.id) ? 'chevron-up' : 'chevron-down'} size={17} color={c.muted} />
            </TouchableOpacity>
          )}
        </View>
        <GestureDetector gesture={swipe}>
          <View
            pointerEvents={reordering ? 'none' : 'auto'}
            accessibilityElementsHidden={reordering}
            importantForAccessibility={reordering ? 'no-hide-descendants' : 'auto'}
            style={[s.dateViewport, { width: dayWidth * HOME_VISIBLE_DAYS, opacity: reordering ? 0.45 : 1 }]}
          >
            <Animated.View
              style={[s.dateTrack, { width: historyDays * dayWidth, transform: [{ translateX: dateTrackX }] }]}
            >
              <View style={{ width: start * dayWidth }} />
              {chunks.map(dates => (
                <HomeDayCells
                  key={dates[0]}
                  habit={h}
                  dates={dates}
                  values={values}
                  today={today}
                  c={c}
                  dayWidth={dayWidth}
                  onToggle={onToggle}
                  onBranch={onBranch}
                />
              ))}
              <View style={{ width: (historyDays - end) * dayWidth }} />
            </Animated.View>
          </View>
        </GestureDetector>
      </View>
    </View>
  );
});
