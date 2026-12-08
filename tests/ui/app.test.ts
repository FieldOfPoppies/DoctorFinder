import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { doctorId } from '../../src/data/doctorId';
import { parseDoctorCsv } from '../../src/domain/csv';
import type { DoctorSource, SearchOptions } from '../../src/data/source';
import {
  addProfile,
  createEmptyCatalog,
  selectProfile,
  trashActiveProfile,
  type ProfileCatalog,
  type ProfileInfo,
} from '../../src/domain/profiles';
import { createEmptyState, mergeRefresh, updateEdits } from '../../src/domain/state';
import type { Outcome } from '../../src/domain/outcome';
import type { AppState, DoctorRecord } from '../../src/domain/types';
import { mountApp } from '../../src/ui/app';
import type { AppStorage } from '../../src/ui/storage';

const doctor = (id: string, name: string, times = 'Mo 09:00'): DoctorRecord => ({
  id,
  name,
  address: `${id} Musterstraße`,
  phone: '0351 123456',
  specialty: 'Psychotherapie',
  sourceTimes: times,
});

const stateWith = (plz: string, record: DoctorRecord): AppState =>
  mergeRefresh(createEmptyState(), plz, [record]);

const stateWithOutcomes = (
  plz: string,
  records: DoctorRecord[],
  outcomes: Record<string, Outcome>,
): AppState => {
  let state = mergeRefresh(createEmptyState(), plz, records);
  for (const [id, outcome] of Object.entries(outcomes)) {
    state = updateEdits(state, id, { outcome });
  }
  return state;
};

interface TestStorageHandle {
  storage: AppStorage;
  save: Mock<(state: AppState) => boolean>;
  catalog: () => ProfileCatalog;
}

interface TestStorageOptions {
  state?: AppState;
  states?: Record<string, AppState>;
  profiles?: ProfileInfo[];
  activeId?: string;
  valid?: boolean;
}

function createTestStorage(options: TestStorageOptions = {}): TestStorageHandle {
  const profiles = options.profiles ?? [{ id: 'standard', name: 'Standard' }];
  let catalog: ProfileCatalog = {
    ...createEmptyCatalog(),
    profiles: profiles.map((profile) => ({ ...profile })),
    activeId: options.activeId ?? profiles[0].id,
    trashed: [],
  };
  const states = new Map<string, AppState>();
  for (const profile of profiles) states.set(profile.id, createEmptyState());
  for (const [id, state] of Object.entries(options.states ?? {})) states.set(id, state);
  if (options.state) states.set(catalog.activeId, options.state);
  let counter = profiles.length + 1;

  const cloneCatalog = (): ProfileCatalog => JSON.parse(JSON.stringify(catalog)) as ProfileCatalog;
  const save = vi.fn((state: AppState) => {
    states.set(catalog.activeId, state);
    return true;
  });

  const storage: AppStorage = {
    load: () => ({
      state: states.get(catalog.activeId) ?? createEmptyState(),
      valid: options.valid ?? true,
    }),
    loadProfile: (id) => ({
      state: states.get(id) ?? createEmptyState(),
      valid: options.valid ?? true,
    }),
    save,
    profiles: cloneCatalog,
    createProfile: (name) => {
      const next = addProfile(catalog, name, `profile-${counter++}`);
      if (!next) return null;
      catalog = next;
      states.set(catalog.activeId, createEmptyState());
      return cloneCatalog();
    },
    selectProfile: (id) => {
      const next = selectProfile(catalog, id);
      if (!next) return null;
      catalog = next;
      return cloneCatalog();
    },
    deleteActiveProfile: () => {
      const remaining = catalog.profiles.filter((profile) => profile.id !== catalog.activeId);
      const replacement = remaining.length
        ? undefined
        : { id: `profile-${counter++}`, name: 'Standard' };
      catalog = trashActiveProfile(
        catalog,
        replacement ?? { id: 'unused', name: 'Standard' },
        new Date().toISOString(),
      );
      if (replacement) states.set(replacement.id, createEmptyState());
      return cloneCatalog();
    },
  };

  return { storage, save, catalog: cloneCatalog };
}

const testRadii: DoctorSource['radii'] = async () => ['10', '25', '50'].map((value) => ({ value, label: `${value} km` }));

async function enterPlzAndLoadRadii(plz: string): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('#plz')!;
  input.value = plz;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(document.querySelector<HTMLSelectElement>('#umkreis')!.disabled).toBe(false));
}

function setup(
  byPlz: Record<string, DoctorRecord[]>,
  handle: TestStorageHandle = createTestStorage(),
) {
  document.body.innerHTML = '';
  const search = vi.fn(async (plz: string) => byPlz[plz] ?? []);
  const source: DoctorSource = { search, radii: testRadii };
  mountApp(document.body, { source, storage: handle.storage });
  return { search, save: handle.save, handle };
}

async function submitPlz(value: string): Promise<void> {
  document.querySelector<HTMLInputElement>('#plz')!.value = value;
  document
    .querySelector<HTMLFormElement>('.plz-form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function setupMobileSearch(handle: TestStorageHandle = createTestStorage()) {
  const media = vi.spyOn(window, 'matchMedia').mockReturnValueOnce(
    Object.assign(new EventTarget(), { matches: true }) as MediaQueryList,
  );
  const app = setup({ '01067': [doctor('saved', 'Gespeicherte Praxis')] }, handle);
  media.mockRestore();
  return {
    ...app,
    toggle: document.querySelector<HTMLButtonElement>('.search-criteria-toggle')!,
    fields: document.querySelector<HTMLElement>('#search-criteria')!,
    summary: document.querySelector<HTMLElement>('#search-criteria-summary')!,
    plz: document.querySelector<HTMLInputElement>('#plz')!,
    radius: document.querySelector<HTMLSelectElement>('#umkreis')!,
    submit: document.querySelector<HTMLButtonElement>('.plz-form button[type="submit"]')!,
  };
}

it('discovers the restored postcode and prevents stale radius results from replacing current options', async () => {
  vi.useFakeTimers();
  try {
    const handle = createTestStorage({ state: stateWith('01187', doctor('saved', 'Gespeicherte Praxis')) });
    let finish!: (options: { value: string; label: string }[]) => void;
    const radii = vi.fn<DoctorSource['radii']>()
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue([{ value: '10', label: '10 km' }]);
    mountApp(document.body, { source: { search: async () => [], radii }, storage: handle.storage });
    const plz = document.querySelector<HTMLInputElement>('#plz')!;
    const radius = document.querySelector<HTMLSelectElement>('#umkreis')!;
    expect(plz.value).toBe('01187');
    expect(radius.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(399);
    expect(radii).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    const originalSignal = radii.mock.calls[0]?.[1];
    plz.value = '01917';
    plz.dispatchEvent(new Event('input', { bubbles: true }));
    expect(originalSignal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    finish([{ value: '3', label: '3 km' }]);
    await Promise.resolve();
    expect(Array.from(radius.options, (option) => option.value)).toEqual(['-SAXONY-', '10']);
    expect(radius.disabled).toBe(false);
    expect(document.querySelector('.result-context')?.textContent).toBe('Ergebnisse für PLZ 01187');
  } finally {
    vi.useRealTimers();
  }
});

it('retains a supported radius, blocks it while unverified, and resets on failure with retry outside mobile criteria', async () => {
  vi.useFakeTimers();
  const media = vi.spyOn(window, 'matchMedia').mockReturnValueOnce(
    Object.assign(new EventTarget(), { matches: true }) as MediaQueryList,
  );
  try {
    const option = { value: '10', label: '10 Kilometer' };
    const radii = vi.fn<DoctorSource['radii']>().mockResolvedValue([option]);
    const search = vi.fn(async () => []);
    const handle = createTestStorage({ state: stateWith('01187', doctor('saved', 'Gespeicherte Praxis')) });
    mountApp(document.body, { source: { search, radii }, storage: handle.storage });
    const plz = document.querySelector<HTMLInputElement>('#plz')!;
    const radius = document.querySelector<HTMLSelectElement>('#umkreis')!;
    const submit = document.querySelector<HTMLButtonElement>('.plz-form button[type="submit"]')!;
    const fields = document.querySelector<HTMLElement>('#search-criteria')!;
    const retry = document.querySelector<HTMLButtonElement>('.radius-retry')!;
    const summary = document.querySelector('#search-criteria-summary')!;
    const draft = (value: string) => {
      plz.value = value;
      plz.dispatchEvent(new Event('input', { bubbles: true }));
    };
    await vi.advanceTimersByTimeAsync(400);
    radius.value = '10';
    radius.dispatchEvent(new Event('change', { bubbles: true }));
    draft('019');
    expect(radius.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(radii).toHaveBeenCalledTimes(1);
    draft('01917');
    submit.click();
    expect(search).not.toHaveBeenCalled();
    expect(summary.textContent).toContain('wird geladen');
    await vi.advanceTimersByTimeAsync(400);
    expect(radius.value).toBe('10');
    expect(summary.textContent).toContain(option.label);
    draft('01187');
    expect(radius.value).toBe('10');
    expect(radii).toHaveBeenCalledTimes(2);

    radii.mockResolvedValueOnce([]);
    draft('01067');
    await vi.advanceTimersByTimeAsync(400);
    expect(radius.value).toBe('-SAXONY-');
    radii.mockRejectedValueOnce(new Error('Offline'));
    draft('04109');
    await vi.advanceTimersByTimeAsync(400);
    expect(radius.disabled).toBe(true);
    expect(fields.hidden).toBe(true);
    expect(fields.contains(retry)).toBe(false);
    expect(retry.hidden).toBe(false);
    expect(summary.textContent).toContain('Umkreis: [leer] · Laden fehlgeschlagen');
    submit.click();
    expect(search).toHaveBeenCalledWith('04109', '-SAXONY-', expect.any(Object));
    retry.click();
    await vi.advanceTimersByTimeAsync(400);
    expect(radius.value).toBe('-SAXONY-');
    expect(radius.disabled).toBe(false);
    expect(retry.hidden).toBe(true);
  } finally {
    media.mockRestore();
    vi.useRealTimers();
  }
});

it('does not apply pending results after switching profiles with the same restored postcode', async () => {
  vi.useFakeTimers();
  try {
    const state = stateWith('01187', doctor('saved', 'Gespeicherte Praxis'));
    const handle = createTestStorage({ profiles: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], states: { a: state, b: state } });
    let finish!: (options: { value: string; label: string }[]) => void;
    const radii = vi.fn<DoctorSource['radii']>()
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue([{ value: '10', label: '10 km' }]);
    mountApp(document.body, { source: { search: async () => [], radii }, storage: handle.storage });
    await vi.advanceTimersByTimeAsync(400);
    const profiles = document.querySelector<HTMLSelectElement>('#profile')!;
    profiles.value = 'b';
    profiles.dispatchEvent(new Event('change', { bubbles: true }));
    expect(radii.mock.calls[0]?.[1]?.aborted).toBe(true);
    finish([{ value: '3', label: '3 km' }]);
    await vi.advanceTimersByTimeAsync(400);
    const radius = document.querySelector<HTMLSelectElement>('#umkreis')!;
    expect(Array.from(radius.options, (option) => option.value)).toEqual(['-SAXONY-', '10']);
  } finally {
    vi.useRealTimers();
  }
});

it('can immediately search with the saved mobile PLZ and the existing default radius', async () => {
  const { toggle, fields, summary, plz, radius, submit, search, save } = setupMobileSearch(
    createTestStorage({ state: stateWith('01067', doctor('saved', 'Gespeicherte Praxis')) }),
  );
  expect(toggle.type).toBe('button');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(toggle.getAttribute('aria-controls')).toBe(fields.id);
  expect(fields.hidden).toBe(true);
  expect(fields.contains(submit)).toBe(false);
  expect(summary.textContent).toBe('PLZ: 01067 · Umkreis: [leer] · wird geladen …');
  expect(plz.value).toBe('01067');
  expect(radius.value).toBe('-SAXONY-');
  submit.click();
  expect(search).toHaveBeenCalledWith('01067', '-SAXONY-', expect.any(Object));
  await vi.waitFor(() => expect(save).toHaveBeenCalled());
  expect(fields.hidden).toBe(true);
});

it('summarizes mobile drafts separately from results and retains edits across toggles and rerenders', async () => {
  const { toggle, fields, summary, plz, radius, submit, search } = setupMobileSearch(
    createTestStorage({ state: stateWith('01067', doctor('saved', 'Gespeicherte Praxis')) }),
  );
  toggle.click();
  expect(fields.hidden).toBe(false);
  await enterPlzAndLoadRadii('01237');
  radius.value = '25';
  radius.dispatchEvent(new Event('change', { bubbles: true }));
  expect(summary.textContent).toBe('PLZ: 01237 · Umkreis: 25 km');
  expect(document.querySelector('.result-context')?.textContent).toBe('Ergebnisse für PLZ 01067');
  toggle.click();
  expect(fields.hidden).toBe(true);
  expect(search).not.toHaveBeenCalled();
  toggle.click();
  document.querySelector<HTMLButtonElement>('.profile-disclosure')!.click();
  document.querySelector<HTMLButtonElement>('.sort-button')!.click();
  document.querySelector<HTMLButtonElement>('.status-filter button[data-outcome="none"]')!.click();
  const status = document.querySelector<HTMLSelectElement>('select.status')!;
  status.value = 'retry';
  status.dispatchEvent(new Event('change', { bubbles: true }));
  expect(fields.hidden).toBe(false);
  expect(plz.value).toBe('01237');
  expect(radius.value).toBe('25');

  plz.focus();
  submit.click();
  await vi.waitFor(() => expect(fields.hidden).toBe(true));
  expect(search).toHaveBeenCalledExactlyOnceWith('01237', '25', expect.any(Object));
  expect(document.activeElement).toBe(toggle);
});

it('reevaluates mobile criteria on profile switch and opens the fields for validation errors', () => {
  const { toggle, fields, summary, plz, radius, submit, search } = setupMobileSearch(createTestStorage({
    profiles: [{ id: 'empty', name: 'Leer' }, { id: 'saved', name: 'Gespeichert' }, { id: 'invalid', name: 'Ungültig' }],
    states: {
      saved: stateWith('01067', doctor('saved', 'Gespeicherte Praxis')),
      invalid: stateWith('123', doctor('invalid', 'Praxis')),
    },
  }));
  expect(fields.hidden).toBe(false);
  expect(summary.textContent).toBe('PLZ: [leer] · Umkreis: [leer]');
  toggle.click();
  submit.click();
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(fields.hidden).toBe(false);
  expect(document.querySelector('.message.error')?.textContent).toBe('Bitte eine fünfstellige PLZ eingeben.');
  expect(search).not.toHaveBeenCalled();

  const profiles = document.querySelector<HTMLSelectElement>('#profile')!;
  function switchTo(id: string) {
    profiles.value = id;
    profiles.dispatchEvent(new Event('change', { bubbles: true }));
  }
  plz.value = '01237';
  radius.value = '50';
  switchTo('saved');
  expect(fields.hidden).toBe(true);
  expect(summary.textContent).toBe('PLZ: 01067 · Umkreis: [leer] · wird geladen …');
  switchTo('invalid');
  expect(fields.hidden).toBe(false);
  expect(summary.textContent).toBe('PLZ: 123 · Umkreis: [leer]');
  switchTo('empty');
  expect(fields.hidden).toBe(false);
  expect(summary.textContent).toBe('PLZ: [leer] · Umkreis: [leer]');
});

it('keeps mobile search errors and cancellation accessible outside the disclosure', async () => {
  const { toggle, fields, submit, search, save } = setupMobileSearch(
    createTestStorage({ state: stateWith('01067', doctor('saved', 'Gespeicherte Praxis')) }),
  );
  let finish!: (records: DoctorRecord[]) => void;
  search.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  submit.click();
  const cancel = document.querySelector<HTMLButtonElement>('.cancel-search')!;
  const loading = document.querySelector<HTMLElement>('.loading-panel')!;
  expect(fields.hidden).toBe(true);
  expect(loading.hidden).toBe(false);
  expect(loading.contains(cancel)).toBe(true);
  expect(cancel.disabled).toBe(false);
  expect(submit.disabled).toBe(false);
  cancel.click();
  finish([]);
  const message = document.querySelector('.message')!;
  await vi.waitFor(() => expect(message.textContent).toBe('Suche abgebrochen.'));
  expect(fields.hidden).toBe(true);

  toggle.click();
  search.mockRejectedValueOnce(new Error('Quelle nicht erreichbar'));
  submit.click();
  await vi.waitFor(() => expect(message.textContent).toBe('Suche fehlgeschlagen: Quelle nicht erreichbar'));
  expect(fields.hidden).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

it('keeps the mobile heading static and identifies the displayed results, not draft search inputs', async () => {
  const { search } = setup({ '01187': [doctor('new', 'Neue Praxis')] }, createTestStorage({
    profiles: [{ id: 'standard', name: 'Standard' }, { id: 'saved', name: 'Gespeichert' }],
    states: { saved: stateWith('01067', doctor('saved', 'Gespeicherte Praxis')) },
  }));
  const heading = Array.from(document.querySelectorAll('h1')).find((node) => node.textContent === 'Psychotherapeutensuche');
  expect(heading?.nextElementSibling).toBe(document.querySelector('.plz-form'));
  const context = document.querySelector<HTMLElement>('.result-context')!;
  const radius = document.querySelector<HTMLSelectElement>('#umkreis')!;
  expect(context.hidden).toBe(true);

  await enterPlzAndLoadRadii('01187');
  radius.value = '10';
  await submitPlz('01187');
  expect(context.hidden).toBe(false);
  expect(context.textContent).toBe('Ergebnisse für PLZ 01187 · Umkreis: 10 km');

  document.querySelector<HTMLInputElement>('#plz')!.value = '01237';
  radius.value = '50';
  expect(context.textContent).toBe('Ergebnisse für PLZ 01187 · Umkreis: 10 km');
  search.mockRejectedValueOnce(new Error('Quelle nicht erreichbar'));
  const failed = submitPlz('01237');
  expect(context.hidden).toBe(true);
  await failed;
  expect(document.querySelector('.message')?.textContent).toContain('Suche fehlgeschlagen');
  expect(context.hidden).toBe(false);
  expect(context.textContent).toBe('Ergebnisse für PLZ 01187 · Umkreis: 10 km');
  expect(document.querySelector('tbody')?.textContent).toContain('Neue Praxis');

  const profiles = document.querySelector<HTMLSelectElement>('#profile')!;
  profiles.value = 'saved';
  profiles.dispatchEvent(new Event('change', { bubbles: true }));
  expect(context.textContent).toBe('Ergebnisse für PLZ 01067');
  expect(heading?.textContent).toBe('Psychotherapeutensuche');
});

it('keeps mobile profile disclosure in sync without confirming deletion on collapse', () => {
  const { handle, save } = setup({});
  const disclosure = () => document.querySelector<HTMLButtonElement>('.profile-disclosure')!;
  const name = () => disclosure().querySelector('.profile-active-name')?.textContent;
  const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;
  expect(disclosure()?.getAttribute('aria-expanded')).toBe('false');
  expect(name()).toBe('Standard');
  for (const id of disclosure().getAttribute('aria-controls')!.split(' ')) {
    expect(document.getElementById(id)).not.toBeNull();
  }

  disclosure().click();
  button('.profile-new').click();
  document.querySelector<HTMLInputElement>('.profile-name')!.value = 'Anna';
  button('.profile-create-form button[type="submit"]').click();
  expect(name()).toBe('Anna');
  expect(disclosure().getAttribute('aria-expanded')).toBe('true');

  const select = document.querySelector<HTMLSelectElement>('.profile-select')!;
  select.value = 'standard';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(name()).toBe('Standard');

  button('.profile-delete').click();
  const confirmation = document.querySelector<HTMLInputElement>('.profile-delete-name')!;
  confirmation.value = 'Standard';
  const catalog = handle.catalog();
  save.mockClear();
  disclosure().click();
  expect(disclosure().getAttribute('aria-expanded')).toBe('false');
  expect(handle.catalog()).toEqual(catalog);
  expect(save).not.toHaveBeenCalled();

  disclosure().click();
  expect(confirmation.value).toBe('Standard');
  button('.profile-delete-form button[type="submit"]').click();
  expect(name()).toBe('Anna');
  setup({}, handle);
  expect(disclosure().getAttribute('aria-expanded')).toBe('false');
  expect(name()).toBe('Anna');
});

it('keeps the compact and table sort controls in sync', async () => {
  setup({ '01067': [doctor('late', 'Spät', 'Mo 15:00-17:00'), doctor('early', 'Früh', 'Mo 08:00-10:00')] });
  await submitPlz('01067');

  const sort = document.querySelector<HTMLSelectElement>('#compact-sort')!;
  expect(sort).not.toBeNull();
  const firstRow = () => document.querySelector<HTMLTableRowElement>('tbody tr')?.dataset.id;
  sort.value = 'timeAsc';
  sort.dispatchEvent(new Event('change', { bubbles: true }));
  expect(firstRow()).toBe('early');
  expect(document.querySelector('.times-sort-header')?.getAttribute('aria-sort')).toBe('ascending');

  document.querySelector<HTMLButtonElement>('.times-sort-button')!.click();
  expect(firstRow()).toBe('late');
  expect(sort.value).toBe('timeDesc');
});

function setupDeferred() {
  document.body.innerHTML = '';
  let resolveSearch: ((doctors: DoctorRecord[]) => void) | undefined;
  let receivedOptions: SearchOptions | undefined;
  const search = vi.fn(
    (_plz: string, _umkreis: string, options?: SearchOptions) =>
      new Promise<DoctorRecord[]>((resolve) => {
        resolveSearch = resolve;
        receivedOptions = options;
      }),
  );
  mountApp(document.body, {
    source: { search, radii: testRadii },
    storage: createTestStorage().storage,
  });
  return {
    search,
    options: () => receivedOptions,
    resolve: (doctors: DoctorRecord[]) => resolveSearch?.(doctors),
  };
}

async function dispatchSubmit(): Promise<void> {
  document.querySelector<HTMLInputElement>('#plz')!.value = '01067';
  document
    .querySelector<HTMLFormElement>('.plz-form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

it('keeps a replacement search visible and cancellable after stale callbacks', async () => {
  const calls: SearchOptions[] = [];
  document.body.innerHTML = '';
  mountApp(document.body, {
    storage: createTestStorage().storage,
    source: {
      radii: testRadii,
      search: (_plz, _radius, options = {}) => {
        calls.push(options);
        return new Promise((_, reject) => {
          options.signal!.addEventListener('abort', () => reject(options.signal!.reason));
        });
      },
    },
  });
  await submitPlz('01067');
  await submitPlz('01187');
  calls[0]!.onProgress?.({ phase: 'list', current: 1, total: 9 });
  const panel = document.querySelector<HTMLElement>('.loading-panel')!;
  const hidden = panel.hidden;
  const progress = document.querySelector('.progress-detail')!.textContent;
  document.querySelector<HTMLButtonElement>('.cancel-search')!.click();
  const cancelled = calls[1]!.signal!.aborted;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect({ hidden, progress, cancelled }).toEqual({ hidden: false, progress: '', cancelled: true });
});

async function importCsvText(text: string): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('.import-csv')!;
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [new File([text], 'backup.csv', { type: 'text/csv' })],
  });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const csvHeader =
  '"Erledigt","Status","Notizen","Zeiten","Name","Adress","Phone","Fachgebiet"';

const csvRow = (
  note: string,
  name: string,
  address: string,
  phone: string,
  status: Outcome = 'none',
): string =>
  `"${status === 'none' ? 'nein' : 'ja'}","${status}","${note}","Mo 09:00","${name}","${address}","${phone}","Psychotherapie"`;

const atAddress = (
  id: string,
  name: string,
  address: string,
  times = 'Mo 09:00',
): DoctorRecord => ({ ...doctor(id, name, times), address });

const sourceImportState = (): AppState => {
  let state = mergeRefresh(createEmptyState(), '04109', [
    atAddress('declined-1', 'Frau Abgelehnt', '04109 Musterstraße'),
    atAddress('open-1', 'Herr Offen', '04109 Musterstraße'),
    atAddress('declined-2', 'Dr Unbekannt', '04109 Musterstraße'),
  ]);
  state = updateEdits(state, 'declined-1', {
    outcome: 'declined',
    notes: 'Quellnotiz',
    timesOverride: 'Di 14:00',
  });
  state = updateEdits(state, 'declined-2', {
    outcome: 'declined',
    notes: 'Neue Notiz',
    timesOverride: 'Do 16:00',
  });
  return state;
};

const openProfileImport = (profileId: string): void => {
  document.querySelector<HTMLButtonElement>('.profile-import-open')!.click();
  const source = document.querySelector<HTMLSelectElement>('.profile-import-source')!;
  source.value = profileId;
  source.dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector<HTMLButtonElement>('.profile-import-preview')!.click();
};

const names = () =>
  Array.from(document.querySelectorAll('tbody tr .name')).map((cell) => cell.textContent?.trim());

const currentTimes = () =>
  Array.from(document.querySelectorAll('tbody .times-current'), (range) => range.textContent);

it('highlights only the current German time range without interrupting editing', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-07-06T06:59:59Z')); // Monday, 08:59:59 CEST
    const state = mergeRefresh(createEmptyState(), '01067', [
      doctor('a', 'Frau Muster', 'Mo 9–10 Uhr und 14 bis 15 Uhr; Di 8-12'),
      doctor('b', 'Herr Beispiel', 'Mo 10-11; 8-12; Mo 24:00-25:00'),
    ]);
    const { save } = setup({}, createTestStorage({ state }));
    const editor = document.querySelector<HTMLTextAreaElement>('textarea.times')!;
    editor.focus();
    editor.setSelectionRange(3, 5);
    expect(currentTimes()).toEqual([]);

    vi.advanceTimersByTime(1000);
    expect(currentTimes()).toEqual(['9–10']);

    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(currentTimes()).toEqual(['10-11']);
    expect(names()).toEqual(['Frau Muster', 'Herr Beispiel']);
    expect(document.activeElement).toBe(editor);
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([3, 5]);
    expect(save).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it('dims only elapsed ranges today and labels a line when its last range ends', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-07-06T08:59:59Z')); // Monday, 10:59:59 CEST
    const times = 'Mo 10-11; Mo 10-11 und 11:30-12; Di 8-9';
    setup({}, createTestStorage({ state: stateWith('01067', doctor('a', 'Frau Muster', times)) }));
    const matches = (selector: string) =>
      Array.from(document.querySelectorAll(selector), (element) => element.textContent);
    expect(matches('.times-past')).toEqual([]);

    vi.advanceTimersByTime(1000);
    expect(matches('.times-past')).toEqual(['10-11', '10-11']);
    expect(matches('.times-past-label')).toEqual(['(vorbei)']);
    expect(document.querySelector<HTMLTextAreaElement>('textarea.times')?.value)
      .toBe('Mo 10-11\nMo 10-11 und 11:30-12\nDi 8-9');

    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Montag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));
    vi.advanceTimersByTime(30 * 60 * 1000);
    expect(currentTimes()).toEqual(['11:30-12']);
    expect(matches('.times-now-label')).toEqual(['(jetzt)']);
    expect(matches('.times-past-label')).toEqual(['(vorbei)']);

    vi.advanceTimersByTime(30 * 60 * 1000);
    expect(matches('.times-past')).toEqual(['10-11', '10-11', '11:30-12']);
    expect(matches('.times-past-label')).toEqual(['(vorbei)', '(vorbei)']);

    vi.setSystemTime(new Date('2026-07-06T21:59:00Z'));
    vi.advanceTimersByTime(60 * 1000); // Tuesday midnight CEST
    expect(matches('.times-past')).toEqual([]);
    expect(matches('.times-past-label')).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

it('keeps the mobile hours layout copy complete and its labels outside the editor value (MP-T20)', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-07-09T11:30:00Z')); // Thursday, 13:30 CEST
    const hours = 'Die, Do: 13–14 Uhr';
    const { save } = setup({}, createTestStorage({ state: stateWith('01067', doctor('a', 'Frau Muster', hours)) }));
    const editor = document.querySelector<HTMLTextAreaElement>('textarea.times')!;
    const label = () => document.querySelector('.times-now-label, .times-past-label');
    expect(editor.value).toBe(hours);
    expect(currentTimes()).toEqual(['13–14']);
    expect(label()?.textContent).toBe('(jetzt)');
    expect(label()?.closest('[aria-hidden="true"]')).not.toBeNull();

    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Donnerstag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.querySelector('.times-view')?.textContent).toBe(hours);
    expect(label()?.textContent).toBe('(jetzt)');
    vi.advanceTimersByTime(30 * 60 * 1000);
    expect(label()?.textContent).toBe('(vorbei)');
    expect(save).not.toHaveBeenCalled();

    document.querySelector<HTMLButtonElement>('.edit-times')!.click();
    const expanded = document.querySelector<HTMLTextAreaElement>('textarea.times')!;
    expect(expanded.value).toBe(hours);
    expanded.value = 'Unbekannt\n\nDi 9–10\n';
    expanded.dispatchEvent(new Event('input', { bubbles: true }));
    expect(label()).toBeNull();
    expect(Array.from(document.querySelectorAll('.times-availability .times-line'), (line) => line.textContent))
      .toEqual(expanded.value.split('\n'));
  } finally {
    vi.useRealTimers();
  }
});

it('highlights displayed ranges in projections and follows edited hours', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-01-05T08:30:00Z')); // Monday, 09:30 CET
    const state = stateWith('01067', doctor('a', 'Frau Muster', 'Mo-Fr 9-10; Mo 14-15'));
    setup({}, createTestStorage({ state }));
    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Dienstag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.querySelector('.times-view')?.textContent).toBe('Mo-Fr 9-10');
    expect(currentTimes()).toEqual([]);

    weekday.value = 'Montag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));
    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = '9-10';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.querySelector('.times-view mark')?.textContent).toBe('9-10');
    expect(currentTimes()).toEqual(['9-10']);

    document.querySelector<HTMLButtonElement>('.edit-times')!.click();
    const editor = document.querySelector<HTMLTextAreaElement>('textarea.times')!;
    editor.value = '  Mo 8 Uhr bis 10 Uhr; Di 9-10\nMo 14-15';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    expect(currentTimes()).toEqual(['8 Uhr bis 10']);
  } finally {
    vi.useRealTimers();
  }
});

async function exportedText(action: () => void): Promise<string> {
  let blob: Blob | undefined;
  const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
    blob = value as Blob;
    return 'blob:test';
  });
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  action();
  create.mockRestore();
  revoke.mockRestore();
  return blob ? blob.text() : '';
}

describe('mountApp', () => {
  it('shows the seven columns in the requested order', () => {
    setup({});
    expect(
      Array.from(document.querySelectorAll('thead th')).map((header) => header.textContent?.trim()),
    ).toEqual(['Status', 'Notizen', 'Zeiten', 'Name', 'Adress', 'Phone', 'Fachgebiet']);
  });

  it('groups status filters in the labelled panel and removes Follow-up', () => {
    setup({});
    const panel = document.querySelector<HTMLFieldSetElement>('fieldset.filter-panel')!;
    expect(panel.querySelector('legend')?.textContent).toBe('Filter');
    expect(panel.querySelector('label[for="filter"]')?.textContent).toBe('Freitext');
    expect(panel.querySelector('.status-filter-label')?.textContent).toBe('Status');
    expect(panel.querySelector('label[for="weekday"]')?.textContent).toBe('Telefonische Erreichbarkeit');
    expect(panel.querySelector('.filter')).not.toBeNull();
    expect(panel.querySelector('.status-filter')).not.toBeNull();
    expect(panel.querySelector('#weekday')).not.toBeNull();
    expect(panel.querySelector('.status-filter [data-outcome="all"]')).toBeNull();
    expect(Array.from(panel.querySelectorAll('.status-filter-group'), (group) =>
      Array.from(group.querySelectorAll('button'), (button) => button.firstChild?.textContent?.trim()),
    )).toEqual([
      ['Offen', 'Abgelehnt', 'Erledigt'],
      ['Warteliste', 'Termin vereinbart', 'Nicht Erreicht'],
    ]);
    expect(document.querySelector('.metric-followups')).toBeNull();
  });

  it('prioritizes status and weekday on mobile without losing active filters, sort or focus on resize', () => {
    const mobile = Object.assign(new EventTarget(), { matches: true });
    const media = vi.spyOn(window, 'matchMedia').mockReturnValueOnce(mobile as MediaQueryList);
    try {
      setup({}, createTestStorage({ state: mergeRefresh(createEmptyState(), '01067', [
        doctor('one', 'Praxis Dresden', 'Montag 09:00-10:00'),
        doctor('two', 'Praxis Leipzig', 'Montag 09:00-10:00'),
      ]) }));
      const text = document.querySelector<HTMLInputElement>('#filter')!;
      const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
      const open = document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="none"]')!;
      const sort = document.querySelector<HTMLSelectElement>('#compact-sort')!;
      document.querySelector<HTMLButtonElement>('.filter-panel-toggle')!.click();
      const order = () => Array.from(document.querySelectorAll('.filter-panel button, .filter-panel select, .filter-panel input'));
      expect(order().at(0)).toBe(open);
      expect(order().slice(-2)).toEqual([weekday, text]);

      open.click();
      weekday.value = 'Montag';
      weekday.dispatchEvent(new Event('change', { bubbles: true }));
      text.value = 'dresden';
      text.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      sort.value = 'timeDesc';
      sort.dispatchEvent(new Event('change', { bubbles: true }));
      expect(names()).toEqual(['Praxis Dresden']);

      text.focus();
      mobile.matches = false;
      mobile.dispatchEvent(new Event('change'));
      expect(order().slice(0, 2)).toEqual([text, open]);
      expect(order().at(-1)).toBe(weekday);
      expect(document.activeElement).toBe(text);

      weekday.focus();
      mobile.matches = true;
      mobile.dispatchEvent(new Event('change'));
      expect(order().at(0)).toBe(open);
      expect(order().slice(-2)).toEqual([weekday, text]);
      expect(document.activeElement).toBe(weekday);
      expect(open.getAttribute('aria-pressed')).toBe('true');
      expect(weekday.value).toBe('Montag');
      expect(text.value).toBe('dresden');
      expect(sort.value).toBe('timeDesc');
      expect(names()).toEqual(['Praxis Dresden']);
    } finally {
      media.mockRestore();
    }
  });

  it('discloses the entire filter panel while keeping active chips and sort available', () => {
    const mobile = Object.assign(new EventTarget(), { matches: true });
    const media = vi.spyOn(window, 'matchMedia').mockReturnValueOnce(mobile as MediaQueryList);
    try {
      setup({}, createTestStorage({ state: stateWith('01067', doctor('one', 'Praxis Dresden')) }));
      const toggle = document.querySelector<HTMLButtonElement>('.filter-panel-toggle')!;
      expect(toggle).not.toBeNull();
      const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
      const text = panel.querySelector<HTMLInputElement>('#filter')!;
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(panel.hidden).toBe(true);
      toggle.click();
      expect(panel.hidden).toBe(false);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      text.value = 'Dresden';
      text.dispatchEvent(new Event('change'));
      toggle.click();
      expect(panel.hidden).toBe(true);
      expect(document.querySelector('.active-text-value')?.textContent).toBe('Dresden');
      expect(document.querySelector('#compact-sort')?.closest('[hidden]')).toBeNull();
      mobile.matches = false;
      mobile.dispatchEvent(new Event('change'));
      expect(panel.hidden).toBe(false);
      expect(text.value).toBe('Dresden');
      mobile.matches = true;
      mobile.dispatchEvent(new Event('change'));
      expect(panel.hidden).toBe(true);
      expect(names()).toEqual(['Praxis Dresden']);
    } finally {
      media.mockRestore();
    }
  });

  it('offers CSV as the only local export button', () => {
    setup({});
    expect(document.querySelector('.export-json')).toBeNull();
    expect(document.querySelector('.export-csv')).not.toBeNull();
    expect(document.querySelector('.toolbar-actions')).toBeNull();
  });

  it('commits free text on Enter instead of on every keystroke', async () => {
    setup({
      '01067': [doctor('kvs-1', 'Frau Dresden'), doctor('kvs-2', 'Herr Leipzig')],
    });
    await submitPlz('01067');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'leipzig';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    expect(names()).toEqual(['Frau Dresden', 'Herr Leipzig']);

    filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(names()).toEqual(['Herr Leipzig']);
  });

  it('commits free text on blur and on the native search clear', async () => {
    setup({
      '01067': [doctor('kvs-1', 'Frau Dresden'), doctor('kvs-2', 'Herr Leipzig')],
    });
    await submitPlz('01067');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'leipzig';
    filter.dispatchEvent(new Event('blur', { bubbles: true }));
    expect(names()).toEqual(['Herr Leipzig']);

    filter.value = '';
    filter.dispatchEvent(new Event('search', { bubbles: true }));
    expect(names()).toEqual(['Frau Dresden', 'Herr Leipzig']);
  });

  it('shows an empty filter summary before any filter is active', async () => {
    setup({ '01067': [doctor('kvs-1', 'Frau Muster')] });
    await submitPlz('01067');

    const empty = document.querySelector<HTMLElement>('.empty-filter')!;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe('Keine aktiven Filter');
    expect(document.querySelectorAll('.active-filter:not([hidden])')).toHaveLength(0);
    expect(document.querySelector<HTMLElement>('.clear-all-filters')!.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('.filter-announcement')!.textContent).toContain(
      'Keine aktiven Filter',
    );
  });

  it.each([
    ['declined', 'Abgelehnt'],
    ['otherDone', 'Erledigt'],
    ['waitlist', 'Warteliste'],
    ['appointment', 'Termin vereinbart'],
  ] as const)(
    'resets phone availability when only %s remains selected', async (outcome, label) => {
      const records = [
        doctor('kvs-1', 'Frau Montag', 'Montag 10:00-12:00 Uhr'),
        doctor('kvs-2', 'Herr Dienstag', 'Dienstag 11:00-12:00 Uhr'),
      ];
      const state = stateWithOutcomes('01067', records, { 'kvs-2': outcome });
      setup({ '01067': records }, createTestStorage({ state }));
      await submitPlz('01067');

      const status = (value: string) => document.querySelector<HTMLButtonElement>(
        `.status-filter [data-outcome="${value}"]`,
      )!;
      const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
      const chip = document.querySelector<HTMLElement>('.active-weekday-filter')!;
      const feedback = document.querySelector<HTMLElement>('.weekday-reset[role="status"]');
      status('none').click();
      weekday.value = 'Montag';
      weekday.dispatchEvent(new Event('change', { bubbles: true }));
      status('retry').click();
      expect(weekday.value).toBe('Montag');
      expect(chip.hidden).toBe(false);

      status(outcome).click();
      expect(names()).toEqual(['Frau Montag', 'Herr Dienstag']);
      expect(weekday.value).toBe('Montag');
      expect(weekday.disabled).toBe(false);
      status('none').click();
      expect(weekday.value).toBe('Montag');
      status('retry').focus();
      status('retry').click();
      expect(weekday.value).toBe('');
      expect(weekday.disabled).toBe(true);
      expect(chip.hidden).toBe(true);
      expect(feedback?.textContent).toBe(`Wochentagsfilter zurückgesetzt für „${label}“.`);
      expect(document.activeElement).toBe(status('retry'));
      expect(document.querySelector('.times-sort-header')!.getAttribute('aria-sort')).toBe('none');
      expect(names()).toEqual(['Herr Dienstag']);

      document.querySelector<HTMLButtonElement>('.clear-status-filter')!.click();
      expect(weekday.disabled).toBe(false);
      expect(weekday.value).toBe('');
      expect(feedback?.textContent).toBe('');
    },
  );

  it('shows and individually removes chips for every active filter', async () => {
    const records = [
      doctor('kvs-1', 'Frau Montag', 'Montag 10:00-12:00 Uhr'),
      doctor('kvs-2', 'Herr Dienstag', 'Dienstag 11:00-12:00 Uhr'),
    ];
    const state = stateWithOutcomes('01067', records, { 'kvs-1': 'retry' });
    setup({ '01067': records }, createTestStorage({ state }));
    await submitPlz('01067');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'montag';
    filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    document
      .querySelector<HTMLButtonElement>('.status-filter [data-outcome="retry"]')!
      .click();
    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Montag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Frau Montag']);
    expect(document.querySelector<HTMLElement>('.empty-filter')!.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('.active-text-filter')!.textContent).toContain(
      'Freitext: „montag“',
    );
    expect(document.querySelector<HTMLElement>('.active-status-filter')!.textContent).toContain(
      'Status: Nicht Erreicht',
    );
    expect(document.querySelector<HTMLElement>('.active-weekday-filter')!.textContent).toContain(
      'Wochentag: Montag',
    );
    expect(document.querySelector<HTMLElement>('.filter-announcement')!.textContent).toContain(
      'Freitext: „montag“',
    );

    document.querySelector<HTMLButtonElement>('.clear-status-filter')!.click();
    expect(
      document
        .querySelector<HTMLButtonElement>('.status-filter [data-outcome="retry"]')!
        .getAttribute('aria-pressed'),
    ).toBe('false');
    expect(document.querySelector<HTMLElement>('.active-status-filter')!.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('.active-text-filter')!.hidden).toBe(false);
    expect(document.querySelector<HTMLElement>('.active-weekday-filter')!.hidden).toBe(false);

    document.querySelector<HTMLButtonElement>('.clear-weekday')!.click();
    expect(weekday.value).toBe('');
    expect(document.querySelector<HTMLElement>('.active-weekday-filter')!.hidden).toBe(true);

    document.querySelector<HTMLButtonElement>('.clear-text-filter')!.click();
    expect(filter.value).toBe('');
    expect(document.querySelector<HTMLElement>('.active-text-filter')!.hidden).toBe(true);
    expect(names()).toEqual(['Frau Montag', 'Herr Dienstag']);
  });

  it('clears all filters and restores source order', async () => {
    const records = [
      doctor('kvs-1', 'Frau Spaet', 'Montag 14:00-15:00; Dienstag 14:00-15:00'),
      doctor('kvs-2', 'Herr Frueh', 'Montag 08:00-09:00; Dienstag 08:00-09:00'),
    ];
    const state = stateWithOutcomes('01067', records, { 'kvs-1': 'retry' });
    setup({ '01067': records }, createTestStorage({ state }));
    await submitPlz('01067');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'frau';
    filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    document
      .querySelector<HTMLButtonElement>('.status-filter [data-outcome="retry"]')!
      .click();
    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Dienstag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Frau Spaet']);
    document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="none"]')!.click();
    expect(document.querySelector<HTMLElement>('.clear-all-filters')!.hidden).toBe(false);

    document.querySelector<HTMLButtonElement>('.clear-all-filters')!.click();
    expect(names()).toEqual(['Frau Spaet', 'Herr Frueh']);
    expect(filter.value).toBe('');
    expect(weekday.value).toBe('');
    expect(document.querySelector<HTMLElement>('.empty-filter')!.hidden).toBe(false);
    expect(document.querySelector<HTMLElement>('.clear-all-filters')!.hidden).toBe(true);
    expect(document.querySelector('.times-sort-header')!.getAttribute('aria-sort')).toBe('none');
  });

  it('adds a labelled resize handle to every column', () => {
    setup({});
    expect(document.querySelectorAll('.column-resize')).toHaveLength(7);
    expect(document.querySelector('.column-resize[data-column="notes"]')?.getAttribute('aria-label')).toMatch(
      /Notizen/,
    );
  });

  it('renders Notizen as a labelled wrapping textarea', async () => {
    setup({ '01067': [doctor('kvs-1', 'Frau Muster')] });
    await submitPlz('01067');

    const notes = document.querySelector<HTMLTextAreaElement>('tbody .notes')!;
    expect(notes.tagName).toBe('TEXTAREA');
    expect(notes.wrap).toBe('soft');
    expect(notes.getAttribute('aria-label')).toBe('Notizen: Frau Muster');
  });

  it('renders mail and internet entries as labelled links', async () => {
    const record: DoctorRecord = {
      ...doctor('kvs-1', 'Frau Muster'),
      address:
        'Liebigstr. 23, 01187 Dresden, Mail:info@ppp-dresden.de, Internet:www.ppp-dresden.de',
    };
    setup({ '01067': [record] });
    await submitPlz('01067');

    const cell = document.querySelector<HTMLTableCellElement>('tbody td.address')!;
    expect(Array.from(cell.querySelectorAll('.address-line')).map((line) => line.textContent)).toEqual([
      'Liebigstr. 23',
      '01187 Dresden',
    ]);

    const mail = cell.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')!;
    expect(mail.href).toBe('mailto:info@ppp-dresden.de');
    expect(mail.parentElement?.textContent).toBe('E-Mail: info@ppp-dresden.de');

    const website = cell.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect(website.href).toBe('https://www.ppp-dresden.de/');
    expect(website.rel).toBe('noopener noreferrer');
    expect(website.parentElement?.textContent).toBe('Internet: www.ppp-dresden.de');
  });

  it('renders a derived website from a practice email', async () => {
    const record: DoctorRecord = {
      ...doctor('kvs-1', 'Frau Muster'),
      address: 'Liebigstr. 23, 01187 Dresden, Mail:kontakt@psychologischepraxisdresden.de',
    };
    setup({ '01067': [record] });
    await submitPlz('01067');

    const cell = document.querySelector<HTMLTableCellElement>('tbody td.address')!;
    const website = cell.querySelector<HTMLAnchorElement>('a[href^="https://"]')!;
    expect(website.href).toBe('https://psychologischepraxisdresden.de/');
    expect(website.target).toBe('_blank');
    expect(website.rel).toBe('noopener noreferrer');
    expect(website.parentElement?.textContent).toBe(
      'Website: psychologischepraxisdresden.de',
    );
  });

  it('resizes columns with arrow keys and keeps the width after re-rendering', () => {
    setup({});
    const handle = document.querySelector<HTMLElement>('.column-resize[data-column="notes"]')!;
    const col = document.querySelector<HTMLTableColElement>('col[data-column="notes"]')!;

    expect(col.style.width).toBe('192px');
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(col.style.width).toBe('208px');

    document.querySelector<HTMLButtonElement>('.sort-button')!.click();
    expect(document.querySelector<HTMLTableColElement>('col[data-column="notes"]')!.style.width).toBe(
      '208px',
    );
  });

  it('coalesces rapid note input into one idle save', async () => {
    const { save } = setup({ '01067': [doctor('kvs-1', 'Frau Muster')] });
    await submitPlz('01067');

    const notes = document.querySelector<HTMLTextAreaElement>('tbody .notes')!;
    save.mockClear();
    vi.useFakeTimers();
    try {
      for (const value of ['Rück', 'Rückruf']) {
        notes.value = value;
        notes.dispatchEvent(new Event('input', { bubbles: true }));
      }
      expect(save).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0]![0].edits['kvs-1'].notes).toBe('Rückruf');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows Zeiten on separate lines and stores semicolons', async () => {
    const doctorWithTimes = doctor('kvs-1', 'Frau Muster', 'Mo 09:00; Di 10:00');
    const { save } = setup({ '01067': [doctorWithTimes] });
    await submitPlz('01067');

    const times = document.querySelector<HTMLTextAreaElement>('tbody .times')!;
    expect(times.tagName).toBe('TEXTAREA');
    expect(times.value).toBe('Mo 09:00\nDi 10:00');

    times.value = 'Mi 11:00\nDo 12:00';
    times.dispatchEvent(new Event('input', { bubbles: true }));
    times.dispatchEvent(new Event('focusout', { bubbles: true }));

    expect(save.mock.calls.at(-1)![0].edits['kvs-1'].timesOverride).toBe('Mi 11:00; Do 12:00');
  });

  it('flushes pending text on page exit and before changing profiles', () => {
    const handle = createTestStorage({
      profiles: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
      state: stateWith('01067', doctor('kvs-1', 'Frau Muster')),
    });
    setup({}, handle);
    const notes = document.querySelector<HTMLTextAreaElement>('tbody .notes')!;
    const type = (value: string) => {
      notes.value = value;
      notes.dispatchEvent(new Event('input', { bubbles: true }));
    };

    type('Rückruf');
    window.dispatchEvent(new Event('pagehide'));
    expect(handle.storage.loadProfile('a').state.edits['kvs-1']?.notes).toBe('Rückruf');

    type('Rückruf morgen');
    const select = document.querySelector<HTMLSelectElement>('.profile-select')!;
    select.value = 'b';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(handle.catalog().activeId).toBe('b');
    expect(handle.storage.loadProfile('a').state.edits['kvs-1']?.notes).toBe('Rückruf morgen');
    expect(handle.storage.loadProfile('b').state.edits).toEqual({});
  });

  it('sizes the Zeiten field to its visible lines', async () => {
    setup({
      '01067': [doctor('kvs-1', 'Frau Muster', 'Mo 09:00:00 bis 12:00; Di 14:00 bis 17:00')],
    });
    await submitPlz('01067');

    const times = document.querySelector<HTMLTextAreaElement>('tbody .times')!;
    expect(Number(times.rows)).toBe(2);
    expect(Number(times.cols)).toBeGreaterThan(16);
  });

  it('keeps notes when the same doctor is returned by another search', async () => {
    const results: Record<string, DoctorRecord[]> = { '01067': [doctor('kvs-1', 'Frau Muster')] };
    const { save } = setup(results);
    await submitPlz('01067');

    const notes = document.querySelector<HTMLTextAreaElement>('tbody .notes')!;
    notes.value = 'Rückruf';
    notes.dispatchEvent(new Event('input', { bubbles: true }));

    results['01067'] = [{ ...doctor('kvs-1', 'Frau Muster'), sourceTimes: 'Neue Zeiten' }];
    await submitPlz('01067');

    expect(document.querySelector<HTMLTextAreaElement>('tbody .notes')!.value).toBe('Rückruf');
    expect(save.mock.calls.at(-1)![0].edits['kvs-1'].notes).toBe('Rückruf');
  });

  it('reuses notes for a doctor found in another PLZ', async () => {
    const shared = doctor('kvs-1', 'Frau Muster');
    setup({ '01067': [shared], '04109': [shared] });
    await submitPlz('01067');

    const notes = document.querySelector<HTMLTextAreaElement>('tbody .notes')!;
    notes.value = 'Rückruf';
    notes.dispatchEvent(new Event('input', { bubbles: true }));

    await submitPlz('04109');
    expect(document.querySelector<HTMLTextAreaElement>('tbody .notes')!.value).toBe('Rückruf');
  });

  it('imports notes from CSV and adds unknown doctors', async () => {
    const record: DoctorRecord = {
      id: '',
      name: 'Frau Backup',
      address: 'Musterstraße 1',
      phone: '0351 123456',
      specialty: 'Psychotherapie',
      sourceTimes: 'Mo 09:00',
    };
    const withId: DoctorRecord = { ...record, id: doctorId(record) };
    const { save } = setup({ '01067': [withId] });
    await submitPlz('01067');

    await importCsvText(
      [
        csvHeader,
        csvRow('Rückruf aus Backup', record.name, record.address, record.phone),
        csvRow('Neue Notiz', 'Herr Restore', 'Andere Straße 2', '0351 999999'),
      ].join('\n'),
    );

    const saved = save.mock.calls.at(-1)![0];
    expect(saved.edits[withId.id].notes).toBe('Rückruf aus Backup');
    expect(Object.values(saved.doctors).some((doctor) => doctor.name === 'Herr Restore')).toBe(true);
    expect(document.querySelector('.message')!.textContent).toContain('2 Einträge importiert');
  });

  it('replaces an existing local note with the imported note', async () => {
    const record: DoctorRecord = {
      id: '',
      name: 'Frau Backup',
      address: 'Musterstraße 1',
      phone: '0351 123456',
      specialty: 'Psychotherapie',
      sourceTimes: 'Mo 09:00',
    };
    const withId: DoctorRecord = { ...record, id: doctorId(record) };
    const { save } = setup({ '01067': [withId] });
    await submitPlz('01067');

    const notes = document.querySelector<HTMLTextAreaElement>('tbody .notes')!;
    notes.value = 'Lokal';
    notes.dispatchEvent(new Event('input', { bubbles: true }));

    await importCsvText(
      [csvHeader, csvRow('Backup', record.name, record.address, record.phone)].join('\n'),
    );

    expect(save.mock.calls.at(-1)![0].edits[withId.id].notes).toBe('Backup');
    expect(document.querySelector<HTMLTextAreaElement>('tbody .notes')!.value).toBe('Backup');
  });

  it('applies imported Zeiten and Status to an existing doctor', async () => {
    const record: DoctorRecord = {
      id: '',
      name: 'Melanie Claus',
      address: '01067 Musterstraße 1',
      phone: '0351 123456',
      specialty: 'Psychotherapie',
      sourceTimes: 'Mo 09:00',
    };
    const withId: DoctorRecord = { ...record, id: doctorId(record) };
    const { save } = setup({ '01067': [withId] });
    await submitPlz('01067');

    await importCsvText(
      [
        csvHeader,
        `"ja","Follow-up","Notiz","Fr 15:00; Sa 10:00","${record.name}","${record.address}","${record.phone}","Psychotherapie"`,
      ].join('\n'),
    );

    const edits = save.mock.calls.at(-1)![0].edits[withId.id];
    expect(edits.timesOverride).toBe('Fr 15:00; Sa 10:00');
    expect(edits.outcome).toBe('none');
    expect(edits.done).toBe(false);
    expect(document.querySelector<HTMLTextAreaElement>('tbody .times')!.value).toBe(
      'Fr 15:00\nSa 10:00',
    );
  });

  it('imports into fresh storage using the address PLZ', async () => {
    const { save } = setup({});
    await importCsvText(
      [csvHeader, csvRow('Rückruf', 'Frau Neu', '01067 Musterstraße 1', '0351 777777')].join('\n'),
    );

    const saved = save.mock.calls.at(-1)![0];
    expect(saved.lists['01067'].doctorIds).toHaveLength(1);
    expect(document.querySelector<HTMLTextAreaElement>('tbody .notes')!.value).toBe('Rückruf');
  });

  it('reports an invalid CSV file', async () => {
    setup({});
    await importCsvText('"foo"\n"bar"');
    expect(document.querySelector('.message')!.textContent).toContain('Ungültige CSV-Datei.');
  });

  it('saves the status and updates the tag', async () => {
    const { save } = setup({ '01067': [doctor('kvs-1', 'Frau Muster')] });
    await submitPlz('01067');

    const status = document.querySelector<HTMLSelectElement>('tbody .status')!;
    expect(Array.from(status.options).map((option) => option.value)).toEqual([
      'none',
      'declined',
      'otherDone',
      'waitlist',
      'appointment',
      'retry',
    ]);

    status.value = 'otherDone';
    status.dispatchEvent(new Event('change', { bubbles: true }));

    const saved = save.mock.calls.at(-1)![0];
    expect(saved.edits['kvs-1']).toMatchObject({ outcome: 'otherDone', done: true });
    expect(document.querySelector<HTMLSelectElement>('tbody .status')!.value).toBe('otherDone');
    expect(document.querySelector<HTMLSelectElement>('tbody .status')!.className).toContain(
      'status--otherDone',
    );
  });

  it('records and filters the new contact statuses and keeps the waiting-list call detail in backups', async () => {
    const { save, handle } = setup({ '01067': [
      doctor('wait', 'Praxis Warte'), doctor('appointment', 'Praxis Termin'), doctor('retry', 'Praxis Rückruf'),
    ] });
    await submitPlz('01067');
    const row = (id: string) => document.querySelector(`[data-id="${id}"]`)!;
    const setStatus = (id: string, outcome: string) => {
      const select = row(id).querySelector<HTMLSelectElement>('.status')!;
      select.value = outcome;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setStatus('wait', 'waitlist');
    const checkbox = row('wait').querySelector<HTMLInputElement>('.waitlist-call')!;
    expect(checkbox.checked).toBe(false);
    checkbox.click();
    setStatus('appointment', 'appointment');
    setStatus('retry', 'retry');
    expect(save.mock.calls.at(-1)![0].edits.wait).toMatchObject({ outcome: 'waitlist', waitlistCall: true, done: false });
    const csv = await exportedText(() => document.querySelector<HTMLButtonElement>('.export-csv')!.click());
    expect(parseDoctorCsv(csv)).toMatchObject([
      { status: 'waitlist', waitlistCall: true, done: false },
      { status: 'appointment', done: false }, { status: 'retry', done: false },
    ]);

    setup({}, handle);
    expect(row('wait').querySelector<HTMLInputElement>('.waitlist-call')!.checked).toBe(true);
    for (const [outcome, name] of [['appointment', 'Praxis Termin'], ['retry', 'Praxis Rückruf'], ['waitlist', 'Praxis Warte']]) {
      const button = document.querySelector<HTMLButtonElement>(`.status-filter [data-outcome="${outcome}"]`)!;
      button.click();
      expect(names()).toEqual([name]);
      expect(button.textContent).toContain('1');
      button.click();
    }
    setStatus('wait', 'retry');
    expect(save.mock.calls.at(-1)![0].edits.wait.waitlistCall).toBeUndefined();
  });

  it('toggles sorting by status', async () => {
    setup({
      '01067': [
        doctor('kvs-1', 'Frau Offen'),
        doctor('kvs-2', 'Herr Erledigt'),
      ],
    });
    await submitPlz('01067');

    const status = document.querySelectorAll<HTMLSelectElement>('tbody .status')[1];
    status.value = 'declined';
    status.dispatchEvent(new Event('change', { bubbles: true }));

    const sortButton = document.querySelector<HTMLButtonElement>('.sort-button')!;
    expect(document.querySelector('th[aria-sort]')!.getAttribute('aria-sort')).toBe('none');

    sortButton.click();
    expect(document.querySelector('th[aria-sort]')!.getAttribute('aria-sort')).toBe('descending');
    expect(names()).toEqual(['Herr Erledigt', 'Frau Offen']);

    sortButton.click();
    expect(document.querySelector('th[aria-sort]')!.getAttribute('aria-sort')).toBe('ascending');
    expect(names()).toEqual(['Frau Offen', 'Herr Erledigt']);
  });

  it('filters rows to the selected outcome and shows an active status chip', async () => {
    const doctors = [
      doctor('kvs-1', 'Frau Offen'),
      doctor('kvs-2', 'Herr Follow'),
      doctor('kvs-3', 'Frau Abgelehnt'),
    ];
    const state = stateWithOutcomes('01067', doctors, {
      'kvs-2': 'appointment',
      'kvs-3': 'declined',
    });
    setup({ '01067': doctors }, createTestStorage({ state }));
    await submitPlz('01067');

    const appointment = document.querySelector<HTMLButtonElement>(
      '.status-filter [data-outcome="appointment"]',
    )!;
    expect(appointment.textContent).toContain('1');

    appointment.click();
    expect(names()).toEqual(['Herr Follow']);
    expect(appointment.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector<HTMLElement>('.active-status-filter')!.hidden).toBe(false);
    expect(document.querySelector('.active-status-value')!.textContent).toContain('Termin vereinbart');

    document.querySelector<HTMLButtonElement>('.clear-status-filter')!.click();
    expect(names()).toEqual(['Frau Offen', 'Herr Follow', 'Frau Abgelehnt']);
  });

  it('combines status toggles with free text and clears the whole status selection from its chip', () => {
    const doctors = [
      doctor('open', 'Praxis Offen'), doctor('retry', 'Praxis Rückruf'),
      doctor('other-open', 'Ambulanz Offen'), doctor('declined', 'Praxis Abgelehnt'),
    ];
    const state = stateWithOutcomes('01067', doctors, { retry: 'retry', declined: 'declined' });
    setup({}, createTestStorage({ state }));

    const open = document.querySelector<HTMLButtonElement>('[data-outcome="none"]')!;
    const retry = document.querySelector<HTMLButtonElement>('[data-outcome="retry"]')!;
    open.click();
    retry.click();
    expect(names()).toEqual(['Praxis Offen', 'Praxis Rückruf', 'Ambulanz Offen']);
    expect(open.getAttribute('aria-pressed')).toBe('true');
    expect(retry.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.active-status-value')!.textContent).toBe('Offen, Nicht Erreicht');
    expect(document.querySelector('.filter-announcement')!.textContent).toContain('Status: Offen, Nicht Erreicht');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'praxis';
    filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(names()).toEqual(['Praxis Offen', 'Praxis Rückruf']);

    open.click();
    expect(names()).toEqual(['Praxis Rückruf']);
    expect(open.getAttribute('aria-pressed')).toBe('false');
    retry.click();
    expect(names()).toEqual(['Praxis Offen', 'Praxis Rückruf', 'Praxis Abgelehnt']);

    open.click();
    retry.click();
    document.querySelector<HTMLButtonElement>('.clear-status-filter')!.click();
    expect(names()).toEqual(['Praxis Offen', 'Praxis Rückruf', 'Praxis Abgelehnt']);
    expect(document.querySelectorAll('.status-filter [aria-pressed="true"]')).toHaveLength(0);
    expect(document.querySelector<HTMLElement>('.active-status-filter')!.hidden).toBe(true);
  });

  it('keeps a status-edited row available for notes until the status filter is reapplied', () => {
    const doctors = [doctor('edited', 'Praxis A'), doctor('declined', 'Praxis B')];
    const state = stateWithOutcomes('01067', doctors, { declined: 'declined' });
    const { save } = setup({}, createTestStorage({ state }));

    const open = document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="none"]')!;
    const declined = document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="declined"]')!;
    open.click();
    document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="retry"]')!.click();
    expect(names()).toEqual(['Praxis A']);

    const status = document.querySelector<HTMLSelectElement>('tbody .status')!;
    status.focus();
    status.value = 'declined';
    status.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Praxis A']);
    expect(document.activeElement).toBe(document.querySelector('tbody .status'));
    expect(save.mock.calls.at(-1)![0].edits.edited.outcome).toBe('declined');
    expect(open.querySelector('.status-filter-count')!.textContent).toBe('0');
    expect(document.querySelector('.metric-shown')!.textContent).toBe('1');
    expect(document.querySelector('.result-count')!.textContent).toBe('1 von 2 Einträgen');

    document.querySelector<HTMLButtonElement>('.sort-button')!.click();
    expect(names()).toEqual(['Praxis A']);
    const notes = document.querySelector<HTMLTextAreaElement>('tbody .notes')!;
    notes.focus();
    notes.value = 'Praxis hat keine freien Plätze';
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    notes.blur();

    open.click();
    expect(names()).toEqual([]);
    expect(document.querySelector('.result-count')!.textContent).toBe('0 von 2 Einträgen');
    declined.click();
    expect(names()).toEqual(['Praxis A', 'Praxis B']);
    expect(document.querySelector<HTMLTextAreaElement>('tbody tr[data-id="edited"] .notes')!.value)
      .toBe(notes.value);
    expect(save.mock.calls.at(-1)![0].edits.edited).toMatchObject({
      outcome: 'declined', notes: notes.value,
    });
  });

  it('reapplies unchanged free text on Enter after a status edit', () => {
    const state = stateWith('01067', doctor('edited', 'Praxis A'));
    setup({}, createTestStorage({ state }));
    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    const applyText = () => filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    filter.value = 'offen';
    applyText();
    expect(names()).toEqual(['Praxis A']);

    const status = document.querySelector<HTMLSelectElement>('tbody .status')!;
    status.value = 'declined';
    status.dispatchEvent(new Event('change', { bubbles: true }));
    expect(names()).toEqual(['Praxis A']);
    filter.dispatchEvent(new Event('blur'));
    expect(names()).toEqual(['Praxis A']);

    applyText();
    expect(names()).toEqual([]);
    expect(document.querySelector<HTMLElement>('.filter-status')!.hidden).toBe(false);
  });

  it('reapplies status edits while preserving or resetting the weekday as required', () => {
    const doctors = [
      doctor('edited', 'Praxis Offen', 'Montag 10:00-11:00'),
      doctor('declined', 'Praxis Abgelehnt', 'Montag 09:00-10:00'),
    ];
    const state = stateWithOutcomes('01067', doctors, { declined: 'declined' });
    setup({}, createTestStorage({ state }));

    const open = document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="none"]')!;
    const declined = document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="declined"]')!;
    const retry = document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="retry"]')!;
    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    const chip = document.querySelector<HTMLElement>('.active-weekday-filter')!;
    const feedback = document.querySelector<HTMLElement>('.weekday-reset[role="status"]');

    open.click();
    weekday.value = 'Montag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));
    expect(names()).toEqual(['Praxis Offen']);

    const status = document.querySelector<HTMLSelectElement>('tbody .status')!;
    status.focus();
    status.value = 'declined';
    status.dispatchEvent(new Event('change', { bubbles: true }));
    expect(names()).toEqual(['Praxis Offen']);
    expect(document.activeElement).toBe(document.querySelector('tbody .status'));
    expect(weekday.value).toBe('Montag');
    expect(open.querySelector('.status-filter-count')!.textContent).toBe('0');

    retry.click();
    expect(names()).toEqual([]);
    expect(weekday.value).toBe('Montag');
    expect(chip.hidden).toBe(false);

    declined.click();
    open.click();
    retry.click();
    expect(weekday.value).toBe('');
    expect(weekday.disabled).toBe(true);
    expect(chip.hidden).toBe(true);
    expect(feedback?.textContent).toBe('Wochentagsfilter zurückgesetzt für „Abgelehnt“.');
    expect(names()).toEqual(['Praxis Offen', 'Praxis Abgelehnt']);

    open.click();
    expect(weekday.disabled).toBe(false);
    expect(weekday.value).toBe('');
    expect(feedback?.textContent).toBe('');
  });

  it('rejects an invalid PLZ without searching', async () => {
    const { search } = setup({});
    await submitPlz('abc');
    expect(search).not.toHaveBeenCalled();
    expect(document.querySelector('.message')!.textContent).toContain('PLZ');
  });

  it('reports saved data that could not be read', () => {
    document.body.innerHTML = '';
    const storage = createTestStorage({ valid: false }).storage;
    mountApp(document.body, { source: { radii: testRadii, search: async () => [] }, storage });
    expect(document.querySelector('.message')!.textContent).toContain('nicht gelesen');
  });

  it('creates a named empty profile and keeps it selected', () => {
    const handle = createTestStorage({
      state: stateWith('01067', doctor('standard-1', 'Frau Standard')),
    });
    setup({}, handle);
    expect(names()).toEqual(['Frau Standard']);

    document.querySelector<HTMLButtonElement>('.profile-new')!.click();
    const form = document.querySelector<HTMLFormElement>('.profile-create-form')!;
    expect(form.hidden).toBe(false);
    document.querySelector<HTMLInputElement>('.profile-name')!.value = 'Anna';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    const select = document.querySelector<HTMLSelectElement>('.profile-select')!;
    expect(select.value).toBe(handle.catalog().activeId);
    expect(
      Array.from(select.options).map((option) => option.textContent),
    ).toEqual(['Standard', 'Anna']);
    expect(names()).toEqual([]);
    expect(document.querySelector('.message')!.textContent).toContain('Anna');
  });

  it('switches profiles and resets view-only state', () => {
    const standardState = stateWith(
      '01067',
      doctor('standard-1', 'Frau Standard', 'Montag 08:00-09:00 Uhr'),
    );
    const annaState = stateWith('04109', doctor('anna-1', 'Herr Anna'));
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: { standard: standardState, anna: annaState },
      activeId: 'standard',
    });
    setup({}, handle);
    expect(names()).toEqual(['Frau Standard']);

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'standard';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Montag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector<HTMLButtonElement>('.times-sort-button')!.click();

    const select = document.querySelector<HTMLSelectElement>('.profile-select')!;
    select.value = 'anna';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Herr Anna']);
    expect(filter.value).toBe('');
    expect(weekday.value).toBe('');
    expect(document.querySelector('.times-sort-header')!.getAttribute('aria-sort')).toBe('none');
    expect(document.querySelector<HTMLElement>('.active-weekday-filter')!.hidden).toBe(true);
    expect(document.querySelector('.message')!.textContent).toContain('Anna');
  });

  it('opens a typed confirmation form without deleting when Löschen is clicked', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      activeId: 'anna',
    });
    setup({}, handle);

    document.querySelector<HTMLButtonElement>('.profile-delete')!.click();

    const form = document.querySelector<HTMLFormElement>('.profile-delete-form')!;
    expect(form.hidden).toBe(false);
    expect(form.querySelector('label[for="profile-delete-name"]')?.textContent).toBe(
      'Profilname zum Löschen',
    );
    expect(form.querySelector('button[type="submit"]')?.textContent).toBe('Löschen bestätigen');
    expect(form.querySelector('.profile-delete-cancel')).not.toBeNull();
    const input = form.querySelector<HTMLInputElement>('.profile-delete-name')!;
    expect(input.placeholder).toBe('Anna');
    expect(document.activeElement).toBe(input);
    expect(handle.catalog().profiles.map((profile) => profile.name)).toContain('Anna');
    expect(handle.catalog().trashed).toHaveLength(0);
  });

  it('deletes the active profile into the internal trash', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: {
        standard: stateWith('01067', doctor('standard-1', 'Frau Standard')),
        anna: stateWith('04109', doctor('anna-1', 'Herr Anna')),
      },
      activeId: 'anna',
    });
    setup({}, handle);
    expect(names()).toEqual(['Herr Anna']);

    document.querySelector<HTMLButtonElement>('.profile-delete')!.click();
    const form = document.querySelector<HTMLFormElement>('.profile-delete-form')!;
    form.querySelector<HTMLInputElement>('.profile-delete-name')!.value = 'Anna';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(form.hidden).toBe(true);
    const select = document.querySelector<HTMLSelectElement>('.profile-select')!;
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual(['Standard']);
    expect(select.value).toBe('standard');
    expect(names()).toEqual(['Frau Standard']);
    expect(handle.catalog().trashed.map((profile) => profile.name)).toContain('Anna');
    expect(document.querySelector('.message')!.textContent).toContain('Anna');
  });

  it('rejects empty and mismatched profile confirmation names', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      activeId: 'anna',
    });
    setup({}, handle);
    document.querySelector<HTMLButtonElement>('.profile-delete')!.click();
    const form = document.querySelector<HTMLFormElement>('.profile-delete-form')!;
    const input = form.querySelector<HTMLInputElement>('.profile-delete-name')!;

    input.value = '';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(form.hidden).toBe(false);
    expect(handle.catalog().profiles.map((profile) => profile.name)).toContain('Anna');
    expect(handle.catalog().trashed).toHaveLength(0);
    expect(document.querySelector('.message')!.textContent).toBe(
      'Bitte einen Profilnamen eingeben.',
    );
    expect(document.querySelector('.message')!.classList.contains('error')).toBe(true);

    input.value = 'anna';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(form.hidden).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(handle.catalog().profiles.map((profile) => profile.name)).toContain('Anna');
    expect(handle.catalog().trashed).toHaveLength(0);
    expect(document.querySelector('.message')!.textContent).toBe(
      'Der Profilname stimmt nicht überein.',
    );
  });

  it('accepts a whitespace-normalized profile confirmation name', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna-maria', name: 'Anna Maria' },
      ],
      activeId: 'anna-maria',
    });
    setup({}, handle);
    document.querySelector<HTMLButtonElement>('.profile-delete')!.click();
    const form = document.querySelector<HTMLFormElement>('.profile-delete-form')!;
    form.querySelector<HTMLInputElement>('.profile-delete-name')!.value = '  Anna   Maria  ';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(form.hidden).toBe(true);
    expect(handle.catalog().trashed.map((profile) => profile.name)).toContain('Anna Maria');
  });

  it('cancels typed deletion without changing the profile', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      activeId: 'anna',
    });
    setup({}, handle);
    document.querySelector<HTMLButtonElement>('.profile-delete')!.click();
    const form = document.querySelector<HTMLFormElement>('.profile-delete-form')!;
    const input = form.querySelector<HTMLInputElement>('.profile-delete-name')!;
    input.value = 'Anna';

    form.querySelector<HTMLButtonElement>('.profile-delete-cancel')!.click();

    expect(form.hidden).toBe(true);
    expect(input.value).toBe('');
    expect(handle.catalog().profiles.map((profile) => profile.name)).toContain('Anna');
    expect(handle.catalog().trashed).toHaveLength(0);
    expect(document.querySelector('.message')!.textContent).toBe('Löschen abgebrochen.');
  });

  it('closes the confirmation when switching profiles', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      activeId: 'anna',
    });
    setup({}, handle);
    document.querySelector<HTMLButtonElement>('.profile-delete')!.click();
    const form = document.querySelector<HTMLFormElement>('.profile-delete-form')!;
    expect(form.hidden).toBe(false);

    const select = document.querySelector<HTMLSelectElement>('.profile-select')!;
    select.value = 'standard';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(form.hidden).toBe(true);
    expect(form.querySelector<HTMLInputElement>('.profile-delete-name')!.value).toBe('');
    expect(handle.catalog().trashed).toHaveLength(0);
  });

  it('offers only other active profiles as import sources', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
        { id: 'bernd', name: 'Bernd' },
      ],
      activeId: 'standard',
    });
    setup({}, handle);

    document.querySelector<HTMLButtonElement>('.profile-import-open')!.click();

    const panel = document.querySelector<HTMLElement>('.profile-import-panel')!;
    expect(panel.hidden).toBe(false);
    const options = Array.from(
      document.querySelectorAll<HTMLOptionElement>('.profile-import-source option'),
    );
    expect(options.map((option) => option.textContent)).toEqual(['Anna', 'Bernd']);
    expect(options.map((option) => option.value)).toEqual(['anna', 'bernd']);
  });

  it('previews only declined source rows with all rows checked', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: { anna: sourceImportState() },
      activeId: 'standard',
    });
    setup({}, handle);

    openProfileImport('anna');

    const rows = Array.from(document.querySelectorAll<HTMLElement>('.profile-import-row'));
    expect(rows).toHaveLength(2);
    expect(rows.some((row) => row.textContent?.includes('Frau Abgelehnt'))).toBe(true);
    expect(rows.some((row) => row.textContent?.includes('Dr Unbekannt'))).toBe(true);
    expect(rows.some((row) => row.textContent?.includes('Herr Offen'))).toBe(false);
    const matchRow = rows.find((row) => row.textContent?.includes('Frau Abgelehnt'));
    expect(matchRow?.textContent).toContain('Quellnotiz');
    expect(matchRow?.textContent).toContain('Di 14:00');
    const checkboxes = Array.from(
      document.querySelectorAll<HTMLInputElement>('.profile-import-checkbox'),
    );
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes.every((checkbox) => checkbox.checked)).toBe(true);
  });

  it('switches the preview and import to completed rows only', () => {
    let anna = mergeRefresh(sourceImportState(), '04110', [
      atAddress('done-1', 'Frau Fertig', '04110 Musterstraße'),
      atAddress('done-2', 'Herr Fertig', '04110 Musterstraße'),
      atAddress('followup-1', 'Frau Rückruf', '04110 Musterstraße'),
    ]);
    anna = updateEdits(anna, 'done-1', { outcome: 'otherDone', notes: 'Quellnotiz' });
    anna = updateEdits(anna, 'done-2', { outcome: 'otherDone' });
    anna = updateEdits(anna, 'followup-1', { outcome: 'appointment' });
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: { anna },
      activeId: 'standard',
    });
    setup({}, handle);

    document.querySelector<HTMLButtonElement>('.profile-import-open')!.click();
    const status = document.querySelector<HTMLSelectElement>('.profile-import-status')!;
    const hint = document.getElementById(status.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent ?? '').toContain('Für jeden weiteren Status ist ein eigener Import nötig.');
    document.querySelector<HTMLButtonElement>('.profile-import-preview')!.click();
    const confirm = document.querySelector<HTMLButtonElement>('.profile-import-confirm')!;
    expect(confirm.textContent).toBe('2 Einträge mit Status „Abgelehnt“ importieren');
    expect(status.value).toBe('declined');
    expect(Array.from(status.options, (option) => option.textContent)).toEqual([
      'Abgelehnt', 'Erledigt', 'Nicht Erreicht',
    ]);
    status.value = 'otherDone';
    status.dispatchEvent(new Event('change', { bubbles: true }));
    const rows = Array.from(document.querySelectorAll<HTMLInputElement>('.profile-import-checkbox'));
    expect(rows.map((row) => row.dataset.doctorId)).toEqual(['done-1', 'done-2']);
    expect(rows.every((row) => row.checked)).toBe(true);
    expect(confirm.textContent).toBe('2 Einträge mit Status „Erledigt“ importieren');
    rows[1].click();
    expect(confirm.textContent).toBe('1 Eintrag mit Status „Erledigt“ importieren');
    rows[0].click();
    expect(confirm.textContent).toBe('Keine Einträge ausgewählt');
    expect(confirm.disabled).toBe(true);
    rows[0].click();
    expect(confirm.disabled).toBe(false);
    confirm.click();

    const imported = handle.storage.load().state;
    expect(Object.keys(imported.doctors)).toEqual(['done-1']);
    expect(imported.edits['done-1']).toMatchObject({
      outcome: 'otherDone',
      notes: 'Quellnotiz',
      timesOverride: 'Mo 09:00',
    });
  });

  it('previews and imports only rows marked Nicht Erreicht', () => {
    let anna = mergeRefresh(sourceImportState(), '04110', [
      atAddress('retry-1', 'Frau Rückruf', '04110 Musterstraße'),
      atAddress('done-1', 'Herr Fertig', '04110 Musterstraße'),
    ]);
    anna = updateEdits(anna, 'retry-1', {
      outcome: 'retry', notes: 'Morgen anrufen', timesOverride: 'Di 14:00',
    });
    anna = updateEdits(anna, 'done-1', { outcome: 'otherDone' });
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: { anna },
      activeId: 'standard',
    });
    setup({}, handle);
    openProfileImport('anna');

    const status = document.querySelector<HTMLSelectElement>('.profile-import-status')!;
    status.value = 'retry';
    status.dispatchEvent(new Event('change', { bubbles: true }));
    const rows = Array.from(document.querySelectorAll<HTMLInputElement>('.profile-import-checkbox:checked'));
    expect(rows.map((row) => row.dataset.doctorId)).toEqual(['retry-1']);
    const confirm = document.querySelector<HTMLButtonElement>('.profile-import-confirm')!;
    expect(confirm.textContent).toBe('1 Eintrag mit Status „Nicht Erreicht“ importieren');
    confirm.click();

    const imported = handle.storage.load().state;
    expect(Object.keys(imported.doctors)).toEqual(['retry-1']);
    expect(imported.edits['retry-1']).toMatchObject({
      outcome: 'retry', notes: 'Morgen anrufen', timesOverride: 'Di 14:00',
    });
  });

  it('clears the preview for a status without matches and restores the default on reopen', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: { anna: sourceImportState() },
      activeId: 'standard',
    });
    setup({}, handle);
    openProfileImport('anna');

    const status = document.querySelector<HTMLSelectElement>('.profile-import-status')!;
    const confirm = document.querySelector<HTMLButtonElement>('.profile-import-confirm')!;
    const changeStatus = (value: string) => {
      status.value = value;
      status.dispatchEvent(new Event('change', { bubbles: true }));
    };
    changeStatus('otherDone');
    expect(document.querySelectorAll('.profile-import-row')).toHaveLength(0);
    expect(document.querySelector('.message')?.textContent).toContain('„Erledigt“');
    expect(confirm.disabled).toBe(true);

    changeStatus('declined');
    expect(document.querySelectorAll('.profile-import-row')).toHaveLength(2);
    expect(confirm.disabled).toBe(false);

    changeStatus('otherDone');
    document.querySelector<HTMLButtonElement>('.profile-import-cancel')!.click();
    openProfileImport('anna');
    expect(status.value).toBe('declined');
    expect(handle.save).not.toHaveBeenCalled();
  });

  it.each(['.profile-import-open', '.profile-import-close'])(
    'dismisses the profile import without saving via %s',
    (dismissSelector) => {
      const anna = updateEdits(sourceImportState(), 'declined-2', { outcome: 'retry' });
      const handle = createTestStorage({
        profiles: [
          { id: 'standard', name: 'Standard' },
          { id: 'anna', name: 'Anna' },
        ],
        states: { anna },
        activeId: 'standard',
      });
      setup({}, handle);
      const trigger = document.querySelector<HTMLButtonElement>('.profile-import-open')!;
      const panel = document.querySelector<HTMLElement>('.profile-import-panel')!;
      const dismiss = () => document.querySelector<HTMLButtonElement>(dismissSelector)!.click();

      trigger.click();
      dismiss();
      expect(panel.hidden).toBe(true);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger);

      openProfileImport('anna');
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      const status = document.querySelector<HTMLSelectElement>('.profile-import-status')!;
      status.value = 'retry';
      status.dispatchEvent(new Event('change', { bubbles: true }));
      expect(document.querySelectorAll('.profile-import-checkbox:checked')).toHaveLength(1);
      dismiss();
      expect(panel.hidden).toBe(true);
      expect(document.querySelectorAll('.profile-import-row')).toHaveLength(0);

      trigger.click();
      expect(status.value).toBe('declined');
      expect(document.querySelector<HTMLElement>('.profile-import-preview-area')!.hidden).toBe(true);
      expect(handle.save).not.toHaveBeenCalled();
      expect(handle.catalog().activeId).toBe('standard');
    },
  );

  it('imports selected declined rows and keeps the active profile', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: {
        standard: mergeRefresh(createEmptyState(), '01067', [
          atAddress('declined-1', 'Frau Abgelehnt', '01067 Musterstraße'),
        ]),
        anna: sourceImportState(),
      },
      activeId: 'standard',
    });
    setup({}, handle);

    openProfileImport('anna');
    document.querySelector<HTMLButtonElement>('.profile-import-confirm')!.click();

    const imported = handle.storage.load().state;
    expect(imported.edits['declined-1']).toMatchObject({
      outcome: 'declined',
      notes: 'Quellnotiz',
      timesOverride: 'Di 14:00',
    });
    expect(imported.lists['01067']?.doctorIds).toContain('declined-2');
    expect(imported.edits['declined-2']).toMatchObject({
      outcome: 'declined',
      notes: 'Neue Notiz',
      timesOverride: 'Do 16:00',
    });
    expect(handle.catalog().activeId).toBe('standard');
    expect(handle.save).toHaveBeenCalledTimes(1);
    expect(names()).toContain('Dr Unbekannt');
    expect(document.querySelector('.message')!.textContent).toContain('2 Einträge importiert.');
    expect(document.querySelector<HTMLElement>('.profile-import-panel')!.hidden).toBe(true);
  });

  it('keeps loaded PLZ rows when importing unknown doctors', () => {
    const existingIds = Array.from({ length: 21 }, (_, index) => `existing-${index}`);
    let source = mergeRefresh(createEmptyState(), '01159', [
      atAddress('new-1', 'Dr Neu Eins', '01159 Musterstraße'),
      atAddress('new-2', 'Dr Neu Zwei', '01159 Musterstraße'),
    ]);
    source = updateEdits(source, 'new-1', { outcome: 'declined', notes: 'Erste Notiz' });
    source = updateEdits(source, 'new-2', { outcome: 'declined', notes: 'Zweite Notiz' });
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: {
        standard: mergeRefresh(
          createEmptyState(),
          '01187',
          existingIds.map((id, index) =>
            atAddress(id, `Frau Alt ${index}`, '01187 Musterstraße'),
          ),
        ),
        anna: source,
      },
      activeId: 'standard',
    });
    setup({}, handle);

    openProfileImport('anna');
    document.querySelector<HTMLButtonElement>('.profile-import-confirm')!.click();

    expect(names()).toHaveLength(23);
    expect(names()).toContain('Frau Alt 0');
    expect(names()).toContain('Dr Neu Eins');
    expect(names()).toContain('Dr Neu Zwei');
    expect(document.querySelector('.message')!.textContent).toContain('2 Einträge importiert.');
  });

  it('keeps fetched rows when importing after creating a profile', async () => {
    const fetched = Array.from({ length: 21 }, (_, index) =>
      atAddress(`fetched-${index}`, `Frau Neu ${index}`, '01187 Musterstraße'),
    );
    const foreign = atAddress('foreign', 'Dr Fremd', '01159 Musterstraße');
    let anna = mergeRefresh(createEmptyState(), '01159', [...fetched.slice(0, 3), foreign]);
    for (const id of [...fetched.slice(0, 3).map((record) => record.id), foreign.id]) {
      anna = updateEdits(anna, id, { outcome: 'declined', notes: `Notiz ${id}` });
    }
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: { anna },
      activeId: 'standard',
    });
    setup({ '01187': fetched }, handle);

    document.querySelector<HTMLButtonElement>('.profile-new')!.click();
    const form = document.querySelector<HTMLFormElement>('.profile-create-form')!;
    document.querySelector<HTMLInputElement>('.profile-name')!.value = 'Neu';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await submitPlz('01187');
    expect(names()).toHaveLength(21);

    openProfileImport('anna');
    document.querySelector<HTMLButtonElement>('.profile-import-confirm')!.click();

    expect(names()).toHaveLength(22);
    expect(names()).toContain('Frau Neu 0');
    expect(names()).toContain('Dr Fremd');
    const imported = handle.storage.load().state;
    expect(imported.edits['fetched-0']).toMatchObject({
      outcome: 'declined',
      notes: 'Notiz fetched-0',
    });
    expect(document.querySelector('.message')!.textContent).toContain('4 Einträge importiert.');
  });

  it('excludes unselected preview rows from the import', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: {
        standard: mergeRefresh(createEmptyState(), '01067', [
          atAddress('declined-1', 'Frau Abgelehnt', '01067 Musterstraße'),
        ]),
        anna: sourceImportState(),
      },
      activeId: 'standard',
    });
    setup({}, handle);

    openProfileImport('anna');
    document.querySelector<HTMLInputElement>(
      '.profile-import-checkbox[data-doctor-id="declined-2"]',
    )!.checked = false;
    document.querySelector<HTMLButtonElement>('.profile-import-confirm')!.click();

    const imported = handle.storage.load().state;
    expect(imported.edits['declined-1'].outcome).toBe('declined');
    expect(imported.lists['01067']?.doctorIds).not.toContain('declined-2');
    expect(document.querySelector('.message')!.textContent).toContain('1 Eintrag importiert.');
  });

  it('cancels the import without changing the active profile', () => {
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: {
        standard: mergeRefresh(createEmptyState(), '01067', [
          atAddress('declined-1', 'Frau Abgelehnt', '01067 Musterstraße'),
        ]),
        anna: sourceImportState(),
      },
      activeId: 'standard',
    });
    setup({}, handle);

    openProfileImport('anna');
    document.querySelector<HTMLButtonElement>('.profile-import-cancel')!.click();

    expect(document.querySelector<HTMLElement>('.profile-import-panel')!.hidden).toBe(true);
    expect(handle.storage.load().state.edits['declined-1'].outcome).toBe('none');
    expect(handle.catalog().activeId).toBe('standard');
    expect(document.querySelector('.message')!.textContent).toBe('Import abgebrochen.');
  });

  it('shows a German error when the live source fails', async () => {
    document.body.innerHTML = '';
    const storage = createTestStorage().storage;
    mountApp(document.body, {
      source: { radii: testRadii, search: async () => Promise.reject(new Error('KVS nicht erreichbar')) },
      storage,
    });

    await submitPlz('01067');
    expect(document.querySelector('.message')!.textContent).toContain('KVS nicht erreichbar');
  });

  it('shows the KVS too-many-results error text', async () => {
    document.body.innerHTML = '';
    const storage = createTestStorage().storage;
    const error =
      'Zu viele Suchergebnisse gefunden: Ihre Suchanfrage lieferte mehr als 100 Treffer. Bitte schränken Sie die Suchkriterien stärker ein.';
    mountApp(document.body, {
      source: { radii: testRadii, search: async () => Promise.reject(new Error(error)) },
      storage,
    });

    await submitPlz('01067');
    expect(document.querySelector('.message')!.textContent).toContain(error);
  });

  it('shows only the rows of the active PLZ', async () => {
    setup({
      '01067': [doctor('kvs-1', 'Frau Dresden')],
      '04109': [doctor('kvs-2', 'Herr Leipzig')],
    });
    await submitPlz('01067');
    expect(names()).toEqual(['Frau Dresden']);

    await submitPlz('04109');
    expect(names()).toEqual(['Herr Leipzig']);
  });

  it('labels the Umkreis select and disables it until a valid PLZ is entered', () => {
    setup({});
    expect(document.querySelector('label[for="umkreis"]')?.textContent).toBe('Umkreis');
    const radius = document.querySelector<HTMLSelectElement>('#umkreis')!;
    expect(radius.disabled).toBe(true);
    expect(Array.from(radius.options, (option) => option.value)).toEqual(['-SAXONY-']);
  });

  it('passes the selected Umkreis to the source', async () => {
    document.body.innerHTML = '';
    const search = vi.fn(async () => []);
    mountApp(document.body, {
      source: { search, radii: testRadii },
      storage: createTestStorage().storage,
    });

    await enterPlzAndLoadRadii('01187');
    document.querySelector<HTMLSelectElement>('#umkreis')!.value = '10';
    document
      .querySelector<HTMLFormElement>('.plz-form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(search).toHaveBeenCalledWith(
      '01187',
      '10',
      expect.objectContaining({ onProgress: expect.any(Function), signal: expect.any(AbortSignal) }),
    );
  });

  it('filters rows and updates the metric strip', async () => {
    setup({
      '01067': [doctor('kvs-1', 'Frau Dresden'), doctor('kvs-2', 'Herr Leipzig')],
    });
    await submitPlz('01067');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'leipzig';
    filter.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Herr Leipzig']);
    expect(document.querySelector('.metric-total')!.textContent).toBe('2');
    expect(document.querySelector('.metric-shown')!.textContent).toBe('1');
  });

  it('updates the compact result count from the shown rows and list total', async () => {
    setup({
      '01067': [doctor('kvs-1', 'Frau Dresden'), doctor('kvs-2', 'Herr Leipzig')],
    });
    const summary = document.querySelector('.result-count');
    expect(summary?.textContent).toBe('0 von 0 Einträgen');
    expect(summary?.getAttribute('role')).toBe('status');
    expect(summary?.previousElementSibling).toBe(document.querySelector('.compact-sort'));
    expect(summary?.nextElementSibling).toBe(document.querySelector('.filter-status'));

    await submitPlz('01067');
    expect(summary?.textContent).toBe('2 von 2 Einträgen');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.focus();
    filter.value = 'leipzig';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
    expect(summary?.textContent).toBe('1 von 2 Einträgen');
    expect(document.activeElement).toBe(filter);

    const text = summary?.firstChild;
    filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(summary?.firstChild).toBe(text);

    filter.value = 'unmatched';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
    expect(summary?.textContent).toBe('0 von 2 Einträgen');
    document.querySelector<HTMLButtonElement>('.clear-all-filters')!.click();
    expect(summary?.textContent).toBe('2 von 2 Einträgen');
  });

  it('updates the compact result count after CSV import and a profile switch', async () => {
    const handle = createTestStorage({
      profiles: [{ id: 'standard', name: 'Standard' }, { id: 'anna', name: 'Anna' }],
      states: { standard: stateWith('01067', doctor('saved', 'Praxis A')) },
      activeId: 'standard',
    });
    setup({}, handle);
    const summary = document.querySelector('.result-count');
    expect(summary?.textContent).toBe('1 von 1 Einträgen');

    await importCsvText(`${csvHeader}\n${csvRow('', 'Praxis B', 'Neue Straße 1, 01067 Dresden', '0351 123')}`);
    expect(summary?.textContent).toBe('2 von 2 Einträgen');

    const profiles = document.querySelector<HTMLSelectElement>('.profile-select')!;
    profiles.value = 'anna';
    profiles.dispatchEvent(new Event('change', { bubbles: true }));
    expect(summary?.textContent).toBe('0 von 0 Einträgen');
  });

  it('keeps other statuses visible and unprojected in the mixed weekday view', async () => {
    const records = [
      doctor('kvs-1', 'Frau Warteliste', 'Mittwoch 10:00-11:00'),
      doctor('kvs-2', 'Herr Offen', 'Montag 10:00-11:00; Dienstag 12:00-13:00'),
      doctor('kvs-3', 'Frau Nicht Erreicht', 'Dienstag 09:00-10:00'),
      doctor('kvs-4', 'Herr Ohne Treffer', 'Montag 09:00-10:00'),
      doctor('kvs-5', 'Frau Erledigt', 'Montag 09:00-10:00; Dienstag 08:00-09:00'),
    ];
    const state = stateWithOutcomes('01067', records, {
      'kvs-1': 'waitlist', 'kvs-3': 'retry', 'kvs-5': 'otherDone',
    });
    setup({ '01067': records }, createTestStorage({ state }));
    await submitPlz('01067');

    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    expect(weekday.disabled).toBe(false);
    weekday.value = 'Dienstag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Frau Nicht Erreicht', 'Herr Offen', 'Frau Warteliste', 'Frau Erledigt']);
    expect(Array.from(document.querySelectorAll('tbody .times-view'), (view) => view.textContent)).toEqual([
      'Dienstag 09:00-10:00', 'Dienstag 12:00-13:00',
    ]);
    expect(Array.from(document.querySelectorAll<HTMLTextAreaElement>('tbody textarea.times'), (editor) => editor.value))
      .toEqual(['Mittwoch 10:00-11:00', 'Montag 09:00-10:00\nDienstag 08:00-09:00']);

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'warteliste';
    filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(names()).toEqual(['Frau Warteliste']);
  });

  it('puts currently reachable rows first while a weekday filter is active', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-07-06T08:00:00Z')); // Monday, 10:00 CEST
      const state = stateWithOutcomes('01067', [
        doctor('past', 'Frau Früh', 'Montag 08:00-09:00'),
        doctor('current', 'Herr Jetzt', 'Montag 09:30-10:30'),
        doctor('future', 'Frau Spät', 'Montag 12:00-13:00'),
      ], {});
      setup({}, createTestStorage({ state }));

      const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
      weekday.value = 'Montag';
      weekday.dispatchEvent(new Event('change', { bubbles: true }));

      expect(currentTimes()).toEqual(['09:30-10:30']);
      expect(names()).toEqual(['Herr Jetzt', 'Frau Früh', 'Frau Spät']);

      document.querySelector<HTMLButtonElement>('.times-sort-button')!.click();
      expect(names()).toEqual(['Herr Jetzt', 'Frau Spät', 'Frau Früh']);

      weekday.value = '';
      weekday.dispatchEvent(new Event('change', { bubbles: true }));
      expect(names()).toEqual(['Frau Früh', 'Herr Jetzt', 'Frau Spät']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('moves rows into the current group without interrupting editing', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-07-06T08:59:59Z')); // Monday, 10:59:59 CEST
      const { save } = setup({}, createTestStorage({
        state: stateWithOutcomes('01067', [
          doctor('ending', 'Frau Endet', 'Montag 10:30-11:00'),
          doctor('starting', 'Herr Beginnt', 'Montag 11:00-12:00'),
        ], {}),
      }));

      const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
      weekday.value = 'Montag';
      weekday.dispatchEvent(new Event('change', { bubbles: true }));
      expect(names()).toEqual(['Frau Endet', 'Herr Beginnt']);

      document.querySelector<HTMLButtonElement>('tr[data-id="ending"] .edit-times')!.click();
      const editor = document.querySelector<HTMLTextAreaElement>('tr[data-id="ending"] textarea.times')!;
      editor.focus();
      editor.setSelectionRange(3, 5);

      vi.advanceTimersByTime(1000);
      expect(names()).toEqual(['Herr Beginnt', 'Frau Endet']);
      expect(document.activeElement).toBe(editor);
      expect([editor.selectionStart, editor.selectionEnd]).toEqual([3, 5]);
      expect(weekday.value).toBe('Montag');
      expect(save).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('filters by weekday, projects the cell and sorts by time', async () => {
    setup({
      '01067': [
        doctor(
          'kvs-1',
          'Frau Montag',
          'Montag 10:00-12:30 Uhr; Dienstag 08:30-12:00 Uhr',
        ),
        doctor('kvs-2', 'Herr Dienstag', 'Dienstag 13:00-14:00 Uhr'),
        doctor('kvs-3', 'Frau Samstag', 'Samstag 09:00-10:00 Uhr'),
      ],
    });
    await submitPlz('01067');

    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Dienstag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Frau Montag', 'Herr Dienstag']);
    expect(
      Array.from(document.querySelectorAll('tbody .times-view')).map((view) =>
        view.textContent?.trim(),
      ),
    ).toEqual(['Dienstag 08:30-12:00 Uhr', 'Dienstag 13:00-14:00 Uhr']);
    expect(document.querySelector('.active-weekday-filter')!.textContent).toContain('Dienstag');
    expect(document.querySelector('.times-sort-header')!.getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(document.querySelector('tbody textarea.times')).toBeNull();
  });

  it('projects a combined Zeiten line once for a matching weekday', async () => {
    const line = 'Mo-Fr 8:00-9:00 und Die: 14:00-15:00';
    setup({ '01067': [doctor('kvs-1', 'Frau Kombi', line)] });
    await submitPlz('01067');

    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Dienstag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Frau Kombi']);
    expect(
      Array.from(document.querySelectorAll('tbody .times-view')).map((view) =>
        view.textContent?.trim(),
      ),
    ).toEqual([line]);
  });

  it('toggles one times editor without replacing unrelated rows or losing button focus', async () => {
    setup({
      '01067': [doctor('kvs-1', 'A', 'Mo 10:00-11:00'), doctor('kvs-2', 'B', 'Mo 11:00-12:00')],
    });
    await submitPlz('01067');
    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Montag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));

    const first = document.querySelector('tr[data-id="kvs-1"]')!;
    const second = document.querySelector('tr[data-id="kvs-2"]')!;
    const toggle = first.querySelector<HTMLButtonElement>('.edit-times')!;
    toggle.focus();
    toggle.click();

    expect(document.querySelector('tr[data-id="kvs-2"]')).toBe(second);
    expect(first.querySelector<HTMLTextAreaElement>('textarea.times')?.value).toBe('Mo 10:00-11:00');
    expect(document.activeElement).toBe(first.querySelector('.edit-times'));
  });

  it('projects only matching Zeiten lines for the text filter', async () => {
    setup({
      '01067': [
        doctor(
          'kvs-1',
          'Frau Montag',
          'Montag 10:00-12:30 Uhr; Dienstag 08:30-12:00 Uhr',
        ),
        doctor('kvs-2', 'Herr Leipzig', 'Dienstag 13:00-14:00 Uhr'),
      ],
    });
    await submitPlz('01067');

    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'montag';
    filter.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Frau Montag']);
    expect(document.querySelector('tbody .times-view')!.textContent?.trim()).toBe(
      'Montag 10:00-12:30 Uhr',
    );
    expect(document.querySelector('tbody mark')!.textContent).toBe('Montag');
  });

  it('sorts the Zeiten column from morning to afternoon', async () => {
    setup({
      '01067': [
        doctor('kvs-1', 'Frau Spät', 'Montag 13:00-14:00 Uhr'),
        doctor('kvs-2', 'Herr Früh', 'Dienstag 08:00-09:00 Uhr'),
      ],
    });
    await submitPlz('01067');

    const timesSort = document.querySelector<HTMLButtonElement>('.times-sort-button')!;
    timesSort.click();
    expect(names()).toEqual(['Herr Früh', 'Frau Spät']);

    timesSort.click();
    expect(names()).toEqual(['Frau Spät', 'Herr Früh']);
  });

  it('exports all active-PLZ rows and full Zeiten while a filter is active', async () => {
    setup({
      '01067': [
        doctor(
          'kvs-1',
          'Frau Montag',
          'Montag 10:00-12:30 Uhr; Dienstag 08:30-12:00 Uhr',
        ),
        doctor('kvs-2', 'Herr Dienstag', 'Dienstag 13:00-14:00 Uhr'),
      ],
    });
    await submitPlz('01067');

    const weekday = document.querySelector<HTMLSelectElement>('#weekday')!;
    weekday.value = 'Dienstag';
    weekday.dispatchEvent(new Event('change', { bubbles: true }));
    const filter = document.querySelector<HTMLInputElement>('.filter')!;
    filter.value = 'herr';
    filter.dispatchEvent(new Event('change', { bubbles: true }));

    expect(names()).toEqual(['Herr Dienstag']);

    const text = await exportedText(() => {
      document.querySelector<HTMLButtonElement>('.export-csv')!.click();
    });

    expect(text).toContain('Frau Montag');
    expect(text).toContain('Herr Dienstag');
    expect(text).toContain('Montag 10:00-12:30 Uhr; Dienstag 08:30-12:00 Uhr');
    expect(text.indexOf('Frau Montag')).toBeLessThan(text.indexOf('Herr Dienstag'));
    expect(text.split('\n')).toHaveLength(3);
  });

  it('shows an explicit loading panel while the search is pending', async () => {
    const pending = setupDeferred();
    await dispatchSubmit();

    expect(document.querySelector<HTMLElement>('.loading-panel')!.hidden).toBe(false);
    expect(document.querySelector('.message')!.textContent).toContain('Suche läuft');
    expect(document.querySelector('.loading-hint')!.textContent).toContain('1–2 Minuten');
    expect(document.querySelector('.elapsed')!.textContent).toBe('0:00');
    expect(document.querySelector('.results')!.getAttribute('aria-busy')).toBe('true');
    expect(document.querySelectorAll('.skeleton-row').length).toBe(7);

    pending.resolve([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.querySelector<HTMLElement>('.loading-panel')!.hidden).toBe(true);
    expect(document.querySelector('.results')!.getAttribute('aria-busy')).toBe('false');
  });

  it('aborts a running search when Abbrechen is clicked', async () => {
    const pending = setupDeferred();
    await dispatchSubmit();
    const signal = pending.options()?.signal;
    expect(signal?.aborted).toBe(false);

    document.querySelector<HTMLButtonElement>('.cancel-search')!.click();
    expect(signal?.aborted).toBe(true);
    expect(document.querySelector('.message')!.textContent).toContain('abgebrochen');

    pending.resolve([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('shows streamed step progress without announcing every detail', async () => {
    const pending = setupDeferred();
    await dispatchSubmit();

    pending.options()?.onProgress?.({
      phase: 'details',
      current: 12,
      total: 54,
      pages: 8,
    });

    expect(document.querySelector('.progress-detail')!.textContent).toContain('Arztdetails 12/54');
    expect(document.querySelector('.progress-summary')!.textContent).toContain(
      '8 Ergebnisseiten gefunden',
    );
    expect(document.querySelector<HTMLElement>('.progress-fill')!.style.width).toBe('22%');
    expect(document.querySelector('.message')!.textContent).not.toContain('12/54');

    pending.resolve([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe('motivation score cards (FR-45)', () => {
  const phoneWindow = 'Mo 09:00-11:00';
  beforeEach(() => vi.setSystemTime(new Date('2026-07-06T08:00:00Z')));
  afterEach(() => vi.useRealTimers());

  const scoreButton = (key: string) =>
    document.querySelector<HTMLButtonElement>(`button[data-score="${key}"]`)!;
  const pressedStatuses = () => Array.from(
    document.querySelectorAll<HTMLButtonElement>('.status-filter [aria-pressed="true"]'),
    (button) => button.dataset.outcome,
  );
  const cardValues = () =>
    Array.from(document.querySelectorAll<HTMLElement>('.score-cards .score-value')).map(
      (value) => value.textContent,
    );

  it('replaces existing filters with each preset and shows exactly the card count', () => {
    const records = ['none', 'declined', 'otherDone', 'waitlist', 'appointment', 'retry']
      .map((key) => doctor(key, key, phoneWindow));
    const { search, save } = setup({}, createTestStorage({
      state: stateWithOutcomes('01067', records, {
        declined: 'declined', otherDone: 'otherDone', waitlist: 'waitlist',
        appointment: 'appointment', retry: 'retry',
      }),
    }));
    const text = document.querySelector<HTMLInputElement>('.filter')!;
    const day = document.querySelector<HTMLSelectElement>('#weekday')!;
    const sort = document.querySelector<HTMLSelectElement>('#compact-sort')!;
    text.value = 'none';
    text.dispatchEvent(new Event('change'));
    text.value = 'uncommitted';
    document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="none"]')!.click();
    day.value = 'Montag';
    day.dispatchEvent(new Event('change'));
    expect(sort.value).toBe('timeAsc');

    for (const [key, statuses, count] of [
      ['called', ['declined', 'otherDone', 'waitlist', 'appointment', 'retry'], 5],
      ['waitlist', ['waitlist'], 1],
      ['appointment', ['appointment'], 1],
      ['remaining', ['none', 'retry'], 2],
    ] as const) {
      const card = scoreButton(key);
      expect(card.type).toBe('button');
      card.click();
      expect(pressedStatuses()).toEqual(statuses);
      expect(card.getAttribute('aria-pressed')).toBe('true');
      expect(document.querySelectorAll('.score-cards [aria-pressed="true"]')).toHaveLength(1);
      expect(document.querySelectorAll('tbody tr')).toHaveLength(count);
      expect(document.querySelector('.metric-shown')?.textContent).toBe(String(count));
    }
    expect(text.value).toBe('');
    expect(day.value).toBe('');
    expect(sort.value).toBe('source');
    expect(document.querySelector('.active-status-value')?.textContent).toBe('Offen, Nicht Erreicht');
    expect(document.querySelector('.filter-announcement')?.textContent).toBe('Aktive Filter: Status: Offen, Nicht Erreicht; Heute Erreichbar.');
    expect(cardValues()).toEqual(['5', '1', '1', '2']);
    scoreButton('remaining').click();
    expect(pressedStatuses()).toEqual([]);
    expect(scoreButton('remaining').getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelectorAll('tbody tr')).toHaveLength(6);
    expect(search).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('updates the today preset at the end of a window and keeps the remaining editors in place', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-06T08:59:59Z'));
    const records = [
      doctor('ending', 'Endet gleich', phoneWindow),
      doctor('later', 'Später', 'Mo 14:00-15:00'),
      doctor('past', 'Schon vorbei', 'Mo 08:00-09:00'),
      doctor('tomorrow', 'Morgen', 'Di 08:00-18:00'),
      doctor('missing', 'Ohne Zeiten', ''),
    ];
    setup({}, createTestStorage({ state: stateWithOutcomes('01067', records, { later: 'retry' }) }));
    const card = scoreButton('remaining');
    expect(cardValues().at(-1)).toBe('2');
    card.click();
    expect(names()).toEqual(['Endet gleich', 'Später']);
    const notes = document.querySelector<HTMLTextAreaElement>('tr[data-id="later"] .notes')!;
    notes.focus();
    vi.advanceTimersByTime(1_000);
    expect(cardValues().at(-1)).toBe('1');
    expect(names()).toEqual(['Später']);
    expect(document.activeElement).toBe(notes);
    vi.setSystemTime(new Date('2026-07-06T13:00:00Z'));
    vi.advanceTimersByTime(60_000);
    expect(cardValues().at(-1)).toBe('0');
    expect(names()).toEqual([]);
    expect(document.querySelector('.filter-status')?.textContent).toContain('Heute sind keine');
    document.querySelector<HTMLButtonElement>('.clear-today-filter')!.click();
    expect(card.getAttribute('aria-pressed')).toBe('false');
    expect(names()).toHaveLength(5);
  });

  it('updates the today count without removing the row while its hours are being edited', async () => {
    setup({}, createTestStorage({ state: stateWith('01067', doctor('open', 'Praxis Offen', phoneWindow)) }));
    scoreButton('remaining').click();
    const editor = document.querySelector<HTMLTextAreaElement>('textarea.times')!;
    editor.focus();
    editor.value = 'Di 09:00-11:00';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    expect(cardValues().at(-1)).toBe('0');
    expect(document.activeElement).toBe(editor);
    expect(names()).toEqual(['Praxis Offen']);
    editor.blur();
    await Promise.resolve();
    expect(names()).toEqual([]);
  });

  it('navigates once on mobile even for a zero-count preset without a loaded list', () => {
    const mobile = Object.assign(new EventTarget(), { matches: true });
    const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => (
      query === '(max-width: 700px)' ? mobile : { matches: true }
    ) as MediaQueryList);
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    try {
      setup({});
      scoreButton('waitlist').click();
      const destination = document.activeElement;
      expect(destination?.getAttribute('role')).toBe('region');
      expect(destination?.querySelector('.active-status-value')?.textContent).toBe('Warteliste');
      expect(destination?.querySelector('.filter-status')?.textContent).toContain('Keine Einträge');
      expect(destination?.closest('.results')?.hasAttribute('hidden')).toBe(false);
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'instant' });
      expect(scroll.mock.contexts[0]).toBe(destination);

      mobile.matches = false;
      mobile.dispatchEvent(new Event('change'));
      expect(scoreButton('waitlist').getAttribute('aria-pressed')).toBe('true');
      scoreButton('appointment').focus();
      scoreButton('appointment').click();
      expect(document.activeElement).toBe(scoreButton('appointment'));

      mobile.matches = true;
      mobile.dispatchEvent(new Event('change'));
      scoreButton('appointment').click();
      expect(pressedStatuses()).toEqual([]);
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      scroll.mockRestore();
      media.mockRestore();
    }
  });

  it.each(['status', 'text', 'weekday', 'status chip', 'clear all'])('deselects on a manual %s change', (action) => {
    setup({}, createTestStorage({ state: stateWith('01067', doctor('open', 'Praxis Offen')) }));
    const card = scoreButton('remaining');
    const retry = document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="retry"]')!;
    const text = document.querySelector<HTMLInputElement>('.filter')!;
    const day = document.querySelector<HTMLSelectElement>('#weekday')!;
    card.click();
    text.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(card.getAttribute('aria-pressed')).toBe('true');

    if (action === 'status') {
      retry.click();
      expect(pressedStatuses()).toEqual(['none']);
      retry.click();
    } else if (action === 'text') {
      text.value = 'uncommitted';
      text.dispatchEvent(new Event('input'));
      expect(card.getAttribute('aria-pressed')).toBe('true');
      text.dispatchEvent(new Event('change'));
      expect(document.querySelector('.active-text-value')?.textContent).toBe('uncommitted');
    } else if (action === 'weekday') {
      day.value = 'Montag';
      day.dispatchEvent(new Event('change'));
      expect(document.querySelector('.active-filter-value')?.textContent).toBe('Montag');
    } else {
      const selector = action === 'status chip' ? '.clear-status-filter' : '.clear-all-filters';
      document.querySelector<HTMLButtonElement>(selector)!.click();
      expect(pressedStatuses()).toEqual([]);
      document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="none"]')!.click();
      retry.click();
    }
    expect(pressedStatuses()).toEqual(['none', 'retry']);
    expect(card.getAttribute('aria-pressed')).toBe('false');
    card.click();
    expect(pressedStatuses()).toEqual(['none', 'retry']);
    expect(card.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps selection and temporary visibility through edits and sorting until reapplying a preset', () => {
    const record = doctor('waiting', 'Praxis Warteliste', phoneWindow);
    const { save } = setup({}, createTestStorage({
      state: stateWithOutcomes('01067', [record], { waiting: 'waitlist' }),
    }));
    scoreButton('waitlist').click();
    const status = document.querySelector<HTMLSelectElement>('tbody .status')!;
    status.value = 'retry';
    status.dispatchEvent(new Event('change', { bubbles: true }));
    const sort = document.querySelector<HTMLSelectElement>('#compact-sort')!;
    sort.value = 'timeDesc';
    sort.dispatchEvent(new Event('change'));

    expect(scoreButton('waitlist').getAttribute('aria-pressed')).toBe('true');
    expect(cardValues()).toEqual(['1', '0', '0', '1']);
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1);
    scoreButton('appointment').click();
    expect(sort.value).toBe('timeDesc');
    expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(document.querySelector('.filter-status')?.textContent).toContain('Keine Einträge');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('shows labelled query-summary cards for active-PLZ counts and ignores filters', () => {
    const doctors = [
      doctor('open', 'Frau Offen', phoneWindow),
      doctor('retry', 'Herr Nicht Erreicht', phoneWindow),
      doctor('waitlist', 'Frau Warteliste'),
      doctor('appointment', 'Herr Termin'),
      doctor('done', 'Frau Erledigt'),
    ];
    const state = stateWithOutcomes('01067', doctors, {
      retry: 'retry',
      waitlist: 'waitlist',
      appointment: 'appointment',
      done: 'otherDone',
    });
    setup({ '01067': doctors }, createTestStorage({ state }));

    const cards = Array.from(
      document.querySelectorAll<HTMLElement>('.query-summary > .score-cards > .score-card'),
    );
    const queryContent = document.querySelector<HTMLElement>('.query-summary > .query-content');
    const labels = () => cards.map((card) => card.querySelector('.score-label')?.textContent);

    expect(document.querySelector('.topbar-inner .score-cards')).toBeNull();
    expect(queryContent?.querySelector('.breadcrumb')).not.toBeNull();
    expect(queryContent?.querySelector('h1')).not.toBeNull();
    expect(queryContent?.querySelector('.summary-text')).not.toBeNull();
    expect(queryContent?.querySelector('.plz-form')).not.toBeNull();
    expect(document.querySelector('.score-cards')?.getAttribute('aria-label')).toBe('Fortschritt');
    expect(cards).toHaveLength(4);
    expect(labels()).toEqual(['Angerufen', 'Wartelisten', 'Termine', 'Heute Erreichbar']);
    expect(cardValues()).toEqual(['4', '1', '1', '2']);
    expect(cards[3].textContent).toContain('Offen + Nicht Erreicht');

    document.querySelector<HTMLButtonElement>('.status-filter [data-outcome="waitlist"]')!.click();
    expect(cardValues()).toEqual(['4', '1', '1', '2']);
  });

  it('updates the score cards after a row status edit', () => {
    setup({}, createTestStorage({ state: stateWith('01067', doctor('edited', 'Praxis A', phoneWindow)) }));
    expect(cardValues()).toEqual(['0', '0', '0', '1']);

    const status = document.querySelector<HTMLSelectElement>('tbody .status')!;
    status.value = 'waitlist';
    status.dispatchEvent(new Event('change', { bubbles: true }));

    expect(cardValues()).toEqual(['1', '1', '0', '0']);
  });

  it('uses the newly searched PLZ counts', async () => {
    const first = doctor('first', 'Frau Offen', phoneWindow);
    const waitlist = doctor('waitlist', 'Frau Warteliste');
    const appointment = doctor('appointment', 'Herr Termin');
    let state = mergeRefresh(createEmptyState(), '01067', [first]);
    state = mergeRefresh(state, '04109', [waitlist, appointment]);
    state = updateEdits(state, waitlist.id, { outcome: 'waitlist' });
    state = updateEdits(state, appointment.id, { outcome: 'appointment' });
    setup(
      { '01067': [first], '04109': [waitlist, appointment] },
      createTestStorage({ state }),
    );
    expect(cardValues()).toEqual(['0', '0', '0', '1']);

    await submitPlz('01067');
    expect(cardValues()).toEqual(['0', '0', '0', '1']);

    scoreButton('remaining').click();
    await submitPlz('04109');
    expect(cardValues()).toEqual(['2', '1', '1', '0']);
    expect(scoreButton('remaining').getAttribute('aria-pressed')).toBe('false');
    expect(pressedStatuses()).toEqual(['none', 'retry']);
  });

  it('recomputes after a CSV import and a profile switch', async () => {
    const sourceRecord = doctor('unused', 'Frau Import', phoneWindow);
    const record = { ...sourceRecord, id: doctorId(sourceRecord) };
    const standardState = stateWith('01067', record);
    const annaState = stateWithOutcomes(
      '04109',
      [doctor('anna', 'Herr Anna', phoneWindow)],
      { anna: 'retry' },
    );
    const handle = createTestStorage({
      profiles: [
        { id: 'standard', name: 'Standard' },
        { id: 'anna', name: 'Anna' },
      ],
      states: { standard: standardState, anna: annaState },
      activeId: 'standard',
    });
    setup({}, handle);
    expect(cardValues()).toEqual(['0', '0', '0', '1']);

    await importCsvText(
      `${csvHeader}\n${csvRow('', record.name, record.address, record.phone, 'waitlist')}`,
    );
    expect(cardValues()).toEqual(['1', '1', '0', '0']);

    scoreButton('waitlist').click();
    const select = document.querySelector<HTMLSelectElement>('.profile-select')!;
    select.value = 'anna';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(cardValues()).toEqual(['1', '0', '0', '1']);
    expect(scoreButton('waitlist').getAttribute('aria-pressed')).toBe('false');
    expect(pressedStatuses()).toEqual([]);

    scoreButton('remaining').click();
    setup({}, handle);
    expect(scoreButton('remaining').getAttribute('aria-pressed')).toBe('false');
    expect(pressedStatuses()).toEqual([]);
  });
});
