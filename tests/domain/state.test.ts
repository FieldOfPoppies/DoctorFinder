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
const emptyEdits = { notes: '', timesOverride: null, done: false, outcome: 'none' };

describe('createEmptyState', () => {
  it('returns a versioned state without lists or doctors', () => {
    expect(createEmptyState()).toEqual({ version: 2, doctors: {}, edits: {}, lists: {} });
  });
});

describe('mergeRefresh', () => {
  it('adds doctors globally and keeps ids per PLZ', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA, doctorB], now);
    expect(state.doctors).toEqual({ 'kvs-1': doctorA, 'kvs-2': doctorB });
    expect(state.edits).toEqual({ 'kvs-1': emptyEdits, 'kvs-2': emptyEdits });
    expect(state.lists['01067']).toEqual({
      plz: '01067',
      doctorIds: ['kvs-1', 'kvs-2'],
      updatedAt: now,
    });
  });

  it('keeps edits when a doctor is returned by another search', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    state = updateEdits(state, 'kvs-1', {
      notes: 'Rückruf',
      timesOverride: 'Fr 14:00',
      outcome: 'appointment',
    });

    const updatedRecord = { ...doctorA, sourceTimes: 'Neue Zeiten' };
    state = mergeRefresh(state, '01067', [updatedRecord], later);

    expect(state.doctors['kvs-1']).toEqual(updatedRecord);
    expect(state.edits['kvs-1']).toEqual({
      notes: 'Rückruf',
      timesOverride: 'Fr 14:00',
      outcome: 'appointment',
      done: false,
    });
    expect(state.lists['01067'].updatedAt).toBe(later);
  });

  it('keeps edits when a doctor is found in another PLZ', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    state = updateEdits(state, 'kvs-1', { notes: 'Rückruf' });
    state = mergeRefresh(state, '04109', [doctorA], later);

    expect(state.lists['01067'].doctorIds).toEqual(['kvs-1']);
    expect(state.lists['04109'].doctorIds).toEqual(['kvs-1']);
    expect(state.edits['kvs-1'].notes).toBe('Rückruf');
  });

  it('removes a doctor from one PLZ list without deleting its edits', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA, doctorB], now);
    state = updateEdits(state, 'kvs-2', { notes: 'Behalten' });
    state = mergeRefresh(state, '01067', [doctorA], later);

    expect(state.lists['01067'].doctorIds).toEqual(['kvs-1']);
    expect(state.doctors['kvs-2']).toEqual(doctorB);
    expect(state.edits['kvs-2'].notes).toBe('Behalten');
  });

  it('deduplicates ids returned by one search', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA, doctorA], now);
    expect(state.lists['01067'].doctorIds).toEqual(['kvs-1']);
  });
});

describe('updateEdits', () => {
  it('changes one doctor globally', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA, doctorB], now);
    state = updateEdits(state, 'kvs-1', { notes: 'Rückruf' });
    expect(state.edits).toEqual({
      'kvs-1': { ...emptyEdits, notes: 'Rückruf' },
      'kvs-2': emptyEdits,
    });
  });

  it('syncs done when an outcome changes', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    state = updateEdits(state, 'kvs-1', { outcome: 'otherDone' });
    expect(state.edits['kvs-1']).toMatchObject({ outcome: 'otherDone', done: true });

    state = updateEdits(state, 'kvs-1', { outcome: 'none' });
    expect(state.edits['kvs-1']).toMatchObject({ outcome: 'none', done: false });
  });

  it('syncs the outcome when the legacy done flag changes', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    state = updateEdits(state, 'kvs-1', { done: true });
    expect(state.edits['kvs-1'].outcome).toBe('otherDone');

    state = updateEdits(state, 'kvs-1', { done: false });
    expect(state.edits['kvs-1'].outcome).toBe('none');
  });

  it('keeps an existing done outcome when the legacy flag stays true', () => {
    let state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    state = updateEdits(state, 'kvs-1', { outcome: 'declined' });
    state = updateEdits(state, 'kvs-1', { done: true });
    expect(state.edits['kvs-1'].outcome).toBe('declined');
  });

  it('ignores an unknown doctor', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    expect(updateEdits(state, 'unknown', { done: true })).toBe(state);
  });
});

describe('parseState', () => {
  it('loads legacy Follow-up as open without losing notes or times', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    const raw = JSON.stringify({ ...state, edits: {
      'kvs-1': { outcome: 'followup', done: true, notes: 'Rückruf', timesOverride: 'Fr 14:00' },
    } });
    const result = parseState(raw);
    expect(result.valid).toBe(true);
    expect(result.state.edits['kvs-1']).toEqual({
      outcome: 'none', done: false, notes: 'Rückruf', timesOverride: 'Fr 14:00',
    });
  });

  it('reads a version 2 state', () => {
    const state = mergeRefresh(createEmptyState(), '01067', [doctorA], now);
    expect(parseState(JSON.stringify(state))).toEqual({ state, valid: true });
  });

  it('adds outcomes to version 2 edits written before the status feature', () => {
    const legacy = {
      version: 2,
      doctors: { 'kvs-1': doctorA, 'kvs-2': doctorB },
      edits: {
        'kvs-1': { notes: '', timesOverride: null, done: true },
        'kvs-2': { notes: '', timesOverride: null, done: false },
      },
      lists: {
        '01067': { plz: '01067', doctorIds: ['kvs-1', 'kvs-2'], updatedAt: now },
      },
    };

    const parsed = parseState(JSON.stringify(legacy));
    expect(parsed.valid).toBe(true);
    expect(parsed.state.edits['kvs-1'].outcome).toBe('otherDone');
    expect(parsed.state.edits['kvs-2'].outcome).toBe('none');
  });

  it('migrates a version 1 state and merges edits', () => {
    const oldState = {
      version: 1,
      lists: {
        '01067': {
          plz: '01067',
          doctors: { 'kvs-1': doctorA },
          edits: { 'kvs-1': { notes: 'Rückruf', timesOverride: 'Fr 14:00', done: true } },
          updatedAt: now,
        },
        '04109': {
          plz: '04109',
          doctors: { 'kvs-1': doctorA, 'kvs-2': doctorB },
          edits: { 'kvs-1': emptyEdits, 'kvs-2': emptyEdits },
          updatedAt: later,
        },
      },
    };

    expect(parseState(JSON.stringify(oldState))).toEqual({
      state: {
        version: 2,
        doctors: { 'kvs-1': doctorA, 'kvs-2': doctorB },
        edits: {
          'kvs-1': {
            notes: 'Rückruf',
            timesOverride: 'Fr 14:00',
            done: true,
            outcome: 'otherDone',
          },
          'kvs-2': emptyEdits,
        },
        lists: {
          '01067': { plz: '01067', doctorIds: ['kvs-1'], updatedAt: now },
          '04109': { plz: '04109', doctorIds: ['kvs-1', 'kvs-2'], updatedAt: later },
        },
      },
      valid: true,
    });
  });

  it('reports corrupt JSON', () => {
    expect(parseState('{oops')).toEqual({ state: createEmptyState(), valid: false });
  });

  it('reports an unknown schema version', () => {
    expect(parseState(JSON.stringify({ version: 3, lists: {} }))).toEqual({
      state: createEmptyState(),
      valid: false,
    });
  });

  it('reports malformed lists', () => {
    expect(
      parseState(JSON.stringify({ version: 2, doctors: {}, edits: {}, lists: { '01067': null } })),
    ).toEqual({ state: createEmptyState(), valid: false });
  });
});
