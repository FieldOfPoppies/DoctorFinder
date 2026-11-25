import { describe, expect, it } from 'vitest';
import { plzFromAddress } from '../../src/domain/plz';

describe('plzFromAddress', () => {
  it('finds a leading postcode', () => {
    expect(plzFromAddress('01239 Dresden')).toBe('01239');
  });

  it('finds a postcode later in the address', () => {
    expect(plzFromAddress('Prohliser Allee 10, 01239 Dresden')).toBe('01239');
  });

  it('returns null when there is no postcode', () => {
    expect(plzFromAddress('Prohliser Allee 10, Dresden')).toBeNull();
  });
});
