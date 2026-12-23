import { addDays } from '@/utils/dates';
import { HistoryNotice } from '@/features/HistoryNotice';
import { useHistoryRange } from '@/features/useHistoryRange';
import { covered } from '@/features/provider/historyLoader';
import { useLocalToday } from '@/features/useLocalToday';
import { buildTree } from '@/domain/tree';
import { useApp } from '@/features/AppProvider';
import { habitListPrefetch } from '@/features/habitListPrefetch';
import { HiddenCategories } from '@/features/settings/HiddenCategories';
import { useResponsiveNavigation } from '@/features/useResponsiveNavigation';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { HomeDateHeader } from './HomeDateHeader';
import { HomeHabitRow } from './HomeHabitRow';
import { HomeActions } from './HomeActions';
import { HomeHeader } from './HomeHeader';
import { HomeEntryDialogs } from './HomeEntryDialogs';
import { visibleHomeHabits } from './homeMatrix';
import { s } from './homeStyles';
import { HABIT_COLUMN_WIDTH } from './dateWindow';
import { useHomeDates } from './useHomeDates';
import { useHomeEntries } from './useHomeEntries';
import { useReorderMode } from './useReorderMode';
import { useHomeOrdering } from './useHomeOrdering';
import { useHiddenCategoriesReveal } from './useHiddenCategoriesReveal';

export default function HomeScreen() {
  const { ready, error, gaps, habits, entries, showSuccess, palette: c } = useApp(),
    today = useLocalToday();
  const [width, setWidth] = useState(0),
    [expanded, setExpanded] = useState(new Set<string>());
  const allTree = useMemo(() => buildTree(habits), [habits]);
  const tree = useMemo(() => allTree.filter(habit => !habit.isHidden), [allTree]);
  const { groups, canReorder } = useMemo(() => {
    const ids = new Set<string>();
    let canReorder = tree.length > 1;
    const pending = [...tree];
    for (const habit of pending) {
      if (habit.children.length) {
        if (habit.children.length > 1) canReorder = true;
        ids.add(habit.id);
        pending.push(...habit.children);
      }
    }
    return { groups: ids, canReorder };
  }, [tree]);
  const allExpanded = groups.size > 0 && [...groups].every(id => expanded.has(id));
  const visibleHabits = useMemo(() => visibleHomeHabits(tree, expanded), [tree, expanded]);
  const navigation = useResponsiveNavigation(),
    timeline = useHomeDates(today, width);
  useHistoryRange(timeline.days[timeline.days.length - 1], timeline.days[0]);
  useHistoryRange(addDays(timeline.anchor, -4), timeline.anchor);
  const loadedDays = useMemo(
    () => (gaps?.length ? timeline.days.filter(date => covered(gaps, date)) : timeline.days),
    [gaps, timeline.days],
  );
  const ordering = useHomeOrdering(visibleHabits),
    editing = useHomeEntries(today);
  const mode = useReorderMode(canReorder, ordering.cancelDrag);
  const enterReorder = canReorder
    ? () => {
        if (!visibleHabits.some(item => item.siblings.length > 1)) setExpanded(groups);
        mode.enter();
      }
    : undefined;
  const hiddenReveal = useHiddenCategoriesReveal(showSuccess);

  if (!ready)
    return (
      <View style={[s.center, { backgroundColor: c.bg }]}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  if (error)
    return (
      <View style={s.center}>
        <Text>{error}</Text>
      </View>
    );
  return (
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={[s.page, { backgroundColor: c.bg }]}>
      <HomeHeader
        c={c}
        firstDay={timeline.firstDay}
        goToToday={timeline.goToToday}
        showHiddenCategories={hiddenReveal.visible}
        toggleHiddenCategories={hiddenReveal.toggle}
        tapTitle={hiddenReveal.tapTitle}
      >
        <HomeActions
          c={c}
          pending={navigation.pending}
          onAdd={() => navigation.push('/habit')}
          onReorder={enterReorder}
          onDone={mode.exit}
          allExpanded={allExpanded}
          onToggleAll={groups.size ? () => setExpanded(allExpanded ? new Set() : groups) : undefined}
        />
      </HomeHeader>
      <HistoryNotice />
      {width > HABIT_COLUMN_WIDTH && (
        <GestureHandlerRootView style={s.timeline}>
          <HomeDateHeader timeline={timeline} today={today} c={c} />
          <FlatList
            {...habitListPrefetch}
            scrollEnabled={!ordering.ordering}
            nestedScrollEnabled
            directionalLockEnabled
            removeClippedSubviews={false}
            style={s.habitList}
            contentContainerStyle={{ paddingBottom: 30 }}
            data={visibleHabits}
            keyExtractor={({ habit }) => habit.id}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            renderItem={({ item }) => (
              <HomeHabitRow
                item={item}
                habits={habits}
                expanded={expanded}
                setExpanded={setExpanded}
                ordering={ordering}
                reordering={!!mode.exit}
                onReorder={enterReorder}
                pending={navigation.pending}
                push={navigation.push}
                today={today}
                c={c}
                chunks={timeline.chunks}
                dayWidth={timeline.dayWidth}
                historyDays={timeline.historyDays}
                start={timeline.range.start}
                end={timeline.range.end}
                dateTrackX={timeline.dateTrackX}
                valueSwipe={timeline.valueSwipe}
                entries={entries}
                days={loadedDays}
                onToggle={editing.toggle}
                onBranch={editing.openBranch}
              />
            )}
            ListFooterComponent={
              hiddenReveal.visible ? (
                <HiddenCategories variant="list" onOpenDetail={hiddenReveal.openDetail} />
              ) : undefined
            }
            ListEmptyComponent={
              !allTree.length ? <Text style={[s.empty, { color: c.muted }]}>{t('homeEmpty')}</Text> : undefined
            }
          />
        </GestureHandlerRootView>
      )}
      <HomeEntryDialogs editing={editing} />
    </View>
  );
}
