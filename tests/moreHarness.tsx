import React from 'react';
import { act, create, ReactTestInstance, ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';
import More from '../app/(tabs)/settings';
import { light } from '../src/theme';
import { language, t } from '../src/i18n';

const mock = vi.hoisted(() => ({
  app: {} as Record<string, unknown>,
  alert: vi.fn(),
  dismiss: vi.fn(),
  copy: vi.fn(),
  pick: vi.fn(),
  read: vi.fn(),
  bytes: vi.fn(),
  close: vi.fn(),
  writeBytes: vi.fn(),
  write: vi.fn(),
  remove: vi.fn(),
  share: vi.fn(),
  link: vi.fn(),
  platform: { OS: 'ios' },
  bottom: 34,
}));
vi.mock('react-native', () => ({
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  TouchableOpacity: 'TouchableOpacity',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  ActivityIndicator: 'Spinner',
  Alert: { alert: mock.alert },
  Keyboard: { addListener: () => ({ remove: vi.fn() }), dismiss: mock.dismiss },
  Platform: mock.platform,
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: mock.bottom, left: 0, right: 0 }),
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('../src/features/AppProvider', () => ({ useApp: () => mock.app }));
vi.mock('expo-file-system', () => ({
  FileMode: { ReadOnly: 1, WriteOnly: 2 },
  File: class {
    create() {}
    open() {
      return { readBytes: mock.bytes, close: mock.close, writeBytes: mock.writeBytes };
    }
  },
}));
vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  readAsStringAsync: mock.read,
  writeAsStringAsync: mock.write,
  deleteAsync: mock.remove,
}));
vi.mock('expo-sharing', () => ({ shareAsync: mock.share }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: mock.pick }));
vi.mock('expo-clipboard', () => ({ setStringAsync: mock.copy }));
vi.mock('expo-router', () => ({ router: { push: vi.fn() }, useFocusEffect: () => undefined }));
vi.mock('expo-linking', () => ({ openURL: mock.link }));

const localizedLink = (url: string) =>
  language === 'es' ? url.replace('https://oisiu.github.io/legal/', 'https://oisiu.github.io/legal/es/') : url;
const data = {
  version: 1,
  exportedAt: '2026-01-01T00:00:00Z',
  habits: [
    { id: 'root', parentId: null, name: 'Read "books"', type: 'number' },
    { id: 'child', parentId: 'root', name: 'Pages', type: 'number' },
  ],
  entries: [{ id: 'entry', habitId: 'child', localDate: '2026-01-01', timezone: 'UTC', value: 0 }],
};
let renderer: ReactTestRenderer;
let repo: {
  export: ReturnType<typeof vi.fn>;
  stageBackup: ReturnType<typeof vi.fn>;
  exportBackup: ReturnType<typeof vi.fn>;
  import: ReturnType<typeof vi.fn>;
  deleteAllData: ReturnType<typeof vi.fn>;
};
const render = async () => {
  await act(async () => {
    renderer = create(<More />);
  });
  return renderer.root;
};
const action = (root: ReactTestInstance, key: Parameters<typeof t>[0]) =>
  root
    .findAll(node => (node.type as unknown) === 'TouchableOpacity')
    .find(node => node.findAll(child => (child.type as unknown) === 'Text' && child.props.children === t(key)).length)!;
const press = async (node: ReactTestInstance) => {
  await act(async () => {
    await node.props.onPress();
  });
};
const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};
const modal = (root: ReactTestInstance) => root.find(node => (node.type as unknown) === 'Modal');
beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mock.platform.OS = 'ios';
  mock.bottom = 34;
  repo = {
    export: vi.fn().mockResolvedValue(data),
    stageBackup: vi.fn().mockRejectedValue(new Error('Cannot read backup')),
    exportBackup: vi.fn(),
    import: vi.fn().mockResolvedValue(undefined),
    deleteAllData: vi.fn().mockResolvedValue(undefined),
  };
  mock.app = {
    repo,
    refresh: vi.fn(),
    habits: [],
    entries: [],
    palette: light,
    themeMode: 'system',
    setThemeMode: vi.fn(),
  };
  mock.pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///selected.json', size: 100 }] });
  mock.read.mockResolvedValue(JSON.stringify(data));
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
});
export { mock, localizedLink, data, repo, render, action, press, flush, modal };
