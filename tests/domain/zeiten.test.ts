import { describe, expect, it } from 'vitest';
import {
  hasWeekdayZeit,
  parseZeiten,
  projectZeiten,
  zeitenSortKey,
  type Weekday,
} from '../../src/domain/zeiten';

const times = 'Montag 10:00-12:30 Uhr; Dienstag 08:30-12:00 Uhr; Freitag 07:30-08:00 Uhr';

const expanded = (
  weekdays: Weekday[],
  start: number,
  end: number,
  raw: string,
): { raw: string; weekday: Weekday; start: number; end: number }[] =>
  weekdays.map((weekday) => ({ raw, weekday, start, end }));

describe('parseZeiten', () => {
  it('parses full weekdays and clock ranges without Uhr', () => {
    expect(parseZeiten('Montag 08:00 - 15:00; Dienstag 08:30-12:00 Uhr')).toEqual([
      { raw: 'Montag 08:00 - 15:00', weekday: 'Montag', start: 480, end: 900 },
      { raw: 'Dienstag 08:30-12:00 Uhr', weekday: 'Dienstag', start: 510, end: 720 },
    ]);
  });

  it('parses abbreviated weekday lists', () => {
    const line = 'Mo,Die,Mi,Do,Fr 8-9';
    expect(parseZeiten(line)).toEqual(
      expanded(['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'], 480, 540, line),
    );
  });

  it('parses weekday ranges with bis, hyphen and en dash', () => {
    const bisLine = 'Die bis Fr 14-15';
    expect(parseZeiten(bisLine)).toEqual(
      expanded(['Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'], 840, 900, bisLine),
    );

    const dashLine = 'Mo–Do 08:00-09:00';
    expect(parseZeiten(dashLine)).toEqual(
      expanded(['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag'], 480, 540, dashLine),
    );
  });

  it('wraps weekday ranges across the weekend', () => {
    const line = 'Fr-Mo 10-11';
    expect(parseZeiten(line).map((entry) => entry.weekday)).toEqual([
      'Freitag',
      'Samstag',
      'Sonntag',
      'Montag',
    ]);
  });

  it('supports several time groups in one line', () => {
    const line = 'Mo-Fr 8:00-9:00 und Die: 14:00-15:00';
    expect(parseZeiten(line)).toEqual([
      ...expanded(['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'], 480, 540, line),
      { raw: line, weekday: 'Dienstag', start: 840, end: 900 },
    ]);
  });

  it('reuses the weekday group for a second time range', () => {
    const line = 'Mo 8-9 und 14-15';
    expect(parseZeiten(line)).toEqual([
      { raw: line, weekday: 'Montag', start: 480, end: 540 },
      { raw: line, weekday: 'Montag', start: 840, end: 900 },
    ]);
  });

  it('parses compact and short clock formats', () => {
    const cases = [
      ['Mo 8:00-15:00', 480, 900],
      ['Mo 08:00-15:00', 480, 900],
      ['Mo 0800-1500', 480, 900],
      ['Mo 800-1500', 480, 900],
      ['Mo 8-15', 480, 900],
      ['Mo 08-15', 480, 900],
      ['Mo 830-1500', 510, 900],
    ] as const;

    for (const [line, start, end] of cases) {
      expect(parseZeiten(line)).toEqual([{ raw: line, weekday: 'Montag', start, end }]);
    }
  });

  it('accepts case-insensitive abbreviations with trailing dots', () => {
    expect(parseZeiten('MO., DI., MI. 9-10').map((entry) => entry.weekday)).toEqual([
      'Montag',
      'Dienstag',
      'Mittwoch',
    ]);
  });

  it('ignores invalid or weekday-less ranges', () => {
    expect(parseZeiten('Mo 24:00-25:00')).toEqual([]);
    expect(parseZeiten('Mo 14:00-13:00')).toEqual([]);
    expect(parseZeiten('8:00-12:00')).toEqual([]);
  });
});

describe('projectZeiten', () => {
  it('keeps only the selected weekday', () => {
    expect(projectZeiten(times, { weekday: 'Dienstag' })).toEqual([
      'Dienstag 08:30-12:00 Uhr',
    ]);
  });

  it('returns a multi-entry line once for the matching weekday', () => {
    const line = 'Mo-Fr 8:00-9:00 und Die: 14:00-15:00';
    expect(projectZeiten(line, { weekday: 'Dienstag' })).toEqual([line]);
    expect(projectZeiten(line, { weekday: 'Samstag' })).toEqual([]);
  });

  it('keeps only lines matching the text filter', () => {
    expect(projectZeiten(times, { query: 'freitag' })).toEqual(['Freitag 07:30-08:00 Uhr']);
  });

  it('returns no projection when no line matches the text filter', () => {
    expect(projectZeiten(times, { query: 'leipzig' })).toEqual([]);
  });
});

describe('zeiten filters and sort keys', () => {
  it('detects a weekday only when a parseable entry exists', () => {
    expect(hasWeekdayZeit(times, 'Dienstag')).toBe(true);
    expect(hasWeekdayZeit(times, 'Samstag')).toBe(false);
    expect(hasWeekdayZeit('Mo 09:00-10:00', 'Montag')).toBe(true);
    expect(hasWeekdayZeit('Mo-Fr 8-9', 'Mittwoch')).toBe(true);
    expect(hasWeekdayZeit('Fr-Mo 10-11', 'Samstag')).toBe(true);
    expect(hasWeekdayZeit('8:00-12:00', 'Montag')).toBe(false);
  });

  it('uses the earliest matching start time', () => {
    expect(zeitenSortKey(times)).toBe(450);
    expect(zeitenSortKey(times, 'Montag')).toBe(600);
    expect(zeitenSortKey(times, 'Samstag')).toBeNull();
    expect(zeitenSortKey('Mo-Fr 8-9 und Die 14-15')).toBe(480);
    expect(zeitenSortKey('Fr-Mo 10-11', 'Montag')).toBe(600);
    expect(zeitenSortKey('8:00-12:00')).toBeNull();
  });
});
