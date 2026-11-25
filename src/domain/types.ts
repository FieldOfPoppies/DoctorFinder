export type DoctorId = string;

export interface DoctorRecord {
  id: DoctorId;
  name: string;
  address: string;
  phone: string;
  specialty: string;
  sourceTimes: string;
}

export interface UserEdits {
  notes: string;
  timesOverride: string | null;
  done: boolean;
}

export interface DoctorRow {
  id: DoctorId;
  name: string;
  address: string;
  phone: string;
  specialty: string;
  zeiten: string;
  notes: string;
  done: boolean;
}

export type SortMode = 'source' | 'doneFirst' | 'doneLast';

export interface PlzList {
  plz: string;
  doctors: Record<DoctorId, DoctorRecord>;
  edits: Record<DoctorId, UserEdits>;
  updatedAt: string;
}

export interface AppState {
  version: 1;
  lists: Record<string, PlzList>;
}

export interface ParseResult {
  state: AppState;
  valid: boolean;
}

export interface Snapshot {
  generatedAt: string;
  source: string;
  doctors: DoctorRecord[];
}
