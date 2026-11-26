import { doneForOutcome, isOutcome, outcomeFromDone } from './outcome';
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
  const doctorIds: DoctorId[] = [];

  for (const doctor of doctors) {
    nextDoctors[doctor.id] = doctor;
    nextEdits[doctor.id] = nextEdits[doctor.id] ?? createEdits();
    if (!doctorIds.includes(doctor.id)) doctorIds.push(doctor.id);
  }

  return {
    ...state,
    doctors: nextDoctors,
    edits: nextEdits,
    lists: {
      ...state.lists,
      [plz]: { plz, doctorIds, updatedAt },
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

  const base = state.edits[id] ?? createEdits();
  const merged = { ...base, ...patch };
  const outcome =
    patch.outcome !== undefined ? patch.outcome : outcomeFromDone(merged.done, base.outcome);
  merged.outcome = outcome;
  merged.done = doneForOutcome(outcome);

  return {
    ...state,
    edits: {
      ...state.edits,
      [id]: merged,
    },
  };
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
  const outcome = isOutcome(edits.outcome) ? edits.outcome : outcomeFromDone(edits.done);
  return { ...edits, outcome, done: doneForOutcome(outcome) };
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
    (value.outcome === undefined || isOutcome(value.outcome))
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
  const previousOutcome = isOutcome(previous?.outcome) ? previous.outcome : undefined;
  const incomingOutcome = isOutcome(incoming.outcome) ? incoming.outcome : undefined;
  const outcome =
    previousOutcome && previousOutcome !== 'none'
      ? previousOutcome
      : (incomingOutcome ?? outcomeFromDone(incoming.done));

  return {
    notes: previous?.notes || incoming.notes,
    timesOverride: previous?.timesOverride ?? incoming.timesOverride,
    done: doneForOutcome(outcome),
    outcome,
  };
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
      if (!doctorIds.includes(id)) doctorIds.push(id);
      doctors[id] = doctor;
      edits[id] = mergeEdits(edits[id], list.edits[id] ?? createEdits());
    }

    lists[plz] = { plz, doctorIds, updatedAt: list.updatedAt };
  }

  return { version: 2, doctors, edits, lists };
}
