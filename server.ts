import express from 'express';
import { createServer as createViteServer } from 'vite';
import { fetchDoctors } from './server/kvs.ts';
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

  try {
    const doctors = await fetchDoctors(plz, umkreis);
    res.json({ plz, umkreis, fetchedAt: new Date().toISOString(), doctors });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unbekannter Fehler';
    res.status(502).json({ error: message });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Unbekannter API-Endpunkt.' });
});

if (process.env.NODE_ENV === 'production') {
  app.use(express.static('dist'));
  app.get('*', (_req, res) => {
    res.sendFile('index.html', { root: 'dist' });
  });
} else {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`DoctorFinder läuft auf http://localhost:${PORT}`);
});
