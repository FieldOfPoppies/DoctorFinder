import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDoctorDetail } from '../../src/data/parseDetail';

const html = readFileSync(
  resolve(process.cwd(), 'fixtures/kvs/detail-01067.html'),
  'utf8',
);

describe('parseDoctorDetail', () => {
  it('reads the doctor fields and the PT availability', () => {
    expect(parseDoctorDetail(html, 'kvs-1')).toEqual({
      id: 'kvs-1',
      name: 'Frau Dr. med. Muster',
      address: 'Musterstraße 1, 01067 Dresden',
      phone: '0351 123456',
      specialty: 'FÄ f. Psychotherapeut. Medizin',
      sourceTimes: 'Montag 08:00-18:00 Uhr; Dienstag 09:00-12:00 Uhr',
    });
  });

  it('returns an empty times string when no PT availability is shown', () => {
    const withoutTimes = html.replace(/Telefonische Erreichbarkeit[\s\S]*?<\/td>\s*<\/tr>/, '');
    expect(parseDoctorDetail(withoutTimes, 'kvs-1')?.sourceTimes).toBe('');
  });

  it('returns null when the page is not a detail page', () => {
    expect(parseDoctorDetail('<html><body></body></html>', 'kvs-1')).toBeNull();
  });
});
