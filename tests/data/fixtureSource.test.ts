import { describe, expect, it } from 'vitest';
import { FixtureSource } from '../../src/data/fixtureSource';

const source = new FixtureSource();

describe('FixtureSource', () => {
  it('returns the doctors for a known PLZ', async () => {
    const doctors = await source.search('01067');
    expect(doctors).toHaveLength(2);
    expect(doctors[0]).toMatchObject({
      id: 'kvs-1',
      name: 'Frau Dr. med. Muster',
      phone: '0351 123456',
    });
  });

  it('returns no doctors for an unknown PLZ', async () => {
    expect(await source.search('99999')).toEqual([]);
  });
});
