import { describe, expect, it, vi } from 'vitest';
import {
  actionUrl,
  ajaxViewState,
  enableUmkreisFields,
  fetchDoctors,
  paginationFields,
  parseKvsError,
  searchFields,
} from '../../server/kvs.ts';
import { readFileSync } from 'node:fs';

const searchHtml = `<form id="searchForm" action="/arztsuche/pages/search.jsf;jsessionid=abc"><input name="javax.faces.ViewState" value="v1"><input name="searchForm:lastName" value=""></form>`;
const listHtml = readFileSync('fixtures/kvs/list-pilot.html', 'utf8');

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
