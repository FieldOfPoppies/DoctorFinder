import express from 'express';
import { api } from './server/api.ts';

const PORT = Number(process.env.PORT ?? 3000);
const app = express();

app.use('/api', api);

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
