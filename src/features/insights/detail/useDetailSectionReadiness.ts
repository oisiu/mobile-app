import { useCallback, useEffect, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

export function useDetailSectionReadiness(id: string, contentReady: boolean) {
  const [calendarReady, setCalendarReady] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [tailReady, setTailReady] = useState(false);
  const viewport = useRef({ offset: 0, height: 0 });

  useEffect(() => {
    setCalendarReady(false);
    setHistoryReady(false);
    setTailReady(false);
  }, [id]);

  useEffect(() => {
    if (!contentReady) return;
    const task = requestIdleCallback(() => setCalendarReady(true), { timeout: 1000 });
    return () => cancelIdleCallback(task);
  }, [contentReady]);

  const revealSections = useCallback(() => {
    if (!contentReady) return;
    const bottom = viewport.current.offset + viewport.current.height;
    if (bottom > 220) setHistoryReady(true);
    if (bottom > 700) setTailReady(true);
  }, [contentReady]);
  useEffect(() => {
    revealSections();
  }, [id, revealSections]);

  const onLayout = (event: LayoutChangeEvent) => {
    viewport.current.height = event.nativeEvent.layout.height;
    revealSections();
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    viewport.current.offset = event.nativeEvent.contentOffset.y;
    revealSections();
  };
  return { calendarReady, historyReady, tailReady, onLayout, onScroll };
}
