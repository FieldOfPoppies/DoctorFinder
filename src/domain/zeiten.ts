export type Weekday =
  | 'Montag'
  | 'Dienstag'
  | 'Mittwoch'
  | 'Donnerstag'
  | 'Freitag'
  | 'Samstag'
  | 'Sonntag';

export const WEEKDAYS: readonly Weekday[] = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];

export interface ZeitEntry {
  raw: string;
  weekday: Weekday;
  start: number;
  end: number;
}

const entryPattern =
  /^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*Uhr$/;

function minutes(hour: number, minute: number): number | null {
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

export function splitZeiten(value: string): string[] {
  return value
    .split(/[;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function parseZeiten(value: string): ZeitEntry[] {
  return splitZeiten(value).flatMap((raw) => {
    const match = entryPattern.exec(raw);
    if (!match) return [];
    const start = minutes(Number(match[2]), Number(match[3]));
    const end = minutes(Number(match[4]), Number(match[5]));
    if (start === null || end === null) return [];
    return [{ raw, weekday: match[1] as Weekday, start, end }];
  });
}

export function hasWeekdayZeit(value: string, weekday: Weekday): boolean {
  return parseZeiten(value).some((entry) => entry.weekday === weekday);
}

export function zeitenSortKey(value: string, weekday?: Weekday | null): number | null {
  const entries = weekday
    ? parseZeiten(value).filter((entry) => entry.weekday === weekday)
    : parseZeiten(value);
  if (entries.length === 0) return null;
  return Math.min(...entries.map((entry) => entry.start));
}

export function projectZeiten(
  value: string,
  options: { query?: string; weekday?: Weekday | null },
): string[] | null {
  const query = options.query?.toLocaleLowerCase() ?? '';
  const lines = splitZeiten(value);

  if (!options.weekday && !query) {
    return null;
  }

  if (options.weekday) {
    const weekdayLines = lines.filter(
      (line) => parseZeiten(line)[0]?.weekday === options.weekday,
    );
    if (!query) return weekdayLines;
    const matching = weekdayLines.filter((line) => line.toLocaleLowerCase().includes(query));
    return matching.length ? matching : weekdayLines;
  }

  return lines.filter((line) => line.toLocaleLowerCase().includes(query));
}
