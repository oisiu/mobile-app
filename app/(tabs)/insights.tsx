import { Text } from '@/theme/Typography';
import { OverviewProgress } from '@/features/insights/OverviewProgress';
import { ContributionPie, contributionPercent } from '@/features/insights/ContributionPie';
import { visibleHabitSnapshot } from '@/domain/habitVisibility';
import { habitRoutePath } from '@/features/habitRoutes';
import { OverviewLegend } from '@/features/insights/OverviewLegend';
import { PieCategoryFilter } from '@/features/insights/PieCategoryFilter';
import { OverviewComparison } from '@/features/insights/OverviewComparison';
import { habitChartColor } from '@/theme/habitColors';
import { mainTitle } from '@/theme';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { shiftInsightAnchor } from '@/domain/analytics';
import { strengthWindowLabel } from '@/domain/strengthWindow';
import { todayLocal } from '@/domain/entries';
import { useApp } from '@/features/AppProvider';
import { t } from '@/i18n';
import { buildInsightsOverview, OverviewPeriod } from '@/domain/insightsOverview';
import { usePrefetchRoutes, useResponsiveNavigation } from '@/features/useResponsiveNavigation';

export default function Insights() {
  const [help, setHelp] = useState(false);
  const [pieHighlight, setPieHighlight] = useState<string | null>(null);
  const [period, setPeriod] = useState<OverviewPeriod>('month'),
    [pieIds, setPieIds] = useState<Set<string> | null>(null);
  const today = todayLocal(),
    [anchor, setAnchor] = useState(today);
  const { habits: allHabits, entries: allEntries, palette: c } = useApp(),
    { habits, entries } = useMemo(() => visibleHabitSnapshot(allHabits, allEntries), [allHabits, allEntries]),
    { elapsedDays, ranked, summary, start, current } = useMemo(
      () => buildInsightsOverview(habits, entries, today, period, anchor),
      [habits, entries, today, period, anchor],
    ),
    navigation = useResponsiveNavigation();
  const colored = useMemo(
    () => ranked.map(item => ({ ...item, color: habitChartColor(item.habit, allHabits, c.accent) })),
    [ranked, allHabits, c.accent],
  );
  const roots = useMemo(() => [...colored].sort((a, b) => a.habit.sortOrder - b.habit.sortOrder), [colored]);
  const matching = colored.filter(item => pieIds === null || pieIds.has(item.habit.id)),
    pieRanked = matching.length ? matching : colored;
  const highlightedId = pieRanked.some(item => item.habit.id === pieHighlight && item.active > 0) ? pieHighlight : null;
  const total = pieRanked.reduce((sum, item) => sum + item.active, 0);
  // A 10% sector has about 52 points of arc at the label radius.
  const crowded = pieRanked.some(item => item.active > 0 && item.active / total < 0.1);
  const move = (amount: number) =>
    setAnchor(value => {
      const next = shiftInsightAnchor(value, period, amount);
      return next > today ? today : next;
    });

  usePrefetchRoutes(ranked.map(item => habitRoutePath('insight', item.habit.id)));
  return (
    <ScrollView style={[s.page, { backgroundColor: c.bg }]} contentContainerStyle={s.content}>
      <View style={s.header}>
        <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
          {t('insights')}
        </Text>
        {!current && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('today')}
            onPress={() => setAnchor(today)}
            style={s.today}
          >
            <Text style={{ color: c.accent, fontWeight: '700' }}>{t('today')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('chartInfo', { name: t('insights') })}
          accessibilityState={{ expanded: help }}
          onPress={() => setHelp(value => !value)}
          style={s.info}
        >
          <Ionicons name={help ? 'chevron-up' : 'information-circle-outline'} size={22} color={c.muted} />
        </TouchableOpacity>
      </View>
      {help && <Text style={[s.intro, { color: c.muted }]}>{t('habitContributionHelp')}</Text>}
      <View style={[s.periodControls, { backgroundColor: c.soft }]}>
        {(['week', 'month', 'year'] as const).map(option => (
          <TouchableOpacity
            key={option}
            accessibilityLabel={t(option)}
            accessibilityRole="button"
            accessibilityState={{ selected: period === option }}
            onPress={() => {
              setPeriod(option);
              setAnchor(today);
            }}
            style={[s.periodButton, period === option && { backgroundColor: c.card }]}
          >
            <Text style={[s.periodText, { color: period === option ? c.accent : c.muted }]}>{t(option)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('previousPeriod')}
          onPress={() => move(-1)}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="chevron-back" size={20} color={c.text} />
        </TouchableOpacity>
        <Text
          accessibilityLiveRegion="polite"
          style={{ flex: 1, textAlign: 'center', color: c.text, fontSize: 15, fontWeight: '600' }}
        >
          {strengthWindowLabel(period, anchor, start, false)}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('nextPeriod')}
          disabled={current}
          accessibilityState={{ disabled: current }}
          onPress={() => move(1)}
          style={{
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: current ? 0.3 : 1,
          }}
        >
          <Ionicons name="chevron-forward" size={20} color={c.text} />
        </TouchableOpacity>
      </View>
      <OverviewProgress
        c={c}
        period={period}
        elapsedDays={elapsedDays}
        summary={summary}
        roots={roots}
        pending={navigation.pending}
        push={navigation.push}
      />
      <View style={[s.list, { backgroundColor: c.card }]}>
        <PieCategoryFilter roots={roots} selected={pieRanked.map(item => item.habit)} onChange={setPieIds} c={c} />
        <ContributionPie
          items={pieRanked}
          total={total}
          showLabels={!crowded}
          emptyColor={c.soft}
          highlightedId={highlightedId}
          onHighlight={setPieHighlight}
        />
        <OverviewLegend
          items={pieRanked
            .filter(item => item.active > 0)
            .sort((a, b) => a.habit.sortOrder - b.habit.sortOrder)
            .map(item => ({
              ...item,
              valueLabel: crowded ? contributionPercent.format(item.active / total) : undefined,
            }))}
          highlightedId={highlightedId}
          onHighlight={setPieHighlight}
          c={c}
        />
        {!total && <Text style={[s.empty, { color: c.muted }]}>{t('noActivityPeriod')}</Text>}
      </View>
      <OverviewComparison
        period={period}
        anchor={anchor}
        onMove={move}
        roots={roots}
        habits={habits}
        entries={entries}
        today={today}
        c={c}
      />
      <OverviewComparison
        history
        period={period}
        anchor={anchor}
        onMove={move}
        roots={roots}
        habits={habits}
        entries={entries}
        today={today}
        c={c}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: 20, paddingTop: 12, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 48, marginBottom: 8 },
  today: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  info: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', marginRight: -10 },
  title: { ...mainTitle, flex: 1 },
  intro: { fontSize: 15, lineHeight: 21, marginTop: 5, maxWidth: 340, marginBottom: 16 },
  periodControls: { flexDirection: 'row', borderRadius: 18, padding: 3 },
  periodButton: { flex: 1, minHeight: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  periodText: { fontSize: 13, fontWeight: '700' },
  list: { marginTop: 14, paddingBottom: 12, borderRadius: 24, paddingHorizontal: 15 },
  empty: { textAlign: 'center', padding: 30 },
});
