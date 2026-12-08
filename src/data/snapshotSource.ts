import { plzFromAddress } from '../domain/plz';
import type { DoctorRecord, Snapshot } from '../domain/types';
import type { DoctorSource } from './source';
import { DEFAULT_RADIUS_OPTION } from '../domain/umkreis';

export class SnapshotSource implements DoctorSource {
  constructor(private readonly snapshot: Snapshot) {}

  async radii(_plz: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    // Historical address snapshots do not contain radius queries or upstream options.
    return [DEFAULT_RADIUS_OPTION];
  }

  search(plz: string): Promise<DoctorRecord[]> {
    return Promise.resolve(
      this.snapshot.doctors.filter((doctor) => plzFromAddress(doctor.address) === plz),
    );
  }
}
