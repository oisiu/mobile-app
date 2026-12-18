import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { CategoryDragHandle } from '../src/features/home/CategoryDragHandle';
import { t } from '../src/i18n';

vi.mock('react-native', () => ({
  View: 'View',
}));
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: 'GestureDetector',
  usePanGesture: (config: unknown) => config,
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
});
it('tracks a drag, commits on release, and cancels interrupted gestures', async () => {
  const onStart = vi.fn(),
    onMove = vi.fn(),
    onEnd = vi.fn(),
    onCancel = vi.fn();
  await act(async () => {
    renderer = create(
      <CategoryDragHandle
        name="Reading"
        color="#000"
        disabled={false}
        onStart={onStart}
        onMove={onMove}
        onEnd={onEnd}
        onCancel={onCancel}
        onStep={vi.fn()}
      />,
    );
  });
  const { gesture } = renderer.root.findByType('GestureDetector' as React.ElementType).props;
  expect(gesture.enabled).toBe(true);
  gesture.onActivate();
  gesture.onUpdate({ translationY: 120 });
  gesture.onDeactivate({ canceled: false });
  expect(onStart).toHaveBeenCalledOnce();
  expect(onMove).toHaveBeenCalledWith(120);
  expect(onEnd).toHaveBeenCalledOnce();
  gesture.onDeactivate({ canceled: true });
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onEnd).toHaveBeenCalledOnce();
});
it('offers accessible movement in both directions and blocks gestures while saving', async () => {
  const onStep = vi.fn(),
    props = {
      name: 'Reading',
      color: '#000',
      onStart: vi.fn(),
      onMove: vi.fn(),
      onEnd: vi.fn(),
      onCancel: vi.fn(),
      onStep,
    };
  await act(async () => {
    renderer = create(<CategoryDragHandle {...props} disabled={false} />);
  });
  let handle = renderer.root.findAllByType('View' as React.ElementType)[0];
  expect(handle.props.accessibilityHint).toBe(t('dragCategoryHint'));
  handle.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
  handle.props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } });
  expect(onStep.mock.calls).toEqual([[1], [-1]]);
  await act(async () => renderer.update(<CategoryDragHandle {...props} disabled />));
  handle = renderer.root.findAllByType('View' as React.ElementType)[0];
  expect(renderer.root.findByType('GestureDetector' as React.ElementType).props.gesture.enabled).toBe(false);
  handle.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
  expect(onStep).toHaveBeenCalledTimes(2);
});
