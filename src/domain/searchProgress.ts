import type { DoctorRecord } from './types';

export type SearchPhase = 'connect' | 'list' | 'details';

export interface SearchProgress {
  phase: SearchPhase;
  current?: number;
  total?: number;
}

export interface SearchResultPayload {
  plz: string;
  umkreis: string;
  fetchedAt: string;
  doctors: DoctorRecord[];
}

export type SearchStreamEvent =
  | { type: 'progress'; progress: SearchProgress }
  | { type: 'result'; result: SearchResultPayload }
  | { type: 'error'; error: string };

export function progressLabel(progress: SearchProgress): string {
  if (progress.phase === 'connect') return 'Verbindung zur KVS wird aufgebaut …';
  if (progress.phase === 'list') {
    if (progress.current && progress.total) {
      return `Ergebnisseite ${progress.current}/${progress.total} wird gelesen …`;
    }
    return 'Ergebnisliste wird gelesen …';
  }
  if (progress.current && progress.total) {
    return `Detailseite ${progress.current}/${progress.total} wird gelesen …`;
  }
  return 'Detailseiten werden gelesen …';
}

export function progressAnnouncement(progress: SearchProgress): string {
  if (progress.phase === 'connect') return 'Suche läuft: Verbindung zur KVS wird aufgebaut.';
  if (progress.phase === 'list') return 'Suche läuft: Ergebnisliste wird gelesen.';
  return 'Suche läuft: Detailseiten werden gelesen.';
}

export function progressPercent(progress: SearchProgress): number | null {
  if (!progress.current || !progress.total || progress.total <= 0) return null;
  return Math.min(100, Math.round((progress.current / progress.total) * 100));
}
