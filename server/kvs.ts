import { DOMParser, parseHTML } from 'linkedom';
import { doctorId } from '../src/data/doctorId.ts';
import { mergeDoctors } from '../src/data/mergeDoctors.ts';
import { parseDoctorDetail } from '../src/data/parseDetail.ts';
import { paginatorHtml, paginatorState, parseListPage } from '../src/data/parseList.ts';
import type { SearchProgress } from '../src/domain/searchProgress.ts';
import type { DoctorRecord } from '../src/domain/types';
import { DEFAULT_UMKREIS, isRadiusOptions, type RadiusOption } from '../src/domain/umkreis.ts';

const BASE = 'https://frigg.kvs-sachsen.de/arztsuche/';
const ROOT = 'search.subject.specialismRoot.psychotherapist';
const PAGE_SIZE = 7;
const DELAY_MS = 250;

export type Fields = Record<string, string>;

export function attr(node: Element | null, name: string): string {
  return node?.getAttribute(name) ?? '';
}

export function formFields(html: string, formId: string): Fields {
  const { document } = parseHTML(html);
  const form = document.querySelector(`form[id="${formId}"]`);
  if (!form) return {};
  const fields: Fields = {};
  for (const input of Array.from(form.querySelectorAll('input[name]'))) {
    const name = attr(input, 'name');
    const type = attr(input, 'type').toLowerCase();
    if (type === 'checkbox' && !input.hasAttribute('checked')) continue;
    if (type === 'radio' && !input.hasAttribute('checked')) continue;
    fields[name] = type === 'checkbox' ? 'on' : attr(input, 'value');
  }
  for (const select of Array.from(form.querySelectorAll('select[name]'))) {
    const selected = select.querySelector('option[selected]') ?? select.querySelector('option');
    if (selected) fields[attr(select, 'name')] = attr(selected, 'value');
  }
  return fields;
}

export function viewState(html: string): string {
  const match = html.match(/ViewState[^>]*><!\[CDATA\[([^\]]+)|name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/);
  return match?.[1] ?? match?.[2] ?? '';
}

export function ajaxViewState(xml: string): string {
  const match = xml.match(/javax\.faces\.ViewState[^>]*><!\[CDATA\[([^\]]+)\]\]>/);
  return match?.[1] ?? '';
}

const RADIUS_ERROR = 'Umkreise konnten nicht von der KVS geladen werden.';

export class UnsupportedRadiusError extends Error {
  constructor() {
    super('Dieser Umkreis ist für die eingegebene PLZ nicht verfügbar.');
  }
}

export function parseRadiusUpdate(xml: string): { viewState: string; options: RadiusOption[] } {
  const documentXml = new DOMParser().parseFromString(xml, 'text/xml');
  const root = documentXml.documentElement;
  if (root?.tagName !== 'partial-response' || !/<\/partial-response>\s*$/.test(xml) || root.querySelector('error, redirect')) {
    throw new Error(RADIUS_ERROR);
  }
  const updates = Array.from(root.querySelectorAll('changes > update'));
  const fragment = updates.find((update) => update.id === 'searchForm:distance')?.textContent;
  const state = updates.find((update) => /(?:^|:)javax\.faces\.ViewState(?::\d+)?$/.test(update.id))?.textContent;
  if (!fragment || !state?.trim()) throw new Error(RADIUS_ERROR);
  const { document } = parseHTML(fragment);
  const select = document.querySelector('select[id="searchForm:distance_input"][name="searchForm:distance_input"]');
  if (!select || !/<\/select\s*>/i.test(fragment)) throw new Error(RADIUS_ERROR);
  const options = select.hasAttribute('disabled') ? [] : Array.from(select.querySelectorAll('option'))
    .filter((option) => !option.hasAttribute('disabled') && !option.closest('optgroup[disabled]'))
    .map((option) => ({ value: attr(option, 'value'), label: option.getAttribute('label') ?? option.textContent.trim() }));
  if (!isRadiusOptions(options)) throw new Error(RADIUS_ERROR);
  return { viewState: state, options };
}

export function parseKvsError(html: string): string | null {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/Zu viele Suchergebnisse gefunden/i.test(text) || !/mehr als 100 Treffer/i.test(text)) {
    return null;
  }
  return 'Zu viele Suchergebnisse gefunden: Ihre Suchanfrage lieferte mehr als 100 Treffer. Bitte schränken Sie die Suchkriterien stärker ein.';
}

export function actionUrl(html: string, formId: string): string {
  const { document } = parseHTML(html);
  const action = attr(document.querySelector(`form[id="${formId}"]`), 'action');
  return new URL(action.replace(/;jsessionid=[^?]*/, '') || BASE, BASE).toString();
}

type Progress = (progress: SearchProgress) => void;

function abortError(): DOMException {
  return new DOMException('Abgebrochen', 'AbortError');
}

function delay(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, DELAY_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function searchFields(
  html: string,
  plz: string,
  umkreis: string = DEFAULT_UMKREIS,
): Fields {
  const fields: Fields = {
    ...formFields(html, 'searchForm'),
    'searchForm:plz_input': plz,
    'searchForm:distance_input': umkreis,
    'searchForm:specialismRoot': ROOT,
    'searchForm:specialismRoot_clone': ROOT,
    'searchForm:specialismDetail:hiddenInput': 'beliebig',
    'searchForm:specialismDetail:selectTree_selection': '0',
    'searchForm:specialismDetail:selectTree_scrollState': '0,0',
    'searchForm:additionalName_input': '-UNSELECTED-',
    'searchForm:permittedService:hiddenInput': 'beliebig',
    'searchForm:permittedService:selectTree_selection': '0',
    'searchForm:permittedService:selectTree_scrollState': '0,0',
    'searchForm:displayEmpowered': 'no',
    'searchForm:displayEmpowered_clone': 'no',
    'searchForm:consultationType_input': '-UNSELECTED-',
    'searchForm:accessibility_input': '-UNSELECTED-',
    'searchForm:foreignLanguage_input': '-UNSELECTED-',
    'searchForm:searchButton': '',
    'javax.faces.ViewState': viewState(html),
  };
  for (const key of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'morning', 'afternoon']) {
    fields[`searchForm:${key}:select-${key}_input`] = 'on';
  }
  fields['searchForm:select-all_input'] = 'on';
  return fields;
}

export function enableUmkreisFields(html: string, plz: string): Fields {
  const fields = searchFields(html, plz, DEFAULT_UMKREIS);
  delete fields['searchForm:searchButton'];
  return {
    ...fields,
    'javax.faces.partial.ajax': 'true',
    'javax.faces.source': 'searchForm:plz',
    'javax.faces.partial.execute': 'searchForm:plz',
    'javax.faces.partial.render': 'searchForm:distance searchForm:distance_hint',
    'javax.faces.behavior.event': 'itemSelect',
    'javax.faces.partial.event': 'itemSelect',
    'searchForm:plz_itemSelect': plz,
  };
}

export function paginationFields(html: string, first: number, state: string): Fields {
  return {
    'javax.faces.partial.ajax': 'true',
    'javax.faces.source': 'listForm:tabs:table',
    'javax.faces.partial.execute': 'listForm:tabs:table',
    'javax.faces.partial.render': 'listForm:tabs:table',
    'listForm:tabs:table': 'listForm:tabs:table',
    'listForm:tabs:table_pagination': 'true',
    'listForm:tabs:table_first': String(first),
    'listForm:tabs:table_rows': String(PAGE_SIZE),
    'listForm:tabs:table_skipChildren': 'true',
    'listForm:tabs:table_encodeFeature': 'true',
    'listForm:tabs:table_fullUpdate': 'true',
    listForm: 'listForm',
    'listForm:tabs_activeIndex': formFields(html, 'listForm')['listForm:tabs_activeIndex'] ?? '0',
    'javax.faces.ViewState': state,
  };
}

class KvsSession {
  private cookie = '';
  private hasRequested = false;
  private readonly onProgress?: Progress;
  private readonly signal?: AbortSignal;

  constructor(onProgress?: Progress, signal?: AbortSignal) {
    this.onProgress = onProgress;
    this.signal = signal;
  }

  async request(url: string, fields?: Fields, extraHeaders: Record<string, string> = {}): Promise<string> {
    this.signal?.throwIfAborted();
    if (this.hasRequested) await delay(this.signal);
    this.hasRequested = true;
    const isPost = fields !== undefined;
    const response = await fetch(url, {
      method: isPost ? 'POST' : 'GET',
      headers: {
        Accept: '*/*',
        'User-Agent': 'curl/8.0',
        ...(isPost ? { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' } : {}),
        ...(this.cookie ? { Cookie: this.cookie } : {}),
        ...extraHeaders,
      },
      body: isPost ? new URLSearchParams(fields).toString() : undefined,
      redirect: 'manual',
      signal: this.signal ? AbortSignal.any([this.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]!;
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error(`Redirect ohne Ziel von ${url}`);
      return this.request(new URL(location, url).toString().replace(/^http:/, 'https:'));
    }
    if (!response.ok) throw new Error(`KVS-Anfrage fehlgeschlagen: ${response.status} ${url}`);
    return response.text();
  }

  async fetchDetails(
    url: string,
    formHtml: string,
    state: string,
    rows: ReturnType<typeof parseListPage>['rows'],
    pages?: number,
  ): Promise<DoctorRecord[]> {
    const base = { ...formFields(formHtml, 'listForm'), 'javax.faces.ViewState': state };
    const doctors: DoctorRecord[] = [];
    for (const [index, row] of rows.entries()) {
      const detailHtml = await this.request(url, { ...base, [row.detailButton]: '' });
      const parsed = parseDoctorDetail(detailHtml, 'pending');
      if (parsed) doctors.push({ ...parsed, id: doctorId(parsed) });
      this.onProgress?.({ phase: 'details', current: index + 1, total: rows.length, pages });
    }
    return doctors;
  }

  private async loadRadius(plz: string) {
    try {
      const initial = await this.request(BASE);
      const xml = await this.request(
        actionUrl(initial, 'searchForm'),
        enableUmkreisFields(initial, plz),
        { 'Faces-Request': 'partial/ajax', 'X-Requested-With': 'XMLHttpRequest' },
      );
      return { initial, ...parseRadiusUpdate(xml) };
    } catch (error) {
      if (this.signal?.aborted) throw error;
      throw new Error(RADIUS_ERROR, { cause: error });
    }
  }

  async radii(plz: string): Promise<RadiusOption[]> {
    return (await this.loadRadius(plz)).options;
  }

  async search(plz: string, umkreis: string): Promise<DoctorRecord[]> {
    const radius = umkreis === DEFAULT_UMKREIS ? null : await this.loadRadius(plz);
    if (radius && !radius.options.some((option) => option.value === umkreis)) throw new UnsupportedRadiusError();
    this.onProgress?.({ phase: 'connect' });
    const initial = radius?.initial ?? await this.request(BASE);
    const fields = searchFields(initial, plz, umkreis);
    if (radius) fields['javax.faces.ViewState'] = radius.viewState;
    const listHtml = await this.request(actionUrl(initial, 'searchForm'), fields);
    const listError = parseKvsError(listHtml);
    if (listError) throw new Error(listError);
    const listUrl = actionUrl(listHtml, 'listForm');
    const first = parseListPage(listHtml);
    const pages = Math.max(1, Math.ceil(first.rowCount / PAGE_SIZE));
    this.onProgress?.({ phase: 'list', current: 1, total: pages });
    let state = viewState(listHtml);
    const doctors = await this.fetchDetails(listUrl, listHtml, state, first.rows, pages);
    for (let pageNumber = 2; pageNumber <= pages; pageNumber += 1) {
      const xml = await this.request(
        listUrl,
        paginationFields(listHtml, (pageNumber - 1) * PAGE_SIZE, state),
      );
      const page = { html: paginatorHtml(xml), state: paginatorState(xml) };
      const pageError = parseKvsError(page.html);
      if (pageError) throw new Error(pageError);
      state = page.state || state;
      this.onProgress?.({ phase: 'list', current: pageNumber, total: pages });
      doctors.push(
        ...(await this.fetchDetails(
          listUrl,
          listHtml,
          state,
          parseListPage(page.html).rows,
          pages,
        )),
      );
    }
    if (process.env.DEBUG) {
      console.error(`PLZ ${plz}: ${first.rowCount} results, ${doctors.length} details`);
    }
    return doctors;
  }
}

export async function fetchDoctors(
  plz: string,
  umkreis: string = DEFAULT_UMKREIS,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<DoctorRecord[]> {
  const doctors = await new KvsSession(onProgress, signal).search(plz, umkreis);
  return mergeDoctors(doctors);
}

export function fetchRadii(plz: string, signal?: AbortSignal): Promise<RadiusOption[]> {
  return new KvsSession(undefined, signal).radii(plz);
}
