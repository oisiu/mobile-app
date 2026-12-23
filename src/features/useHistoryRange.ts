import { useEffect } from 'react';
import { useApp } from './AppProvider';
import { covered } from './provider/historyLoader';

// Register only outstanding requests. Leaving a screen or changing dates removes its priority.
export function useHistoryRange(from: string, to = from, enabled = true) {
  const { gaps, requestHistory } = useApp();
  const ready = covered(gaps, from, to);
  useEffect(() => {
    if (enabled && !ready) return requestHistory(from, to);
  }, [enabled, ready, from, to, requestHistory]);
  return ready;
}
