import { state, render, press, button } from '../support/screenHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { t } from '../../src/i18n';
import Settings from '../../app/(tabs)/settings';

it('shows localized appearance labels and preserves the selection action', async () => {
  state.app = { ...state.app, themeMode: 'system', setThemeMode: vi.fn() };
  const root = await render(<Settings />);
  for (const mode of ['system', 'light', 'dark'] as const) {
    const option = button(root, t(mode));
    expect(option.props.accessibilityRole).toBe('radio');
    expect(
      option.findAll(node => node.type === ('Text' as React.ElementType) && node.props.children === t(mode)),
    ).toHaveLength(1);
    expect(option.props.accessibilityState.selected).toBe(mode === 'system');
  }
  await press(button(root, t('dark')));
  expect(state.app.setThemeMode).toHaveBeenCalledWith('dark');
});

it.each([0, 1, 2])('allows canceling deletion at confirmation %s', async stage => {
  const erase = vi.fn();
  state.app = { ...state.app, repo: { deleteAllData: erase }, refresh: vi.fn() };
  const root = await render(<Settings />);
  await press(button(root, t('advancedSettings')));
  await press(button(root, t('deleteAllData')));
  for (let i = 0; i < stage; i++)
    await act(async () => {
      state.alert.mock.calls.at(-1)![2][1].onPress();
    });
  await act(async () => {
    state.alert.mock.calls.at(-1)![2][0].onPress();
  });
  expect(erase).not.toHaveBeenCalled();
  expect(button(root, t('deleteAllData')).props.disabled).toBe(false);
});

it('requires three confirmations and refreshes only after deletion', async () => {
  const erase = vi.fn().mockResolvedValue(undefined),
    refresh = vi.fn();
  state.app = { ...state.app, repo: { deleteAllData: erase }, refresh };
  const root = await render(<Settings />);
  await press(button(root, t('advancedSettings')));
  await press(button(root, t('deleteAllData')));
  await press(button(root, t('deleteAllData')));
  expect(state.alert).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 2; i++) {
    await act(async () => {
      state.alert.mock.calls.at(-1)![2][1].onPress();
    });
    expect(erase).not.toHaveBeenCalled();
  }
  await act(async () => {
    await state.alert.mock.calls.at(-1)![2][1].onPress();
  });
  expect(erase).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledOnce();
  expect(state.alert.mock.calls.at(-1)![0]).toBe(t('deleteDataSuccess'));
});

it('shows a localized deletion error and allows retry without refreshing', async () => {
  const erase = vi.fn().mockRejectedValue(new Error('Synthetic private error')),
    refresh = vi.fn();
  state.app = { ...state.app, repo: { deleteAllData: erase }, refresh };
  const root = await render(<Settings />);
  await press(button(root, t('advancedSettings')));
  await press(button(root, t('deleteAllData')));
  for (let i = 0; i < 3; i++)
    await act(async () => {
      await state.alert.mock.calls.at(-1)![2][1].onPress();
    });
  expect(refresh).not.toHaveBeenCalled();
  expect(state.alert.mock.calls.at(-1)![0]).toBe(t('deleteDataFailed'));
  expect(button(root, t('deleteAllData')).props.disabled).toBe(false);
});
