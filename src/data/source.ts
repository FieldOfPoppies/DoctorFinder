import type { DoctorRecord } from '../domain/types';

export interface DoctorSource {
  search(plz: string): Promise<DoctorRecord[]>;
}
