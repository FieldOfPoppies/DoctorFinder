import { doneForOutcome, outcomeFromDone, storedOutcome, supportsWeekdayFilter } from './outcome';
import type { DoctorRecord, DoctorRow, SortMode, UserEdits } from './types';
import { parseZeitenRanges, zeitenSortKey, type Weekday, type ZeitEntry, type ZeitRange } from './zeiten';

export function makeRow(record: DoctorRecord, edits: UserEdits): DoctorRow {
  const outcome = storedOutcome(edits.outcome) ?? outcomeFromDone(edits.done);

  return {
    id: record.id,
    name: record.name,
    address: record.address,
    phone: record.phone,
    specialty: record.specialty,
    zeiten: edits.timesOverride ?? record.sourceTimes,
    notes: edits.notes,
    done: doneForOutcome(outcome),
    outcome,
    ...(outcome === 'waitlist' && edits.waitlistCall === true ? { waitlistCall: true } : {}),
  };
}

export interface ScoreCounts {
  called: number;
  waitlist: number;
  appointment: number;
  remaining: number;
}

type PhoneClock = { weekday: string | undefined; minute: number };

export function isReachableToday(
  row: DoctorRow,
  now: PhoneClock,
  entriesFor: (value: string) => readonly ZeitRange[] = parseZeitenRanges,
): boolean {
  return supportsWeekdayFilter(row.outcome) && entriesFor(row.zeiten).some(
    (range) => range.weekday === now.weekday && range.end > now.minute,
  );
}

export function scoreCounts(
  rows: readonly DoctorRow[],
  now: PhoneClock,
  entriesFor: (value: string) => readonly ZeitRange[] = parseZeitenRanges,
): ScoreCounts {
  const counts: ScoreCounts = { called: 0, waitlist: 0, appointment: 0, remaining: 0 };
  for (const row of rows) {
    if (row.outcome !== 'none') counts.called += 1;
    if (row.outcome === 'waitlist') counts.waitlist += 1;
    if (row.outcome === 'appointment') counts.appointment += 1;
    if (isReachableToday(row, now, entriesFor)) counts.remaining += 1;
  }
  return counts;
}

export function sortRows(
  rows: readonly DoctorRow[],
  mode: SortMode,
  weekday?: Weekday | null,
  entriesFor?: (value: string) => readonly ZeitEntry[],
  currentIds: ReadonlySet<string> = new Set(),
): DoctorRow[] {
  const currentFirst = weekday
    ? (a: DoctorRow, b: DoctorRow) => Number(currentIds.has(b.id)) - Number(currentIds.has(a.id))
    : () => 0;

  if (mode === 'source') {
    return [...rows].sort(currentFirst);
  }

  if (mode === 'timeAsc' || mode === 'timeDesc') {
    const direction = mode === 'timeAsc' ? 1 : -1;
    return rows
      .map((row, index) => ({
        row,
        index,
        key: weekday && !supportsWeekdayFilter(row.outcome)
          ? null
          : zeitenSortKey(row.zeiten, weekday, entriesFor?.(row.zeiten)),
      }))
      .sort((a, b) => currentFirst(a.row, b.row) || (
        a.key === null && b.key === null ? a.index - b.index
          : a.key === null ? 1
            : b.key === null ? -1
              : (a.key - b.key) * direction || a.index - b.index
      ))
      .map((item) => item.row);
  }

  const direction = mode === 'doneFirst' ? -1 : 1;
  return [...rows].sort((a, b) => currentFirst(a, b) || (Number(a.done) - Number(b.done)) * direction);
}
