import type { HabitRepository } from '@/data/repository';
import { createHistoryBatch } from '@/domain/entryIndex';
import type { ActivityEntry } from '@/domain/types';
import { addDays } from '@/utils/dates';

export type DateRange = { from: string; to: string };
export function covered(gaps: readonly DateRange[] | undefined, from: string, to = from) {
  return !gaps?.some(gap => gap.from <= to && gap.to >= from);
}

const firstDate = '0000-01-01';
const batchDays = 90;

// Only the serialized provider queue calls step. Each gap is inclusive and sorted oldest first.
export function createHistoryLoader(repo: HabitRepository, latest: string) {
  let gaps: DateRange[] = [{ from: firstDate, to: latest }];
  let published = gaps;
  let batch = createHistoryBatch();
  const requests = new Set<DateRange>();
  const request = (range: DateRange) => {
    requests.add(range);
    return () => {
      requests.delete(range);
    };
  };
  function flush(entries: ActivityEntry[]) {
    const next = batch.finish(entries);
    batch = createHistoryBatch();
    published = gaps;
    return { entries: next, gaps };
  }
  async function step(entries: ActivityEntry[]) {
    // A visible day or short viewport takes precedence over a multi-year chart.
    const outstanding = [...requests].reverse().filter(range => !covered(published, range.from, range.to));
    const wanted = outstanding.find(range => range.from >= addDays(range.to, 1 - batchDays)) ?? outstanding[0];
    if (wanted && covered(gaps, wanted.from, wanted.to)) return flush(entries);
    const gap = wanted
      ? [...gaps].reverse().find(item => item.from <= wanted.to && item.to >= wanted.from)!
      : gaps[gaps.length - 1];
    const to = wanted && wanted.to < gap.to ? wanted.to : gap.to;
    const start = to < '0000-04-01' ? firstDate : addDays(to, 1 - batchDays);
    const from = start < gap.from ? gap.from : start;
    const rows = await repo.activity(from, to);
    // The date index lets us skip arbitrarily long stretches without records.
    const previous = from > gap.from ? await repo.lastEntryThrough(addDays(from, -1)) : null;
    const remainder: DateRange[] = [];
    if (previous && previous >= gap.from) remainder.push({ from: gap.from, to: previous });
    if (to < gap.to) remainder.push({ from: addDays(to, 1), to: gap.to });
    gaps = gaps.flatMap(item => (item === gap ? remainder : [item]));
    batch.add(rows);
    if (
      !gaps.length ||
      [...requests].some(range => !covered(published, range.from, range.to) && covered(gaps, range.from, range.to))
    )
      return flush(entries);
    return null;
  }
  return { gaps, request, step, flush };
}
