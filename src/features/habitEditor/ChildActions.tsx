import type { ReactNode } from 'react';
import { Text } from '@/theme/Typography';
import { t } from '@/i18n';
import { Ionicons } from '@expo/vector-icons';
import { type GestureResponderEvent, TouchableOpacity, View } from 'react-native';
import { s } from './editorStyles';
import type { Palette } from './editorTypes';

export function AddChildButton({
  onAdd,
  c,
  parentName,
}: {
  onAdd: (event: GestureResponderEvent) => void;
  c: Palette;
  /** Set on rows; the button then adds inside that sub-habit. */
  parentName?: string;
}) {
  const nested = parentName !== undefined;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={nested ? `${t('addLevel')} ${parentName.trim() || t('newCategory')}` : t('addChild')}
      onPress={onAdd}
      style={[s.iconButton, !nested && { backgroundColor: c.soft }]}
    >
      <Ionicons name={nested ? 'add-circle-outline' : 'add'} size={20} color={c.accent} accessible={false} />
    </TouchableOpacity>
  );
}

export function BranchToggle({
  name,
  count,
  collapsed,
  onPress,
  c,
}: {
  name: string;
  count: number;
  collapsed: boolean;
  onPress: () => void;
  c: Palette;
}) {
  if (!count) return null;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ expanded: !collapsed }}
      accessibilityLabel={`${t(collapsed ? 'expand' : 'collapse')} ${name.trim() || t('unnamedHabit')}`}
      accessibilityValue={{ text: String(count) }}
      onPress={onPress}
      style={{
        minWidth: 44,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
      }}
    >
      <Ionicons name={collapsed ? 'chevron-forward' : 'chevron-down'} size={17} color={c.muted} accessible={false} />
      <Text style={{ color: c.muted, fontWeight: '600' }}>{count}</Text>
    </TouchableOpacity>
  );
}

type RowActionsProps = {
  children?: ReactNode;
  name: string;
  siblingIndex: number;
  siblingCount: number;
  onAdd?: (event: GestureResponderEvent) => void;
  onReorder: (direction: -1 | 1) => void;
  onRemove: () => void;
  c: Palette;
};

export function ChildRowActions({
  children,
  name,
  siblingIndex,
  siblingCount,
  onAdd,
  onReorder,
  onRemove,
  c,
}: RowActionsProps) {
  const label = name.trim() || t('newCategory');
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {children}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '100%' }}>
        {onAdd && <AddChildButton onAdd={onAdd} c={c} parentName={name} />}
        {siblingCount > 1 &&
          ([-1, 1] as const).map(direction => {
            const disabled = direction === -1 ? siblingIndex === 0 : siblingIndex === siblingCount - 1;
            return (
              <TouchableOpacity
                key={direction}
                accessibilityRole="button"
                accessibilityLabel={`${t(direction === -1 ? 'moveUp' : 'moveDown')} ${label}`}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => {
                  if (!disabled) onReorder(direction);
                }}
                style={[s.iconButton, { opacity: disabled ? 0.3 : 1 }]}
              >
                <Ionicons
                  name={direction === -1 ? 'arrow-up' : 'arrow-down'}
                  size={18}
                  color={c.accent}
                  accessible={false}
                />
              </TouchableOpacity>
            );
          })}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={onAdd ? `${t('delete')} ${label}` : t('undoAttachment', { name: label })}
          onPress={onRemove}
          style={[s.iconButton, { marginLeft: 8 }]}
        >
          <View style={{ position: 'absolute', left: -4, height: 20, width: 1, backgroundColor: c.line }} />
          <Ionicons
            name={onAdd ? 'trash-outline' : 'close-outline'}
            size={18}
            color={onAdd ? c.danger : c.muted}
            accessible={false}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
}
