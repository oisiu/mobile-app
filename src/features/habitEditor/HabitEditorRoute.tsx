import { HistoryNotice } from '@/features/HistoryNotice';
import { topLevelAncestor } from '@/domain/tree';
import { useApp } from '@/features/AppProvider';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { ActivityIndicator, View } from 'react-native';
import { ExistingHabitEditor } from './ExistingHabitEditor';
import { NewHabitEditor } from './NewHabitEditor';
import { s } from './editorStyles';

export function HabitEditorRoute({ id }: { id?: string }) {
  const { ready, gaps, habits, entries, repo, refresh, showSuccess, palette: c } = useApp();
  if (!ready) {
    return (
      <View style={[s.center, { backgroundColor: c.bg }]}>
        <ActivityIndicator color={c.accent} />
      </View>
    );
  }
  if (gaps?.length)
    return (
      <View style={[s.center, { backgroundColor: c.bg }]}>
        <HistoryNotice pending />
      </View>
    );
  if (id === undefined) {
    return <NewHabitEditor c={c} repo={repo} refresh={refresh} showSuccess={showSuccess} />;
  }
  const root = topLevelAncestor(habits, id);
  if (!root) {
    return (
      <View style={[s.center, { backgroundColor: c.bg }]}>
        <Text style={{ color: c.text }}>{t('categoryNotFound')}</Text>
      </View>
    );
  }
  return (
    <ExistingHabitEditor
      key={root.id}
      root={root}
      habits={habits}
      entries={entries}
      repo={repo}
      refresh={refresh}
      showSuccess={showSuccess}
      c={c}
    />
  );
}
