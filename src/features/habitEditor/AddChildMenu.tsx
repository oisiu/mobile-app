import { hiddenBranchIds } from '@/domain/habitVisibility';
import { moveSummary, habitLocation } from '@/domain/moveDestinations';
import { descendants } from '@/domain/tree';
import { attachmentCandidates } from '@/domain/treeAttachments';
import type { HabitType } from '@/domain/types';
import { AnchoredPopover, type PopoverAnchor } from '@/features/AnchoredPopover';
import { useApp } from '@/features/AppProvider';
import { HabitPicker, habitPickerThreshold } from '@/features/HabitPicker';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { newDraftNode, pendingAttachmentIds, type DraftNode } from './draftTree';
import type { Palette } from './editorTypes';

type Props = {
  rootId?: string;
  destination: string;
  ancestors?: string;
  type: HabitType;
  nodes: DraftNode[];
  anchor: PopoverAnchor | null;
  onClose: () => void;
  onAdd: (node: DraftNode) => void;
  c: Palette;
};

export function AddChildMenu({ rootId, destination, ancestors, type, nodes, anchor, onClose, onAdd, c }: Props) {
  const { habits, entries } = useApp();
  const [picking, setPicking] = useState(false);
  const hidden = useMemo(() => (picking ? hiddenBranchIds(habits) : new Set<string>()), [picking, habits]);
  const choices = useMemo(() => {
    if (!picking) return [];

    const excluded = new Set<string>();
    const excludeBranch = (id: string) => {
      excluded.add(id);
      for (const child of descendants(habits, id)) excluded.add(child.id);
    };
    if (rootId) excludeBranch(rootId);
    for (const id of pendingAttachmentIds(nodes)) excludeBranch(id);
    return attachmentCandidates(habits, type, excluded)
      .map(habit => habitLocation(habits, habit))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [picking, habits, type, rootId, nodes]);
  const longList = choices.length >= habitPickerThreshold;
  const add = (node: DraftNode) => {
    onAdd(node);
    onClose();
  };
  return (
    <AnchoredPopover
      bottomSheet={longList}
      visible
      c={c}
      anchor={anchor}
      onClose={onClose}
      maxWidth={picking ? 390 : 230}
      maxHeight={620}
    >
      {picking ? (
        <HabitPicker
          mode="add"
          title={t('chooseExisting', { name: destination })}
          ancestors={ancestors}
          c={c}
          choices={choices}
          hidden={hidden}
          onClose={onClose}
          onAdd={({ habit, path }) => {
            add({
              key: habit.id,
              name: habit.name,
              emoji: habit.emoji,
              color: habit.color,
              calendarThreshold: null,
              children: [],
              attachment: {
                expectedParentId: habit.parentId,
                path,
                summary: moveSummary(habits, entries, habit.id),
              },
            });
          }}
        />
      ) : (
        <View>
          <TouchableOpacity accessibilityRole="button" style={s.row} onPress={() => add(newDraftNode())}>
            <Ionicons name="add" size={20} color={c.text} accessible={false} />
            <Text style={[s.label, { color: c.text }]}>{t('createNew')}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={s.row} onPress={() => setPicking(true)}>
            <Ionicons name="enter-outline" size={20} color={c.text} accessible={false} />
            <Text style={[s.label, { color: c.text }]}>{t('addExisting')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </AnchoredPopover>
  );
}
const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  label: { flex: 1, fontSize: 16, fontWeight: '600' },
});
