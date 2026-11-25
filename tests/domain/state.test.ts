import { describe, expect, it } from 'vitest';
import {
  createEmptyState,
  mergeRefresh,
  parseState,
  updateEdits,
} from '../../src/domain/state';
import type { DoctorRecord } from '../../src/domain/types';

const doctorA: DoctorRecord = {
  id: 'kvs-1',
  name: 'Frau Dr. Muster',
  address: 'Musterstraße 1, 01067 Dresden',
  phone: '0351 123456',
  specialty: 'Psychologische Psychotherapie',
  sourceTimes: 'Mo–Fr 09:00–12:00',
};

const doctorB: DoctorRecord = {
  ...doctorA,
  id: 'kvs-2',
  name: 'Herr Dr. Beispiel',
};

const now = '2026-11-25T10:00:00.000Z';
const later = '2026-11-25T11:00:00.000Z';
const emptyEdits = { notes: '', timesOverride: null, done: false };

describe('createEmptyState', () => {
  it('returns a versioned state without lists', () => {
    expect(createEmptyState()).toEqual({ version: 1, lists: {} });
  });
});

describe('mergeRefresh', () => {
  it('adds doctors and their default edits for a PLZ', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    expect(state.lists['01067']).toEqual({
      plz: '01067',
      doctors: { 'kvs-1': doctorA },
      edits: { 'kvs-1': emptyEdits },
      updatedAt: now,
    });
  });

  it('keeps edits for doctors that are still listed', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA, doctorB], now);
    state = updateEdits(state, '01067', 'kvs-1', {
      notes: 'Rückruf',
      timesOverride: 'Fr 14:00',
      done: true,
    });

    const updatedRecord = { ...doctorA, sourceTimes: 'Neue Zeiten' };
    state = mergeRefresh(state, '01067', [updatedRecord], later);

    expect(state.lists['01067'].doctors).toEqual({ 'kvs-1': updatedRecord });
    expect(state.lists['01067'].edits['kvs-1']).toEqual({
      notes: 'Rückruf',
      timesOverride: 'Fr 14:00',
      done: true,
    });
    expect(state.lists['01067'].updatedAt).toBe(later);
  });

  it('drops doctors that are no longer returned', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA, doctorB], now);
    state = mergeRefresh(state, '01067', [doctorA], later);
    expect(Object.keys(state.lists['01067'].doctors)).toEqual(['kvs-1']);
    expect(state.lists['01067'].edits['kvs-2']).toBeUndefined();
  });

  it('leaves another PLZ untouched', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    state = mergeRefresh(state, '04109', [doctorB], later);
    expect(state.lists['01067'].doctors).toEqual({ 'kvs-1': doctorA });
    expect(state.lists['04109'].doctors).toEqual({ 'kvs-2': doctorB });
  });
});

describe('updateEdits', () => {
  it('changes one doctor in one PLZ', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA, doctorB], now);
    state = updateEdits(state, '01067', 'kvs-1', { notes: 'Rückruf' });
    expect(state.lists['01067'].edits).toEqual({
      'kvs-1': { ...emptyEdits, notes: 'Rückruf' },
      'kvs-2': emptyEdits,
    });
  });

  it('ignores an unknown doctor', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    expect(updateEdits(state, '01067', 'unknown', { done: true })).toBe(state);
  });
});

describe('parseState', () => {
  it('reads a saved state', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    expect(parseState(JSON.stringify(state))).toEqual({ state, valid: true });
  });

  it('reports corrupt JSON', () => {
    expect(parseState('{oops')).toEqual({ state: createEmptyState(), valid: false });
  });

  it('reports an unknown schema version', () => {
    expect(parseState(JSON.stringify({ version: 2, lists: {} }))).toEqual({
      state: createEmptyState(),
      valid: false,
    });
  });

  it('reports malformed lists', () => {
    expect(parseState(JSON.stringify({ version: 1, lists: { '01067': null } }))).toEqual({
      state: createEmptyState(),
      valid: false,
    });
  });
});
