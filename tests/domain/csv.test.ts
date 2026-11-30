import { describe, expect, it } from 'vitest';
import { CSV_COLUMNS, parseDoctorCsv } from '../../src/domain/csv';

describe('parseDoctorCsv', () => {
  it('reads the exported columns', () => {
    const csv = [
      '"Erledigt","Status","Notizen","Zeiten","Name","Adress","Phone","Fachgebiet"',
      '"nein","offen","Rückruf","Mo 09:00; Di 10:00","Frau Muster","Musterstraße 1","0351 123456","Psychotherapie"',
    ].join('\n');

    expect(parseDoctorCsv(csv)).toEqual([
      {
        done: false,
        status: 'none',
        notes: 'Rückruf',
        times: 'Mo 09:00; Di 10:00',
        name: 'Frau Muster',
        address: 'Musterstraße 1',
        phone: '0351 123456',
        specialty: 'Psychotherapie',
      },
    ]);
  });

  it('reads the Status column and falls back to Erledigt', () => {
    const csv = [
      '"Erledigt","Status","Notizen","Name","Adress","Phone"',
      '"ja","Follow-up","Termin","Frau Muster","Musterstraße 1","0351 123456"',
      '"ja","","Rückruf","Herr Beispiel","Musterstraße 2","0351 777777"',
    ].join('\n');

    const rows = parseDoctorCsv(csv);
    expect(rows[0]).toMatchObject({ status: 'none', done: false, notes: 'Termin' });
    expect(rows[1]).toMatchObject({ status: 'otherDone', done: true });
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

  it('exports the Phone column in the header', () => {
    expect(CSV_COLUMNS).toEqual([
      'Erledigt',
      'Status',
      'Notizen',
      'Zeiten',
      'Name',
      'Adress',
      'Phone',
      'Fachgebiet',
    ]);
  });

  it('imports old exports whose header omitted Phone', () => {
    const csv = [
      '"Erledigt","Status","Notizen","Zeiten","Name","Adress","Fachgebiet"',
      '"nein","offen","","Mo 09:00","Frau Muster","Musterstraße 1","0351 123456","Psychotherapie"',
    ].join('\n');

    expect(parseDoctorCsv(csv)[0]).toMatchObject({
      phone: '0351 123456',
      specialty: 'Psychotherapie',
    });
  });

  it('rejects a file without the expected columns', () => {
    expect(() => parseDoctorCsv('"foo"\n"bar"')).toThrow('Ungültige CSV-Datei.');
  });
});
