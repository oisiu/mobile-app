import { state, habit, renderer, render, press, button } from '../support/screenHarness';
import { HiddenCategories } from '../../src/features/settings/HiddenCategories';
import Home from '../../app/(tabs)/index';
import { HistoryChart } from '../../src/features/insights/HistoryChart';
import { PieCategoryFilter } from '../../src/features/insights/PieCategoryFilter';
import React from 'react';
import { act, ReactTestInstance } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { Habit } from '../../src/domain/types';
import { light, dark, depthBackground } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { t } from '../../src/i18n';
import Insights from '../../app/(tabs)/insights';
import Calendar from '../../app/(tabs)/calendar';
import { CalendarDayBackground } from '../../src/features/CalendarDayBackground';

it('excludes completely hidden branches from general analysis, calendar days and direct individual routes', async () => {
  const hidden = { ...habit, isHidden: true },
    child = { ...habit, id: 'child', parentId: habit.id, name: 'Child' },
    visible = { ...habit, id: 'visible', name: 'Visible', sortOrder: 1 };
  state.app = {
    ...state.app,
    habits: [hidden, child, visible],
    entries: [{ id: 'child-record', habitId: 'child', localDate: state.today, value: 1 }],
  };
  const root = await render(<Insights />);
  expect(root.findByType(PieCategoryFilter).props.roots.map((item: { habit: Habit }) => item.habit.id)).toEqual([
    'visible',
  ]);
  expect(root.findByType(StrengthChart).props.habits.map((item: Habit) => item.id)).toEqual(['visible']);
  expect(root.findByType(HistoryChart).props.series.map((item: { habit: Habit }) => item.habit.id)).toEqual([
    'visible',
  ]);
  await act(async () => renderer.update(<Calendar />));
  await act(async () =>
    renderer.root
      .findAllByType('View' as React.ElementType)[0]
      .props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  const cell = renderer.root.findAll(
    node =>
      node.type === ('TouchableOpacity' as React.ElementType) &&
      node.props.accessibilityLabel?.startsWith(t('editDay') + ' ' + state.today),
  )[0];
  expect(cell.findByType(CalendarDayBackground).props.colors).toEqual([]);
  await press(cell);
  const rows = renderer.root.findAll(node => node.props.data?.[0]?.habit)[0];
  expect(rows.props.data.map((item: { habit: Habit }) => item.habit.id)).toEqual(['visible']);
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(renderer.root.findAllByType(StrengthChart)).toHaveLength(0);
  expect(renderer.root.findAllByType('Text' as React.ElementType).map(node => node.props.children)).toContain(
    t('categoryNotFound'),
  );
});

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

it('opens a temporarily revealed hidden habit in Insights without a forward icon or permanently unhiding it', async () => {
  const hidden = { ...habit, isHidden: true },
    child = { ...habit, id: 'child', parentId: habit.id, name: 'Child' },
    other = { ...habit, id: 'other', name: 'Other hidden', isHidden: true, sortOrder: 1 },
    restore = vi.fn();
  state.app = {
    ...state.app,
    ready: true,
    habits: [hidden, child, other],
    entries: [{ id: 'record', habitId: 'child', localDate: state.today, value: 1 }],
    repo: { setHidden: restore },
    showSuccess: vi.fn(),
  };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  await press(button(root, 'Oi Siu'));
  await press(button(root, 'Oi Siu'));
  await press(button(root, 'Oi Siu'));
  await press(button(root, t('hiddenCategories')));
  const link = button(root, t('openInsights') + ' Reading');
  expect(link.findAll(node => (node.type as unknown) === 'Icon' && node.props.name === 'chevron-forward')).toHaveLength(
    0,
  );
  expect(button(root, t('edit') + ' Reading')).toBeUndefined();
  await press(link);
  expect(state.push).toHaveBeenLastCalledWith('/insight/habit?revealHidden=1');
  expect(restore).not.toHaveBeenCalled();
  state.revealHidden = '1';
  await act(async () => renderer.update(<InsightDetailScreen />));
  const chart = renderer.root.findByType(StrengthChart);
  expect(chart.props.habit.id).toBe('habit');
  expect(chart.props.habits.map((h: Habit) => h.id)).toEqual(['habit', 'child']);
  expect(chart.props.entries.map((e: { id: string }) => e.id)).toEqual(['record']);
  expect((state.app.habits as Habit[])[0].isHidden).toBe(true);
  await act(async () => renderer.update(<Insights />));
  expect(renderer.root.findAllByType(StrengthChart)).toHaveLength(0);
  state.revealHidden = undefined;
  await act(async () => renderer.update(<InsightDetailScreen />));
  expect(renderer.root.findAllByType(StrengthChart)).toHaveLength(0);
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

it('starts the Home disclosure collapsed again after hiding and revealing it', async () => {
  const restore = vi.fn(),
    success = vi.fn();
  state.app = {
    ...state.app,
    ready: true,
    habits: [{ ...habit, isHidden: true }],
    repo: { setHidden: restore },
    showSuccess: success,
  };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  const title = button(root, 'Oi Siu');
  await act(async () => title.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  await press(button(root, t('hiddenCategories')));
  expect(button(root, t('openInsights') + ' Reading')).toBeDefined();
  await act(async () => state.blur!());
  expect(button(root, t('hiddenCategories'))).toBeUndefined();
  await act(async () => title.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  expect(button(root, t('hiddenCategories')).props.accessibilityState.expanded).toBe(false);
  expect(button(root, t('openInsights') + ' Reading')).toBeUndefined();
  expect(restore).not.toHaveBeenCalled();
});

it('preserves the expanded hidden Home rows when opening their Insights and clears them for another destination', async () => {
  const restore = vi.fn();
  state.app = {
    ...state.app,
    ready: true,
    habits: [{ ...habit, isHidden: true }],
    repo: { setHidden: restore },
    showSuccess: vi.fn(),
  };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  await press(button(root, 'Oi Siu'));
  await press(button(root, 'Oi Siu'));
  await press(button(root, 'Oi Siu'));
  await press(button(root, t('hiddenCategories')));
  await press(button(root, t('openInsights') + ' Reading'));
  await act(async () => state.blur!());
  state.path = '/insight/habit';
  await act(async () => renderer.update(<Home />));
  expect(button(root, t('hiddenCategories')).props.accessibilityState.expanded).toBe(true);
  expect(button(root, t('openInsights') + ' Reading')).toBeDefined();
  state.path = '/';
  await act(async () => renderer.update(<Home />));
  expect(button(root, t('hiddenCategories')).props.accessibilityState.expanded).toBe(true);
  expect((state.app.habits as Habit[])[0].isHidden).toBe(true);
  expect(restore).not.toHaveBeenCalled();
  state.path = '/calendar';
  await act(async () => renderer.update(<Home />));
  expect(button(root, t('hiddenCategories'))).toBeUndefined();
});

it('reveals a collapsed hidden-category list row with three quick taps and announces both states', async () => {
  const success = vi.fn();
  state.app = { ...state.app, ready: true, habits: [{ ...habit, isHidden: true }], showSuccess: success };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  const title = button(root, 'Oi Siu');
  expect(title.props.onLongPress).toBeUndefined();
  expect(button(root, t('hiddenCategories'))).toBeUndefined();
  await press(title);
  await press(title);
  expect(button(root, t('hiddenCategories'))).toBeUndefined();
  expect(success).not.toHaveBeenCalled();
  await press(title);
  expect(button(root, t('hiddenCategories')).props.accessibilityState.expanded).toBe(false);
  expect(button(root, t('openInsights') + ' Reading')).toBeUndefined();
  expect(root.findByType(HiddenCategories).props.variant).toBe('list');
  await press(button(root, t('hiddenCategories')));
  expect(button(root, t('hiddenCategories')).props.accessibilityState.expanded).toBe(true);
  expect(button(root, t('openInsights') + ' Reading')).toBeDefined();
  expect(root.findAll(node => node.props.data).map(node => node.props.data)).toContainEqual([]);
  expect(success).toHaveBeenLastCalledWith(t('hiddenCategoriesVisible'));
  await press(title);
  await press(title);
  await press(title);
  expect(button(root, t('hiddenCategories'))).toBeUndefined();
  expect(success).toHaveBeenLastCalledWith(t('hiddenCategoriesConcealed'));
  await act(async () => title.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  expect(button(root, t('hiddenCategories'))).toBeDefined();
});

it('resets slow taps and clears temporary visibility and partial taps when leaving Home', async () => {
  const clock = vi.spyOn(Date, 'now');
  let now = 1000;
  clock.mockImplementation(() => now);
  const success = vi.fn();
  state.app = { ...state.app, ready: true, habits: [{ ...habit, isHidden: true }], showSuccess: success };
  try {
    const root = await render(<Home />);
    await act(async () =>
      root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
    );
    const title = button(root, 'Oi Siu');
    await press(title);
    now += 501;
    await press(title);
    now += 100;
    await press(title);
    expect(button(root, t('hiddenCategories'))).toBeUndefined();
    now += 100;
    await press(title);
    expect(button(root, t('hiddenCategories'))).toBeDefined();
    await press(title);
    await press(title);
    await act(async () => state.blur!());
    expect(button(root, t('hiddenCategories'))).toBeUndefined();
    await press(title);
    expect(button(root, t('hiddenCategories'))).toBeUndefined();
    expect(success).toHaveBeenCalledOnce();
  } finally {
    clock.mockRestore();
  }
});

it('keeps title reveals temporary while explicit recovery from More persists on returning Home', async () => {
  const hidden = { ...habit, isHidden: true },
    restore = vi.fn().mockResolvedValue(undefined),
    success = vi.fn();
  const refresh = vi.fn().mockImplementation(async () => {
    state.app = { ...state.app, habits: [{ ...hidden, isHidden: false }] };
  });
  state.app = {
    ...state.app,
    ready: true,
    habits: [hidden],
    repo: { setHidden: restore },
    refresh,
    showSuccess: success,
  };
  let root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  const title = button(root, 'Oi Siu');
  await press(title);
  await press(title);
  await press(title);
  expect(restore).not.toHaveBeenCalled();
  expect((state.app.habits as Habit[])[0].isHidden).toBe(true);
  await act(async () => renderer.update(<HiddenCategories />));
  root = renderer.root;
  await press(button(root, t('hiddenCategories')));
  expect(button(root, t('restoreHiddenCategory', { name: 'Reading' })).props.accessibilityHint).toBe(
    t('restoreHiddenCategoryHelp'),
  );
  await press(button(root, t('restoreHiddenCategory', { name: 'Reading' })));
  expect(restore).toHaveBeenCalledExactlyOnceWith('habit', false);
  await act(async () => renderer.update(<Home />));
  root = renderer.root;
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  expect(button(root, 'Oi Siu').props.accessibilityState.expanded).toBe(false);
  expect(
    root.findAll(
      node =>
        Array.isArray(node.props.data) && node.props.data.some((item: { habit?: Habit }) => item.habit?.id === 'habit'),
    ).length,
  ).toBeGreaterThan(0);
  expect((state.app.habits as Habit[])[0].isHidden).toBe(false);
});

it('omits hidden categories from Today including its footer', async () => {
  state.app = { ...state.app, ready: true, habits: [{ ...habit, isHidden: true }] };
  const root = await render(<Home />);
  await act(async () =>
    root.findAllByType('View' as React.ElementType)[0].props.onLayout({ nativeEvent: { layout: { width: 360 } } }),
  );
  expect(button(root, t('hiddenCategories'))).toBeUndefined();
  expect(root.findAll(node => node.props.data).map(node => node.props.data)).toContainEqual([]);
});
