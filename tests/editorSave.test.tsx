import { mocks, renderer, render, button } from './editorControlsHarness';
import React from 'react';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { EditorScreen } from '../src/features/habitEditor/EditorScreen';
import { light } from '../src/theme';
import { t } from '../src/i18n';

function TextMarker() {
  return React.createElement('Marker');
}

it.each(['busy', 'locked'] as const)(
  'blocks child interaction and accessibility while the editor is %s',
  async state => {
    const save = vi.fn().mockResolvedValue(undefined);
    await render(
      <EditorScreen c={light} title="Editor" onSave={save} {...{ [state]: true }}>
        <TextMarker />
      </EditorScreen>,
    );
    const locked = renderer.root.find(node => (node.type as unknown) === 'View' && node.props.pointerEvents === 'none');
    expect(locked.props.accessibilityElementsHidden).toBe(true);
    expect(locked.props.importantForAccessibility).toBe('no-hide-descendants');
    const saveButton = renderer.root.find(
      node =>
        (node.type as unknown) === 'Button' &&
        node.findAll(child => (child.type as unknown) === 'Text' && child.props.children === t('save')).length > 0,
    );
    await act(async () => saveButton.props.onPress());
    expect(save).toHaveBeenCalledTimes(state === 'busy' ? 0 : 1);
  },
);

it('blocks repeated saves until completion and exposes the editor again afterwards', async () => {
  let finish!: () => void;
  const save = vi.fn(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    ),
    status = vi.fn();
  await render(
    <EditorScreen c={light} title="Editor" onSave={save} onSavingChange={status}>
      <TextMarker />
    </EditorScreen>,
  );
  const saveButton = () =>
    renderer.root.find(
      node =>
        (node.type as unknown) === 'Button' &&
        node.findAll(child => (child.type as unknown) === 'Text' && child.props.children === t('save')).length > 0,
    );
  let pending!: Promise<void>;
  await act(async () => {
    pending = saveButton().props.onPress();
    void saveButton().props.onPress();
  });
  expect(save).toHaveBeenCalledOnce();
  expect(status).toHaveBeenLastCalledWith(true);
  expect(button(t('habitEditorBack')).props.disabled).toBe(true);
  expect(
    renderer.root.find(node => (node.type as unknown) === 'View' && node.props.pointerEvents === 'none').props
      .accessibilityElementsHidden,
  ).toBe(true);
  await act(async () => {
    finish();
    await pending;
  });
  expect(status).toHaveBeenLastCalledWith(false);
  expect(
    renderer.root.find(node => (node.type as unknown) === 'View' && node.props.pointerEvents === 'auto').props
      .accessibilityElementsHidden,
  ).toBe(false);
});

it('unlocks the editor after an unexpected save error and keeps Back available', async () => {
  const save = vi.fn().mockRejectedValueOnce(new Error('Synthetic save failure')).mockResolvedValue(undefined),
    status = vi.fn();
  await render(
    <EditorScreen c={light} title="Editor" onSave={save} onSavingChange={status}>
      <TextMarker />
    </EditorScreen>,
  );
  const saveButton = () =>
    renderer.root.find(
      node =>
        (node.type as unknown) === 'Button' &&
        node.findAll(child => (child.type as unknown) === 'Text' && child.props.children === t('save')).length > 0,
    );
  await act(async () => {
    await expect(saveButton().props.onPress()).rejects.toThrow('Synthetic save failure');
  });
  expect(status).toHaveBeenLastCalledWith(false);
  expect(button(t('habitEditorBack')).props.disabled).toBe(false);
  await act(async () => saveButton().props.onPress());
  expect(save).toHaveBeenCalledTimes(2);
  await act(async () => button(t('habitEditorBack')).props.onPress());
  expect(mocks.dismissTo).toHaveBeenCalledWith('/(tabs)');
});
