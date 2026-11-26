import { HttpSource } from './data/httpSource';
import { mountApp } from './ui/app';
import { BrowserStorage } from './ui/storage';

const app = document.querySelector<HTMLElement>('#app');

if (app) {
  mountApp(app, { source: new HttpSource(), storage: new BrowserStorage() });
}
