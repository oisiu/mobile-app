import type { MoveDestination } from '@/domain/moveDestinations';
import { t } from '@/i18n';
import { Text, TextInput } from '@/theme/Typography';
import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Keyboard, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import type { Palette } from './habitEditor/editorTypes';

export const habitPickerThreshold = 7;

type Props = {
  c: Palette;
  title: string;
  ancestors?: string;
  choices: MoveDestination[];
  hidden: Set<string>;
  onClose: () => void;
} & (
  | { mode: 'add'; onAdd: (choice: MoveDestination) => void }
  | {
      mode: 'move';
      selected: string | null | undefined;
      canGoTopLevel: boolean;
      onSelect: (id: string | null | undefined) => void;
      busy: boolean;
      onConfirm: () => void;
      preview: ReactNode;
    }
);

export function HabitPicker(props: Props) {
  const { c, title, ancestors, choices, hidden, onClose } = props;
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  const matches = choices.filter(item => item.path.toLocaleLowerCase().includes(needle));
  const moving = props.mode === 'move';
  const top = moving && props.canGoTopLevel;
  const count = choices.length + Number(!!top);
  const longList = count >= habitPickerThreshold;
  const busy = moving && props.busy;

  const row = (id: string | null, label: string, path: string, trail: string, onPress: () => void) => {
    const selected = moving && props.selected === id;
    const display = (name: string) => (id !== null && hidden.has(id) ? t('hiddenHabitLabel', { name }) : name);
    return (
      <TouchableOpacity
        key={id === null ? 'top' : 'habit-' + id}
        accessibilityRole={moving ? 'radio' : 'button'}
        accessibilityLabel={display(path)}
        accessibilityState={moving ? { selected, disabled: busy } : undefined}
        disabled={busy}
        onPress={onPress}
        style={[s.row, { backgroundColor: selected ? c.soft : c.card, borderColor: selected ? c.accent : c.line }]}
      >
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontWeight: '600', fontSize: 16, color: c.text }}>{display(label)}</Text>
          {!!trail && <Text style={{ color: c.muted, fontSize: 13 }}>{trail}</Text>}
        </View>
        <Ionicons
          name={moving ? (selected ? 'radio-button-on' : 'radio-button-off') : 'add'}
          size={20}
          color={moving && !selected ? c.muted : c.accent}
          accessible={false}
        />
      </TouchableOpacity>
    );
  };
  return (
    <View style={longList ? { flex: 1 } : { flexShrink: 1 }}>
      {!!ancestors && <Text style={{ color: c.muted, fontSize: 13, marginBottom: 4 }}>{ancestors}</Text>}
      <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', marginBottom: 12, color: c.text }}>
        {title}
      </Text>
      {longList && (
        <TextInput
          accessibilityLabel={t('searchHabits')}
          placeholder={t('searchHabits')}
          placeholderTextColor={c.muted}
          value={query}
          editable={!busy}
          onChangeText={setQuery}
          onFocus={() => {
            if (moving) props.onSelect(undefined);
          }}
          autoCorrect={false}
          style={[s.search, { backgroundColor: c.soft, color: c.text }]}
        />
      )}
      <ScrollView
        accessibilityRole={moving ? 'radiogroup' : undefined}
        accessibilityLabel={title}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
      >
        {!moving && choices.length > 0 && !needle && (
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>{t('attachmentHint')}</Text>
        )}
        {moving && top && !needle && row(null, t('topLevel'), t('topLevel'), '', () => props.onSelect(null))}
        {matches.map(choice => {
          const { habit, path } = choice;
          return row(habit.id, `${habit.emoji} ${habit.name}`.trim(), path, choice.ancestors, () => {
            Keyboard.dismiss();
            if (moving) props.onSelect(habit.id);
            else props.onAdd(choice);
          });
        })}
        {(!count || (!!needle && !matches.length)) && (
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 21 }}>
            {t(count ? 'noMatchingHabits' : moving ? 'noMoveDestinations' : 'noAttachments')}
          </Text>
        )}
      </ScrollView>
      {moving && props.preview}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={onClose}
          style={[s.action, { borderWidth: 1, borderColor: c.line }]}
        >
          <Text style={{ color: c.text, fontSize: 16 }}>{t('cancel')}</Text>
        </TouchableOpacity>
        {moving && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('moveConfirm')}
            accessibilityState={{ disabled: props.selected === undefined || busy, busy }}
            disabled={props.selected === undefined || busy}
            onPress={props.onConfirm}
            style={[s.action, { backgroundColor: c.accent, opacity: props.selected !== undefined && !busy ? 1 : 0.45 }]}
          >
            <Text style={{ color: c.onAccent, fontSize: 16, fontWeight: '700' }}>{t('moveConfirm')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  search: { minHeight: 46, borderRadius: 12, paddingHorizontal: 14, marginBottom: 10, fontSize: 16 },
  action: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
