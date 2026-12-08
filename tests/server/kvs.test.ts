import { describe, expect, it, vi } from 'vitest';
import {
  actionUrl,
  ajaxViewState,
  enableUmkreisFields,
  fetchDoctors,
  paginationFields,
  parseKvsError,
  parseRadiusUpdate,
  searchFields,
} from '../../server/kvs.ts';
import { readFileSync } from 'node:fs';

const searchHtml = `<form id="searchForm" action="/arztsuche/pages/search.jsf;jsessionid=abc"><input name="javax.faces.ViewState" value="v1"><input name="searchForm:lastName" value=""></form>`;
const listHtml = readFileSync('fixtures/kvs/list-pilot.html', 'utf8');
const radiusXml = (plz: string) => readFileSync(`fixtures/kvs/radii-${plz}.xml`, 'utf8');

it('reads each postcode’s live selectable values and default in upstream order', () => {
  for (const [plz, values] of [['01187', ['3', '5', '10', '15', '20', '25', '30', '50']],
    ['01917', ['10', '15', '20', '25', '30', '50']]] as const) {
    expect(parseRadiusUpdate(radiusXml(plz))).toEqual({
      viewState: 'fixture-v2',
      options: [{ value: '-SAXONY-', label: '[leer]' }, ...values.map((value) => ({ value, label: `${value} km` }))],
    });
  }
});

it('distinguishes no selectable options from missing or failed updates', () => {
  const xml = radiusXml('01917');
  expect(parseRadiusUpdate(xml.replace('<select ', '<select disabled ')).options).toEqual([]);
  expect(parseRadiusUpdate(xml.replace('value="10"', 'value="10" disabled')).options.map(({ value }) => value)).not.toContain('10');
  expect(() => parseRadiusUpdate(xml.replace('fixture-v2', ''))).toThrow('KVS');
  expect(() => parseRadiusUpdate(xml.replace('id="searchForm:distance"', 'id="other"'))).toThrow('KVS');
  expect(() => parseRadiusUpdate(xml.replace('</changes>', '</changes><error/>'))).toThrow('KVS');
});

it('validates against fresh session options before sending any doctor search', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(searchHtml))
    .mockResolvedValueOnce(new Response(radiusXml('01917')));
  try {
    await expect(fetchDoctors('01917', '3')).rejects.toThrow('nicht verfügbar');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const body = new URLSearchParams(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(body.get('searchForm:plz_itemSelect')).toBe('01917');
    expect(body.has('searchForm:searchButton')).toBe(false);
  } finally {
    fetchMock.mockRestore();
  }
});

it('paces redirects, pagination and detail requests without delaying the result', async () => {
  vi.useFakeTimers({ now: 0 });
  const detail = readFileSync('fixtures/kvs/detail-01067.html', 'utf8');
  const responses = [
    new Response(searchHtml),
    new Response(null, { status: 302, headers: { location: '/arztsuche/pages/list.jsf' } }),
    new Response(listHtml.replace('rowCount: 2', 'rowCount: 9')),
    new Response(detail),
    new Response(detail),
    new Response(`<update id="listForm:tabs:table"><![CDATA[${listHtml}]]></update>`),
    new Response(detail),
    new Response(detail),
  ];
  const times: number[] = [];
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    times.push(Date.now());
    return responses.shift()!;
  });
  try {
    const result = fetchDoctors('01067').then((doctors) => ({ doctors, completed: Date.now() }));
    await vi.runAllTimersAsync();
    const { doctors, completed } = await result;
    expect(doctors).toHaveLength(1);
    expect(times).toEqual([0, 250, 500, 750, 1000, 1250, 1500, 1750]);
    expect(completed).toBe(1750);
  } finally {
    fetchMock.mockRestore();
    vi.useRealTimers();
  }
});

describe('KVS form serialization', () => {
  it('uses the PLZ and Umkreis from the arguments', () => {
    const fields = searchFields(searchHtml, '01187');
    expect(fields['searchForm:plz_input']).toBe('01187');
    expect(fields['searchForm:consultationType_input']).toBe('-UNSELECTED-');
    expect(fields['searchForm:searchButton']).toBe('');
    expect(fields['javax.faces.ViewState']).toBe('v1');
    expect(fields['searchForm:distance_input']).toBe('-SAXONY-');
    expect(searchFields(searchHtml, '01187', '10')['searchForm:distance_input']).toBe('10');
  });

  it('enables the Umkreis dropdown with a PrimeFaces itemSelect request', () => {
    const fields = enableUmkreisFields(searchHtml, '01187');
    expect(fields['javax.faces.partial.ajax']).toBe('true');
    expect(fields['javax.faces.behavior.event']).toBe('itemSelect');
    expect(fields['searchForm:plz_itemSelect']).toBe('01187');
    expect(fields['searchForm:searchButton']).toBeUndefined();
    expect(fields['javax.faces.ViewState']).toBe('v1');
  });

  it('reads the ViewState from a partial response', () => {
    const xml = `<partial-response><update id="j_id1:javax.faces.ViewState:0"><![CDATA[v2]]></update></partial-response>`;
    expect(ajaxViewState(xml)).toBe('v2');
  });

  it('posts to the search URL without jsessionid', () => {
    expect(actionUrl(searchHtml, 'searchForm')).toBe('https://frigg.kvs-sachsen.de/arztsuche/pages/search.jsf');
  });

  it('detects the KVS too-many-results error', () => {
    const errorHtml = `
      <div>Zu viele Suchergebnisse gefunden</div>
      <div>Ihre Suchanfrage lieferte mehr als 100 Treffer.</div>
      <div>Bitte schränken Sie die Suchkriterien stärker ein.</div>
    `;
    expect(parseKvsError(errorHtml)).toBe(
      'Zu viele Suchergebnisse gefunden: Ihre Suchanfrage lieferte mehr als 100 Treffer. Bitte schränken Sie die Suchkriterien stärker ein.',
    );
  });

  it('builds the PrimeFaces pagination request', () => {
    const fields = paginationFields(listHtml, 7, 'v2');
    expect(fields['javax.faces.partial.ajax']).toBe('true');
    expect(fields['listForm:tabs:table_first']).toBe('7');
    expect(fields['listForm:tabs:table_rows']).toBe('7');
    expect(fields['javax.faces.ViewState']).toBe('v2');
  });
});
