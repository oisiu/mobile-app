import type { Entry, Habit } from '../src/domain/types';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';
import { HabitActionsMenu } from '../src/features/HabitActionsMenu';
import { t } from '../src/i18n';
import { light } from '../src/theme';

const mocks = vi.hoisted(() => ({
  habits: [] as Habit[],
  entries: [] as Entry[],
  dismissTo: vi.fn(),
  move: vi.fn(),
  refresh: vi.fn(),
  showSuccess: vi.fn(),
  alert: vi.fn(),
}));
vi.mock('expo-router', () => ({ router: { dismissTo: mocks.dismissTo } }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('react-native', () => ({
  Alert: { alert: mocks.alert },
  Keyboard: { dismiss: vi.fn() },
  Platform: { OS: 'android' },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (styles: unknown) => styles },
  Text: 'Text',
  TextInput: 'TextInput',
  TouchableOpacity: 'Button',
  View: 'View',
}));
vi.mock('../src/theme/Typography', () => ({ Text: 'Text', TextInput: 'TextInput' }));
vi.mock('../src/features/AnchoredPopover', () => ({
  openPopover: (_event: unknown, onOpen: (anchor: null) => void) => onOpen(null),
  AnchoredPopover: ({
    children,
    onClose,
    bottomSheet,
  }: {
    children: React.ReactNode;
    onClose: () => void;
    bottomSheet: boolean;
  }) => React.createElement('Popover', { onClose, bottomSheet }, children),
}));
vi.mock('../src/features/AppProvider', () => ({
  useApp: () => ({
    habits: mocks.habits,
    entries: mocks.entries,
    repo: { move: mocks.move },
    refresh: mocks.refresh,
    showSuccess: mocks.showSuccess,
    palette: light,
  }),
}));

const now = '2026-01-01T00:00:00.000Z';
const habit = (id: string, parentId: string | null = null, extra: Partial<Habit> = {}): Habit => ({
  id,
  parentId,
  name: id,
  emoji: '',
  type: 'boolean',
  sortOrder: 0,
  isGeneral: false,
  archivedAt: null,
  createdAt: now,
  updatedAt: now,
  ...extra,
});
const entry = (id: string, habitId: string): Entry => ({
  id,
  habitId,
  value: 1,
  localDate: '2026-01-01',
  occurredAt: now,
  timezone: 'UTC',
  createdAt: now,
  updatedAt: now,
});

let renderer: ReactTestRenderer;
const find = (id: string) => mocks.habits.find(item => item.id === id)!;
const render = async (id: string) => {
  await act(async () => {
    renderer = create(<HabitActionsMenu habit={find(id)} editing={false} navigationPending={false} onEdit={vi.fn()} />);
  });
};
const trigger = () => renderer.root.findByType('Pressable' as React.ElementType);
const showMenu = () => act(async () => trigger().props.onPress());
const open = async () => {
  await showMenu();
  await act(async () => button(t('moveHabitAction')).props.onPress());
};
const isOpen = () => renderer.root.findAllByType('Popover' as React.ElementType).length === 1;
const options = () =>
  renderer.root.findAll(node => (node.type as unknown) === 'Button' && node.props.accessibilityRole === 'radio');
const option = (label: string) => options().find(node => node.props.accessibilityLabel === label)!;
const button = (label: string) =>
  renderer.root
    .findAll(node => (node.type as unknown) === 'Button' && node.props.accessibilityRole === 'button')
    .find(
      node =>
        node.props.accessibilityLabel === label ||
        node.findAll(child => (child.type as unknown) === 'Text').some(child => child.props.children === label),
    )!;
const texts = () =>
  renderer.root.findAllByType('Text' as React.ElementType).map(node => [node.props.children].flat().join(''));

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.clearAllMocks();
  mocks.move.mockResolvedValue(undefined);
  mocks.refresh.mockResolvedValue(undefined);
  mocks.habits = [
    habit('Sport', null, { sortOrder: 0 }),
    habit('Sport general', 'Sport', { isGeneral: true, sortOrder: -1 }),
    habit('Gym', 'Sport'),
    habit('Legs', 'Gym'),
    habit('Health', null, { sortOrder: 1 }),
    habit('Reading', null, { type: 'number', sortOrder: 2 }),
    habit('Old', null, { archivedAt: now, sortOrder: 3 }),
  ];
  mocks.entries = [entry('a', 'Gym'), entry('b', 'Legs'), entry('c', 'Health')];
});
afterEach(async () => {
  await act(async () => renderer.unmount());
});
export { mocks, habit, find, renderer, render, button, trigger, showMenu, open, isOpen, options, option, texts };
