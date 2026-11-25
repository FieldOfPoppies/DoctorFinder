import type {
  AppState,
  DoctorId,
  DoctorRecord,
  ParseResult,
  PlzList,
  UserEdits,
} from './types';

function createEdits(): UserEdits {
  return { notes: '', timesOverride: null, done: false };
}

export function createEmptyState(): AppState {
  return { version: 1, lists: {} };
}

export function mergeRefresh(
  state: AppState,
  plz: string,
  doctors: readonly DoctorRecord[],
  updatedAt: string = new Date().toISOString(),
): AppState {
  const previous = state.lists[plz];
  const nextDoctors: Record<DoctorId, DoctorRecord> = {};
  const nextEdits: Record<DoctorId, UserEdits> = {};

  for (const doctor of doctors) {
    nextDoctors[doctor.id] = doctor;
    nextEdits[doctor.id] = previous?.edits[doctor.id] ?? createEdits();
  }

  return {
    ...state,
    lists: {
      ...state.lists,
      [plz]: { plz, doctors: nextDoctors, edits: nextEdits, updatedAt },
    },
  };
}

export function updateEdits(
  state: AppState,
  plz: string,
  id: DoctorId,
  patch: Partial<UserEdits>,
): AppState {
  const list = state.lists[plz];
  if (!list || !list.doctors[id]) {
    return state;
  }

  return {
    ...state,
    lists: {
      ...state.lists,
      [plz]: {
        ...list,
        edits: {
          ...list.edits,
          [id]: { ...(list.edits[id] ?? createEdits()), ...patch },
        },
      },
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

  if (!isAppState(value)) {
    return { state: createEmptyState(), valid: false };
  }

  return { state: value, valid: true };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
    typeof value.done === 'boolean'
  );
}

function isPlzList(value: unknown): value is PlzList {
  if (
    !isRecord(value) ||
    typeof value.plz !== 'string' ||
    typeof value.updatedAt !== 'string' ||
    !isRecord(value.doctors) ||
    !isRecord(value.edits)
  ) {
    return false;
  }

  return (
    Object.entries(value.doctors).every(
      ([id, doctor]) => isDoctorRecord(doctor) && doctor.id === id,
    ) &&
    Object.entries(value.edits).every(([, edits]) => isUserEdits(edits))
  );
}

function isAppState(value: unknown): value is AppState {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.lists)) {
    return false;
  }

  return Object.entries(value.lists).every(
    ([plz, list]) => isPlzList(list) && list.plz === plz,
  );
}
