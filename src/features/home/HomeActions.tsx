import { AnchoredPopover, openPopover, type PopoverAnchor } from '@/features/AnchoredPopover';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { Pressable, TouchableOpacity } from 'react-native';
import { s, type Palette } from './homeStyles';

type Props = {
  c: Palette;
  pending: string | null;
  onAdd: () => void;
  onReorder?: () => void;
  onDone?: () => void;
  onToggleAll?: () => void;
  allExpanded: boolean;
};

export function HomeActions({ c, pending, onAdd, onReorder, onDone, onToggleAll, allExpanded }: Props) {
  const [anchor, setAnchor] = useState<PopoverAnchor | null | undefined>();
  const close = () => setAnchor(undefined);
  const action = (icon: ComponentProps<typeof Ionicons>['name'], label: string, run: () => void) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      style={s.menuRow}
      onPress={() => {
        close();
        run();
      }}
    >
      <Ionicons name={icon} size={20} color={c.text} accessible={false} />
      <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  );

  if (onDone)
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('finishReorder')}
        onPress={onDone}
        style={[s.menuRow, { gap: 5 }]}
      >
        <Ionicons name="checkmark" size={20} color={c.accent} accessible={false} />
        <Text style={{ color: c.accent, fontSize: 16, fontWeight: '700' }}>{t('finishReorder')}</Text>
      </TouchableOpacity>
    );
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('homeActions')}
        disabled={pending !== null}
        accessibilityState={{ disabled: pending !== null, busy: pending === '/habit', expanded: anchor !== undefined }}
        onPress={event => openPopover(event, setAnchor)}
        style={({ pressed }) => [s.menuButton, { backgroundColor: pressed ? c.soft : 'transparent' }]}
      >
        <Ionicons name="ellipsis-horizontal" size={22} color={c.text} />
      </Pressable>
      {anchor !== undefined && (
        <AnchoredPopover visible animationType="none" c={c} anchor={anchor} onClose={close} maxWidth={244}>
          {action('sparkles-outline', t('addHabit'), onAdd)}
          {onReorder && action('swap-vertical-outline', t('reorderHabits'), onReorder)}
          {onToggleAll &&
            action(
              allExpanded ? 'contract-outline' : 'expand-outline',
              t(allExpanded ? 'collapseAll' : 'expandAll'),
              onToggleAll,
            )}
        </AnchoredPopover>
      )}
    </>
  );
}
