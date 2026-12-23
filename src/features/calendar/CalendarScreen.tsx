import { addMonths, addDays } from '@/utils/dates';
import { HistoryNotice } from '@/features/HistoryNotice';
import { useHistoryRange } from '@/features/useHistoryRange';
import type { DateRange } from '@/features/provider/historyLoader';
import { useLocalToday } from '@/features/useLocalToday';
import { visibleHabitSnapshot } from '@/domain/habitVisibility';
import { useApp } from '@/features/AppProvider';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, TouchableOpacity, View } from 'react-native';
import { CalendarDaySheet } from './CalendarDaySheet';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { s } from './calendarStyles';
import { useCalendarData } from './useCalendarData';
import { useCalendarDayEditor } from './useCalendarDayEditor';
import { useCalendarMonths } from './useCalendarMonths';

const weekLabels = Array.from({ length: 7 }, (_, i) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i)),
);
export default function CalendarScreen() {
  const { habits: allHabits, entries: allEntries, palette: c } = useApp();
  const { habits, entries } = useMemo(() => visibleHabitSnapshot(allHabits, allEntries), [allHabits, allEntries]);
  const today = useLocalToday(),
    [width, setWidth] = useState(0);
  const [visible, setVisible] = useState<DateRange>();
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { item: { month: string } }[] }) => {
    if (!viewableItems.length) return;
    const from = viewableItems[viewableItems.length - 1].item.month + '-01',
      to = addDays(addMonths(viewableItems[0].item.month, 1) + '-01', -1);
    setVisible(old => (old?.from === from && old.to === to ? old : { from, to }));
  }, []);
  useHistoryRange(visible?.from ?? today, visible?.to ?? today);
  const state = useCalendarDayEditor(habits, entries);
  const history = useCalendarMonths(today, width);
  const data = useCalendarData(habits, entries, allHabits, c.accent, state.expanded, state.selectedDate);
  return (
    <View style={[s.page, { backgroundColor: c.bg }]} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <View style={s.content}>
        <View style={s.heading}>
          <Text style={[s.title, { color: c.text }]}>{t('calendar')}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={history.goToToday}
            style={[s.todayButton, { backgroundColor: c.soft }]}
          >
            <Ionicons name="today-outline" size={17} color={c.accent} />
            <Text style={{ color: c.accent, fontWeight: '700' }}>{t('today')}</Text>
          </TouchableOpacity>
        </View>
        <View style={s.weekRow}>
          {weekLabels.map((label, index) => (
            <View key={index} style={s.weekday}>
              <Text style={[s.weekdayText, { color: c.muted }]}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
      <HistoryNotice />
      {width > 0 && (
        <FlatList
          onViewableItemsChanged={onViewableItemsChanged}
          ref={history.list}
          inverted
          data={history.months}
          keyExtractor={item => item.month}
          contentContainerStyle={s.monthList}
          showsVerticalScrollIndicator={false}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          windowSize={9}
          updateCellsBatchingPeriod={16}
          getItemLayout={(_, index) => history.layouts[index]}
          onEndReached={history.loadEarlier}
          onEndReachedThreshold={3}
          onScroll={event => history.onScroll(event.nativeEvent.contentOffset.y)}
          scrollEventThrottle={32}
          accessibilityHint={t('swipeCalendarVertical')}
          accessibilityActions={[
            { name: 'increment', label: t('nextMonth') },
            { name: 'decrement', label: t('previousMonth') },
          ]}
          onAccessibilityAction={event => history.moveMonth(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
          renderItem={({ item }) => (
            <CalendarMonthGrid
              month={item.month}
              days={item.days}
              today={today}
              dayHeight={history.dayHeight}
              categoriesForDay={data.categoriesForDay}
              onSelectDate={state.selectDate}
              c={c}
            />
          )}
        />
      )}
      <CalendarDaySheet state={state} habits={habits} dayHabits={data.dayHabits} dayTotals={data.dayTotals} c={c} />
    </View>
  );
}
