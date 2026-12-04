import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const styles = readFileSync('src/ui/styles.css', 'utf8');

describe('score card styles', () => {
  it('aligns the card grid right of left-aligned query content and stacks it on narrow screens', () => {
    expect(styles).toMatch(/\.query-summary\s*\{[^}]*display:\s*flex/);
    expect(styles).toMatch(/\.query-summary\s*\{[^}]*justify-content:\s*space-between/);
    expect(styles).toMatch(/\.query-content\s*\{[^}]*flex:\s*1 1 auto/);
    expect(styles).toMatch(/\.score-cards\s*\{[^}]*display:\s*grid/);
    expect(styles).toMatch(
      /\.score-cards\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/,
    );
    expect(styles).toMatch(/\.score-cards\s*\{[^}]*flex:\s*0 0 auto/);
    expect(styles).toMatch(/\.score-value\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
    expect(styles).toMatch(/@media \(max-width: 700px\)\s*\{[\s\S]*?\.query-summary\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(styles).toMatch(
      /@media \(max-width: 700px\)\s*\{[\s\S]*?\.score-cards\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
    );
  });
});

describe('filter panel styles', () => {
  it('makes the filter panel span the table width', () => {
    expect(styles).toMatch(/\.toolbar-filters\s*\{[^}]*\bwidth:\s*100%/);
  });

  it('emphasizes the Filter legend', () => {
    expect(styles).toMatch(
      /\.toolbar-filters legend\s*\{[^}]*font-size:\s*0\.875rem[^}]*font-weight:\s*700/,
    );
  });

  it('aligns the filter fields in three equal desktop columns and one mobile column', () => {
    expect(styles).toMatch(
      /\.toolbar-filters\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/,
    );
    expect(styles).toMatch(
      /@media \(max-width: 700px\)\s*\{[\s\S]*?\.toolbar-filters\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/,
    );
    expect(styles).toMatch(/\.status-filter\s*\{[^}]*width:\s*100%/);
    expect(styles).toMatch(/\.weekday-filter\s*\{[^}]*width:\s*100%/);
  });

  it('top-aligns the filter field labels', () => {
    expect(styles).toMatch(/\.toolbar-filters\s*\{[^}]*align-items:\s*start/);
  });

  it('widens the page and table to show all columns', () => {
    expect(styles).toMatch(/\.page\s*\{[^}]*max-width:\s*1600px/);
    expect(styles).toMatch(/(^|\n)table\s*\{[^}]*min-width:\s*80rem/m);
  });
});
