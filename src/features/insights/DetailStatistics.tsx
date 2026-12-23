import { branchDates } from '@/domain/aggregation';
import { bestActivityStreaks } from '@/domain/analytics';
import { buildFrequency, frequencyMonthCount } from '@/domain/frequency';
import { buildTimelineBuckets } from '@/domain/chartTimeline';
import { ActivityEntry, Habit } from '@/domain/types';
import { PopoverAnchor } from '@/features/AnchoredPopover';
import { language, t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { useMemo } from 'react';
import { FlatList, View } from 'react-native';
import { Header } from './ChartSection';
import { calendarMonthLabel, dateLabel } from './calendarLabels';
import { s, type Palette } from './detailStyles';
export function Streaks({
  habit,
  habits,
  entries,
  today,
  color,
  onFilter,
  c,
}: {
  habit: Habit;
  habits: Habit[];
  entries: ActivityEntry[];
  today: string;
  color: string;
  onFilter: (anchor?: PopoverAnchor) => void;
  c: Palette;
}) {
  const streaks = useMemo(
      () => bestActivityStreaks(new Set([...branchDates(habits, entries, habit.id)].filter(date => date <= today))),
      [habits, entries, habit, today],
    ),
    max = Math.max(...streaks.map(item => item.length), 1);
  return (
    <View style={[s.card, { backgroundColor: c.card }]}>
      <Header chart="bestStreaks" habit={habit} onFilter={onFilter} c={c} />
      <View style={[s.chartBody, { gap: 8 }]}>
        {streaks.length ? (
          streaks.map((item, index) => (
            <View key={`${item.start}-${item.end}`} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[s.streakDate, { color: c.muted }]}>{dateLabel(item.start)}</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>{dateLabel(item.end)}</Text>
              </View>
              <View style={s.streakTrack}>
                <View
                  style={[
                    s.streakBar,
                    {
                      width: `${Math.max(28, (item.length / max) * 100)}%`,
                      backgroundColor: color,
                      opacity: index ? Math.max(0.3, 0.72 - index * 0.09) : 1,
                    },
                  ]}
                >
                  <Text style={s.streakCount}>{item.length}</Text>
                </View>
              </View>
            </View>
          ))
        ) : (
          <Text style={[s.empty, { color: c.muted }]}>{t('noStreaks')}</Text>
        )}
      </View>
    </View>
  );
}
export function Frequency({
  habit,
  habits,
  entries,
  today,
  color,
  onFilter,
  c,
}: {
  habit: Habit;
  habits: Habit[];
  entries: ActivityEntry[];
  today: string;
  color: string;
  onFilter: (anchor?: PopoverAnchor) => void;
  c: Palette;
}) {
  const months = useMemo(
    () => Array.from({ length: frequencyMonthCount(habit, habits, entries, today) }, (_, index) => index),
    [habit, habits, entries, today],
  );
  const weekdayFormat = new Intl.DateTimeFormat(language, { weekday: 'short' });
  const weekdays = Array.from({ length: 7 }, (_, i) => weekdayFormat.format(new Date(2024, 0, 1 + i)));
  const monthFormat = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' });
  return (
    <View style={[s.card, { backgroundColor: c.card }]}>
      <Header chart="frequency" habit={habit} onFilter={onFilter} c={c} />
      <View style={{ flexDirection: 'row', marginTop: 16 }}>
        <FlatList
          key={habit.id}
          horizontal
          inverted
          data={months}
          keyExtractor={String}
          getItemLayout={(_, index) => ({ length: 40, offset: index * 40, index })}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={5}
          bounces={false}
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1 }}
          renderItem={({ item }) => {
            const [bucket] = buildTimelineBuckets('month', today, 1, item);
            const { rows } = buildFrequency(habit, habits, entries, [bucket]);
            const label = monthFormat.format(new Date(`${bucket.key}T12:00:00`));
            return (
              <View style={{ width: 40 }}>
                {weekdays.map((day, index) => {
                  const { count, possible, intensity, size } = rows[index][0];
                  return (
                    <View
                      key={day}
                      accessible
                      accessibilityLabel={label + ', ' + day + ': ' + count + ' / ' + possible + ' ' + t('activeDays')}
                      style={{ height: 33, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <View
                        style={{
                          width: size,
                          height: size,
                          borderRadius: size / 2,
                          backgroundColor: color,
                          opacity: 0.15 + intensity * 0.85,
                        }}
                      />
                    </View>
                  );
                })}
                <Text style={{ textAlign: 'center', color: c.muted, fontSize: 10, marginTop: 8 }}>
                  {calendarMonthLabel(bucket.key, today, language)}
                </Text>
              </View>
            );
          }}
        />
        <View style={{ width: 48, paddingLeft: 8 }}>
          {weekdays.map(day => (
            <Text key={day} style={{ height: 33, lineHeight: 33, color: c.muted, fontSize: 11 }}>
              {day}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}
