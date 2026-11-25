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

  it('keeps PT times from the filtered search', () => {
    const plain = doctor({ sourceTimes: '' });
    const filtered = doctor({ sourceTimes: 'Mo. 09-11' });
    expect(mergeDoctors([plain], [filtered])[0].sourceTimes).toBe('Mo. 09-11');
  });

  it('does not clear times when the filtered search omits a doctor', () => {
    const plain = doctor({ sourceTimes: '' });
    expect(mergeDoctors([plain], [])[0].sourceTimes).toBe('');
  });
});
