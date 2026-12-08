import { describe, expect, it } from 'vitest';
import { DEFAULT_UMKREIS, isRadiusOptions, isUmkreis } from '../../src/domain/umkreis';

describe('Umkreis', () => {
  it('validates input syntax independently of the available radii', () => {
    expect(isUmkreis(DEFAULT_UMKREIS)).toBe(true);
    expect(isUmkreis('10')).toBe(true);
    expect(isUmkreis('1')).toBe(true);
    expect(isUmkreis('7')).toBe(true);
    expect(isUmkreis('7&other=1')).toBe(false);
    expect(isUmkreis(['10'])).toBe(false);
  });

  it('validates options with source-provided labels and distinct values', () => {
    expect(isRadiusOptions([{ value: '1', label: '1 Kilometer' }])).toBe(true);
    expect(isRadiusOptions([{ value: '1', label: '1 km' }, { value: '1', label: 'duplicate' }])).toBe(false);
    expect(isRadiusOptions([{ value: '1', label: '' }])).toBe(false);
  });
});
