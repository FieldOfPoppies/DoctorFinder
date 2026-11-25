import { FixtureSource } from './data/fixtureSource';
import { mountApp } from './ui/app';
import { BrowserStorage } from './ui/storage';

const app = document.querySelector<HTMLElement>('#app');

if (app) {
  mountApp(app, { source: new FixtureSource(), storage: new BrowserStorage() });
}
