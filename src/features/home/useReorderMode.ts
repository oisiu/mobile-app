import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

export function useReorderMode(available: boolean, cancelDrag: () => void) {
  const [active, setActive] = useState(false);
  const enter = useCallback(() => setActive(true), []);
  const exit = useCallback(() => {
    cancelDrag();
    setActive(false);
  }, [cancelDrag]);

  useFocusEffect(useCallback(() => exit, [exit]));
  useEffect(() => {
    if (!active) return;
    if (!available) {
      exit();
      return;
    }
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      exit();
      return true;
    });
    return () => back.remove();
  }, [active, available, exit]);

  return { enter, exit: active ? exit : undefined };
}
