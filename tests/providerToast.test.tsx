import { current, renderer, Consumer } from './providerHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { AppProvider, SuccessToast } from '../src/features/AppProvider';

it('shows the latest success message for its full duration and removes toast timers on unmount', async () => {
  vi.useFakeTimers();
  try {
    await act(async () =>
      renderer.update(
        <AppProvider>
          <Consumer />
          <SuccessToast />
        </AppProvider>,
      ),
    );
    await act(async () => current.showSuccess('First'));
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    await act(async () => current.showSuccess('Second'));
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(current.toast?.message).toBe('Second');
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(current.toast).toBeNull();
    await act(async () => current.showSuccess('Last'));
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => renderer.unmount());
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it('offers a one-shot Undo for eight seconds and ignores superseded actions', async () => {
  vi.useFakeTimers();
  try {
    await act(async () =>
      renderer.update(
        <AppProvider>
          <Consumer />
          <SuccessToast />
        </AppProvider>,
      ),
    );
    const undo = vi.fn().mockResolvedValue(undefined);
    await act(async () => current.showSuccess('Moved', undo));
    await act(async () => {
      vi.advanceTimersByTime(7999);
    });
    const press = renderer.root.findByType('Button' as React.ElementType).props.onPress;
    await act(async () => {
      press();
      press();
    });
    expect(undo).toHaveBeenCalledOnce();
    expect(current.toast).toBeNull();
    await act(async () => current.showSuccess('Another move', undo));
    const stale = current.toast!.undo!;
    await act(async () => current.showSuccess('Newer message'));
    await act(async () => stale());
    expect(undo).toHaveBeenCalledOnce();
    expect(current.toast?.message).toBe('Newer message');
    await act(async () => current.showSuccess('Move', undo));
    const expired = current.toast!.undo!;
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    await act(async () => expired());
    expect(undo).toHaveBeenCalledOnce();
    expect(current.toast).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
