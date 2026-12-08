import { Router, type Response } from 'express';
import { fetchDoctors, fetchRadii, UnsupportedRadiusError } from './kvs.ts';
import type { SearchStreamEvent } from '../src/domain/searchProgress.ts';
import { DEFAULT_UMKREIS, isUmkreis } from '../src/domain/umkreis.ts';

export const api = Router();

function requestSignal(res: Response): AbortSignal {
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller.signal;
}

function validPlz(plz: unknown, res: Response): plz is string {
  if (typeof plz === 'string' && /^\d{5}$/.test(plz)) return true;
  res.status(400).json({ error: 'Bitte eine fünfstellige PLZ eingeben.' });
  return false;
}

api.get('/radii', async (req, res) => {
  const { plz } = req.query;
  if (!validPlz(plz, res)) return;
  const signal = requestSignal(res);
  res.set('Cache-Control', 'no-store');
  try {
    const options = await fetchRadii(plz, signal);
    if (!signal.aborted) res.json({ plz, options });
  } catch {
    if (!signal.aborted) res.status(502).json({ error: 'Umkreise konnten nicht von der KVS geladen werden.' });
  }
});

api.get('/doctors', async (req, res) => {
  const { plz, umkreis = DEFAULT_UMKREIS } = req.query;
  if (!validPlz(plz, res)) return;
  if (!isUmkreis(umkreis)) {
    res.status(400).json({ error: 'Ungültiger Umkreis.' });
    return;
  }

  const streaming = (req.get('accept') ?? '').includes('application/x-ndjson');
  const signal = requestSignal(res);
  const writeEvent = (event: SearchStreamEvent): void => {
    if (signal.aborted || res.writableEnded) return;
    // The first progress event follows radius validation. Before it we can still send a 400/502.
    if (!res.headersSent) res.status(200).set({
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.write(`${JSON.stringify(event)}\n`);
  };

  try {
    const doctors = await fetchDoctors(plz, umkreis,
      streaming ? (progress) => writeEvent({ type: 'progress', progress }) : undefined, signal);
    if (signal.aborted) return;
    const result = { plz, umkreis, fetchedAt: new Date().toISOString(), doctors };
    if (streaming) {
      writeEvent({ type: 'result', result });
      res.end();
    } else res.json(result);
  } catch (error) {
    if (signal.aborted) return;
    const message = error instanceof Error ? error.message : 'Unbekannter Fehler';
    if (res.headersSent) {
      writeEvent({ type: 'error', error: message });
      res.end();
    } else res.status(error instanceof UnsupportedRadiusError ? 400 : 502).json({ error: message });
  }
});

api.use((_req, res) => {
  res.status(404).json({ error: 'Unbekannter API-Endpunkt.' });
});
