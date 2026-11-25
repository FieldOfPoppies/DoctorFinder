import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { paginatorHtml, paginatorState, parseListPage } from '../../src/data/parseList';

const html = readFileSync('fixtures/kvs/list-pilot.html', 'utf8');

describe('parseListPage', () => {
  it('extracts row indices, detail buttons and paginator count', () => {
    const result = parseListPage(html);
    expect(result.rowCount).toBe(2);
    expect(result.rows).toEqual([
      {
        index: 0,
        detailButton: 'listForm:tabs:table:0:showDetail',
        name: 'Dr. med. Adam, Kristin',
        postcode: '01239',
        location: 'Prohliser Allee 10 Dresden Telefon: 0351 488539970',
        specialty: 'FÄ f. Psychiatrie u. Psychotherapie',
      },
      {
        index: 1,
        detailButton: 'listForm:tabs:table:1:showDetail',
        name: 'Dr. med. Beispiel, Hans',
        postcode: '01307',
        location: 'Fetscherstr. 74 Dresden Telefon: 0351 4587085',
        specialty: 'FÄ f. Psychotherapeut. Medizin',
      },
    ]);
  });

  it('handles an empty result page', () => {
    const empty = html.replace(/<tr data-ri[\s\S]*?<\/tr>/g, '').replace('rowCount: 2', 'rowCount: 0');
    expect(parseListPage(empty)).toEqual({ rowCount: 0, rows: [] });
  });
});

describe('paginator update', () => {
  const xml = `<partial-response><changes><update id="listForm:tabs:table"><![CDATA[<tr data-ri="7"></tr>]]></update><update id="j_id1:javax.faces.ViewState:0"><![CDATA[abc:def]]></update></changes></partial-response>`;

  it('extracts the table fragment and new view state', () => {
    expect(paginatorHtml(xml)).toContain('data-ri="7"');
    expect(paginatorState(xml)).toBe('abc:def');
  });
});
