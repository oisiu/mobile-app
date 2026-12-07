import { HabitEditorRoute } from '@/features/habitEditor/HabitEditorRoute';
import { useLocalSearchParams } from 'expo-router';

export default function EditHabitRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HabitEditorRoute id={id} />;
}
