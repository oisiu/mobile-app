import type { HabitColor } from './habitAppearance';
export type HabitType = 'boolean' | 'number' | 'duration';
export interface Habit {
  id: string;
  parentId: string | null;
  name: string;
  emoji: string;
  color?: HabitColor | null;
  calendarThreshold?: number | null;
  hideFromOverview?: boolean;
  isHidden?: boolean;
  type: HabitType;
  sortOrder: number;
  isGeneral: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface ActivityEntry {
  habitId: string;
  value: number;
  localDate: string;
}
export interface Entry extends ActivityEntry {
  id: string;
  occurredAt: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
}
export interface HabitNode extends Habit {
  children: HabitNode[];
}
export interface CreateHabitInput {
  name: string;
  emoji: string;
  color?: HabitColor | null;
  calendarThreshold?: number | null;
  hideFromOverview?: boolean;
  isHidden?: boolean;
  type: HabitType;
  parentId: string | null;
}
export interface EntryInput {
  habitId: string;
  value: number;
  localDate: string;
  occurredAt?: string;
  timezone?: string;
}
export interface ExportData {
  version: 1;
  exportedAt: string;
  habits: Habit[];
  entries: Entry[];
}
