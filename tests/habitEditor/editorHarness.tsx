import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';
import EditHabitRoute from '../../app/habit/[id]';
import NewHabitRoute from '../../app/habit';
import { light } from '../../src/theme';
import { Habit } from '../../src/domain/types';

const mocks = vi.hoisted(() => ({
  id: undefined as string | undefined,
  habits: [] as Habit[],
  entries: [] as import('../../src/domain/types').Entry[],
  branchEntries: vi.fn(),
  archive: vi.fn(),
  remove: vi.fn(),
  deletionImpact: vi.fn(),
  create: vi.fn(),
  createTree: vi.fn(),
  editTree: vi.fn(),
  refresh: vi.fn(),
  disablePrevention: vi.fn(),
  removePrevented: null as null | ((event: { repeat: () => void }) => void),
  back: vi.fn(),
  dismissTo: vi.fn(),
  guard: vi.fn(),
  alert: vi.fn(),
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));

vi.mock('react-native', () => ({
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
  Keyboard: { addListener: () => ({ remove: vi.fn() }), dismiss: vi.fn() },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Pressable: 'Pressable',
  Platform: { OS: 'ios' },
  Modal: 'Modal',
  ActivityIndicator: 'Spinner',
  ScrollView: 'ScrollView',
  Text: 'Text',
  TextInput: 'TextInput',
  TouchableOpacity: 'Button',
  View: 'View',
  Alert: { alert: mocks.alert },
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
}));

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mocks.id }),
  router: { back: mocks.back, dismissTo: mocks.dismissTo },
  usePreventRemove: (prevent: boolean, handler: typeof mocks.removePrevented) => {
    mocks.guard(prevent);
    mocks.removePrevented = prevent ? handler : null;
    return mocks.disablePrevention;
  },
}));

vi.mock('../../src/features/AppProvider', () => ({
  useApp: () => ({
    ready: true,
    habits: mocks.habits,
    entries: mocks.entries.map(({ habitId, value, localDate }) => ({ habitId, value, localDate })),
    repo: {
      branchEntries: mocks.branchEntries,
      archive: mocks.archive,
      remove: mocks.remove,
      deletionImpact: mocks.deletionImpact,
      create: mocks.create,
      createTree: mocks.createTree,
      editTree: mocks.editTree,
    },
    refresh: mocks.refresh,
    showSuccess: vi.fn(),
    palette: light,
  }),
}));

export let renderer: ReactTestRenderer;

export function HabitEditor() {
  return mocks.id === undefined ? <NewHabitRoute /> : <EditHabitRoute />;
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.id = undefined;
  mocks.habits = [];
  mocks.entries = [];
  mocks.branchEntries.mockImplementation(async () => mocks.entries);
  vi.clearAllMocks();
  mocks.create.mockResolvedValue('new');
  mocks.createTree.mockResolvedValue('new');
  mocks.editTree.mockResolvedValue(undefined);
  mocks.refresh.mockResolvedValue(undefined);
  mocks.archive.mockResolvedValue(undefined);
  mocks.remove.mockResolvedValue(undefined);
  mocks.deletionImpact.mockResolvedValue({ habits: 1, entries: 0 });
});

afterEach(async () => {
  await act(async () => renderer.unmount());
});

export const colorButton = () =>
  renderer.root.findAll(
    node => (node.type as unknown) === 'Button' && typeof node.props.accessibilityState?.expanded === 'boolean',
  )[0];

export const input = (index: number) => renderer.root.findAll(node => (node.type as unknown) === 'TextInput')[index];

export const button = (text: string) =>
  renderer.root
    .findAll(node => (node.type as unknown) === 'Button')
    .find(
      node =>
        node.props.accessibilityLabel === text ||
        node.findAll(child => (child.type as unknown) === 'Text').some(child => child.props.children === text),
    )!;

export const category = (id: string, type: Habit['type'] = 'boolean', parentId: string | null = null): Habit => ({
  id,
  name: id,
  emoji: '✨',
  type,
  parentId,
  isGeneral: false,
  sortOrder: 0,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
});

export const labeledInput = (label: string) =>
  renderer.root.find(node => (node.type as unknown) === 'TextInput' && node.props.accessibilityLabel === label);

export function mount(element: React.ReactElement) {
  renderer = create(element);
}

export { mocks };
