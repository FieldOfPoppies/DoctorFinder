import type { SearchProgress } from '../domain/searchProgress';
import type { DoctorRecord } from '../domain/types';

export interface SearchOptions {
  signal?: AbortSignal;
  onProgress?: (progress: SearchProgress) => void;
}

export interface DoctorSource {
  search(plz: string, umkreis?: string, options?: SearchOptions): Promise<DoctorRecord[]>;
}
