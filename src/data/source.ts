import type { DoctorRecord } from '../domain/types';

export interface DoctorSource {
  search(plz: string, umkreis?: string): Promise<DoctorRecord[]>;
}
