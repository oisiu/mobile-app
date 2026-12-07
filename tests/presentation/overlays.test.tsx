import { state, renderer, mount, render, press, button } from '../support/screenHarness';
import { AnchoredPopover, openPopover } from '../../src/features/AnchoredPopover';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { light } from '../../src/theme';
import InsightDetailScreen from '../../src/features/insights/InsightDetailScreen';
import { StrengthChart } from '../../src/features/insights/StrengthChart';
import { SheetHandle } from '../../src/features/SheetHandle';
import { t } from '../../src/i18n';
import Settings from '../../app/(tabs)/settings';

it('keeps prompt actions outside the scrolling text in the anchored popover', async () => {
  const root = await render(<Settings />),
    modal = root.findByType('Modal' as React.ElementType),
    panel = modal.find(node => node.props.accessibilityViewIsModal);
  const scroll = panel.findByType('ScrollView' as React.ElementType);
  expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
  expect(scroll.findAllByType('TouchableOpacity' as React.ElementType)).toHaveLength(0);
  expect(panel.findAllByType('TouchableOpacity' as React.ElementType)).toHaveLength(2);
});

it('exposes an accessible close handle and disables it while saving', async () => {
  const close = vi.fn();
  const root = await render(<SheetHandle onClose={close} />);
  await press(button(root, t('close')));
  expect(close).toHaveBeenCalledOnce();
  await act(async () => renderer.update(<SheetHandle onClose={close} disabled />));
  expect(button(root, t('close')).props.disabled).toBe(true);
});

it('repositions popovers above the keyboard and restores the trigger position when it closes', async () => {
  const root = await render(
    <AnchoredPopover visible onClose={() => {}} anchor={{ x: 300, y: 650, width: 70, height: 36 }} c={light}>
      <></>
    </AnchoredPopover>,
  );
  const panel = () => root.find(node => node.props.accessibilityViewIsModal);
  expect(panel().props.style[1]).toEqual({ bottom: 202 });
  await act(async () => state.keyboardListeners.keyboardDidShow({ endCoordinates: { screenY: 500 } }));
  expect(panel().props.style[1].bottom).toBeGreaterThanOrEqual(844 - 500 + 12);
  expect(844 - panel().props.style[1].bottom - panel().props.style[0].maxHeight).toBeGreaterThanOrEqual(12);
  await act(async () => state.keyboardListeners.keyboardDidHide({ endCoordinates: { screenY: 844 } }));
  expect(panel().props.style[1]).toEqual({ bottom: 202 });
});

it('measures the pressed control before opening a shared popover', () => {
  const opened = vi.fn();
  openPopover(
    {
      currentTarget: {
        measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) =>
          callback(20, 200, 80, 44),
      },
    } as unknown as Parameters<typeof openPopover>[0],
    opened,
  );
  expect(opened).toHaveBeenCalledWith({ x: 20, y: 200, width: 80, height: 44 });
});

it.each([
  { y: 120, position: { top: 164 } },
  { y: 740, position: { bottom: 112 } },
])('anchors grouping popovers within the viewport at y=$y and dismisses without changes', async ({ y, position }) => {
  await act(async () => {
    mount(<InsightDetailScreen />, {
      createNodeMock: () => ({
        measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) =>
          callback(280, y, 70, 36),
      }),
    });
  });
  const root = renderer.root;
  await press(button(root, t('consistencyGrouping')));
  const modal = root
    .findAllByType('Modal' as React.ElementType)
    .find(
      node =>
        node.props.visible &&
        node.findAll(
          node =>
            node.props.accessibilityRole === 'radiogroup' && node.props.accessibilityLabel === t('consistencyGrouping'),
        ).length > 0,
    )!;
  expect(modal.props.animationType).toBe('fade');
  const panel = modal.find(node => node.props.accessibilityViewIsModal);
  expect(panel.props.style[1]).toEqual(position);
  expect(panel.props.style[0].left).toBe(30);
  await act(async () => modal.props.onRequestClose());
  expect(root.findByType(StrengthChart).props.bucketSize).toBe('day');
  expect(
    root.findAll(
      node =>
        node.props.accessibilityRole === 'radiogroup' && node.props.accessibilityLabel === t('consistencyGrouping'),
    ),
  ).toHaveLength(0);
});
