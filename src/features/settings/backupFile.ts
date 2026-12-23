import type { HabitRepository } from '@/data/repository';

// Keep UTF-8 state across reads so only the file prefix can be a byte order mark.
export async function* fileChunks(uri: string) {
  const { File, FileMode } = await import('expo-file-system');
  const handle = new File(uri).open(FileMode.ReadOnly);
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    for (;;) {
      const bytes = await handle.readBytes(65536);
      if (!bytes.length) break;
      const text = decoder.decode(bytes, { stream: true });
      if (text) yield text;
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  } finally {
    handle.close();
  }
}

export async function saveBackup(
  uri: string,
  repo: HabitRepository,
  scope: string[] | null,
  kind: 'json' | 'csv',
  progress: (count: number) => void,
) {
  const { File, FileMode } = await import('expo-file-system');
  const file = new File(uri);
  file.create({ overwrite: true });
  const handle = file.open(FileMode.WriteOnly);
  try {
    const encoder = new TextEncoder();
    await repo.exportBackup(scope, kind, text => handle.writeBytes(encoder.encode(text)), progress);
  } finally {
    handle.close();
  }
}
