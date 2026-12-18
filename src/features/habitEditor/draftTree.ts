import type { TreeDraftCreate, TreeDraftUpdate } from '@/data/repository';
import { isValidCalendarThreshold } from '@/domain/calendarThreshold';
import { archivedBranchIds } from '@/domain/tree';
import type { TreeAttachment } from '@/domain/treeAttachments';
import type { Habit, HabitNode, HabitType } from '@/domain/types';
import { makeId } from '@/utils/id';

export type DraftNode = {
  key: string;
  id?: string;
  attachment?: { expectedParentId: string | null; path: string; summary: { habits: number; records: number } };
  name: string;
  emoji: string;
  color: Habit['color'];
  calendarThreshold: number | null;
  children: DraftNode[];
};
export type DraftPatch = Partial<Pick<DraftNode, 'name' | 'emoji' | 'color' | 'calendarThreshold'>>;
export const defaultHabitEmoji = '✨';
export const draftKey = makeId;

export const newDraftNode = (): DraftNode => ({
  key: draftKey(),
  name: '',
  emoji: defaultHabitEmoji,
  color: null,
  calendarThreshold: null,
  children: [],
});

export function applyDraftThresholds(items: DraftNode[], values?: ReadonlyMap<string, number | null>): DraftNode[] {
  return items.map(item => ({
    ...item,
    calendarThreshold: values?.get(item.key) ?? null,
    children: applyDraftThresholds(item.children, values),
  }));
}

export const fromNode = (node: HabitNode): DraftNode => ({
  key: node.id,
  id: node.id,
  name: node.name,
  emoji: node.emoji,
  color: node.color ?? null,
  calendarThreshold: node.calendarThreshold ?? null,
  children: node.children.map(fromNode),
});

export const changeNode = (items: DraftNode[], key: string, patch: DraftPatch): DraftNode[] =>
  items.map(item =>
    item.key === key ? { ...item, ...patch } : { ...item, children: changeNode(item.children, key, patch) },
  );
export function pendingAttachmentIds(nodes: DraftNode[]): string[] {
  return nodes.flatMap(node => (node.attachment ? [node.key] : pendingAttachmentIds(node.children)));
}

export const invalidThresholds = (nodes: DraftNode[], type: HabitType): boolean =>
  nodes.some(node => !isValidCalendarThreshold(type, node.calendarThreshold) || invalidThresholds(node.children, type));
export const addNode = (items: DraftNode[], parentKey: string, node: DraftNode, first = false): DraftNode[] =>
  items.map(item =>
    item.key === parentKey
      ? { ...item, children: first ? [node, ...item.children] : [...item.children, node] }
      : { ...item, children: addNode(item.children, parentKey, node, first) },
  );
export const dropNode = (items: DraftNode[], key: string): DraftNode[] =>
  items.filter(item => item.key !== key).map(item => ({ ...item, children: dropNode(item.children, key) }));
export function reorderNode(items: DraftNode[], key: string, direction: -1 | 1): DraftNode[] {
  const index = items.findIndex(item => item.key === key);
  if (index >= 0) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return items;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  }
  for (const [index, item] of items.entries()) {
    const children = reorderNode(item.children, key, direction);
    if (children !== item.children) {
      const next = [...items];
      next[index] = { ...item, children };
      return next;
    }
  }
  return items;
}
// Emit repository drafts in preorder, keeping explicit positions only where needed.
export function flatten(
  items: DraftNode[],
  parentKey: string,
  updates: TreeDraftUpdate[],
  creates: TreeDraftCreate[],
  habits: Habit[] = [],
) {
  const moves: TreeAttachment[] = [];
  const originalByParent = new Map<string, Habit[]>();
  const archived = archivedBranchIds(habits);
  for (const habit of habits) {
    if (!habit.parentId || habit.isGeneral) continue;
    const siblings = originalByParent.get(habit.parentId) ?? [];
    siblings.push(habit);
    originalByParent.set(habit.parentId, siblings);
  }
  for (const siblings of originalByParent.values()) siblings.sort((a, b) => a.sortOrder - b.sortOrder);
  const visit = (nodes: DraftNode[], parent: string) => {
    const retained = new Set(nodes.flatMap(item => (item.id ? [item.id] : [])));
    const siblings = originalByParent.get(parent) ?? [];
    const original = siblings.filter(item => retained.has(item.id)).map(item => item.id);
    const existing = new Set(original),
      current = nodes.flatMap(item => (item.id && existing.has(item.id) ? [item.id] : []));
    const reordered = current.some((id, index) => id !== original[index]);
    // Archived siblings are absent from the draft but keep their slots among surviving siblings.
    const archivedPositions = siblings
      .filter(item => retained.has(item.id) || archived.has(item.id))
      .flatMap((item, index) => (archived.has(item.id) ? [index] : []));
    const positionExisting = reordered || (archivedPositions.length > 0 && nodes.some(item => !item.id));
    let archivedOffset = 0;
    for (const [index, item] of nodes.entries()) {
      while (archivedPositions[archivedOffset] === index + archivedOffset) archivedOffset++;
      const position = index + archivedOffset;
      const fields = {
        name: item.name,
        emoji: item.emoji,
        color: item.color,
        calendarThreshold: item.calendarThreshold,
      };
      if (item.attachment) {
        moves.push({
          id: item.key,
          expectedParentId: item.attachment.expectedParentId,
          parentKey: parent,
          index: position,
        });
        continue;
      }
      if (item.id) updates.push({ id: item.id, ...fields, ...(positionExisting ? { index: position } : {}) });
      else creates.push({ key: item.key, parentKey: parent, index: position, ...fields });
      visit(item.children, item.key);
    }
  };
  visit(items, parentKey);
  return moves;
}
