import { useApp } from './AppProvider';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { TouchableOpacity } from 'react-native';

export function HistoryNotice({ pending = false }: { pending?: boolean }) {
  const { historyFailed, retryHistory, palette: c } = useApp();
  if (historyFailed)
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('historyFailed') + ', ' + t('retry')}
        onPress={retryHistory}
        style={{ padding: 12 }}
      >
        <Text style={{ textAlign: 'center', color: c.accent }}>
          {t('historyFailed')} · {t('retry')}
        </Text>
      </TouchableOpacity>
    );
  return pending ? (
    <Text
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
      style={{ padding: 12, textAlign: 'center', color: c.muted }}
    >
      {t('loadingHistory')}
    </Text>
  ) : null;
}
