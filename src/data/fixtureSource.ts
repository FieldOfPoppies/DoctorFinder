import doctors from '../../fixtures/doctors.json';
import type { DoctorRecord } from '../domain/types';
import type { DoctorSource } from './source';
import { DEFAULT_RADIUS_OPTION } from '../domain/umkreis';

const byPlz: Record<string, DoctorRecord[]> = doctors;

export class FixtureSource implements DoctorSource {
  async radii(plz: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const distances = plz === '01067' || plz === '01187' ? ['3', '5', '10', '15', '20', '25', '30', '50']
      : plz === '01917' ? ['10', '15', '20', '25', '30', '50'] : [];
    return [DEFAULT_RADIUS_OPTION, ...distances.map((value) => ({ value, label: `${value} km` }))];
  }

  async search(plz: string): Promise<DoctorRecord[]> {
    return byPlz[plz] ?? [];
  }
}
