import type { SearchProgress } from '../domain/searchProgress';
import type { DoctorRecord } from '../domain/types';
import type { RadiusOption } from '../domain/umkreis';

export interface SearchOptions {
  signal?: AbortSignal;
  onProgress?: (progress: SearchProgress) => void;
}

export interface DoctorSource {
  radii(plz: string, signal?: AbortSignal): Promise<RadiusOption[]>;
  search(plz: string, umkreis?: string, options?: SearchOptions): Promise<DoctorRecord[]>;
}
