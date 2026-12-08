import { doctorId } from '../data/doctorId';
import type { DoctorSource } from '../data/source';
import { parseAddress, type AddressLink } from '../domain/address';
import { CSV_COLUMNS, parseDoctorCsv, type CsvDoctor } from '../domain/csv';
import {
  isOutcome,
  outcomeCsvValue,
  OUTCOMES,
  OUTCOME_LABELS,
  supportsWeekdayFilter,
  type Outcome,
} from '../domain/outcome';
import { plzFromAddress, validatePlz } from '../domain/plz';
import {
  progressAnnouncement,
  progressLabel,
  progressPercent,
  type SearchProgress,
} from '../domain/searchProgress';
import { isReachableToday, makeRow, scoreCounts, sortRows, type ScoreCounts } from '../domain/rows';
import { activeProfile, type ProfileCatalog } from '../domain/profiles';
import {
  importProfileDoctors,
  profileImportCandidates,
  PROFILE_IMPORT_STATUSES,
} from '../domain/profileImport';
import { batchDoctorUpdates, mergeRefresh, updateEdits } from '../domain/state';
import type { AppState, DoctorRecord, DoctorRow, SortMode, UserEdits } from '../domain/types';
import { DEFAULT_RADIUS_OPTION, DEFAULT_UMKREIS, type RadiusOption } from '../domain/umkreis';
import {
  parseZeitenRanges,
  projectZeiten,
  splitZeiten,
  WEEKDAYS,
  type Weekday,
  type ZeitRange,
} from '../domain/zeiten';
import type { AppStorage } from './storage';
import { availabilityLayer, currentAvailabilityTime, hasCurrentZeit } from './timesAvailability';

export interface AppDeps {
  source: DoctorSource;
  storage: AppStorage;
  desktopPlzDefault?: string;
}

interface SourceWithFetchedAt {
  lastFetchedAt?: string | null;
}

const emptyEdits: UserEdits = { notes: '', timesOverride: null, done: false, outcome: 'none' };

function statusFilterButton(value: Outcome): string {
  return `<button type="button" data-outcome="${value}" aria-pressed="false">${OUTCOME_LABELS[value]} <span class="status-filter-count">0</span></button>`;
}

const statusFilterOptions = `
  <div class="status-filter-group" role="group" aria-label="Allgemeine Status">
    ${(['none', 'declined', 'otherDone'] as const).map(statusFilterButton).join('')}
  </div>
  <div class="status-filter-group" role="group" aria-label="Kontaktstatus">
    ${(['waitlist', 'appointment', 'retry'] as const).map(statusFilterButton).join('')}
  </div>`;

const scoreCards: Record<keyof ScoreCounts, { label: string; outcomes: readonly Outcome[]; hint?: string }> = {
  called: { label: 'Angerufen', outcomes: ['declined', 'otherDone', 'waitlist', 'appointment', 'retry'] },
  waitlist: { label: 'Wartelisten', outcomes: ['waitlist'] },
  appointment: { label: 'Termine', outcomes: ['appointment'] },
  remaining: { label: 'Heute Erreichbar', outcomes: ['none', 'retry'], hint: 'Offen + Nicht Erreicht · jetzt oder später heute' },
};
type ScoreCard = keyof typeof scoreCards;
const scoreCardKeys = Object.keys(scoreCards) as ScoreCard[];

const RADIUS_DEBOUNCE_MS = 400;
const RADIUS_CACHE_TTL_MS = 5 * 60_000;
const RADIUS_CACHE_CAPACITY = 32;

const weekdayOptions = WEEKDAYS.map(
  (weekday) => `<option value="${weekday}">${weekday}</option>`,
).join('');

type ColumnKey = 'status' | 'notes' | 'times' | 'name' | 'address' | 'phone' | 'specialty';

const columnKeys: ColumnKey[] = [
  'status',
  'notes',
  'times',
  'name',
  'address',
  'phone',
  'specialty',
];

const columnLabels: Record<ColumnKey, string> = {
  status: 'Status',
  notes: 'Notizen',
  times: 'Zeiten',
  name: 'Name',
  address: 'Adress',
  phone: 'Phone',
  specialty: 'Fachgebiet',
};

const defaultColumnWidths: Record<ColumnKey, number> = {
  status: 164,
  notes: 192,
  times: 256,
  name: 192,
  address: 192,
  phone: 160,
  specialty: 192,
};

const columnGroup = columnKeys
  .map((key) => `<col data-column="${key}" style="width:${defaultColumnWidths[key]}px" />`)
  .join('');

function resizeHandle(key: ColumnKey): string {
  return `<span class="column-resize" data-column="${key}" role="separator" aria-orientation="vertical" aria-label="${columnLabels[key]}-Spalte breiter oder schmaler machen" tabindex="0"></span>`;
}

const sourcePortalAttributes = 'href="https://frigg.kvs-sachsen.de/arztsuche/" target="_blank" rel="noreferrer"';

const template = `
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="#">KVS Sachsen Directory</a>
      <nav class="nav desktop-only">
        <span class="nav-active">Doctor List</span>
        <a ${sourcePortalAttributes}>Source Portal ↗</a>
      </nav>
      <div class="profile-group">
        <button type="button" class="btn-secondary profile-disclosure" aria-expanded="false" aria-controls="profile-management profile-import-panel">
          <span>Profil: <span class="profile-active-name"></span></span>
          <svg class="profile-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" />
          </svg>
        </button>
        <div id="profile-management" class="profile-management">
          <div class="profile-controls">
            <div class="field profile-field">
              <label for="profile">Profil</label>
              <select id="profile" class="profile-select"></select>
            </div>
            <button type="button" class="btn-secondary profile-new">Neu</button>
            <button type="button" class="btn-secondary profile-delete">Löschen</button>
          </div>
          <div class="topbar-actions">
            <button type="button" class="btn-secondary profile-import-open" aria-expanded="false" aria-controls="profile-import-panel">Profil import</button>
            <button type="button" class="btn-secondary import-csv-button">CSV import</button>
            <button type="button" class="btn-primary export-csv">CSV export</button>
          </div>
          <form class="profile-create-form" hidden>
            <div class="field profile-name-field">
              <label for="profile-name">Neuer Profilname</label>
              <input id="profile-name" class="profile-name" type="text" maxlength="40" placeholder="z. B. Anna" />
            </div>
            <button type="submit" class="btn-primary">Anlegen</button>
            <button type="button" class="btn-secondary profile-create-cancel">Abbrechen</button>
          </form>
          <form class="profile-delete-form" hidden>
            <div class="field profile-delete-field">
              <label for="profile-delete-name">Profilname zum Löschen</label>
              <input id="profile-delete-name" class="profile-delete-name" type="text" maxlength="40" autocomplete="off" />
            </div>
            <button type="submit" class="btn-primary">Löschen bestätigen</button>
            <button type="button" class="btn-secondary profile-delete-cancel">Abbrechen</button>
          </form>
          <input type="file" class="import-csv" accept=".csv,text/csv" hidden />
        </div>
      </div>
    </div>
  </header>
  <main class="page">
    <section id="profile-import-panel" class="profile-import-panel" hidden aria-labelledby="profile-import-heading">
      <div class="profile-import-header">
        <h2 id="profile-import-heading">Einträge aus einem anderen Profil importieren</h2>
        <button type="button" class="btn-secondary profile-import-close" aria-label="Import schließen">×</button>
      </div>
      <p id="profile-import-scope" class="profile-import-hint">Pro Import werden nur die angehakten Einträge des gewählten Status übernommen. Für jeden weiteren Status ist ein eigener Import nötig.</p>
      <p class="profile-import-hint">Vorhandene Werte im aktiven Profil bleiben erhalten.</p>
      <div class="profile-import-controls">
        <div class="field profile-import-field">
          <label for="profile-import-source">Quellprofil</label>
          <select id="profile-import-source" class="profile-import-source"></select>
        </div>
        <div class="field profile-import-field">
          <label for="profile-import-status">Status für den Import</label>
          <select id="profile-import-status" class="profile-import-status" aria-describedby="profile-import-scope">
            ${PROFILE_IMPORT_STATUSES.map((status) => `<option value="${status}">${OUTCOME_LABELS[status]}</option>`).join('')}
          </select>
        </div>
        <button type="button" class="btn-secondary profile-import-preview">Vorschau laden</button>
      </div>
      <div class="profile-import-preview-area" hidden>
        <div class="profile-import-list" role="group" aria-label="Einträge in der Vorschau"></div>
        <div class="profile-import-actions">
          <button type="button" class="btn-primary profile-import-confirm" disabled>Keine Einträge ausgewählt</button>
          <button type="button" class="btn-secondary profile-import-cancel">Abbrechen</button>
        </div>
      </div>
    </section>
    <section class="query-summary">
      <div class="query-content">
        <div class="breadcrumb desktop-only">
          <span>frigg.kvs-sachsen.de/arztsuche</span><span aria-hidden="true">·</span>
          <span>PLZ: <span class="active-plz">—</span></span><span aria-hidden="true">·</span>
          <span>Umkreis: <span class="active-umkreis">[leer]</span></span><span aria-hidden="true">·</span>
          <span>Fachgruppe: Psychotherapeut</span>
        </div>
        <h1 class="desktop-only">Psychotherapeuten <span class="title-plz"></span></h1>
        <p class="summary-text desktop-only">Suche direkt in der KVS-Sachsen-Seite über PLZ und Fachgruppe — über alle Ergebnisseiten hinweg.</p>
        <h1 class="mobile-only mobile-search-heading">Psychotherapeutensuche</h1>
        <form class="plz-form">
          <div class="search-row">
            <div class="search-criteria-group">
              <button type="button" class="btn-secondary search-criteria-toggle mobile-only" aria-expanded="true" aria-controls="search-criteria" aria-labelledby="search-criteria-label" aria-describedby="search-criteria-summary">
                <span>
                  <span id="search-criteria-label">Suchkriterien ändern</span>
                  <span id="search-criteria-summary"></span>
                </span>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                  <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
              <div id="search-criteria" class="search-criteria-fields">
                <div class="field">
                  <label for="plz">Postleitzahl (PLZ)</label>
                  <input id="plz" name="plz" type="text" inputmode="numeric" autocomplete="postal-code" maxlength="5" placeholder="z. B. 01187" />
                </div>
                <div class="field">
                  <label for="umkreis">Umkreis</label>
                  <select id="umkreis" name="umkreis" aria-describedby="radius-status" disabled><option value="${DEFAULT_UMKREIS}">[leer]</option></select>
                </div>
              </div>
            </div>
            <button type="submit">Suchen</button>
          </div>
          <div class="radius-feedback">
            <span id="radius-status" role="status" tabindex="-1"></span>
            <button type="button" class="btn-secondary radius-retry" hidden>Umkreise erneut laden</button>
          </div>
        </form>
      </div>
      <ul class="score-cards" aria-label="Fortschritt">
        ${scoreCardKeys.map((key) => {
          const { label, hint } = scoreCards[key];
          return `<li class="score-card">
            <button type="button" class="score-button" data-score="${key}" aria-pressed="false"
              aria-labelledby="score-${key}-label score-${key}-count"${hint ? ` aria-describedby="score-${key}-hint"` : ''}>
              <span class="score-label" id="score-${key}-label">${label}</span>
              <strong class="score-value score-${key}" id="score-${key}-count">0</strong>
              ${hint ? `<span class="score-hint" id="score-${key}-hint">${hint}</span>` : ''}
            </button>
          </li>`;
        }).join('')}
      </ul>
    </section>
    <p class="message" role="status" aria-live="polite"></p>
    <section class="metrics desktop-only" hidden>
      <div class="metric"><span>Einträge</span><strong class="metric-total">0</strong></div>
      <div class="metric"><span>Angezeigt</span><strong class="metric-shown">0</strong></div>
      <div class="metric"><span>Mit Zeiten</span><strong class="metric-times">0</strong></div>
    </section>
    <section class="results results-empty" aria-busy="false">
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
      <p class="mobile-only result-context" hidden></p>
      <div class="toolbar">
        <button type="button" class="btn-secondary filter-panel-toggle" aria-expanded="false" aria-controls="filter-panel" hidden>
          Filter ändern
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <fieldset id="filter-panel" class="toolbar-filters filter-panel">
          <legend>Filter</legend>
          <div class="field filter-field">
            <label for="filter">Freitext</label>
            <input id="filter" class="filter" type="search" placeholder="Name, Adresse, Telefon, Fachgebiet oder Zeiten …" />
          </div>
          <div class="field status-field">
            <span class="field-label status-filter-label" id="status-filter-label">Status</span>
            <div class="status-filter" role="group" aria-labelledby="status-filter-label">${statusFilterOptions}</div>
          </div>
          <div class="field weekday-field">
            <label for="weekday">Telefonische Erreichbarkeit</label>
            <div>
              <select id="weekday" class="weekday-filter">
                <option value="">Alle Wochentage</option>
                ${weekdayOptions}
              </select>
              <p class="weekday-reset" role="status"></p>
            </div>
          </div>
        </fieldset>
      </div>
      <div class="result-list" role="region" aria-label="Suchergebnisse" aria-describedby="filter-announcement" tabindex="-1">
        <div class="filter-summary">
          <span class="filter-summary-label" id="filter-summary-label">Aktive Filter:</span>
          <div class="active-filter-list" role="group" aria-labelledby="filter-summary-label">
            <p class="empty-filter">Keine aktiven Filter</p>
            <p class="active-filter active-text-filter" hidden>Freitext: „<span class="active-text-value"></span>“<button type="button" class="clear-text-filter" aria-label="Freitextfilter entfernen">×</button></p>
            <p class="active-filter active-status-filter" hidden>Status: <span class="active-status-value"></span><button type="button" class="clear-status-filter" aria-label="Statusfilter entfernen">×</button></p>
            <p class="active-filter active-weekday-filter" hidden>Wochentag: <span class="active-filter-value"></span><button type="button" class="clear-weekday" aria-label="Wochentagsfilter entfernen">×</button></p>
            <p class="active-filter active-today-filter" hidden>Heute Erreichbar<button type="button" class="clear-today-filter" aria-label="Filter Heute Erreichbar entfernen">×</button></p>
          </div>
          <button type="button" class="btn-secondary clear-all-filters" hidden>Alle Filter löschen</button>
        </div>
        <p class="filter-announcement visually-hidden" id="filter-announcement" role="status" aria-live="polite"></p>
        <div class="field compact-sort">
          <label for="compact-sort">Sortierung</label>
          <select id="compact-sort">
            <option value="source">Standard</option>
            <option value="doneFirst">Erledigte zuerst</option>
            <option value="doneLast">Erledigte zuletzt</option>
            <option value="timeAsc">Früheste Zeiten zuerst</option>
            <option value="timeDesc">Späteste Zeiten zuerst</option>
          </select>
        </div>
        <p class="result-count mobile-only" role="status" aria-live="polite" aria-atomic="true"></p>
        <p class="filter-status" role="status" aria-live="polite" hidden></p>
        <div class="table-card">
          <div class="table-scroll">
            <table role="table" aria-label="Suchergebnisse">
              <colgroup>${columnGroup}</colgroup>
              <thead>
                <tr>
                  <th scope="col" class="status-sort-header" aria-sort="none"><button type="button" class="sort-button">Status</button>${resizeHandle('status')}</th>
                  <th scope="col">Notizen${resizeHandle('notes')}</th>
                  <th scope="col" class="times-sort-header" aria-sort="none"><button type="button" class="times-sort-button" aria-label="Zeiten nach Uhrzeit sortieren">Zeiten</button>${resizeHandle('times')}</th>
                  <th scope="col">Name${resizeHandle('name')}</th>
                  <th scope="col">Adress${resizeHandle('address')}</th>
                  <th scope="col">Phone${resizeHandle('phone')}</th>
                  <th scope="col">Fachgebiet${resizeHandle('specialty')}</th>
                </tr>
              </thead>
              <tbody role="rowgroup"></tbody>
            </table>
          </div>
        </div>
      </div>
      <p class="fetched">Zuletzt geladen: <span class="fetched-at">—</span></p>
    </section>
  </main>
  <footer class="page mobile-only mobile-footer">
    <a ${sourcePortalAttributes}>KVS-Sachsen-Arztsuche</a>
  </footer>
`;

function textCell(className: string, value: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  cell.className = className;
  cell.textContent = value;
  return cell;
}

function addressLinkLine(link: AddressLink, external: boolean): HTMLDivElement {
  const line = document.createElement('div');
  line.className = 'address-link-line';

  const label = document.createElement('span');
  label.className = 'address-label';
  label.textContent = `${link.label}: `;

  const anchor = document.createElement('a');
  anchor.href = link.href;
  anchor.textContent = link.text;
  if (external) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }

  line.append(label, anchor);
  return line;
}

function addressCell(value: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  cell.className = 'address';
  const details = parseAddress(value);

  for (const line of details.lines) {
    const text = document.createElement('div');
    text.className = 'address-line';
    text.textContent = line;
    cell.append(text);
  }
  for (const email of details.emails) {
    cell.append(addressLinkLine(email, false));
  }
  for (const website of details.websites) {
    cell.append(addressLinkLine(website, true));
  }
  if (details.derivedWebsite) {
    cell.append(addressLinkLine(details.derivedWebsite, true));
  }

  return cell;
}

function notesCell(value: string, label: string): HTMLTableCellElement {
  const cell = document.createElement('td');
  cell.className = 'notes-cell';
  const editor = document.createElement('div');
  editor.className = 'notes-editor';
  const notes = document.createElement('textarea');
  notes.className = 'notes';
  notes.rows = 1;
  notes.wrap = 'soft';
  notes.value = value;
  notes.setAttribute('aria-label', label);

  const sizer = document.createElement('span');
  sizer.className = 'notes-sizer';
  sizer.setAttribute('aria-hidden', 'true');
  const syncSize = () => {
    // Keep the final line measurable even when the note ends with a newline.
    sizer.textContent = `${notes.value}\u200b`;
  };
  syncSize();
  notes.addEventListener('input', syncSize);
  editor.append(sizer, notes);
  cell.append(editor);
  return cell;
}

interface TimesViewContext {
  filter: string;
  weekday: Weekday | null;
  expanded: Set<string>;
  now: ReturnType<typeof currentAvailabilityTime>;
  entriesFor?: (value: string) => readonly ZeitRange[];
}

const renderedTimes = new WeakMap<HTMLTableCellElement, string>();
const updateAvailability = new WeakMap<HTMLTableCellElement, ReturnType<typeof availabilityLayer>['update']>();

function normalizeTimes(value: string): string {
  return splitZeiten(value).join('; ');
}

function timesTextarea(row: DoctorRow): HTMLTextAreaElement {
  const textarea = document.createElement('textarea');
  const lines = splitZeiten(row.zeiten);
  textarea.className = 'times';
  textarea.rows = Math.max(1, lines.length);
  textarea.cols = Math.max(16, ...lines.map((line) => line.length + 1));
  textarea.wrap = 'off';
  textarea.value = lines.join('\n');
  textarea.setAttribute('aria-label', `Zeiten: ${row.name}`);
  return textarea;
}

function appendHighlighted(parent: HTMLElement, text: string, query: string): void {
  const needle = query.toLocaleLowerCase();
  if (!needle) {
    parent.textContent = text;
    return;
  }

  const haystack = text.toLocaleLowerCase();
  let from = 0;
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    parent.append(document.createTextNode(text.slice(from, at)));
    const mark = document.createElement('mark');
    mark.textContent = text.slice(at, at + needle.length);
    parent.append(mark);
    from = at + needle.length;
    at = haystack.indexOf(needle, from);
  }
  parent.append(document.createTextNode(text.slice(from)));
}

function timesCell(row: DoctorRow, context: TimesViewContext): HTMLTableCellElement {
  const weekday = supportsWeekdayFilter(row.outcome) ? context.weekday : null;
  const cell = document.createElement('td');
  cell.className = 'times-cell';
  cell.setAttribute('role', 'cell');
  renderedTimes.set(cell, row.zeiten);
  const entries = context.entriesFor?.(row.zeiten) ?? parseZeitenRanges(row.zeiten);
  const projection = projectZeiten(row.zeiten, {
    query: context.filter,
    weekday,
    entries,
  });
  const projected =
    Boolean(weekday) || (Boolean(context.filter) && Boolean(projection?.length));
  const expanded = context.expanded.has(row.id);
  let content: HTMLElement;
  let lines: string[];

  if (projected && !expanded) {
    const view = document.createElement('div');
    view.className = 'times-view';
    if (projection?.length) {
      for (const line of projection) {
        const span = document.createElement('span');
        span.className = 'times-line';
        appendHighlighted(span, line, context.filter);
        view.append(span);
      }
    } else {
      view.textContent = '—';
    }
    content = view;
    lines = projection ?? [];
  } else {
    const editor = timesTextarea(row);
    content = editor;
    lines = editor.value.split('\n');
  }
  const availability = availabilityLayer(content, lines, entries, projected && !expanded ? weekday : null);
  cell.append(availability.wrapper);
  updateAvailability.set(cell, availability.update);
  availability.update(context.now);

  if (projected) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'edit-times';
    button.dataset.id = row.id;
    button.textContent = expanded ? 'Fertig' : 'Alle Zeiten bearbeiten';
    button.setAttribute('aria-label', `Zeiten von ${row.name} bearbeiten`);
    cell.append(button);
  }

  return cell;
}

function renderRow(row: DoctorRow, context: TimesViewContext): HTMLTableRowElement {
  const tr = document.createElement('tr');
  tr.dataset.id = row.id;
  tr.setAttribute('role', 'row');

  const statusCell = document.createElement('td');
  statusCell.className = 'status-cell';
  const status = document.createElement('select');
  status.className = `status status--${row.outcome}`;
  status.setAttribute('aria-label', `Status: ${row.name}`);
  for (const outcome of OUTCOMES) {
    const option = document.createElement('option');
    option.value = outcome;
    option.textContent = OUTCOME_LABELS[outcome];
    status.append(option);
  }
  status.value = row.outcome;
  statusCell.append(status);
  if (row.outcome === 'waitlist') {
    const label = document.createElement('label');
    label.className = 'waitlist-call-label';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'waitlist-call';
    checkbox.checked = row.waitlistCall === true;
    checkbox.setAttribute('aria-label', `Selbst anrufen: ${row.name}`);
    label.append(checkbox, 'Selbst anrufen');
    statusCell.append(label);
  }

  const phoneCell = document.createElement('td');
  phoneCell.className = 'phone-cell';
  const phoneLink = document.createElement('a');
  phoneLink.href = `tel:${row.phone.replace(/[^\d+]/g, '')}`;
  phoneLink.textContent = row.phone;
  phoneCell.append(phoneLink);

  tr.append(
    statusCell,
    notesCell(row.notes, `Notizen: ${row.name}`),
    timesCell(row, context),
    textCell('name', row.name),
    addressCell(row.address),
    phoneCell,
    textCell('specialty', row.specialty),
  );
  for (const cell of Array.from(tr.cells)) cell.setAttribute('role', 'cell');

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

function matchesFilter(
  row: DoctorRow,
  filter: string,
  selectedOutcomes: ReadonlySet<Outcome>,
): boolean {
  if (selectedOutcomes.size > 0 && !selectedOutcomes.has(row.outcome)) {
    return false;
  }
  if (!filter) return true;
  return [row.name, row.address, row.phone, row.specialty, row.zeiten, row.notes, OUTCOME_LABELS[row.outcome]]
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
  const lines = rows.map((row) =>
    [
      row.done ? 'ja' : 'nein',
      outcomeCsvValue(row.outcome, row.waitlistCall),
      row.notes,
      row.zeiten,
      row.name,
      row.address,
      row.phone,
      row.specialty,
    ]
      .map((value) => escape(value))
      .join(','),
  );
  return [CSV_COLUMNS.map(escape).join(','), ...lines].join('\n');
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
  root.classList.add('responsive-layout');
  root.innerHTML = template;

  const form = root.querySelector<HTMLFormElement>('.plz-form')!;
  const plzInput = root.querySelector<HTMLInputElement>('#plz')!;
  const umkreisSelect = root.querySelector<HTMLSelectElement>('#umkreis')!;
  const radiusStatus = root.querySelector<HTMLElement>('#radius-status')!;
  const radiusRetry = root.querySelector<HTMLButtonElement>('.radius-retry')!;
  const searchCriteriaToggle = root.querySelector<HTMLButtonElement>('.search-criteria-toggle')!;
  const searchCriteriaFields = root.querySelector<HTMLElement>('#search-criteria')!;
  const searchCriteriaSummary = root.querySelector<HTMLElement>('#search-criteria-summary')!;
  const mobileSearch = window.matchMedia('(max-width: 700px)');
  const message = root.querySelector<HTMLElement>('.message')!;
  const results = root.querySelector<HTMLElement>('.results')!;
  const resultList = root.querySelector<HTMLElement>('.result-list')!;
  const metrics = root.querySelector<HTMLElement>('.metrics')!;
  const body = root.querySelector<HTMLTableSectionElement>('tbody')!;
  const statusHeader = root.querySelector<HTMLTableCellElement>('.status-sort-header')!;
  const timesHeader = root.querySelector<HTMLTableCellElement>('.times-sort-header')!;
  const statusSortButton = root.querySelector<HTMLButtonElement>('.sort-button')!;
  const timesSortButton = root.querySelector<HTMLButtonElement>('.times-sort-button')!;
  const compactSort = root.querySelector<HTMLSelectElement>('#compact-sort')!;
  const filterPanelToggle = root.querySelector<HTMLButtonElement>('.filter-panel-toggle')!;
  const filterPanel = root.querySelector<HTMLFieldSetElement>('#filter-panel')!;
  const filterInput = root.querySelector<HTMLInputElement>('.filter')!;
  const textField = root.querySelector<HTMLElement>('.filter-field')!;
  const statusField = root.querySelector<HTMLElement>('.status-field')!;
  const weekdayField = root.querySelector<HTMLElement>('.weekday-field')!;
  const statusFilter = root.querySelector<HTMLElement>('.status-filter')!;
  const statusFilterButtons = Array.from(
    statusFilter.querySelectorAll<HTMLButtonElement>('[data-outcome]'),
  );
  const weekdaySelect = root.querySelector<HTMLSelectElement>('#weekday')!;
  const weekdayReset = root.querySelector<HTMLElement>('.weekday-reset')!;
  const emptyFilter = root.querySelector<HTMLElement>('.empty-filter')!;
  const activeTextFilter = root.querySelector<HTMLElement>('.active-text-filter')!;
  const activeTextValue = root.querySelector<HTMLElement>('.active-text-value')!;
  const clearTextButton = root.querySelector<HTMLButtonElement>('.clear-text-filter')!;
  const activeFilter = root.querySelector<HTMLElement>('.active-weekday-filter')!;
  const activeFilterValue = root.querySelector<HTMLElement>('.active-filter-value')!;
  const clearWeekdayButton = root.querySelector<HTMLButtonElement>('.clear-weekday')!;
  const activeTodayFilter = root.querySelector<HTMLElement>('.active-today-filter')!;
  const clearTodayButton = root.querySelector<HTMLButtonElement>('.clear-today-filter')!;
  const activeStatusFilter = root.querySelector<HTMLElement>('.active-status-filter')!;
  const activeStatusValue = root.querySelector<HTMLElement>('.active-status-value')!;
  const clearStatusButton = root.querySelector<HTMLButtonElement>('.clear-status-filter')!;
  const clearAllButton = root.querySelector<HTMLButtonElement>('.clear-all-filters')!;
  const filterAnnouncement = root.querySelector<HTMLElement>('.filter-announcement')!;
  const filterStatus = root.querySelector<HTMLElement>('.filter-status')!;
  const activePlzLabel = root.querySelector<HTMLElement>('.active-plz')!;
  const activeUmkreisLabel = root.querySelector<HTMLElement>('.active-umkreis')!;
  const resultContext = root.querySelector<HTMLParagraphElement>('.result-context')!;
  const titlePlz = root.querySelector<HTMLElement>('.title-plz')!;
  const fetchedAtLabel = root.querySelector<HTMLElement>('.fetched-at')!;
  const metricTotal = root.querySelector<HTMLElement>('.metric-total')!;
  const metricShown = root.querySelector<HTMLElement>('.metric-shown')!;
  const metricTimes = root.querySelector<HTMLElement>('.metric-times')!;
  const resultCount = root.querySelector<HTMLParagraphElement>('.result-count')!;
  const scoreControls = scoreCardKeys.map((key) => ({
    key,
    button: root.querySelector<HTMLButtonElement>(`[data-score="${key}"]`)!,
    count: root.querySelector<HTMLElement>(`#score-${key}-count`)!,
  }));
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
  const profileDisclosure = root.querySelector<HTMLButtonElement>('.profile-disclosure')!;
  const profileActiveName = root.querySelector<HTMLElement>('.profile-active-name')!;
  const profileSelect = root.querySelector<HTMLSelectElement>('.profile-select')!;
  const profileNewButton = root.querySelector<HTMLButtonElement>('.profile-new')!;
  const profileDeleteButton = root.querySelector<HTMLButtonElement>('.profile-delete')!;
  const profileCreateForm = root.querySelector<HTMLFormElement>('.profile-create-form')!;
  const profileNameInput = root.querySelector<HTMLInputElement>('.profile-name')!;
  const profileCreateCancel = root.querySelector<HTMLButtonElement>('.profile-create-cancel')!;
  const profileDeleteForm = root.querySelector<HTMLFormElement>('.profile-delete-form')!;
  const profileDeleteNameInput = root.querySelector<HTMLInputElement>('.profile-delete-name')!;
  const profileDeleteCancel = root.querySelector<HTMLButtonElement>('.profile-delete-cancel')!;
  const profileImportOpenButton = root.querySelector<HTMLButtonElement>('.profile-import-open')!;
  const profileImportCloseButton = root.querySelector<HTMLButtonElement>('.profile-import-close')!;
  const profileImportPanel = root.querySelector<HTMLElement>('.profile-import-panel')!;
  const profileImportSource = root.querySelector<HTMLSelectElement>('.profile-import-source')!;
  const profileImportStatus = root.querySelector<HTMLSelectElement>('.profile-import-status')!;
  const profileImportPreviewButton = root.querySelector<HTMLButtonElement>('.profile-import-preview')!;
  const profileImportPreviewArea = root.querySelector<HTMLElement>('.profile-import-preview-area')!;
  const profileImportList = root.querySelector<HTMLElement>('.profile-import-list')!;
  const profileImportConfirm = root.querySelector<HTMLButtonElement>('.profile-import-confirm')!;
  const profileImportCancel = root.querySelector<HTMLButtonElement>('.profile-import-cancel')!;

  let catalog: ProfileCatalog = deps.storage.profiles();
  const loaded = deps.storage.load();
  let state: AppState = loaded.state;
  let activePlz: string | null = Object.keys(state.lists)[0] ?? null;
  let restoredPlz = activePlz;
  let searchCriteriaExpanded: boolean | null = null;
  let filterPanelExpanded = false;
  let sortMode: SortMode = 'source';
  let filter = '';
  let appliedText = '';
  const selectedOutcomes = new Set<Outcome>();
  let activeScoreCard: ScoreCard | null = null;
  let weekday: Weekday | null = null;
  const statusEditedRows = new Set<string>();
  let renderedRows: DoctorRow[] = [];
  let renderedCurrentIds = new Set<string>();
  const expandedTimes = new Set<string>();
  let selectedUmkreis: RadiusOption = DEFAULT_RADIUS_OPTION;
  let radiusCandidate: string = DEFAULT_UMKREIS;
  let radiusPlz: string | undefined;
  let radiusPhase: 'idle' | 'pending' | 'ready' | 'error' = 'idle';
  let radiusRequest: AbortController | undefined;
  let radiusTimer: ReturnType<typeof setTimeout> | undefined;
  const radiusCache = new Map<string, { options: RadiusOption[]; expiresAt: number }>();
  let controller: AbortController | null = null;
  let elapsedTimer: ReturnType<typeof setInterval> | null = null;
  let startedAt = 0;
  let lastAnnouncement = '';
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const columnWidths: Record<ColumnKey, number> = { ...defaultColumnWidths };

  function setColumnWidth(key: ColumnKey, width: number): void {
    const next = Math.max(64, Math.min(480, Math.round(width)));
    if (next === columnWidths[key]) return;
    columnWidths[key] = next;
    const col = root.querySelector<HTMLTableColElement>(`col[data-column="${key}"]`);
    if (col) col.style.width = `${next}px`;
  }

  if (!loaded.valid) {
    setMessage('Gespeicherte Daten konnten nicht gelesen werden.', true);
  }

  function formatElapsed(milliseconds: number): string {
    const seconds = Math.floor(milliseconds / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function setMessage(text: string, error = false): void {
    message.textContent = text;
    message.classList.toggle('error', error);
  }

  function closeProfileDeleteForm(): void {
    profileDeleteForm.hidden = true;
    profileDeleteNameInput.value = '';
  }

  function closeProfileImportPanel(): void {
    profileImportPanel.hidden = true;
    profileImportOpenButton.setAttribute('aria-expanded', 'false');
    profileImportPreviewArea.hidden = true;
    profileImportList.replaceChildren();
  }

  function cancelProfileImport(): void {
    closeProfileImportPanel();
    profileImportOpenButton.focus();
    setMessage('Import abgebrochen.');
  }

  function renderProfileImportSources(): void {
    const sources = catalog.profiles.filter((profile) => profile.id !== catalog.activeId);
    const options = sources.map((profile) => {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = profile.name;
      return option;
    });
    profileImportSource.replaceChildren(...options);
    profileImportSource.value = sources[0]?.id ?? '';
  }

  function openProfileImportPanel(): void {
    closeProfileDeleteForm();
    profileCreateForm.hidden = true;
    renderProfileImportSources();
    profileImportStatus.value = 'declined';
    profileImportPreviewArea.hidden = true;
    profileImportList.replaceChildren();
    profileImportPanel.hidden = false;
    profileImportOpenButton.setAttribute('aria-expanded', 'true');
    if (!profileImportSource.value) {
      setMessage('Kein anderes aktives Profil vorhanden.', true);
      return;
    }
    setMessage('Quellprofil und Status wählen und Vorschau laden.');
    profileImportSource.focus();
  }

  function loadImportSource(): AppState | null {
    const sourceId = profileImportSource.value;
    if (!sourceId) {
      setMessage('Bitte ein Quellprofil wählen.', true);
      return null;
    }
    const source = deps.storage.loadProfile(sourceId);
    if (!source.valid) {
      setMessage('Quellprofil konnte nicht gelesen werden.', true);
      return null;
    }
    return source.state;
  }

  const selectedImportStatus = () =>
    PROFILE_IMPORT_STATUSES.find((value) => value === profileImportStatus.value);

  function checkedImportIds(): string[] {
    return Array.from(
      profileImportList.querySelectorAll<HTMLInputElement>('.profile-import-checkbox:checked'),
    ).flatMap((checkbox) => (checkbox.dataset.doctorId ? [checkbox.dataset.doctorId] : []));
  }

  function updateProfileImportAction(): void {
    const status = selectedImportStatus();
    const count = checkedImportIds().length;
    profileImportConfirm.disabled = !status || count === 0;
    profileImportConfirm.textContent = status && count
      ? `${count} ${count === 1 ? 'Eintrag' : 'Einträge'} mit Status „${OUTCOME_LABELS[status]}“ importieren`
      : 'Keine Einträge ausgewählt';
  }

  function renderProfileImportPreview(): void {
    const source = loadImportSource();
    const status = selectedImportStatus();
    if (!source || !status) {
      profileImportPreviewArea.hidden = true;
      profileImportList.replaceChildren();
      return;
    }

    const candidates = profileImportCandidates(source, status);
    const statusLabel = OUTCOME_LABELS[status];
    const rows = candidates.map((candidate) => {
      const label = document.createElement('label');
      label.className = 'profile-import-row';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'profile-import-checkbox';
      checkbox.checked = true;
      checkbox.dataset.doctorId = candidate.id;
      const text = document.createElement('span');
      text.className = 'profile-import-row-text';
      text.textContent = `${candidate.name} · ${candidate.address} · ${candidate.phone} — Notizen: ${candidate.notes || '—'} · Zeiten: ${candidate.times || '—'}`;
      label.append(checkbox, text);
      return label;
    });
    profileImportList.replaceChildren(...rows);
    updateProfileImportAction();
    profileImportPreviewArea.hidden = false;
    setMessage(
      candidates.length
        ? `${candidates.length} ${candidates.length === 1 ? 'Eintrag' : 'Einträge'} mit Status „${statusLabel}“ in der Vorschau.`
        : `Keine Einträge mit Status „${statusLabel}“ im Quellprofil.`,
    );
  }

  function confirmProfileImport(): void {
    const source = loadImportSource();
    const status = selectedImportStatus();
    if (!source || !status) return;

    const ids = checkedImportIds();
    const result = importProfileDoctors(state, source, ids, status, activePlz);
    closeProfileImportPanel();

    if (result.imported === 0) {
      render();
      setMessage('Keine Einträge importiert.');
      return;
    }

    state = result.state;
    const saved = saveState();
    render();
    setMessage(
      saved
        ? `${result.imported} ${result.imported === 1 ? 'Eintrag' : 'Einträge'} importiert.`
        : 'Speichern ist nicht möglich.',
      !saved,
    );
  }

  function reapplyFilters(): void {
    statusEditedRows.clear();
    render();
  }

  function applyManualFilters(): void {
    activeScoreCard = null;
    reapplyFilters();
  }

  function commitFilter(reapply = false): void {
    const value = filterInput.value.trim();
    const nextFilter = value.toLocaleLowerCase();
    if (value === appliedText && nextFilter === filter) {
      if (reapply && statusEditedRows.size > 0) reapplyFilters();
      return;
    }
    appliedText = value;
    filter = nextFilter;
    expandedTimes.clear();
    applyManualFilters();
  }

  function resetTextFilter(): void {
    filterInput.value = '';
    appliedText = '';
    filter = '';
    expandedTimes.clear();
  }

  function resetWeekday(): void {
    weekdaySelect.value = '';
    weekday = null;
    expandedTimes.clear();
    if (sortMode === 'timeAsc' || sortMode === 'timeDesc') sortMode = 'source';
  }

  function weekdayFilterEnabled(): boolean {
    return selectedOutcomes.size === 0 || [...selectedOutcomes].some(supportsWeekdayFilter);
  }

  function toggleStatusFilter(value: Outcome): void {
    if (!selectedOutcomes.delete(value)) selectedOutcomes.add(value);
    if (weekday !== null && !weekdayFilterEnabled()) {
      resetWeekday();
      const labels = [...selectedOutcomes].map((outcome) => `„${OUTCOME_LABELS[outcome]}“`);
      weekdayReset.textContent = `Wochentagsfilter zurückgesetzt für ${labels.join(', ')}.`;
    } else {
      weekdayReset.textContent = '';
    }
    applyManualFilters();
  }

  function clearAllFilters(): void {
    resetTextFilter();
    resetWeekday();
    selectedOutcomes.clear();
    weekdayReset.textContent = '';
    applyManualFilters();
  }

  function toggleScoreCard(key: ScoreCard): void {
    const applying = activeScoreCard !== key;
    activeScoreCard = applying ? key : null;
    selectedOutcomes.clear();
    if (applying) {
      resetTextFilter();
      if (weekday !== null) resetWeekday();
      for (const outcome of scoreCards[key].outcomes) selectedOutcomes.add(outcome);
    }
    weekdayReset.textContent = '';
    reapplyFilters();
    if (applying && mobileSearch.matches) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      resultList.focus({ preventScroll: true });
      resultList.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'instant' : 'smooth' });
    }
  }

  function renderProfiles(value: ProfileCatalog): void {
    const options = value.profiles.map((profile) => {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = profile.name;
      return option;
    });
    profileSelect.replaceChildren(...options);
    profileSelect.value = value.activeId;
    profileActiveName.textContent = activeProfile(value)?.name ?? '';
    renderProfileImportSources();
  }

  function updateSearchCriteriaSummary(): void {
    const empty = DEFAULT_RADIUS_OPTION.label;
    const label = currentRadius().label;
    const status = radiusPhase === 'pending' ? ' · wird geladen …' : radiusPhase === 'error' ? ' · Laden fehlgeschlagen' : '';
    searchCriteriaSummary.textContent = `PLZ: ${plzInput.value.trim() || empty} · Umkreis: ${label}${status}`;
  }

  function currentRadius(): RadiusOption {
    const option = umkreisSelect.options[umkreisSelect.selectedIndex];
    return option ? { value: option.value, label: option.textContent || DEFAULT_RADIUS_OPTION.label } : DEFAULT_RADIUS_OPTION;
  }

  function showRadiusOptions(phase: typeof radiusPhase, options: RadiusOption[] = []): void {
    radiusPhase = phase;
    const choices = options.some(({ value }) => value === DEFAULT_UMKREIS) ? options : [DEFAULT_RADIUS_OPTION, ...options];
    umkreisSelect.replaceChildren(...choices.map(({ value, label }) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    }));
    umkreisSelect.disabled = phase !== 'ready';
    if (phase === 'error' || (phase === 'ready' && !choices.some(({ value }) => value === radiusCandidate))) {
      radiusCandidate = DEFAULT_UMKREIS;
    }
    umkreisSelect.value = phase === 'ready' ? radiusCandidate : DEFAULT_UMKREIS;
    radiusStatus.textContent = phase === 'pending' ? 'Umkreise werden geladen …'
      : phase === 'error' ? 'Umkreise konnten nicht geladen werden. Die Suche ohne Umkreis ist möglich.' : '';
    if (phase !== 'error' && document.activeElement === radiusRetry) radiusStatus.focus();
    radiusRetry.hidden = phase !== 'error';
    updateSearchCriteriaSummary();
  }

  function syncRadiusLookup(force = false): void {
    const plz = plzInput.value.trim();
    if (!force && plz === radiusPlz) return;
    radiusPlz = plz;
    clearTimeout(radiusTimer);
    radiusRequest?.abort();
    radiusRequest = undefined;
    if (!validatePlz(plz)) {
      showRadiusOptions('idle');
      return;
    }
    const cached = radiusCache.get(plz);
    radiusCache.delete(plz);
    if (cached && cached.expiresAt > Date.now()) {
      radiusCache.set(plz, cached);
      showRadiusOptions('ready', cached.options);
      return;
    }
    const request = new AbortController();
    radiusRequest = request;
    showRadiusOptions('pending');
    const isCurrent = () => radiusRequest === request && plzInput.value.trim() === plz;
    radiusTimer = setTimeout(async () => {
      try {
        const options = await deps.source.radii(plz, request.signal);
        if (!isCurrent()) return;
        radiusCache.set(plz, { options, expiresAt: Date.now() + RADIUS_CACHE_TTL_MS });
        if (radiusCache.size > RADIUS_CACHE_CAPACITY) radiusCache.delete(radiusCache.keys().next().value!);
        showRadiusOptions('ready', options);
      } catch {
        if (isCurrent()) showRadiusOptions('error');
      }
    }, RADIUS_DEBOUNCE_MS);
  }

  function renderSearchCriteria(): void {
    if (mobileSearch.matches) searchCriteriaExpanded ??= !validatePlz(plzInput.value.trim());
    const collapsed = mobileSearch.matches && searchCriteriaExpanded === false;
    searchCriteriaToggle.setAttribute('aria-expanded', String(!collapsed));
    if (collapsed && searchCriteriaFields.contains(document.activeElement)) searchCriteriaToggle.focus();
    searchCriteriaFields.hidden = collapsed;
    updateSearchCriteriaSummary();
  }

  function setSearchPlzDefault(): void {
    plzInput.defaultValue = restoredPlz ?? deps.desktopPlzDefault ?? '';
  }

  function activateProfile(next: ProfileCatalog, text: string): void {
    controller?.abort();
    stopLoading();

    catalog = next;
    const active = deps.storage.load();
    state = active.state;
    activePlz = Object.keys(state.lists)[0] ?? null;
    sortMode = 'source';
    resetTextFilter();
    selectedOutcomes.clear();
    activeScoreCard = null;
    resetWeekday();
    weekdayReset.textContent = '';
    statusEditedRows.clear();
    selectedUmkreis = DEFAULT_RADIUS_OPTION;
    radiusCandidate = DEFAULT_UMKREIS;
    restoredPlz = activePlz;
    searchCriteriaExpanded = null;
    setSearchPlzDefault();
    plzInput.value = plzInput.defaultValue;
    syncRadiusLookup(true);
    renderSearchCriteria();
    profileCreateForm.hidden = true;
    closeProfileDeleteForm();
    closeProfileImportPanel();

    setMessage(
      active.valid ? text : 'Gespeicherte Daten konnten nicht gelesen werden.',
      !active.valid,
    );
    renderProfiles(catalog);
    render();
  }

  function startLoading(): AbortController {
    controller?.abort();
    controller = new AbortController();
    startedAt = Date.now();
    lastAnnouncement = '';
    message.textContent = 'Suche läuft …';
    message.classList.remove('error');
    results.classList.remove('results-empty');
    metrics.hidden = true;
    loadingPanel.hidden = false;
    resultContext.hidden = true;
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

  let availabilityTimer: ReturnType<typeof setTimeout> | undefined;

  function findCurrentRowIds(
    rows: readonly DoctorRow[],
    now: ReturnType<typeof currentAvailabilityTime>,
    entriesFor: (value: string) => readonly ZeitRange[],
  ): Set<string> {
    const ids = new Set<string>();
    if (!weekday) return ids;
    for (const row of rows) {
      if (supportsWeekdayFilter(row.outcome) && hasCurrentZeit(entriesFor(row.zeiten), now, weekday)) {
        ids.add(row.id);
      }
    }
    return ids;
  }

  function reorderCurrentRows(): void {
    if (!weekday || renderedRows.length < 2) return;
    const next = findCurrentRowIds(renderedRows, currentAvailabilityTime(), parseZeitenRanges);
    const unchanged = next.size === renderedCurrentIds.size &&
      Array.from(next).every((id) => renderedCurrentIds.has(id));
    renderedCurrentIds = next;
    if (unchanged) return;

    const order = sortRows(renderedRows, 'source', weekday, undefined, next).map((row) => row.id);
    const rowElements = Array.from(body.children).filter(
      (row): row is HTMLTableRowElement => row instanceof HTMLTableRowElement,
    );
    if (order.every((id, index) => rowElements[index]?.dataset.id === id)) return;

    const active = document.activeElement;
    const selection =
      active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement
        ? { start: active.selectionStart ?? 0, end: active.selectionEnd ?? 0 }
        : null;
    const rows = new Map(rowElements.map((row) => [row.dataset.id ?? '', row]));
    for (const id of order) {
      const row = rows.get(id);
      if (row) body.append(row);
    }
    if (active instanceof HTMLElement && document.contains(active)) {
      active.focus();
      if (selection && (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement)) {
        active.setSelectionRange(selection.start, selection.end);
      }
    }
  }

  function scheduleAvailabilityUpdate(): void {
    if (availabilityTimer !== undefined) clearTimeout(availabilityTimer);
    availabilityTimer = undefined;
    if (!root.contains(body) || !activePlz) return;
    availabilityTimer = setTimeout(() => {
      const now = currentAvailabilityTime();
      body.querySelectorAll<HTMLTableCellElement>('.times-cell').forEach((cell) => {
        updateAvailability.get(cell)?.(now);
      });
      reorderCurrentRows();
      refreshTodayAvailability(now);
      scheduleAvailabilityUpdate();
    }, 60_000 - Date.now() % 60_000);
  }

  function refreshTodayAvailability(now = currentAvailabilityTime()): void {
    const todayIds = new Set(allRows().filter((row) => isReachableToday(row, now)).map((row) => row.id));
    const score = scoreControls.find(({ key }) => key === 'remaining')!.count;
    const value = String(todayIds.size);
    if (score.textContent !== value) score.textContent = value;
    const active = document.activeElement;
    if (activeScoreCard !== 'remaining' || (body.contains(active) && active?.matches('textarea.times'))) return;

    const shownIds = new Set(renderedRows.map((row) => row.id));
    if ([...todayIds].some((id) => !shownIds.has(id)) ||
        [...shownIds].some((id) => !todayIds.has(id) && !statusEditedRows.has(id))) {
      render(true);
    }
  }

  function render(reuseRows = false): void {
    const all = allRows();
    const schedules = new Map<string, ZeitRange[]>();
    const entriesFor = (value: string): readonly ZeitRange[] => {
      let entries = schedules.get(value);
      if (!entries) {
        entries = parseZeitenRanges(value);
        schedules.set(value, entries);
      }
      return entries;
    };
    const now = currentAvailabilityTime();
    const todayOnly = activeScoreCard === 'remaining';
    const matching = all.filter(
      (row) => statusEditedRows.has(row.id) || (
        matchesFilter(row, filter, selectedOutcomes) &&
        (!todayOnly || isReachableToday(row, now, entriesFor)) &&
        (!weekday || !supportsWeekdayFilter(row.outcome) ||
          entriesFor(row.zeiten).some((entry) => entry.weekday === weekday))
      ),
    );
    const currentIds = findCurrentRowIds(matching, now, entriesFor);
    const rows = sortRows(matching, sortMode, weekday, entriesFor, currentIds);
    renderedRows = rows;
    renderedCurrentIds = currentIds;
    const counts: Record<Outcome, number> = {
      none: 0,
      otherDone: 0,
      declined: 0,
      waitlist: 0,
      appointment: 0,
      retry: 0,
    };
    for (const row of all) counts[row.outcome] += 1;
    const scores = scoreCounts(all, now, entriesFor);
    for (const { key, button, count } of scoreControls) {
      button.setAttribute('aria-pressed', String(activeScoreCard === key));
      const value = String(scores[key]);
      if (count.textContent !== value) count.textContent = value;
    }

    activePlzLabel.textContent = activePlz ?? '—';
    activeUmkreisLabel.textContent = selectedUmkreis.label;
    titlePlz.textContent = activePlz ? `für ${activePlz}` : '';
    const radius = selectedUmkreis.value === DEFAULT_UMKREIS ? '' : ` · Umkreis: ${selectedUmkreis.label}`;
    resultContext.hidden = !activePlz || all.length === 0 || !loadingPanel.hidden;
    resultContext.textContent = resultContext.hidden ? '' : `Ergebnisse für PLZ ${activePlz}${radius}`;
    const emptyList = all.length === 0 && activeScoreCard === null && loadingPanel.hidden === true;
    results.classList.toggle('results-empty', emptyList);
    metrics.hidden = all.length === 0;
    const total = String(all.length);
    const shown = String(rows.length);
    metricTotal.textContent = total;
    metricShown.textContent = shown;
    metricTimes.textContent = String(rows.filter((row) => row.zeiten.trim().length > 0).length);
    const countText = `${shown} von ${total} Einträgen`;
    if (resultCount.textContent !== countText) resultCount.textContent = countText;
    for (const button of statusFilterButtons) {
      const value = button.dataset.outcome as Outcome;
      button.setAttribute('aria-pressed', String(selectedOutcomes.has(value)));
      const count = button.querySelector<HTMLElement>('.status-filter-count');
      if (count) count.textContent = String(counts[value]);
    }
    fetchedAtLabel.textContent = (deps.source as SourceWithFetchedAt).lastFetchedAt ?? '—';

    const hasText = appliedText.length > 0;
    const hasStatus = selectedOutcomes.size > 0;
    const statusLabels = [...selectedOutcomes].map((outcome) => OUTCOME_LABELS[outcome]).join(', ');
    const hasWeekday = weekday !== null;
    weekdaySelect.disabled = !weekdayFilterEnabled();
    activeTextFilter.hidden = !hasText;
    activeTextValue.textContent = appliedText;
    activeStatusFilter.hidden = !hasStatus;
    activeStatusValue.textContent = statusLabels;
    activeFilter.hidden = !hasWeekday;
    activeFilterValue.textContent = weekday ?? '';
    activeTodayFilter.hidden = !todayOnly;
    emptyFilter.hidden = hasText || hasStatus || hasWeekday;
    clearAllButton.hidden = !emptyFilter.hidden;

    const summaryParts: string[] = [];
    if (hasText) summaryParts.push(`Freitext: „${appliedText}“`);
    if (hasStatus) summaryParts.push(`Status: ${statusLabels}`);
    if (hasWeekday) summaryParts.push(`Wochentag: ${weekday}`);
    if (todayOnly) summaryParts.push('Heute Erreichbar');
    const announcement = summaryParts.length
      ? `Aktive Filter: ${summaryParts.join('; ')}.`
      : 'Keine aktiven Filter.';
    if (filterAnnouncement.textContent !== announcement) {
      filterAnnouncement.textContent = announcement;
    }

    let emptyText = emptyList ? 'Keine Einträge vorhanden.' : '';
    if ((all.length > 0 || activeScoreCard !== null) && rows.length === 0) {
      if (todayOnly) {
        emptyText = 'Heute sind keine weiteren Einträge telefonisch erreichbar.';
      } else if (hasStatus) {
        emptyText = `Keine Einträge mit Status ${statusLabels}${weekday ? ` am ${weekday}` : ''}.`;
      } else if (weekday) {
        emptyText = `Keine Einträge mit Zeiten am ${weekday}.`;
      } else {
        emptyText = 'Keine Einträge für diesen Filter.';
      }
    }
    if (filterStatus.textContent !== emptyText) filterStatus.textContent = emptyText;
    filterStatus.hidden = !emptyText;

    compactSort.value = sortMode;
    statusHeader.setAttribute(
      'aria-sort',
      sortMode === 'doneFirst' ? 'descending' : sortMode === 'doneLast' ? 'ascending' : 'none',
    );
    timesHeader.setAttribute(
      'aria-sort',
      sortMode === 'timeAsc' ? 'ascending' : sortMode === 'timeDesc' ? 'descending' : 'none',
    );
    const timesContext = { filter, weekday, expanded: expandedTimes, entriesFor, now };
    if (reuseRows) {
      // Clock updates only change membership. Keep surviving editors and their focus in place.
      const active = document.activeElement;
      const hadFocus = body.contains(active);
      const shown = new Set(rows.map((row) => row.id));
      const existing = new Map<string, HTMLTableRowElement>();
      for (const element of body.querySelectorAll<HTMLTableRowElement>('tr[data-id]')) {
        const id = element.dataset.id!;
        if (shown.has(id)) existing.set(id, element);
        else element.remove();
      }
      rows.forEach((row, index) => {
        const current = body.children[index] ?? null;
        const previous = existing.get(row.id);
        if (!previous || current !== previous) {
          body.insertBefore(previous ?? renderRow(row, timesContext), current);
        }
      });
      if (hadFocus && !body.contains(active)) resultList.focus({ preventScroll: true });
    } else {
      body.replaceChildren(...rows.map((row) => renderRow(row, timesContext)));
    }
    scheduleAvailabilityUpdate();
  }

  function saveState(): boolean {
    if (saveTimer !== undefined) {
      clearTimeout(saveTimer);
      saveTimer = undefined;
      window.removeEventListener('pagehide', flushTextEdits);
    }
    return deps.storage.save(state, catalog.activeId);
  }

  function persist(): void {
    const saved = saveState();
    setMessage(saved ? 'Gespeichert' : 'Speichern ist nicht möglich.', !saved);
  }

  function flushTextEdits(): void {
    if (saveTimer !== undefined) persist();
  }

  function editText(id: string, patch: Pick<Partial<UserEdits>, 'notes' | 'timesOverride'>): void {
    if (saveTimer === undefined) {
      // Keep saved snapshots immutable, but reuse this draft for the current input burst.
      state = { ...state, edits: { ...state.edits } };
      window.addEventListener('pagehide', flushTextEdits);
    } else {
      clearTimeout(saveTimer);
    }
    state.edits[id] = { ...(state.edits[id] ?? emptyEdits), ...patch };
    saveTimer = setTimeout(flushTextEdits, 250);
  }

  searchCriteriaToggle.addEventListener('click', () => {
    searchCriteriaExpanded = !searchCriteriaExpanded;
    renderSearchCriteria();
  });
  plzInput.addEventListener('input', () => syncRadiusLookup());
  plzInput.addEventListener('change', () => syncRadiusLookup());
  umkreisSelect.addEventListener('change', () => {
    if (radiusPhase === 'ready') radiusCandidate = umkreisSelect.value || DEFAULT_UMKREIS;
    updateSearchCriteriaSummary();
  });
  radiusRetry.addEventListener('click', () => syncRadiusLookup(true));

  function renderFilterDisclosure(): void {
    filterPanelToggle.setAttribute('aria-expanded', String(filterPanelExpanded));
    filterPanel.hidden = mobileSearch.matches && !filterPanelExpanded;
    if (!mobileSearch.matches && root.ownerDocument.activeElement === filterPanelToggle) filterInput.focus();
    filterPanelToggle.hidden = !mobileSearch.matches;
  }

  filterPanelToggle.addEventListener('click', () => {
    if (filterPanelExpanded && filterPanel.contains(root.ownerDocument.activeElement)) filterPanelToggle.focus();
    filterPanelExpanded = !filterPanelExpanded;
    renderFilterDisclosure();
  });

  function syncFilterLayout(): void {
    // Match visual and keyboard order without moving the focused control out of the DOM.
    if (mobileSearch.matches && filterPanel.contains(root.ownerDocument.activeElement)) filterPanelExpanded = true;
    const statusFirst = textField.previousElementSibling === weekdayField;
    if (statusFirst !== mobileSearch.matches) {
      if (textField.contains(root.ownerDocument.activeElement)) {
        if (mobileSearch.matches) textField.before(statusField, weekdayField);
        else textField.after(statusField, weekdayField);
      } else if (mobileSearch.matches) {
        weekdayField.after(textField);
      } else {
        statusField.before(textField);
      }
    }
    // On mobile the result count already announces zero matches.
    filterStatus.setAttribute('aria-live', mobileSearch.matches ? 'off' : 'polite');
    renderFilterDisclosure();
  }

  syncFilterLayout();
  mobileSearch.addEventListener('change', () => {
    syncFilterLayout();
    renderSearchCriteria();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const plz = plzInput.value.trim();
    syncRadiusLookup();

    if (!validatePlz(plz)) {
      searchCriteriaExpanded = true;
      renderSearchCriteria();
      message.textContent = 'Bitte eine fünfstellige PLZ eingeben.';
      message.classList.add('error');
      return;
    }

    if (radiusPhase === 'pending' && radiusCandidate !== DEFAULT_UMKREIS) {
      radiusStatus.textContent = 'Bitte warten Sie, bis die Umkreise geladen sind.';
      return;
    }
    const radius = currentRadius();
    const activeController = startLoading();
    updateSearchCriteriaSummary();

    let doctors;
    try {
      doctors = await deps.source.search(plz, radius.value, {
        signal: activeController.signal,
        onProgress: (progress) => {
          if (controller === activeController && !activeController.signal.aborted) applyProgress(progress);
        },
      });
      if (controller !== activeController) return;
      activeController.signal.throwIfAborted();
      selectedUmkreis = radius;
    } catch (error) {
      if (controller !== activeController) return;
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
    activeScoreCard = null;
    resetWeekday();
    weekdayReset.textContent = '';
    statusEditedRows.clear();
    persist();
    const desktopFeedback = document.createElement('span');
    desktopFeedback.className = 'desktop-only';
    desktopFeedback.textContent = doctors.length
      ? `${doctors.length} Einträge`
      : 'Keine Einträge gefunden.';
    const mobileFeedback = document.createElement('span');
    mobileFeedback.className = 'mobile-only';
    mobileFeedback.textContent = 'Suche abgeschlossen.';
    message.replaceChildren(desktopFeedback, mobileFeedback);
    searchCriteriaExpanded = false;
    renderSearchCriteria();
    render();
  });

  cancelButton.addEventListener('click', () => {
    controller?.abort();
    cancelButton.disabled = true;
    message.textContent = 'Suche wird abgebrochen …';
    message.classList.remove('error');
  });

  profileNewButton.addEventListener('click', () => {
    closeProfileDeleteForm();
    closeProfileImportPanel();
    profileCreateForm.hidden = false;
    profileNameInput.value = '';
    profileNameInput.focus();
  });

  profileCreateCancel.addEventListener('click', () => {
    profileCreateForm.hidden = true;
  });

  profileDeleteCancel.addEventListener('click', () => {
    closeProfileDeleteForm();
    setMessage('Löschen abgebrochen.');
  });

  profileImportOpenButton.addEventListener('click', () => {
    if (profileImportPanel.hidden) openProfileImportPanel();
    else cancelProfileImport();
  });
  profileImportCloseButton.addEventListener('click', cancelProfileImport);
  profileImportSource.addEventListener('change', renderProfileImportPreview);
  profileImportStatus.addEventListener('change', renderProfileImportPreview);
  profileImportPreviewButton.addEventListener('click', renderProfileImportPreview);
  profileImportList.addEventListener('change', updateProfileImportAction);
  profileImportConfirm.addEventListener('click', confirmProfileImport);
  profileImportCancel.addEventListener('click', cancelProfileImport);

  profileCreateForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = profileNameInput.value.trim().replace(/\s+/g, ' ');
    if (!name) {
      setMessage('Bitte einen Profilnamen eingeben.', true);
      return;
    }
    if (
      catalog.profiles.some(
        (profile) => profile.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      setMessage('Ein Profil mit diesem Namen existiert bereits.', true);
      return;
    }

    if (saveTimer !== undefined && !saveState()) {
      setMessage('Speichern ist nicht möglich.', true);
      return;
    }
    const next = deps.storage.createProfile(name);
    if (!next) {
      setMessage('Profil konnte nicht angelegt werden.', true);
      return;
    }
    activateProfile(next, `Profil „${name}“ angelegt.`);
  });

  profileDisclosure.addEventListener('click', () => {
    const expanded = profileDisclosure.getAttribute('aria-expanded') === 'true';
    profileDisclosure.setAttribute('aria-expanded', String(!expanded));
  });

  profileSelect.addEventListener('change', () => {
    const id = profileSelect.value;
    if (id === catalog.activeId) return;
    if (!saveState()) {
      renderProfiles(catalog);
      setMessage('Speichern ist nicht möglich.', true);
      return;
    }

    const next = deps.storage.selectProfile(id);
    if (!next) {
      renderProfiles(catalog);
      setMessage('Profil konnte nicht gewechselt werden.', true);
      return;
    }
    const name = catalog.profiles.find((profile) => profile.id === id)?.name ?? 'Profil';
    activateProfile(next, `Profil „${name}“ geladen.`);
  });

  profileDeleteButton.addEventListener('click', () => {
    const name = activeProfile(catalog)?.name ?? 'Profil';
    profileCreateForm.hidden = true;
    closeProfileImportPanel();
    profileDeleteForm.hidden = false;
    profileDeleteNameInput.value = '';
    profileDeleteNameInput.placeholder = name;
    profileDeleteNameInput.focus();
    setMessage(`Profil „${name}“ löschen? Gib den Namen zur Bestätigung ein.`);
  });

  profileDeleteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = activeProfile(catalog)?.name ?? 'Profil';
    const typed = profileDeleteNameInput.value.trim().replace(/\s+/g, ' ');
    if (!typed) {
      setMessage('Bitte einen Profilnamen eingeben.', true);
      profileDeleteNameInput.focus();
      return;
    }
    if (typed !== name) {
      setMessage('Der Profilname stimmt nicht überein.', true);
      profileDeleteNameInput.focus();
      return;
    }

    closeProfileDeleteForm();
    if (saveTimer !== undefined && !saveState()) {
      setMessage('Speichern ist nicht möglich.', true);
      return;
    }
    const next = deps.storage.deleteActiveProfile();
    if (!next) {
      setMessage('Profil konnte nicht gelöscht werden.', true);
      return;
    }
    activateProfile(next, `Profil „${name}“ in den Papierkorb verschoben.`);
  });

  filterInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitFilter(true);
    }
  });
  const commitChangedFilter = () => commitFilter();
  filterInput.addEventListener('change', commitChangedFilter);
  filterInput.addEventListener('blur', commitChangedFilter);
  filterInput.addEventListener('search', commitChangedFilter);
  clearTextButton.addEventListener('click', () => {
    if (!appliedText) return;
    resetTextFilter();
    applyManualFilters();
  });
  clearAllButton.addEventListener('click', clearAllFilters);
  clearTodayButton.addEventListener('click', () => {
    if (activeScoreCard !== 'remaining') return;
    scoreControls.find(({ key }) => key === 'remaining')!.button.focus({ preventScroll: true });
    toggleScoreCard('remaining');
  });

  weekdaySelect.addEventListener('change', () => {
    if (weekdaySelect.disabled) {
      weekdaySelect.value = '';
      return;
    }
    if (weekdaySelect.value === (weekday ?? '')) return;
    if (weekdaySelect.value) {
      weekday = weekdaySelect.value as Weekday;
      expandedTimes.clear();
      sortMode = 'timeAsc';
    } else {
      resetWeekday();
    }
    weekdayReset.textContent = '';
    applyManualFilters();
  });

  clearWeekdayButton.addEventListener('click', () => {
    if (weekday === null) return;
    resetWeekday();
    weekdayReset.textContent = '';
    applyManualFilters();
  });

  for (const button of statusFilterButtons) {
    button.addEventListener('click', () => {
      toggleStatusFilter(button.dataset.outcome as Outcome);
    });
  }

  for (const { key, button } of scoreControls) {
    button.addEventListener('click', () => toggleScoreCard(key));
  }

  clearStatusButton.addEventListener('click', () => {
    if (!selectedOutcomes.size) return;
    selectedOutcomes.clear();
    weekdayReset.textContent = '';
    applyManualFilters();
  });

  body.addEventListener('click', (event) => {
    const button = event.target;
    if (!(button instanceof HTMLButtonElement) || !button.classList.contains('edit-times')) {
      return;
    }
    const id = button.dataset.id;
    const record = id ? state.doctors[id] : undefined;
    const cell = button.closest('td');
    if (!id || !record || !cell) return;
    if (expandedTimes.has(id)) {
      expandedTimes.delete(id);
    } else {
      expandedTimes.add(id);
    }
    const row = makeRow(record, state.edits[id] ?? emptyEdits);
    const hadFocus = document.activeElement === button;
    if (row.zeiten !== renderedTimes.get(cell)) {
      // Edited hours can change row visibility or sort position.
      render();
      if (hadFocus) {
        Array.from(body.rows).find((item) => item.dataset.id === id)
          ?.querySelector<HTMLButtonElement>('.edit-times')?.focus();
      }
      return;
    }
    const replacement = timesCell(row, { filter, weekday, expanded: expandedTimes, now: currentAvailabilityTime() });
    cell.replaceWith(replacement);
    if (hadFocus) replacement.querySelector<HTMLButtonElement>('.edit-times')?.focus();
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
      editText(id, { notes: editable.value });
    } else if (editable.classList.contains('times')) {
      editText(id, { timesOverride: normalizeTimes(editable.value) });
      const record = state.doctors[id];
      if (record) {
        const updated = makeRow(record, state.edits[id] ?? emptyEdits);
        renderedRows = renderedRows.map((row) => row.id === id ? updated : row);
      }
      const cell = editable.closest('td');
      if (cell) updateAvailability.get(cell)?.(currentAvailabilityTime());
      reorderCurrentRows();
      refreshTodayAvailability();
    }
  });

  body.addEventListener('focusout', (event) => {
    flushTextEdits();
    if (event.target instanceof HTMLTextAreaElement && event.target.matches('.times') && activeScoreCard === 'remaining') {
      queueMicrotask(() => { if (root.contains(body)) refreshTodayAvailability(); });
    }
  });

  body.addEventListener('change', (event) => {
    const control = event.target;
    if (control instanceof HTMLInputElement && control.classList.contains('waitlist-call')) {
      const id = control.closest('tr')?.dataset.id;
      if (id && activePlz) {
        state = updateEdits(state, id, { waitlistCall: control.checked });
        persist();
      }
      return;
    }
    if (!(control instanceof HTMLSelectElement) || !control.classList.contains('status')) {
      return;
    }

    const id = control.closest('tr')?.dataset.id;
    if (!id || !activePlz) {
      return;
    }

    const outcome = isOutcome(control.value) ? control.value : 'none';
    const hadFocus = document.activeElement === control;
    if (selectedOutcomes.size > 0 || filter) statusEditedRows.add(id);
    state = updateEdits(state, id, { outcome });
    persist();
    render();
    if (hadFocus) {
      const row = Array.from(body.querySelectorAll('tr')).find((item) => item.dataset.id === id);
      (row?.querySelector<HTMLSelectElement>('.status') ?? statusFilterButtons.find((button) =>
        selectedOutcomes.has(button.dataset.outcome as Outcome)))?.focus();
    }
  });

  let resizingColumn: { key: ColumnKey; startX: number; startWidth: number } | null = null;

  root.addEventListener('pointerdown', (event) => {
    const pointer = event as PointerEvent;
    const target = pointer.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('column-resize')) return;
    const key = target.dataset.column as ColumnKey | undefined;
    if (!key) return;
    resizingColumn = { key, startX: pointer.clientX, startWidth: columnWidths[key] };
    target.setPointerCapture(pointer.pointerId);
    pointer.preventDefault();
  });

  root.addEventListener('pointermove', (event) => {
    if (!resizingColumn) return;
    const pointer = event as PointerEvent;
    setColumnWidth(
      resizingColumn.key,
      resizingColumn.startWidth + pointer.clientX - resizingColumn.startX,
    );
  });

  root.addEventListener('pointerup', () => {
    resizingColumn = null;
  });

  root.addEventListener('pointercancel', () => {
    resizingColumn = null;
  });

  root.addEventListener('keydown', (event) => {
    const keyboard = event as KeyboardEvent;
    const target = keyboard.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('column-resize')) return;
    const key = target.dataset.column as ColumnKey | undefined;
    if (!key) return;

    const step = keyboard.shiftKey ? 48 : 16;
    if (keyboard.key === 'ArrowRight') {
      setColumnWidth(key, columnWidths[key] + step);
    } else if (keyboard.key === 'ArrowLeft') {
      setColumnWidth(key, columnWidths[key] - step);
    } else if (keyboard.key === 'Home') {
      setColumnWidth(key, defaultColumnWidths[key]);
    } else {
      return;
    }
    keyboard.preventDefault();
  });

  compactSort.addEventListener('change', () => {
    sortMode = compactSort.value as SortMode;
    render();
  });

  statusSortButton.addEventListener('click', () => {
    sortMode = sortMode === 'doneFirst' ? 'doneLast' : 'doneFirst';
    render();
  });

  timesSortButton.addEventListener('click', () => {
    sortMode = sortMode === 'timeAsc' ? 'timeDesc' : 'timeAsc';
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

      state = batchDoctorUpdates(state, (batch) => {
        for (const row of rows) {
          if (!row.name) continue;
          const record = doctorFromCsv(row);
          const edits: UserEdits = {
            notes: row.notes,
            outcome: row.status,
            done: row.done,
            waitlistCall: row.waitlistCall,
            timesOverride: normalizeTimes(row.times),
          };
          if (batch.hasDoctor(record.id)) {
            batch.update(record.id, edits);
          } else {
            const targetPlz = activePlz ?? plzFromAddress(row.address);
            if (!targetPlz) continue;
            batch.append(targetPlz, record, edits);
            activePlz ??= targetPlz;
          }
          imported += 1;
        }
      });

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
    download(`psychotherapeuten-${activePlz ?? 'plz'}.csv`, csv(allRows()), 'text/csv;charset=utf-8');
  });

  setSearchPlzDefault();
  syncRadiusLookup();
  renderSearchCriteria();
  renderProfiles(catalog);
  render();
}
