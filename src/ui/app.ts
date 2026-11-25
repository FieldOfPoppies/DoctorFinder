import type { DoctorSource } from '../data/source';
import { validatePlz } from '../domain/plz';
import { makeRow, sortRows } from '../domain/rows';
import { mergeRefresh, updateEdits } from '../domain/state';
import type { AppState, DoctorRow, SortMode, UserEdits } from '../domain/types';
import type { AppStorage } from './storage';

export interface AppDeps {
  source: DoctorSource;
  storage: AppStorage;
}

const emptyEdits: UserEdits = { notes: '', timesOverride: null, done: false };

const template = `
  <h1>Ärzte anrufen</h1>
  <form class="plz-form">
    <label for="plz">Postleitzahl (PLZ)</label>
    <input id="plz" name="plz" type="text" inputmode="numeric" autocomplete="postal-code" maxlength="5" />
    <button type="submit">Suchen</button>
  </form>
  <p class="message" role="status" aria-live="polite"></p>
  <section class="results" hidden>
    <table>
      <thead>
        <tr>
          <th scope="col" aria-sort="none"><button type="button" class="sort-button">Erledigt</button></th>
          <th scope="col">Notizen</th>
          <th scope="col">Name</th>
          <th scope="col">Adress</th>
          <th scope="col">Phone</th>
          <th scope="col">Fachgebiet</th>
          <th scope="col">Zeiten</th>
        </tr>
      </thead>
      <tbody></tbody>
    </table>
  </section>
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
    textCell('name', row.name),
    textCell('address', row.address),
    phoneCell,
    textCell('specialty', row.specialty),
    inputCell('times', row.zeiten, `Zeiten: ${row.name}`),
  );

  return tr;
}

export function mountApp(root: Element, deps: AppDeps): void {
  root.innerHTML = template;

  const form = root.querySelector<HTMLFormElement>('form')!;
  const plzInput = root.querySelector<HTMLInputElement>('#plz')!;
  const message = root.querySelector<HTMLElement>('.message')!;
  const results = root.querySelector<HTMLElement>('.results')!;
  const body = root.querySelector<HTMLTableSectionElement>('tbody')!;
  const sortHeader = root.querySelector<HTMLTableCellElement>('th[aria-sort]')!;
  const sortButton = root.querySelector<HTMLButtonElement>('.sort-button')!;

  const loaded = deps.storage.load();
  let state: AppState = loaded.state;
  let activePlz: string | null = Object.keys(state.lists)[0] ?? null;
  let sortMode: SortMode = 'source';

  if (!loaded.valid) {
    message.textContent = 'Gespeicherte Daten konnten nicht gelesen werden.';
  }

  function currentRows(): DoctorRow[] {
    const list = activePlz ? state.lists[activePlz] : undefined;
    if (!list) {
      return [];
    }

    const rows = Object.values(list.doctors).map((record) =>
      makeRow(record, list.edits[record.id] ?? emptyEdits),
    );
    return sortRows(rows, sortMode);
  }

  function render(): void {
    const rows = currentRows();
    results.hidden = rows.length === 0;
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

    if (!validatePlz(plz)) {
      message.textContent = 'Bitte eine fünfstellige PLZ eingeben.';
      return;
    }

    message.textContent = 'Suche läuft …';
    const doctors = await deps.source.search(plz);
    state = mergeRefresh(state, plz, doctors);
    activePlz = plz;
    sortMode = 'source';
    persist();
    message.textContent = doctors.length
      ? `${doctors.length} Einträge`
      : 'Keine Einträge gefunden.';
    render();
  });

  body.addEventListener('input', (event) => {
    const input = event.target;
    const id = input instanceof HTMLInputElement ? input.closest('tr')?.dataset.id : undefined;

    if (!id || !activePlz || !(input instanceof HTMLInputElement)) {
      return;
    }

    if (input.classList.contains('notes')) {
      state = updateEdits(state, activePlz, id, { notes: input.value });
      persist();
    } else if (input.classList.contains('times')) {
      state = updateEdits(state, activePlz, id, { timesOverride: input.value });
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

    state = updateEdits(state, activePlz, id, { done: input.checked });
    persist();
    render();
  });

  sortButton.addEventListener('click', () => {
    sortMode =
      sortMode === 'source' ? 'doneFirst' : sortMode === 'doneFirst' ? 'doneLast' : 'source';
    render();
  });

  render();
}
