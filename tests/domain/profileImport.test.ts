import { describe, expect, it, vi } from 'vitest';
import { importProfileDoctors, profileImportCandidates } from '../../src/domain/profileImport';
import { createEmptyState, mergeRefresh, updateEdits } from '../../src/domain/state';
import type { DoctorRecord } from '../../src/domain/types';

const doctor = (
  id: string,
  name: string,
  address = '01067 Musterstraße',
  sourceTimes = 'Mo 09:00',
): DoctorRecord => ({
  id,
  name,
  address,
  phone: '0351 123456',
  specialty: 'Psychotherapie',
  sourceTimes,
});

describe('cross-profile declined import', () => {
  it('appends a selection across PLZs in order with one batch timestamp', () => {
    let source = mergeRefresh(createEmptyState(), '01067', [doctor('a', 'A'), doctor('b', 'B')]);
    source = mergeRefresh(source, '04109', [doctor('c', 'C')]);
    for (const id of ['a', 'b', 'c']) source = updateEdits(source, id, { outcome: 'declined' });
    const timestamp = vi.spyOn(Date.prototype, 'toISOString');
    try {
      const { state, added } = importProfileDoctors(createEmptyState(), source, ['b', 'c', 'a', 'b'], 'declined');
      expect(added).toBe(3);
      expect(state.lists['01067']?.doctorIds).toEqual(['b', 'a']);
      expect(state.lists['04109']?.doctorIds).toEqual(['c']);
      expect(timestamp).toHaveBeenCalledTimes(1);
    } finally {
      timestamp.mockRestore();
    }
  });
  it('lists only declined source rows with notes and effective times', () => {
    let source = mergeRefresh(createEmptyState(), '01067', [
      doctor('d1', 'Frau Abgelehnt'),
      doctor('d2', 'Herr Offen'),
    ]);
    source = updateEdits(source, 'd1', {
      outcome: 'declined',
      notes: 'Abgesagt',
      timesOverride: 'Di 14:00-15:00 Uhr',
    });

    const candidates = profileImportCandidates(source, 'declined');

    expect(candidates.map((candidate) => candidate.id)).toEqual(['d1']);
    expect(candidates[0]).toMatchObject({
      name: 'Frau Abgelehnt',
      status: 'declined',
      notes: 'Abgesagt',
      times: 'Di 14:00-15:00 Uhr',
    });
  });

  it('fills only empty target status, notes and times fields', () => {
    let source = mergeRefresh(createEmptyState(), '01067', [
      doctor('match', 'Frau Match'),
      doctor('keep', 'Herr Keep'),
    ]);
    source = updateEdits(source, 'match', {
      outcome: 'declined',
      notes: 'Neue Notiz',
      timesOverride: 'Di 14:00',
    });
    source = updateEdits(source, 'keep', {
      outcome: 'declined',
      notes: 'Andere Notiz',
      timesOverride: 'Mi 15:00',
    });

    let target = mergeRefresh(createEmptyState(), '01067', [
      doctor('match', 'Frau Match'),
      doctor('keep', 'Herr Keep'),
    ]);
    target = updateEdits(target, 'keep', {
      outcome: 'appointment',
      notes: 'Bestehende Notiz',
      timesOverride: 'Mo 08:00',
    });

    const result = importProfileDoctors(target, source, ['match', 'keep'], 'declined', '01067');

    expect(result.imported).toBe(1);
    expect(result.state.edits.match).toMatchObject({
      outcome: 'declined',
      notes: 'Neue Notiz',
      timesOverride: 'Di 14:00',
      done: true,
    });
    expect(result.state.edits.keep).toMatchObject({
      outcome: 'appointment',
      notes: 'Bestehende Notiz',
      timesOverride: 'Mo 08:00',
    });
  });

  it('adds unknown doctors to the active PLZ with status, notes and times', () => {
    let source = mergeRefresh(createEmptyState(), '04109', [
      doctor('unknown', 'Dr Neu', '04109 Musterstraße', 'Mo 09:00'),
    ]);
    source = updateEdits(source, 'unknown', {
      outcome: 'declined',
      notes: 'Unbekannt abgelehnt',
      timesOverride: 'Do 16:00',
    });
    const target = mergeRefresh(createEmptyState(), '01067', [doctor('existing', 'Frau Alt')]);

    const result = importProfileDoctors(target, source, ['unknown'], 'declined', '01067');

    expect(result.added).toBe(1);
    expect(result.imported).toBe(1);
    expect(result.state.lists['01067']?.doctorIds).toContain('unknown');
    expect(result.state.doctors.unknown).toEqual(doctor('unknown', 'Dr Neu', '04109 Musterstraße'));
    expect(result.state.edits.unknown).toMatchObject({
      outcome: 'declined',
      notes: 'Unbekannt abgelehnt',
      timesOverride: 'Do 16:00',
      done: true,
    });
  });

  it('appends unknown doctors without replacing the existing active PLZ list', () => {
    const existingIds = Array.from({ length: 21 }, (_, index) => `existing-${index}`);
    let source = mergeRefresh(createEmptyState(), '01159', [
      doctor('new-1', 'Dr Neu Eins', '01159 Musterstraße'),
      doctor('new-2', 'Dr Neu Zwei', '01159 Musterstraße'),
    ]);
    source = updateEdits(source, 'new-1', { outcome: 'declined', notes: 'Erste Notiz' });
    source = updateEdits(source, 'new-2', { outcome: 'declined', notes: 'Zweite Notiz' });
    const target = mergeRefresh(
      createEmptyState(),
      '01187',
      existingIds.map((id, index) => doctor(id, `Frau Alt ${index}`, '01187 Musterstraße')),
    );

    const result = importProfileDoctors(target, source, ['new-1', 'new-2'], 'declined', '01187');

    expect(result.added).toBe(2);
    expect(result.state.lists['01187']?.doctorIds).toHaveLength(23);
    expect(result.state.lists['01187']?.doctorIds.slice(0, 21)).toEqual(existingIds);
    expect(result.state.lists['01187']?.doctorIds.slice(21)).toEqual(['new-1', 'new-2']);
  });

  it('falls back to the source address PLZ when no active PLZ is set', () => {
    let source = mergeRefresh(createEmptyState(), '04109', [
      doctor('unknown', 'Dr Neu', '04109 Musterstraße'),
    ]);
    source = updateEdits(source, 'unknown', { outcome: 'declined', notes: 'Notiz' });

    const result = importProfileDoctors(createEmptyState(), source, ['unknown'], 'declined');

    expect(result.state.lists['04109']?.doctorIds).toContain('unknown');
    expect(result.state.edits.unknown.outcome).toBe('declined');
    expect(result.state.edits.unknown.notes).toBe('Notiz');
  });
});

it('skips a previewed doctor whose source status changed before confirmation', () => {
  let source = mergeRefresh(createEmptyState(), '01067', [doctor('d1', 'Frau Fertig')]);
  source = updateEdits(source, 'd1', { outcome: 'otherDone' });
  const ids = profileImportCandidates(source, 'otherDone').map(({ id }) => id);
  source = updateEdits(source, 'd1', { outcome: 'declined' });

  const target = createEmptyState();
  const result = importProfileDoctors(target, source, ids, 'otherDone');

  expect(ids).toEqual(['d1']);
  expect(result).toMatchObject({ state: target, imported: 0, skipped: 1 });
});
