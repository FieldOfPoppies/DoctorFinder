import {
  activeProfile,
  addProfile,
  createEmptyCatalog,
  parseProfileCatalog,
  selectProfile,
  trashActiveProfile,
  type ProfileCatalog,
  type ProfileCatalogResult,
} from '../domain/profiles';
import { createEmptyState, parseState } from '../domain/state';
import type { AppState, ParseResult } from '../domain/types';

export const LEGACY_STATE_KEY = 'doctorfinder.v1';
export const PROFILE_INDEX_KEY = 'doctorfinder.profiles.v1';

export function profileStateKey(id: string): string {
  return `${LEGACY_STATE_KEY}:profile:${id}`;
}

export interface AppStorage {
  load(): ParseResult;
  loadProfile(id: string): ParseResult;
  save(state: AppState, profileId?: string): boolean;
  profiles(): ProfileCatalog;
  createProfile(name: string): ProfileCatalog | null;
  selectProfile(id: string): ProfileCatalog | null;
  deleteActiveProfile(): ProfileCatalog | null;
}

export class BrowserStorage implements AppStorage {
  private readonly store: Storage;

  constructor(store: Storage = window.localStorage) {
    this.store = store;
  }

  private writeState(id: string, state: AppState): boolean {
    try {
      this.store.setItem(profileStateKey(id), JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  private writeCatalog(catalog: ProfileCatalog): boolean {
    try {
      this.store.setItem(PROFILE_INDEX_KEY, JSON.stringify(catalog));
      return true;
    } catch {
      return false;
    }
  }

  private migrateLegacy(): ProfileCatalogResult {
    const catalog = createEmptyCatalog();
    let legacyRaw: string | null = null;

    try {
      legacyRaw = this.store.getItem(LEGACY_STATE_KEY);
      const raw = legacyRaw ?? JSON.stringify(createEmptyState());
      const valid = legacyRaw === null || parseState(legacyRaw).valid;
      this.store.setItem(profileStateKey(catalog.activeId), raw);
      this.store.setItem(PROFILE_INDEX_KEY, JSON.stringify(catalog));
      if (legacyRaw !== null) this.store.removeItem(LEGACY_STATE_KEY);
      return { catalog, valid };
    } catch {
      return { catalog, valid: false };
    }
  }

  private readCatalog(): ProfileCatalogResult {
    try {
      const raw = this.store.getItem(PROFILE_INDEX_KEY);
      if (raw === null) {
        return this.migrateLegacy();
      }

      const parsed = parseProfileCatalog(raw);
      if (parsed.valid) {
        return parsed;
      }

      const catalog = createEmptyCatalog();
      this.writeState(catalog.activeId, createEmptyState());
      this.writeCatalog(catalog);
      return { catalog, valid: false };
    } catch {
      return { catalog: createEmptyCatalog(), valid: false };
    }
  }

  private newId(): string {
    const uuid = globalThis.crypto?.randomUUID?.();
    return uuid ? `p-${uuid}` : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  load(): ParseResult {
    const { catalog, valid } = this.readCatalog();
    const profile = activeProfile(catalog);
    if (!profile) {
      return { state: createEmptyState(), valid: false };
    }

    let result: ParseResult;
    try {
      result = parseState(this.store.getItem(profileStateKey(profile.id)) ?? '');
    } catch {
      result = { state: createEmptyState(), valid: false };
    }
    return { state: result.state, valid: valid && result.valid };
  }

  loadProfile(id: string): ParseResult {
    try {
      return parseState(this.store.getItem(profileStateKey(id)) ?? '');
    } catch {
      return { state: createEmptyState(), valid: false };
    }
  }

  save(state: AppState, profileId?: string): boolean {
    const id = profileId ?? activeProfile(this.readCatalog().catalog)?.id;
    return id ? this.writeState(id, state) : false;
  }

  profiles(): ProfileCatalog {
    return this.readCatalog().catalog;
  }

  createProfile(name: string): ProfileCatalog | null {
    const catalog = this.readCatalog().catalog;
    const next = addProfile(catalog, name, this.newId());
    if (!next) return null;

    const profile = activeProfile(next);
    if (!profile || !this.writeState(profile.id, createEmptyState())) return null;
    return this.writeCatalog(next) ? next : null;
  }

  selectProfile(id: string): ProfileCatalog | null {
    const next = selectProfile(this.readCatalog().catalog, id);
    return next && this.writeCatalog(next) ? next : null;
  }

  deleteActiveProfile(): ProfileCatalog | null {
    const catalog = this.readCatalog().catalog;
    if (!activeProfile(catalog)) return null;

    const remaining = catalog.profiles.filter((profile) => profile.id !== catalog.activeId);
    const replacement = remaining.length
      ? { id: 'unused', name: 'Standard' }
      : { id: this.newId(), name: 'Standard' };
    const next = trashActiveProfile(catalog, replacement, new Date().toISOString());

    if (replacement.id !== 'unused' && !this.writeState(replacement.id, createEmptyState())) {
      return null;
    }
    return this.writeCatalog(next) ? next : null;
  }
}
