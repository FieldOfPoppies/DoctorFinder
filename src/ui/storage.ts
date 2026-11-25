import { createEmptyState, parseState } from '../domain/state';
import type { AppState, ParseResult } from '../domain/types';

export interface AppStorage {
  load(): ParseResult;
  save(state: AppState): boolean;
}

export class BrowserStorage implements AppStorage {
  constructor(
    private readonly store: Storage = window.localStorage,
    private readonly key = 'doctorfinder.v1',
  ) {}

  load(): ParseResult {
    try {
      return parseState(this.store.getItem(this.key) ?? '');
    } catch {
      return { state: createEmptyState(), valid: false };
    }
  }

  save(state: AppState): boolean {
    try {
      this.store.setItem(this.key, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }
}
