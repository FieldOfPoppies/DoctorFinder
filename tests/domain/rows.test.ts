import { describe, expect, it } from 'vitest';
import { makeRow, scoreCounts, sortRows } from '../../src/domain/rows';
import type { DoctorRecord, UserEdits } from '../../src/domain/types';

const record: DoctorRecord = {
  id: 'kvs-1',
  name: 'Frau Dr. Muster',
  address: 'Musterstraße 1, 01067 Dresden',
  phone: '0351 123456',
  specialty: 'Psychologische Psychotherapie',
  sourceTimes: 'Mo–Fr 09:00–12:00',
};

const edits: UserEdits = {
  notes: '',
  timesOverride: null,
  done: false,
  outcome: 'none',
};

describe('makeRow', () => {
  it('uses the source times when there is no override', () => {
    const row = makeRow(record, edits);
    expect(row.zeiten).toBe('Mo–Fr 09:00–12:00');
  });

  it('uses the override when one exists', () => {
    const row = makeRow(record, { ...edits, timesOverride: 'Di 16:00' });
    expect(row.zeiten).toBe('Di 16:00');
  });

  it('treats a legacy done flag without an outcome as sonstige erledigt', () => {
    const row = makeRow(record, {
      notes: '',
      timesOverride: null,
      done: true,
      outcome: undefined,
    });
    expect(row.outcome).toBe('otherDone');
    expect(row.done).toBe(true);
  });

  it('keeps every displayed field', () => {
    const row = makeRow(record, {
      ...edits,
      notes: 'Rückruf',
      outcome: 'appointment',
      done: false,
    });
    expect(row).toEqual({
      id: 'kvs-1',
      name: 'Frau Dr. Muster',
      address: 'Musterstraße 1, 01067 Dresden',
      phone: '0351 123456',
      specialty: 'Psychologische Psychotherapie',
      zeiten: 'Mo–Fr 09:00–12:00',
      notes: 'Rückruf',
      done: false,
      outcome: 'appointment',
    });
  });
});

describe('scoreCounts', () => {
  it('counts only open and retry rows with a phone window still available today', () => {
    const rows = [
      makeRow(record, edits),
      makeRow({ ...record, id: 'kvs-retry' }, { ...edits, outcome: 'retry' }),
      makeRow({ ...record, id: 'kvs-waitlist' }, { ...edits, outcome: 'waitlist' }),
      makeRow({ ...record, id: 'kvs-appointment' }, { ...edits, outcome: 'appointment' }),
      makeRow({ ...record, id: 'kvs-declined' }, { ...edits, outcome: 'declined' }),
      makeRow({ ...record, sourceTimes: 'Mo 08:00–09:00' }, edits),
      makeRow({ ...record, sourceTimes: 'Di 13:00–17:00' }, edits),
      makeRow({ ...record, sourceTimes: 'nach Vereinbarung' }, edits),
      makeRow({ ...record, sourceTimes: 'Mo 16:00–17:00' }, edits),
      makeRow(record, { ...edits, timesOverride: 'Di 13:00–17:00' }),
    ];

    expect(scoreCounts(rows, { weekday: 'Montag', minute: 9 * 60 })).toEqual({
      called: 4,
      waitlist: 1,
      appointment: 1,
      remaining: 3,
    });
  });
});

describe('sortRows', () => {
  const open = makeRow(record, edits);
  const done = makeRow(
    { ...record, id: 'kvs-2' },
    { ...edits, done: true, outcome: 'declined' },
  );
  const openAgain = makeRow({ ...record, id: 'kvs-3' }, edits);
  const rows = [open, done, openAgain];

  it('keeps the source order by default', () => {
    expect(sortRows(rows, 'source')).toEqual(rows);
  });

  it('puts done rows first and keeps the order within each group', () => {
    expect(sortRows(rows, 'doneFirst').map((row) => row.id)).toEqual([
      'kvs-2',
      'kvs-1',
      'kvs-3',
    ]);
  });

  it('puts open rows first and keeps the order within each group', () => {
    expect(sortRows(rows, 'doneLast').map((row) => row.id)).toEqual([
      'kvs-1',
      'kvs-3',
      'kvs-2',
    ]);
  });

  it('sorts by start time and keeps unparseable times last', () => {
    const early = makeRow(
      { ...record, id: 'kvs-early', sourceTimes: 'Dienstag 08:00-09:00 Uhr' },
      edits,
    );
    const late = makeRow(
      { ...record, id: 'kvs-late', sourceTimes: 'Dienstag 13:00-14:00 Uhr' },
      edits,
    );
    const unparseable = makeRow(
      { ...record, sourceTimes: 'Bitte anrufen' },
      edits,
    );
    const input = [late, unparseable, early];

    expect(sortRows(input, 'timeAsc').map((row) => row.id)).toEqual([
      'kvs-early',
      'kvs-late',
      'kvs-1',
    ]);
    expect(sortRows(input, 'timeDesc').map((row) => row.id)).toEqual([
      'kvs-late',
      'kvs-early',
      'kvs-1',
    ]);
  });

  it('puts current rows first under a weekday filter and keeps normal order otherwise', () => {
    const early = makeRow(
      { ...record, id: 'kvs-early', sourceTimes: 'Montag 08:00-09:00 Uhr' },
      edits,
    );
    const current = makeRow(
      { ...record, id: 'kvs-current', sourceTimes: 'Montag 11:00-12:00 Uhr' },
      edits,
    );
    const otherDay = makeRow(
      { ...record, id: 'kvs-other', sourceTimes: 'Dienstag 07:00-08:00 Uhr' },
      edits,
    );
    const input = [early, otherDay, current];
    const currentIds = new Set(['kvs-current']);

    expect(sortRows(input, 'timeAsc', 'Montag', undefined, currentIds).map((row) => row.id)).toEqual([
      'kvs-current',
      'kvs-early',
      'kvs-other',
    ]);
    expect(sortRows(input, 'timeDesc', 'Montag', undefined, currentIds).map((row) => row.id)).toEqual([
      'kvs-current',
      'kvs-early',
      'kvs-other',
    ]);
    expect(sortRows(input, 'source', 'Montag', undefined, currentIds).map((row) => row.id)).toEqual([
      'kvs-current',
      'kvs-early',
      'kvs-other',
    ]);
    expect(sortRows(input, 'timeAsc', null, undefined, currentIds).map((row) => row.id)).toEqual([
      'kvs-other',
      'kvs-early',
      'kvs-current',
    ]);
  });

  it('does not mutate the input', () => {
    const copy = [...rows];
    sortRows(rows, 'doneFirst');
    expect(rows).toEqual(copy);
  });
});
