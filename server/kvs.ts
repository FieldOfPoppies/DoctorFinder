import { parseHTML } from 'linkedom';
import { doctorId } from '../src/data/doctorId.ts';
import { mergeDoctors } from '../src/data/mergeDoctors.ts';
import { parseDoctorDetail } from '../src/data/parseDetail.ts';
import { paginatorHtml, paginatorState, parseListPage } from '../src/data/parseList.ts';
import type { SearchProgress, SearchVariant } from '../src/domain/searchProgress.ts';
import type { DoctorRecord } from '../src/domain/types';
import { DEFAULT_UMKREIS, type Umkreis } from '../src/domain/umkreis.ts';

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
  withPt: boolean,
  umkreis: Umkreis = DEFAULT_UMKREIS,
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
    'searchForm:consultationType_input': withPt ? '1' : '-UNSELECTED-',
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

export function enableUmkreisFields(html: string, plz: string, withPt: boolean): Fields {
  const fields = searchFields(html, plz, withPt, DEFAULT_UMKREIS);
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
  private readonly onProgress?: Progress;
  private readonly signal?: AbortSignal;

  constructor(onProgress?: Progress, signal?: AbortSignal) {
    this.onProgress = onProgress;
    this.signal = signal;
  }

  async request(url: string, fields?: Fields, extraHeaders: Record<string, string> = {}): Promise<string> {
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
      signal: this.signal,
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]!;
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error(`Redirect ohne Ziel von ${url}`);
      await delay(this.signal);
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
    variant: SearchVariant,
  ): Promise<DoctorRecord[]> {
    const base = { ...formFields(formHtml, 'listForm'), 'javax.faces.ViewState': state };
    const doctors: DoctorRecord[] = [];
    for (const [index, row] of rows.entries()) {
      const detailHtml = await this.request(url, { ...base, [row.detailButton]: '' });
      const parsed = parseDoctorDetail(detailHtml, 'pending');
      if (parsed) doctors.push({ ...parsed, id: doctorId(parsed) });
      this.onProgress?.({ phase: 'details', variant, current: index + 1, total: rows.length });
      await delay(this.signal);
    }
    return doctors;
  }

  async search(
    plz: string,
    withPt: boolean,
    umkreis: Umkreis,
    variant: SearchVariant,
  ): Promise<DoctorRecord[]> {
    this.onProgress?.({ phase: 'connect', variant });
    const initial = await this.request(BASE);
    await delay(this.signal);
    const fields = searchFields(initial, plz, withPt, umkreis);
    if (umkreis !== DEFAULT_UMKREIS) {
      const xml = await this.request(
        actionUrl(initial, 'searchForm'),
        enableUmkreisFields(initial, plz, withPt),
        { 'Faces-Request': 'partial/ajax', 'X-Requested-With': 'XMLHttpRequest' },
      );
      const enabledState = ajaxViewState(xml);
      if (!enabledState) throw new Error('KVS-Umkreis konnte nicht aktiviert werden.');
      fields['javax.faces.ViewState'] = enabledState;
      await delay(this.signal);
    }
    const listHtml = await this.request(actionUrl(initial, 'searchForm'), fields);
    await delay(this.signal);
    const listUrl = actionUrl(listHtml, 'listForm');
    const first = parseListPage(listHtml);
    const pages = Math.max(1, Math.ceil(first.rowCount / PAGE_SIZE));
    this.onProgress?.({ phase: 'list', variant, current: 1, total: pages });
    let state = viewState(listHtml);
    const doctors = await this.fetchDetails(listUrl, listHtml, state, first.rows, variant);
    for (let pageNumber = 2; pageNumber <= pages; pageNumber += 1) {
      const xml = await this.request(
        listUrl,
        paginationFields(listHtml, (pageNumber - 1) * PAGE_SIZE, state),
      );
      const page = { html: paginatorHtml(xml), state: paginatorState(xml) };
      state = page.state || state;
      this.onProgress?.({ phase: 'list', variant, current: pageNumber, total: pages });
      doctors.push(
        ...(await this.fetchDetails(listUrl, listHtml, state, parseListPage(page.html).rows, variant)),
      );
      await delay(this.signal);
    }
    if (process.env.DEBUG) {
      console.error(`PLZ ${plz} pt=${withPt}: ${first.rowCount} results, ${doctors.length} details`);
    }
    return doctors;
  }
}

export async function fetchDoctors(
  plz: string,
  umkreis: Umkreis = DEFAULT_UMKREIS,
  onProgress?: Progress,
  signal?: AbortSignal,
): Promise<DoctorRecord[]> {
  const plain = await new KvsSession(onProgress, signal).search(plz, false, umkreis, 'plain');
  const filtered = await new KvsSession(onProgress, signal).search(plz, true, umkreis, 'pt');
  onProgress?.({ phase: 'merge' });
  return mergeDoctors(plain, filtered);
}
