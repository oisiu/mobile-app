import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, expect, it, vi } from 'vitest';
import { useDraftGuard } from '../src/features/useDraftGuard';
const state = vi.hoisted(() => ({
  prevent: vi.fn(),
  alert: vi.fn(),
  disablePrevention: vi.fn(),
  remove: null as null | ((event: { repeat: () => void }) => void),
}));
vi.mock('react-native', () => ({ Alert: { alert: state.alert } }));
vi.mock('expo-router', () => ({
  usePreventRemove: (dirty: boolean, handler: typeof state.remove) => {
    state.prevent(dirty);
    state.remove = handler;
    return state.disablePrevention;
  },
}));
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.clearAllMocks();
});
it('blocks dismissal while a conversion is pending and lets the completed save leave', async () => {
  const busy = { current: true };
  let allow!: () => void, renderer!: ReactTestRenderer;
  function Guard() {
    allow = useDraftGuard(true, busy);
    return null;
  }
  await act(async () => {
    renderer = create(<Guard />);
  });
  const repeat = vi.fn();
  state.remove!({ repeat });
  expect(state.alert).not.toHaveBeenCalled();
  expect(repeat).not.toHaveBeenCalled();
  await act(async () => {
    allow();
    expect(state.disablePrevention).toHaveBeenCalledOnce();
  });
  expect(state.prevent).toHaveBeenLastCalledWith(false);
  await act(async () => renderer.unmount());
});
it('prevents removal of an unchanged editor while its mutation is pending', async () => {
  const busy = { current: true };
  let renderer!: ReactTestRenderer;
  function Guard() {
    useDraftGuard(false, busy);
    return null;
  }
  await act(async () => {
    renderer = create(<Guard />);
  });
  expect(state.prevent).toHaveBeenLastCalledWith(true);
  const repeat = vi.fn();
  state.remove!({ repeat });
  expect(repeat).not.toHaveBeenCalled();
  expect(state.alert).not.toHaveBeenCalled();
  busy.current = false;
  await act(async () => renderer.update(<Guard />));
  expect(state.prevent).toHaveBeenLastCalledWith(false);
  await act(async () => renderer.unmount());
});
it('preserves the guard if a save becomes pending while the discard confirmation is open', async () => {
  const busy = { current: false };
  let renderer!: ReactTestRenderer;
  function Guard() {
    useDraftGuard(true, busy);
    return null;
  }
  await act(async () => {
    renderer = create(<Guard />);
  });
  const blockedRemoval = vi.fn();
  state.remove!({ repeat: blockedRemoval });
  expect(state.alert).toHaveBeenCalledOnce();
  busy.current = true;
  await act(async () => state.alert.mock.lastCall![2][1].onPress());
  expect(blockedRemoval).not.toHaveBeenCalled();
  expect(state.prevent).toHaveBeenLastCalledWith(true);

  busy.current = false;
  const confirmedRemoval = vi.fn();
  state.remove!({ repeat: confirmedRemoval });
  expect(state.alert).toHaveBeenCalledTimes(2);
  await act(async () => state.alert.mock.lastCall![2][1].onPress());
  expect(confirmedRemoval).toHaveBeenCalledOnce();
  expect(state.prevent).toHaveBeenLastCalledWith(false);
  await act(async () => renderer.unmount());
});
