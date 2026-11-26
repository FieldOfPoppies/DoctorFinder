import { describe, expect, it } from 'vitest';
import { DEFAULT_UMKREIS, isUmkreis, umkreisLabel } from '../../src/domain/umkreis';

describe('Umkreis', () => {
  it('accepts only the KVS dropdown values', () => {
    expect(isUmkreis(DEFAULT_UMKREIS)).toBe(true);
    expect(isUmkreis('10')).toBe(true);
    expect(isUmkreis('1')).toBe(false);
    expect(isUmkreis('7')).toBe(false);
  });

  it('maps values to German labels', () => {
    expect(umkreisLabel('-SAXONY-')).toBe('[leer]');
    expect(umkreisLabel('50')).toBe('50 km');
  });
});
