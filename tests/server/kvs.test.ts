import { describe, expect, it } from 'vitest';
import { actionUrl, ajaxViewState, enableUmkreisFields, paginationFields, searchFields } from '../../server/kvs.ts';
import { readFileSync } from 'node:fs';

const searchHtml = `<form id="searchForm" action="/arztsuche/pages/search.jsf;jsessionid=abc"><input name="javax.faces.ViewState" value="v1"><input name="searchForm:lastName" value=""></form>`;
const listHtml = readFileSync('fixtures/kvs/list-pilot.html', 'utf8');

describe('KVS form serialization', () => {
  it('uses the PLZ and PT filter from the arguments', () => {
    const plain = searchFields(searchHtml, '01187', false);
    const filtered = searchFields(searchHtml, '01187', true);
    expect(plain['searchForm:plz_input']).toBe('01187');
    expect(plain['searchForm:consultationType_input']).toBe('-UNSELECTED-');
    expect(filtered['searchForm:consultationType_input']).toBe('1');
    expect(plain['searchForm:searchButton']).toBe('');
    expect(plain['javax.faces.ViewState']).toBe('v1');
    expect(plain['searchForm:distance_input']).toBe('-SAXONY-');
    expect(searchFields(searchHtml, '01187', false, '10')['searchForm:distance_input']).toBe('10');
  });

  it('enables the Umkreis dropdown with a PrimeFaces itemSelect request', () => {
    const fields = enableUmkreisFields(searchHtml, '01187', false);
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

  it('builds the PrimeFaces pagination request', () => {
    const fields = paginationFields(listHtml, 7, 'v2');
    expect(fields['javax.faces.partial.ajax']).toBe('true');
    expect(fields['listForm:tabs:table_first']).toBe('7');
    expect(fields['listForm:tabs:table_rows']).toBe('7');
    expect(fields['javax.faces.ViewState']).toBe('v2');
  });
});
