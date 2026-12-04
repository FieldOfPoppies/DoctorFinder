import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const baseUrl = process.argv[2] ?? 'http://localhost:3000';
const savedNote = `${'Zeile\n'.repeat(10)}${'Lang'.repeat(48)}\n\n`;
const browser = await chromium.launch();

async function assertFits(note, mobileWidth) {
  const sizes = await note.evaluate((el) => ({
    innerHeight: el.clientHeight,
    textHeight: el.scrollHeight,
    innerWidth: el.clientWidth,
    textWidth: el.scrollWidth,
    pageWidth: document.documentElement.scrollWidth,
  }));
  assert.ok(sizes.textHeight <= sizes.innerHeight, `Clipped note: ${JSON.stringify(sizes)}`);
  assert.ok(sizes.textWidth <= sizes.innerWidth, 'Note overflows horizontally');
  if (mobileWidth) assert.equal(sizes.pageWidth, mobileWidth);
  return sizes.innerHeight;
}

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await page.goto(new URL('/?preview=mobile', baseUrl).href);
  const note = page.locator('textarea.notes').first();
  const compactHeight = await assertFits(note, 390);
  await note.press('A');
  assert.equal(await assertFits(note, 390), compactHeight);

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((text) => navigator.clipboard.writeText(text), savedNote);
  await note.press('Control+a');
  await note.press('Control+v');
  await page.waitForFunction((text) => document.querySelector('textarea.notes').value === text, savedNote);
  const expandedHeight = await assertFits(note, 390);
  assert.ok(expandedHeight > compactHeight);

  const editor = await note.elementHandle();
  await note.evaluate((el) => el.setSelectionRange(1, 4, 'backward'));
  for (const width of [320, 700, 701, 1440, 390]) {
    await page.setViewportSize({ width, height: width === 700 ? 390 : 800 });
    const height = await assertFits(note, width <= 700 ? width : undefined);
    if (width === 320) assert.ok(height > expandedHeight);
    if (width === 700) assert.ok(height < expandedHeight);
    assert.deepEqual(await editor.evaluate((el) => [
      el === document.activeElement, el.selectionStart, el.selectionEnd, el.selectionDirection,
    ]), [true, 1, 4, 'backward']);
    assert.equal(await note.evaluate((el) => getComputedStyle(el).fontSize), width <= 700 ? '16px' : '13px');
  }

  await note.blur();
  await page.reload();
  assert.equal(await note.inputValue(), savedNote);

  for (const width of [320, 390, 700]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(await assertFits(note, width) > compactHeight);
    assert.equal(await assertFits(page.locator('textarea.notes').nth(1), width), compactHeight);
  }
  await note.press('Control+a');
  await note.press('Backspace');
  assert.equal(await note.inputValue(), '');
  assert.equal(await assertFits(note, 700), compactHeight);
  assert.ok(await note.evaluate((el) => el === document.activeElement));
  console.log(`Preview: paste, shrink, reload, and focused resize at 320–1440 CSS px (Chromium ${browser.version()}).`);

  const normal = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await normal.goto(new URL('/', baseUrl).href);
  await normal.locator('.profile-disclosure').click();
  const csvNote = savedNote.trimEnd();
  await normal.locator('input.import-csv').setInputFiles({
    name: 'notes.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`Erledigt,Status,Notizen,Zeiten,Name,Adress,Phone,Fachgebiet\n,,"${csvNote}",,Testpraxis,Teststraße 1 01067 Dresden,035100000,Psychotherapie\n`),
  });
  const importedNote = normal.getByRole('textbox', { name: 'Notizen: Testpraxis' });
  assert.equal(await importedNote.inputValue(), csvNote);
  await assertFits(importedNote, 390);
  await normal.locator('.profile-new').click();
  await normal.getByLabel('Neuer Profilname').fill('Zweites Profil');
  await normal.getByRole('button', { name: 'Anlegen' }).click();
  assert.equal(await importedNote.count(), 0);
  await normal.locator('#profile').selectOption({ label: 'Standard' });
  await assertFits(importedNote, 390);

  await normal.locator('.filter-panel-toggle').click();
  const filter = normal.getByRole('searchbox', { name: 'Freitext' });
  await filter.fill('Testpraxis');
  await filter.press('Enter');
  await normal.locator('#compact-sort').selectOption('doneFirst');
  assert.equal(await importedNote.inputValue(), csvNote);
  for (const width of [320, 390, 1440]) {
    await normal.setViewportSize({ width, height: 800 });
    await assertFits(importedNote, width <= 700 ? width : undefined);
  }
  await importedNote.fill('Desktop-Notiz');
  await importedNote.blur();
  await normal.reload();
  assert.equal(await importedNote.inputValue(), 'Desktop-Notiz');
  console.log('Normal route: CSV import, profile switch, filter/sort rerender, and desktop edit/reload.');
} finally {
  await browser.close();
}
