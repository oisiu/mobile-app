import { mocks, current, renderer, deferred, mount } from './providerHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';

it('uses system appearance when reading the saved preference fails', async () => {
  await act(async () => renderer.unmount());
  mocks.storage.mockRejectedValueOnce(new Error('storage unavailable'));
  await act(async () => {
    mount();
  });
  expect(current.themeReady).toBe(true);
  expect(current.themeMode).toBe('system');
  expect(current.ready).toBe(true);
  expect(current.error).toBeNull();
});

it('persists rapid appearance selections in order', async () => {
  const first = deferred<void>();
  mocks.storeTheme.mockReturnValueOnce(first.promise);
  let dark!: Promise<void>, light!: Promise<void>;
  await act(async () => {
    dark = current.setThemeMode('dark');
    light = current.setThemeMode('light');
  });
  expect(current.themeMode).toBe('light');
  expect(mocks.storeTheme).toHaveBeenCalledTimes(1);
  await act(async () => {
    first.resolve();
    await Promise.all([dark, light]);
  });
  expect(mocks.storeTheme.mock.calls).toEqual([
    ['theme-mode', 'dark'],
    ['theme-mode', 'light'],
  ]);
  expect(current.themeMode).toBe('light');
});
it('restores persisted appearance after a failed preference write and remains retryable', async () => {
  await act(async () => current.setThemeMode('dark'));
  mocks.storeTheme.mockRejectedValueOnce(new Error('Storage failed'));
  await act(async () => current.setThemeMode('light'));
  expect(current.themeMode).toBe('dark');
  expect(mocks.alert).toHaveBeenCalledOnce();
  await act(async () => current.setThemeMode('light'));
  expect(current.themeMode).toBe('light');
  expect(mocks.storeTheme).toHaveBeenCalledTimes(3);
});

it('does not roll back a newer appearance choice when an earlier queued write fails', async () => {
  const earlier = deferred<void>();
  mocks.storeTheme.mockReturnValueOnce(earlier.promise);
  let dark!: Promise<void>, light!: Promise<void>;
  await act(async () => {
    dark = current.setThemeMode('dark');
    light = current.setThemeMode('light');
  });
  await act(async () => {
    earlier.reject(new Error('Earlier failed'));
    await Promise.all([dark, light]);
  });
  expect(current.themeMode).toBe('light');
  expect(mocks.alert).not.toHaveBeenCalled();
});

it('preserves a user-selected appearance when the saved setting arrives late', async () => {
  await act(async () => renderer.unmount());
  const saved = deferred<string>();
  mocks.storage.mockReturnValueOnce(saved.promise);
  await act(async () => {
    mount();
  });
  await act(async () => current.setThemeMode('light'));
  await act(async () => saved.resolve('dark'));
  expect(current.themeMode).toBe('light');
  expect(current.themeReady).toBe(true);
  mocks.storeTheme.mockRejectedValueOnce(new Error('Next write failed'));
  await act(async () => current.setThemeMode('dark'));
  expect(current.themeMode).toBe('light');
});
