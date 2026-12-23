import { type HabitTypeChange, validHistoryValue } from '@/domain/habitTypeChange';
import { entryIndex } from '@/domain/entryIndex';
import { descendants } from '@/domain/tree';
import type { HabitType } from '@/domain/types';
import { type CalendarDraft, calendarInputValue } from '@/features/insights/calendarEntry';
import { language, t } from '@/i18n';
import { Alert } from 'react-native';
import type { ExistingEditorProps } from './editorTypes';

type Options = Pick<ExistingEditorProps, 'root' | 'habits' | 'entries'> & {
  repo: NonNullable<ExistingEditorProps['repo']>;
  type: HabitType;
  name: string;
  historyDraft: CalendarDraft;
  hasHistory: boolean;
};
export async function confirmTypeChange({
  root,
  habits,
  entries,
  repo,
  type,
  name,
  historyDraft,
  hasHistory,
}: Options): Promise<HabitTypeChange | undefined> {
  const measureType = root.type === 'boolean' ? type : 'duration',
    value = type === 'boolean' ? undefined : calendarInputValue({ ...root, type: measureType }, historyDraft);
  if (hasHistory && type !== 'boolean' && !validHistoryValue(measureType, value, root.type === 'boolean')) {
    Alert.alert(t(root.type === 'boolean' ? 'invalidHistoryValue' : 'invalidUnitDuration'));
    return undefined;
  }
  const branch = [root, ...descendants(habits, root.id)],
    ids = new Set(branch.map(h => h.id));
  // Capture full metadata for this branch before confirmation. The transaction
  // checks that same snapshot again, including changes made while reviewing.
  const expectedEntries = await repo.branchEntries(root.id);
  const { records } = entryIndex(entries);
  let count = 0;
  for (const id of ids) count += records.get(id)?.size ?? 0;
  if (
    count !== expectedEntries.length ||
    expectedEntries.some(e => !ids.has(e.habitId) || records.get(e.habitId)?.get(e.localDate)?.value !== e.value)
  )
    throw new Error('TYPE_CHANGE_STALE');
  const conversion: HabitTypeChange = {
    from: root.type,
    to: type,
    expectedHabitIds: [...ids],
    expectedEntries,
    ...(root.type === 'boolean'
      ? { trueValue: value ?? undefined }
      : type !== 'boolean'
        ? { unitDurationSeconds: value ?? undefined }
        : {}),
  };
  const formattedValue = new Intl.NumberFormat(language, {
    maximumSignificantDigits: 21,
    useGrouping: false,
  }).format(Number(historyDraft.value));
  const valueLabel =
    measureType === 'duration'
      ? formattedValue + ' ' + t(historyDraft.unit).toLocaleLowerCase(language)
      : formattedValue;
  const message = t(
    !hasHistory
      ? 'confirmEmptyHistory'
      : type === 'boolean'
        ? 'confirmBooleanConversion'
        : root.type === 'boolean'
          ? 'confirmBooleanHistory'
          : 'confirmNumericHistory',
    {
      name,
      habits: branch.filter(h => !h.isGeneral).length,
      records: conversion.expectedEntries.length,
      type: t(type),
      value: valueLabel,
    },
  );
  const confirmed = await new Promise<boolean>(resolve =>
    Alert.alert(
      t('confirmHabitTypeChange'),
      message,
      [
        { text: t('cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: t('convertAndSave'), style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
  return confirmed ? conversion : undefined;
}
