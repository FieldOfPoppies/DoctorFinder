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

export interface ZeitRange extends ZeitEntry {
  offset: number;
  length: number;
}

interface ParsedTimeRange {
  index: number;
  length: number;
  start: number;
  end: number;
}

const DAY_ALIASES: Record<string, Weekday> = {
  montag: 'Montag',
  mo: 'Montag',
  dienstag: 'Dienstag',
  die: 'Dienstag',
  di: 'Dienstag',
  mittwoch: 'Mittwoch',
  mi: 'Mittwoch',
  donnerstag: 'Donnerstag',
  do: 'Donnerstag',
  freitag: 'Freitag',
  fr: 'Freitag',
  samstag: 'Samstag',
  sa: 'Samstag',
  sonntag: 'Sonntag',
  so: 'Sonntag',
};

const DAY_PATTERN =
  /\b(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|die|di|mi|do|fr|sa|so)\b\.?/gi;

const TIME_RANGE_PATTERN = /(\d{1,4}(?::\d{1,2})?)\s*(?:uhr\s*)?(?:[-–—]|\bbis\b)\s*(\d{1,4}(?::\d{1,2})?)/gi;

function normalize(value: string): string {
  return value
    .toLocaleLowerCase('de-DE')
    .replace(/[–—]/g, '-')
    .replace(/uhr/g, '')
    .replace(/\bbis\b/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseClock(token: string): number | null {
  const parts = token.split(':');
  let hour: number;
  let minute: number;

  if (parts.length === 2) {
    hour = Number(parts[0]);
    minute = Number(parts[1]);
  } else if (token.length <= 2) {
    hour = Number(token);
    minute = 0;
  } else if (token.length === 3) {
    hour = Number(token[0]);
    minute = Number(token.slice(1));
  } else if (token.length === 4) {
    hour = Number(token.slice(0, 2));
    minute = Number(token.slice(2));
  } else {
    return null;
  }

  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

function timeRanges(value: string): ParsedTimeRange[] {
  const ranges: ParsedTimeRange[] = [];

  for (const match of value.matchAll(TIME_RANGE_PATTERN)) {
    const start = parseClock(match[1]!);
    const end = parseClock(match[2]!);
    if (start === null || end === null || end <= start) continue;
    ranges.push({ index: match.index ?? 0, length: match[0].length, start, end });
  }

  return ranges;
}

function expandRange(from: Weekday, to: Weekday): Weekday[] {
  const fromIndex = WEEKDAYS.indexOf(from);
  const toIndex = WEEKDAYS.indexOf(to);
  const expanded: Weekday[] = [];
  let index = fromIndex;

  for (let count = 0; count < WEEKDAYS.length; count += 1) {
    expanded.push(WEEKDAYS[index]!);
    if (index === toIndex) break;
    index = (index + 1) % WEEKDAYS.length;
  }

  return expanded;
}

function parseWeekdayExpression(value: string): Weekday[] | null {
  const normalized = normalize(value);
  const matches = Array.from(normalized.matchAll(DAY_PATTERN));
  if (matches.length === 0) return null;

  const tokens = matches.map((match) => ({
    day: DAY_ALIASES[match[1]!.toLocaleLowerCase('de-DE')]!,
    index: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
  const days: Weekday[] = [tokens[0]!.day];

  for (let index = 1; index < tokens.length; index += 1) {
    const previous = tokens[index - 1]!;
    const current = tokens[index]!;
    const gap = normalized.slice(previous.end, current.index ?? 0);
    days.push(...(gap.includes('-') ? expandRange(previous.day, current.day) : [current.day]));
  }

  return [...new Set(days)];
}

function parseLine(raw: string): ZeitRange[] {
  const ranges = timeRanges(raw);
  if (ranges.length === 0) return [];

  const entries: ZeitRange[] = [];
  let previousDays: Weekday[] | null = null;

  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index]!;
    const previousRange = index > 0 ? ranges[index - 1]! : null;
    const from = previousRange ? previousRange.index + previousRange.length : 0;
    const prefix = raw.slice(from, range.index);
    const days: Weekday[] | null = parseWeekdayExpression(prefix) ?? previousDays;
    if (!days) continue;

    previousDays = days;
    for (const weekday of days) {
      entries.push({ raw, weekday, start: range.start, end: range.end, offset: range.index, length: range.length });
    }
  }

  return entries;
}

export function splitZeiten(value: string): string[] {
  return value
    .split(/[;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function parseZeiten(value: string): ZeitEntry[] {
  return parseZeitenRanges(value).map(({ raw, weekday, start, end }) => ({ raw, weekday, start, end }));
}

export function parseZeitenRanges(value: string): ZeitRange[] {
  return splitZeiten(value).flatMap((raw) => parseLine(raw));
}

export function hasWeekdayZeit(value: string, weekday: Weekday): boolean {
  return parseZeiten(value).some((entry) => entry.weekday === weekday);
}

export function zeitenSortKey(
  value: string,
  weekday?: Weekday | null,
  entries: readonly ZeitEntry[] = parseZeiten(value),
): number | null {
  let earliest: number | null = null;
  for (const entry of entries) {
    if (weekday && entry.weekday !== weekday) continue;
    if (earliest === null || entry.start < earliest) earliest = entry.start;
  }
  return earliest;
}

export function projectZeiten(
  value: string,
  options: { query?: string; weekday?: Weekday | null; entries?: readonly ZeitEntry[] },
): string[] | null {
  const query = options.query?.toLocaleLowerCase() ?? '';
  const weekday = options.weekday;
  if (!weekday && !query) return null;
  const lines = splitZeiten(value);

  if (weekday) {
    const matchingLines = new Set<string>();
    for (const entry of options.entries ?? parseZeiten(value)) {
      if (entry.weekday === weekday) matchingLines.add(entry.raw);
    }
    const weekdayLines = lines.filter((line) => matchingLines.has(line));
    if (!query) return weekdayLines;
    const matching = weekdayLines.filter((line) => line.toLocaleLowerCase().includes(query));
    return matching.length ? matching : weekdayLines;
  }

  return lines.filter((line) => line.toLocaleLowerCase().includes(query));
}
