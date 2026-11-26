import { describe, expect, it } from 'vitest';
import { mergeDoctors } from '../../src/data/mergeDoctors';
import type { DoctorRecord } from '../../src/domain/types';

const doctor = (over: Partial<DoctorRecord>): DoctorRecord => ({
  id: 'same',
  name: 'Dr. med. Adam, Kristin',
  address: 'Prohliser Allee 10, 01239 Dresden',
  phone: '0351 488539970',
  specialty: '',
  sourceTimes: '',
  ...over,
});

describe('mergeDoctors', () => {
  it('deduplicates by id', () => {
    expect(mergeDoctors([doctor({}), doctor({})])).toHaveLength(1);
  });

  it('keeps non-empty source times when a duplicate lacks them', () => {
    const withoutTimes = doctor({ sourceTimes: '' });
    const withTimes = doctor({ sourceTimes: 'Mo. 09-11' });
    expect(mergeDoctors([withoutTimes], [withTimes])[0].sourceTimes).toBe('Mo. 09-11');
  });

  it('does not clear times when another list omits a doctor', () => {
    const withTimes = doctor({ sourceTimes: 'Mo. 09-11' });
    expect(mergeDoctors([withTimes], [])[0].sourceTimes).toBe('Mo. 09-11');
  });
});
