import { describe, expect, it } from 'vitest';
import { createEmptyState, mergeRefresh } from '../../src/domain/state';
import { createEmptyCatalog } from '../../src/domain/profiles';
import {
  BrowserStorage,
  LEGACY_STATE_KEY,
  PROFILE_INDEX_KEY,
  profileStateKey,
} from '../../src/ui/storage';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null;
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  clear(): void {
    this.values.clear();
  }
}

const list = (plz: string) => ({
  plz,
  doctorIds: [`${plz}-1`],
  updatedAt: '2026-11-26T12:00:00.000Z',
});

const stateWith = (plz: string) =>
  mergeRefresh(createEmptyState(), plz, [
    {
      id: `${plz}-1`,
      name: `Doctor ${plz}`,
      address: `${plz} Musterstraße`,
      phone: '0351 123456',
      specialty: 'Psychotherapie',
      sourceTimes: 'Mo 09:00',
    },
  ], '2026-11-26T12:00:00.000Z');

describe('BrowserStorage profiles', () => {
  it('migrates legacy data into the active Standard profile', () => {
    const store = new MemoryStorage();
    const legacy = stateWith('01067');
    store.setItem(LEGACY_STATE_KEY, JSON.stringify(legacy));

    const storage = new BrowserStorage(store);

    expect(storage.load().state.lists['01067']).toEqual(list('01067'));
    expect(store.getItem(profileStateKey('standard'))).toBe(JSON.stringify(legacy));
    expect(store.getItem(LEGACY_STATE_KEY)).toBeNull();
    expect(storage.profiles()).toEqual(createEmptyCatalog());
  });

  it('keeps invalid legacy data invalid after migration', () => {
    const store = new MemoryStorage();
    store.setItem(LEGACY_STATE_KEY, 'not json');

    expect(new BrowserStorage(store).load().valid).toBe(false);
  });

  it('keeps state separate across create, select and delete', () => {
    const store = new MemoryStorage();
    const storage = new BrowserStorage(store);
    const initial = stateWith('01067');
    expect(storage.save(initial)).toBe(true);

    const withAnna = storage.createProfile('Anna')!;
    const annaId = withAnna.profiles.find((profile) => profile.name === 'Anna')!.id;
    expect(withAnna.activeId).toBe(annaId);
    expect(storage.load().state).toEqual(createEmptyState());

    const annaState = stateWith('04109');
    expect(storage.save(annaState)).toBe(true);

    expect(storage.selectProfile('standard')?.activeId).toBe('standard');
    expect(storage.load().state.lists['01067']).toEqual(list('01067'));

    const afterDelete = storage.deleteActiveProfile()!;
    expect(afterDelete.profiles.map((profile) => profile.name)).toEqual(['Anna']);
    expect(afterDelete.trashed.map((profile) => profile.name)).toContain('Standard');
    expect(store.getItem(profileStateKey('standard'))).not.toBeNull();
    expect(store.getItem(PROFILE_INDEX_KEY)).toContain('Standard');
    expect(storage.load().state.lists['04109']).toEqual(list('04109'));
  });

  it('reads another profile state without switching the active profile', () => {
    const storage = new BrowserStorage(new MemoryStorage());
    const created = storage.createProfile('Anna')!;
    const annaId = created.profiles.find((profile) => profile.name === 'Anna')!.id;
    expect(storage.save(stateWith('04109'))).toBe(true);
    expect(storage.selectProfile('standard')?.activeId).toBe('standard');

    expect(storage.load().state).toEqual(createEmptyState());
    expect(storage.loadProfile(annaId).state.lists['04109']).toEqual(list('04109'));
    expect(storage.profiles().activeId).toBe('standard');
  });

  it('creates a fresh Standard profile after deleting the last one', () => {
    const storage = new BrowserStorage(new MemoryStorage());
    const before = storage.profiles();

    const after = storage.deleteActiveProfile()!;

    expect(after.profiles).toHaveLength(1);
    expect(after.profiles[0].name).toBe('Standard');
    expect(after.profiles[0].id).not.toBe(before.activeId);
    expect(storage.load().state).toEqual(createEmptyState());
  });
});
