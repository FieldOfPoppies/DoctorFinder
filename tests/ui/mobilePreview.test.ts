import { expect, it, vi } from 'vitest';
import { BrowserStorage } from '../../src/ui/storage';

it('opens with sample results and keeps sample searches and edits separate from the live app', async () => {
  window.history.replaceState(null, '', '/?preview=mobile');
  window.sessionStorage.clear();
  window.localStorage.clear();
  document.body.innerHTML = '<div id="app"></div>';
  const fetch = vi.spyOn(globalThis, 'fetch');
  const root = document.querySelector('#app')!;

  try {
    await import('../../src/main');
    await vi.waitFor(() => expect(root.querySelectorAll('tbody tr[data-id]')).toHaveLength(2));
    expect(root.textContent).toContain('Beispieldaten');
    expect(root.querySelector('tbody a[href^="tel:"]')).not.toBeNull();
    expect(root.querySelector('.result-context')?.textContent).toBe('Ergebnisse für PLZ 01067');
    const footerLink = root.querySelector<HTMLAnchorElement>('footer a')!;
    const desktopLink = root.querySelector<HTMLAnchorElement>('.nav a')!;
    expect(footerLink.textContent).toBe('KVS-Sachsen-Arztsuche');
    expect(footerLink.href).toBe('https://frigg.kvs-sachsen.de/arztsuche/');
    expect(footerLink.href).toBe(desktopLink.href);
    expect(footerLink.target).toBe('_blank');
    expect(footerLink.rel).toBe('noreferrer');

    const status = root.querySelector<HTMLSelectElement>('select.status')!;
    status.value = 'retry';
    status.dispatchEvent(new Event('change', { bubbles: true }));
    const note = root.querySelector<HTMLTextAreaElement>('textarea.notes')!;
    note.value = 'Morgen erneut anrufen';
    note.dispatchEvent(new Event('input', { bubbles: true }));
    note.dispatchEvent(new Event('focusout', { bubbles: true }));

    root.querySelector('.plz-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(root.querySelector('.message .desktop-only')?.textContent).toBe('2 Einträge'));
    expect(root.querySelector('.message .mobile-only')?.textContent).toBe('Suche abgeschlossen.');
    expect(root.querySelector('.result-count')?.textContent).toBe('2 von 2 Einträgen');
    expect(fetch).not.toHaveBeenCalled();
    expect(new BrowserStorage(sessionStorage).load().state.edits['kvs-1']).toMatchObject({
      outcome: 'retry', notes: 'Morgen erneut anrufen',
    });
    expect(localStorage.length).toBe(0);
  } finally {
    fetch.mockRestore();
    document.body.replaceChildren();
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  }
});
