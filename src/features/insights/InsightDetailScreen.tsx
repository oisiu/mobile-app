import { ancestorPath } from '@/domain/moveDestinations';
import { booleanAnalysis } from '@/domain/booleanAnalysis';
import { todayLocal } from '@/domain/entries';
import { visibleHabitSnapshot } from '@/domain/habitVisibility';
import type { PopoverAnchor } from '@/features/AnchoredPopover';
import { useApp } from '@/features/AppProvider';
import { habitRoutePath } from '@/features/habitRoutes';
import { usePrefetchRoutes, useResponsiveNavigation } from '@/features/useResponsiveNavigation';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { habitAccent } from '@/theme/habitColors';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ActivityCalendar } from './ActivityCalendar';
import { CalendarDialog } from './CalendarDialog';
import { DeferredCardSkeleton } from './DetailSkeletons';
import { Frequency, Streaks } from './DetailStatistics';
import { FilterModal, selectionLabel, type FilterTarget } from './HabitFilter';
import { detailProgress } from '@/domain/habitProgress';
import { DetailSummary } from './detail/DetailSummary';
import { ProgressRows } from './OverviewProgress';
import { DetailHeader } from './detail/DetailHeader';
import { ConsistencyCard, HistoryCard } from './detail/DetailTimelines';
import { useDetailSectionReadiness } from './detail/useDetailSectionReadiness';
import { s } from './detailStyles';
import { orderedCandidates } from './orderedCandidates';
import { useChartEntrance } from './useChartEntrance';

export default function InsightDetailScreen() {
  const [filterAnchor, setFilterAnchor] = useState<PopoverAnchor | null>(null);
  const { id, revealHidden, revealedRoot } = useLocalSearchParams<{
      id: string;
      revealHidden?: string;
      revealedRoot?: string;
    }>(),
    { habits: allHabits, entries: allEntries, palette: c } = useApp(),
    { habits: storedHabits, entries: storedEntries } = useMemo(
      () => visibleHabitSnapshot(allHabits, allEntries, revealHidden === '1' ? (revealedRoot ?? id) : undefined),
      [allHabits, allEntries, id, revealHidden, revealedRoot],
    ),
    storedRoot = storedHabits.find(h => h.id === id),
    today = todayLocal();
  const [analysisMode, setAnalysisMode] = useState<{ id: string; boolean: boolean }>({ id, boolean: false }),
    booleanView = analysisMode.id === id && analysisMode.boolean && storedRoot?.type !== 'boolean';
  useEffect(() => setAnalysisMode({ id, boolean: false }), [id]);
  const { habits, entries } = useMemo(
      () =>
        booleanView ? booleanAnalysis(storedHabits, storedEntries) : { habits: storedHabits, entries: storedEntries },
      [booleanView, storedHabits, storedEntries],
    ),
    root = habits.find(h => h.id === id);
  const contentReady = useChartEntrance(id);
  const editHref = habitRoutePath('habit', id);
  usePrefetchRoutes(contentReady ? [editHref] : []);
  const candidates = useMemo(
    () => (root && contentReady ? orderedCandidates(habits, root) : []),
    [habits, root, contentReady],
  );
  const [scoreIds, setScoreIds] = useState(() => new Set([id])),
    [historyIds, setHistoryIds] = useState(() => new Set([id])),
    [calendarIds, setCalendarIds] = useState(() => new Set([id])),
    [calendarZoom, setCalendarZoom] = useState<string | null>(null),
    [streakId, setStreakId] = useState(id),
    [frequencyId, setFrequencyId] = useState(id),
    [filter, setFilter] = useState<FilterTarget | null>(null);
  const progress = useMemo(
    () =>
      root && contentReady
        ? detailProgress(
            root,
            candidates.filter(habit => habit.parentId === id),
            habits,
            entries,
            today,
          )
        : null,
    [root, contentReady, candidates, id, habits, entries, today],
  );
  const { calendarReady, historyReady, tailReady, onLayout, onScroll } = useDetailSectionReadiness(id, contentReady);
  const navigation = useResponsiveNavigation();
  useEffect(() => {
    setScoreIds(new Set([id]));
    setHistoryIds(new Set([id]));
    setCalendarIds(new Set([id]));
    setStreakId(id);
    setFrequencyId(id);
  }, [id, today]);
  useEffect(() => {
    if (!contentReady || !root) return;
    const ids = new Set(candidates.map(habit => habit.id));
    const retain = (current: Set<string>) => {
      const next = [...current].filter(value => ids.has(value));
      if (!next.length) next.push(root.id);
      return next.length === current.size && next.every(value => current.has(value)) ? current : new Set(next);
    };
    setScoreIds(retain);
    setHistoryIds(retain);
    setCalendarIds(retain);
    setStreakId(value => (ids.has(value) ? value : root.id));
    setFrequencyId(value => (ids.has(value) ? value : root.id));
  }, [contentReady, root, candidates]);
  const calendarSelection = useMemo(() => {
    const selected = [...calendarIds].flatMap(habitId => {
      const item = candidates.find(habit => habit.id === habitId);
      return item ? [item] : [];
    });
    return selected.length ? selected : root ? [root] : [];
  }, [calendarIds, candidates, root]);
  const storedCalendarSelection = useMemo(
    () => calendarSelection.map(item => storedHabits.find(habit => habit.id === item.id) ?? item),
    [calendarSelection, storedHabits],
  );
  if (!storedRoot || !root)
    return (
      <View style={[s.center, { backgroundColor: c.bg }]}>
        <Text style={{ color: c.text }}>{t('categoryNotFound')}</Text>
      </View>
    );
  const candidate = (habitId: string) => candidates.find(h => h.id === habitId) ?? root,
    colorFor = (habitId: string) => habitAccent(candidate(habitId), habits, c.accent);
  const currentSingle = filter === 'streaks' ? streakId : frequencyId;
  const openFilter = (target: FilterTarget, anchor?: PopoverAnchor) => {
    setFilterAnchor(anchor ?? null);
    setFilter(target);
  };
  const setSingle = (habitId: string) => {
    if (filter === 'streaks') setStreakId(habitId);
    else setFrequencyId(habitId);
    setFilter(null);
  };
  const toggleMulti = (habitId: string) => {
    const setter = filter === 'score' ? setScoreIds : filter === 'calendar' ? setCalendarIds : setHistoryIds;
    setter(current => {
      const next = new Set(current);
      if (next.has(habitId) && next.size > 1) next.delete(habitId);
      else next.add(habitId);
      return next;
    });
  };
  const calendarHabit = calendarSelection[0] ?? root;
  const editing = navigation.pending === editHref;
  return (
    <>
      <ScrollView
        style={[s.page, { backgroundColor: c.bg }]}
        contentContainerStyle={s.content}
        scrollEventThrottle={64}
        onLayout={onLayout}
        onScroll={onScroll}
      >
        <DetailHeader
          ancestors={ancestorPath(storedHabits, storedRoot)}
          root={root}
          storedType={storedRoot.type}
          booleanView={booleanView}
          onAnalysisModeChange={boolean => setAnalysisMode({ id, boolean })}
          editing={editing}
          navigationPending={navigation.pending !== null}
          onEdit={() => navigation.push(editHref)}
          c={c}
        />
        <DetailSummary progress={progress} type={root.type} c={c} />
        <ConsistencyCard
          root={root}
          storedRoot={storedRoot}
          habits={storedHabits}
          entries={storedEntries}
          today={today}
          ready={contentReady}
          ids={scoreIds}
          candidates={candidates}
          onFilter={anchor => openFilter('score', anchor)}
          c={c}
        />
        <View style={{ minHeight: 266 }}>
          <ActivityCalendar
            key={id}
            loading={!contentReady || !calendarReady}
            selected={calendarSelection}
            label={selectionLabel(calendarIds, candidates)}
            habit={calendarHabit}
            habits={habits}
            entries={entries}
            today={today}
            onEdit={setCalendarZoom}
            color={c.accent}
            onFilter={anchor => openFilter('calendar', anchor)}
            c={c}
          />
        </View>
        {progress && progress.rows.length > 0 && (
          <View style={{ marginBottom: 16 }}>
            <ProgressRows
              title={t('children') + ' · ' + t('thisMonth')}
              c={c}
              roots={progress.rows.map(row => ({ ...row, color: colorFor(row.habit.id) }))}
              elapsedDays={progress.elapsedDays}
              pending={navigation.pending}
              push={navigation.push}
              suffix={
                revealHidden === '1' ? '?revealHidden=1&revealedRoot=' + encodeURIComponent(revealedRoot ?? id) : ''
              }
            />
          </View>
        )}
        <HistoryCard
          root={root}
          habits={habits}
          entries={entries}
          today={today}
          ready={contentReady && historyReady}
          ids={historyIds}
          candidates={candidates}
          onFilter={anchor => openFilter('history', anchor)}
          c={c}
        />

        {contentReady && tailReady ? (
          <>
            <Streaks
              habit={candidate(streakId)}
              habits={habits}
              entries={entries}
              today={today}
              color={colorFor(streakId)}
              onFilter={anchor => openFilter('streaks', anchor)}
              c={c}
            />
            <Frequency
              habit={candidate(frequencyId)}
              habits={habits}
              entries={entries}
              today={today}
              color={colorFor(frequencyId)}
              onFilter={anchor => openFilter('frequency', anchor)}
              c={c}
            />
          </>
        ) : (
          <>
            <DeferredCardSkeleton c={c} chart="bestStreaks" />
            <DeferredCardSkeleton c={c} chart="frequency" />
          </>
        )}
      </ScrollView>
      <FilterModal
        anchor={filterAnchor}
        filter={filter}
        setFilter={setFilter}
        candidates={candidates}
        scoreIds={scoreIds}
        historyIds={historyIds}
        calendarIds={calendarIds}
        currentSingle={currentSingle}
        toggleMulti={toggleMulti}
        setSingle={setSingle}
        c={c}
      />
      {calendarZoom !== null && (
        <CalendarDialog
          initialDate={calendarZoom}
          calendarHabits={storedCalendarSelection}
          booleanView={booleanView}
          color={c.accent}
          onClose={() => setCalendarZoom(null)}
        />
      )}
    </>
  );
}
