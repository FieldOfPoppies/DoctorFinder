import { doctorId } from '../data/doctorId';
import type { DoctorSource } from '../data/source';
import { parseDoctorCsv, type CsvDoctor } from '../domain/csv';
import { plzFromAddress, validatePlz } from '../domain/plz';
import {
  progressAnnouncement,
  progressLabel,
  progressPercent,
  type SearchProgress,
} from '../domain/searchProgress';
import { makeRow, sortRows } from '../domain/rows';
import { mergeRefresh, updateEdits } from '../domain/state';
import type { AppState, DoctorRecord, DoctorRow, SortMode, UserEdits } from '../domain/types';
import { DEFAULT_UMKREIS, UMKREIS_OPTIONS, umkreisLabel } from '../domain/umkreis';
import type { AppStorage } from './storage';

export interface AppDeps {
  source: DoctorSource;
  storage: AppStorage;
}

interface SourceWithFetchedAt {
  lastFetchedAt?: string | null;
}

const emptyEdits: UserEdits = { notes: '', timesOverride: null, done: false };

const umkreisOptions = UMKREIS_OPTIONS.map(
  (option) => `<option value="${option.value}">${option.label}</option>`,
).join('');

const template = `
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="#">KVS Sachsen Directory</a>
      <nav class="nav">
        <span class="nav-active">Doctor List</span>
        <a href="https://frigg.kvs-sachsen.de/arztsuche/" target="_blank" rel="noreferrer">Source Portal ↗</a>
      </nav>
      <div class="topbar-actions">
        <button type="button" class="btn-secondary import-csv-button">CSV import</button>
        <button type="button" class="btn-primary export-csv">CSV export</button>
      </div>
      <input type="file" class="import-csv" accept=".csv,text/csv" hidden />
    </div>
  </header>
  <main class="page">
    <section class="query-summary">
      <div class="breadcrumb">
        <span>frigg.kvs-sachsen.de/arztsuche</span><span aria-hidden="true">·</span>
        <span>PLZ: <span class="active-plz">—</span></span><span aria-hidden="true">·</span>
        <span>Umkreis: <span class="active-umkreis">[leer]</span></span><span aria-hidden="true">·</span>
        <span>Fachgruppe: Psychotherapeut</span>
      </div>
      <h1>Psychotherapeuten <span class="title-plz"></span></h1>
      <p class="summary-text">Suche direkt in der KVS-Sachsen-Seite über PLZ und Fachgruppe — über alle Ergebnisseiten hinweg.</p>
      <form class="plz-form">
        <div class="search-row">
          <div class="field">
            <label for="plz">Postleitzahl (PLZ)</label>
            <input id="plz" name="plz" type="text" inputmode="numeric" autocomplete="postal-code" maxlength="5" placeholder="z. B. 01187" />
          </div>
          <div class="field">
            <label for="umkreis">Umkreis</label>
            <select id="umkreis" name="umkreis">${umkreisOptions}</select>
          </div>
          <button type="submit">Suchen</button>
        </div>
      </form>
    </section>
    <p class="message" role="status" aria-live="polite"></p>
    <section class="metrics" hidden>
      <div class="metric"><span>Einträge</span><strong class="metric-total">0</strong></div>
      <div class="metric"><span>Angezeigt</span><strong class="metric-shown">0</strong></div>
      <div class="metric"><span>Erledigt</span><strong class="metric-done">0</strong></div>
      <div class="metric"><span>Mit Zeiten</span><strong class="metric-times">0</strong></div>
    </section>
    <section class="results" aria-busy="false" hidden>
      <div class="loading-panel" hidden>
        <span class="spinner" aria-hidden="true"></span>
        <div class="loading-copy">
          <strong class="loading-title">Suche läuft …</strong>
          <p class="loading-hint">KVS wird seitenweise abgefragt. Bei Umkreissuche kann das 1–2 Minuten dauern.</p>
          <p class="progress-summary" hidden><span class="progress-check" aria-hidden="true">✓</span><span class="progress-summary-text"></span></p>
          <div class="progress-track" hidden><div class="progress-fill"></div></div>
          <p class="progress-detail" aria-hidden="true"></p>
        </div>
        <span class="elapsed" aria-hidden="true">0:00</span>
        <button type="button" class="btn-secondary cancel-search">Abbrechen</button>
      </div>
      <div class="toolbar">
        <input class="filter" type="search" placeholder="Nach Name, Adresse, Telefon oder Notizen filtern …" aria-label="Einträge filtern" />
        <button type="button" class="btn-secondary export-json">JSON</button>
      </div>
      <div class="table-card">
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col" aria-sort="none"><button type="button" class="sort-button">Erledigt</button></th>
                <th scope="col">Notizen</th>
                <th scope="col">Zeiten</th>
                <th scope="col">Name</th>
                <th scope="col">Adress</th>
                <th scope="col">Phone</th>
                <th scope="col">Fachgebiet</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
      <p class="fetched">Zuletzt geladen: <span class="fetched-at">—</span></p>
    </section>
  </main>
`;

function textCell(className: string, value: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  cell.className = className;
  cell.textContent = value;
  return cell;
}

function inputCell(className: string, value: string, label: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  const input = document.createElement('input');
  input.type = 'text';
  input.className = className;
  input.value = value;
  input.setAttribute('aria-label', label);
  cell.append(input);
  return cell;
}

function formatTimes(value: string): string {
  return value
    .split(/[;\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n');
}

function normalizeTimes(value: string): string {
  return value
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join('; ');
}

function timesCell(row: DoctorRow): HTMLTableCellElement {
  const cell = document.createElement('td');
  const textarea = document.createElement('textarea');
  const lines = formatTimes(row.zeiten).split('\n');
  textarea.className = 'times';
  textarea.rows = Math.max(1, lines.length);
  textarea.cols = Math.max(16, ...lines.map((line) => line.length + 1));
  textarea.wrap = 'off';
  textarea.value = lines.join('\n');
  textarea.setAttribute('aria-label', `Zeiten: ${row.name}`);
  cell.append(textarea);
  return cell;
}

function renderRow(row: DoctorRow): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.dataset.id = row.id;

  const doneCell = document.createElement('td');
  const done = document.createElement('input');
  done.type = 'checkbox';
  done.className = 'done';
  done.checked = row.done;
  done.setAttribute('aria-label', `Erledigt: ${row.name}`);
  doneCell.append(done);

  const phoneCell = document.createElement('td');
  const phoneLink = document.createElement('a');
  phoneLink.href = `tel:${row.phone.replace(/[^\d+]/g, '')}`;
  phoneLink.textContent = row.phone;
  phoneCell.append(phoneLink);

  tr.append(
    doneCell,
    inputCell('notes', row.notes, `Notizen: ${row.name}`),
    timesCell(row),
    textCell('name', row.name),
    textCell('address', row.address),
    phoneCell,
    textCell('specialty', row.specialty),
  );

  return tr;
}

function skeletonRow(): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.className = 'skeleton-row';
  for (let index = 0; index < 7; index += 1) {
    const cell = document.createElement('td');
    const bar = document.createElement('div');
    bar.className = 'skeleton-bar';
    cell.append(bar);
    tr.append(cell);
  }
  return tr;
}

function matchesFilter(row: DoctorRow, filter: string): boolean {
  if (!filter) return true;
  return [row.name, row.address, row.phone, row.specialty, row.zeiten, row.notes]
    .join(' ')
    .toLocaleLowerCase()
    .includes(filter);
}

function download(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function csv(rows: DoctorRow[]): string {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const header = ['Erledigt', 'Notizen', 'Zeiten', 'Name', 'Adress', 'Phone', 'Fachgebiet'];
  const lines = rows.map((row) =>
    [row.done ? 'ja' : 'nein', row.notes, row.zeiten, row.name, row.address, row.phone, row.specialty]
      .map((value) => escape(value))
      .join(','),
  );
  return [header.map(escape).join(','), ...lines].join('\n');
}

function doctorFromCsv(row: CsvDoctor): DoctorRecord {
  const base: DoctorRecord = {
    id: '',
    name: row.name,
    address: row.address,
    phone: row.phone,
    specialty: row.specialty,
    sourceTimes: row.times,
  };
  return { ...base, id: doctorId(base) };
}

export function mountApp(root: Element, deps: AppDeps): void {
  root.innerHTML = template;

  const form = root.querySelector<HTMLFormElement>('form')!;
  const plzInput = root.querySelector<HTMLInputElement>('#plz')!;
  const umkreisSelect = root.querySelector<HTMLSelectElement>('#umkreis')!;
  const message = root.querySelector<HTMLElement>('.message')!;
  const results = root.querySelector<HTMLElement>('.results')!;
  const metrics = root.querySelector<HTMLElement>('.metrics')!;
  const body = root.querySelector<HTMLTableSectionElement>('tbody')!;
  const sortHeader = root.querySelector<HTMLTableCellElement>('th[aria-sort]')!;
  const sortButton = root.querySelector<HTMLButtonElement>('.sort-button')!;
  const filterInput = root.querySelector<HTMLInputElement>('.filter')!;
  const activePlzLabel = root.querySelector<HTMLElement>('.active-plz')!;
  const activeUmkreisLabel = root.querySelector<HTMLElement>('.active-umkreis')!;
  const titlePlz = root.querySelector<HTMLElement>('.title-plz')!;
  const fetchedAtLabel = root.querySelector<HTMLElement>('.fetched-at')!;
  const metricTotal = root.querySelector<HTMLElement>('.metric-total')!;
  const metricShown = root.querySelector<HTMLElement>('.metric-shown')!;
  const metricDone = root.querySelector<HTMLElement>('.metric-done')!;
  const metricTimes = root.querySelector<HTMLElement>('.metric-times')!;
  const loadingPanel = root.querySelector<HTMLElement>('.loading-panel')!;
  const elapsedLabel = root.querySelector<HTMLElement>('.elapsed')!;
  const progressSummary = root.querySelector<HTMLElement>('.progress-summary')!;
  const progressSummaryText = root.querySelector<HTMLElement>('.progress-summary-text')!;
  const progressTrack = root.querySelector<HTMLElement>('.progress-track')!;
  const progressFill = root.querySelector<HTMLElement>('.progress-fill')!;
  const progressDetail = root.querySelector<HTMLElement>('.progress-detail')!;
  const cancelButton = root.querySelector<HTMLButtonElement>('.cancel-search')!;
  const importButton = root.querySelector<HTMLButtonElement>('.import-csv-button')!;
  const importInput = root.querySelector<HTMLInputElement>('.import-csv')!;

  const loaded = deps.storage.load();
  let state: AppState = loaded.state;
  let activePlz: string | null = Object.keys(state.lists)[0] ?? null;
  let sortMode: SortMode = 'source';
  let filter = '';
  let selectedUmkreis: string = DEFAULT_UMKREIS;
  let controller: AbortController | null = null;
  let elapsedTimer: ReturnType<typeof setInterval> | null = null;
  let startedAt = 0;
  let lastAnnouncement = '';

  if (!loaded.valid) {
    message.textContent = 'Gespeicherte Daten konnten nicht gelesen werden.';
    message.classList.add('error');
  }

  function formatElapsed(milliseconds: number): string {
    const seconds = Math.floor(milliseconds / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function startLoading(): AbortController {
    controller?.abort();
    controller = new AbortController();
    startedAt = Date.now();
    lastAnnouncement = '';
    message.textContent = 'Suche läuft …';
    message.classList.remove('error');
    results.hidden = false;
    metrics.hidden = true;
    loadingPanel.hidden = false;
    results.setAttribute('aria-busy', 'true');
    cancelButton.disabled = false;
    progressSummary.hidden = true;
    progressSummaryText.textContent = '';
    progressTrack.hidden = true;
    progressFill.style.width = '0%';
    progressDetail.textContent = '';
    elapsedLabel.textContent = '0:00';
    if (elapsedTimer !== null) clearInterval(elapsedTimer);
    elapsedTimer = setInterval(() => {
      elapsedLabel.textContent = formatElapsed(Date.now() - startedAt);
    }, 1000);
    body.replaceChildren(...Array.from({ length: 7 }, skeletonRow));
    return controller;
  }

  function stopLoading(): void {
    loadingPanel.hidden = true;
    results.setAttribute('aria-busy', 'false');
    if (elapsedTimer !== null) {
      clearInterval(elapsedTimer);
      elapsedTimer = null;
    }
    controller = null;
  }

  function applyProgress(progress: SearchProgress): void {
    progressDetail.textContent = progressLabel(progress);
    if (progress.pages && progress.pages > 0) {
      progressSummary.hidden = false;
      progressSummaryText.textContent = `${progress.pages} ${progress.pages === 1 ? 'Ergebnisseite' : 'Ergebnisseiten'} gefunden`;
    }
    const percent = progressPercent(progress);
    progressTrack.hidden = percent === null;
    if (percent !== null) progressFill.style.width = `${percent}%`;
    const announcement = progressAnnouncement(progress);
    if (announcement !== lastAnnouncement) {
      message.textContent = announcement;
      lastAnnouncement = announcement;
    }
  }

  function allRows(): DoctorRow[] {
    const list = activePlz ? state.lists[activePlz] : undefined;
    if (!list) {
      return [];
    }
    return list.doctorIds.flatMap((id) => {
      const record = state.doctors[id];
      if (!record) return [];
      return [makeRow(record, state.edits[id] ?? emptyEdits)];
    });
  }

  function currentRows(): DoctorRow[] {
    const rows = sortRows(allRows(), sortMode);
    return rows.filter((row) => matchesFilter(row, filter));
  }

  function render(): void {
    const rows = currentRows();
    const all = allRows();
    activePlzLabel.textContent = activePlz ?? '—';
    activeUmkreisLabel.textContent = umkreisLabel(selectedUmkreis);
    titlePlz.textContent = activePlz ? `für ${activePlz}` : '';
    results.hidden = rows.length === 0;
    metrics.hidden = rows.length === 0;
    metricTotal.textContent = String(all.length);
    metricShown.textContent = String(rows.length);
    metricDone.textContent = String(rows.filter((row) => row.done).length);
    metricTimes.textContent = String(rows.filter((row) => row.zeiten.trim().length > 0).length);
    fetchedAtLabel.textContent = (deps.source as SourceWithFetchedAt).lastFetchedAt ?? '—';
    sortHeader.setAttribute(
      'aria-sort',
      sortMode === 'doneFirst' ? 'descending' : sortMode === 'doneLast' ? 'ascending' : 'none',
    );
    body.replaceChildren(...rows.map(renderRow));
  }

  function persist(): void {
    message.textContent = deps.storage.save(state)
      ? 'Gespeichert'
      : 'Speichern ist nicht möglich.';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const plz = plzInput.value.trim();
    const umkreis = umkreisSelect.value;

    if (!validatePlz(plz)) {
      message.textContent = 'Bitte eine fünfstellige PLZ eingeben.';
      message.classList.add('error');
      return;
    }

    const activeController = startLoading();

    let doctors;
    try {
      doctors = await deps.source.search(plz, umkreis, {
        signal: activeController.signal,
        onProgress: applyProgress,
      });
      selectedUmkreis = umkreis;
    } catch (error) {
      stopLoading();
      const aborted = activeController.signal.aborted;
      const reason = error instanceof Error ? error.message : 'unbekannter Fehler';
      message.textContent = aborted ? 'Suche abgebrochen.' : `Suche fehlgeschlagen: ${reason}`;
      message.classList.toggle('error', !aborted);
      render();
      return;
    }

    stopLoading();
    state = mergeRefresh(state, plz, doctors);
    activePlz = plz;
    sortMode = 'source';
    persist();
    message.textContent = doctors.length
      ? `${doctors.length} Einträge`
      : 'Keine Einträge gefunden.';
    render();
  });

  cancelButton.addEventListener('click', () => {
    controller?.abort();
    cancelButton.disabled = true;
    message.textContent = 'Suche wird abgebrochen …';
    message.classList.remove('error');
  });

  filterInput.addEventListener('input', () => {
    filter = filterInput.value.trim().toLocaleLowerCase();
    render();
  });

  body.addEventListener('input', (event) => {
    const target = event.target;
    const editable =
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : null;
    const id = editable?.closest('tr')?.dataset.id;

    if (!id || !activePlz || !editable) {
      return;
    }

    if (editable.classList.contains('notes')) {
      state = updateEdits(state, id, { notes: editable.value });
      persist();
    } else if (editable.classList.contains('times')) {
      state = updateEdits(state, id, { timesOverride: normalizeTimes(editable.value) });
      persist();
    }
  });

  body.addEventListener('change', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.classList.contains('done')) {
      return;
    }

    const id = input.closest('tr')?.dataset.id;
    if (!id || !activePlz) {
      return;
    }

    state = updateEdits(state, id, { done: input.checked });
    persist();
    render();
  });

  sortButton.addEventListener('click', () => {
    sortMode =
      sortMode === 'source' ? 'doneFirst' : sortMode === 'doneFirst' ? 'doneLast' : 'source';
    render();
  });

  importButton.addEventListener('click', () => {
    importInput.click();
  });

  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) {
      return;
    }

    try {
      const rows = parseDoctorCsv(await file.text());
      let imported = 0;

      for (const row of rows) {
        if (!row.name) {
          continue;
        }

        const record = doctorFromCsv(row);
        const edits = {
          notes: row.notes,
          done: row.done,
          timesOverride: normalizeTimes(row.times),
        };
        if (state.doctors[record.id]) {
          state = updateEdits(state, record.id, edits);
          imported += 1;
          continue;
        }

        const targetPlz = activePlz ?? plzFromAddress(row.address);
        if (!targetPlz) {
          continue;
        }

        const current = (state.lists[targetPlz]?.doctorIds ?? []).flatMap((id) => {
          const doctor = state.doctors[id];
          return doctor ? [doctor] : [];
        });
        state = mergeRefresh(state, targetPlz, [...current, record]);
        state = updateEdits(state, record.id, edits);
        if (!activePlz) {
          activePlz = targetPlz;
        }
        imported += 1;
      }

      persist();
      render();
      message.textContent = imported
        ? `${imported} ${imported === 1 ? 'Eintrag' : 'Einträge'} importiert.`
        : 'Keine Einträge importiert.';
      message.classList.remove('error');
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : 'CSV konnte nicht gelesen werden.';
      message.classList.add('error');
    } finally {
      importInput.value = '';
    }
  });

  root.querySelector('.export-csv')?.addEventListener('click', () => {
    download(`psychotherapeuten-${activePlz ?? 'plz'}.csv`, csv(currentRows()), 'text/csv;charset=utf-8');
  });

  root.querySelector('.export-json')?.addEventListener('click', () => {
    download(
      `psychotherapeuten-${activePlz ?? 'plz'}.json`,
      JSON.stringify(currentRows(), null, 2),
      'application/json',
    );
  });

  render();
}
