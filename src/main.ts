import { FixtureSource } from './data/fixtureSource';
import { HttpSource } from './data/httpSource';
import { createEmptyState, mergeRefresh } from './domain/state';
import { mountApp } from './ui/app';
import { BrowserStorage, PROFILE_INDEX_KEY } from './ui/storage';

async function mountMobilePreview(app: HTMLElement): Promise<void> {
  const plz = '01067';
  const source = new FixtureSource();
  const storage = new BrowserStorage(window.sessionStorage);
  if (window.sessionStorage.getItem(PROFILE_INDEX_KEY) === null) {
    const doctors = await source.search(plz);
    storage.save(mergeRefresh(createEmptyState(), plz, doctors));
  }

  mountApp(app, { source, storage });
  app.querySelector<HTMLInputElement>('#plz')!.value = plz;
  const previewNotice =
    'Mobile Vorschau mit Beispieldaten für 01067 Dresden. Änderungen bleiben in diesem Tab. Telefonnummern dienen nur zur Vorschau.';
  app.querySelector('.summary-text')!.textContent = previewNotice;
  const mobileNotice = document.createElement('p');
  mobileNotice.className = 'summary-text mobile-only';
  mobileNotice.textContent = previewNotice;
  app.querySelector('.query-summary')!.after(mobileNotice);
}

const app = document.querySelector<HTMLElement>('#app');

if (app) {
  if (new URLSearchParams(location.search).get('preview') === 'mobile') {
    void mountMobilePreview(app);
  } else {
    mountApp(app, { source: new HttpSource(), storage: new BrowserStorage() });
  }
}
