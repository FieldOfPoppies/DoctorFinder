import type { DoctorRecord } from './types';

export type SearchPhase = 'connect' | 'list' | 'details' | 'merge';
export type SearchVariant = 'plain' | 'pt';

export interface SearchProgress {
  phase: SearchPhase;
  variant?: SearchVariant;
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

function variantName(variant: SearchVariant | undefined): string {
  return variant === 'pt' ? 'PT-Suche' : 'Grundsuche';
}

export function progressLabel(progress: SearchProgress): string {
  const variant = variantName(progress.variant);
  if (progress.phase === 'connect') return `Verbindung zur KVS wird aufgebaut (${variant}) …`;
  if (progress.phase === 'merge') return 'Ergebnisse werden zusammengeführt …';
  if (progress.phase === 'list') {
    if (progress.current && progress.total) {
      return `${variant}: Ergebnisseite ${progress.current}/${progress.total} wird gelesen …`;
    }
    return `${variant}: Ergebnisliste wird gelesen …`;
  }
  if (progress.current && progress.total) {
    return `${variant}: Detailseite ${progress.current}/${progress.total} wird gelesen …`;
  }
  return `${variant}: Detailseiten werden gelesen …`;
}

export function progressAnnouncement(progress: SearchProgress): string {
  if (progress.phase === 'connect') {
    return `Suche läuft: Verbindung zur KVS wird aufgebaut (${variantName(progress.variant)}).`;
  }
  if (progress.phase === 'merge') return 'Suche läuft: Ergebnisse werden zusammengeführt.';
  if (progress.phase === 'list') return `Suche läuft: ${variantName(progress.variant)} liest die Ergebnisliste.`;
  return `Suche läuft: ${variantName(progress.variant)} liest die Detailseiten.`;
}

export function progressPercent(progress: SearchProgress): number | null {
  if (!progress.current || !progress.total || progress.total <= 0) return null;
  return Math.min(100, Math.round((progress.current / progress.total) * 100));
}
