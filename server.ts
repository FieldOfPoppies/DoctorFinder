import express from 'express';
import { fetchDoctors } from './server/kvs.ts';
import type { SearchStreamEvent } from './src/domain/searchProgress.ts';
import { DEFAULT_UMKREIS, isUmkreis } from './src/domain/umkreis.ts';

const PORT = Number(process.env.PORT ?? 3000);
const app = express();

app.get('/api/doctors', async (req, res) => {
  const plz = String(req.query.plz ?? '');
  const umkreis = String(req.query.umkreis ?? DEFAULT_UMKREIS);
  if (!/^\d{5}$/.test(plz)) {
    res.status(400).json({ error: 'Bitte eine fünfstellige PLZ eingeben.' });
    return;
  }
  if (!isUmkreis(umkreis)) {
    res.status(400).json({ error: 'Ungültiger Umkreis.' });
    return;
  }

  const streaming = (req.get('accept') ?? '').includes('application/x-ndjson');
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  const writeEvent = (event: SearchStreamEvent): void => {
    if (!res.destroyed && !res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
  };

  try {
    if (streaming) {
      res.status(200).set({
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      const doctors = await fetchDoctors(
        plz,
        umkreis,
        (progress) => writeEvent({ type: 'progress', progress }),
        controller.signal,
      );
      writeEvent({
        type: 'result',
        result: { plz, umkreis, fetchedAt: new Date().toISOString(), doctors },
      });
      res.end();
      return;
    }

    const doctors = await fetchDoctors(plz, umkreis, undefined, controller.signal);
    res.json({ plz, umkreis, fetchedAt: new Date().toISOString(), doctors });
  } catch (error) {
    if (controller.signal.aborted) return;
    const message = error instanceof Error ? error.message : 'Unbekannter Fehler';
    if (streaming && res.headersSent) {
      writeEvent({ type: 'error', error: message });
      res.end();
      return;
    }
    res.status(502).json({ error: message });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Unbekannter API-Endpunkt.' });
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static('dist'));
  // A RegExp keeps the GET fallback compatible with both Express 4 and 5.
  app.get(/^\//, (_req, res) => {
    res.sendFile('index.html', { root: 'dist' });
  });
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`DoctorFinder läuft auf http://localhost:${PORT}`);
});
