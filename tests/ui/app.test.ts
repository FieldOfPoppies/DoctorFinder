import { describe, expect, it, vi } from 'vitest';
import type { DoctorSource, SearchOptions } from '../../src/data/source';
import { createEmptyState } from '../../src/domain/state';
import type { AppState, DoctorRecord } from '../../src/domain/types';
import { mountApp } from '../../src/ui/app';
import type { AppStorage } from '../../src/ui/storage';

const doctor = (id: string, name: string): DoctorRecord => ({
  id,
  name,
  address: `${id} Musterstraße`,
  phone: '0351 123456',
  specialty: 'Psychotherapie',
  sourceTimes: 'Mo 09:00',
});

function setup(byPlz: Record<string, DoctorRecord[]>) {
  document.body.innerHTML = '';
  const search = vi.fn(async (plz: string) => byPlz[plz] ?? []);
  const source: DoctorSource = { search };
  const save = vi.fn((_state: AppState) => true);
  const storage: AppStorage = {
    load: () => ({ state: createEmptyState(), valid: true }),
    save,
  };
  mountApp(document.body, { source, storage });
  return { search, save };
}

async function submitPlz(value: string): Promise<void> {
  document.querySelector<HTMLInputElement>('#plz')!.value = value;
  document
    .querySelector<HTMLFormElement>('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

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
    source: { search },
    storage: {
      load: () => ({ state: createEmptyState(), valid: true }),
      save: () => true,
    },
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
    .querySelector<HTMLFormElement>('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const names = () =>
  Array.from(document.querySelectorAll('tbody tr .name')).map((cell) => cell.textContent?.trim());

describe('mountApp', () => {
  it('shows the seven columns in the requested order', () => {
    setup({});
    expect(
      Array.from(document.querySelectorAll('thead th')).map((header) => header.textContent?.trim()),
    ).toEqual(['Erledigt', 'Notizen', 'Name', 'Adress', 'Phone', 'Fachgebiet', 'Zeiten']);
  });

  it('saves notes as they are typed', async () => {
    const { save } = setup({ '01067': [doctor('kvs-1', 'Frau Muster')] });
    await submitPlz('01067');

    const notes = document.querySelector<HTMLInputElement>('tbody .notes')!;
    notes.value = 'Rückruf';
    notes.dispatchEvent(new Event('input', { bubbles: true }));

    expect(save).toHaveBeenCalled();
    const saved = save.mock.calls.at(-1)![0];
    expect(saved.lists['01067'].edits['kvs-1'].notes).toBe('Rückruf');
  });

  it('saves the done state and updates the checkbox', async () => {
    const { save } = setup({ '01067': [doctor('kvs-1', 'Frau Muster')] });
    await submitPlz('01067');

    const done = document.querySelector<HTMLInputElement>('tbody .done')!;
    done.checked = true;
    done.dispatchEvent(new Event('change', { bubbles: true }));

    const saved = save.mock.calls.at(-1)![0];
    expect(saved.lists['01067'].edits['kvs-1'].done).toBe(true);
    expect(document.querySelector<HTMLInputElement>('tbody .done')!.checked).toBe(true);
  });

  it('toggles sorting by done state', async () => {
    setup({
      '01067': [
        doctor('kvs-1', 'Frau Offen'),
        doctor('kvs-2', 'Herr Erledigt'),
      ],
    });
    await submitPlz('01067');

    const done = document.querySelectorAll<HTMLInputElement>('tbody .done')[1];
    done.checked = true;
    done.dispatchEvent(new Event('change', { bubbles: true }));

    const sortButton = document.querySelector<HTMLButtonElement>('.sort-button')!;
    expect(document.querySelector('th[aria-sort]')!.getAttribute('aria-sort')).toBe('none');

    sortButton.click();
    expect(document.querySelector('th[aria-sort]')!.getAttribute('aria-sort')).toBe('descending');
    expect(names()).toEqual(['Herr Erledigt', 'Frau Offen']);

    sortButton.click();
    expect(document.querySelector('th[aria-sort]')!.getAttribute('aria-sort')).toBe('ascending');
    expect(names()).toEqual(['Frau Offen', 'Herr Erledigt']);
  });

  it('rejects an invalid PLZ without searching', async () => {
    const { search } = setup({});
    await submitPlz('abc');
    expect(search).not.toHaveBeenCalled();
    expect(document.querySelector('.message')!.textContent).toContain('PLZ');
  });

  it('reports saved data that could not be read', () => {
    document.body.innerHTML = '';
    const storage: AppStorage = {
      load: () => ({ state: createEmptyState(), valid: false }),
      save: () => true,
    };
    mountApp(document.body, { source: { search: async () => [] }, storage });
    expect(document.querySelector('.message')!.textContent).toContain('nicht gelesen');
  });

  it('shows a German error when the live source fails', async () => {
    document.body.innerHTML = '';
    const storage: AppStorage = {
      load: () => ({ state: createEmptyState(), valid: true }),
      save: () => true,
    };
    mountApp(document.body, {
      source: { search: async () => Promise.reject(new Error('KVS nicht erreichbar')) },
      storage,
    });

    await submitPlz('01067');
    expect(document.querySelector('.message')!.textContent).toContain('KVS nicht erreichbar');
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

  it('passes the selected Umkreis to the source', async () => {
    document.body.innerHTML = '';
    const search = vi.fn(async () => []);
    mountApp(document.body, {
      source: { search },
      storage: {
        load: () => ({ state: createEmptyState(), valid: true }),
        save: () => true,
      },
    });

    document.querySelector<HTMLInputElement>('#plz')!.value = '01187';
    document.querySelector<HTMLSelectElement>('#umkreis')!.value = '10';
    document
      .querySelector<HTMLFormElement>('form')!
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
    filter.dispatchEvent(new Event('input', { bubbles: true }));

    expect(names()).toEqual(['Herr Leipzig']);
    expect(document.querySelector('.metric-total')!.textContent).toBe('2');
    expect(document.querySelector('.metric-shown')!.textContent).toBe('1');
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
      variant: 'plain',
      current: 12,
      total: 54,
    });

    expect(document.querySelector('.progress-detail')!.textContent).toContain('12/54');
    expect(document.querySelector<HTMLElement>('.progress-fill')!.style.width).toBe('22%');
    expect(document.querySelector('.message')!.textContent).not.toContain('12/54');

    pending.resolve([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
