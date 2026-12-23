import React from 'react';

import { act, create, ReactTestRenderer, ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light } from '../../src/theme';

const state = vi.hoisted(() => ({
  keyboardListeners: {} as Record<string, (event: { endCoordinates: { screenY: number } }) => void>,
  app: {} as Record<string, unknown>,
  chartReady: true,
  detailId: 'habit',
  revealHidden: undefined as string | undefined,
  revealedRoot: undefined as string | undefined,
  blur: null as null | (() => void),
  alert: vi.fn(),
  path: '/',
  pending: null as string | null,
  push: vi.fn(),
  back: vi.fn(),
  today: '2026-09-08',
  navigate: vi.fn(),
  dismissTo: vi.fn(),
}));

vi.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: 'GestureRoot',
  GestureDetector: 'GestureDetector',
  usePanGesture: (config: unknown) => config,
}));

vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'Light' },
}));

vi.mock('../../src/features/home/CategoryDragHandle', () => ({ CategoryDragHandle: 'DragHandle' }));

vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  TouchableOpacity: 'TouchableOpacity',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  TextInput: 'TextInput',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  ActivityIndicator: 'ActivityIndicator',
  Keyboard: {
    addListener: (name: string, callback: (event: { endCoordinates: { screenY: number } }) => void) => {
      state.keyboardListeners[name] = callback;
      return { remove: vi.fn() };
    },
    dismiss: vi.fn(),
  },
  BackHandler: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Platform: { OS: 'ios' },
  Alert: { alert: state.alert },
  AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: () => ({ remove: vi.fn() }) },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 0.5 },
  Animated: {
    View: 'AnimatedView',
    ScrollView: 'ScrollView',
    multiply: () => 0,
    event: (_mapping: unknown, config: { listener?: (event: unknown) => void }) => config.listener ?? vi.fn(),
    Value: class {
      setValue() {}
      stopAnimation() {}
      interpolate() {
        return 1;
      }
      addListener() {
        return 'listener';
      }
      removeListener() {}
    },
    timing: () => ({ start() {} }),
  },
  FlatList: ({
    data,
    renderItem,
    initialScrollIndex = 0,
    ...props
  }: {
    data: unknown[];
    renderItem: (item: unknown) => React.ReactNode;
    initialScrollIndex?: number;
    ListHeaderComponent?: React.ReactNode;
    ListFooterComponent?: React.ReactNode;
  }) =>
    React.createElement(
      'List',
      props,
      props.ListHeaderComponent,
      data
        .slice(Math.max(0, initialScrollIndex - 2), initialScrollIndex + 8)
        .map((item, index) => <React.Fragment key={index}>{renderItem({ item, index })}</React.Fragment>),
      props.ListFooterComponent,
    ),
}));

vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Circle: 'Circle',
  Line: 'Line',
  Polyline: 'Polyline',
  Text: 'SvgText',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  Path: 'Path',
}));

vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => () => void) =>
    React.useEffect(() => {
      const cleanup = effect();
      state.blur = cleanup;
      return cleanup;
    }, [effect]),
  useLocalSearchParams: () => ({
    id: state.detailId,
    revealHidden: state.revealHidden,
    revealedRoot: state.revealedRoot,
  }),
  usePathname: () => state.path,
  router: { push: state.push, back: state.back, navigate: state.navigate, dismissTo: state.dismissTo },
}));

vi.mock('../../src/features/AppProvider', () => ({ useApp: () => state.app, SuccessToast: 'SuccessToast' }));

vi.mock('../../src/features/insights/useChartEntrance', () => ({ useChartEntrance: () => state.chartReady }));

vi.mock('../../src/features/useResponsiveNavigation', () => ({
  usePrefetchRoutes: () => {},
  useResponsiveNavigation: () => ({ pending: state.pending, push: state.push }),
}));

vi.mock('../../src/domain/entries', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/domain/entries')>();
  return { ...actual, todayLocal: (date?: Date) => (date ? actual.todayLocal(date) : state.today) };
});

vi.mock('../../src/domain/habitStrength', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/domain/habitStrength')>();
  return {
    ...actual,
    createStrengthReader: vi.fn(actual.createStrengthReader),
    strengthSummary: vi.fn(actual.strengthSummary),
  };
});

vi.mock('../../src/domain/aggregation', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/domain/aggregation')>();
  return { ...actual, aggregate: vi.fn(actual.aggregate) };
});

vi.mock('../../src/domain/insightsOverview', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/domain/insightsOverview')>();
  return { ...actual, buildRootActivitySeries: vi.fn(actual.buildRootActivitySeries) };
});

vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  deleteAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('expo-sharing', () => ({}));

vi.mock('expo-document-picker', () => ({}));

vi.mock('expo-clipboard', () => ({}));

vi.mock('expo-linking', () => ({}));

export const habit: Habit = {
  id: 'habit',
  name: 'Reading',
  emoji: '📖',
  type: 'boolean',
  parentId: null,
  isGeneral: false,
  sortOrder: 0,
  archivedAt: null,
  createdAt: '2026-09-01',
  updatedAt: '2026-09-01',
};

export let renderer: ReactTestRenderer;

export const render = async (element: React.ReactElement) => {
  await act(async () => {
    mount(element);
  });
  return renderer.root;
};

export const press = async (node: ReactTestInstance) => {
  await act(async () => {
    node.props.onPress();
  });
};

export const button = (root: ReactTestInstance, label: string) =>
  root.findAll(
    node => typeof node.type === ('string' as React.ElementType) && node.props.accessibilityLabel === label,
  )[0];

beforeEach(() => {
  vi.clearAllMocks();
  state.chartReady = true;
  state.detailId = 'habit';
  state.today = '2026-09-08';
  state.pending = null;
  state.revealHidden = undefined;
  state.revealedRoot = undefined;
  state.path = '/';
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('requestIdleCallback', (callback: () => void) => setTimeout(callback, 0));
  vi.stubGlobal('cancelIdleCallback', clearTimeout);
  state.app = { habits: [habit], entries: [], palette: light, changeEntry: vi.fn().mockResolvedValue(undefined) };
});

afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

export function mount(...args: Parameters<typeof create>) {
  renderer = create(...args);
}

export { state };

export const day = (modal: ReactTestInstance, date = '2026-09-08') =>
  modal.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel?.startsWith(`Reading, ${date}:`),
  )[0];
