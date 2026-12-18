import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import type { ReactNode } from 'react';
import { Pressable, TouchableOpacity, View } from 'react-native';
import { s, type Palette } from './homeStyles';

type Props = {
  c: Palette;
  firstDay: number;
  showHiddenCategories: boolean;
  toggleHiddenCategories: () => void;
  tapTitle: () => void;
  goToToday: () => void;
  children: ReactNode;
};
export function HomeHeader({
  c,
  firstDay,
  showHiddenCategories,
  toggleHiddenCategories,
  tapTitle,
  goToToday,
  children,
}: Props) {
  return (
    <View style={s.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Oi Siu"
        accessibilityHint={t('toggleHiddenCategoriesHint')}
        accessibilityState={{ expanded: showHiddenCategories }}
        accessibilityActions={[{ name: 'activate', label: t('toggleHiddenCategories') }]}
        onAccessibilityAction={toggleHiddenCategories}
        onPress={tapTitle}
        style={{ flex: 1, minHeight: 48, justifyContent: 'center' }}
      >
        <Text accessibilityRole="header" style={[s.brand, { color: c.text }]}>
          Oi Siu
        </Text>
      </Pressable>
      {firstDay > 0 && (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={goToToday}
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
        >
          <Text style={{ color: c.accent, fontSize: 13 }}>{t('today')}</Text>
        </TouchableOpacity>
      )}
      {children}
    </View>
  );
}
