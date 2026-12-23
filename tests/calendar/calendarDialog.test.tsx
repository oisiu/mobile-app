import { day, state, habit, renderer, render, press, button } from '../support/screenHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { aggregate } from '../../src/domain/aggregation';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { createStrengthReader } from '../../src/domain/habitStrength';
import { t } from '../../src/i18n';

const openCalendar = async () => {
  await render(<InsightDetailScreen />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
  const compact = renderer.root.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel?.startsWith('Reading, 2026-09-08:'),
  )[0];
  await press(compact);
  const modal = renderer.root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)[0];
  await act(async () => {
    modal.props.onShow();
  });
  return modal;
};

describe('Calendar dialog interactions', () => {
  it('isolates pending state from Score, shows feedback, and rejects duplicate taps and dismissal', async () => {
    let finish!: () => void;
    const save = vi.fn(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );
    state.app.changeEntry = save;
    const modal = await openCalendar(),
      cell = day(modal),
      close = button(modal, t('close'));
    const scoreCalls = vi.mocked(createStrengthReader).mock.calls.length,
      activityCalls = vi.mocked(aggregate).mock.calls.length;
    await act(async () => {
      cell.props.onPress();
      cell.props.onPress();
    });
    expect(save).toHaveBeenCalledExactlyOnceWith('habit', '2026-09-08', 1);
    expect(day(modal).props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(day(modal).findAllByType('ActivityIndicator' as React.ElementType)).toHaveLength(1);
    await press(close);
    await act(async () => modal.props.onRequestClose());
    expect(
      renderer.root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible),
    ).toHaveLength(1);
    expect(vi.mocked(createStrengthReader).mock.calls.length).toBe(scoreCalls);
    expect(vi.mocked(aggregate).mock.calls.length).toBe(activityCalls);
    await act(async () => finish());
    expect(day(modal).props.disabled).toBe(false);
    expect(day(modal).findAllByType('ActivityIndicator' as React.ElementType)).toHaveLength(0);
  });
  it('releases the pending guard after a failed write and allows retry', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
    state.app.changeEntry = save;
    const modal = await openCalendar();
    await press(day(modal));
    expect(state.alert).toHaveBeenCalledWith(t('couldNotSave'), 'disk full');
    expect(day(modal).props.disabled).toBe(false);
    await press(day(modal));
    expect(save).toHaveBeenCalledTimes(2);
  });
  it.each(['number', 'duration'] as const)(
    'opens a %s draft without recalculating Score and preserves failed drafts',
    async type => {
      state.app.habits = [{ ...habit, type }];
      state.app.changeEntry = vi.fn().mockRejectedValue(new Error('disk full'));
      const modal = await openCalendar(),
        scoreCalls = vi.mocked(createStrengthReader).mock.calls.length;
      await press(day(modal));
      const input = renderer.root.findByType('TextInput' as React.ElementType);
      await act(async () => input.props.onChangeText('2'));
      expect(vi.mocked(createStrengthReader).mock.calls.length).toBe(scoreCalls);
      const save = renderer.root.findAll(
        node =>
          node.type === ('TouchableOpacity' as React.ElementType) &&
          node.findAll(child => child.type === ('Text' as React.ElementType) && child.props.children === t('save'))
            .length > 0,
      )[0];
      await press(save);
      expect(state.app.changeEntry).toHaveBeenCalledWith('habit', '2026-09-08', type === 'duration' ? 120 : 2);
      expect(renderer.root.findByType('TextInput' as React.ElementType).props.value).toBe('2');
      await act(async () => modal.props.onRequestClose());
      expect(renderer.root.findAllByType('TextInput' as React.ElementType)).toHaveLength(0);
      expect(
        renderer.root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible),
      ).toHaveLength(1);
    },
  );
  it('blocks future dates and reflects committed activity', async () => {
    const modal = await openCalendar();
    expect(day(modal, '2026-09-09').props.disabled).toBe(true);
    await press(day(modal, '2026-09-09'));
    expect(state.app.changeEntry).not.toHaveBeenCalled();
    state.app = { ...state.app, entries: [{ id: 'entry', habitId: 'habit', value: 1, localDate: '2026-09-08' }] };
    await act(async () => renderer.update(<InsightDetailScreen />));
    expect(day(modal).props.accessibilityLabel).toContain(t('active'));
    await press(day(modal));
    expect(state.app.changeEntry).toHaveBeenCalledWith('habit', '2026-09-08', null);
  });
});
