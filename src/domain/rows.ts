import type { DoctorRecord, DoctorRow, SortMode, UserEdits } from './types';

export function makeRow(record: DoctorRecord, edits: UserEdits): DoctorRow {
  return {
    id: record.id,
    name: record.name,
    address: record.address,
    phone: record.phone,
    specialty: record.specialty,
    zeiten: edits.timesOverride ?? record.sourceTimes,
    notes: edits.notes,
    done: edits.done,
  };
}

export function sortRows(rows: readonly DoctorRow[], mode: SortMode): DoctorRow[] {
  const sorted = [...rows];

  if (mode === 'source') {
    return sorted;
  }

  const direction = mode === 'doneFirst' ? -1 : 1;
  return sorted.sort((a, b) => (Number(a.done) - Number(b.done)) * direction);
}
