import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const styles = readFileSync('src/ui/styles.css', 'utf8');

describe('filter panel styles', () => {
  it('makes the filter panel span the table width', () => {
    expect(styles).toMatch(/\.toolbar-filters\s*\{[^}]*\bwidth:\s*100%/);
  });

  it('emphasizes the Filter legend', () => {
    expect(styles).toMatch(
      /\.toolbar-filters legend\s*\{[^}]*font-size:\s*0\.875rem[^}]*font-weight:\s*700/,
    );
  });

  it('aligns the three filter fields in equal columns', () => {
    expect(styles).toMatch(
      /\.toolbar-filters\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/,
    );
    expect(styles).toMatch(
      /@media \(max-width: 700px\)\s*\{[\s\S]*?\.toolbar-filters\s*\{[^}]*grid-template-columns:\s*1fr/,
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
