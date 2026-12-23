import { mock, localizedLink, repo, render, action, press, flush, modal } from './moreHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { t } from '../src/i18n';
import { AI_IMPORT_PROMPT } from '../src/features/import/aiImportPrompt';

it.each(['ios', 'android'])('keeps copy controls keyboard safe on %s', async platform => {
  mock.platform.OS = platform;
  const root = await render();
  await press(action(root, 'convertExport'));
  expect(modal(root).props.visible).toBe(true);
  await act(async () => modal(root).props.onShow());
  expect(mock.dismiss).toHaveBeenCalledOnce();
  const sheet = modal(root).findAll(node => (node.type as unknown) === 'Pressable')[1];
  expect(sheet.props.style[0].maxHeight + sheet.props.style[1].top).toBeLessThanOrEqual(844 - mock.bottom - 12);
  await press(sheet);
  expect(modal(root).props.visible).toBe(true);
  await press(action(root, 'copyPrompt'));
  await flush();
  expect(mock.copy).toHaveBeenCalledWith(AI_IMPORT_PROMPT);
  expect(mock.dismiss).toHaveBeenCalledTimes(2);
  expect(mock.alert).toHaveBeenLastCalledWith(t('promptCopied'), t('promptCopiedHelp'));
});
it('uses a minimum safe bottom gap and reports clipboard failures without raw errors', async () => {
  mock.bottom = 0;
  mock.copy.mockRejectedValue(new Error('Private clipboard error'));
  const root = await render();
  const panel = modal(root).findAll(node => (node.type as unknown) === 'Pressable')[1];
  expect(panel.props.style[0].maxHeight + panel.props.style[1].top).toBeLessThanOrEqual(844 - 12);
  await press(action(root, 'copyPrompt'));
  await flush();
  expect(mock.alert).toHaveBeenLastCalledWith(t('copyFailed'), t('copyFailedHelp'));
});
it.each(['close', 'back', 'backdrop'])('dismisses the conversion guide with %s', async method => {
  const root = await render();
  await press(action(root, 'convertExport'));
  if (method === 'close') await press(action(root, 'close'));
  else if (method === 'back') await act(async () => modal(root).props.onRequestClose());
  else await press(modal(root).findAll(node => (node.type as unknown) === 'Pressable')[0]);
  expect(modal(root).props.visible).toBe(false);
});
it('counts visible and archived habits without hidden General items in the final warning', async () => {
  mock.app.habits = [{ isGeneral: false }, { isGeneral: false, archivedAt: '2026-01-01' }, { isGeneral: true }];
  mock.app.entries = [{}, {}];
  const root = await render();
  await press(action(root, 'advancedSettings'));
  await press(action(root, 'deleteAllData'));
  for (let step = 0; step < 2; step++) await act(async () => mock.alert.mock.calls.at(-1)![2][1].onPress());
  expect(mock.alert.mock.calls.at(-1)![1]).toBe(t('deleteDataFinalHelp', { habits: 2, entries: 2 }));
  expect(repo.deleteAllData).not.toHaveBeenCalled();
});
it('blocks repeated deletion while the database write is pending', async () => {
  let complete!: () => void;
  repo.deleteAllData.mockReturnValue(
    new Promise<void>(resolve => {
      complete = resolve;
    }),
  );
  const root = await render();
  await press(action(root, 'advancedSettings'));
  await press(action(root, 'deleteAllData'));
  for (let step = 0; step < 3; step++) await act(async () => mock.alert.mock.calls.at(-1)![2][1].onPress());
  await press(action(root, 'deleteAllData'));
  expect(repo.deleteAllData).toHaveBeenCalledOnce();
  expect(mock.app.refresh).not.toHaveBeenCalled();
  expect(action(root, 'deleteAllData').props.accessibilityState.busy).toBe(true);
  await act(async () => complete());
  expect(mock.app.refresh).toHaveBeenCalledOnce();
  expect(action(root, 'deleteAllData').props.disabled).toBe(false);
});
it('opens only the public privacy page after a tap', async () => {
  const root = await render();
  expect(mock.link).not.toHaveBeenCalled();
  await press(action(root, 'privacyPolicy'));
  expect(mock.link).toHaveBeenCalledWith(localizedLink('https://oisiu.github.io/legal/privacy.html'));
});
it('hides deletion until advanced settings is expanded and supports collapsing it', async () => {
  const root = await render();
  expect(action(root, 'deleteAllData')).toBeUndefined();
  expect(action(root, 'advancedSettings').props.accessibilityState.expanded).toBe(false);
  await press(action(root, 'advancedSettings'));
  expect(action(root, 'deleteAllData')).toBeDefined();
  expect(action(root, 'advancedSettings').props.accessibilityState.expanded).toBe(true);
  await press(action(root, 'advancedSettings'));
  expect(action(root, 'deleteAllData')).toBeUndefined();
  expect(mock.alert).not.toHaveBeenCalled();
});
it.each([
  ['termsConditions', 'https://oisiu.github.io/legal/terms.html'],
  ['support', 'https://oisiu.github.io/legal/support.html'],
  ['githubRepo', 'https://github.com/oisiu/mobile-app'],
] as const)('opens %s only after a tap with accessible link semantics', async (key, url) => {
  const root = await render();
  expect(mock.link).not.toHaveBeenCalled();
  const link = action(root, key);
  expect(link.props.accessibilityRole).toBe('link');
  expect(link.props.accessibilityHint).toBe(t('opensBrowser'));
  await press(link);
  expect(mock.link).toHaveBeenCalledWith(localizedLink(url));
});
it('shows localized guidance when the browser cannot open a link', async () => {
  mock.link.mockRejectedValue(new Error('Private browser error'));
  const root = await render();
  await press(action(root, 'support'));
  await flush();
  expect(mock.alert).toHaveBeenLastCalledWith(t('linkFailed'), t('linkFailedHelp'));
});

it('consumes the last deletion confirmation only once even if invoked again after completion', async () => {
  const root = await render();
  await press(action(root, 'advancedSettings'));
  await press(action(root, 'deleteAllData'));
  for (let i = 0; i < 2; i++) await act(async () => mock.alert.mock.calls.at(-1)![2][1].onPress());
  const erase = mock.alert.mock.calls.at(-1)![2][1].onPress;
  await act(async () => {
    erase();
    erase();
  });
  await act(async () => erase());
  expect(repo.deleteAllData).toHaveBeenCalledOnce();
  expect(mock.app.refresh).toHaveBeenCalledExactlyOnceWith('deleted');
});
