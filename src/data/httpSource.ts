import type { DoctorSource, SearchOptions } from './source';
import type { SearchStreamEvent } from '../domain/searchProgress';
import type { DoctorRecord } from '../domain/types';
import { DEFAULT_UMKREIS, isRadiusOptions, type RadiusOption } from '../domain/umkreis';

interface ResultPayload {
  doctors?: unknown;
  fetchedAt?: unknown;
}

async function checkResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const payload = (await response.json().catch(() => null)) as { error?: unknown } | null;
  throw new Error(typeof payload?.error === 'string' ? payload.error : `Serverfehler (${response.status}).`);
}

export class HttpSource implements DoctorSource {
  lastFetchedAt: string | null = null;

  async radii(plz: string, signal?: AbortSignal): Promise<RadiusOption[]> {
    const response = await fetch(`/api/radii?${new URLSearchParams({ plz })}`, { signal });
    await checkResponse(response);
    const payload = (await response.json().catch(() => null)) as { plz?: unknown; options?: unknown } | null;
    if (payload?.plz !== plz || !isRadiusOptions(payload.options)) throw new Error('Ungültige Antwort vom Server.');
    return payload.options;
  }

  async search(plz: string, umkreis: string = DEFAULT_UMKREIS, options: SearchOptions = {}): Promise<DoctorRecord[]> {
    const params = new URLSearchParams({ plz, umkreis });
    const response = await fetch(`/api/doctors?${params.toString()}`, {
      headers: { Accept: 'application/x-ndjson' },
      signal: options.signal,
    });

    await checkResponse(response);
    if (!response.body) {
      const payload = (await response.json().catch(() => ({}))) as ResultPayload;
      return this.applyResult(payload);
    }
    return this.readStream(response.body, options.onProgress);
  }

  private applyResult(payload: ResultPayload): DoctorRecord[] {
    if (!Array.isArray(payload.doctors)) {
      throw new Error('Ungültige Antwort vom Server.');
    }
    this.lastFetchedAt = typeof payload.fetchedAt === 'string' ? payload.fetchedAt : null;
    return payload.doctors as DoctorRecord[];
  }

  private readStream(
    body: ReadableStream<Uint8Array>,
    onProgress: SearchOptions['onProgress'],
  ): Promise<DoctorRecord[]> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const handleLine = (line: string): DoctorRecord[] | null => {
      if (!line.trim()) return null;
      let event: SearchStreamEvent;
      try {
        event = JSON.parse(line) as SearchStreamEvent;
      } catch {
        throw new Error('Ungültige Antwort vom Server.');
      }
      if (event.type === 'progress') {
        onProgress?.(event.progress);
        return null;
      }
      if (event.type === 'error') {
        throw new Error(event.error || 'Unbekannter Fehler');
      }
      if (event.type === 'result') {
        return this.applyResult(event.result);
      }
      throw new Error('Ungültige Antwort vom Server.');
    };

    return (async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const result = handleLine(line);
          if (result) return result;
        }
      }
      buffer += decoder.decode();
      const result = handleLine(buffer);
      if (result) return result;
      throw new Error('Ungültige Antwort vom Server.');
    })();
  }
}
