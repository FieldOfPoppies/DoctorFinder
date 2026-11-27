import { plzFromAddress } from './plz';
import { mergeRefresh, updateEdits } from './state';
import type { AppState, DoctorId, DoctorRecord, UserEdits } from './types';

export interface DeclinedImportCandidate {
  id: DoctorId;
  name: string;
  address: string;
  phone: string;
  status: 'declined';
  notes: string;
  times: string;
}

export interface ProfileImportResult {
  state: AppState;
  imported: number;
  added: number;
  skipped: number;
}

function sourcePlzById(state: AppState): Map<DoctorId, string> {
  const result = new Map<DoctorId, string>();
  for (const list of Object.values(state.lists)) {
    for (const id of list.doctorIds) {
      if (!result.has(id)) result.set(id, list.plz);
    }
  }
  return result;
}

function appendDoctorsToPlzList(
  state: AppState,
  plz: string,
  doctors: readonly DoctorRecord[],
): AppState {
  const existing = (state.lists[plz]?.doctorIds ?? []).flatMap((id) => {
    const doctor = state.doctors[id];
    return doctor ? [doctor] : [];
  });
  return mergeRefresh(state, plz, [...existing, ...doctors]);
}

export function declinedImportCandidates(state: AppState): DeclinedImportCandidate[] {
  const ids = new Set<DoctorId>();
  for (const list of Object.values(state.lists)) {
    for (const id of list.doctorIds) ids.add(id);
  }

  return Array.from(ids)
    .flatMap((id) => {
      const doctor = state.doctors[id];
      const edits = state.edits[id];
      if (!doctor || edits?.outcome !== 'declined') return [];
      return [
        {
          id,
          name: doctor.name,
          address: doctor.address,
          phone: doctor.phone,
          status: 'declined' as const,
          notes: edits.notes,
          times: edits.timesOverride?.trim() ? edits.timesOverride : doctor.sourceTimes,
        },
      ];
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'de-DE'));
}

export function importDeclinedDoctors(
  target: AppState,
  source: AppState,
  ids: readonly DoctorId[],
  activePlz: string | null = null,
): ProfileImportResult {
  const sourcePlz = sourcePlzById(source);
  let state = target;
  let imported = 0;
  let added = 0;
  let skipped = 0;

  for (const id of ids) {
    const doctor = source.doctors[id];
    const edits: UserEdits | undefined = source.edits[id];
    if (!doctor || edits?.outcome !== 'declined') {
      skipped += 1;
      continue;
    }

    const times = edits.timesOverride?.trim() ? edits.timesOverride : doctor.sourceTimes;

    if (!state.doctors[id]) {
      const plz = activePlz || sourcePlz.get(id) || plzFromAddress(doctor.address);
      if (!plz) {
        skipped += 1;
        continue;
      }

      state = appendDoctorsToPlzList(state, plz, [doctor]);
      state = updateEdits(state, id, {
        outcome: 'declined',
        notes: edits.notes,
        timesOverride: times.trim() ? times : null,
      });
      imported += 1;
      added += 1;
      continue;
    }

    const targetEdits = state.edits[id];
    const patch: Partial<UserEdits> = {};
    if ((targetEdits?.outcome ?? 'none') === 'none') patch.outcome = 'declined';
    if (!targetEdits?.notes.trim() && edits.notes.trim()) patch.notes = edits.notes;
    if (targetEdits?.timesOverride == null && times.trim()) patch.timesOverride = times;

    if (Object.keys(patch).length > 0) {
      state = updateEdits(state, id, patch);
      imported += 1;
    }
  }

  return { state, imported, added, skipped };
}
