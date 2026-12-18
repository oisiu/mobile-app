import { t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import type { useAppearance } from './useAppearance';

type ToastState = { id: number; message: string; undo?: () => void };
type Props = { toast: ToastState | null; palette: ReturnType<typeof useAppearance>['palette']; bottom: number };

export function useSuccessToast() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastId = useRef(0);
  const showSuccess = useCallback((message: string, onUndo?: () => Promise<void>) => {
    const id = ++toastId.current;
    const undo = onUndo
      ? () => {
          if (toastId.current !== id) return;
          toastId.current++;
          setToast(null);
          void onUndo();
        }
      : undefined;
    setToast({ id, message, undo });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => {
        if (toastId.current !== toast.id) return;
        toastId.current++;
        setToast(null);
      },
      toast.undo ? 8000 : 2600,
    );
    return () => clearTimeout(timer);
  }, [toast]);
  return { toast, showSuccess };
}

export function SuccessToastView({ toast, palette: c, bottom }: Props) {
  if (!toast) return null;
  return (
    <View pointerEvents={toast.undo ? 'box-none' : 'none'} style={[s.toastLayer, { bottom }]}>
      <View
        pointerEvents="box-none"
        style={[s.toast, { backgroundColor: `${c.card}EB`, borderColor: `${c.accent}40` }]}
      >
        <View style={[s.toastIcon, { backgroundColor: `${c.accent}1F` }]}>
          <Ionicons name="checkmark" size={18} color={c.accent} />
        </View>
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          numberOfLines={2}
          style={[s.toastText, { color: c.text }]}
        >
          {toast.message}
        </Text>
        {toast.undo && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={toast.undo}
            style={{
              minHeight: 44,
              minWidth: 44,
              justifyContent: 'center',
              alignItems: 'center',
              paddingHorizontal: 6,
            }}
          >
            <Text style={{ color: c.accent, fontWeight: '700', fontSize: 15 }}>{t('undoMove')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  toastLayer: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 100, elevation: 20 },
  toast: {
    width: '100%',
    maxWidth: 460,
    minHeight: 52,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  toastIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  toastText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600' },
});
