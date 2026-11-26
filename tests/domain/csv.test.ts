import { describe, expect, it } from 'vitest';
import { parseDoctorCsv } from '../../src/domain/csv';

describe('parseDoctorCsv', () => {
  it('reads the exported columns', () => {
    const csv = [
      '"Erledigt","Notizen","Zeiten","Name","Adress","Phone","Fachgebiet"',
      '"nein","Rückruf","Mo 09:00; Di 10:00","Frau Muster","Musterstraße 1","0351 123456","Psychotherapie"',
    ].join('\n');

    expect(parseDoctorCsv(csv)).toEqual([
      {
        done: false,
        notes: 'Rückruf',
        times: 'Mo 09:00; Di 10:00',
        name: 'Frau Muster',
        address: 'Musterstraße 1',
        phone: '0351 123456',
        specialty: 'Psychotherapie',
      },
    ]);
  });

  it('keeps commas, quotes and line breaks inside fields', () => {
    const csv = [
      '"Notizen","Name","Adress","Phone"',
      '"Zeile 1, Zeile 2\n""wichtig""","Frau Muster","Musterstraße 1","0351 123456"',
    ].join('\n');

    expect(parseDoctorCsv(csv)[0]!.notes).toBe('Zeile 1, Zeile 2\n"wichtig"');
  });

  it('reads semicolon-delimited files', () => {
    const csv = [
      'Erledigt;Notizen;Zeiten;Name;Adress;Phone',
      'nein;Rückruf;"Mo 09:00; Di 10:00";Frau Muster;Musterstraße 1;0351 123456',
    ].join('\n');

    expect(parseDoctorCsv(csv)[0]).toMatchObject({
      notes: 'Rückruf',
      times: 'Mo 09:00; Di 10:00',
    });
  });

  it('rejects a file without the expected columns', () => {
    expect(() => parseDoctorCsv('"foo"\n"bar"')).toThrow('Ungültige CSV-Datei.');
  });
});
