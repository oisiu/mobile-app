import { exportEntriesCsv, selectExportCategory } from '@/domain/export';
import { fileChunks, saveBackup } from './backupFile';
import { assertInlineImportSize, MAX_INLINE_IMPORT_BYTES } from '@/domain/import';
import { useApp } from '@/features/AppProvider';
import { t } from '@/i18n';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import { clearTransferCache } from './transferCache';

export type ExportKind = 'json' | 'csv';
// Each native alert owns its callbacks, even when a later operation has started.
function confirmation(
  title: string,
  message: string,
  cancel: () => void,
  accept: () => void,
  label: string,
  destructive = false,
) {
  let answered = false;
  const once = (action: () => void) => () => {
    if (answered) return;
    answered = true;
    return action();
  };
  Alert.alert(
    title,
    message,
    [
      { text: t('cancel'), style: 'cancel', onPress: once(cancel) },
      { text: label, style: destructive ? 'destructive' : 'default', onPress: once(accept) },
    ],
    { cancelable: false },
  );
}

export function useSettingsData() {
  const { repo, refresh, habits, entries, gaps } = useApp();
  const [processed, setProcessed] = useState(0);
  const [deleting, setDeleting] = useState(false),
    deletePending = useRef(false);
  const [exportScope, setExportScope] = useState<string[] | null>(null);
  const [exportKind, setExportKind] = useState<ExportKind | null>(null);
  const [exporting, setExporting] = useState(false),
    exportPending = useRef(false);
  const [importing, setImporting] = useState(false),
    importPending = useRef(false);
  const exportRoots = habits
    .filter(habit => habit.parentId === null && !habit.isGeneral)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const blocked = () => !repo || exportPending.current || importPending.current || deletePending.current;
  const openExport = (kind: ExportKind) => {
    if (blocked()) return;
    Keyboard.dismiss();
    setExportScope(null);
    setExportKind(kind);
  };
  const closeExport = () => {
    if (!exportPending.current) setExportKind(null);
  };
  const cancelExport = () => setExportKind(null);
  const toggleExportScope = (id: string | null) => {
    if (exportPending.current) return;
    if (id === null) setExportScope(null);
    else
      setExportScope(current =>
        current?.includes(id) ? current.filter(value => value !== id) : [...(current ?? []), id],
      );
  };
  const deleteData = () => {
    if (!repo || gaps?.length || blocked()) return;
    deletePending.current = true;
    Keyboard.dismiss();
    setDeleting(true);
    const finish = () => {
      deletePending.current = false;
      setDeleting(false);
    };
    const erase = async () => {
      try {
        await clearTransferCache();
        await repo.deleteAllData();
        await refresh('deleted');
        Alert.alert(t('deleteDataSuccess'));
      } catch {
        Alert.alert(t('deleteDataFailed'), t('deleteDataFailedHelp'));
      } finally {
        finish();
      }
    };
    const final = () =>
      confirmation(
        t('deleteDataFinal'),
        t('deleteDataFinalHelp', {
          habits: habits.filter(habit => !habit.isGeneral).length,
          entries: entries.length,
        }),
        finish,
        () => void erase(),
        t('deleteAllData'),
        true,
      );
    const second = () =>
      confirmation(t('deleteDataSecond'), t('deleteDataSecondHelp'), finish, final, t('continueDelete'), true);
    confirmation(t('deleteDataFirst'), t('deleteDataFirstHelp'), finish, second, t('continueDelete'), true);
  };
  const share = async (kind: ExportKind) => {
    if (!repo || blocked()) return;
    exportPending.current = true;
    setExporting(true);
    try {
      await clearTransferCache();
      try {
        const uri = `${FileSystem.cacheDirectory}oisiu-export.${kind}`;
        if (gaps?.length || entries.length >= 1000 || habits.length >= 1000)
          await saveBackup(uri, repo, exportScope, kind, setProcessed);
        else {
          const snapshot = await repo.export(),
            data = selectExportCategory(snapshot, exportScope);
          const content = kind === 'json' ? JSON.stringify(data, null, 2) : exportEntriesCsv(data);
          await FileSystem.writeAsStringAsync(uri, content);
        }
        await Sharing.shareAsync(uri, { mimeType: kind === 'json' ? 'application/json' : 'text/csv' });
      } finally {
        await clearTransferCache();
      }
    } catch {
      Alert.alert(t('exportFailed'), t('exportFailedHelp'));
    } finally {
      exportPending.current = false;
      setProcessed(0);
      setExporting(false);
      setExportKind(null);
    }
  };
  const importJson = async () => {
    if (!repo || gaps?.length || blocked()) return;
    importPending.current = true;
    setImporting(true);
    let staged: Awaited<ReturnType<typeof repo.stageBackup>> | undefined;
    const finish = () => {
      importPending.current = false;
      setProcessed(0);
      setImporting(false);
    };
    try {
      await clearTransferCache();
      const parsed = await (async () => {
        try {
          const result = await DocumentPicker.getDocumentAsync({
            type: 'application/json',
            copyToCacheDirectory: true,
          });
          if (result.canceled) return;
          const { size, uri } = result.assets[0];
          if (size === undefined || size > MAX_INLINE_IMPORT_BYTES) {
            staged = await repo.stageBackup(fileChunks(uri), setProcessed);
            return staged;
          }
          assertInlineImportSize(size);
          const raw = await FileSystem.readAsStringAsync(result.assets[0].uri);
          assertInlineImportSize(raw.length);
          return JSON.parse(raw.replace(/^\uFEFF/, ''));
        } finally {
          await clearTransferCache();
        }
      })();
      if (parsed === undefined) {
        finish();
        return;
      }
      const cancel = async () => {
        try {
          await staged?.discard();
        } catch {
          Alert.alert(t('fileReadFailed'), t('fileReadHelp'));
        } finally {
          finish();
        }
      };
      const restore = async () => {
        try {
          if (staged) await staged.commit();
          else await repo.import(parsed);
          try {
            await refresh('restore');
            Alert.alert(t('importComplete'));
          } catch {
            Alert.alert(t('importComplete'), t('importRefreshHelp'));
          }
        } catch {
          Alert.alert(t('importRejected'), t('importFailedHelp'));
        } finally {
          finish();
        }
      };
      confirmation(
        t('importConfirm'),
        t('importSummary', {
          habits: staged?.habits ?? parsed.habits?.length ?? 0,
          entries: staged?.entries ?? parsed.entries?.length ?? 0,
        }),
        cancel,
        restore,
        t('importAction'),
      );
    } catch {
      await staged?.discard().catch(() => {});
      finish();
      Alert.alert(t('fileReadFailed'), t('fileReadHelp'));
    }
  };
  return {
    transferProgress: processed ? t('transferProgress', { count: processed }) : null,
    unavailable: !repo,
    exportRoots,
    exportKind,
    exportScope,
    exporting,
    importing,
    deleting,
    openExport,
    closeExport,
    cancelExport,
    toggleExportScope,
    share,
    importJson,
    deleteData,
  };
}
