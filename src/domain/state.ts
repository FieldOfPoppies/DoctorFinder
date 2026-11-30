import { doneForOutcome, outcomeFromDone, storedOutcome } from './outcome';
import type {
  AppState,
  DoctorId,
  DoctorRecord,
  ParseResult,
  UserEdits,
} from './types';

function createEdits(): UserEdits {
  return { notes: '', timesOverride: null, done: false, outcome: 'none' };
}

export function createEmptyState(): AppState {
  return { version: 2, doctors: {}, edits: {}, lists: {} };
}

export function mergeRefresh(
  state: AppState,
  plz: string,
  doctors: readonly DoctorRecord[],
  updatedAt: string = new Date().toISOString(),
): AppState {
  const nextDoctors: Record<DoctorId, DoctorRecord> = { ...state.doctors };
  const nextEdits: Record<DoctorId, UserEdits> = { ...state.edits };
  const doctorIds = new Set<DoctorId>();

  for (const doctor of doctors) {
    nextDoctors[doctor.id] = doctor;
    nextEdits[doctor.id] = nextEdits[doctor.id] ?? createEdits();
    doctorIds.add(doctor.id);
  }

  return {
    ...state,
    doctors: nextDoctors,
    edits: nextEdits,
    lists: {
      ...state.lists,
      [plz]: { plz, doctorIds: [...doctorIds], updatedAt },
    },
  };
}

export function updateEdits(
  state: AppState,
  id: DoctorId,
  patch: Partial<UserEdits>,
): AppState {
  if (!state.doctors[id]) {
    return state;
  }

  return {
    ...state,
    edits: { ...state.edits, [id]: patchedEdits(state.edits[id], patch) },
  };
}

function patchedEdits(previous: UserEdits | undefined, patch: Partial<UserEdits>): UserEdits {
  const base = previous ?? createEdits();
  const merged = { ...base, ...patch };
  if (patch.done !== undefined && patch.outcome === undefined) {
    merged.outcome = outcomeFromDone(patch.done, base.outcome);
  }
  return normalizeEdits(merged);
}

interface DoctorBatch {
  hasDoctor(id: DoctorId): boolean;
  getEdits(id: DoctorId): UserEdits | undefined;
  update(id: DoctorId, patch: Partial<UserEdits>): void;
  append(plz: string, doctor: DoctorRecord, patch: Partial<UserEdits>): void;
}

export function batchDoctorUpdates(state: AppState, apply: (batch: DoctorBatch) => void): AppState {
  const appended = new Map<string, Set<DoctorId>>();
  let doctors = state.doctors;
  let edits = state.edits;
  function update(id: DoctorId, patch: Partial<UserEdits>): void {
    if (edits === state.edits) edits = { ...edits };
    edits[id] = patchedEdits(edits[id], patch);
  }

  apply({
    hasDoctor: (id) => Object.hasOwn(doctors, id),
    getEdits: (id) => edits[id],
    update,
    append(plz, doctor, patch) {
      if (doctors === state.doctors) doctors = { ...doctors };
      doctors[doctor.id] = doctor;
      update(doctor.id, patch);
      let ids = appended.get(plz);
      if (!ids) {
        ids = new Set(state.lists[plz]?.doctorIds);
        appended.set(plz, ids);
      }
      ids.add(doctor.id);
    },
  });

  if (edits === state.edits) return state;
  let lists = state.lists;
  if (appended.size > 0) {
    lists = { ...lists };
    const updatedAt = new Date().toISOString();
    for (const [plz, ids] of appended) lists[plz] = { plz, doctorIds: [...ids], updatedAt };
  }
  return { ...state, doctors, edits, lists };
}

export function parseState(raw: string): ParseResult {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    return { state: createEmptyState(), valid: false };
  }

  if (!isRecord(value)) {
    return { state: createEmptyState(), valid: false };
  }

  if (isAppStateV2(value)) {
    return { state: withNormalizedOutcomes(value as unknown as AppState), valid: true };
  }

  const migrated = migrateV1(value);
  if (migrated) {
    return { state: migrated, valid: true };
  }

  return { state: createEmptyState(), valid: false };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeEdits(edits: UserEdits): UserEdits {
  const outcome = storedOutcome(edits.outcome) ?? outcomeFromDone(edits.done);
  const { waitlistCall, ...fields } = edits;
  return { ...fields, outcome, done: doneForOutcome(outcome),
    ...(outcome === 'waitlist' && waitlistCall === true ? { waitlistCall } : {}) };
}

function withNormalizedOutcomes(state: AppState): AppState {
  return {
    ...state,
    edits: Object.fromEntries(
      Object.entries(state.edits).map(([id, edits]) => [id, normalizeEdits(edits)]),
    ),
  };
}

function isDoctorRecord(value: unknown): value is DoctorRecord {
  if (!isRecord(value)) {
    return false;
  }

  return ['id', 'name', 'address', 'phone', 'specialty', 'sourceTimes'].every(
    (field) => typeof value[field] === 'string',
  );
}

function isUserEdits(value: unknown): value is UserEdits {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.notes === 'string' &&
    (value.timesOverride === null || typeof value.timesOverride === 'string') &&
    typeof value.done === 'boolean' &&
    (value.outcome === undefined || storedOutcome(value.outcome) !== undefined)
  );
}

function isPlzListV1(value: unknown, plz: string): boolean {
  if (
    !isRecord(value) ||
    value.plz !== plz ||
    typeof value.updatedAt !== 'string' ||
    !isRecord(value.doctors) ||
    !isRecord(value.edits)
  ) {
    return false;
  }

  return (
    Object.entries(value.doctors).every(
      ([id, doctor]) => isDoctorRecord(doctor) && doctor.id === id,
    ) && Object.values(value.edits).every(isUserEdits)
  );
}

function isPlzListV2(value: unknown, plz: string): boolean {
  return (
    isRecord(value) &&
    value.plz === plz &&
    typeof value.updatedAt === 'string' &&
    Array.isArray(value.doctorIds) &&
    value.doctorIds.every((id) => typeof id === 'string')
  );
}

function isAppStateV2(value: Record<string, unknown>): boolean {
  if (
    value.version !== 2 ||
    !isRecord(value.doctors) ||
    !isRecord(value.edits) ||
    !isRecord(value.lists)
  ) {
    return false;
  }

  const doctors = value.doctors;
  const edits = value.edits;
  const lists = value.lists;

  return (
    Object.entries(doctors).every(
      ([id, doctor]) => isDoctorRecord(doctor) && doctor.id === id,
    ) &&
    Object.values(edits).every(isUserEdits) &&
    Object.entries(lists).every(
      ([plz, list]) =>
        isPlzListV2(list, plz) &&
        (list as { doctorIds: unknown[] }).doctorIds.every(
          (id) => typeof id === 'string' && Object.hasOwn(doctors, id),
        ),
    )
  );
}

function mergeEdits(previous: UserEdits | undefined, incoming: UserEdits): UserEdits {
  const previousOutcome = storedOutcome(previous?.outcome);
  const incomingOutcome = storedOutcome(incoming.outcome);
  const outcome =
    previousOutcome && previousOutcome !== 'none'
      ? previousOutcome
      : (incomingOutcome ?? outcomeFromDone(incoming.done));

  return normalizeEdits({
    notes: previous?.notes || incoming.notes,
    timesOverride: previous?.timesOverride ?? incoming.timesOverride,
    done: doneForOutcome(outcome),
    outcome,
    waitlistCall: previousOutcome && previousOutcome !== 'none' ? previous?.waitlistCall : incoming.waitlistCall,
  });
}

function migrateV1(value: Record<string, unknown>): AppState | null {
  if (value.version !== 1 || !isRecord(value.lists)) {
    return null;
  }

  const doctors: Record<DoctorId, DoctorRecord> = {};
  const edits: Record<DoctorId, UserEdits> = {};
  const lists: AppState['lists'] = {};

  for (const [plz, rawList] of Object.entries(value.lists)) {
    if (!isPlzListV1(rawList, plz)) {
      return null;
    }

    const list = rawList as {
      doctors: Record<DoctorId, DoctorRecord>;
      edits: Record<DoctorId, UserEdits>;
      updatedAt: string;
    };
    const doctorIds: DoctorId[] = [];

    for (const [id, doctor] of Object.entries(list.doctors)) {
      doctorIds.push(id);
      doctors[id] = doctor;
      edits[id] = mergeEdits(edits[id], list.edits[id] ?? createEdits());
    }

    lists[plz] = { plz, doctorIds, updatedAt: list.updatedAt };
  }

  return { version: 2, doctors, edits, lists };
}
