import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { HiddenCategories } from '../../src/features/settings/HiddenCategories';
import React from 'react';
import { act, ReactTestInstance } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { light, dark, depthBackground } from '../../src/theme';
import { t } from '../../src/i18n';

it('keeps hidden categories in settings and restores them with the eye button', async () => {
  const hidden = { ...habit, isHidden: true },
    visible = { ...habit, id: 'visible', name: 'Visible', sortOrder: 1 };
  const restore = vi.fn().mockResolvedValue(undefined),
    refresh = vi.fn().mockImplementation(async () => {
      state.app = { ...state.app, habits: [{ ...hidden, isHidden: false }, visible] };
    }),
    success = vi.fn();
  state.app = {
    ...state.app,
    ready: true,
    habits: [hidden, visible],
    repo: { setHidden: restore },
    refresh,
    showSuccess: success,
  };
  const root = await render(<HiddenCategories />);
  expect(button(root, t('hiddenCategories')).props.accessibilityState.expanded).toBe(false);
  expect(button(root, t('openInsights') + ' Reading')).toBeUndefined();
  expect(button(root, t('edit') + ' Reading')).toBeUndefined();
  await press(button(root, t('hiddenCategories')));
  await press(button(root, t('edit') + ' Reading'));
  expect(state.push).toHaveBeenLastCalledWith('/habit/habit');
  await press(button(root, t('restoreHiddenCategory', { name: 'Reading' })));
  expect(restore).toHaveBeenCalledExactlyOnceWith('habit', false);
  expect(refresh).toHaveBeenCalledOnce();
  await act(async () => renderer.update(<HiddenCategories />));
  expect(button(root, t('hiddenCategories'))).toBeUndefined();
  expect(success).toHaveBeenCalledWith(t('hiddenCategoryRestored', { name: 'Reading' }));
});

it.each(['card', 'list'] as const)('exposes and blocks pending hidden-category navigation in the %s', async variant => {
  state.app = { ...state.app, habits: [{ ...habit, isHidden: true }] };
  state.pending = variant === 'list' ? '/insight/habit?revealHidden=1' : '/habit/habit';
  const root = await render(<HiddenCategories initialOpen variant={variant} />);
  const edit = button(root, t(variant === 'list' ? 'openInsights' : 'edit') + ' Reading');
  expect(edit.props.disabled).toBe(true);
  expect(edit.props.accessibilityState).toEqual({ disabled: true, busy: true });
});

it.each(['card', 'list'] as const)(
  'retains hidden categories on recovery failure and prevents duplicate recovery writes in the %s',
  async variant => {
    const hidden = { ...habit, isHidden: true };
    let reject!: (error: Error) => void;
    const restore = vi.fn(
      () =>
        new Promise<void>((_, fail) => {
          reject = fail;
        }),
    );
    state.app = {
      ...state.app,
      ready: true,
      habits: [hidden],
      repo: { setHidden: restore },
      refresh: vi.fn(),
      showSuccess: vi.fn(),
    };
    const root = await render(<HiddenCategories variant={variant} />);
    await press(button(root, t('hiddenCategories')));
    const eye = button(root, t('restoreHiddenCategory', { name: 'Reading' }));
    await act(async () => {
      void eye.props.onPress();
      void eye.props.onPress();
    });
    expect(restore).toHaveBeenCalledOnce();
    expect(eye.props.disabled).toBe(true);
    await act(async () => reject(new Error('Synthetic recovery failure')));
    expect(state.alert).toHaveBeenCalledWith(t('couldNotSave'), 'Synthetic recovery failure');
    expect(eye.props.disabled).toBe(false);
    expect(button(root, t(variant === 'list' ? 'openInsights' : 'edit') + ' Reading')).toBeDefined();
    expect(state.app.refresh).not.toHaveBeenCalled();
  },
);

it.each(['card', 'list'] as const)('retries only refresh after a committed restoration in the %s', async variant => {
  const restore = vi.fn().mockResolvedValue(undefined),
    success = vi.fn();
  const refresh = vi
    .fn()
    .mockRejectedValueOnce(new Error('Refresh failed'))
    .mockImplementationOnce(async () => {
      state.app = { ...state.app, habits: [{ ...habit, isHidden: false }] };
    });
  state.app = {
    ...state.app,
    habits: [{ ...habit, isHidden: true }],
    repo: { setHidden: restore },
    refresh,
    showSuccess: success,
  };
  const root = await render(<HiddenCategories variant={variant} />);
  await press(button(root, t('hiddenCategories')));
  await press(button(root, t('restoreHiddenCategory', { name: 'Reading' })));
  expect(state.alert).toHaveBeenLastCalledWith(t('habitSavedRefreshFailed'), t('hiddenCategoryRefreshHelp'));
  expect(button(root, t('restoreHiddenCategory', { name: 'Reading' })).props.disabled).toBe(true);
  expect(button(root, t(variant === 'list' ? 'openInsights' : 'edit') + ' Reading').props.disabled).toBe(true);
  expect(success).not.toHaveBeenCalled();
  await press(button(root, t('retry')));
  expect(restore).toHaveBeenCalledExactlyOnceWith('habit', false);
  expect(refresh).toHaveBeenCalledTimes(2);
  await act(async () => renderer.update(<HiddenCategories variant={variant} />));
  expect(button(renderer.root, t('hiddenCategories'))).toBeUndefined();
  expect(success).toHaveBeenCalledExactlyOnceWith(t('hiddenCategoryRestored', { name: 'Reading' }));
});

it.each([
  { theme: 'light', palette: light, variant: 'list' as const },
  { theme: 'dark', palette: dark, variant: 'list' as const },
  { theme: 'light', palette: light, variant: 'card' as const },
  { theme: 'dark', palette: dark, variant: 'card' as const },
])('preserves $variant presentation and collapse semantics in $theme mode', async ({ palette, variant }) => {
  const restore = vi.fn(),
    refresh = vi.fn();
  state.app = { ...state.app, palette, habits: [{ ...habit, isHidden: true }], repo: { setHidden: restore }, refresh };
  const root = await render(<HiddenCategories variant={variant} />);
  const styles = (node: ReactTestInstance) => Object.assign({}, ...node.props.style.filter(Boolean));
  const container = root.findAllByType('View' as React.ElementType)[0],
    heading = button(root, t('hiddenCategories'));
  expect(styles(container).backgroundColor).toBe(palette.card);
  expect(styles(container).borderRadius).toBe(variant === 'list' ? 0 : 18);
  expect(heading.props.accessibilityState.expanded).toBe(false);
  expect(button(root, t(variant === 'list' ? 'openInsights' : 'edit') + ' Reading')).toBeUndefined();
  await press(heading);
  const edit = button(root, t(variant === 'list' ? 'openInsights' : 'edit') + ' Reading'),
    row = edit.parent!;
  expect(heading.props.accessibilityState.expanded).toBe(true);
  const help = root.findAll(
    node => (node.type as unknown) === 'Text' && node.props.children === t('restoreHiddenCategoryHelp'),
  );
  expect(help).toHaveLength(variant === 'list' ? 0 : 1);
  if (variant === 'list') {
    expect(styles(row).backgroundColor).toBe(depthBackground(palette.card, palette.soft, 1));
    expect(styles(row).minHeight).toBe(styles(heading).minHeight);
    expect(styles(row).paddingLeft).toBeGreaterThan(styles(heading).paddingHorizontal);
  }
  expect(button(root, t('restoreHiddenCategory', { name: 'Reading' })).props.accessibilityHint).toBe(
    t('restoreHiddenCategoryHelp'),
  );
  await press(edit);
  expect(state.push).toHaveBeenCalledExactlyOnceWith(
    variant === 'list' ? '/insight/habit?revealHidden=1' : '/habit/habit',
  );
  await press(heading);
  expect(heading.props.accessibilityState.expanded).toBe(false);
  expect(button(root, t(variant === 'list' ? 'openInsights' : 'edit') + ' Reading')).toBeUndefined();
  expect(restore).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});

it('lists only active hidden roots in saved order and disables recovery without a repository', async () => {
  const first = { ...habit, id: 'first', name: 'First', isHidden: true, sortOrder: 1 },
    last = { ...first, id: 'last', name: 'Last', sortOrder: 5 };
  state.app = {
    ...state.app,
    repo: null,
    habits: [
      last,
      { ...habit, id: 'visible' },
      { ...first, id: 'archived', archivedAt: '2026-09-01' },
      { ...first, id: 'child', parentId: 'first' },
      { ...first, id: 'general', isGeneral: true },
      first,
    ],
  };
  const root = await render(<HiddenCategories variant="list" />);
  const heading = button(root, t('hiddenCategories'));
  expect(heading.findAll(node => (node.type as unknown) === 'Text' && node.props.children === 2)).toHaveLength(1);
  await press(heading);
  const edits = root.findAll(
    node =>
      (node.type as unknown) === 'TouchableOpacity' &&
      node.props.accessibilityLabel?.startsWith(t('openInsights') + ' '),
  );
  expect(edits.map(node => node.props.accessibilityLabel)).toEqual([
    t('openInsights') + ' First',
    t('openInsights') + ' Last',
  ]);
  const eye = button(root, t('restoreHiddenCategory', { name: 'First' }));
  expect(eye.props.disabled).toBe(true);
  await press(eye);
  expect(state.alert).not.toHaveBeenCalled();
  state.app = { ...state.app, habits: [{ ...habit, isHidden: false }] };
  await act(async () => renderer.update(<HiddenCategories variant="list" />));
  expect(button(renderer.root, t('hiddenCategories'))).toBeUndefined();
});
