import { describe, expect, it } from 'vitest';
import {
  addProfile,
  createEmptyCatalog,
  parseProfileCatalog,
  selectProfile,
  trashActiveProfile,
} from '../../src/domain/profiles';

const catalog = () => createEmptyCatalog();

describe('parseProfileCatalog', () => {
  it('reads a valid catalog', () => {
    const value = catalog();
    value.profiles.push({ id: 'anna', name: 'Anna' });
    value.activeId = 'anna';

    const result = parseProfileCatalog(JSON.stringify(value));

    expect(result.valid).toBe(true);
    expect(result.catalog).toEqual(value);
  });

  it('replaces an invalid catalog with a fresh Standard catalog', () => {
    const result = parseProfileCatalog('{"version":2}');

    expect(result.valid).toBe(false);
    expect(result.catalog).toEqual(catalog());
  });
});

describe('addProfile', () => {
  it('trims the name and makes the new profile active', () => {
    const result = addProfile(catalog(), '  Anna  ', 'anna');

    expect(result?.profiles).toEqual([
      { id: 'standard', name: 'Standard' },
      { id: 'anna', name: 'Anna' },
    ]);
    expect(result?.activeId).toBe('anna');
  });

  it('rejects duplicate names case-insensitively', () => {
    const value = catalog();
    value.profiles.push({ id: 'anna', name: 'Anna' });

    expect(addProfile(value, '  ANNA ', 'other')).toBeNull();
  });
});

describe('selectProfile', () => {
  it('selects an existing profile and rejects unknown ids', () => {
    const value = catalog();
    value.profiles.push({ id: 'anna', name: 'Anna' });

    expect(selectProfile(value, 'anna')?.activeId).toBe('anna');
    expect(selectProfile(value, 'missing')).toBeNull();
  });
});

describe('trashActiveProfile', () => {
  it('moves the active profile to trash and selects the next one', () => {
    const value = catalog();
    value.profiles.push({ id: 'anna', name: 'Anna' });
    value.activeId = 'anna';

    const result = trashActiveProfile(value, { id: 'bernd', name: 'Bernd' }, '2026-11-26T12:00:00.000Z');

    expect(result.profiles).toEqual([{ id: 'standard', name: 'Standard' }]);
    expect(result.activeId).toBe('standard');
    expect(result.trashed).toEqual([
      { id: 'anna', name: 'Anna', deletedAt: '2026-11-26T12:00:00.000Z' },
    ]);
  });

  it('uses the supplied replacement when deleting the last active profile', () => {
    const result = trashActiveProfile(
      catalog(),
      { id: 'fresh', name: 'Standard' },
      '2026-11-26T12:00:00.000Z',
    );

    expect(result.profiles).toEqual([{ id: 'fresh', name: 'Standard' }]);
    expect(result.activeId).toBe('fresh');
    expect(result.trashed[0].id).toBe('standard');
  });
});
