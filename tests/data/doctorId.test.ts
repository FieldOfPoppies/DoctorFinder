import { describe, expect, it } from 'vitest';
import { doctorId } from '../../src/data/doctorId';
import type { DoctorRecord } from '../../src/domain/types';

const base: DoctorRecord = {
  id: 'old',
  name: 'Dr. med. Adam, Kristin',
  address: 'Prohliser Allee 10, 01239 Dresden',
  phone: '0351 488539970',
  specialty: 'FÄ f. Psychiatrie u. Psychotherapie',
  sourceTimes: '',
};

describe('doctorId', () => {
  it('is stable for the same name, address and phone', () => {
    expect(doctorId(base)).toBe(doctorId({ ...base, id: 'different' }));
  });

  it('changes when the phone changes', () => {
    expect(doctorId(base)).not.toBe(doctorId({ ...base, phone: '0351 999' }));
  });

  it('is a short hex string', () => {
    expect(doctorId(base)).toMatch(/^[0-9a-f]{8}$/);
  });
});
