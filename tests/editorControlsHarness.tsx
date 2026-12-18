import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ dismissTo: vi.fn() }));
vi.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  TextInput: 'Input',
  TouchableOpacity: 'Button',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
vi.mock('expo-router', () => ({ router: { dismissTo: mocks.dismissTo } }));
let renderer: ReactTestRenderer;
async function render(element: React.ReactElement) {
  await act(async () => {
    renderer = create(element);
  });
  return renderer.root;
}
const button = (label: string) =>
  renderer.root.find(node => (node.type as unknown) === 'Button' && node.props.accessibilityLabel === label);
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.clearAllMocks();
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
});
export { mocks, renderer, render, button };
