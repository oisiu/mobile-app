import type { Habit } from '@/domain/types';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, TouchableOpacity, View } from 'react-native';
import { s, type Palette } from '../detailStyles';

type Props = {
  root: Habit;
  storedType: Habit['type'];
  booleanView: boolean;
  onAnalysisModeChange: (value: boolean) => void;
  editing: boolean;
  navigationPending: boolean;
  onEdit: () => void;
  c: Palette;
};

export function DetailHeader({
  root,
  storedType,
  booleanView,
  onAnalysisModeChange,
  editing,
  navigationPending,
  onEdit,
  c,
}: Props) {
  return (
    <>
      <View style={s.detailTop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          hitSlop={{ left: 12, right: 4 }}
          onPress={() => router.back()}
          style={({ pressed }) => [s.back, { backgroundColor: pressed ? c.soft : 'transparent' }]}
        >
          {({ pressed }) => <Ionicons name="chevron-back" size={16} color={pressed ? c.text : c.muted} />}
        </Pressable>
        <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
          {root.emoji} {root.name}
        </Text>
        <Pressable
          disabled={navigationPending}
          accessibilityRole="button"
          accessibilityLabel={`${t('edit')} ${root.name}`}
          accessibilityState={{ busy: editing, disabled: navigationPending }}
          onPress={onEdit}
          style={({ pressed }) => [s.editButton, { backgroundColor: pressed ? c.soft : 'transparent' }]}
        >
          {({ pressed }) =>
            editing ? (
              <ActivityIndicator size="small" color={c.accent} />
            ) : (
              <Ionicons name="pencil-outline" size={16} color={pressed ? c.text : c.muted} />
            )
          }
        </Pressable>
      </View>
      <Text style={[s.subtitle, { color: c.muted }]}>{t('detailIntro')}</Text>
      {storedType !== 'boolean' && (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('analysisView')}
          style={[s.periodControls, { backgroundColor: c.soft, marginTop: 0, marginBottom: 16 }]}
        >
          {[false, true].map(boolean => {
            const selected = boolean === booleanView,
              label = boolean ? t('activity') : t(storedType);
            return (
              <TouchableOpacity
                key={String(boolean)}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => onAnalysisModeChange(boolean)}
                style={[s.periodButton, selected && { backgroundColor: c.accent }]}
              >
                <Text style={{ color: selected ? c.onAccent : c.text, fontWeight: '700' }}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </>
  );
}
