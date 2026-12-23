import { router } from 'expo-router';
import { habitRoutePath } from './habitRoutes';

// Ignore rows passing through the viewport during a fast fling.
export const habitListPrefetch = {
  viewabilityConfig: { minimumViewTime: 180, itemVisiblePercentThreshold: 40 },
  onViewableItemsChanged: ({ changed }: { changed: { isViewable: boolean; item: { habit: { id: string } } }[] }) => {
    for (const { item, isViewable } of changed)
      if (isViewable) router.prefetch(habitRoutePath('insight', item.habit.id) as never);
  },
};
