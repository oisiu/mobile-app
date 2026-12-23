import type { HabitType } from '@/domain/types';
import { CalendarThresholdInput } from '@/features/CalendarThresholdInput';
import { formatMoveSummary, t } from '@/i18n';
import { depthBackground } from '@/theme';
import { Text } from '@/theme/Typography';
import { type GestureResponderEvent, View } from 'react-native';
import { ChildRowActions, BranchToggle } from './ChildActions';
import { HabitInputs } from './EditorFields';
import type { DraftNode, DraftPatch } from './draftTree';
import { s } from './editorStyles';
import type { Palette } from './editorTypes';

type DraftRowProps = {
  type: HabitType;
  node: DraftNode;
  depth: number;
  ancestors: string;
  collapsed: ReadonlySet<string | null>;
  onToggle: (key: string) => void;
  siblingIndex: number;
  siblingCount: number;
  c: Palette;
  onChange: (key: string, patch: DraftPatch) => void;
  onAdd: (event: GestureResponderEvent, parent: DraftNode, ancestors: string) => void;
  onRemove: (node: DraftNode) => void;
  onReorder: (key: string, direction: -1 | 1) => void;
};

const MAX_INDENT_LEVELS = 4;
const INDENT = 14;

export function DraftRow({
  node,
  depth,
  ancestors,
  collapsed,
  onToggle,
  siblingIndex,
  siblingCount,
  c,
  type,
  onChange,
  onAdd,
  onRemove,
  onReorder,
}: DraftRowProps) {
  // Rows nest inside their parent's view, so each level adds one step until the cap.
  const folded = collapsed.has(node.key);
  const indent = depth > 0 && depth <= MAX_INDENT_LEVELS ? INDENT : 0;
  return (
    <View style={{ marginLeft: indent }}>
      <View style={[s.childCard, { backgroundColor: depthBackground(c.card, c.soft, depth + 1), borderColor: c.line }]}>
        {node.attachment ? (
          <View style={{ backgroundColor: c.card, borderRadius: 12, padding: 8, gap: 4 }}>
            <Text style={{ color: c.text, fontWeight: '600' }}>
              {node.emoji} {node.attachment.path}
            </Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>{t('pendingMove')}</Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>{formatMoveSummary(node.attachment.summary)}</Text>
          </View>
        ) : (
          <View style={{ gap: 4 }}>
            <HabitInputs
              name={node.name}
              emoji={node.emoji}
              color={node.color ?? null}
              onName={name => onChange(node.key, { name })}
              onEmoji={emoji => onChange(node.key, { emoji })}
              onColor={color => onChange(node.key, { color })}
              c={c}
            />
            <CalendarThresholdInput
              key={type}
              type={type}
              value={node.calendarThreshold}
              onChange={calendarThreshold => onChange(node.key, { calendarThreshold })}
              c={c}
              name={node.name}
            />
          </View>
        )}
        <ChildRowActions
          name={node.name}
          siblingIndex={siblingIndex}
          siblingCount={siblingCount}
          onAdd={node.attachment ? undefined : event => onAdd(event, node, ancestors)}
          onReorder={direction => onReorder(node.key, direction)}
          onRemove={() => onRemove(node)}
          c={c}
        >
          {node.children.length > 0 && (
            <View style={{ marginRight: 'auto' }}>
              <BranchToggle
                name={node.name}
                count={node.children.length}
                c={c}
                collapsed={folded}
                onPress={() => onToggle(node.key)}
              />
            </View>
          )}
        </ChildRowActions>
      </View>
      {node.children.length > 0 && (
        <View
          style={folded && { display: 'none' }}
          accessibilityElementsHidden={folded}
          importantForAccessibility={folded ? 'no-hide-descendants' : 'auto'}
        >
          {node.children.map((child, index) => (
            <DraftRow
              type={type}
              key={child.key}
              node={child}
              depth={depth + 1}
              ancestors={ancestors + ' / ' + (node.name.trim() || t('unnamedHabit'))}
              collapsed={collapsed}
              onToggle={onToggle}
              siblingIndex={index}
              siblingCount={node.children.length}
              c={c}
              onChange={onChange}
              onAdd={onAdd}
              onRemove={onRemove}
              onReorder={onReorder}
            />
          ))}
        </View>
      )}
    </View>
  );
}
