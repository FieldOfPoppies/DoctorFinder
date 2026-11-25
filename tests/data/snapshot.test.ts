import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import snapshot from '../../src/data/snapshot.json';
import { plzFromAddress } from '../../src/domain/plz';

const allowed = new Set(
  readFileSync('fixtures/plz-dresden.txt', 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean),
);

describe('bundled snapshot', () => {
  it('contains doctors for the pilot PLZs', () => {
    expect(snapshot.doctors.length).toBeGreaterThan(0);
    for (const doctor of snapshot.doctors) {
      expect(allowed.has(plzFromAddress(doctor.address) ?? '')).toBe(true);
    }
  });

  it('includes PT times where KVS published them', () => {
    expect(snapshot.doctors.some((doctor) => doctor.sourceTimes.length > 0)).toBe(true);
  });

  it('contains all 21 KVS entries for 01187', () => {
    expect(snapshot.doctors.filter((doctor) => plzFromAddress(doctor.address) === '01187')).toHaveLength(21);
  });
});
