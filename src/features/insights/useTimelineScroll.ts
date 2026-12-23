import { useEffect, useRef } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { TimeBucket } from '@/domain/analytics';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;
type Geometry = { origin: number; step: number; inset?: number; fits?: boolean };
type Plot = { width: number; count: number; first?: string; last?: string; geometry?: Geometry };

export function useTimelineScroll(buckets: TimeBucket[], onLoadEarlier?: () => void, geometry?: Geometry) {
  const scroll = useRef<ScrollViewInstance>(null),
    offset = useRef(0),
    loading = useRef(false),
    gesture = useRef<'idle' | 'tracking' | 'loaded'>('idle');
  const first = buckets[0]?.key;
  const fits = geometry?.fits;
  useEffect(() => {
    loading.current = false;
  }, [first]);
  // On wide screens a short series can fit without allowing a swipe at all.
  useEffect(() => {
    if (fits && onLoadEarlier && !loading.current) {
      loading.current = true;
      onLoadEarlier();
    }
  }, [fits, first, onLoadEarlier]);
  const previous = useRef<Plot | null>(null);
  const onContentSizeChange = (width: number) => {
    const next = { width, count: buckets.length, first, last: buckets.at(-1)?.key, geometry },
      before = previous.current;
    if (!before || before.geometry?.fits) scroll.current?.scrollToEnd({ animated: false });
    else if (next.count > before.count && next.first !== before.first && next.last === before.last) {
      const old = before.geometry;
      if (geometry && old && old.step > 0) {
        // Preserve the first visible point even if a wider total changes every bar's spacing.
        const index = Math.max(0, Math.ceil((offset.current - old.origin) / old.step));
        const oldX = old.origin + index * old.step;
        const newX = geometry.origin + (index + next.count - before.count) * geometry.step;
        offset.current += newX - oldX + (geometry.inset ?? 0) - (old.inset ?? 0);
      } else offset.current += width - before.width;
      offset.current = Math.max(0, offset.current);
      scroll.current?.scrollTo({ x: offset.current, animated: false });
    }
    previous.current = next;
  };
  const loadEarlier = (event: ScrollEvent) => {
    const { contentOffset, layoutMeasurement } = event.nativeEvent;
    const threshold = Math.max(64, (layoutMeasurement?.width ?? 0) * 0.75);
    if (contentOffset.x >= threshold || loading.current || gesture.current === 'loaded' || !onLoadEarlier) return;
    loading.current = true;
    gesture.current = 'loaded';
    onLoadEarlier();
  };
  const onScroll = (event: ScrollEvent) => {
    const x = event.nativeEvent.contentOffset.x;
    const movingEarlier = x < offset.current;
    offset.current = x;
    if (gesture.current === 'tracking' && movingEarlier) loadEarlier(event);
  };
  return {
    ref: scroll,
    onContentSizeChange,
    onScroll,
    onScrollBeginDrag: () => {
      gesture.current = 'tracking';
    },
    onScrollEndDrag: loadEarlier,
    onMomentumScrollEnd: loadEarlier,
  };
}
