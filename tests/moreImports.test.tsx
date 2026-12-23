import { mock, data, repo, render, action, press, flush } from './moreHarness';
import { act } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { t } from '../src/i18n';
import { MAX_INLINE_IMPORT_BYTES } from '../src/domain/import';

it('leaves data unchanged when the document picker is canceled', async () => {
  mock.pick.mockResolvedValue({ canceled: true });
  const root = await render();
  await press(action(root, 'importJson'));
  expect(mock.read).not.toHaveBeenCalled();
  expect(repo.import).not.toHaveBeenCalled();
  expect(mock.alert).not.toHaveBeenCalled();
});
it.each(['picker', 'size', 'contents', 'json'])('rejects unreadable imports: %s', async stage => {
  if (stage === 'picker') mock.pick.mockRejectedValue(new Error('Private file error'));
  if (stage === 'size')
    mock.pick.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///large.json', size: MAX_INLINE_IMPORT_BYTES + 1 }],
    });
  if (stage === 'contents') mock.read.mockResolvedValue(' '.repeat(MAX_INLINE_IMPORT_BYTES + 1));
  if (stage === 'json') mock.read.mockResolvedValue('{broken');
  const root = await render();
  await press(action(root, 'importJson'));
  expect(repo.import).not.toHaveBeenCalled();
  expect(mock.alert).toHaveBeenLastCalledWith(t('fileReadFailed'), t('fileReadHelp'));
  if (stage === 'size') expect(mock.read).not.toHaveBeenCalled();
});
it('imports only after confirmation and refreshes the visible data', async () => {
  const root = await render();
  await press(action(root, 'importJson'));
  expect(repo.import).not.toHaveBeenCalled();
  await act(async () => {
    await mock.alert.mock.calls.at(-1)![2][1].onPress();
  });
  expect(repo.import).toHaveBeenCalledWith(data);
  expect(mock.app.refresh).toHaveBeenCalledOnce();
  expect(mock.alert).toHaveBeenLastCalledWith(t('importComplete'));
});
it('handles empty import summaries and rejected merges', async () => {
  mock.read.mockResolvedValue('{}');
  repo.import.mockRejectedValue(new Error('Private validation detail'));
  const root = await render();
  await press(action(root, 'importJson'));
  expect(mock.alert.mock.calls[0][1]).toBe(t('importSummary', { habits: 0, entries: 0 }));
  await act(async () => {
    await mock.alert.mock.calls.at(-1)![2][1].onPress();
  });
  expect(mock.app.refresh).not.toHaveBeenCalled();
  expect(mock.alert).toHaveBeenLastCalledWith(t('importRejected'), t('importFailedHelp'));
});
it('guards imports from picker through confirmation and pending write, then permits retry', async () => {
  let complete!: () => void;
  repo.import.mockReturnValue(
    new Promise<void>(resolve => {
      complete = resolve;
    }),
  );
  const root = await render();
  await press(action(root, 'importJson'));
  await press(action(root, 'importJson'));
  expect(mock.pick).toHaveBeenCalledOnce();
  expect(action(root, 'importJson').props.disabled).toBe(true);
  await press(action(root, 'exportJson'));
  expect(action(root, 'exportSelected')).toBeUndefined();
  const confirm = mock.alert.mock.calls.at(-1)![2][1].onPress;
  await act(async () => {
    void confirm();
    void confirm();
  });
  expect(repo.import).toHaveBeenCalledOnce();
  await act(async () => complete());
  expect(action(root, 'importJson').props.disabled).toBe(false);
  await press(action(root, 'importJson'));
  expect(mock.pick).toHaveBeenCalledTimes(2);
  await act(async () => mock.alert.mock.calls.at(-1)![2][0].onPress());
  expect(action(root, 'importJson').props.disabled).toBe(false);
});
it('blocks import while the repository is unavailable', async () => {
  mock.app.repo = null;
  const root = await render();
  await press(action(root, 'importJson'));
  expect(mock.pick).not.toHaveBeenCalled();
  expect(action(root, 'importJson').props.disabled).toBe(true);
});

it.each(['success', 'cancel', 'size', 'read', 'json', 'picker'])(
  'cleans picker cache before any confirmation after %s',
  async stage => {
    if (stage === 'cancel') mock.pick.mockResolvedValue({ canceled: true });
    if (stage === 'size')
      mock.pick.mockResolvedValue({
        canceled: false,
        assets: [{ uri: 'file:///cache/DocumentPicker/large.json', size: MAX_INLINE_IMPORT_BYTES + 1 }],
      });
    if (stage === 'read') mock.read.mockRejectedValue(new Error('Private read failure'));
    if (stage === 'json') mock.read.mockResolvedValue('{broken');
    if (stage === 'picker') mock.pick.mockRejectedValue(new Error('Private picker failure'));
    const root = await render();
    await press(action(root, 'importJson'));
    expect(mock.remove).toHaveBeenCalledTimes(6);
    expect(mock.remove).toHaveBeenLastCalledWith('file:///cache/DocumentPicker', { idempotent: true });
    expect(mock.remove.mock.invocationCallOrder.at(-1)).toBeGreaterThan(mock.pick.mock.invocationCallOrder[0]);
    if (stage === 'success')
      expect(mock.alert.mock.invocationCallOrder[0]).toBeGreaterThan(mock.remove.mock.invocationCallOrder.at(-1)!);
    expect(mock.remove.mock.calls.every(([uri]) => uri.startsWith('file:///cache/'))).toBe(true);
  },
);
it('clears old transfer files before deleting habits and reports cleanup failure', async () => {
  mock.remove.mockRejectedValue(new Error('Private filesystem failure'));
  const root = await render();
  await press(action(root, 'advancedSettings'));
  await press(action(root, 'deleteAllData'));
  for (let step = 0; step < 3; step++) await act(async () => mock.alert.mock.calls.at(-1)![2][1].onPress());
  await flush();
  expect(repo.deleteAllData).not.toHaveBeenCalled();
  expect(mock.alert).toHaveBeenLastCalledWith(t('deleteDataFailed'), t('deleteDataFailedHelp'));
  mock.remove.mockResolvedValue(undefined);
  await press(action(root, 'deleteAllData'));
  for (let step = 0; step < 3; step++) await act(async () => mock.alert.mock.calls.at(-1)![2][1].onPress());
  await flush();
  expect(repo.deleteAllData).toHaveBeenCalledOnce();
  expect(mock.remove.mock.invocationCallOrder.at(-1)).toBeLessThan(repo.deleteAllData.mock.invocationCallOrder[0]);
});
it.each(['import', 'export'])('reports cleanup failure without claiming %s success', async operation => {
  mock.remove
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce(undefined)
    .mockRejectedValue(new Error('Private cleanup error'));
  const root = await render();
  if (operation === 'import') {
    await press(action(root, 'importJson'));
    expect(repo.import).not.toHaveBeenCalled();
    expect(mock.alert).toHaveBeenLastCalledWith(t('fileReadFailed'), t('fileReadHelp'));
  } else {
    await press(action(root, 'exportJson'));
    await press(action(root, 'exportSelected'));
    expect(mock.alert).toHaveBeenLastCalledWith(t('exportFailed'), t('exportFailedHelp'));
  }
});

it.each(['cancel', 'commit', 'refresh failure'])(
  'streams a large backup before confirmation and handles %s',
  async outcome => {
    const staged = { habits: 2, entries: 30000, commit: vi.fn(), discard: vi.fn().mockResolvedValue(undefined) };
    mock.pick.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///large.json', size: MAX_INLINE_IMPORT_BYTES + 1 }],
    });
    const bytes = new TextEncoder().encode('á🌎a');
    for (const byte of bytes) mock.bytes.mockResolvedValueOnce(Uint8Array.of(byte));
    mock.bytes.mockResolvedValue(new Uint8Array());
    let text = '';
    repo.stageBackup.mockImplementation(async (chunks: AsyncIterable<string>, progress: (count: number) => void) => {
      for await (const chunk of chunks) text += chunk;
      progress(staged.entries);
      return staged;
    });
    if (outcome === 'refresh failure') mock.app.refresh = vi.fn().mockRejectedValue(new Error('read failed'));
    const root = await render();
    await press(action(root, 'importJson'));
    expect(text).toBe('á🌎a');
    expect(mock.read).not.toHaveBeenCalled();
    expect(mock.close).toHaveBeenCalledOnce();
    expect(staged.commit).not.toHaveBeenCalled();
    const [, summary, buttons] = mock.alert.mock.calls.at(-1)!;
    expect(summary).toBe(t('importSummary', { habits: 2, entries: 30000 }));
    await act(async () => buttons[outcome === 'cancel' ? 0 : 1].onPress());
    if (outcome === 'cancel') {
      expect(staged.discard).toHaveBeenCalledOnce();
      expect(staged.commit).not.toHaveBeenCalled();
    } else {
      expect(staged.commit).toHaveBeenCalledOnce();
      expect(mock.app.refresh).toHaveBeenCalledWith('restore');
      if (outcome === 'refresh failure')
        expect(mock.alert).toHaveBeenLastCalledWith(t('importComplete'), t('importRefreshHelp'));
    }
  },
);

it('ignores a stale confirmation when a second file is awaiting import', async () => {
  const root = await render();
  await press(action(root, 'importJson'));
  const buttons = mock.alert.mock.calls.at(-1)![2];
  await act(async () => buttons[0].onPress());
  await press(action(root, 'importJson'));
  await act(async () => buttons[1].onPress());
  expect(repo.import).not.toHaveBeenCalled();
  expect(action(root, 'importJson').props.disabled).toBe(true);
});

it('preserves embedded Unicode at read boundaries and rejects malformed UTF-8', async () => {
  const { fileChunks } = await import('../src/features/settings/backupFile');
  const collect = async () => {
    let text = '';
    for await (const chunk of fileChunks('file:///large.json')) text += chunk;
    return text;
  };
  const encoder = new TextEncoder();
  mock.bytes
    .mockResolvedValueOnce(encoder.encode('\uFEFF{"name":"test'))
    .mockResolvedValueOnce(encoder.encode('\uFEFFend"}'))
    .mockResolvedValue(new Uint8Array());
  expect(await collect()).toBe('{"name":"test\uFEFFend"}');
  mock.bytes.mockResolvedValueOnce(Uint8Array.of(0xff, 0x61));
  await expect(collect()).rejects.toThrow();
  expect(mock.close).toHaveBeenCalledTimes(2);
});
