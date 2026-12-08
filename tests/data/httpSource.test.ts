import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpSource } from '../../src/data/httpSource';
import type { SearchStreamEvent } from '../../src/domain/searchProgress';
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

function streamResponse(events: SearchStreamEvent[]): Response {
  const encoder = new TextEncoder();
  const chunks = events.map((event) => encoder.encode(`${JSON.stringify(event)}\n`));
  let index = 0;
  return {
    ok: true,
    status: 200,
    json: async () => ({}),
    body: {
      getReader: () => ({
        read: async () =>
          index < chunks.length
            ? { done: false, value: chunks[index++] }
            : { done: true, value: undefined },
        cancel: async () => {},
      }),
    },
  } as unknown as Response;
}

function resultEvent(fetchedAt = '2026-11-26T10:00:00.000Z'): SearchStreamEvent {
  return {
    type: 'result',
    result: { plz: '01187', umkreis: '-SAXONY-', fetchedAt, doctors: [doctor] },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HttpSource', () => {
  it('passes postcode and cancellation signal for discovery and preserves source labels', async () => {
    const options = [{ value: '1', label: '1 Kilometer' }];
    const fetchMock = vi.fn(async () => response(true, 200, { plz: '01187', options }));
    vi.stubGlobal('fetch', fetchMock);
    const { signal } = new AbortController();
    await expect(new HttpSource().radii('01187', signal)).resolves.toEqual(options);
    expect(fetchMock).toHaveBeenCalledWith('/api/radii?plz=01187', { signal });
  });

  it('rejects discovery responses for another postcode or with invalid options', async () => {
    const source = new HttpSource();
    for (const body of [{ plz: '01917', options: [] }, { plz: '01187', options: [{ value: 'x', label: '10 km' }] }, null]) {
      vi.stubGlobal('fetch', async () => response(true, 200, body));
      await expect(source.radii('01187')).rejects.toThrow('Ungültige Antwort');
    }
  });

  it('requests the PLZ and returns the doctors', async () => {
    const fetchMock = vi.fn(async () => streamResponse([resultEvent()]));
    vi.stubGlobal('fetch', fetchMock);

    const source = new HttpSource();
    await expect(source.search('01187')).resolves.toEqual([doctor]);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/doctors?plz=01187&umkreis=-SAXONY-',
      expect.objectContaining({ headers: { Accept: 'application/x-ndjson' } }),
    );
    expect(source.lastFetchedAt).toBe('2026-11-26T10:00:00.000Z');
  });

  it('passes the Umkreis to the API', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => streamResponse([resultEvent()]));
    vi.stubGlobal('fetch', fetchMock);

    await new HttpSource().search('01187', '10');
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/doctors?plz=01187&umkreis=10');
  });

  it('reports streamed progress to the caller', async () => {
    const onProgress = vi.fn();
    const progress = { type: 'progress' as const, progress: { phase: 'details' as const, current: 12, total: 54 } };
    vi.stubGlobal('fetch', async () => streamResponse([progress, resultEvent()]));

    await new HttpSource().search('01187', '-SAXONY-', { onProgress });
    expect(onProgress).toHaveBeenCalledWith(progress.progress);
  });

  it('passes an AbortSignal to fetch', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => streamResponse([resultEvent()]));
    vi.stubGlobal('fetch', fetchMock);

    await new HttpSource().search('01187', '-SAXONY-', { signal: controller.signal });
    expect(fetchMock.mock.calls[0]![1]?.signal).toBe(controller.signal);
  });

  it('uses the server error message', async () => {
    vi.stubGlobal('fetch', async () => response(false, 502, { error: 'KVS nicht erreichbar' }));

    await expect(new HttpSource().search('01187')).rejects.toThrow('KVS nicht erreichbar');
  });

  it('surfaces streamed errors', async () => {
    vi.stubGlobal(
      'fetch',
      async () => streamResponse([{ type: 'error', error: 'KVS nicht erreichbar' }]),
    );

    await expect(new HttpSource().search('01187')).rejects.toThrow('KVS nicht erreichbar');
  });

  it('rejects an invalid response body', async () => {
    vi.stubGlobal('fetch', async () => streamResponse([{} as SearchStreamEvent]));

    await expect(new HttpSource().search('01187')).rejects.toThrow('Ungültige Antwort');
  });
});
