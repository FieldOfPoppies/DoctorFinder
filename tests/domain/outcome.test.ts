import { describe, expect, it } from 'vitest';
import { doneForOutcome, isOutcome, parseOutcome } from '../../src/domain/outcome';

describe('isOutcome', () => {
  it('accepts the six supported outcomes', () => {
    expect(['none', 'otherDone', 'declined', 'waitlist', 'appointment', 'retry'].every(isOutcome)).toBe(true);
    expect(isOutcome('followup')).toBe(false);
    expect(isOutcome('unknown')).toBe(false);
  });
});

describe('parseOutcome', () => {
  it('reads internal values and German labels', () => {
    expect(parseOutcome('followup', false)).toBe('none');
    expect(parseOutcome('Follow-up', true)).toBe('none');
    expect(parseOutcome('Sonstige erledigt', false)).toBe('otherDone');
    expect(parseOutcome('Erledigt', false)).toBe('otherDone');
    expect(parseOutcome('abgelehnt', true)).toBe('declined');
    expect(parseOutcome('offen', true)).toBe('none');
  });

  it('falls back to the legacy done flag for unknown values', () => {
    expect(parseOutcome('', true)).toBe('otherDone');
    expect(parseOutcome(undefined, true)).toBe('otherDone');
    expect(parseOutcome('mystery', false)).toBe('none');
  });
});

describe('doneForOutcome', () => {
  it('treats only declined and completed as done', () => {
    expect(doneForOutcome('none')).toBe(false);
    expect(doneForOutcome('otherDone')).toBe(true);
    expect(doneForOutcome('declined')).toBe(true);
    expect(doneForOutcome('waitlist')).toBe(false);
    expect(doneForOutcome('appointment')).toBe(false);
    expect(doneForOutcome('retry')).toBe(false);
  });
});
