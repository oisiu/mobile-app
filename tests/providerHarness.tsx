import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';
import { ActivityEntry, Entry, Habit } from '../src/domain/types';
import { AppProvider, useApp } from '../src/features/AppProvider';

const mocks = vi.hoisted(() => ({
  saveEntry: vi.fn(),
  clearEntry: vi.fn(),
  editBranchDay: vi.fn(),
  habits: vi.fn(),
  entries: vi.fn(),
  lastEntryThrough: vi.fn(),
  open: vi.fn(),
  migrate: vi.fn(),
  close: vi.fn(),
  storage: vi.fn(),
  storeTheme: vi.fn(),
  alert: vi.fn(),
}));
vi.mock('react-native', () => ({
  Alert: { alert: mocks.alert },
  StyleSheet: { create: (value: unknown) => value },
  Text: 'Text',
  TouchableOpacity: 'Button',
  View: 'View',
  useColorScheme: () => 'light',
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('expo-sqlite', () => ({ openDatabaseAsync: mocks.open }));
vi.mock('expo-sqlite/kv-store', () => ({ default: { getItem: mocks.storage, setItem: mocks.storeTheme } }));
vi.mock('../src/data/migrations', () => ({ migrate: mocks.migrate }));
vi.mock('../src/data/repository', () => ({
  HabitRepository: class {
    saveEntry = mocks.saveEntry;
    clearEntry = mocks.clearEntry;
    editBranchDay = mocks.editBranchDay;
    habits = mocks.habits;
    activity = mocks.entries;
    lastEntryThrough = mocks.lastEntryThrough;
  },
}));

let renderer: ReactTestRenderer, current: ReturnType<typeof useApp>;
let snapshots: { habits: Habit[]; entries: ActivityEntry[] }[];
function Consumer() {
  const value = useApp();
  React.useEffect(() => {
    current = value;
    snapshots.push({ habits: value.habits, entries: value.entries });
  }, [value]);
  return null;
}
const deferred = <T,>() => {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  snapshots = [];
  mocks.storeTheme.mockReset().mockResolvedValue(undefined);
  mocks.alert.mockClear();
  mocks.open.mockReset().mockResolvedValue({ closeAsync: mocks.close });
  mocks.close.mockReset().mockResolvedValue(undefined);
  mocks.migrate.mockReset().mockResolvedValue(undefined);
  mocks.storage.mockReset().mockResolvedValue(null);
  mocks.habits.mockReset().mockResolvedValue([]);
  mocks.lastEntryThrough.mockReset().mockResolvedValue(null);
  mocks.entries.mockReset().mockResolvedValue([]);
  mocks.saveEntry.mockReset().mockResolvedValue(undefined);
  mocks.clearEntry.mockReset().mockResolvedValue(undefined);
  mocks.editBranchDay.mockReset().mockResolvedValue(undefined);
  await act(async () => {
    mount();
  });
});
afterEach(async () => {
  await act(async () => renderer.unmount());
});
function mount() {
  renderer = create(
    <AppProvider>
      <Consumer />
    </AppProvider>,
  );
}

export { mocks, current, snapshots, renderer, Consumer, deferred, mount };

export const entryHabit: Habit = {
  id: 'root',
  parentId: null,
  name: 'Root',
  emoji: '🌱',
  type: 'number',
  sortOrder: 0,
  isGeneral: false,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
};
export const record: Entry = {
  id: 'record',
  habitId: 'root',
  value: 2,
  localDate: '2026-10-15',
  occurredAt: '2026-10-15T12:00:00Z',
  timezone: 'UTC',
  createdAt: 'created',
  updatedAt: 'updated',
};
