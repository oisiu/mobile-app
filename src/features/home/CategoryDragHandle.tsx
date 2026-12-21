import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { View } from 'react-native';
import { t } from '@/i18n';

export function CategoryDragHandle({
  name,
  color,
  disabled,
  onStart,
  onMove,
  onEnd,
  onCancel,
  onStep,
}: {
  name: string;
  color: string;
  disabled: boolean;
  onStart: () => void;
  onMove: (dy: number) => void;
  onEnd: () => void;
  onCancel: () => void;
  onStep: (direction: number) => void;
}) {
  const gesture = usePanGesture({
    enabled: !disabled,
    minDistance: 1,
    runOnJS: true,
    onActivate: () => onStart(),
    onUpdate: event => onMove(event.translationY),
    onDeactivate: event => {
      if (event.canceled) onCancel();
      else onEnd();
    },
  });
  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${t('reorder')} ${name}`}
        accessibilityHint={t('dragCategoryHint')}
        accessibilityState={{ disabled }}
        accessibilityActions={[
          { name: 'increment', label: t('moveDown') },
          { name: 'decrement', label: t('moveUp') },
        ]}
        onAccessibilityAction={event => {
          if (!disabled) onStep(event.nativeEvent.actionName === 'increment' ? 1 : -1);
        }}
        style={{ width: 36, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: 8,
            height: 12,
            flexDirection: 'row',
            flexWrap: 'wrap',
            columnGap: 2,
            rowGap: 1.5,
            opacity: 0.65,
          }}
        >
          {Array.from({ length: 6 }, (_, index) => (
            <View key={index} style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: color }} />
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}
