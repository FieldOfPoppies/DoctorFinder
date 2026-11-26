import type { DoctorRecord } from '../domain/types';
import { DEFAULT_UMKREIS } from '../domain/umkreis';
import type { DoctorSource } from './source';

interface DoctorsResponse {
  doctors?: unknown;
  error?: string;
  fetchedAt?: unknown;
}

export class HttpSource implements DoctorSource {
  lastFetchedAt: string | null = null;

  async search(plz: string, umkreis = DEFAULT_UMKREIS): Promise<DoctorRecord[]> {
    const params = new URLSearchParams({ plz, umkreis });
    const response = await fetch(`/api/doctors?${params.toString()}`);
    const payload = (await response.json().catch(() => ({}))) as DoctorsResponse;

    if (!response.ok) {
      throw new Error(payload.error ?? `Serverfehler (${response.status}).`);
    }
    if (!Array.isArray(payload.doctors)) {
      throw new Error('Ungültige Antwort vom Server.');
    }

    this.lastFetchedAt = typeof payload.fetchedAt === 'string' ? payload.fetchedAt : null;
    return payload.doctors as DoctorRecord[];
  }
}
