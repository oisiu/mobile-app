import type { Habit } from '@/domain/types';
import type { buildInsightsOverview, OverviewPeriod } from '@/domain/insightsOverview';
import { habitRoutePath } from '@/features/habitRoutes';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import type { Palette } from './detailStyles';

type Overview = ReturnType<typeof buildInsightsOverview>;
type Props = {
  c: Palette;
  period: OverviewPeriod;
  summary: Overview['summary'];
  elapsedDays: number;
  roots: (Overview['ranked'][number] & { color: string })[];
  pending: string | null;
  push: (href: string) => void;
};

const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 });
const smallPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
function formatTrend(trend: number | null, c: Palette) {
  if (trend === null) return { value: '—', color: c.muted, description: t('noBaseline') };
  if (trend === 0) return { value: percent.format(0), color: c.text, description: t('activeDaysUnchanged') };
  const amount = (Math.abs(trend) < 0.01 ? smallPercent : percent).format(Math.abs(trend));
  return {
    value: (trend > 0 ? '↑ ' : '↓ ') + amount,
    color: trend > 0 ? c.positive : c.danger,
    description: t(trend > 0 ? 'activeDaysUp' : 'activeDaysDown', { amount }),
  };
}

const comparison = { week: 'vsWeek', month: 'vsMonth', year: 'vsYear' } as const;

export function OverviewProgress({ c, period, summary, elapsedDays, roots, pending, push }: Props) {
  if (!roots.length) return <Text style={{ color: c.muted, textAlign: 'center', padding: 20 }}>{t('empty')}</Text>;
  const metrics: Metric[] = [
    { label: t('activeDays'), value: summary.active + '/' + elapsedDays },
    { label: t('score'), value: summary.consistency + '%' },
    { label: t(comparison[period]), ...formatTrend(summary.trend, c) },
  ];
  return (
    <>
      <MetricStrip c={c} metrics={metrics} />
      <View style={{ marginTop: 14 }}>
        <ProgressRows
          c={c}
          roots={roots}
          elapsedDays={elapsedDays}
          pending={pending}
          push={push}
          title={t('habitProgress')}
        />
      </View>
    </>
  );
}

type Metric = { label: string; value: string; color?: string; description?: string };
export function MetricStrip({ c, metrics }: { c: Palette; metrics: Metric[] }) {
  return (
    <View style={[s.summary, { backgroundColor: c.card }]}>
      {metrics.map(({ label, value, description, color }, i) => (
        <View
          key={label}
          accessible
          accessibilityLabel={label + ', ' + (description ?? value)}
          style={[s.metric, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}
        >
          <Text adjustsFontSizeToFit numberOfLines={1} style={[s.value, { color: color ?? c.text }]}>
            {value}
          </Text>
          <Text style={[s.caption, { color: c.muted }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

type RowProps = Pick<Props, 'c' | 'pending' | 'push' | 'elapsedDays'> & {
  roots: { habit: Habit; active: number; trend: number | null; color: string }[];
  title: string;
  suffix?: string;
};
export function ProgressRows({ c, roots, title, elapsedDays, pending, push, suffix = '' }: RowProps) {
  return (
    <View style={[s.card, { backgroundColor: c.card }]}>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
        {title}
      </Text>
      {roots.map(({ habit, active, color, trend }) => {
        const href = habitRoutePath('insight', habit.id) + suffix;
        const busy = pending === href;
        const indicator = !trend ? null : formatTrend(trend, c);
        const count = active + '/' + elapsedDays;
        return (
          <TouchableOpacity
            key={habit.id}
            accessibilityRole="button"
            accessibilityLabel={
              `${t('openInsights')} ${habit.name}, ${t('activeDays')}: ${count}` +
              (indicator ? ', ' + indicator.description : '')
            }
            accessibilityState={{ busy, disabled: pending !== null }}
            disabled={pending !== null}
            onPress={() => push(href)}
            style={s.row}
          >
            <View style={s.line}>
              <View style={[s.icon, { backgroundColor: color + '24' }]}>
                {busy ? <ActivityIndicator color={c.accent} /> : <Text style={{ fontSize: 17 }}>{habit.emoji}</Text>}
              </View>
              <Text numberOfLines={1} style={[s.name, { color: c.text }]}>
                {habit.name}
              </Text>
              {indicator && <Text style={[s.change, { color: indicator.color }]}>{indicator.value}</Text>}
              <Text style={[s.count, { color: c.text }]}>{count}</Text>
            </View>
            <View style={[s.track, { backgroundColor: c.soft + '80' }]}>
              <View
                style={[
                  s.fill,
                  { backgroundColor: color, width: elapsedDays ? `${(100 * active) / elapsedDays}%` : '0%' },
                ]}
              />
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  summary: { borderRadius: 22, flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 4 },
  metric: { flex: 1, alignItems: 'center', paddingHorizontal: 4, gap: 3 },
  value: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  caption: { fontSize: 12, textAlign: 'center' },
  card: { borderRadius: 22, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 5 },
  row: { minHeight: 54, gap: 6, paddingVertical: 7 },
  icon: { height: 30, width: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  name: { flex: 1, fontSize: 15, fontWeight: '600' },
  count: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  change: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
