import { hiddenBranchIds } from '@/domain/habitVisibility';
import { canMoveHabit, moveDestinations, moveSummary, habitLocation } from '@/domain/moveDestinations';
import type { Habit } from '@/domain/types';
import { useApp } from '@/features/AppProvider';
import { HabitPicker, habitPickerThreshold } from '@/features/HabitPicker';
import { useHabitMutation } from '@/features/useHabitMutation';
import { formatMoveSummary, t } from '@/i18n';
import { Text } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import { AnchoredPopover, openPopover, type PopoverAnchor } from './AnchoredPopover';

// Appends after the destination's existing sub-habits; the repository clamps the position.
const LAST_POSITION = Number.MAX_SAFE_INTEGER;

type Props = {
  habit: Habit;
  editing: boolean;
  navigationPending: boolean;
  onEdit: () => void;
};

export function HabitActionsMenu({ habit, editing, navigationPending, onEdit }: Props) {
  const { habits, entries, gaps, repo, refresh, showSuccess, palette: c } = useApp();
  const mutation = useHabitMutation(refresh, t('moveRefreshHelp'));
  const [anchor, setAnchor] = useState<PopoverAnchor | null>(null);
  const [panel, setPanel] = useState<'actions' | 'move' | null>(null);
  const moving = panel === 'move';
  // null means the top level. undefined means no destination is selected.
  const [selection, setSelected] = useState<string | null>();

  const hidden = useMemo(() => (moving ? hiddenBranchIds(habits) : new Set<string>()), [moving, habits]);
  const destinations = useMemo(() => (moving ? moveDestinations(habits, habit.id) : []), [moving, habits, habit.id]);
  const summary = useMemo(
    () => (moving ? moveSummary(habits, entries, habit.id) : { habits: 0, records: 0 }),
    [moving, habits, entries, habit.id],
  );

  const canGoTopLevel = habit.parentId !== null;
  const longList = destinations.length + Number(canGoTopLevel) >= habitPickerThreshold;
  const location = moving ? habitLocation(habits, habit) : null;
  const chosen = destinations.find(item => item.habit.id === selection);
  const selected = selection === null && canGoTopLevel ? null : chosen?.habit.id;
  const hidesHabit = !!chosen && hidden.has(chosen.habit.id);
  const title = `${habit.emoji} ${habit.name}`.trim();
  const newPath = selected === null ? habit.name : chosen ? `${chosen.path} / ${habit.name}` : null;

  const close = () => {
    if (mutation.pending.current || mutation.needsRefresh) return;
    setPanel(null);
    setSelected(undefined);
  };

  const move = async () => {
    if (!repo || selected === undefined || mutation.pending.current || mutation.needsRefresh) return;
    const parentId = selected;
    const destination = selected === null ? t('topLevel') : (chosen?.habit.name ?? '');
    const publishUndo = async () => {
      try {
        await refresh();
      } catch {
        Alert.alert(t('habitSavedRefreshFailed'), t('undoRefreshHelp'), [{ text: t('retry'), onPress: publishUndo }]);
        return;
      }
      if (hidden.has(habit.id)) router.dismissTo('/(tabs)');
      showSuccess(t('moveUndone', { name: title }));
    };
    let restore: () => Promise<void>;
    const undo = async () => {
      try {
        await restore();
      } catch {
        Alert.alert(t('couldNotSave'), t('undoMoveFailed'));
        return;
      }
      await publishUndo();
    };
    try {
      await mutation.run(
        async () => {
          restore = await repo.move(habit.id, parentId, LAST_POSITION);
        },
        () => {
          setPanel(null);
          setSelected(undefined);

          if (hidesHabit) router.dismissTo('/(tabs)');
          showSuccess(t('habitMoved', { name: title, destination }), undo);
        },
      );
    } catch (error) {
      Alert.alert(t('couldNotSave'), error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <>
      <Pressable
        disabled={navigationPending}
        accessibilityRole="button"
        accessibilityLabel={t('habitActions', { name: habit.name })}
        accessibilityState={{ busy: editing, disabled: navigationPending, expanded: panel !== null }}
        onPress={event =>
          openPopover(event, next => {
            setAnchor(next);
            setPanel('actions');
          })
        }
        style={({ pressed }) => [s.trigger, { backgroundColor: pressed ? c.soft : 'transparent' }]}
      >
        {({ pressed }) =>
          editing ? (
            <ActivityIndicator size="small" color={c.accent} />
          ) : (
            <Ionicons name="ellipsis-horizontal" size={22} color={pressed ? c.text : c.muted} accessible={false} />
          )
        }
      </Pressable>
      {panel && (
        <AnchoredPopover
          bottomSheet={longList && !mutation.needsRefresh}
          visible
          onClose={close}
          anchor={anchor}
          c={c}
          maxWidth={moving ? 390 : 216}
          maxHeight={620}
        >
          {mutation.needsRefresh ? (
            <View style={{ gap: 12 }}>
              <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
                {t('habitSavedRefreshFailed')}
              </Text>
              <Text style={{ color: c.text }}>{t('moveRefreshHelp')}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={mutation.busy}
                accessibilityState={{ busy: mutation.busy, disabled: mutation.busy }}
                onPress={mutation.retry}
                style={{
                  backgroundColor: c.accent,
                  borderRadius: 14,
                  minHeight: 48,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: c.onAccent, fontSize: 16, fontWeight: '700' }}>{t('retry')}</Text>
              </TouchableOpacity>
            </View>
          ) : !moving ? (
            <View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`${t('edit')} ${habit.name}`}
                style={s.menuItem}
                onPress={() => {
                  close();
                  onEdit();
                }}
              >
                <Ionicons name="pencil-outline" size={19} color={c.text} accessible={false} />
                <Text style={[s.optionName, { color: c.text, flex: 1 }]}>{t('edit')}</Text>
              </TouchableOpacity>
              {canMoveHabit(habits, habit.id) && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={t('moveHabitAction')}
                  disabled={!!gaps?.length}
                  accessibilityState={{ disabled: !!gaps?.length, busy: !!gaps?.length }}
                  style={s.menuItem}
                  onPress={() => setPanel('move')}
                >
                  <Ionicons name="enter-outline" size={19} color={c.text} accessible={false} />
                  <Text style={[s.optionName, { color: c.text, flex: 1 }]}>
                    {gaps?.length ? t('loadingHistory') : t('moveHabitAction')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <HabitPicker
              mode="move"
              title={t('moveHabitTitle', { name: title })}
              ancestors={location?.ancestors}
              c={c}
              choices={destinations}
              hidden={hidden}
              canGoTopLevel={canGoTopLevel}
              onSelect={setSelected}
              selected={selected}
              busy={mutation.busy}
              onClose={close}
              onConfirm={move}
              preview={
                newPath && (
                  <View accessibilityLiveRegion="polite" style={[s.preview, { backgroundColor: c.card }]}>
                    <Text style={{ color: c.text, fontSize: 14, fontWeight: '600' }}>
                      {location?.path} → {newPath}
                    </Text>
                    <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>{formatMoveSummary(summary)}</Text>
                    {hidesHabit && (
                      <Text style={{ color: c.text, fontSize: 13, marginTop: 4 }}>{t('moveHiddenWarning')}</Text>
                    )}
                  </View>
                )
              }
            />
          )}
        </AnchoredPopover>
      )}
    </>
  );
}

const s = StyleSheet.create({
  trigger: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 12 },
  optionName: { fontSize: 16, fontWeight: '600' },
  preview: { padding: 12, borderRadius: 12, marginTop: 12 },
});
