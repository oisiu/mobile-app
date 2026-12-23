import { formatValue } from '@/domain/aggregation';
import type { detailProgress } from '@/domain/habitProgress';
import type { Habit } from '@/domain/types';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { View } from 'react-native';
import type { Palette } from '../detailStyles';
import { MetricStrip } from '../OverviewProgress';

type Props = {
  currentReady: boolean;
  complete: boolean;
  progress: ReturnType<typeof detailProgress> | null;
  type: Habit['type'];
  c: Palette;
};

export function DetailSummary({ currentReady, complete, progress, type, c }: Props) {
  const streak = (count: number) => t(count === 1 ? 'oneStreakDay' : 'manyStreakDays', { count });
  const metrics = progress
    ? [
        { label: t('currentStreak'), value: currentReady ? streak(progress.current) : null },
        { label: t('bestStreak'), value: complete ? streak(progress.best) : null },
        {
          label: t('thisMonth'),
          value: progress.active + '/' + progress.elapsedDays,
          description: t('monthActiveDays') + ', ' + progress.active + '/' + progress.elapsedDays,
        },
      ]
    : [];
  return (
    <View style={{ marginTop: 8, marginBottom: 14, backgroundColor: c.card, borderRadius: 22, minHeight: 80 }}>
      {progress && (
        <>
          <MetricStrip metrics={metrics} c={c} />
          {progress.total !== null && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginHorizontal: 16,
                paddingVertical: 10,
                borderTopWidth: 1,
                borderTopColor: c.line,
              }}
            >
              <Text style={{ color: c.muted, fontSize: 13 }}>{t('monthTotal')}</Text>
              <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>
                {progress.total === 0 ? (type === 'duration' ? '0m' : '0') : formatValue(type, progress.total)}
              </Text>
            </View>
          )}
        </>
      )}
    </View>
  );
}
