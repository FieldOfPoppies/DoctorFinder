import { describe, expect, it } from 'vitest';
import {
  hasWeekdayZeit,
  parseZeiten,
  projectZeiten,
  zeitenSortKey,
} from '../../src/domain/zeiten';

const times = 'Montag 10:00-12:30 Uhr; Dienstag 08:30-12:00 Uhr; Freitag 07:30-08:00 Uhr';

describe('parseZeiten', () => {
  it('parses full weekdays and clock ranges', () => {
    expect(parseZeiten('Montag 10:00-12:30 Uhr; Dienstag 08:30 - 12:00 Uhr')).toEqual([
      { raw: 'Montag 10:00-12:30 Uhr', weekday: 'Montag', start: 600, end: 750 },
      { raw: 'Dienstag 08:30 - 12:00 Uhr', weekday: 'Dienstag', start: 510, end: 720 },
    ]);
  });

  it('ignores formats outside the first-iteration parser', () => {
    expect(parseZeiten('Mo 09:00; Mittwoch 14:00-15:00 Uhr')).toEqual([
      { raw: 'Mittwoch 14:00-15:00 Uhr', weekday: 'Mittwoch', start: 840, end: 900 },
    ]);
  });
});

describe('projectZeiten', () => {
  it('keeps only the selected weekday', () => {
    expect(projectZeiten(times, { weekday: 'Dienstag' })).toEqual([
      'Dienstag 08:30-12:00 Uhr',
    ]);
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
    expect(hasWeekdayZeit('Mo 09:00', 'Montag')).toBe(false);
  });

  it('uses the earliest matching start time', () => {
    expect(zeitenSortKey(times)).toBe(450);
    expect(zeitenSortKey(times, 'Montag')).toBe(600);
    expect(zeitenSortKey(times, 'Samstag')).toBeNull();
  });
});
