import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import Home from '../../app/(tabs)/index';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { light, dark } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { AppBar } from '../../src/features/AppBar';
import { t } from '../../src/i18n';

it('identifies the active tab beyond color and keeps detail navigation working', async () => {
  state.path = '/insight/habit';
  const root = await render(<AppBar />);
  const tabs = root.findAll(
    node => node.type === ('Pressable' as React.ElementType) && node.props.accessibilityRole === 'tab',
  );
  expect(tabs.filter(node => node.props.accessibilityState.selected)).toHaveLength(1);
  expect(button(root, t('insights')).findByType('Icon' as React.ElementType).props.name).toBe('stats-chart');
  expect(tabs[0].props.style({ pressed: true })[1].opacity).toBeLessThan(
    tabs[0].props.style({ pressed: false })[1].opacity,
  );
  await press(button(root, t('home')));
  expect(state.dismissTo).toHaveBeenCalledWith('/(tabs)');
});

it('uses dismissal when switching tabs from the create habit route', async () => {
  state.path = '/habit';
  const root = await render(<AppBar />);
  await press(button(root, t('calendar')));
  expect(state.dismissTo).toHaveBeenCalledExactlyOnceWith('/(tabs)/calendar');
  expect(state.navigate).not.toHaveBeenCalled();
});

it('keeps the detail Back action available and shows pending edit navigation in the header', async () => {
  const root = await render(<InsightDetailScreen />);
  const back = button(root, t('back'));
  const editLabel = `${t('edit')} ${habit.name}`;
  const actionsLabel = t('habitActions', { name: habit.name });
  const menu = button(root, actionsLabel);
  expect(back.props.children({ pressed: true }).props.color).toBe(light.text);
  expect(back.props.children({ pressed: false }).props.color).toBe(light.muted);
  expect(menu.props.children({ pressed: true }).props).toMatchObject({
    name: 'ellipsis-horizontal',
    color: light.text,
  });
  expect(menu.props.children({ pressed: false }).props.color).toBe(light.muted);
  for (const control of [back, menu]) {
    expect(control.props.style({ pressed: true })[1].backgroundColor).toBe(light.soft);
    expect(control.props.style({ pressed: false })[1].backgroundColor).toBe('transparent');
  }
  await press(menu);
  await press(button(root, editLabel));
  expect(button(root, editLabel)).toBeUndefined();
  expect(state.push).toHaveBeenCalledExactlyOnceWith('/habit/habit');
  state.pending = '/habit/habit';
  await act(async () => renderer.update(<InsightDetailScreen />));
  const pendingEdit = button(renderer.root, actionsLabel);
  expect(pendingEdit.props.accessibilityState).toEqual({ busy: true, disabled: true, expanded: false });
  expect(pendingEdit.props.children({ pressed: false }).type).toBe('ActivityIndicator');
  await press(button(renderer.root, t('back')));
  expect(state.back).toHaveBeenCalledOnce();
});

it.each([
  { name: 'light', palette: light },
  { name: 'dark', palette: dark },
])('keeps the smaller More grid accessible in $name mode', async ({ palette }) => {
  state.app = { ...state.app, palette };
  state.path = '/';
  const root = await render(<AppBar />);
  const more = button(root, t('settings'));
  expect(more.findByType('Icon' as React.ElementType).props).toMatchObject({
    name: 'grid-outline',
    size: 19,
    color: palette.navigation.settings,
  });
  expect(more.props.accessibilityState.selected).toBe(false);
  expect(more.props.style({ pressed: false })[0].minHeight).toBeGreaterThanOrEqual(44);
  for (const key of ['home', 'calendar', 'insights'] as const)
    expect(button(root, t(key)).findByType('Icon' as React.ElementType).props.size).toBe(23);
  await press(more);
  expect(state.navigate).toHaveBeenCalledWith('/(tabs)/settings');
  state.path = '/settings';
  await act(async () => renderer.update(<AppBar />));
  const selected = button(renderer.root, t('settings'));
  expect(selected.findByType('Icon' as React.ElementType).props).toMatchObject({ name: 'grid', size: 19 });
  expect(selected.props.accessibilityState.selected).toBe(true);
});

it('opens an imported habit with URL separators in its ID from Home and Insights', async () => {
  const imported = { ...habit, id: 'notes/reading?week#1' };
  state.app = { ...state.app, ready: true, habits: [imported] };
  const home = await render(<Home />);
  await act(async () =>
    home.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 407 } } }),
  );
  await press(button(home, t('openInsights') + ' Reading'));
  expect(state.push).toHaveBeenLastCalledWith('/insight/notes%252Freading%253Fweek%25231');
  state.detailId = imported.id;
  await act(async () => renderer.update(<InsightDetailScreen />));
  await press(button(renderer.root, t('habitActions', { name: imported.name })));
  await press(button(renderer.root, t('edit') + ' Reading'));
  expect(state.push).toHaveBeenLastCalledWith('/habit/notes%252Freading%253Fweek%25231');
});
