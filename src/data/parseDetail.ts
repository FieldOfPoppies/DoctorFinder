import { parseHTML } from 'linkedom';
import type { DoctorId, DoctorRecord } from '../domain/types';

type Node = {
  textContent?: unknown;
  nextElementSibling?: Node | null;
  parentElement?: Node | null;
  previousElementSibling?: Node | null;
  querySelector(selector: string): Node | null;
  querySelectorAll(selector: string): Node[];
};

function text(node: Node | null | undefined): string {
  return String(node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function valueAfterLabel(document: Node, label: string): Node | null {
  const cells = document.querySelectorAll('td');
  const cell = cells.find((candidate) => text(candidate) === label);
  return cell?.nextElementSibling ?? null;
}

function rowsText(node: Node | null): string[] {
  return (node?.querySelectorAll('tr') ?? []).map(text).filter(Boolean);
}

export function parseDoctorDetail(html: string, id: DoctorId): DoctorRecord | null {
  const { document } = parseHTML(html) as unknown as { document: Node };
  const nameCell = document.querySelector('td.detail-name');

  if (!nameCell) {
    return null;
  }

  const previousRow = nameCell.parentElement?.previousElementSibling;
  const name = [text(previousRow?.querySelector('td')), text(nameCell)]
    .filter(Boolean)
    .join(' ');
  const practiceLines = rowsText(valueAfterLabel(document, 'Praxis:'));
  const phone = practiceLines.find((line) => line.startsWith('Telefon:'))?.slice(8).trim() ?? '';
  const address = practiceLines
    .filter((line) => !line.startsWith('Telefon:') && !line.startsWith('Fax:'))
    .join(', ');
  const specialty = rowsText(valueAfterLabel(document, 'Fachgebiet:')).join(', ');
  const timesCell = valueAfterLabel(document, 'Telefonische Erreichbarkeit (PT):');
  const times = (timesCell?.querySelectorAll('tr') ?? [])
    .map((row) => {
      const day = text(row.querySelector('td.detail-consultation-day'));
      const hours = text(row.querySelector('td.detail-hours-text'));
      return day && hours ? `${day} ${hours}` : '';
    })
    .filter(Boolean)
    .join('; ');

  return { id, name, address, phone, specialty, sourceTimes: times };
}
