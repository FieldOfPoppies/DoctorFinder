import type { Outcome } from './outcome';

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
  outcome?: Outcome;
  waitlistCall?: boolean;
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
  outcome: Outcome;
  waitlistCall?: boolean;
}

export type SortMode = 'source' | 'doneFirst' | 'doneLast' | 'timeAsc' | 'timeDesc';

export interface PlzList {
  plz: string;
  doctorIds: DoctorId[];
  updatedAt: string;
}

export interface AppState {
  version: 2;
  doctors: Record<DoctorId, DoctorRecord>;
  edits: Record<DoctorId, UserEdits>;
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
