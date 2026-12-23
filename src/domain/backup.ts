import { exportEntriesCsv } from './export';
import { MAX_INLINE_IMPORT_BYTES, validateImport } from './import';
import type { Entry, ExportData } from './types';

export async function writeBackup(
  header: ExportData,
  pages: AsyncIterable<Entry[]>,
  kind: 'json' | 'csv',
  write: (text: string) => Promise<void>,
  progress: (count: number) => void,
) {
  const json = kind === 'json';
  const prefix = json
    ? JSON.stringify({ ...header, entries: undefined }).slice(0, -1) + ',"entries":['
    : exportEntriesCsv(header);
  await write(prefix);
  let count = 0;
  for await (const entries of pages) {
    if (!entries.length) continue;
    if (json) await write((count ? ',' : '') + JSON.stringify(entries).slice(1, -1));
    else {
      const csv = exportEntriesCsv({ ...header, entries });
      await write(csv.slice(csv.indexOf('\n')));
    }
    count += entries.length;
    progress(count);
  }
  if (json) await write(']}');
}

// Keep the envelope for JSON.parse and remove only the top-level entries array's
// contents. Strings and nested objects may contain any of the delimiters.
export async function readBackup(
  chunks: AsyncIterable<string>,
  stage: (page: Entry[]) => Promise<void>,
  progress: (count: number) => void,
) {
  let header = '',
    item = '',
    keyStart = 0,
    depth = 0,
    quoted = false,
    escaped = false,
    inEntries = false,
    found = false;
  let page: Entry[] = [],
    count = 0,
    pageSize = 0;
  async function flush() {
    await stage(page);
    count += page.length;
    progress(count);
    page = [];
    pageSize = 0;
  }
  for await (const chunk of chunks) {
    let start = 0;
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (quoted) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') quoted = false;
        continue;
      }
      if (ch === '"') {
        if (depth === 1) keyStart = header.length + i - start;
        quoted = true;
      } else if (ch === '[' || ch === '{') {
        if (depth === 1 && ch === '[') {
          header += chunk.slice(start, i + 1);
          start = i + 1;
          const key = header.slice(keyStart, header.lastIndexOf('"') + 1);
          if (key && JSON.parse(key) === 'entries') {
            if (found) throw new Error('Duplicate entries array');
            found = inEntries = true;
          }
        }
        depth++;
      } else {
        if (inEntries && depth === 2 && (ch === ',' || ch === ']')) {
          item += chunk.slice(start, i);
          if (item.length > MAX_INLINE_IMPORT_BYTES) throw new Error('Oversized entry');
          if (ch === ',' || count || page.length || item.trim()) {
            page.push(JSON.parse(item));
            pageSize += item.length;
            if (page.length === 250 || pageSize >= 262144) await flush();
          }
          item = '';
          start = i + 1;
          if (ch === ']') {
            header += ']';
            inEntries = false;
          }
        }
        if (ch === ']' || ch === '}') depth--;
      }
    }
    if (inEntries) item += chunk.slice(start);
    else header += chunk.slice(start);
    if (item.length > MAX_INLINE_IMPORT_BYTES || header.length > MAX_INLINE_IMPORT_BYTES)
      throw new Error('Oversized backup metadata');
  }
  if (!found || inEntries || depth || quoted) throw new Error('Incomplete backup');
  const data = validateImport(JSON.parse(header));
  if (data.entries.length) throw new Error('Invalid entries array');
  if (page.length) await flush();
  return { data, count };
}
