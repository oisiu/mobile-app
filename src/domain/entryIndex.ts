import type { ActivityEntry, Entry } from './types';

type Index = {
  length: number;
  days: Map<string, ActivityEntry[]>;
  records: Map<string, Map<string, ActivityEntry>>;
  active: Map<string, Set<string>>;
};
const indexes = new WeakMap<ActivityEntry[], Index>();

function appendDay(days: Index['days'], entry: ActivityEntry) {
  const day = days.get(entry.localDate);
  if (day) day.push(entry);
  else days.set(entry.localDate, [entry]);
}

export function entryIndex(entries: ActivityEntry[]): Index {
  const cached = indexes.get(entries);
  if (cached?.length === entries.length) return cached;
  const index = emptyIndex();
  appendRecords(index, entries);
  indexes.set(entries, index);
  return index;
}

function emptyIndex(): Index {
  return { length: 0, days: new Map(), records: new Map(), active: new Map() };
}

function appendRecords(index: Index, entries: ActivityEntry[]) {
  const { days, records, active } = index;
  index.length += entries.length;
  for (const entry of entries) {
    const { habitId, localDate, value } = entry;
    appendDay(days, entry);
    let dates = records.get(habitId);
    if (!dates) {
      dates = new Map();
      records.set(habitId, dates);
    }
    const previous = dates.get(localDate);
    dates.set(localDate, previous ? { ...entry, value: previous.value + value } : entry);
    if (value) {
      let activity = active.get(habitId);
      if (!activity) {
        activity = new Set();
        active.set(habitId, activity);
      }
      activity.add(localDate);
    }
  }
}

// Build unrendered history one batch at a time. Only disjoint ranges may be combined.
// The current editable snapshot joins last, so intervening edits are included.
export function createHistoryBatch() {
  const index = emptyIndex();
  return {
    add: (entries: ActivityEntry[]) => appendRecords(index, entries),
    finish(current: ActivityEntry[]) {
      if (!index.length) return current;
      const prior = entryIndex(current);
      for (const [date, day] of prior.days) index.days.set(date, day);
      for (const [id, records] of prior.records) {
        const staged = index.records.get(id);
        if (!staged) index.records.set(id, records);
        else for (const [date, entry] of records) staged.set(date, entry);
      }
      for (const [id, dates] of prior.active) {
        const staged = index.active.get(id);
        if (!staged) index.active.set(id, dates);
        else for (const date of dates) staged.add(date);
      }
      return publishDays(index.days, index.records, index.active);
    },
  };
}

function unchanged(a: ActivityEntry & Partial<Entry>, b: ActivityEntry & Partial<Entry>) {
  return (
    a.id === b.id &&
    a.value === b.value &&
    a.updatedAt === b.updatedAt &&
    a.createdAt === b.createdAt &&
    a.occurredAt === b.occurredAt &&
    a.timezone === b.timezone
  );
}

function copyForWrite<T extends Map<string, ActivityEntry> | Set<string>>(
  prior: Map<string, T>,
  current: Map<string, T>,
  id: string,
  copy: (old: T | undefined) => T,
) {
  const existing = current.get(id);
  if (existing && existing !== prior.get(id)) return existing;
  const next = copy(existing);
  current.set(id, next);
  return next;
}

// SQLite guarantees one record per habit and day. Keep older snapshots readable during React transitions.
export function replaceEntryDays(entries: Entry[], changed: ReadonlySet<string>, replacements: Entry[]): Entry[];
export function replaceEntryDays(
  entries: ActivityEntry[],
  changed: ReadonlySet<string>,
  replacements: ActivityEntry[],
): ActivityEntry[];
export function replaceEntryDays(
  entries: ActivityEntry[],
  changed: ReadonlySet<string>,
  replacements: ActivityEntry[],
) {
  const prior = entryIndex(entries);
  const days = new Map(prior.days),
    records = new Map(prior.records),
    active = new Map(prior.active);
  const incoming: Index['days'] = new Map();
  for (const entry of replacements) appendDay(incoming, entry);
  for (const date of changed) {
    const before = days.get(date) ?? [],
      after = incoming.get(date) ?? [];
    if (after.length) days.set(date, after);
    else days.delete(date);
    const next = new Map(after.map(entry => [entry.habitId, entry]));
    for (const id of new Set([...before.map(entry => entry.habitId), ...next.keys()])) {
      const entry = next.get(id),
        old = prior.records.get(id)?.get(date);
      if (old && entry && unchanged(old, entry)) continue;
      const dates = copyForWrite(prior.records, records, id, previous => new Map(previous));
      if (entry) dates.set(date, entry);
      else dates.delete(date);
      if (!!old?.value === !!entry?.value) continue;
      const activity = copyForWrite(prior.active, active, id, previous => new Set(previous));
      if (entry?.value) activity.add(date);
      else activity.delete(date);
    }
  }
  return publishDays(days, records, active);
}

function publishDays(days: Index['days'], records: Index['records'], active: Index['active']) {
  let size = 0;
  for (const day of days.values()) size += day.length;
  const result = new Array<ActivityEntry>(size);
  let offset = 0;
  for (const day of days.values()) for (const entry of day) result[offset++] = entry;
  indexes.set(result, { length: result.length, days, records, active });
  return result;
}

// Share visible records and activity with the full index. Never expose a hidden day or habit.
export function createVisibleEntries(hidden: ReadonlySet<string>) {
  const snapshots = new WeakMap<ActivityEntry[], ActivityEntry[]>();
  const filteredDays = new WeakMap<ActivityEntry[], ActivityEntry[]>();
  return (entries: ActivityEntry[]) => {
    const cached = snapshots.get(entries);
    if (cached) return cached;
    const source = entryIndex(entries);
    const records = new Map(source.records),
      active = new Map(source.active),
      days: Index['days'] = new Map();
    for (const id of hidden) {
      records.delete(id);
      active.delete(id);
    }
    for (const [date, day] of source.days) {
      let visible = filteredDays.get(day);
      if (!visible) {
        visible = day.some(entry => hidden.has(entry.habitId)) ? day.filter(entry => !hidden.has(entry.habitId)) : day;
        filteredDays.set(day, visible);
      }
      if (visible.length) days.set(date, visible);
    }
    const result = publishDays(days, records, active);
    snapshots.set(entries, result);
    return result;
  };
}
