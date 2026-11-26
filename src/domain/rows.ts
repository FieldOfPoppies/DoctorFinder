import { doneForOutcome, isOutcome, outcomeFromDone } from './outcome';
import type { DoctorRecord, DoctorRow, SortMode, UserEdits } from './types';
import { zeitenSortKey, type Weekday } from './zeiten';

export function makeRow(record: DoctorRecord, edits: UserEdits): DoctorRow {
  const outcome = isOutcome(edits.outcome) ? edits.outcome : outcomeFromDone(edits.done);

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
  };
}

export function sortRows(
  rows: readonly DoctorRow[],
  mode: SortMode,
  weekday?: Weekday | null,
): DoctorRow[] {
  const sorted = [...rows];

  if (mode === 'source') {
    return sorted;
  }

  if (mode === 'timeAsc' || mode === 'timeDesc') {
    const direction = mode === 'timeAsc' ? 1 : -1;
    return sorted
      .map((row, index) => ({ row, index, key: zeitenSortKey(row.zeiten, weekday) }))
      .sort((a, b) => {
        if (a.key === null && b.key === null) return a.index - b.index;
        if (a.key === null) return 1;
        if (b.key === null) return -1;
        return (a.key - b.key) * direction || a.index - b.index;
      })
      .map((item) => item.row);
  }

  const direction = mode === 'doneFirst' ? -1 : 1;
  return sorted.sort((a, b) => (Number(a.done) - Number(b.done)) * direction);
}
