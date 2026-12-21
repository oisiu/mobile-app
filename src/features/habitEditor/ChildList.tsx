import type { HabitType } from '@/domain/types';
import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { type GestureResponderEvent, View } from 'react-native';
import { openPopover, type PopoverAnchor } from '@/features/AnchoredPopover';
import { AddChildButton, BranchToggle } from './ChildActions';
import { AddChildMenu } from './AddChildMenu';
import { DraftRow } from './DraftRow';
import { addNode, changeNode, reorderNode, type DraftNode } from './draftTree';
import { s } from './editorStyles';
import type { Palette } from './editorTypes';

type Props = {
  rootId?: string;
  rootName: string;
  type: HabitType;
  nodes: DraftNode[];
  setNodes: Dispatch<SetStateAction<DraftNode[]>>;
  onRemove: (node: DraftNode) => void;
  c: Palette;
};

export function ChildList({ rootId, rootName, type, nodes, setNodes, onRemove, c }: Props) {
  const [menu, setMenu] = useState<{ anchor: PopoverAnchor | null; parent?: DraftNode; ancestors?: string } | null>(
    null,
  );
  const openMenu = (event: GestureResponderEvent, parent?: DraftNode, ancestors?: string) =>
    openPopover(event, anchor => setMenu({ anchor, parent, ancestors }));
  const [collapsed, setCollapsed] = useState<Set<string | null>>(() => new Set());
  const toggle = (id: string | null) =>
    setCollapsed(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const folded = collapsed.has(null);
  return (
    <View>
      <View style={s.childHeader}>
        <BranchToggle name={rootName} count={nodes.length} collapsed={folded} onPress={() => toggle(null)} c={c} />
        <Text accessibilityRole="header" style={[s.childTitle, { color: c.text, flex: 1 }]}>
          {t('children')}
        </Text>
        <AddChildButton c={c} onAdd={openMenu} />
      </View>
      {menu && (
        <AddChildMenu
          anchor={menu.anchor}
          ancestors={menu.ancestors}
          destination={(menu.parent?.name ?? rootName).trim() || t('unnamedHabit')}
          rootId={rootId}
          type={type}
          nodes={nodes}
          onAdd={node => {
            const id = menu.parent?.key ?? null;
            if (collapsed.has(id)) toggle(id);
            setNodes(current => (menu.parent ? addNode(current, menu.parent.key, node, true) : [node, ...current]));
          }}
          onClose={() => setMenu(null)}
          c={c}
        />
      )}
      <View
        style={folded && { display: 'none' }}
        accessibilityElementsHidden={folded}
        importantForAccessibility={folded ? 'no-hide-descendants' : 'auto'}
      >
        {nodes.map((node, index) => (
          <DraftRow
            type={type}
            key={node.key}
            node={node}
            depth={0}
            ancestors={rootName.trim() || t('unnamedHabit')}
            collapsed={collapsed}
            onToggle={toggle}
            siblingIndex={index}
            siblingCount={nodes.length}
            c={c}
            onChange={(key, patch) => setNodes(current => changeNode(current, key, patch))}
            onAdd={openMenu}
            onRemove={onRemove}
            onReorder={(key, direction) => setNodes(current => reorderNode(current, key, direction))}
          />
        ))}
      </View>
    </View>
  );
}
