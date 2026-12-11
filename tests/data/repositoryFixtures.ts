import { vi } from 'vitest';
import type { HabitRepository } from '../../src/data/repository';
import { openTestRepository } from '../support/testDatabase';
import { Entry, ExportData, Habit } from '../../src/domain/types';

vi.mock('expo-sqlite', () => ({}));

export const now = '2025-01-01T00:00:00.000Z',
  date = '2025-01-01';

export const h = (id: string, parentId: string | null = null, sortOrder = 0, isGeneral = false): Habit => ({
  id,
  parentId,
  sortOrder,
  isGeneral,
  name: id,
  emoji: '•',
  type: 'number',
  archivedAt: null,
  createdAt: now,
  updatedAt: now,
});

export const e = (id: string, habitId: string, value = 5): Entry => ({
  id,
  habitId,
  value,
  localDate: date,
  occurredAt: now,
  timezone: 'UTC',
  createdAt: now,
  updatedAt: now,
});

export const doc = (habits: Habit[], entries: Entry[] = []): ExportData => ({
  version: 1,
  exportedAt: now,
  habits,
  entries,
});

export const setup = openTestRepository;

type HabitPatch = Partial<Pick<Habit, 'name' | 'emoji' | 'color' | 'calendarThreshold'>>;

/** Changes one habit's fields the way the editor does: through a hierarchy save of its root. */
export async function updateHabit(repo: HabitRepository, id: string, patch: HabitPatch) {
  const habits = await repo.habits();
  const saved = habits.find(item => item.id === id)!;
  let root = saved;
  while (root.parentId) root = habits.find(item => item.id === root.parentId)!;
  await repo.editTree(root.id, [{ id, name: saved.name, emoji: saved.emoji, ...patch }], [], []);
}
