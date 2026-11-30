import { doneForOutcome, parseOutcome, parseWaitlistCall, type Outcome } from './outcome';

export interface CsvDoctor {
  name: string;
  address: string;
  phone: string;
  specialty: string;
  times: string;
  notes: string;
  status: Outcome;
  done: boolean;
  waitlistCall?: boolean;
}

export const CSV_COLUMNS = [
  'Erledigt',
  'Status',
  'Notizen',
  'Zeiten',
  'Name',
  'Adress',
  'Phone',
  'Fachgebiet',
] as const;

const columns: Record<string, keyof Omit<CsvDoctor, 'done'>> = {
  Status: 'status',
  Notizen: 'notes',
  Zeiten: 'times',
  Name: 'name',
  Adress: 'address',
  Phone: 'phone',
  Fachgebiet: 'specialty',
};

function delimiterFor(text: string): ',' | ';' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const commas = firstLine.split(',').length - 1;
  const semicolons = firstLine.split(';').length - 1;
  return semicolons > commas ? ';' : ',';
}

function splitCsv(text: string, delimiter: ',' | ';'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]!;

    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  if (row.length > 0 || field.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0));
}

export function parseDoctorCsv(text: string): CsvDoctor[] {
  const normalized = text.replace(/^\uFEFF/, '');
  const [header, ...lines] = splitCsv(normalized, delimiterFor(normalized));
  let fields = header?.map((name) => name.trim()) ?? [];
  const addressIndex = fields.indexOf('Adress');
  if (
    !fields.includes('Phone') &&
    addressIndex >= 0 &&
    lines.some((cells) => cells.length === fields.length + 1)
  ) {
    fields = [...fields.slice(0, addressIndex + 1), 'Phone', ...fields.slice(addressIndex + 1)];
  }

  const required = ['Notizen', 'Name', 'Adress', 'Phone'];

  if (!required.every((name) => fields.includes(name))) {
    throw new Error('Ungültige CSV-Datei.');
  }

  const indexes = new Map(
    Object.entries(columns).map(([name, key]) => [key, fields.indexOf(name)]),
  );

  return lines.map((cells) => {
    const value = (key: keyof Omit<CsvDoctor, 'done'>): string => {
      const index = indexes.get(key) ?? -1;
      return index >= 0 ? (cells[index] ?? '') : '';
    };
    const doneIndex = fields.indexOf('Erledigt');
    const statusIndex = fields.indexOf('Status');
    const legacyDone =
      doneIndex >= 0 ? (cells[doneIndex] ?? '').trim().toLocaleLowerCase('de-DE') === 'ja' : false;
    const rawStatus = cells[statusIndex];
    const status = parseOutcome(rawStatus, legacyDone);

    return {
      name: value('name').trim(),
      address: value('address').trim(),
      phone: value('phone').trim(),
      specialty: value('specialty').trim(),
      times: value('times').trim(),
      notes: value('notes').trim(),
      status,
      done: doneForOutcome(status),
      ...(parseWaitlistCall(rawStatus) ? { waitlistCall: true } : {}),
    };
  });
}
