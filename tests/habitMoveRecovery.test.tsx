import { mocks, find, renderer, render, button, open, isOpen, options, option } from './habitActionsHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { t } from '../src/i18n';

it('keeps the sheet open and reports a failed move without claiming success', async () => {
  mocks.move.mockRejectedValue(new Error('Invalid move destination'));
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.alert).toHaveBeenCalledWith(t('couldNotSave'), 'Invalid move destination');
  expect(mocks.showSuccess).not.toHaveBeenCalled();
  expect(isOpen()).toBe(true);
  expect(option('Health').props.accessibilityState.selected).toBe(true);
});

it('ignores repeated confirmation while a move is in progress', async () => {
  let finish!: () => void;
  mocks.move.mockReturnValue(new Promise<void>(resolve => (finish = resolve)));
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  await act(async () => {
    void button(t('moveConfirm')).props.onPress();
    void button(t('moveConfirm')).props.onPress();
  });
  expect(mocks.move).toHaveBeenCalledOnce();
  await act(async () => renderer.root.findByType('Popover' as React.ElementType).props.onClose());
  expect(isOpen()).toBe(true);
  await act(async () => finish());
  expect(isOpen()).toBe(false);
});

it('only retries refresh after a saved move and completes the original navigation once', async () => {
  find('Health').isHidden = true;
  mocks.refresh.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('retry'));
  await render('Gym');
  await open();
  await act(async () => option(t('hiddenHabitLabel', { name: 'Health' })).props.onPress());
  await act(async () => button(t('moveConfirm')).props.onPress());
  expect(mocks.alert).toHaveBeenCalledWith(t('habitSavedRefreshFailed'), t('moveRefreshHelp'));
  expect(options()).toHaveLength(0);
  expect(button(t('moveConfirm'))).toBeUndefined();
  expect(button(t('cancel'))).toBeUndefined();
  await act(async () => renderer.root.findByType('Popover' as React.ElementType).props.onClose());
  expect(isOpen()).toBe(true);
  await act(async () => button(t('retry')).props.onPress());
  expect(mocks.dismissTo).not.toHaveBeenCalled();
  expect(mocks.showSuccess).not.toHaveBeenCalled();
  await act(async () => button(t('retry')).props.onPress());
  expect(mocks.refresh).toHaveBeenCalledTimes(3);
  expect(mocks.move).toHaveBeenCalledOnce();
  expect(mocks.showSuccess).toHaveBeenCalledOnce();
  expect(mocks.dismissTo).toHaveBeenCalledExactlyOnceWith('/(tabs)');
  expect(isOpen()).toBe(false);
});

it('undo refresh retries never repeat the inverse move', async () => {
  const restore = vi.fn().mockResolvedValue(undefined);
  mocks.move.mockResolvedValueOnce(restore);
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  await act(async () => button(t('moveConfirm')).props.onPress());
  mocks.refresh.mockRejectedValueOnce(new Error('retry'));
  await act(async () => mocks.showSuccess.mock.calls[0][1]());
  expect(mocks.alert).toHaveBeenCalledWith(t('habitSavedRefreshFailed'), t('undoRefreshHelp'), expect.any(Array));
  await act(async () => mocks.alert.mock.calls[0][2][0].onPress());
  expect(restore).toHaveBeenCalledOnce();
  expect(mocks.showSuccess).toHaveBeenLastCalledWith(t('moveUndone', { name: 'Gym' }));
});

it('reports a rejected undo without claiming success', async () => {
  mocks.move.mockResolvedValueOnce(vi.fn().mockRejectedValue(new Error('changed')));
  await render('Gym');
  await open();
  await act(async () => option('Health').props.onPress());
  await act(async () => button(t('moveConfirm')).props.onPress());
  await act(async () => mocks.showSuccess.mock.calls[0][1]());
  expect(mocks.alert).toHaveBeenCalledWith(t('couldNotSave'), t('undoMoveFailed'));
  expect(mocks.showSuccess).toHaveBeenCalledOnce();
});
