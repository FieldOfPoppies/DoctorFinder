import { describe, expect, it } from 'vitest';
import { validatePlz } from '../../src/domain/plz';

describe('validatePlz', () => {
  it('accepts a five digit postal code', () => {
    expect(validatePlz('01067')).toBe(true);
  });

  it('rejects an empty value', () => {
    expect(validatePlz('')).toBe(false);
  });

  it('rejects postal codes that are too short or too long', () => {
    expect(validatePlz('1234')).toBe(false);
    expect(validatePlz('123456')).toBe(false);
  });

  it('rejects non digits', () => {
    expect(validatePlz('12a45')).toBe(false);
  });
});
