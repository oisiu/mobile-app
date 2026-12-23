import { addMonths, monthCalendarDays, monthKey } from '@/utils/dates';
import { useMemo, useRef, useState } from 'react';
import type { FlatList } from 'react-native';

type CalendarMonth = { month: string; days: (string | null)[] };

function buildMonths(first: string, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const month = addMonths(first, -index);
    return { month, days: monthCalendarDays(month) };
  });
}

export function useCalendarMonths(today: string, width: number) {
  const currentMonth = monthKey(today);
  const list = useRef<FlatList<CalendarMonth>>(null),
    visibleIndex = useRef(0);
  const dayHeight = Math.max(64, Math.min(82, ((width - 32) / 7) * 1.2));
  const [months, setMonths] = useState(() => buildMonths(currentMonth, 24));
  if (months[0].month !== currentMonth) setMonths(buildMonths(currentMonth, months.length));
  const layouts = useMemo(() => {
    let offset = 0;
    const result = [];
    for (const [index, { days }] of months.entries()) {
      const length = 76 + (days.length / 7) * dayHeight;
      result.push({ index, length, offset });
      offset += length;
    }
    return result;
  }, [months, dayHeight]);
  const moveMonth = (amount: number) => {
    const index = Math.max(0, Math.min(months.length - 1, visibleIndex.current - amount));
    list.current?.scrollToIndex({ index, animated: true });
  };
  const onScroll = (offset: number) => {
    visibleIndex.current = Math.max(
      0,
      layouts.findIndex(item => item.offset + item.length > offset),
    );
  };
  const loadEarlier = () => {
    const earlier = buildMonths(addMonths(currentMonth, -months.length), 12);
    setMonths(current => (current === months ? current.concat(earlier) : current));
  };
  const goToToday = () => list.current?.scrollToOffset({ offset: 0, animated: true });
  return { list, months, layouts, dayHeight, moveMonth, onScroll, loadEarlier, goToToday };
}
