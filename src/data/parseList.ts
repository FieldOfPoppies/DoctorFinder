import { parseHTML } from 'linkedom';

export interface ListRow {
  index: number;
  detailButton: string;
  name: string;
  postcode: string;
  location: string;
  specialty: string;
}

export interface ListResult {
  rowCount: number;
  rows: ListRow[];
}

function cell(row: Element, className: string): string {
  const node = row.querySelector(`td.column.${className}`);
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function paginatorHtml(xml: string): string {
  return xml.match(/<update id="listForm:tabs:table"><!\[CDATA\[([\s\S]*?)\]\]><\/update>/)?.[1] ?? xml;
}

export function paginatorState(xml: string): string {
  return xml.match(/ViewState[^>]*><!\[CDATA\[([^\]]+)/)?.[1] ?? '';
}

export function parseListPage(html: string): ListResult {
  const { document } = parseHTML(html);
  const rows = Array.from(document.querySelectorAll('tr[data-ri]')).map((row) => ({
    index: Number(row.getAttribute('data-ri')),
    detailButton: row.querySelector('button')?.getAttribute('name') ?? '',
    name: cell(row, 'name'),
    postcode: cell(row, 'postal'),
    location: cell(row, 'location'),
    specialty: cell(row, 'specialism'),
  }));
  const rowCount = Number(html.match(/rowCount:\s*(\d+)/)?.[1] ?? rows.length);
  return { rowCount, rows };
}
