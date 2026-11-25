import doctors from '../../fixtures/doctors.json';
import type { DoctorRecord } from '../domain/types';
import type { DoctorSource } from './source';

const byPlz: Record<string, DoctorRecord[]> = doctors;

export class FixtureSource implements DoctorSource {
  async search(plz: string): Promise<DoctorRecord[]> {
    return byPlz[plz] ?? [];
  }
}
