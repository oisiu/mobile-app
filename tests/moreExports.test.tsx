import { mock, data, repo, render, action, press } from './moreHarness';
import { act } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { t } from '../src/i18n';

it.each(['json', 'csv'] as const)('exports %s only after explicit user action', async kind => {
  const root = await render();
  expect(repo.export).not.toHaveBeenCalled();
  expect(mock.share).not.toHaveBeenCalled();
  await press(action(root, kind === 'json' ? 'exportJson' : 'exportCsv'));
  await press(action(root, 'exportSelected'));
  const [uri, content] = mock.write.mock.calls[0];
  expect(uri).toBe(`file:///cache/oisiu-export.${kind}`);
  if (kind === 'json') expect(JSON.parse(content)).toEqual(data);
  else expect(content).toContain('entry,2026-01-01,UTC,number,0,"Read ""books"" / Pages"');
  expect(mock.share).toHaveBeenCalledWith(uri, { mimeType: kind === 'json' ? 'application/json' : 'text/csv' });
});
it.each(['export', 'write', 'share'])('shows localized guidance when %s fails', async stage => {
  (stage === 'export' ? repo.export : stage === 'write' ? mock.write : mock.share).mockRejectedValue(
    new Error('Private transfer error'),
  );
  const root = await render();
  await press(action(root, 'exportJson'));
  await press(action(root, 'exportSelected'));
  expect(mock.alert).toHaveBeenLastCalledWith(t('exportFailed'), t('exportFailedHelp'));
});
it('does not export or delete before the repository is ready', async () => {
  mock.app.repo = null;
  const root = await render();
  await press(action(root, 'exportJson'));
  await press(action(root, 'advancedSettings'));
  await press(action(root, 'deleteAllData'));
  expect(repo.export).not.toHaveBeenCalled();
  expect(mock.alert).not.toHaveBeenCalled();
  expect(action(root, 'deleteAllData').props.disabled).toBe(true);
});
it.each(['json', 'csv'] as const)('exports only the chosen category as %s and can return to all habits', async kind => {
  const other = {
      id: 'other',
      parentId: null,
      name: 'Other',
      type: 'number',
      sortOrder: 0,
      emoji: '',
      archivedAt: '2025-01-01',
    },
    rootHabit = { ...data.habits[0], sortOrder: 1, emoji: '', isHidden: true };
  mock.app.habits = [rootHabit, other, data.habits[1]];
  repo.export.mockResolvedValue({
    ...data,
    habits: [...data.habits, other],
    entries: [...data.entries, { ...data.entries[0], id: 'otherEntry', habitId: 'other' }],
  });
  const root = await render();
  await press(action(root, kind === 'json' ? 'exportJson' : 'exportCsv'));
  const radios = () =>
    root.findAll(node => (node.type as unknown) === 'TouchableOpacity' && node.props.accessibilityRole === 'checkbox');
  expect(radios().map(node => node.props.accessibilityLabel)).toEqual([
    t('exportAllHabits'),
    ` Other (${t('exportArchived')})`,
    ' Read "books"',
  ]);
  await press(radios()[2]);
  await press(action(root, 'exportSelected'));
  const content = mock.write.mock.calls[0][1];
  if (kind === 'json') {
    const selected = JSON.parse(content);
    expect(selected.habits.map((h: { id: string }) => h.id)).toEqual(['root', 'child']);
    expect(selected.entries).toEqual(data.entries);
  } else {
    expect(content).toContain('Pages');
    expect(content).not.toContain('otherEntry');
  }
  await press(action(root, 'exportJson'));
  await press(radios()[0]);
  await press(action(root, 'exportSelected'));
  expect(JSON.parse(mock.write.mock.calls[1][1]).habits).toHaveLength(3);
});
it.each(['back', 'escape', 'outside'] as const)(
  'blocks repeated exports and %s dismissal until sharing finishes',
  async method => {
    let complete!: () => void;
    mock.share.mockReturnValue(
      new Promise<void>(resolve => {
        complete = resolve;
      }),
    );
    const root = await render();
    await act(async () => {
      action(root, 'exportJson').props.onPress();
    });
    await act(async () => {
      void action(root, 'exportSelected').props.onPress();
    });
    await press(action(root, 'exportCsv'));
    expect(repo.export).toHaveBeenCalledOnce();
    expect(
      root.find(
        node => (node.type as unknown) === 'TouchableOpacity' && node.props.accessibilityLabel === t('exportSelected'),
      ).props.disabled,
    ).toBe(true);
    expect(action(root, 'exportJson').props.disabled).toBe(true);
    const activeModal = root.findAll(node => (node.type as unknown) === 'Modal').find(node => node.props.visible)!;
    await act(async () => {
      if (method === 'back') activeModal.props.onRequestClose();
      else if (method === 'escape')
        activeModal.find(node => node.props.accessibilityViewIsModal).props.onAccessibilityEscape();
      else activeModal.findAll(node => (node.type as unknown) === 'Pressable')[0].props.onPress();
    });
    expect(
      root.find(
        node => (node.type as unknown) === 'TouchableOpacity' && node.props.accessibilityLabel === t('exportSelected'),
      ).props.disabled,
    ).toBe(true);
    expect(activeModal.props.visible).toBe(true);
    expect(repo.export).toHaveBeenCalledOnce();
    await act(async () => complete());
    expect(action(root, 'exportSelected')).toBeUndefined();
  },
);
it('reports a stale category selection without exporting other habits', async () => {
  mock.app.habits = [{ ...data.habits[0], sortOrder: 0, emoji: '' }];
  const root = await render();
  await press(action(root, 'exportJson'));
  await press(
    root.find(
      node =>
        (node.type as unknown) === 'TouchableOpacity' &&
        node.props.accessibilityRole === 'checkbox' &&
        node.props.accessibilityLabel === ' Read "books"',
    ),
  );
  repo.export.mockResolvedValue({ ...data, habits: [], entries: [] });
  await press(action(root, 'exportSelected'));
  expect(mock.write).not.toHaveBeenCalled();
  expect(mock.alert).toHaveBeenLastCalledWith(t('exportFailed'), t('exportFailedHelp'));
});

it('allows multiple categories, blocks an empty selection and cancels without exporting', async () => {
  mock.app.habits = [
    { ...data.habits[0], emoji: '' },
    { id: 'other', parentId: null, name: 'Other', emoji: '', sortOrder: 1 },
  ];
  repo.export.mockResolvedValue({ ...data, habits: [...data.habits, { id: 'other', parentId: null, name: 'Other' }] });
  const root = await render();
  expect(action(root, 'exportScope')).toBeUndefined();
  await press(action(root, 'exportJson'));
  const choices = () =>
    root.findAll(node => (node.type as unknown) === 'TouchableOpacity' && node.props.accessibilityRole === 'checkbox');
  await press(choices()[1]);
  await press(choices()[1]);
  expect(action(root, 'exportSelected').props.disabled).toBe(true);
  await press(choices()[1]);
  await press(choices()[2]);
  await press(action(root, 'exportSelected'));
  expect(JSON.parse(mock.write.mock.calls[0][1]).habits).toHaveLength(3);
  await press(action(root, 'exportCsv'));
  await press(action(root, 'cancel'));
  expect(repo.export).toHaveBeenCalledOnce();
});

it.each(['json', 'csv'] as const)('retains the %s export during sharing and removes it afterward', async kind => {
  let complete!: () => void;
  mock.share.mockReturnValue(
    new Promise<void>(resolve => {
      complete = resolve;
    }),
  );
  const root = await render();
  await press(action(root, kind === 'json' ? 'exportJson' : 'exportCsv'));
  await act(async () => {
    void action(root, 'exportSelected').props.onPress();
  });
  expect(mock.remove).toHaveBeenCalledTimes(3);
  await act(async () => complete());
  expect(mock.remove).toHaveBeenCalledTimes(6);
  expect(mock.remove).toHaveBeenCalledWith(`file:///cache/oisiu-export.${kind}`, { idempotent: true });
});
it.each(['write', 'share'])('removes a potentially partial export when %s fails', async stage => {
  (stage === 'write' ? mock.write : mock.share).mockRejectedValue(new Error('Private failure'));
  const root = await render();
  await press(action(root, 'exportJson'));
  await press(action(root, 'exportSelected'));
  expect(mock.remove).toHaveBeenCalledTimes(6);
});

it('streams history during startup, closing the file before sharing', async () => {
  mock.app.gaps = [{ from: '2020-01-01', to: '2021-01-01' }];
  repo.exportBackup.mockImplementation(async (_scope, _kind, write, progress) => {
    await write('📖');
    progress(500);
  });
  const root = await render();
  await press(action(root, 'exportJson'));
  await press(action(root, 'exportSelected'));
  expect(repo.export).not.toHaveBeenCalled();
  expect(mock.writeBytes).toHaveBeenCalledWith(new TextEncoder().encode('📖'));
  expect(mock.close.mock.invocationCallOrder[0]).toBeLessThan(mock.share.mock.invocationCallOrder[0]);
});
