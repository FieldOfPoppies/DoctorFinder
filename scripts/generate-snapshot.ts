import { readFileSync, writeFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { doctorId } from '../src/data/doctorId.ts';
import { mergeDoctors } from '../src/data/mergeDoctors.ts';
import { parseDoctorDetail } from '../src/data/parseDetail.ts';
import { paginatorHtml, paginatorState, parseListPage } from '../src/data/parseList.ts';
import type { DoctorRecord, Snapshot } from '../src/domain/types';

const BASE = 'https://frigg.kvs-sachsen.de/arztsuche/';
const OUTPUT = 'src/data/snapshot.json';
const PLZ_FILE = 'fixtures/plz-dresden.txt';
const ROOT = 'search.subject.specialismRoot.psychotherapist';
const PAGE_SIZE = 7;
const DELAY_MS = 250;

type Fields = Record<string, string>;

let cookie = '';

function attr(node: Element | null, name: string): string {
  return node?.getAttribute(name) ?? '';
}

function formFields(html: string, formId: string): Fields {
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

function viewState(html: string): string {
  const match = html.match(/ViewState[^>]*><!\[CDATA\[([^\]]+)|name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/);
  return match?.[1] ?? match?.[2] ?? '';
}

function actionUrl(html: string, formId: string): string {
  const { document } = parseHTML(html);
  const action = attr(document.querySelector(`form[id="${formId}"]`), 'action');
  return new URL(action.replace(/;jsessionid=[^?]*/, '') || BASE, BASE).toString();
}

function delay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}

async function request(url: string, fields?: Fields): Promise<string> {
  const isPost = fields !== undefined;
  const response = await fetch(url, {
    method: isPost ? 'POST' : 'GET',
    headers: {
      Accept: '*/*',
      'User-Agent': 'curl/8.0',
      ...(isPost ? { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: isPost ? new URLSearchParams(fields).toString() : undefined,
    redirect: 'manual',
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0]!;
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    if (!location) throw new Error(`Redirect without location from ${url}`);
    const next = new URL(location, url).toString().replace(/^http:/, 'https:');
    await delay();
    return request(next);
  }
  if (!response.ok) throw new Error(`KVS request failed: ${response.status} ${url}`);
  return response.text();
}

function searchFields(html: string, plz: string, withPt: boolean): Fields {
  const fields: Fields = {
    ...formFields(html, 'searchForm'),
    'searchForm:plz_input': plz,
    'searchForm:distance_input': '-SAXONY-',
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

function paginationFields(html: string, first: number, state: string): Fields {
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

function paginatedPage(xml: string): { html: string; state: string } {
  return { html: paginatorHtml(xml), state: paginatorState(xml) };
}

async function fetchDetails(
  url: string,
  formHtml: string,
  state: string,
  rows: ReturnType<typeof parseListPage>['rows'],
): Promise<DoctorRecord[]> {
  const base = { ...formFields(formHtml, 'listForm'), 'javax.faces.ViewState': state };
  const doctors: DoctorRecord[] = [];
  for (const row of rows) {
    const detailHtml = await request(url, { ...base, [row.detailButton]: '' });
    const parsed = parseDoctorDetail(detailHtml, 'pending');
    if (parsed) doctors.push({ ...parsed, id: doctorId(parsed) });
    await delay();
  }
  return doctors;
}

async function search(plz: string, withPt: boolean): Promise<DoctorRecord[]> {
  const initial = await request(BASE);
  await delay();
  const listHtml = await request(actionUrl(initial, 'searchForm'), searchFields(initial, plz, withPt));
  await delay();
  const listUrl = actionUrl(listHtml, 'listForm');
  const first = parseListPage(listHtml);
  let state = viewState(listHtml);
  const doctors = await fetchDetails(listUrl, listHtml, state, first.rows);
  for (let offset = PAGE_SIZE; offset < first.rowCount; offset += PAGE_SIZE) {
    const xml = await request(listUrl, paginationFields(listHtml, offset, state));
    const page = paginatedPage(xml);
    state = page.state || state;
    doctors.push(...(await fetchDetails(listUrl, listHtml, state, parseListPage(page.html).rows)));
    await delay();
  }
  if (process.env.DEBUG) {
    console.error(`PLZ ${plz} pt=${withPt}: ${first.rowCount} results, ${doctors.length} details`);
  }
  return doctors;
}

async function main(): Promise<void> {
  const allPlzs = readFileSync(PLZ_FILE, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const plzs = process.env.PLZ_ONLY ? allPlzs.filter((plz) => plz === process.env.PLZ_ONLY) : allPlzs;
  const doctors: DoctorRecord[][] = [];
  for (const plz of plzs) {
    doctors.push(await search(plz, false));
    doctors.push(await search(plz, true));
  }
  const snapshot: Snapshot = {
    generatedAt: new Date().toISOString().slice(0, 10),
    source: `${BASE} (PLZ-Liste: ${PLZ_FILE}, Psychotherapeut, plain + PT)`,
    doctors: mergeDoctors(...doctors),
  };
  writeFileSync(OUTPUT, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`Wrote ${snapshot.doctors.length} doctors for ${plzs.length} PLZs to ${OUTPUT}`);
}

void main();
