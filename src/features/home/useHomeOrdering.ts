import { useApp } from '@/features/AppProvider';
import { entryErrorTitle } from '@/features/entryWriteError';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { homeGroupGap, type HomeHabitItem } from './homeMatrix';

type Drag = { source: HomeHabitItem; dy: number; target: number; destination: HomeHabitItem };

export function rowOffset(item: HomeHabitItem, drag: Drag) {
  const { source, destination, dy } = drag;
  if (item.top >= source.top && item.top < source.bottom) return dy;
  const height = source.bottom - source.top + (source.depth === 0 ? homeGroupGap : 0);
  if (item.top >= destination.top && item.top < source.top) return height;
  if (item.top >= source.bottom && item.top < destination.bottom) return -height;
  return 0;
}
export function useHomeOrdering(items: HomeHabitItem[]) {
  const { habits, repo, refresh } = useApp();
  const [drag, setDrag] = useState<Drag | null>(null),
    dragRef = useRef<Drag | null>(null);
  const [ordering, setOrdering] = useState(false),
    orderingRef = useRef(false);
  const layout = useMemo(() => new Map(items.map(item => [item.habit.id, item])), [items]);
  const reorder = useCallback(
    async (id: string, index: number) => {
      const source = layout.get(id),
        target = source?.siblings[index];
      if (!repo || orderingRef.current || !source || !target || source.index === index) return;
      orderingRef.current = true;
      setOrdering(true);
      try {
        const { parentId } = source.habit;
        const siblings = habits
          .filter(item => item.parentId === parentId && !item.isGeneral && item.id !== id)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const targetIndex = siblings.findIndex(item => item.id === target.id) + (index > source.index ? 1 : 0);
        await repo.move(id, parentId, targetIndex);
        await refresh('habits');
      } catch (error) {
        Alert.alert(entryErrorTitle(error), error instanceof Error ? error.message : String(error));
      } finally {
        orderingRef.current = false;
        setOrdering(false);
      }
    },
    [repo, refresh, layout, habits],
  );
  const finishDrag = useCallback(() => {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (current) void reorder(current.source.habit.id, current.target);
  }, [reorder]);
  const cancelDrag = useCallback(() => {
    dragRef.current = null;
    setDrag(null);
  }, []);
  // A refreshed/edited hierarchy invalidates both the drag source and its row indices.
  useEffect(() => cancelDrag(), [layout, cancelDrag]);
  const startDrag = useCallback(
    (id: string) => {
      const source = layout.get(id);
      if (orderingRef.current || dragRef.current || !source || source.siblings.length < 2) return;
      const next = { source, dy: 0, target: source.index, destination: source };
      dragRef.current = next;
      setDrag(next);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    },
    [layout],
  );
  const moveDrag = useCallback(
    (dy: number) => {
      const current = dragRef.current;
      if (!current) return;
      const { source } = current;
      const { siblings, index, top, bottom } = source;
      // Bound the preview to the parent and cross a sibling when the moving edge passes its midpoint.
      const first = layout.get(siblings[0].id)!;
      const last = layout.get(siblings[siblings.length - 1].id)!;
      const offset = Math.max(first.top - top, Math.min(last.bottom - bottom, dy));
      let target = index;
      for (const sibling of siblings) {
        const row = layout.get(sibling.id)!;
        const midpoint = (row.top + row.bottom) / 2;
        if (row.index < index && top + offset < midpoint) target = Math.min(target, row.index);
        if (row.index > index && bottom + offset > midpoint) target = row.index;
      }
      const next = { source, dy: offset, target, destination: layout.get(siblings[target].id)! };
      dragRef.current = next;
      setDrag(next);
    },
    [layout],
  );
  return useMemo(
    () => ({ drag, ordering, reorder, finishDrag, cancelDrag, startDrag, moveDrag }),
    [drag, ordering, reorder, finishDrag, cancelDrag, startDrag, moveDrag],
  );
}
