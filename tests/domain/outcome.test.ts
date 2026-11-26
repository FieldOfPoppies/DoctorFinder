import { describe, expect, it } from 'vitest';
import { doneForOutcome, isOutcome, parseOutcome } from '../../src/domain/outcome';

describe('isOutcome', () => {
  it('accepts the four supported outcomes', () => {
    expect(['none', 'otherDone', 'declined', 'followup'].every(isOutcome)).toBe(true);
    expect(isOutcome('unknown')).toBe(false);
  });
});

describe('parseOutcome', () => {
  it('reads internal values and German labels', () => {
    expect(parseOutcome('followup', false)).toBe('followup');
    expect(parseOutcome('Follow-up', false)).toBe('followup');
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
  it('treats every outcome except offen as done', () => {
    expect(doneForOutcome('none')).toBe(false);
    expect(doneForOutcome('otherDone')).toBe(true);
    expect(doneForOutcome('declined')).toBe(true);
    expect(doneForOutcome('followup')).toBe(true);
  });
});
