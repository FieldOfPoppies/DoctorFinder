import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpSource } from '../../src/data/httpSource';
import type { DoctorRecord } from '../../src/domain/types';

const doctor: DoctorRecord = {
  id: 'a1',
  name: 'Frau Beispiel',
  address: '01187 Dresden',
  phone: '0351 123456',
  specialty: 'Psychotherapie',
  sourceTimes: 'Mo 09:00',
};

function response(ok: boolean, status: number, body: unknown): Response {
  return { ok, status, json: async () => body } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HttpSource', () => {
  it('requests the PLZ and returns the doctors', async () => {
    const fetchMock = vi.fn(async () =>
      response(true, 200, { doctors: [doctor], fetchedAt: '2026-11-26T10:00:00.000Z' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const source = new HttpSource();
    await expect(source.search('01187')).resolves.toEqual([doctor]);
    expect(fetchMock).toHaveBeenCalledWith('/api/doctors?plz=01187&umkreis=-SAXONY-');
    expect(source.lastFetchedAt).toBe('2026-11-26T10:00:00.000Z');
  });

  it('passes the Umkreis to the API', async () => {
    const fetchMock = vi.fn(async () => response(true, 200, { doctors: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await new HttpSource().search('01187', '10');
    expect(fetchMock).toHaveBeenCalledWith('/api/doctors?plz=01187&umkreis=10');
  });

  it('uses the server error message', async () => {
    vi.stubGlobal('fetch', async () => response(false, 502, { error: 'KVS nicht erreichbar' }));

    await expect(new HttpSource().search('01187')).rejects.toThrow('KVS nicht erreichbar');
  });

  it('rejects an invalid response body', async () => {
    vi.stubGlobal('fetch', async () => response(true, 200, {}));

    await expect(new HttpSource().search('01187')).rejects.toThrow('Ungültige Antwort');
  });
});
