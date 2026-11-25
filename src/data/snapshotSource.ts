import { plzFromAddress } from '../domain/plz';
import type { DoctorRecord, Snapshot } from '../domain/types';
import type { DoctorSource } from './source';

export class SnapshotSource implements DoctorSource {
  constructor(private readonly snapshot: Snapshot) {}

  search(plz: string): Promise<DoctorRecord[]> {
    return Promise.resolve(
      this.snapshot.doctors.filter((doctor) => plzFromAddress(doctor.address) === plz),
    );
  }
}
