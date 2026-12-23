import type { Entry, Habit } from '../src/domain/types';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';
import { light } from '../src/theme';

const mocks = vi.hoisted(() => ({ app: {} as Record<string, unknown>, alert: vi.fn(), scrollToEnd: vi.fn() }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: vi.fn() }) },
  View: 'View',
  Text: 'Text',
  TouchableOpacity: 'Button',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  FlatList: ({ data, renderItem }: { data: number[]; renderItem: (info: { item: number }) => React.ReactNode }) =>
    React.createElement('List', { data }, ...data.slice(0, 8).map(item => renderItem({ item }))),
  Modal: 'Modal',
  Alert: { alert: mocks.alert },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('../src/features/AppProvider', () => ({ useApp: () => mocks.app }));
vi.mock('../src/features/SelectionPopover', () => ({
  SelectionPopover: ({ children, ...props }: { children: React.ReactNode }) =>
    React.createElement('Popover', props, children),
}));
vi.mock('../src/features/insights/CalendarWeekTimeline', () => ({ CalendarTimeline: 'Timeline' }));
vi.mock('../src/features/insights/CalendarEntryModal', () => ({ CalendarEntryModal: 'Editor' }));
vi.mock('../src/domain/entries', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/domain/entries')>();
  return { ...actual, todayLocal: (date?: Date) => (date ? actual.todayLocal(date) : '2026-09-08') };
});

const root: Habit = {
  id: 'root',
  name: 'Root',
  parentId: null,
  type: 'number',
  emoji: '📖',
  sortOrder: 0,
  isGeneral: false,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
};
const child = { ...root, id: 'child', name: 'Child', parentId: 'root' };
const record = (habitId: string, value: number, localDate = '2026-09-08'): Entry => ({
  id: habitId + localDate,
  habitId,
  value,
  localDate,
  occurredAt: '',
  timezone: 'UTC',
  createdAt: '',
  updatedAt: '',
});
let renderer: ReactTestRenderer;
async function render(element: React.ReactElement, measured = false) {
  await act(async () => {
    renderer = create(element, {
      createNodeMock: node =>
        node.type === 'Button' && measured
          ? {
              measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) =>
                callback(11, 22, 100, 40),
            }
          : node.type === 'ScrollView'
            ? { scrollToEnd: mocks.scrollToEnd }
            : null,
    });
  });
  return renderer.root;
}
const native = (type: string) => renderer.root.findByType(type as React.ElementType);
const button = (label: string) =>
  renderer.root.find(node => (node.type as unknown) === 'Button' && node.props.accessibilityLabel === label);
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.app = { habits: [root], entries: [], palette: light, changeEntry: vi.fn().mockResolvedValue(undefined) };
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.clearAllMocks();
});
export { mocks, root, child, record, renderer, render, native, button };
