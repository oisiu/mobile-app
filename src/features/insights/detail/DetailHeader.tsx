import type { Habit } from '@/domain/types';
import { HabitActionsMenu } from '@/features/HabitActionsMenu';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, TouchableOpacity, View } from 'react-native';
import { s, type Palette } from '../detailStyles';

type Props = {
  root: Habit;
  ancestors: string;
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
  ancestors,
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
        <View style={{ flex: 1, gap: 2 }}>
          {!!ancestors && <Text style={{ color: c.muted, fontSize: 13 }}>{ancestors}</Text>}
          <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
            {root.emoji} {root.name}
          </Text>
        </View>
        <HabitActionsMenu
          key={root.id}
          habit={root}
          editing={editing}
          navigationPending={navigationPending}
          onEdit={onEdit}
        />
      </View>
      {storedType !== 'boolean' && (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('analysisView')}
          style={[s.periodControls, { backgroundColor: c.soft, marginTop: 8, marginBottom: 0 }]}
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
