import { todayLocal } from '@/domain/entries';
import { addDays, addMonths } from '@/utils/dates';

export function buildCalendarTimeline(firstMonth: string, today: string, throughMonth = false) {
  const monthStart = `${firstMonth}-01`,
    start = addDays(monthStart, -((new Date(`${monthStart}T12:00:00`).getDay() + 6) % 7));
  const monthEnd = addDays(`${addMonths(today.slice(0, 7), 1)}-01`, -1);
  const last = throughMonth ? monthEnd : today;
  const weekday = (new Date(`${last}T12:00:00`).getDay() + 6) % 7,
    end = addDays(last, 6 - weekday);
  const dates: string[] = [];
  const cursor = new Date(`${start}T12:00:00`),
    limit = new Date(`${end}T12:00:00`);
  while (cursor <= limit) {
    dates.push(todayLocal(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  const weeks = Array.from({ length: dates.length / 7 }, (_, week) => dates.slice(week * 7, week * 7 + 7));
  return { start, monthEnd, dates, weeks };
}

export function initialCalendarWeek(dates: string[], date: string) {
  return Math.max(0, Math.floor(dates.indexOf(date) / 7) - 3);
}
