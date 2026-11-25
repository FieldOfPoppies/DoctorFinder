import snapshot from './data/snapshot.json';
import { SnapshotSource } from './data/snapshotSource';
import type { Snapshot } from './domain/types';
import { mountApp } from './ui/app';
import { BrowserStorage } from './ui/storage';

const app = document.querySelector<HTMLElement>('#app');

if (app) {
  mountApp(app, { source: new SnapshotSource(snapshot as Snapshot), storage: new BrowserStorage() });
}
