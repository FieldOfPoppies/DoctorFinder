import { describe, expect, it } from 'vitest';
import { SnapshotSource } from '../../src/data/snapshotSource';
import type { DoctorRecord, Snapshot } from '../../src/domain/types';

const doctor = (address: string): DoctorRecord => ({
  id: address,
  name: 'Test',
  address,
  phone: '0351 1',
  specialty: '',
  sourceTimes: '',
});

const snapshot: Snapshot = {
  generatedAt: '2026-11-25',
  source: 'test',
  doctors: [doctor('01239 Dresden'), doctor('01307 Dresden')],
};

describe('SnapshotSource', () => {
  it('returns only doctors for the requested PLZ', async () => {
    await expect(new SnapshotSource(snapshot).search('01307')).resolves.toHaveLength(1);
  });

  it('returns an empty list for unknown PLZs', async () => {
    await expect(new SnapshotSource(snapshot).search('99999')).resolves.toEqual([]);
  });

  it('does not mutate the snapshot', async () => {
    const source = new SnapshotSource(snapshot);
    await source.search('01239');
    expect(snapshot.doctors).toHaveLength(2);
  });
});
