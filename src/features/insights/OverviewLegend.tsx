import { Text } from '@/theme/Typography';
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Habit } from '@/domain/types';
import { light } from '@/theme';
import { t } from '@/i18n';
import { toggledHighlight } from './chartShared';

export function OverviewLegend({
  compact = false,
  items,
  highlightedId,
  onHighlight,
  c,
}: {
  compact?: boolean;
  items: { habit: Habit; color: string; valueLabel?: string }[];
  highlightedId: string | null;
  onHighlight: (id: string | null) => void;
  c: typeof light;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        columnGap: 4,
        rowGap: compact ? 4 : 8,
        marginVertical: compact ? 4 : 8,
      }}
    >
      {items.map(item => {
        const selected = highlightedId === item.habit.id;
        return (
          <TouchableOpacity
            key={item.habit.id}
            hitSlop={{ top: compact ? 2 : 4, bottom: compact ? 2 : 4 }}
            accessibilityRole="button"
            accessibilityLabel={item.valueLabel ? item.habit.name + ', ' + item.valueLabel : item.habit.name}
            accessibilityHint={t('highlightCategoryHint')}
            accessibilityState={{ selected }}
            onPress={() => onHighlight(toggledHighlight(highlightedId, item.habit.id))}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              minHeight: compact ? 32 : 36,
              paddingHorizontal: 6,
              borderRadius: 10,
              backgroundColor: selected ? c.soft : 'transparent',
              maxWidth: '100%',
            }}
          >
            <View accessible={false} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: item.color }} />
            <Text
              style={{
                color: selected ? c.text : c.muted,
                fontSize: 13,
                fontWeight: selected ? '700' : '400',
                flexShrink: 1,
              }}
            >
              {item.habit.name}
            </Text>
            {item.valueLabel && (
              <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>{item.valueLabel}</Text>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
